"""Role provider must read only the actor's own active rows."""

import os
import sys
from types import SimpleNamespace

import pytest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from utils import role_provider
from utils.role_provider import (
    RoleProviderUnavailable,
    active_roles,
    resolve_actor_permissions,
)


class RecordingQuery:
    def __init__(self, rows, calls):
        self.rows = rows
        self.calls = calls
        self.filters = []

    def select(self, columns):
        self.calls.append(("select", columns))
        return self

    def eq(self, field, value):
        self.calls.append(("eq", field, value))
        self.filters.append((field, value))
        return self

    def execute(self):
        self.calls.append(("execute",))
        matching = [
            row
            for row in self.rows
            if all(str(row.get(field)) == str(value) for field, value in self.filters)
        ]
        return SimpleNamespace(data=[dict(row) for row in matching])


class RecordingClient:
    def __init__(self, rows):
        self.rows = rows
        self.calls = []

    def table(self, name):
        self.calls.append(("table", name))
        return RecordingQuery(self.rows, self.calls)


def test_role_lookup_is_filtered_by_normalized_email():
    rows = [
        {"email": "admin@example.com", "role": "super_admin", "revoked_at": None},
        {"email": "admin@example.com", "role": "reviewer", "revoked_at": None},
        {"email": "admin@example.com", "role": "auditor", "revoked_at": "2026-01-01"},
        {"email": "admin@example.com", "role": "unknown_role", "revoked_at": None},
        {"email": "other@example.com", "role": "super_admin", "revoked_at": None},
    ]
    client = RecordingClient(rows)

    assert active_roles("  ADMIN@EXAMPLE.COM ", client) == {"super_admin", "reviewer"}
    assert ("table", role_provider.ROLES_TABLE) in client.calls
    assert ("select", "*") in client.calls
    assert ("eq", "email", "admin@example.com") in client.calls
    assert ("eq", "email", "other@example.com") not in client.calls

    grants = resolve_actor_permissions("Admin@Example.com", client)
    assert "admin.sources.verify" in grants
    assert "admin.review" in grants
    assert "admin.roles.manage" in grants


def test_active_roles_still_filters_unexpected_rows_from_client():
    class UnfilteredClient:
        def table(self, _name):
            return SimpleNamespace(
                select=lambda _cols: SimpleNamespace(
                    eq=lambda _field, _value: SimpleNamespace(
                        execute=lambda: SimpleNamespace(
                            data=[
                                {
                                    "email": "other@example.com",
                                    "role": "super_admin",
                                },
                                {
                                    "email": "admin@example.com",
                                    "role": "reviewer",
                                    "revoked_at": None,
                                },
                            ]
                        )
                    )
                )
            )

    assert active_roles("admin@example.com", UnfilteredClient()) == {"reviewer"}


def test_missing_role_table_fails_closed():
    class MissingTableClient:
        def table(self, name):
            raise Exception(f'Error 42P01: relation "public.{name}" does not exist')

    with pytest.raises(RoleProviderUnavailable):
        resolve_actor_permissions("admin@example.com", MissingTableClient())
