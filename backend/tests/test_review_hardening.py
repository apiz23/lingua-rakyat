"""Regression tests for streaming, privacy, bounds, eval and Telegram hardening."""

import asyncio
import json
import os
import sys
from types import SimpleNamespace

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

import utils.rag_pipeline as rag
from routers import chat, eval as eval_router, telegram
from utils.authorization import Actor, ActorKind
from utils.idempotency import RunClaim


def _result():
    return {
        "answer": "Verified answer",
        "sources": [
            {
                "source_id": "S1",
                "text": "Source text",
                "document_id": "doc-1",
                "score": 0.9,
            }
        ],
        "language": "en",
        "confidence": 0.8,
        "confidence_label": "medium",
        "latency_ms": 5,
        "model_used": "test-model",
        "sufficient_evidence": True,
        "evidence_mode": "strong",
    }


def _body(**overrides):
    body = {
        "user_id": "browser-anon",
        "document_id": "doc-1",
        "document_name": "Doc",
        "session_id": "s1",
        "question": "Who is eligible?",
    }
    body.update(overrides)
    return body


def _app(verified=None):
    app = FastAPI()
    app.state.limiter = chat.limiter
    if verified is not None:
        app.dependency_overrides[chat.get_verified_user] = lambda: verified
    app.include_router(chat.router, prefix="/api/chat")
    return app


def test_ask_request_bounds_reject_oversized_and_malformed_inputs():
    app = _app()
    invalid_bodies = [
        _body(question="x" * 1001),
        _body(document_name="x" * 501),
        _body(user_id="x" * 201),
        _body(session_id="x" * 201),
        _body(model_override="x" * 121),
        _body(idempotency_key="x" * 201),
        _body(document_ids=["doc"] * 21),
        _body(document_ids=[{"bad": 1}]),
        _body(chat_history="not-a-list"),
        _body(chat_history=[{"question": "q"}]),
        _body(chat_history=[{"question": "q", "answer": "a", "extra": 1}]),
        _body(chat_history=[{"question": "q", "answer": "a" * 5000}]),
        _body(chat_history=[{"question": "q", "answer": "a"}] * 21),
    ]
    with TestClient(app) as client:
        for payload in invalid_bodies:
            response = client.post("/api/chat/ask", json=payload)
            assert response.status_code == 422, payload


def test_ask_only_forwards_last_three_history_turns(monkeypatch):
    captured = {}

    def fake_answer(**kwargs):
        captured.update(kwargs)
        return _result()

    monkeypatch.setattr(chat, "answer_question", fake_answer)
    monkeypatch.setattr(chat, "_authorize_ask_documents", lambda verified, body: ([], {}))
    turns = [
        {"question": f"q{i}", "answer": f"a{i}"}
        for i in range(5)
    ]
    with TestClient(_app()) as client:
        response = client.post("/api/chat/ask", json=_body(chat_history=turns))
    assert response.status_code == 200
    assert captured["chat_history"] == turns[-3:]


def test_sse_complete_is_sanitized_and_suggestions_follow(monkeypatch):
    monkeypatch.setattr(chat, "_authorize_ask_documents", lambda verified, body: ([], {}))
    monkeypatch.setattr(chat, "insert_chat_message", lambda payload: True)

    def fake_stream(**_kwargs):
        yield {"type": "token", "text": "Final answer"}
        yield {
            "type": "complete",
            "answer": "Final answer",
            "sources": [{"text": "t", "document_id": "doc-1", "score": 0.9}],
            "language": "en",
            "namespaces": ["doc:doc-1:rev:2"],
            "document_id": "doc-1",
            "cached": False,
        }
        yield {"type": "suggestions", "questions": ["Follow up?"]}
        yield {"type": "complete", "answer": "Duplicate stale answer"}
        yield {"type": "token", "text": "late private token"}
        yield {"type": "suggestions", "questions": ["Second?"]}

    monkeypatch.setattr(chat, "stream_answer_question", fake_stream)

    with TestClient(_app(verified="user_alice")) as client:
        response = client.post("/api/chat/ask-stream", json=_body())

    payloads = [
        json.loads(line[6:])
        for line in response.text.splitlines()
        if line.startswith("data: ")
    ]
    types = [payload["type"] for payload in payloads]
    assert types == ["start", "token", "complete", "suggestions", "suggestions"]
    complete = payloads[2]
    assert complete["answer"] == "Final answer"
    assert "namespaces" not in complete
    assert "document_id" not in complete
    assert complete["question"] == "Who is eligible?"
    assert complete["timestamp"]
    assert payloads[3]["questions"] == ["Follow up?"]
    assert "late private token" not in response.text
    assert "Duplicate stale answer" not in response.text


def test_sse_replay_complete_is_sanitized_and_skips_provider_work(monkeypatch):
    monkeypatch.setattr(chat, "_authorize_ask_documents", lambda verified, body: ([], {}))
    monkeypatch.setattr(
        chat,
        "_claim_idempotent_run",
        lambda verified, body: RunClaim(
            "replay",
            {
                **_result(),
                "question": "Who is eligible?",
                "timestamp": "2026-01-01T00:00:00Z",
                "namespaces": ["doc:doc-1:rev:2"],
                "document_id": "doc-1",
                "private_field": "secret",
            },
        ),
    )
    monkeypatch.setattr(
        chat,
        "stream_answer_question",
        lambda **_kwargs: pytest.fail("replay repeated provider work"),
    )

    with TestClient(_app(verified="user_alice")) as client:
        response = client.post(
            "/api/chat/ask-stream", json=_body(idempotency_key="key-1")
        )

    payloads = [
        json.loads(line[6:])
        for line in response.text.splitlines()
        if line.startswith("data: ")
    ]
    assert [payload["type"] for payload in payloads] == ["start", "complete"]
    complete = payloads[1]
    assert complete["answer"] == "Verified answer"
    assert complete["timestamp"] == "2026-01-01T00:00:00Z"
    assert "namespaces" not in complete
    assert "document_id" not in complete
    assert "private_field" not in complete


def test_sse_persistence_failure_emits_one_error_and_fails_run(monkeypatch):
    failed = []
    monkeypatch.setattr(chat, "_authorize_ask_documents", lambda verified, body: ([], {}))
    monkeypatch.setattr(
        chat, "_claim_idempotent_run", lambda verified, body: RunClaim("new")
    )
    monkeypatch.setattr(chat, "insert_chat_message", lambda payload: False)
    monkeypatch.setattr(chat, "_fail_idempotent_run", lambda verified, body: failed.append("failed"))
    monkeypatch.setattr(
        chat,
        "_complete_idempotent_run",
        lambda verified, body, response: pytest.fail("committed after persistence failure"),
    )

    def fake_stream(**_kwargs):
        yield {"type": "complete", **_result()}

    monkeypatch.setattr(chat, "stream_answer_question", fake_stream)

    with TestClient(_app(verified="user_alice")) as client:
        response = client.post(
            "/api/chat/ask-stream", json=_body(idempotency_key="key-1")
        )

    payloads = [
        json.loads(line[6:])
        for line in response.text.splitlines()
        if line.startswith("data: ")
    ]
    types = [payload["type"] for payload in payloads]
    assert "complete" not in types
    assert types.count("error") == 1
    assert failed == ["failed"]


def test_ask_commit_failure_marks_run_failed(monkeypatch):
    fail_calls = []
    monkeypatch.setattr(chat, "_authorize_ask_documents", lambda verified, body: ([], {}))
    monkeypatch.setattr(chat, "answer_question", lambda **_kwargs: _result())
    monkeypatch.setattr(chat, "insert_chat_message", lambda payload: True)
    monkeypatch.setattr(chat, "get_supabase", lambda *args, **kwargs: object())
    monkeypatch.setattr(
        chat, "_claim_idempotent_run", lambda verified, body: RunClaim("new")
    )
    monkeypatch.setattr(
        chat.idempotency,
        "complete_run",
        lambda *args, **kwargs: (_ for _ in ()).throw(
            chat.idempotency.IdempotencyUnavailable("store down")
        ),
    )
    monkeypatch.setattr(
        chat.idempotency, "fail_run", lambda *args, **kwargs: fail_calls.append((args, kwargs))
    )

    with TestClient(_app(verified="user_alice")) as client:
        response = client.post("/api/chat/ask", json=_body(idempotency_key="key-1"))

    assert response.status_code == 503
    assert len(fail_calls) == 1


def _stream_prepared():
    return {
        "question": "What is the fee?",
        "document_id": "docA",
        "namespaces": ["docA"],
        "multi_doc": False,
        "language": "en",
        "model_name": "test-model",
        "small_model": False,
        "is_summary": False,
        "prompt_text": "prompt",
        "filtered_matches": [
            {
                "id": "docA_0",
                "score": 0.9,
                "reranked_score": 0.9,
                "metadata": {
                    "text": "Fee: RM 10.",
                    "doc_id": "docA",
                    "doc_name": "Doc A",
                    "page_start": 1,
                    "page_end": 1,
                    "section_title": "Fees",
                },
                "variant_text": "What is the fee?",
                "variant_type": "original",
            }
        ],
        "retrieve_ms": 1,
        "retrieval_mode": "single_query",
        "query_variants_used": ["What is the fee?"],
        "top_query_variant": "What is the fee?",
        "sufficient_evidence": True,
        "usable_evidence": True,
        "evidence_mode": "strong",
        "started_at": 0.0,
    }


def test_stream_verifies_before_tokens_and_suggestions_failure_is_isolated(monkeypatch):
    monkeypatch.setattr(rag, "ENABLE_SOURCE_VERIFICATION", True)
    monkeypatch.setattr(rag, "_prepare_pipeline", lambda *a, **k: _stream_prepared())
    monkeypatch.setattr(
        rag,
        "_stream_completion",
        lambda prompt, model: (iter(["UNVERIFIED RAW ANSWER"]), "test-model"),
    )
    monkeypatch.setattr(
        rag, "_verify_generated_answer", lambda prepared, answer: ("Final checked answer.", None)
    )
    monkeypatch.setattr(rag, "_compute_faithfulness", lambda *a, **k: None)
    monkeypatch.setattr(
        rag,
        "_generate_suggestions",
        lambda *a, **k: (_ for _ in ()).throw(RuntimeError("suggestions down")),
    )
    events = list(
        rag.stream_answer_question(
            "What is the fee?", document_id="docA", bypass_cache=True
        )
    )
    types = [event["type"] for event in events]
    assert types == ["retrieval", "verifying", "token", "sources", "complete"]
    tokens = "".join(event["text"] for event in events if event["type"] == "token")
    assert tokens.strip() == "Final checked answer."
    assert "UNVERIFIED" not in tokens


def test_eval_authorization_resolves_revision_namespace_and_denies_private(monkeypatch):
    import utils.eligibility as eligibility_mod

    original_authorize = eligibility_mod.authorize_document_rows
    row = {"id": "doc-1", "current_revision": 2}
    snapshot = eligibility_mod.EligibilitySnapshot(
        approved_sources={},
        revisions_by_document={"doc-1": ({"revision": 2, "revoked_at": None},)},
    )
    monkeypatch.setattr(eval_router, "get_supabase", lambda **_kwargs: object())
    monkeypatch.setattr(
        eval_router.eligibility,
        "load_documents_for_authorization",
        lambda _client, _ids: ({"doc-1": row}, snapshot),
    )
    monkeypatch.setattr(
        eval_router.eligibility,
        "authorize_document_rows",
        lambda actor, rows, snap, *, requested_ids: {"doc-1": row},
    )
    namespace, revisions = eval_router._authorize_eval_document(
        Actor(ActorKind.CITIZEN, "user_x", "x@example.com"), "doc-1"
    )
    assert namespace == "doc:doc-1:rev:2"
    assert revisions == {"doc-1": 2}

    private_row = {
        "id": "doc-1",
        "owner_type": "citizen",
        "owner_id": "user_other",
        "visibility_scope": "private",
        "publication_status": "draft",
    }
    monkeypatch.setattr(
        eval_router.eligibility,
        "load_documents_for_authorization",
        lambda _client, _ids: ({"doc-1": private_row}, snapshot),
    )
    monkeypatch.setattr(
        eval_router.eligibility,
        "authorize_document_rows",
        original_authorize,
    )
    with pytest.raises(HTTPException) as exc:
        eval_router._authorize_eval_document(
            Actor(ActorKind.CITIZEN, "user_x", "x@example.com"), "doc-1"
        )
    assert exc.value.status_code == 404


def test_eval_suite_uses_revision_namespace_and_sanitizes_errors(monkeypatch):
    captured = {}
    monkeypatch.setattr(
        eval_router,
        "_authorize_eval_document",
        lambda actor, document_id: ("doc:doc-1:rev:2", {"doc-1": 2}),
    )
    monkeypatch.setattr(
        eval_router,
        "get_test_cases_for_document",
        lambda doc_name, doc_id: (
            [
                {
                    "language": "en",
                    "category": "identity",
                    "question": "Q?",
                    "ground_truth": "- Answer",
                }
            ],
            "identity",
        ),
    )

    def fake_answer(**kwargs):
        captured.update(kwargs)
        return {
            "answer": "Answer",
            "language": "en",
            "confidence": 0.8,
            "latency_ms": 5,
        }

    monkeypatch.setattr(eval_router, "answer_question", fake_answer)
    monkeypatch.setattr(eval_router, "_compute_semantic_similarity", lambda a, b: None)
    monkeypatch.setattr(eval_router._evaluator, "record", lambda **kwargs: None)

    actor = Actor(ActorKind.CITIZEN, "user_researcher", "r@example.com")
    req = eval_router.TestSuiteRequest(document_id="doc-1", doc_name="doc")
    result = asyncio.run(eval_router.run_test_suite(req, _actor=actor))
    assert result["status"] == "ok"
    assert captured["namespaces"] == ["doc:doc-1:rev:2"]
    assert captured["allowed_revisions"] == {"doc-1": 2}
    assert captured["document_id"] == "doc-1"

    monkeypatch.setattr(
        eval_router,
        "answer_question",
        lambda **kwargs: (_ for _ in ()).throw(RuntimeError("SECRET_PROVIDER_DETAIL")),
    )
    with pytest.raises(HTTPException) as exc:
        asyncio.run(eval_router.run_test_suite(req, _actor=actor))
    assert exc.value.status_code == 500
    assert "SECRET_PROVIDER_DETAIL" not in str(exc.value.detail)


def test_data_quality_log_is_bounded():
    eval_router._data_quality_log.clear()
    for index in range(eval_router.DATA_QUALITY_LOG_MAX + 50):
        eval_router.log_data_quality({"valid": True, "document_id": str(index)})
    assert len(eval_router._data_quality_log) == eval_router.DATA_QUALITY_LOG_MAX
    eval_router._data_quality_log.clear()


class _FakeTelegramBot:
    def __init__(self, file_bytes=b"123456"):
        self.messages = []
        self.file_bytes = file_bytes

    async def send_message(self, **kwargs):
        self.messages.append(kwargs)

    async def get_file(self, file_id):
        async def download_as_bytearray():
            return bytearray(self.file_bytes)

        return SimpleNamespace(download_as_bytearray=download_as_bytearray)


def test_telegram_voice_download_is_size_capped(monkeypatch):
    transcribed = []
    monkeypatch.setattr(telegram, "MAX_AUDIO_BYTES", 5)
    monkeypatch.setattr(
        telegram,
        "_get_session",
        lambda chat_id: {
            "document_id": "doc-1",
            "doc_name": "Doc",
            "session_id": "s1",
            "user_id": "tg_1",
            "history": [],
            "doc_map": {},
        },
    )
    monkeypatch.setattr(telegram, "_save_session", lambda chat_id, session: None)
    monkeypatch.setattr(
        telegram, "transcribe_audio", lambda audio, name: transcribed.append(audio) or {"transcript": "hi"}
    )

    voice = SimpleNamespace(file_id="file-1", file_size=None)
    message = SimpleNamespace(chat_id=1, text="", voice=voice, document=None)
    update = SimpleNamespace(message=message, callback_query=None)
    bot = _FakeTelegramBot(file_bytes=b"123456")
    asyncio.run(telegram._handle_message(bot, update))
    assert transcribed == []
    assert any("too large" in msg.get("text", "").lower() for msg in bot.messages)

    # Declared oversized metadata is rejected before downloading too.
    voice = SimpleNamespace(file_id="file-1", file_size=100)
    update = SimpleNamespace(
        message=SimpleNamespace(chat_id=1, text="", voice=voice, document=None),
        callback_query=None,
    )

    async def fail_get_file(file_id):
        pytest.fail("oversized declared voice was downloaded")

    bot = _FakeTelegramBot()
    bot.get_file = fail_get_file
    asyncio.run(telegram._handle_message(bot, update))
    assert transcribed == []
    assert any("too large" in msg.get("text", "").lower() for msg in bot.messages)


def test_telegram_update_dedupe_is_bounded_and_path_scoped(monkeypatch):
    telegram._seen_update_ids.clear()
    monkeypatch.setattr(telegram, "UPDATE_DEDUPE_LIMIT", 2)
    try:
        assert telegram._is_duplicate_update("/a", 1) is False
        assert telegram._is_duplicate_update("/a", 1) is True
        assert telegram._is_duplicate_update("/b", 1) is False
        assert telegram._is_duplicate_update("/a", 2) is False
        assert len(telegram._seen_update_ids) == 2
    finally:
        telegram._seen_update_ids.clear()
