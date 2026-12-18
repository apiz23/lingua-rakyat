"""
routers/chat.py - Question and answer endpoints.
"""

import asyncio
import json
import logging
import uuid
from datetime import datetime, timezone
from typing import Annotated, Any, Optional

from fastapi import APIRouter, Depends, Header, HTTPException, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, ConfigDict, Field, field_validator
from slowapi import Limiter

from utils import eligibility, idempotency
from utils.auth import get_supabase, get_verified_user
from utils.authorization import ANONYMOUS, Actor, ActorKind
from utils.chat_history import (
    delete_chat_messages,
    insert_chat_message,
    list_chat_messages,
    list_conversations,
    update_conversation_title,
)
from rate_limits import CHAT_LIMIT, get_proxy_aware_remote_address
from utils.rag_pipeline import answer_question, revision_namespace, stream_answer_question

logger = logging.getLogger("chat_router")
limiter = Limiter(key_func=get_proxy_aware_remote_address)
router = APIRouter()
me_v1_router = APIRouter()

MAX_USER_ID_LENGTH = 200
MAX_DOCUMENT_ID_LENGTH = 200
MAX_DOCUMENT_NAME_LENGTH = 500
MAX_SESSION_ID_LENGTH = 200
MAX_QUESTION_LENGTH = 1000
MAX_MODEL_OVERRIDE_LENGTH = 120
MAX_IDEMPOTENCY_KEY_LENGTH = 200
MAX_DOCUMENT_IDS = 20
MAX_CHAT_HISTORY_TURNS = 20
MAX_HISTORY_QUESTION_LENGTH = 1000
MAX_HISTORY_ANSWER_LENGTH = 4000


class ChatHistoryTurn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    question: str = Field(max_length=MAX_HISTORY_QUESTION_LENGTH)
    answer: str = Field(max_length=MAX_HISTORY_ANSWER_LENGTH)


class AskRequest(BaseModel):
    user_id: str = Field(min_length=1, max_length=MAX_USER_ID_LENGTH)
    document_id: str = Field(default="", max_length=MAX_DOCUMENT_ID_LENGTH)
    document_name: str = Field(max_length=MAX_DOCUMENT_NAME_LENGTH)
    session_id: str = Field(min_length=1, max_length=MAX_SESSION_ID_LENGTH)
    question: str = Field(max_length=MAX_QUESTION_LENGTH)
    model_override: str = Field(default="", max_length=MAX_MODEL_OVERRIDE_LENGTH)
    enable_query_augmentation: bool = True
    bypass_cache: bool = False

    chat_history: list[dict] = Field(
        default_factory=list, max_length=MAX_CHAT_HISTORY_TURNS
    )

    document_ids: list[
        Annotated[str, Field(max_length=MAX_DOCUMENT_ID_LENGTH)]
    ] = Field(default_factory=list, max_length=MAX_DOCUMENT_IDS)

    idempotency_key: Optional[str] = Field(
        default=None, max_length=MAX_IDEMPOTENCY_KEY_LENGTH
    )

    @field_validator("chat_history", mode="before")
    @classmethod
    def _validate_chat_history(cls, value: Any) -> list[dict]:
        if value is None:
            return []
        if not isinstance(value, list):
            raise ValueError("chat_history must be a list")
        if len(value) > MAX_CHAT_HISTORY_TURNS:
            raise ValueError(f"chat_history may contain at most {MAX_CHAT_HISTORY_TURNS} turns")
        normalized: list[dict] = []
        for item in value:
            if not isinstance(item, dict):
                raise ValueError("chat_history entries must be objects")
            turn = ChatHistoryTurn.model_validate(item)
            normalized.append({"question": turn.question, "answer": turn.answer})
        return normalized


class SourceChunk(BaseModel):
    text: str
    document_id: str
    # S1..Sn identifier emitted by the verifier and used by the client to
    # ground claim citations against the rendered sources.
    source_id: str = ""
    score: float
    doc_name: str = ""
    page_start: Optional[int] = None
    page_end: Optional[int] = None
    section_title: str = ""
    vector_score: float = 0.0
    rerank_score: float = 0.0
    confidence_label: str = "low"


class AskResponse(BaseModel):
    answer: str
    sources: list[SourceChunk]
    language: str
    question: str
    timestamp: str
    confidence: float = 0.0
    confidence_label: str = "low"
    latency_ms: int = 0
    model_used: str = ""
    retrieval_mode: str = "single_query"
    query_variants_used: list[str] = Field(default_factory=list)
    top_query_variant: str = ""
    sufficient_evidence: bool = True
    faithfulness: Optional[float] = None
    evidence_mode: str = "strong"
    confidence_explanation: Optional[str] = None


    verification: Optional[dict[str, Any]] = None


class ChatMessage(BaseModel):
    id: str
    user_id: str = ""
    session_id: str
    document_id: str
    question: str
    answer: str
    language: str
    sources: list[SourceChunk]
    timestamp: str
    confidence: float = 0.0
    confidence_label: str = "low"
    latency_ms: int = 0
    model_used: str = ""
    sufficient_evidence: bool = True
    faithfulness: Optional[float] = None


def _reject_spoofed_user_id(user_id: Optional[str], verified: Optional[str]) -> None:
    """A caller with no valid token cannot claim a Clerk user id (prefix `user_`) —
    Clerk ids aren't secret, so trusting them client-side would let anyone read or
    delete a signed-in account's merged history."""
    if not verified and user_id and user_id.startswith("user_"):
        raise HTTPException(status_code=401, detail="Sign in required for this account")


def _validate_ask_request(body: AskRequest) -> None:
    if not body.question.strip():
        raise HTTPException(status_code=400, detail="Question cannot be empty")
    if len(body.question) > MAX_QUESTION_LENGTH:
        raise HTTPException(status_code=400, detail="Question is too long (max 1000 characters)")
    if not body.user_id.strip():
        raise HTTPException(status_code=400, detail="user_id cannot be empty")
    if not body.session_id.strip():
        raise HTTPException(status_code=400, detail="session_id cannot be empty")
    if not body.document_id.strip() and not [d for d in body.document_ids if d.strip()]:
        raise HTTPException(status_code=400, detail="Provide a document_id or document_ids")
    if len(_requested_document_ids(body)) > MAX_DOCUMENT_IDS:
        raise HTTPException(status_code=400, detail="Too many documents requested")


def _recent_chat_history(body: AskRequest) -> Optional[list[dict]]:
    turns = body.chat_history[-3:] if body.chat_history else []
    return turns or None


def _actor_for(verified: Optional[str]) -> Actor:
    return Actor(ActorKind.CITIZEN, verified) if verified else ANONYMOUS


def _requested_document_ids(body: AskRequest) -> list[str]:
    ids: list[str] = []
    if body.document_id.strip():
        ids.append(body.document_id.strip())
    for document_id in body.document_ids:
        if document_id.strip() and document_id.strip() not in ids:
            ids.append(document_id.strip())
    return ids


def _authorize_ask_documents(
    verified: Optional[str], body: AskRequest
) -> tuple[list[str], dict[str, Optional[int]]]:
    """Authorize every document and resolve revision-scoped retrieval targets."""
    ids = _requested_document_ids(body)
    try:
        rows, snapshot = eligibility.load_documents_for_authorization(
            get_supabase(admin=True), ids
        )
        allowed = eligibility.authorize_document_rows(
            _actor_for(verified), rows, snapshot, requested_ids=ids
        )
    except eligibility.EligibilityUnavailable as exc:
        logger.error("[Chat] Document eligibility unavailable: %s", exc)
        raise HTTPException(
            status_code=503, detail="Document service is temporarily unavailable."
        ) from exc

    namespaces: list[str] = []
    revisions: dict[str, Optional[int]] = {}
    for document_id, row in allowed.items():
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
            namespaces.append(revision_namespace(document_id, current))
            revisions[document_id] = int(current)
        else:

            namespaces.append(document_id)
            revisions[document_id] = None
    return namespaces, revisions


def _recheck_ask_documents(
    verified: Optional[str], body: AskRequest, expected: dict[str, Optional[int]]
) -> None:
    """Revalidate eligibility and revision identity after retrieval."""
    _, current = _authorize_ask_documents(verified, body)
    if current is None:
        return
    if current != expected:
        raise HTTPException(
            status_code=409, detail="Document revision changed during the request. Please retry."
        )


def _idempotency_fingerprint(body: AskRequest) -> dict[str, Any]:
    return {
        "question": body.question,
        "document_id": body.document_id,
        "document_name": body.document_name,
        "session_id": body.session_id,
        "model_override": body.model_override,
        "enable_query_augmentation": body.enable_query_augmentation,
        "bypass_cache": body.bypass_cache,
        "chat_history": body.chat_history,
        "document_ids": body.document_ids,
    }


def _claim_idempotent_run(verified: Optional[str], body: AskRequest):
    key = (body.idempotency_key or "").strip()
    if not key:
        return None
    if not verified:


        raise HTTPException(
            status_code=400, detail="idempotency_key requires a signed-in account"
        )
    fingerprint = idempotency.request_fingerprint(_idempotency_fingerprint(body))
    try:
        claim = idempotency.claim_run(
            get_supabase(admin=True),
            actor_id=verified,
            idempotency_key=key,
            fingerprint=fingerprint,
        )
    except idempotency.IdempotencyUnavailable as exc:
        logger.error("[Chat] Idempotency store unavailable: %s", exc)
        raise HTTPException(
            status_code=503, detail="Answer service is temporarily unavailable."
        ) from exc
    if claim.state == "conflict":
        raise HTTPException(
            status_code=409, detail="Idempotency key was already used for a different request"
        )
    if claim.state == "in_progress":
        raise HTTPException(status_code=409, detail="This request is already being processed")
    return claim


def _complete_idempotent_run(verified: Optional[str], body: AskRequest, response: dict) -> None:
    key = (body.idempotency_key or "").strip()
    if not key:
        return
    if not verified:
        return
    try:
        completed = idempotency.complete_run(
            get_supabase(admin=True),
            actor_id=verified,
            idempotency_key=key,
            response=response,
        )
    except idempotency.IdempotencyUnavailable as exc:
        logger.error("[Chat] Could not commit answer run: %s", exc)
        raise HTTPException(
            status_code=503, detail="Answer service is temporarily unavailable."
        ) from exc
    if not completed:
        raise HTTPException(status_code=503, detail="Answer service is temporarily unavailable.")


def _fail_idempotent_run(verified: Optional[str], body: AskRequest) -> None:
    key = (body.idempotency_key or "").strip()
    if not key or not verified:
        return
    try:
        idempotency.fail_run(
            get_supabase(admin=True), actor_id=verified, idempotency_key=key
        )
    except idempotency.IdempotencyUnavailable as exc:
        logger.error("[Chat] Could not mark answer run failed: %s", exc)


def _history_payload(body: AskRequest, result: dict[str, Any], timestamp: str, answer_text: str) -> dict[str, Any]:
    return {
        "user_id": body.user_id,
        "session_id": body.session_id,
        "document_id": body.document_id or result.get("document_id", ""),
        "document_name": body.document_name,
        "question": body.question,
        "answer": answer_text,
        "language": result.get("language", "en"),
        "sources": result.get("sources", []),
        "confidence": result.get("confidence", 0.0),
        "confidence_label": result.get("confidence_label", "low"),
        "latency_ms": result.get("latency_ms", 0),
        "model_used": result.get("model_used", ""),
        "sufficient_evidence": result.get("sufficient_evidence", True),
        "faithfulness": result.get("faithfulness"),
        "created_at": timestamp,
    }


def _ask_response(
    body: AskRequest, result: dict[str, Any], timestamp: str
) -> AskResponse:
    raw_sources = result.get("sources")
    source_payloads = raw_sources if isinstance(raw_sources, list) else []
    sources = [
        SourceChunk(**source)
        for source in source_payloads
        if isinstance(source, dict)
    ]
    answer_value = result.get("answer")
    return AskResponse(
        answer=answer_value if isinstance(answer_value, str) else "",
        sources=sources,
        language=result.get("language") or "en",
        question=result.get("question") or body.question,
        timestamp=result.get("timestamp") or timestamp,
        confidence=(
            0.0 if result.get("confidence") is None else result.get("confidence")
        ),
        confidence_label=result.get("confidence_label") or "low",
        latency_ms=(
            0 if result.get("latency_ms") is None else result.get("latency_ms")
        ),
        model_used=result.get("model_used") or "",
        retrieval_mode=result.get("retrieval_mode") or "single_query",
        query_variants_used=result.get("query_variants_used") or [],
        top_query_variant=result.get("top_query_variant") or "",
        sufficient_evidence=bool(result.get("sufficient_evidence", True)),
        faithfulness=result.get("faithfulness"),
        evidence_mode=result.get("evidence_mode") or "strong",
        confidence_explanation=result.get("confidence_explanation"),
        verification=result.get("verification"),
    )


def _public_complete_event(response: AskResponse, *, cached: bool = False) -> dict[str, Any]:
    payload = response.model_dump(mode="json")
    payload["type"] = "complete"
    payload["cached"] = bool(cached)
    return payload


def _safe_suggestions_event(event: Any) -> Optional[dict[str, Any]]:
    if not isinstance(event, dict) or event.get("type") != "suggestions":
        return None
    questions = event.get("questions")
    if not isinstance(questions, list):
        return None
    safe: list[str] = []
    for question in questions:
        if not isinstance(question, str):
            continue
        cleaned = question.strip()
        if not cleaned:
            continue
        safe.append(cleaned[:300])
        if len(safe) >= 3:
            break
    if not safe:
        return None
    return {"type": "suggestions", "questions": safe}


def _sse(payload: dict[str, Any]) -> str:
    return f"data: {json.dumps(payload)}\n\n"


def clear_chat_history(
    document_id: str,
    *,
    verified_user_id: str,
    session_id: Optional[str] = None,
) -> int:
    return delete_chat_messages(
        document_id=document_id, user_id=verified_user_id, session_id=session_id
    )


@router.post("/ask", response_model=AskResponse)
@limiter.limit(CHAT_LIMIT)
def ask_question(
    request: Request,
    body: AskRequest,
    verified: Optional[str] = Depends(get_verified_user),
):
    _ = request
    _reject_spoofed_user_id(body.user_id, verified)
    if verified:
        body.user_id = verified
    _validate_ask_request(body)
    namespaces, allowed_revisions = _authorize_ask_documents(verified, body)
    claim = _claim_idempotent_run(verified, body)
    timestamp = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    if claim is not None and claim.state == "replay" and claim.response is not None:
        return _ask_response(body, claim.response, timestamp)

    try:
        result = answer_question(
            question=body.question,
            document_id=body.document_id or None,
            model_override=body.model_override or None,
            enable_query_augmentation=body.enable_query_augmentation,
            bypass_cache=body.bypass_cache,
            chat_history=_recent_chat_history(body),
            document_ids=body.document_ids or None,
            namespaces=namespaces,
            allowed_revisions=allowed_revisions,
        )
    except Exception as exc:
        _fail_idempotent_run(verified, body)
        logger.error("[Chat] Q&A failed: %s", type(exc).__name__)
        raise HTTPException(status_code=500, detail="Failed to generate answer. Please try again later.") from exc

    try:
        _recheck_ask_documents(verified, body, allowed_revisions)
    except HTTPException:
        _fail_idempotent_run(verified, body)
        raise

    answer_text = result["answer"]

    if verified:
        if not insert_chat_message(_history_payload(body, result, timestamp, answer_text)):
            _fail_idempotent_run(verified, body)
            raise HTTPException(status_code=500, detail="Failed to save the answer.")

    response = _ask_response(
        body,
        {**result, "answer": answer_text, "question": body.question, "timestamp": timestamp},
        timestamp,
    )
    try:
        _complete_idempotent_run(verified, body, response.model_dump(mode="json"))
    except HTTPException:
        _fail_idempotent_run(verified, body)
        raise
    except Exception as exc:
        _fail_idempotent_run(verified, body)
        logger.error("[Chat] Could not commit answer run (%s)", type(exc).__name__)
        raise HTTPException(status_code=503, detail="Answer service is temporarily unavailable.") from exc
    return response


def _next_stream_event(events: Any) -> Optional[dict[str, Any]]:
    """Advance a synchronous event generator without blocking the event loop."""
    try:
        return next(events)
    except StopIteration:
        return None


@router.post("/ask-stream")
@limiter.limit(CHAT_LIMIT)
def ask_question_stream(
    request: Request,
    body: AskRequest,
    verified: Optional[str] = Depends(get_verified_user),
):
    _ = request
    _reject_spoofed_user_id(body.user_id, verified)
    if verified:
        body.user_id = verified
    _validate_ask_request(body)
    namespaces, allowed_revisions = _authorize_ask_documents(verified, body)
    claim = _claim_idempotent_run(verified, body)

    async def event_stream():
        timestamp = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
        answer_pieces: list[str] = []
        pending_tokens: list[str] = []
        complete_emitted = False
        commit_done = False
        failed_marked = False

        def _claim_needs_fail() -> bool:
            return (
                claim is not None
                and claim.state == "new"
                and not commit_done
                and not failed_marked
            )

        def _mark_failed_blocking() -> None:
            nonlocal failed_marked
            if not _claim_needs_fail():
                return
            failed_marked = True
            try:
                _fail_idempotent_run(verified, body)
            except Exception as exc:
                logger.error("[Chat] Could not mark answer run failed (%s)", type(exc).__name__)

        async def _mark_failed_async() -> None:
            nonlocal failed_marked
            if not _claim_needs_fail():
                return
            failed_marked = True
            try:
                await asyncio.to_thread(_fail_idempotent_run, verified, body)
            except Exception as exc:
                logger.error("[Chat] Could not mark answer run failed (%s)", type(exc).__name__)

        def _emit_error() -> str:
            return _sse(
                {
                    "type": "error",
                    "detail": "An error occurred during generation.",
                }
            )

        yield _sse({"type": "start"})

        try:
            if claim is not None and claim.state == "replay" and claim.response is not None:
                replay_response = _ask_response(body, claim.response, timestamp)
                cached_replay = bool(
                    isinstance(claim.response, dict)
                    and claim.response.get("cached") is True
                )
                yield _sse(_public_complete_event(replay_response, cached=cached_replay))
                return

            events = stream_answer_question(
                question=body.question,
                document_id=body.document_id or None,
                model_override=body.model_override or None,
                enable_query_augmentation=body.enable_query_augmentation,
                bypass_cache=body.bypass_cache,
                chat_history=_recent_chat_history(body),
                document_ids=body.document_ids or None,
                namespaces=namespaces,
                allowed_revisions=allowed_revisions,
            )
            while True:
                # Provider and vector-store calls are synchronous; run each
                # step in the threadpool so other requests keep streaming.
                event = await asyncio.to_thread(_next_stream_event, events)
                if event is None:
                    break
                event_type = event.get("type") if isinstance(event, dict) else None

                if event_type == "complete":
                    if complete_emitted:
                        continue
                    final_result = event
                    answer_text = (final_result.get("answer") or "").strip() or "".join(
                        answer_pieces
                    ).strip()
                    response = _ask_response(
                        body,
                        {
                            **final_result,
                            "answer": answer_text,
                            "question": body.question,
                            "timestamp": timestamp,
                        },
                        timestamp,
                    )
                    await asyncio.to_thread(
                        _recheck_ask_documents, verified, body, allowed_revisions
                    )
                    if verified:
                        saved = await asyncio.to_thread(
                            insert_chat_message,
                            _history_payload(body, final_result, timestamp, answer_text),
                        )
                        if not saved:
                            raise RuntimeError("History persistence failed.")

                    if claim is not None:
                        await asyncio.to_thread(
                            _complete_idempotent_run,
                            verified,
                            body,
                            response.model_dump(mode="json"),
                        )
                        commit_done = True

                    complete_event = _public_complete_event(
                        response, cached=bool(final_result.get("cached") is True)
                    )
                    complete_emitted = True
                    # Tokens represent the already-verified, authorized final
                    # answer. Hold them until recheck + persistence + idempotency
                    # commit finish so a late withdrawal/failure cannot leave
                    # answer text already delivered without a terminal outcome.
                    for token_piece in pending_tokens:
                        yield _sse({"type": "token", "text": token_piece})
                    yield _sse(complete_event)
                    continue

                if complete_emitted:
                    if event_type == "suggestions":
                        safe_suggestions = _safe_suggestions_event(event)
                        if safe_suggestions is not None:
                            yield _sse(safe_suggestions)
                    continue

                if event_type == "token":
                    text_piece = event.get("text")
                    if isinstance(text_piece, str) and text_piece:
                        answer_pieces.append(text_piece)
                        pending_tokens.append(text_piece)
                elif event_type in ("retrieval", "verifying", "sources"):
                    yield _sse(event)

            if not complete_emitted:
                raise RuntimeError("Streaming finished without a completion event.")

        except HTTPException as exc:
            if not complete_emitted:
                await _mark_failed_async()
                logger.error("[Chat] Streaming authorization failed: %s", type(exc).__name__)
                try:
                    yield _emit_error()
                except Exception:
                    pass
            else:
                logger.warning("[Chat] Post-completion stream error")
        except asyncio.CancelledError:
            _mark_failed_blocking()
            raise
        except Exception as exc:
            if not complete_emitted:
                await _mark_failed_async()
                logger.error("[Chat] Streaming failed: %s", type(exc).__name__)
                try:
                    yield _emit_error()
                except Exception:
                    pass
            else:
                logger.warning("[Chat] Post-completion stream error: %s", type(exc).__name__)
        finally:
            if _claim_needs_fail():
                _mark_failed_blocking()

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )


class ConversationSummary(BaseModel):
    session_id: str
    title: str
    last_at: str
    count: int
    custom_title: Optional[str] = None


class RenameRequest(BaseModel):
    title: str = Field(min_length=1, max_length=80)


@router.get("/conversations", response_model=list[ConversationSummary])
def get_conversations(
    user_id: str = "",
    x_user_id: Optional[str] = Header(None, alias="X-User-Id"),
    verified: Optional[str] = Depends(get_verified_user),
):



    if not verified or not verified.strip():
        raise HTTPException(status_code=401, detail="Sign-in required to access chat history")
    supplied_user_id = x_user_id if x_user_id is not None else user_id
    if supplied_user_id and supplied_user_id != verified:
        raise HTTPException(status_code=403, detail="Not authorized to access this history")
    return list_conversations(verified)


@router.patch("/conversations/{session_id}")
def rename_conversation(
    session_id: str,
    body: RenameRequest,
    x_user_id: Optional[str] = Header(None, alias="X-User-Id"),
    verified: Optional[str] = Depends(get_verified_user),
):
    if not verified or not verified.strip():
        raise HTTPException(status_code=401, detail="Sign-in required to change chat history")
    if x_user_id is not None and x_user_id != verified:
        raise HTTPException(status_code=403, detail="Not authorized to change this history")
    if not session_id.strip():
        raise HTTPException(status_code=400, detail="Invalid conversation")
    ok = update_conversation_title(verified, session_id, body.title.strip())
    if not ok:
        raise HTTPException(status_code=404, detail="Conversation not found")
    return {"success": True, "session_id": session_id, "title": body.title.strip()}


@router.get("/history", response_model=list[ChatMessage])
def get_chat_history(
    document_id: Optional[str] = None,
    session_id: Optional[str] = None,
    user_id: Optional[str] = None,
    x_user_id: Optional[str] = Header(None, alias="X-User-Id"),
    verified: Optional[str] = Depends(get_verified_user),
):

    if not verified or not verified.strip():
        raise HTTPException(status_code=401, detail="Sign-in required to access chat history")
    supplied_user_id = x_user_id if x_user_id is not None else user_id
    if supplied_user_id and supplied_user_id != verified:
        raise HTTPException(status_code=403, detail="Not authorized to access this history")
    if document_id is not None and not document_id.strip():
        raise HTTPException(status_code=400, detail="Invalid history scope")
    if session_id is not None and not session_id.strip():
        raise HTTPException(status_code=400, detail="Invalid conversation")
    try:
        rows = list_chat_messages(document_id=document_id, session_id=session_id, user_id=verified)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail="Invalid history scope") from exc
    messages = []
    for row in rows:
        messages.append(ChatMessage(
            id=str(row.get("id", uuid.uuid4())),
            user_id=row.get("user_id", ""),
            session_id=row.get("session_id", ""),
            document_id=row.get("document_id", ""),
            question=row.get("question", ""),
            answer=row.get("answer", ""),
            language=row.get("language", "en"),
            sources=[SourceChunk(**source) for source in row.get("sources", [])],
            timestamp=row.get("created_at", ""),
            confidence=float(row.get("confidence", 0.0) or 0.0),
            confidence_label=row.get("confidence_label", "low"),
            latency_ms=int(row.get("latency_ms", 0) or 0),
            model_used=row.get("model_used", ""),
            sufficient_evidence=bool(row.get("sufficient_evidence", True)),
            faithfulness=row.get("faithfulness"),
        ))
    return messages


@router.delete("/history/{document_id}")
def clear_document_chat_history(
    document_id: str,
    user_id: Optional[str] = None,
    session_id: Optional[str] = None,
    verified: Optional[str] = Depends(get_verified_user),
):
    if not verified or not verified.strip():
        raise HTTPException(status_code=401, detail="Sign-in required to delete chat history")
    if user_id is not None and user_id != verified:
        raise HTTPException(status_code=403, detail="Not authorized to delete this history")
    if not document_id.strip() or (session_id is not None and not session_id.strip()):
        raise HTTPException(status_code=400, detail="Invalid history scope")
    try:
        deleted = clear_chat_history(
            document_id, verified_user_id=verified, session_id=session_id
        )
    except RuntimeError as exc:
        raise HTTPException(status_code=500, detail="Failed to clear chat history") from exc
    return {
        "success": True,
        "message": "Chat history cleared",
        "deleted_rows": deleted,
    }





@me_v1_router.get("/conversations", response_model=list[ConversationSummary])
def get_my_conversations_v1(
    verified: Optional[str] = Depends(get_verified_user),
):
    return get_conversations(user_id="", x_user_id=None, verified=verified)


@me_v1_router.patch("/conversations/{session_id}")
def rename_my_conversation_v1(
    session_id: str,
    body: RenameRequest,
    verified: Optional[str] = Depends(get_verified_user),
):
    return rename_conversation(
        session_id=session_id,
        body=body,
        x_user_id=None,
        verified=verified,
    )


@me_v1_router.get("/history", response_model=list[ChatMessage])
def get_my_history_v1(
    document_ref: Optional[str] = None,
    conversation_ref: Optional[str] = None,
    verified: Optional[str] = Depends(get_verified_user),
):
    if document_ref is not None and not document_ref.strip():
        raise HTTPException(status_code=400, detail="Invalid history scope")
    return get_chat_history(
        document_id=document_ref,
        session_id=conversation_ref,
        user_id=None,
        x_user_id=None,
        verified=verified,
    )


@me_v1_router.delete("/history")
def delete_my_history_v1(
    document_ref: str,
    conversation_ref: Optional[str] = None,
    verified: Optional[str] = Depends(get_verified_user),
):
    if not document_ref.strip():
        raise HTTPException(status_code=400, detail="Invalid history scope")
    return clear_document_chat_history(
        document_id=document_ref,
        user_id=None,
        session_id=conversation_ref,
        verified=verified,
    )
