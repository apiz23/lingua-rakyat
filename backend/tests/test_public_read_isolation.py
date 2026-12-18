import os
import re
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from types import ModuleType, SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from routers import documents, eval as eval_router, telegram


class ReadOnlyQuery:
    def __init__(self, rows, operations):
        self.rows = rows
        self.operations = operations

    def select(self, *_args, **_kwargs):
        self.operations.append("select")
        return self

    def order(self, *_args, **_kwargs):
        self.operations.append("order")
        return self

    def in_(self, field, values):
        self.operations.append("in")
        allowed = {str(value) for value in values}
        self.rows = [row for row in self.rows if str(row.get(field)) in allowed]
        return self

    def execute(self):
        self.operations.append("execute")
        return SimpleNamespace(data=self.rows)

    def insert(self, *_args, **_kwargs):
        raise AssertionError("public catalogue attempted insert")

    def upsert(self, *_args, **_kwargs):
        raise AssertionError("public catalogue attempted upsert")

    def update(self, *_args, **_kwargs):
        raise AssertionError("public catalogue attempted update")

    def delete(self, *_args, **_kwargs):
        raise AssertionError("public catalogue attempted delete")


class ReadOnlySupabase:
    def __init__(self, rows, operations):
        self.rows = rows
        self.operations = operations

    def table(self, _name):
        return ReadOnlyQuery(self.rows, self.operations)


@pytest.fixture
def client():
    app = FastAPI()
    app.state.limiter = documents.limiter
    app.include_router(documents.router, prefix="/api/documents")
    app.include_router(telegram.router, prefix="/api/telegram")
    app.include_router(telegram.machine_v1_router, prefix="/api/v1/machine")
    app.include_router(eval_router.router, prefix="/api/eval")
    with TestClient(app) as test_client:
        yield test_client


class TableReadOnlySupabase:
    """Read-only client with per-table rows; writes are forbidden."""

    def __init__(self, tables, operations):
        self.tables = tables
        self.operations = operations
        self._rows = []

    def table(self, name):
        self.operations.append(("table", name))
        self._rows = list(self.tables.get(name, []))
        return self

    def select(self, *_args, **_kwargs):
        self.operations.append("select")
        return self

    def order(self, *_args, **_kwargs):
        self.operations.append("order")
        return self

    def eq(self, field, value):
        self._rows = [row for row in self._rows if str(row.get(field)) == str(value)]
        return self

    def in_(self, field, values):
        self.operations.append("in")
        allowed = {str(value) for value in values}
        self._rows = [row for row in self._rows if str(row.get(field)) in allowed]
        return self

    def limit(self, *_args, **_kwargs):
        return self

    def execute(self):
        self.operations.append("execute")
        return SimpleNamespace(data=list(self._rows))

    def insert(self, *_args, **_kwargs):
        raise AssertionError("public catalogue attempted insert")

    def upsert(self, *_args, **_kwargs):
        raise AssertionError("public catalogue attempted upsert")

    def update(self, *_args, **_kwargs):
        raise AssertionError("public catalogue attempted update")

    def delete(self, *_args, **_kwargs):
        raise AssertionError("public catalogue attempted delete")


def test_public_document_catalogue_is_read_only_and_does_not_reconcile(client, monkeypatch):
    now = datetime.now(timezone.utc)
    rows = [{
        "id": "public-doc-1",
        "name": "Public information.pdf",
        "size_bytes": 123,
        "chunk_count": 4,
        "status": "ready",
        "uploaded_at": "2026-01-01T00:00:00+00:00",
        "storage_path": "public-doc-1/file.pdf",
        "public_url": "https://example.test/file.pdf",
        "agency": "JPN",
        "visibility_scope": "public",
        "publication_status": "published",
        "source_id": "src-1",
        "source_type": "official_gov",
        "owner_type": "operator",
        "owner_id": "operator-1",
        "approved_by": "operator-1",
        "approved_at": (now - timedelta(days=2)).isoformat(),
        "published_at": (now - timedelta(days=1)).isoformat(),
        "last_verified_at": (now - timedelta(days=1)).isoformat(),
        "current_revision": 1,
    }]
    tables = {
        "lr_documents": rows,
        "official_sources": [{
            "source_id": "src-1",
            "source_type": "official_gov",
            "verification_status": "verified",
            "usage_permitted": True,
            "usage_rights": "Public information with attribution.",
            "freshness_days": 365,
            "last_verified_at": (now - timedelta(days=1)).isoformat(),
            "revoked_at": None,
        }],
        "document_revisions": [{
            "document_id": "public-doc-1",
            "revision": 1,
            "storage_path": "public-doc-1/file.pdf",
            "approved_by": "operator-1",
            "approved_at": (now - timedelta(days=2)).isoformat(),
        }],
    }
    accesses = []
    operations = []

    def get_supabase(*, admin=False):
        accesses.append(admin)


        return TableReadOnlySupabase(tables, operations)

    monkeypatch.setattr(documents, "get_supabase", get_supabase)
    monkeypatch.setattr(
        documents,
        "sync_documents_with_storage",
        lambda _docs: pytest.fail("public catalogue invoked storage reconciliation"),
    )

    response = client.get("/api/documents/")

    assert response.status_code == 200
    body = response.json()
    assert [doc["id"] for doc in body] == ["public-doc-1"]
    assert body[0]["storage_path"] is None
    assert body[0]["public_url"] is None
    assert body[0]["pdf_url"] == "/api/documents/public-doc-1/pdf"
    assert False in accesses
    assert not any(op in {"insert", "upsert", "update", "delete"} for op in operations)


def test_public_document_catalogue_reports_unavailable_database(client, monkeypatch):
    monkeypatch.setattr(
        documents,
        "get_supabase",
        lambda **_kwargs: (_ for _ in ()).throw(RuntimeError("unavailable")),
    )
    monkeypatch.setattr(
        documents,
        "sync_documents_with_storage",
        lambda _docs: pytest.fail("unavailable catalogue attempted reconciliation"),
    )

    response = client.get("/api/documents/")




    assert response.status_code == 503
    assert response.json()["detail"] == "Document catalogue is temporarily unavailable."


def test_telegram_setup_is_disabled_and_ignores_untrusted_host(client, monkeypatch):
    calls = []
    monkeypatch.setattr(telegram, "BOT_TOKEN", "test-token")
    monkeypatch.setattr(telegram, "_bot", lambda: SimpleNamespace(
        set_webhook=lambda **kwargs: calls.append(kwargs)
    ))

    response = client.get(
        "/api/telegram/setup",
        headers={"Host": "attacker.invalid", "X-Forwarded-Host": "attacker.invalid"},
    )

    assert response.status_code == 503
    assert "attacker.invalid" not in response.text
    assert calls == []


def test_telegram_document_command_uses_catalogue_without_reconciliation(monkeypatch):
    expected = [{"id": "d1", "name": "Public document"}]
    monkeypatch.setattr(telegram, "load_documents", lambda: expected)

    assert telegram._get_docs() == expected


def test_telegram_webhook_callbacks_still_accept_authenticated_machine_requests(monkeypatch, client):
    handler = AsyncMock()
    fake_telegram = ModuleType("telegram")
    fake_telegram.Update = type(
        "FakeUpdate",
        (),
        {"de_json": staticmethod(lambda _data, _bot: SimpleNamespace(
            message=object(), callback_query=None
        ))},
    )
    monkeypatch.setitem(sys.modules, "telegram", fake_telegram)
    monkeypatch.setattr(telegram, "BOT_TOKEN", "test-token")
    monkeypatch.setattr(telegram, "_get_webhook_secret", lambda: "expected-secret")
    monkeypatch.setattr(telegram, "_bot", lambda: object())
    monkeypatch.setattr(telegram, "_handle_message", handler)

    for path in ("/api/telegram/webhook", "/api/v1/machine/telegram/webhook"):
        response = client.post(
            path,
            json={"update_id": 1},
            headers={"X-Telegram-Bot-Api-Secret-Token": "expected-secret"},
        )
        assert response.status_code == 200
        assert response.json() == {"ok": True}
    assert handler.await_count == 2


@pytest.mark.parametrize("method,path,payload", [
    ("post", "/api/eval/record", {"question": "q", "answer": "a"}),
    ("post", "/api/eval/run-test-suite", {"document_id": "d1"}),
    ("post", "/api/eval/run-test-suite-stream", {"document_id": "d1"}),
    ("post", "/api/eval/augment-query", {"query": "q"}),
    ("delete", "/api/eval/clear?upload_token=shared-value", None),
])
def test_evaluation_writes_and_provider_operations_fail_closed(client, monkeypatch, method, path, payload):
    from utils import authorization as authz

    calls = []
    monkeypatch.setattr(eval_router._evaluator, "record", lambda **_kw: calls.append("record"))
    monkeypatch.setattr(eval_router._evaluator, "clear", lambda: calls.append("clear"))
    monkeypatch.setattr(eval_router, "answer_question", lambda **_kw: calls.append("answer"))
    monkeypatch.setattr(eval_router, "_get_augmenter", lambda: calls.append("augmenter"))
    monkeypatch.setattr(
        "utils.auth.get_supabase",
        lambda **_kw: calls.append("supabase"),
    )

    anon = getattr(client, method)(path, json=payload) if payload is not None else getattr(client, method)(path)
    assert anon.status_code == 401

    client.app.dependency_overrides[authz.get_actor] = lambda: authz.Actor(
        authz.ActorKind.CITIZEN, "user_docmgr", "docmgr@example.com"
    )
    monkeypatch.setattr(authz, "resolve_permissions", lambda _actor: frozenset({"admin.documents.read"}))
    wrong_role = getattr(client, method)(path, json=payload) if payload is not None else getattr(client, method)(path)
    assert wrong_role.status_code == 403

    def _unavailable(_actor):
        raise authz.RoleSourceUnavailable("missing")

    monkeypatch.setattr(authz, "resolve_permissions", _unavailable)
    unavailable = getattr(client, method)(path, json=payload) if payload is not None else getattr(client, method)(path)
    assert unavailable.status_code == 503
    assert calls == []


@pytest.mark.parametrize("path", [
    "/api/eval/report",
    "/api/eval/health",
    "/api/eval/data-quality",
    "/api/eval/simplify-demo",
])
def test_internal_evaluation_reads_require_researcher_authorization(
    client, monkeypatch, path
):
    from utils import authorization as authz

    calls = []
    monkeypatch.setattr(eval_router._evaluator, "report", lambda: calls.append("report") or {"status": "ok"})
    monkeypatch.setattr(eval_router, "rouge_n", lambda *_args, **_kwargs: calls.append("health") or {"f1": 1.0})
    monkeypatch.setattr(eval_router, "simplify_jargon", lambda *_args, **_kwargs: calls.append("simplify") or "simple")
    monkeypatch.setattr(
        "utils.data_augmentation.generate_data_quality_report",
        lambda *_args, **_kwargs: calls.append("quality") or {"score": 100},
    )

    anon = client.get(path)
    assert anon.status_code == 401
    assert calls == []

    client.app.dependency_overrides[authz.get_actor] = lambda: authz.Actor(
        authz.ActorKind.CITIZEN, "user_researcher", "researcher@example.com"
    )
    monkeypatch.setattr(authz, "resolve_permissions", lambda _actor: frozenset({authz.EVALUATION_READ}))
    allowed = client.get(path)
    assert allowed.status_code == 200
    assert len(calls) >= 1


REPO_ROOT = Path(__file__).resolve().parents[2]
DOCUMENTS_RLS_MIGRATION = (
    REPO_ROOT / "supabase" / "migrations" / "2026-12-18-harden-documents-rls.sql"
)
SCHEMA_SQL = REPO_ROOT / "supabase" / "schema.sql"


def _compact_sql(path: Path) -> str:
    return re.sub(r"\s+", " ", path.read_text().lower())


def _granted_public_columns(path: Path) -> list[str]:
    match = re.search(
        r"grant\s+select\s*\((.*?)\)\s*on\s+table\s+public\.lr_documents\s+"
        r"to\s+anon,\s*authenticated\s*;",
        path.read_text(),
        flags=re.IGNORECASE | re.DOTALL,
    )
    assert match, f"missing anon/authenticated column grant in {path}"
    return [column.strip() for column in match.group(1).split(",")]


def test_lr_documents_rls_migration_and_schema_match_public_read_contract():
    for path in (DOCUMENTS_RLS_MIGRATION, SCHEMA_SQL):
        sql = _compact_sql(path)
        assert "alter table public.lr_documents enable row level security;" in sql
        assert "revoke all on table public.lr_documents from anon, authenticated;" in sql
        assert "create policy lr_documents_public_select on public.lr_documents" in sql
        assert "for select to anon, authenticated" in sql
        assert "visibility_scope = 'public'" in sql
        assert "publication_status = 'published'" in sql
        assert "status = 'ready'" in sql
        assert "expires_at is null or expires_at > now()" in sql
        assert "force row level security" not in sql
        assert "notify pgrst, 'reload schema';" in sql

    migration_columns = _granted_public_columns(DOCUMENTS_RLS_MIGRATION)
    schema_columns = _granted_public_columns(SCHEMA_SQL)
    assert migration_columns == schema_columns
    assert migration_columns == list(documents.PUBLIC_CATALOGUE_COLUMNS)
    assert {"storage_path", "public_url", "error_message"}.isdisjoint(migration_columns)
    migration_text = DOCUMENTS_RLS_MIGRATION.read_text()
    assert "LIVE POSTURE MUST STILL BE VERIFIED" in migration_text
    assert "service_role" in migration_text
    assert "bypass" in migration_text.lower()


def test_catalogue_queries_use_explicit_public_columns_for_anon_only():
    class CapturingCatalogClient:
        def __init__(self):
            self.columns = None
            self.filters = []

        def table(self, name):
            self.filters.append(("table", name))
            return self

        def select(self, columns):
            self.columns = columns
            return self

        def order(self, *_args, **_kwargs):
            return self

        def eq(self, field, value):
            self.filters.append(("eq", field, value))
            return self

        def limit(self, *_args, **_kwargs):
            return self

        def execute(self):
            return SimpleNamespace(data=[])

    client = CapturingCatalogClient()
    documents._query_catalogue(client, "doc-1", admin=False)
    assert client.columns == ",".join(documents.PUBLIC_CATALOGUE_COLUMNS)
    assert "storage_path" not in client.columns
    assert "public_url" not in client.columns
    assert "error_message" not in client.columns
    assert ("eq", "id", "doc-1") in client.filters

    documents._query_catalogue(client, "doc-1", admin=True)
    assert client.columns == "*"
