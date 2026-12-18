"""Forwarded headers must not let a caller choose its own rate-limit key."""

import os
import sys
from types import SimpleNamespace

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

import rate_limits


class FakeRequest:
    def __init__(self, peer: str, headers: dict[str, str]):
        self.client = SimpleNamespace(host=peer)
        self.headers = headers


def test_untrusted_peer_cannot_spoof_forwarded_for(monkeypatch):
    monkeypatch.delenv("TRUST_PROXY_HEADERS", raising=False)
    monkeypatch.delenv("TRUSTED_PROXY_IPS", raising=False)

    request = FakeRequest(
        "203.0.113.9", {"x-forwarded-for": "1.2.3.4, 5.6.7.8"}
    )

    assert rate_limits.get_proxy_aware_remote_address(request) == "203.0.113.9"


def test_trusted_proxy_uses_rightmost_forwarded_hop(monkeypatch):
    monkeypatch.setenv("TRUSTED_PROXY_IPS", "10.0.0.0/8")

    request = FakeRequest(
        "10.1.2.3", {"x-forwarded-for": "1.2.3.4, 203.0.113.9"}
    )

    assert rate_limits.get_proxy_aware_remote_address(request) == "203.0.113.9"


def test_explicit_trust_switch_allows_forwarded_headers(monkeypatch):
    monkeypatch.setenv("TRUST_PROXY_HEADERS", "true")
    monkeypatch.delenv("TRUSTED_PROXY_IPS", raising=False)

    request = FakeRequest("198.51.100.7", {"x-real-ip": "203.0.113.10"})

    assert rate_limits.get_proxy_aware_remote_address(request) == "203.0.113.10"


def test_trusted_proxy_chain_skips_configured_proxy_hops(monkeypatch):
    monkeypatch.delenv("TRUST_PROXY_HEADERS", raising=False)
    monkeypatch.setenv("TRUSTED_PROXY_IPS", "10.0.0.0/8, 172.16.0.0/12")

    request = FakeRequest(
        "10.1.2.3",
        {"x-forwarded-for": "198.51.100.4, 172.16.5.6, 10.20.30.40"},
    )

    assert rate_limits.get_proxy_aware_remote_address(request) == "198.51.100.4"


def test_trusted_proxy_stops_at_closest_untrusted_hop(monkeypatch):
    monkeypatch.delenv("TRUST_PROXY_HEADERS", raising=False)
    monkeypatch.setenv("TRUSTED_PROXY_IPS", "10.0.0.0/8")

    request = FakeRequest(
        "10.1.2.3",
        {"x-forwarded-for": "1.2.3.4, 198.51.100.1, 203.0.113.9"},
    )

    assert rate_limits.get_proxy_aware_remote_address(request) == "203.0.113.9"


def test_trusted_proxy_does_not_skip_past_malformed_hop(monkeypatch):
    monkeypatch.delenv("TRUST_PROXY_HEADERS", raising=False)
    monkeypatch.setenv("TRUSTED_PROXY_IPS", "10.0.0.0/8")

    request = FakeRequest(
        "10.1.2.3",
        {"x-forwarded-for": "203.0.113.9, not-an-ip"},
    )

    assert rate_limits.get_proxy_aware_remote_address(request) == "10.1.2.3"


def test_trusted_proxy_all_trusted_hops_falls_back_to_peer(monkeypatch):
    monkeypatch.delenv("TRUST_PROXY_HEADERS", raising=False)
    monkeypatch.setenv("TRUSTED_PROXY_IPS", "10.0.0.0/8")

    request = FakeRequest(
        "10.1.2.3",
        {"x-forwarded-for": "10.0.0.1, 10.0.0.2"},
    )

    assert rate_limits.get_proxy_aware_remote_address(request) == "10.1.2.3"


def test_invalid_x_real_ip_falls_back_to_peer(monkeypatch):
    monkeypatch.setenv("TRUST_PROXY_HEADERS", "true")
    monkeypatch.delenv("TRUSTED_PROXY_IPS", raising=False)

    request = FakeRequest("198.51.100.7", {"x-real-ip": "attacker-controlled"})

    assert rate_limits.get_proxy_aware_remote_address(request) == "198.51.100.7"


def test_explicit_trust_still_skips_configured_proxy_hops(monkeypatch):
    monkeypatch.setenv("TRUST_PROXY_HEADERS", "true")
    monkeypatch.setenv("TRUSTED_PROXY_IPS", "10.0.0.0/8")

    request = FakeRequest(
        "198.51.100.7",
        {"x-forwarded-for": "198.51.100.20, 10.0.0.9"},
    )

    assert rate_limits.get_proxy_aware_remote_address(request) == "198.51.100.20"
