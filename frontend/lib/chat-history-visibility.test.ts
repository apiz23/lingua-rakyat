/* eslint-disable @typescript-eslint/no-explicit-any -- react-test-renderer has no bundled type declarations in this repo */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import React, { act } from "react"
// @ts-expect-error react-test-renderer ships without a declaration file
import renderer from "react-test-renderer"

const mocks = vi.hoisted(() => ({
  getChatHistory: vi.fn(),
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
}))

vi.mock("next/dynamic", () => ({
  __esModule: true,
  default: () => () => null,
}))

vi.mock("sonner", () => ({
  toast: {
    error: mocks.toastError,
    success: mocks.toastSuccess,
    info: vi.fn(),
  },
}))

vi.mock("lucide-react", () => {
  const icon = () => null
  return {
    ArrowLeft: icon,
    Check: icon,
    ChevronDown: icon,
    Cpu: icon,
    Download: icon,
    FileText: icon,
    History: icon,
    Languages: icon,
    Library: icon,
    MoreVertical: icon,
    Plus: icon,
    SlidersHorizontal: icon,
    Volume2: icon,
    X: icon,
  }
})

vi.mock("framer-motion", async () => {
  const ReactModule = await import("react")
  return {
    AnimatePresence: ({ children }: { children?: React.ReactNode }) =>
      ReactModule.createElement("div", null, children),
    motion: new Proxy(
      {},
      {
        get: () =>
          ({ children }: { children?: React.ReactNode }) =>
            ReactModule.createElement("div", null, children),
      }
    ),
    useReducedMotion: () => true,
  }
})

vi.mock("@/components/i18n", () => ({
  UiText: ({ text }: { text: string }) => text,
  useTranslations: () => (key: string) => key,
}))

vi.mock("@/components/language-provider", () => ({
  useLanguage: () => ({ language: "en", toggleLanguage: () => {} }),
}))

vi.mock("@/lib/utils", () => ({
  cn: (...values: Array<string | false | null | undefined>) =>
    values.filter(Boolean).join(" "),
}))

vi.mock("@/lib/i18n/chat", () => {
  const copy = new Proxy(
    {
      history: "SHOW_HISTORY_ITEM",
      hideHistory: "HIDE_HISTORY_ITEM",
      options: "OPTIONS",
    },
    {
      get: (target, key) =>
        key in target ? target[key as keyof typeof target] : String(key),
    }
  )
  return { CHAT_COPY: { en: copy, ms: copy, zh: copy } }
})

vi.mock("@/lib/api", () => ({
  DEFAULT_CHAT_MODEL_ID: "default-model",
  GROQ_MODELS: [],
  HistoryAuthorizationError: class HistoryAuthorizationError extends Error {
    constructor() {
      super("Sign in to access saved chat history")
      this.name = "HistoryAuthorizationError"
    }
  },
  askQuestionStream: vi.fn(async () => {}),
  clearChatHistory: vi.fn(async () => ({
    success: true,
    message: "cleared",
    deleted_rows: 0,
  })),
  getChatHistory: mocks.getChatHistory,
  listDocuments: vi.fn(async () => []),
}))

vi.mock("@/components/elements/ai-elements/chat/ai-chat", async () => {
  const ReactModule = await import("react")
  const Box = ({ children }: { children?: React.ReactNode }) =>
    ReactModule.createElement("div", null, children)
  return { AiChat: Box, AiChatBody: Box, AiChatFooter: Box }
})

vi.mock("@/components/ui/message-scroller", async () => {
  const ReactModule = await import("react")
  const Box = ({ children }: { children?: React.ReactNode }) =>
    ReactModule.createElement("div", null, children)
  return {
    MessageScroller: Box,
    MessageScrollerButton: () => null,
    MessageScrollerContent: Box,
    MessageScrollerItem: Box,
    MessageScrollerProvider: Box,
    MessageScrollerViewport: Box,
  }
})

vi.mock("@/components/ui/attachment", async () => {
  const ReactModule = await import("react")
  const Box = ({ children }: { children?: React.ReactNode }) =>
    ReactModule.createElement("div", null, children)
  return {
    Attachment: Box,
    AttachmentContent: Box,
    AttachmentDescription: Box,
    AttachmentMedia: Box,
    AttachmentTitle: Box,
  }
})

vi.mock("@/components/elements/ai-elements/chat/chat-input", async () => {
  const ReactModule = await import("react")
  return {
    ChatInput: ({ children }: { children?: React.ReactNode }) =>
      ReactModule.createElement("div", null, children),
  }
})

vi.mock("@/components/ui/popover", async () => {
  const ReactModule = await import("react")
  const Box = ({ children }: { children?: React.ReactNode }) =>
    ReactModule.createElement("div", null, children)
  return { Popover: Box, PopoverContent: Box, PopoverTrigger: Box }
})

vi.mock("@/components/ui/dropdown-menu", async () => {
  const ReactModule = await import("react")
  const Box = ({ children }: { children?: React.ReactNode }) =>
    ReactModule.createElement("div", null, children)
  return {
    DropdownMenu: Box,
    DropdownMenuContent: Box,
    DropdownMenuItem: ({
      children,
      onClick,
    }: {
      children?: React.ReactNode
      onClick?: () => void
    }) =>
      ReactModule.createElement(
        "button",
        { type: "button", onClick },
        children
      ),
    DropdownMenuLabel: Box,
    DropdownMenuSeparator: () => null,
    DropdownMenuTrigger: Box,
  }
})

vi.mock("@/components/chat-panel/message-cards", () => ({
  AIMessageCard: () => null,
  Message: ({ children }: { children?: React.ReactNode }) => children ?? null,
  TypingIndicator: () => null,
  UserMessageBubble: () => null,
}))

vi.mock("@/components/chat-panel/voice-mic-button", () => ({
  VoiceMicButton: () => null,
}))

vi.mock("@/components/chat-panel/empty-state", () => ({
  EmptyState: () => null,
}))

vi.mock("@/components/chat-panel/thread-history-panel", async () => {
  const ReactModule = await import("react")
  return {
    ThreadHistoryPanel: () =>
      ReactModule.createElement(
        "div",
        { "data-testid": "thread-history-panel" },
        "THREAD_PANEL"
      ),
  }
})

import ChatPanel from "@/components/chat-panel/index"

function textOf(node: any): string {
  return node.children
    .map((child: any) =>
      typeof child === "string"
        ? child
        : typeof child === "number"
          ? String(child)
          : textOf(child)
    )
    .join("")
}

function historyRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "h1",
    user_id: "user-1",
    session_id: "session-1",
    document_id: "doc-1",
    question: "What is this?",
    answer: "An answer",
    language: "en",
    sources: [],
    timestamp: "2026-12-18T08:00:00.000Z",
    confidence: 0.5,
    latency_ms: 10,
    ...overrides,
  }
}

const originalWindow = globalThis.window
const originalDocument = globalThis.document

const storage = new Map<string, string>()

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  storage.clear()
  mocks.getChatHistory.mockReset()
  mocks.toastError.mockReset()
  mocks.toastSuccess.mockReset()
  globalThis.window = {
    localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key),
    },
    setTimeout,
    clearTimeout,
  } as unknown as Window & typeof globalThis
  globalThis.document = {
    documentElement: { setAttribute: () => {} },
  } as unknown as Document
})

afterEach(() => {
  globalThis.window = originalWindow
  globalThis.document = originalDocument
})

async function renderPanel(): Promise<any> {
  const doc = { id: "doc-1", name: "Doc", status: "ready" }
  let root: any
  await act(async () => {
    root = renderer.create(
      React.createElement(ChatPanel, {
        selectedDoc: doc,
        documents: [doc],
        userId: "user-1",
        sessionId: "session-1",
      } as never)
    )
  })
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
  })
  return root!
}

describe("chat history visibility", () => {
  it("hides the history action and panel when there are no saved threads", async () => {
    mocks.getChatHistory.mockResolvedValue([])
    const root = await renderPanel()
    try {
      const buttons = root.root.findAllByType("button")
      const historyButtons = buttons.filter((button: any) => {
        const text = textOf(button)
        return text.includes("SHOW_HISTORY_ITEM") || text.includes("HIDE_HISTORY_ITEM")
      })
      expect(historyButtons).toHaveLength(0)
      expect(
        root.root.findAllByProps({ "data-testid": "thread-history-panel" })
      ).toHaveLength(0)
    } finally {
      await act(async () => root.unmount())
    }
  })

  it("shows the history action and panel when saved chats exist", async () => {
    mocks.getChatHistory.mockResolvedValue([historyRow()])
    const root = await renderPanel()
    try {
      const showButton = root.root
        .findAllByType("button")
        .find((button: any) => textOf(button).includes("SHOW_HISTORY_ITEM"))
      expect(showButton).toBeDefined()
      expect(
        root.root.findAllByProps({ "data-testid": "thread-history-panel" })
      ).toHaveLength(0)

      await act(async () => {
        showButton!.props.onClick()
      })

      expect(
        root.root.findAllByProps({ "data-testid": "thread-history-panel" })
      ).toHaveLength(1)
    } finally {
      await act(async () => root.unmount())
    }
  })

  it("handles signed-out history authorization failures silently", async () => {
    mocks.getChatHistory.mockRejectedValue(
      Object.assign(new Error("Sign in to access saved chat history"), {
        name: "HistoryAuthorizationError",
      })
    )
    const root = await renderPanel()
    try {
      expect(mocks.toastError).not.toHaveBeenCalled()
      expect(
        root.root
          .findAllByType("button")
          .some((button: any) => textOf(button).includes("SHOW_HISTORY_ITEM"))
      ).toBe(false)
      expect(
        root.root.findAllByProps({ "data-testid": "thread-history-panel" })
      ).toHaveLength(0)
    } finally {
      await act(async () => root.unmount())
    }
  })
})
