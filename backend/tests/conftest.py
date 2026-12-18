"""Shared test fixtures."""

import os
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

_TEST_ENV_DEFAULTS = {
    "GROQ_API_KEY": "test-groq-key",
    "ELEVENLABS_API_KEY": "test-elevenlabs-key",
    "COHERE_API_KEY": "test-cohere-key",
    "PINECONE_API_KEY": "test-pinecone-key",
    "SUPABASE_URL": "https://example.supabase.co",
    "SUPABASE_ANON_KEY": "test-anon-key",
    "SUPABASE_KEY": "test-service-key",
    "CLERK_ISSUER": "https://example.clerk.accounts.dev",
}


@pytest.fixture(autouse=True)
def _offline_test_env(monkeypatch):
    """Keep unit tests deterministic without real provider credentials."""
    for key, value in _TEST_ENV_DEFAULTS.items():
        if not os.getenv(key):
            monkeypatch.setenv(key, value)


@pytest.fixture(autouse=True)
def _clear_document_catalogue_cache():
    """The in-process catalogue cache must never leak between tests."""
    from utils import catalogue_cache

    catalogue_cache.invalidate_documents()
    yield
    catalogue_cache.invalidate_documents()
