"""Centralized, env-gated rate-limit values.

All endpoints key by client IP. At a demo booth, every visitor shares one public
IP, so the per-IP buckets fill quickly and judges hit HTTP 429 mid-demo. Set
BOOTH_MODE=true to switch to generous limits for the controlled demo, then false
again for normal public use.

Normal-mode values match the limits that were previously hard-coded on each
route, so behavior is unchanged unless BOOTH_MODE (or a per-limit override) is
set. Each value can be overridden directly with its own env var
(e.g. CHAT_RATE_LIMIT="500/minute"), which takes precedence over BOOTH_MODE.

When deployed behind reverse proxies (Vercel, Render, Cloudflare, nginx), the
raw client IP is the trusted proxy's IP, not the end user's. Forwarded headers
are only trusted when the direct peer is a configured trusted proxy
(``TRUSTED_PROXY_IPS``) or when ``TRUST_PROXY_HEADERS=true`` is set explicitly;
otherwise any caller could spoof its own rate-limit key.
"""

import ipaddress
import os

from fastapi import Request


def _trusted_proxy_networks() -> list:
    networks = []
    for entry in os.getenv("TRUSTED_PROXY_IPS", "").split(","):
        value = entry.strip()
        if not value:
            continue
        try:
            networks.append(ipaddress.ip_network(value, strict=False))
        except ValueError:
            continue
    return networks


def _trust_proxy_headers_explicitly() -> bool:
    return os.getenv("TRUST_PROXY_HEADERS", "false").strip().lower() == "true"


def _parse_ip(value: str):
    text = (value or "").strip()
    if not text:
        return None
    try:
        return ipaddress.ip_address(text)
    except ValueError:
        return None


def _in_networks(address, networks: list) -> bool:
    return any(
        address.version == network.version and address in network
        for network in networks
    )


def _is_trusted_proxy(peer: str) -> bool:
    if _trust_proxy_headers_explicitly():
        return True
    address = _parse_ip(peer)
    if address is None:
        return False
    return _in_networks(address, _trusted_proxy_networks())


def get_proxy_aware_remote_address(request: Request) -> str:
    """
    Resolve the original client IP without trusting unverified headers.

    Forwarded headers are consulted only when the immediate peer is a trusted
    proxy. ``X-Forwarded-For`` is walked from right to left: hops whose address
    matches ``TRUSTED_PROXY_IPS`` are skipped, and the first untrusted valid IP
    is the client. Leftmost entries are caller-controlled and are never used
    when a right-hand proxy hop is present. Missing, malformed or all-trusted
    chains fail closed to the direct peer address.
    """
    client = request.client
    peer = client.host if client is not None else "unknown"
    if not _is_trusted_proxy(peer):
        return peer

    networks = _trusted_proxy_networks()
    forwarded = request.headers.get("x-forwarded-for", "")
    if forwarded.strip():
        candidates = [part.strip() for part in forwarded.split(",")]
        for raw in reversed(candidates):
            address = _parse_ip(raw)
            if address is None:
                # Malformed right-hand hop: do not skip past it and trust a
                # caller-controlled left entry.
                return peer
            if _in_networks(address, networks):
                continue
            return str(address)
        return peer

    real_ip = request.headers.get("x-real-ip", "").strip()
    if real_ip:
        address = _parse_ip(real_ip)
        if address is not None and not _in_networks(address, networks):
            return str(address)
        return peer

    return peer


BOOTH_MODE = os.getenv("BOOTH_MODE", "false").lower() == "true"


def _limit(env_key: str, normal: str, booth: str) -> str:
    override = os.getenv(env_key, "").strip()
    if override:
        return override
    return booth if BOOTH_MODE else normal



GLOBAL_DEFAULT = _limit("GLOBAL_RATE_LIMIT", "200/minute", "2000/minute")


CHAT_LIMIT = _limit("CHAT_RATE_LIMIT", "30/minute", "300/minute")


VOICE_LIMIT = _limit("VOICE_RATE_LIMIT", "10/minute", "120/minute")


DOC_LIMIT = _limit("DOC_RATE_LIMIT", "10/minute", "120/minute")


PDF_URL_LIMIT = _limit("PDF_URL_RATE_LIMIT", "20/minute", "240/minute")


FEEDBACK_LIMIT = _limit("FEEDBACK_RATE_LIMIT", "60/minute", "300/minute")
