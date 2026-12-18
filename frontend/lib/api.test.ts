import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

type ApiModule = typeof import("@/lib/api")
type HttpModule = typeof import("@/lib/http")
type AuthModule = typeof import("@/lib/auth-token")

async function loadApi(options: { apiUrl?: string } = {}) {
  vi.resetModules()
  if (options.apiUrl === undefined) {
    process.env.NEXT_PUBLIC_API_URL = "https://api.example.test"
  } else {
    process.env.NEXT_PUBLIC_API_URL = options.apiUrl
  }
  delete (globalThis as { window?: unknown }).window
  const api = (await import("@/lib/api")) as ApiModule
  const http = (await import("@/lib/http")) as HttpModule
  const auth = (await import("@/lib/auth-token")) as AuthModule
  return { api, http, auth }
}

function json(status: number, body: unknown, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  })
}

const originalFetch = globalThis.fetch

beforeEach(() => {
  process.env.NEXT_PUBLIC_API_URL = "https://api.example.test"
})

afterEach(() => {
  globalThis.fetch = originalFetch
  vi.restoreAllMocks()
})

describe("askQuestionStream error mapping", () => {
  it("rethrows rate-limit errors instead of reporting offline", async () => {
    const { api, http } = await loadApi()
    const fetchMock = vi
      .fn()
      .mockResolvedValue(json(429, {}, { "Retry-After": "7" }))
    globalThis.fetch = fetchMock
    const events: Array<{ type: string; detail?: string }> = []

    await expect(
      api.askQuestionStream(
        "u",
        "d",
        "Doc",
        "s",
        "Q",
        "",
        true,
        false,
        (event) => events.push(event)
      )
    ).rejects.toMatchObject({
      name: http.ApiRateLimitError.name,
      status: 429,
      retryAfterSeconds: 7,
    })
    expect(events).toEqual([])
  })

  it("rethrows transport configuration errors instead of reporting offline", async () => {
    const { api, http } = await loadApi({ apiUrl: "" })
    const fetchMock = vi.fn()
    globalThis.fetch = fetchMock
    const events: Array<{ type: string }> = []

    await expect(
      api.askQuestionStream(
        "u",
        "d",
        "Doc",
        "s",
        "Q",
        "",
        true,
        false,
        (event) => events.push(event)
      )
    ).rejects.toBeInstanceOf(http.ApiTransportError)
    expect(fetchMock).not.toHaveBeenCalled()
    expect(events).toEqual([])
  })

  it("reports offline for a real network failure", async () => {
    const { api } = await loadApi()
    globalThis.fetch = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"))
    const events: Array<{ type: string; detail?: string }> = []

    await api.askQuestionStream(
      "u",
      "d",
      "Doc",
      "s",
      "Q",
      "",
      true,
      false,
      (event) => events.push(event),
      undefined,
      undefined,
      undefined,
      "ms"
    )

    expect(events).toEqual([
      {
        type: "error",
        detail:
          "Dokumen dan jawapan tersimpan tidak tersedia di luar talian. Sambung semula untuk meneruskan.",
      },
    ])
  })

  it("rethrows abort errors without emitting an offline event", async () => {
    const { api } = await loadApi()
    const fetchMock = vi.fn()
    globalThis.fetch = fetchMock
    const controller = new AbortController()
    controller.abort()
    const events: Array<{ type: string }> = []

    await expect(
      api.askQuestionStream(
        "u",
        "d",
        "Doc",
        "s",
        "Q",
        "",
        true,
        false,
        (event) => events.push(event),
        controller.signal
      )
    ).rejects.toMatchObject({ name: "AbortError" })
    expect(fetchMock).not.toHaveBeenCalled()
    expect(events).toEqual([])
  })
})

describe("getShare failure mapping", () => {
  const shared = {
    slug: "abc",
    question: "Q",
    answer: "A",
    sources: [],
    language: "en",
    created_at: "2026-01-01T00:00:00Z",
    confidence: 0.5,
    confidence_label: "",
    agency: "",
    evidence_linked: false,
  }

  it("returns null only for a missing share (404)", async () => {
    const { api } = await loadApi()
    globalThis.fetch = vi.fn().mockResolvedValue(json(404, { detail: "Share link not found" }))
    await expect(api.getShare("missing")).resolves.toBeNull()
  })

  it("throws for backend outage instead of reporting not found", async () => {
    const { api } = await loadApi()
    globalThis.fetch = vi
      .fn()
      .mockResolvedValue(json(503, { detail: "Share service unavailable" }))
    await expect(api.getShare("abc")).rejects.toThrow("Share service unavailable")
  })

  it("throws for rate limits and network failures", async () => {
    const { api, http } = await loadApi()
    globalThis.fetch = vi
      .fn()
      .mockResolvedValueOnce(json(429, {}, { "Retry-After": "3" }))
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))

    await expect(api.getShare("abc")).rejects.toBeInstanceOf(http.ApiRateLimitError)
    await expect(api.getShare("abc")).rejects.toThrow("Failed to fetch")
  })

  it("parses a successful shared answer", async () => {
    const { api } = await loadApi()
    globalThis.fetch = vi.fn().mockResolvedValue(json(200, shared))
    await expect(api.getShare("abc")).resolves.toEqual(shared)
  })
})

describe("getChatHistory authorization boundary", () => {
  it("surfaces 401 as HistoryAuthorizationError", async () => {
    const { api, auth } = await loadApi()
    auth.setAuthTokenGetter(async () => "token-1")
    globalThis.fetch = vi.fn().mockResolvedValue(json(401, { detail: "Sign-in required" }))
    await expect(
      api.getChatHistory({ userId: "u", documentId: "d", sessionId: "s" })
    ).rejects.toBeInstanceOf(api.HistoryAuthorizationError)
  })

  it("surfaces 403 as HistoryAuthorizationError", async () => {
    const { api, auth } = await loadApi()
    auth.setAuthTokenGetter(async () => "token-1")
    globalThis.fetch = vi.fn().mockResolvedValue(json(403, { detail: "Insufficient permission" }))
    await expect(
      api.getChatHistory({ userId: "u", documentId: "d", sessionId: "s" })
    ).rejects.toMatchObject({ name: "HistoryAuthorizationError" })
  })

  it("keeps non-auth failures as generic errors", async () => {
    const { api, auth } = await loadApi()
    auth.setAuthTokenGetter(async () => "token-1")
    globalThis.fetch = vi.fn().mockResolvedValue(json(500, { detail: "Boom" }))
    await expect(
      api.getChatHistory({ userId: "u", documentId: "d", sessionId: "s" })
    ).rejects.toThrow("Failed to fetch chat history")
  })
})
