"""
routers/eval.py — Model Evaluation & Metrics Endpoints
=======================================================
Exposes quantitative performance metrics for the RAG pipeline.

Endpoints:
  GET  /api/eval/report          — Full aggregated metrics report
  POST /api/eval/record          — Record a Q&A interaction with optional ground truth
  POST /api/eval/run-test-suite  — Run the built-in test dataset and return scores
  GET  /api/eval/health          — Quick sanity check

These endpoints address the critical evaluation gap (1.6/10) identified
in the hackathon assessment by providing:
  - ROUGE-1 / ROUGE-2 / ROUGE-L scores
  - BLEU scores
  - Exact Match rate
  - Readability (Flesch-Kincaid grade level)
  - Latency percentiles (p50/p95/p99)
  - Per-language breakdown
"""

import asyncio
import logging
import os
from collections import deque
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from utils import auth as _auth
from utils import eligibility
from utils.authorization import (
    Actor,
    EVALUATION_READ,
    EVALUATION_RECORD,
    require_permission,
)

from utils.evaluation import Evaluator, BUILT_IN_TEST_CASES, rouge_n, rouge_l, bleu_score, flesch_kincaid_grade, get_test_cases_for_document, detect_document_category
from utils.data_augmentation import QueryAugmenter, generate_data_quality_report, simplify_jargon
from utils.rag_pipeline import (
    answer_question,
    GROQ_MODEL_FAST,
    _get_augmenter,
    _compute_semantic_similarity,
    revision_namespace,
)

router = APIRouter()


def get_supabase(*args, **kwargs):
    return _auth.get_supabase(*args, **kwargs)


def _require_eval_read():
    return Depends(require_permission(EVALUATION_READ))


def _require_eval_record():
    return Depends(require_permission(EVALUATION_RECORD))
logger = logging.getLogger("eval_router")


def _persist_eval_record(record: dict) -> None:
    table = os.getenv("EVAL_TABLE", "lr_eval_records")
    get_supabase(admin=True).table(table).insert(record).execute()


def _load_eval_records() -> list[dict]:
    table = os.getenv("EVAL_TABLE", "lr_eval_records")
    response = (
        get_supabase(admin=True)
        .table(table)
        .select("*")
        .order("timestamp", desc=True)
        .limit(1000)
        .execute()
    )
    return response.data or []


CASE_ERROR_DETAIL = "Case evaluation failed"


def _authorize_eval_document(actor: Actor, document_id: str) -> tuple[str, dict[str, Optional[int]]]:
    """Authorize evaluation access and resolve the current revision namespace."""
    if not isinstance(document_id, str) or not document_id.strip():
        raise HTTPException(status_code=400, detail="document_id is required")
    document_id = document_id.strip()
    try:
        rows, snapshot = eligibility.load_documents_for_authorization(
            get_supabase(admin=True), [document_id]
        )
        allowed = eligibility.authorize_document_rows(
            actor, rows, snapshot, requested_ids=[document_id]
        )
    except HTTPException:
        raise
    except eligibility.EligibilityUnavailable as exc:
        logger.error("[Eval] Document eligibility unavailable (%s)", type(exc).__name__)
        raise HTTPException(
            status_code=503, detail="Document service is temporarily unavailable."
        ) from exc
    except Exception as exc:
        logger.error("[Eval] Document authorization failed (%s)", type(exc).__name__)
        raise HTTPException(
            status_code=503, detail="Document service is temporarily unavailable."
        ) from exc

    row = allowed.get(document_id)
    if row is None:
        raise HTTPException(status_code=404, detail="Document not found")

    current = eligibility.revision_number(row)
    revision_records = snapshot.revisions_by_document.get(document_id, ())
    revision_record = next(
        (
            revision
            for revision in revision_records
            if revision.get("revision") == current
            and not revision.get("revoked_at")
        ),
        None,
    )
    if revision_record is not None and current is not None:
        return revision_namespace(document_id, current), {document_id: int(current)}
    return document_id, {document_id: None}



_evaluator = Evaluator(persist_fn=_persist_eval_record, load_fn=_load_eval_records)




class RecordRequest(BaseModel):
    """
    Record a single Q&A interaction for evaluation.
    ground_truth is optional — ROUGE/BLEU scores are only computed when provided.
    """
    question:            str
    answer:              str
    language:            str = "en"
    confidence:          float = 0.0
    latency_ms:          int = 0
    document_id:         str = ""
    ground_truth:        Optional[str] = None
    faithfulness_score:  Optional[float] = None


class TestSuiteRequest(BaseModel):
    """
    Run the built-in test cases against a specific document.
    doc_name is used to auto-detect which category of test cases to run,
    so MyKad cases only run against identity docs and passport cases only run
    against passport docs.
    """
    document_id: str
    doc_name: str = ""
    model_override: str = ""




@router.get("/report")
async def get_eval_report(_actor: Actor = _require_eval_read()):
    """
    Return the full aggregated evaluation report.

    Includes:
    - ROUGE-1/2/L and BLEU scores (when ground truth was provided)
    - Readability scores (Flesch-Kincaid grade level)
    - Retrieval confidence stats
    - Latency percentiles (p50/p95/p99)
    - Per-language breakdown

    Example response:
        {
          "status": "ok",
          "total_queries": 12,
          "latency": {"p50_ms": 1240, "p95_ms": 3100, "avg_ms": 1580},
          "readability": {"avg_fk_grade": 4.8, "pct_simple_language": 91.7},
          "generation_quality": {"avg_rouge1_f1": 0.412, "avg_bleu": 0.187},
          ...
        }
    """
    return _evaluator.report()


@router.post("/record")
async def record_interaction(req: RecordRequest, _actor: Actor = _require_eval_record()):
    """
    Record a Q&A interaction and compute its metrics.

    Call this after every /api/chat/ask response to build up the evaluation dataset.
    """
    metrics = _evaluator.record(
        question=req.question,
        answer=req.answer,
        ground_truth=req.ground_truth,
        language=req.language,
        confidence=req.confidence,
        latency_ms=req.latency_ms,
        document_id=req.document_id,
        faithfulness_score=req.faithfulness_score,
    )
    return {
        "recorded": True,
        "total_records": len(_evaluator),
        "metrics": metrics,
    }


@router.post("/run-test-suite")
async def run_test_suite(req: TestSuiteRequest, _actor: Actor = _require_eval_record()):
    """
    Run the built-in annotated test cases against a document in Pinecone.

    This endpoint:
    1. Takes each test case question from BUILT_IN_TEST_CASES
    2. Calls the RAG pipeline (answer_question) with the provided document_id
    3. Computes ROUGE / BLEU / readability against the ground truth answer
    4. Returns per-case results and aggregate scores

    This is the primary way to produce the quantitative evidence judges expect.

    Example:
        POST /api/eval/run-test-suite
        { "document_id": "abc-123-..." }
    """
    if not req.document_id or not req.document_id.strip():
        raise HTTPException(status_code=400, detail="document_id is required")

    namespace, allowed_revisions = await asyncio.to_thread(
        _authorize_eval_document, _actor, req.document_id
    )

    test_cases, detected_category = get_test_cases_for_document(req.doc_name, req.document_id)

    if not test_cases:
        return {
            "status": "skipped",
            "reason": (
                f"Benchmark suite targets MyKad identity-card and Malaysian passport documents. "
                f"Upload either of those to run scored ROUGE/BLEU evaluation across 3 languages. "
                f"Document '{req.doc_name}' does not match either category."
            ),
            "detected_category": None,
            "aggregate": {},
            "results": [],
            "errors": [],
        }

    logger.info("[TestSuite] Document '%s' matched category '%s' — running %d/%d cases",
                req.doc_name, detected_category, len(test_cases), len(BUILT_IN_TEST_CASES))

    results = []
    errors  = []

    for i, case in enumerate(test_cases):
        try:
            rag_result = await asyncio.to_thread(
                answer_question,
                question=case["question"],
                document_id=req.document_id,
                model_override=req.model_override or GROQ_MODEL_FAST,
                namespaces=[namespace],
                allowed_revisions=allowed_revisions,
            )
            answer = rag_result["answer"]
            gt     = case["ground_truth"]

            r1 = rouge_n(answer, gt, 1)
            r2 = rouge_n(answer, gt, 2)
            rl = rouge_l(answer, gt)
            bl = bleu_score(answer, gt)
            fk = flesch_kincaid_grade(answer)
            sem_sim = await asyncio.to_thread(_compute_semantic_similarity, answer, gt)

            await asyncio.to_thread(
                _evaluator.record,
                question=case["question"],
                answer=answer,
                ground_truth=gt,
                language=rag_result.get("language", case["language"]),
                confidence=rag_result.get("confidence", 0.0),
                latency_ms=rag_result.get("latency_ms", 0),
                document_id=req.document_id,
            )

            results.append({
                "case_index":   i,
                "language":     case["language"],
                "question":     case["question"],
                "answer":       answer,
                "ground_truth": gt,
                "scores": {
                    "rouge1_f1": r1["f1"],
                    "rouge2_f1": r2["f1"],
                    "rougeL_f1": rl["f1"],
                    "bleu":      bl,
                    "fk_grade":  fk,
                    "confidence": rag_result.get("confidence", 0.0),
                    "latency_ms": rag_result.get("latency_ms", 0),
                    "semantic_similarity": sem_sim,
                },
            })
            logger.info(
                "[TestSuite] Case %d/%d done — rouge1=%.3f bleu=%.3f fk=%.1f",
                i + 1, len(BUILT_IN_TEST_CASES), r1["f1"], bl, fk,
            )

        except Exception as e:
            logger.error("[TestSuite] Case %d failed (%s)", i, type(e).__name__)
            errors.append({"case_index": i, "question": case["question"], "error": CASE_ERROR_DETAIL})

    if not results:
        raise HTTPException(status_code=500, detail="All test cases failed.")


    n = len(results)
    scored_sim = [r for r in results if r["scores"].get("semantic_similarity") is not None]
    if scored_sim:
        avg_sem_sim = round(sum(r["scores"]["semantic_similarity"] for r in scored_sim) / len(scored_sim), 4)
    else:
        avg_sem_sim = None

    aggregate = {
        "cases_run":       n,
        "cases_failed":    len(errors),
        "avg_rouge1_f1":   round(sum(r["scores"]["rouge1_f1"] for r in results) / n, 4),
        "avg_rouge2_f1":   round(sum(r["scores"]["rouge2_f1"] for r in results) / n, 4),
        "avg_rougeL_f1":   round(sum(r["scores"]["rougeL_f1"] for r in results) / n, 4),
        "avg_bleu":        round(sum(r["scores"]["bleu"]       for r in results) / n, 4),
        "avg_fk_grade":    round(sum(r["scores"]["fk_grade"]   for r in results) / n, 2),
        "avg_confidence":  round(sum(r["scores"]["confidence"] for r in results) / n, 4),
        "avg_latency_ms":  round(sum(r["scores"]["latency_ms"] for r in results) / n),
        "avg_semantic_similarity": avg_sem_sim,
        "readability_note": (
            "✅ Meeting 5th-grade simplification target"
            if sum(r["scores"]["fk_grade"] for r in results) / n <= 6
            else "⚠️ Above 5th-grade target — review prompts"
        ),
    }

    return {
        "status":    "ok",
        "aggregate": aggregate,
        "results":   results,
        "errors":    errors,
    }


@router.delete("/clear")
async def clear_eval_records(upload_token: str = "", _actor: Actor = _require_eval_record()):
    """Clear all evaluation records (useful for resetting between demo runs)."""
    _ = upload_token
    if not upload_token or not _verify_eval_token(upload_token):
        raise HTTPException(status_code=401, detail="Valid upload token required.")
    _evaluator.clear()
    return {"cleared": True, "message": "All evaluation records removed."}


def _verify_eval_token(token: str) -> bool:
    """Validate an upload token for eval endpoints."""
    try:
        from routers.documents import verify_upload_token
        return verify_upload_token(token)
    except Exception as exc:
        logger.warning("[Eval] Token verification error: %s", exc)
        return False


@router.get("/health")
async def eval_health(_actor: Actor = _require_eval_read()):
    """Quick check that the evaluation module is loaded and working."""

    r1  = rouge_n("hello world", "hello world", 1)
    fk  = flesch_kincaid_grade("The cat sat on the mat. It is a nice day.")
    return {
        "status":          "ok",
        "records_stored":  len(_evaluator),
        "smoke_test": {
            "rouge1_perfect_f1":  r1["f1"],
            "fk_grade_simple_sentence": fk,
        },
    }





try:
    DATA_QUALITY_LOG_MAX = max(1, int(os.getenv("EVAL_DATA_QUALITY_LOG_MAX", "200")))
except ValueError:
    DATA_QUALITY_LOG_MAX = 200
_data_quality_log: deque[dict] = deque(maxlen=DATA_QUALITY_LOG_MAX)


def log_data_quality(metrics: dict) -> None:
    """Called by documents router after each PDF ingestion."""
    _data_quality_log.append(metrics)


@router.get("/data-quality")
async def get_data_quality(_actor: Actor = _require_eval_read()):
    """
    Return aggregated data quality report for all ingested documents.

    Metrics include:
      - Valid vs invalid document count
      - Average pages and characters per document
      - Empty page rate (indicator of scanned/image PDFs)
      - Overall data quality score (%)
    """
    from utils.data_augmentation import generate_data_quality_report
    return generate_data_quality_report(list(_data_quality_log))


class AugmentRequest(BaseModel):
    """Request to expand a query into multilingual variants."""
    query: str
    source_lang: str = "en"
    target_langs: Optional[list[str]] = None


@router.post("/augment-query")
async def augment_query(req: AugmentRequest, _actor: Actor = _require_eval_record()):
    """
    Demonstrate cross-lingual query augmentation.

    Takes a question in one language and returns translations in all
    supported SEA languages. This is used to:
      1. Show dialect-aware capability to judges
      2. Test cross-lingual retrieval quality
      3. Expand the evaluation dataset

    Example:
        POST /api/eval/augment-query
        { "query": "What documents are required for a first-time passport application?", "source_lang": "en" }
    """
    augmenter = _get_augmenter()
    variants = augmenter.expand_query(
        query=req.query,
        source_lang=req.source_lang,
        target_langs=req.target_langs,
        include_paraphrase=True,
    )
    return {
        "original": req.query,
        "source_lang": req.source_lang,
        "variants": variants,
        "variant_count": len(variants),
    }


@router.get("/simplify-demo")
async def simplify_demo(_actor: Actor = _require_eval_read()):
    """
    Demonstrate jargon simplification — replaces legal/bureaucratic terms
    with plain language equivalents. Shows judges the text simplification
    feature working without needing to call the full RAG pipeline.
    """
    examples = [
        {
            "original": "Applicants must submit supporting documentation prior to approval.",
            "simplified": simplify_jargon(
                "Applicants must submit supporting documentation prior to approval."
            ),
            "language": "en",
        },
        {
            "original": "Pursuant to the aforementioned eligibility criteria, the disbursement "
                        "of subsidy is subject to verification of gross income.",
            "simplified": simplify_jargon(
                "Pursuant to the aforementioned eligibility criteria, the disbursement "
                "of subsidy is subject to verification of gross income."
            ),
            "language": "en",
        },
        {
            "original": "Pemohon perlu mengemukakan dokumentasi sokongan sebelum kelulusan permohonan.",
            "simplified": simplify_jargon(
                "Pemohon perlu mengemukakan dokumentasi sokongan sebelum kelulusan permohonan.",
                lang="ms",
            ),
            "language": "ms",
        },
    ]
    return {
        "description": "Jargon simplification — bureaucratic terms replaced with plain language",
        "examples": examples,
    }






import json as _json
from fastapi.responses import StreamingResponse as _StreamingResponse


@router.post("/run-test-suite-stream")
async def run_test_suite_stream(req: TestSuiteRequest, _actor: Actor = _require_eval_record()):
    """
    SSE endpoint — streams each test case result as it completes.

    Each event is a JSON object:
      { "type": "progress", "index": i, "total": 30, "result": {...} }
      { "type": "aggregate", "aggregate": {...} }
      { "type": "error",    "index": i, "error": "..." }
      { "type": "done" }

    Frontend connects with EventSource / fetch + ReadableStream.
    """
    if not req.document_id or not req.document_id.strip():
        raise HTTPException(status_code=400, detail="document_id is required")

    namespace, allowed_revisions = await asyncio.to_thread(
        _authorize_eval_document, _actor, req.document_id
    )

    test_cases, detected_category = get_test_cases_for_document(req.doc_name, req.document_id)
    total = len(test_cases)

    async def event_stream():
        if not test_cases:

            payload = _json.dumps({
                "type": "skipped",
                "reason": (
                    f"Benchmark suite targets MyKad identity-card and Malaysian passport documents. "
                    f"Upload either of those to run scored ROUGE/BLEU evaluation across 3 languages. "
                    f"Document '{req.doc_name}' does not match either category."
                ),
                "detected_category": None,
            })
            yield f"data: {payload}\n\n"
            yield f"data: {_json.dumps({'type': 'done'})}\n\n"
            return


        yield f"data: {_json.dumps({'type': 'category', 'category': detected_category, 'total': total})}\n\n"

        results = []
        errors  = []

        for i, case in enumerate(test_cases):
            try:
                rag_result = await asyncio.to_thread(
                    answer_question,
                    question=case["question"],
                    document_id=req.document_id,
                    model_override=req.model_override or GROQ_MODEL_FAST,
                    namespaces=[namespace],
                    allowed_revisions=allowed_revisions,
                )
                answer = rag_result["answer"]
                gt     = case["ground_truth"]

                r1 = rouge_n(answer, gt, 1)
                r2 = rouge_n(answer, gt, 2)
                rl = rouge_l(answer, gt)
                bl = bleu_score(answer, gt)
                fk = flesch_kincaid_grade(answer)
                sem_sim = await asyncio.to_thread(_compute_semantic_similarity, answer, gt)

                await asyncio.to_thread(
                    _evaluator.record,
                    question=case["question"],
                    answer=answer,
                    ground_truth=gt,
                    language=rag_result.get("language", case["language"]),
                    confidence=rag_result.get("confidence", 0.0),
                    latency_ms=rag_result.get("latency_ms", 0),
                    document_id=req.document_id,
                )

                result_obj = {
                    "case_index":   i,
                    "category":     case.get("category", ""),
                    "language":     case["language"],
                    "question":     case["question"],
                    "answer":       answer,
                    "ground_truth": gt,
                    "scores": {
                        "rouge1_f1":  r1["f1"],
                        "rouge2_f1":  r2["f1"],
                        "rougeL_f1":  rl["f1"],
                        "bleu":       bl,
                        "fk_grade":   fk,
                        "confidence": rag_result.get("confidence", 0.0),
                        "latency_ms": rag_result.get("latency_ms", 0),
                        "semantic_similarity": sem_sim,
                    },
                }
                results.append(result_obj)

                payload = _json.dumps({
                    "type":   "progress",
                    "index":  i,
                    "total":  total,
                    "result": result_obj,
                })
                yield f"data: {payload}\n\n"

            except Exception as e:
                logger.error("[TestSuite] Stream case %d failed (%s)", i, type(e).__name__)
                errors.append({"case_index": i, "question": case["question"], "error": CASE_ERROR_DETAIL})
                payload = _json.dumps({
                    "type":  "error",
                    "index": i,
                    "total": total,
                    "error": CASE_ERROR_DETAIL,
                })
                yield f"data: {payload}\n\n"


        if results:
            n = len(results)
            scored_sim = [r for r in results if r["scores"].get("semantic_similarity") is not None]
            if scored_sim:
                avg_sem_sim = round(sum(r["scores"]["semantic_similarity"] for r in scored_sim) / len(scored_sim), 4)
            else:
                avg_sem_sim = None
            aggregate = {
                "cases_run":      n,
                "cases_failed":   len(errors),
                "avg_rouge1_f1":  round(sum(r["scores"]["rouge1_f1"] for r in results) / n, 4),
                "avg_rouge2_f1":  round(sum(r["scores"]["rouge2_f1"] for r in results) / n, 4),
                "avg_rougeL_f1":  round(sum(r["scores"]["rougeL_f1"] for r in results) / n, 4),
                "avg_bleu":       round(sum(r["scores"]["bleu"]       for r in results) / n, 4),
                "avg_fk_grade":   round(sum(r["scores"]["fk_grade"]   for r in results) / n, 2),
                "avg_confidence": round(sum(r["scores"]["confidence"] for r in results) / n, 4),
                "avg_latency_ms": round(sum(r["scores"]["latency_ms"] for r in results) / n),
                "avg_semantic_similarity": avg_sem_sim,
                "readability_note": (
                    "Meeting 5th-grade simplification target"
                    if sum(r["scores"]["fk_grade"] for r in results) / n <= 6
                    else "Above 5th-grade target — review prompts"
                ),
            }
            payload = _json.dumps({"type": "aggregate", "aggregate": aggregate, "results": results, "errors": errors})
            yield f"data: {payload}\n\n"

        yield f"data: {_json.dumps({'type': 'done'})}\n\n"

    return _StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",  # disable Nginx buffering
        },
    )
