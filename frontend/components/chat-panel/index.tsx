"use client"

import { UiText, useTranslations } from "@/components/i18n"
import React, { useEffect, useRef, useState } from "react"
import { AnimatePresence } from "framer-motion"
import {
  ChatHistoryMessage,
  DEFAULT_CHAT_MODEL_ID,
  Document,
  GROQ_MODELS,
  HistoryAuthorizationError,
  askQuestionStream,
  clearChatHistory,
  getChatHistory,
  listDocuments,
} from "@/lib/api"
import { toast } from "sonner"
import { cn } from "@/lib/utils"
import { useLanguage } from "@/components/language-provider"
import { CHAT_COPY } from "@/lib/i18n/chat"
import {
  useLocalStorageBoolean,
  useLocalStorageString,
} from "@/hooks/useLocalStorageSetting"
import { createIdentityLifecycle } from "@/lib/identity-lifecycle"
import {
  AiChat,
  AiChatBody,
  AiChatFooter,
} from "@/components/elements/ai-elements/chat/ai-chat"
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from "@/components/ui/message-scroller"
import {
  Attachment,
  AttachmentContent,
  AttachmentDescription,
  AttachmentMedia,
  AttachmentTitle,
} from "@/components/ui/attachment"
import { ChatInput } from "@/components/elements/ai-elements/chat/chat-input"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  ArrowLeft,
  Check,
  ChevronDown,
  Cpu,
  Download,
  FileText,
  History,
  Languages,
  Library,
  MoreVertical,
  Plus,
  SlidersHorizontal,
  Volume2,
  X,
} from "lucide-react"
import dynamic from "next/dynamic"
import {
  AIMessageCard,
  Message,
  TypingIndicator,
  UserMessageBubble,
} from "./message-cards"
import { VoiceMicButton } from "./voice-mic-button"
import { EmptyState } from "./empty-state"
import { ThreadHistoryPanel, type ChatThread } from "./thread-history-panel"

const PdfPanel = dynamic(() => import("./pdf-panel"), { ssr: false })

function shortModelLabel(modelId: string): string {
  if (!modelId) return "Auto"
  const known = GROQ_MODELS.find((m) => m.id === modelId)
  if (known) return known.label
  return modelId
}

function makeIdempotencyKey(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID()
  }
  return `lr-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`
}

interface ChatPanelProps {
  selectedDoc: Document | null
  sessionId?: string | null
  userId?: string
  onBack?: () => void
  composerTop?: React.ReactNode
  emptyState?: React.ReactNode
  initialQuestion?: string
  documents?: Document[] // shared list from parent's useDocuments — skips internal fetch when provided
  docsLoading?: boolean
}

function mapHistoryRowToMessage(row: ChatHistoryMessage): Message {
  return {
    id: row.id,
    question: row.question,
    answer: row.answer,
    sources: row.sources ?? [],
    timestamp: row.timestamp,
    language: row.language,
    confidence: row.confidence ?? 0,
    confidence_label: row.confidence_label,
    latency_ms: row.latency_ms ?? 0,
    cached: true,
    model_used: row.model_used,
    sufficient_evidence: row.sufficient_evidence ?? true,
    faithfulness: row.faithfulness ?? null,
    confidence_explanation: row.confidence_explanation,
    verification: row.verification ?? null,
  }
}

function buildThreads(history: ChatHistoryMessage[]): ChatThread[] {
  const bySession = new Map<string, ChatThread>()

  for (const row of history) {
    const existing = bySession.get(row.session_id)

    if (!existing) {
      bySession.set(row.session_id, {
        sessionId: row.session_id,
        lastUpdated: row.timestamp,
        previewQuestion: row.question,
        messageCount: 1,
      })
      continue
    }

    existing.messageCount += 1
    if (
      new Date(row.timestamp).getTime() >
      new Date(existing.lastUpdated).getTime()
    ) {
      existing.lastUpdated = row.timestamp
      existing.previewQuestion = row.question
    }
  }

  return Array.from(bySession.values()).sort(
    (a, b) =>
      new Date(b.lastUpdated).getTime() - new Date(a.lastUpdated).getTime()
  )
}

interface PdfViewerState {
  page: number
  highlightText: string | null
  documentId?: string
  docName?: string
}

export default function ChatPanel({
  selectedDoc,
  sessionId: externalSessionId,
  userId: externalUserId,
  onBack,
  composerTop,
  emptyState,
  initialQuestion,
  documents: externalDocuments,
  docsLoading: externalDocsLoading,
}: ChatPanelProps) {
  const t = useTranslations()

  const { language, toggleLanguage } = useLanguage()

  const createSessionId = (documentId: string) =>
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `lr-session-${documentId}-${Date.now()}`

  const persistSessionId = (documentId: string, nextSessionId: string) => {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(
        `lr-chat-session-id:${documentId}`,
        nextSessionId
      )
    }
  }

  const [messages, setMessages] = useState<Message[]>([])
  const [input, setInput] = useState("")
  const [loading, setLoading] = useState(false)
  const [expandedSources, setExpandedSources] = useState<Set<string>>(new Set())
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [showHistory, setShowHistory] = useState(false)
  const [userId, setUserId] = useState(externalUserId ?? "")
  const [sessionId, setSessionId] = useState("")
  const [readyDocs, setReadyDocs] = useState<Document[]>([])
  const readyDocIds = readyDocs.map((d) => d.id)
  const allDocsCount = Math.min(readyDocIds.length, 20)
  const [mentionDoc, setMentionDoc] = useState<Document | null>(null)
  const [mentionQuery, setMentionQuery] = useState<string | null>(null)
  const [mentionIndex, setMentionIndex] = useState(0)
  const [historyLoading, setHistoryLoading] = useState(false)
  const [documentHistory, setDocumentHistory] = useState<ChatHistoryMessage[]>(
    []
  )
  const threads = buildThreads(documentHistory)
  const hasSavedHistory = threads.length > 0

  const [selectedPopoverModel, setSelectedPopoverModel] =
    useLocalStorageString("lr-chat-model", DEFAULT_CHAT_MODEL_ID, (raw) =>
      raw.trim() ? raw : undefined
    )

  useEffect(() => {
    if (window.localStorage.getItem("lr-chat-model-migrated-v2")) return
    window.localStorage.setItem("lr-chat-model-migrated-v2", "true")
    const dead = [
      "llama-3.3-70b-versatile",
      "meta-llama/llama-4-scout-17b-16e-instruct",
      "qwen/qwen3-32b",
      "groq/compound",
      "groq/compound-mini",
    ]
    setSelectedPopoverModel((prev) =>
      dead.includes(prev) ? DEFAULT_CHAT_MODEL_ID : prev
    )
  }, [setSelectedPopoverModel])
  const [enableQueryAugmentation, setEnableQueryAugmentation] =
    useLocalStorageBoolean("lr-augmentation", true)
  const [askAllDocs, setAskAllDocs] = useLocalStorageBoolean(
    "lr-ask-all-docs",
    true
  )
  const [textSize, setTextSize] = useLocalStorageString<"normal" | "large">(
    "lr-text-size",
    "normal",
    (raw) => (raw === "normal" || raw === "large" ? raw : undefined)
  )
  const largeText = textSize === "large"
  const [autoSpeak, setAutoSpeak] = useLocalStorageBoolean(
    "lingua-autospeak",
    false
  )
  const [simpleMode, setSimpleMode] = useLocalStorageBoolean(
    "lr-simple-mode",
    true
  )

  const [pdfViewerState, setPdfViewerState] = useState<PdfViewerState | null>(
    null
  )

  const toggleAutoSpeak = () => setAutoSpeak((prev) => !prev)

  const handleOpenPdf = React.useCallback(
    (
      page: number,
      text: string | null,
      documentId?: string,
      docName?: string
    ) => {
      setPdfViewerState({ page, highlightText: text, documentId, docName })
    },
    []
  )

  const handleClosePdf = React.useCallback(() => {
    setPdfViewerState(null)
  }, [])

  const copy = CHAT_COPY[language]

  const [rateLimitedUntil, setRateLimitedUntil] = useState<number | null>(null)
  const [rateLimitSecondsLeft, setRateLimitSecondsLeft] = useState(0)

  const inputRef = useRef<HTMLTextAreaElement>(null)
  const isMountedRef = useRef(true)
  const historyAbortRef = useRef<AbortController | null>(null)
  const [lifetime] = useState(createIdentityLifecycle)

  useEffect(() => {
    isMountedRef.current = true
    return () => {
      isMountedRef.current = false
      lifetime.invalidate()
    }
  }, [lifetime])

  useEffect(() => {
    document.documentElement.setAttribute("data-text-size", textSize)
  }, [textSize])

  useEffect(() => {
    if (externalDocuments) {
      setReadyDocs(externalDocuments.filter((d) => d.status === "ready"))
      return
    }

    let active = true
    listDocuments()
      .then((docs) => {
        if (!active) return
        setReadyDocs(docs.filter((d) => d.status === "ready"))
      })
      .catch(() => {
      })
    return () => {
      active = false
    }
  }, [selectedDoc, externalDocuments])

  useEffect(() => {
    if (!rateLimitedUntil) return
    const interval = setInterval(() => {
      const left = Math.ceil((rateLimitedUntil - Date.now()) / 1000)
      if (left <= 0) {
        setRateLimitedUntil(null)
        setRateLimitSecondsLeft(0)
      } else {
        setRateLimitSecondsLeft(left)
      }
    }, 500)
    return () => clearInterval(interval)
  }, [rateLimitedUntil])

  useEffect(() => {
    if (inputRef.current) {
      inputRef.current.style.height = "auto"
      inputRef.current.style.height = `${inputRef.current.scrollHeight}px`
    }
  }, [input])

  useEffect(() => {
    if (externalUserId) return

    const userStorageKey = "lr-user-id"
    const existingUser =
      typeof window !== "undefined"
        ? window.localStorage.getItem(userStorageKey)
        : null

    if (existingUser) {
      setUserId(existingUser)
      return
    }

    const nextUserId =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `lr-user-${Date.now()}`

    if (typeof window !== "undefined") {
      window.localStorage.setItem(userStorageKey, nextUserId)
    }

    setUserId(nextUserId)
  }, [externalUserId])

  useEffect(() => {
    setPdfViewerState(null)

    if (externalSessionId !== undefined) {
      if (externalSessionId) {
        setSessionId(externalSessionId)
        return
      }
      setMessages([])
      setExpandedSources(new Set())
      setDocumentHistory([])
      setShowHistory(false)
      setSessionId(selectedDoc ? createSessionId(selectedDoc.id) : "")
      return
    }

    if (!selectedDoc) {
      setMessages([])
      setExpandedSources(new Set())
      setSessionId("")
      setDocumentHistory([])
      setShowHistory(false)
      return
    }

    if (typeof window === "undefined") return

    const storageKey = `lr-chat-session-id:${selectedDoc.id}`
    const existingSession = window.localStorage.getItem(storageKey)

    if (existingSession) {
      setSessionId(existingSession)
      return
    }

    const nextSessionId = createSessionId(selectedDoc.id)
    window.localStorage.setItem(storageKey, nextSessionId)
    setSessionId(nextSessionId)
  }, [selectedDoc, externalSessionId])

  const initialQuestionFiredRef = useRef(false)

  useEffect(() => {
    initialQuestionFiredRef.current = false
  }, [initialQuestion, selectedDoc?.id])

  useEffect(() => {
    if (!initialQuestion || !selectedDoc || !userId || !sessionId) return
    if (initialQuestionFiredRef.current) return
    initialQuestionFiredRef.current = true
    const timer = window.setTimeout(
      () => submitQuestionRef.current(initialQuestion),
      300
    )
    return () => window.clearTimeout(timer)
  }, [initialQuestion, selectedDoc, userId, sessionId])

  useEffect(() => {
    if (!selectedDoc || !hasSavedHistory) setShowHistory(false)
  }, [selectedDoc, hasSavedHistory])

  useEffect(() => {
    if (!selectedDoc || !userId || !sessionId) return

    historyAbortRef.current?.abort()
    const controller = new AbortController()
    historyAbortRef.current = controller
    let active = true
    setHistoryLoading(true)

    getChatHistory({
      userId,
      documentId: selectedDoc.id,
      signal: controller.signal,
    })
      .then((history) => {
        if (!active || controller.signal.aborted) return
        setDocumentHistory(history)
        const ordered = [...history]
          .filter((row) => row.session_id === sessionId)
          .reverse()
          .map(mapHistoryRowToMessage)
        setMessages(ordered)
        setExpandedSources(new Set())
      })
      .catch((error) => {
        if (!active || controller.signal.aborted) return
        if (error instanceof Error && error.name === "AbortError") return
        if (
          error instanceof HistoryAuthorizationError ||
          (error instanceof Error &&
            error.name === "HistoryAuthorizationError")
        ) {
          setDocumentHistory([])
          return
        }
        setMessages([])
        toast.error(copy.historyLoadError, {
          description: error instanceof Error ? error.message : copy.retryLater,
        })
      })
      .finally(() => {
        if (active && !controller.signal.aborted) setHistoryLoading(false)
      })

    return () => {
      active = false
      controller.abort()
    }
  }, [copy.historyLoadError, copy.retryLater, selectedDoc, sessionId, userId])

  const submitQuestion = async (questionOverride?: string) => {
    if (!selectedDoc) {
      toast.error(copy.selectDocFirst)
      return
    }

    if (!userId) {
      toast.error(copy.userNotReady)
      return
    }

    if (!sessionId) {
      toast.error(copy.sessionNotReady)
      return
    }

    const question = (questionOverride ?? input).trim()
    if (!question || loading) return

    if (rateLimitedUntil && Date.now() < rateLimitedUntil) {
      toast.error(copy.tooManyQuestions, {
        description: `${copy.waitAgain} ${rateLimitSecondsLeft} ${copy.seconds}`,
      })
      return
    }

    const requestLifetime = lifetime.begin()
    historyAbortRef.current?.abort()
    setHistoryLoading(false)
    setInput("")
    setMentionQuery(null)
    setLoading(true)

    if (inputRef.current) {
      inputRef.current.style.height = "auto"
    }

    const timestamp = new Date().toISOString()
    const msgId =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `msg-${Date.now()}-${Math.random().toString(36).slice(2)}`
    let messageAdded = false

    setMessages((prev) => [
      ...prev,
      {
        id: msgId,
        question,
        answer: "",
        sources: [],
        timestamp,
        language,
        confidence: 0,
        latency_ms: 0,
        cached: false,
        sufficient_evidence: true,
        isStreaming: true,
      },
    ])
    messageAdded = true

    try {
      const chatHistory = messages
        .filter((m) => !m.isStreaming && m.answer)
        .slice(-3)
        .map((m) => ({ question: m.question, answer: m.answer.slice(0, 400) }))

      const multiDocIds = mentionDoc
        ? [mentionDoc.id]
        : askAllDocs && readyDocIds.length > 1
          ? Array.from(new Set([selectedDoc.id, ...readyDocIds])).slice(0, 20)
          : []

      await askQuestionStream(
        userId,
        selectedDoc.id,
        selectedDoc.name,
        sessionId,
        question,
        selectedPopoverModel,
        enableQueryAugmentation,
        false,
        (event) => {
          if (!requestLifetime.current()) return
          switch (event.type) {
            case "start":
              return

            case "retrieval": {
              if (!messageAdded) {
                messageAdded = true
                setMessages((prev) => [
                  ...prev,
                  {
                    id: msgId,
                    question,
                    answer: "",
                    sources: [],
                    timestamp,
                    language: event.language,
                    confidence: 0,
                    latency_ms: 0,
                    cached: false,
                    sufficient_evidence: event.sufficient_evidence ?? true,
                    isStreaming: true,
                  },
                ])
                return
              }

              setMessages((prev) => {
                const last = prev[prev.length - 1]
                if (!last || last.id !== msgId) return prev

                return [
                  ...prev.slice(0, -1),
                  {
                    ...last,
                    language: event.language,
                    sufficient_evidence:
                      event.sufficient_evidence ?? last.sufficient_evidence,
                  },
                ]
              })
              return
            }

            case "verifying": {
              if (!messageAdded) {
                messageAdded = true
                setMessages((prev) => [
                  ...prev,
                  {
                    id: msgId,
                    question,
                    answer: "",
                    sources: [],
                    timestamp,
                    language: "en",
                    confidence: 0,
                    latency_ms: 0,
                    cached: false,
                    sufficient_evidence: true,
                    isStreaming: true,
                    verifying: true,
                  },
                ])
                return
              }
              setMessages((prev) => {
                const last = prev[prev.length - 1]
                if (!last || last.id !== msgId) return prev
                return [...prev.slice(0, -1), { ...last, verifying: true }]
              })
              return
            }

            case "token": {
              if (!messageAdded) {
                messageAdded = true
                setMessages((prev) => [
                  ...prev,
                  {
                    id: msgId,
                    question,
                    answer: event.text,
                    sources: [],
                    timestamp,
                    language: "en",
                    confidence: 0,
                    latency_ms: 0,
                    cached: false,
                    sufficient_evidence: true,
                    isStreaming: true,
                  },
                ])
                return
              }

              setMessages((prev) => {
                const last = prev[prev.length - 1]
                if (!last || last.id !== msgId) return prev
                return [
                  ...prev.slice(0, -1),
                  { ...last, answer: last.answer + event.text },
                ]
              })
              return
            }

            case "complete": {
              const completedMessage: Message = {
                id: msgId,
                question,
                answer: event.answer,
                sources: event.sources,
                timestamp,
                language: event.language,
                confidence: event.confidence,
                confidence_label: event.confidence_label,
                latency_ms: event.latency_ms,
                cached: event.cached,
                model_used: event.model_used,
                sufficient_evidence: event.sufficient_evidence,
                evidence_mode: event.evidence_mode,
                faithfulness: event.faithfulness ?? null,
                confidence_explanation: event.confidence_explanation,
                verification: event.verification ?? null,
                isStreaming: false,
                verifying: false,
              }

              setMessages((prev) => {
                if (!messageAdded) return [...prev, completedMessage]

                let index = -1
                for (let i = prev.length - 1; i >= 0; i -= 1) {
                  if (prev[i].id === msgId) {
                    index = i
                    break
                  }
                }

                if (index === -1) return [...prev, completedMessage]

                return [
                  ...prev.slice(0, index),
                  completedMessage,
                  ...prev.slice(index + 1),
                ]
              })

              setDocumentHistory((prev) => [
                {
                  id: `${sessionId}-${timestamp}`,
                  user_id: userId,
                  session_id: sessionId,
                  document_id: selectedDoc.id,
                  question,
                  answer: event.answer,
                  language: event.language,
                  sources: event.sources,
                  timestamp,
                  confidence: event.confidence,
                  confidence_label: event.confidence_label,
                  latency_ms: event.latency_ms,
                  model_used: event.model_used,
                  sufficient_evidence: event.sufficient_evidence,
                  faithfulness: event.faithfulness ?? null,
                  confidence_explanation: event.confidence_explanation,
                },
                ...prev,
              ])
              return
            }

            case "sources":
              return

            case "suggestions": {
              setMessages((prev) => {
                let idx = -1
                for (let i = prev.length - 1; i >= 0; i -= 1) {
                  if (prev[i].id === msgId) {
                    idx = i
                    break
                  }
                }
                if (idx === -1) return prev
                return [
                  ...prev.slice(0, idx),
                  { ...prev[idx], suggestions: event.questions },
                  ...prev.slice(idx + 1),
                ]
              })
              return
            }

            case "error": {
              if (messageAdded) {
                setMessages((prev) =>
                  prev.filter((message) => message.id !== msgId)
                )
              }

              const detail = event.detail
              const isRateLimit =
                detail.toLowerCase().includes("rate limit") ||
                detail.toLowerCase().includes("too many") ||
                detail.includes("429")

              if (isRateLimit) {
                const match = detail.match(/(\d+(?:\.\d+)?)\s*s\b/)
                const waitSeconds = match
                  ? Math.ceil(parseFloat(match[1]))
                  : 30
                setRateLimitedUntil(Date.now() + waitSeconds * 1000)
                setRateLimitSecondsLeft(waitSeconds)

                toast.error(copy.tooManyQuestions, {
                  description: `${copy.waitAgain} ${waitSeconds} ${copy.seconds}`,
                  duration: 8000,
                })
                return
              }

              toast.error(copy.answerError, {
                description: detail || copy.retryLater,
              })
              return
            }

            default: {
              const _exhaustive: never = event
              void _exhaustive
            }
          }
        },
        requestLifetime.signal,
        chatHistory, // multi-turn context
        multiDocIds, // multi-document scope (empty = single doc)
        language,
        userId.startsWith("user_") ? makeIdempotencyKey() : undefined
      )
    } catch (error) {
      if (!requestLifetime.current()) return
      if (messageAdded) {
        setMessages((prev) => prev.filter((message) => message.id !== msgId))
      }

      const message =
        error instanceof Error ? error.message : "Please try again"

      if (message.toLowerCase().includes("too many requests")) {
        const waitSeconds = parseInt(message.match(/\d+/)?.[0] ?? "60", 10)
        setRateLimitedUntil(Date.now() + waitSeconds * 1000)
        setRateLimitSecondsLeft(waitSeconds)
        toast.error(copy.tooManyQuestions, {
          description: `${copy.waitAgain} ${waitSeconds} ${copy.seconds}`,
          duration: 6000,
        })
      } else {
        toast.error(copy.answerError, { description: message })
      }
    } finally {
      if (requestLifetime.current()) setLoading(false)
      requestLifetime.finish()
    }
  }

  const submitQuestionRef = useRef(submitQuestion)
  submitQuestionRef.current = submitQuestion

  const handleSuggestionClick = React.useCallback((suggestion: string) => {
    submitQuestionRef.current(suggestion)
  }, [])

  const toggleSources = React.useCallback((messageId: string) => {
    setExpandedSources((prev) => {
      const next = new Set(prev)

      if (next.has(messageId)) {
        next.delete(messageId)
      } else {
        next.add(messageId)
      }

      return next
    })
  }, [])

  const exportChatHistory = () => {
    if (!messages.length) return
    const lines: string[] = [
      `# Chat History — ${selectedDoc?.name ?? "Document"}`,
      `# Session: ${sessionId}`,
      `# Exported: ${new Date().toLocaleString()}`,
      `# Messages: ${messages.length}`,
      ``,
    ]
    messages.forEach((msg, i) => {
      lines.push(`## ${i + 1}. ${msg.question}`)
      lines.push(``)
      lines.push(msg.answer)
      if (msg.sources.length > 0) {
        lines.push(``)
        lines.push(`**Sources:**`)
        msg.sources.forEach((src, si) => {
          lines.push(
            `  ${si + 1}. Page ${src.page_start ?? "?"} — ${src.section_title || "Unknown section"} (score: ${src.score.toFixed(2)})`
          )
        })
      }
      lines.push(``)
      lines.push(`---`)
      lines.push(``)
    })
    const blob = new Blob([lines.join("\n")], { type: "text/markdown" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `chat-${(selectedDoc?.name ?? "history").replace(/\.pdf$/i, "")}-${new Date().toISOString().split("T")[0]}.md`
    a.click()
    URL.revokeObjectURL(url)
  }

  const copiedToastRef = useRef(copy.copied)
  copiedToastRef.current = copy.copied

  const copyToClipboard = React.useCallback(
    async (text: string, id: string) => {
      const requestLifetime = lifetime.begin()
      try {
        await navigator.clipboard.writeText(text)
        if (!requestLifetime.current()) return
        setCopiedId(id)
        window.setTimeout(() => {
          if (requestLifetime.current()) setCopiedId(null)
          requestLifetime.finish()
        }, 2000)
        toast.success(copiedToastRef.current)
      } catch {
        requestLifetime.finish()
      }
    },
    [lifetime]
  )

  const handleSelectThread = (nextSessionId: string) => {
    if (!selectedDoc) return
    lifetime.invalidate()
    historyAbortRef.current?.abort()
    setMessages([])
    setDocumentHistory([])
    setInput("")
    setPdfViewerState(null)
    setMentionDoc(null)
    setLoading(false)
    persistSessionId(selectedDoc.id, nextSessionId)
    setSessionId(nextSessionId)
    setShowHistory(false)
  }

  const mentionMatches = React.useMemo(() => {
    if (mentionQuery === null) return []
    const q = mentionQuery.toLowerCase()
    return readyDocs.filter((d) => d.name.toLowerCase().includes(q)).slice(0, 6)
  }, [mentionQuery, readyDocs])

  const handleInputChange = (next: string) => {
    setInput(next)
    const match = next.match(/@([^\s@]*)$/)
    setMentionQuery(match && readyDocs.length > 0 ? match[1] : null)
    setMentionIndex(0)
  }

  const selectMention = (doc: Document) => {
    setMentionDoc(doc)
    setInput((prev) => prev.replace(/@([^\s@]*)$/, "").trimEnd())
    setMentionQuery(null)
    inputRef.current?.focus()
  }

  const handleMentionKeyDown = (e: React.KeyboardEvent) => {
    if (mentionQuery === null) return
    if (e.key === "Escape") {
      e.stopPropagation()
      setMentionQuery(null)
      return
    }
    if (mentionMatches.length === 0) return
    if (e.key === "ArrowDown") {
      e.preventDefault()
      e.stopPropagation()
      setMentionIndex((i) => (i + 1) % mentionMatches.length)
    } else if (e.key === "ArrowUp") {
      e.preventDefault()
      e.stopPropagation()
      setMentionIndex(
        (i) => (i - 1 + mentionMatches.length) % mentionMatches.length
      )
    } else if (e.key === "Enter" || e.key === "Tab") {
      e.preventDefault()
      e.stopPropagation()
      selectMention(mentionMatches[mentionIndex])
    }
  }

  const handleNewChat = () => {
    if (!selectedDoc) return
    lifetime.invalidate()
    historyAbortRef.current?.abort()

    const nextSessionId = createSessionId(selectedDoc.id)
    persistSessionId(selectedDoc.id, nextSessionId)
    setSessionId(nextSessionId)
    setMessages([])
    setExpandedSources(new Set())
    setInput("")
    setDocumentHistory([])
    setPdfViewerState(null)
    setMentionDoc(null)
    setLoading(false)
    setShowHistory(false)
    toast.success(copy.newChatStarted)
  }

  const clearChat = async () => {
    if (!selectedDoc || !userId || !sessionId) return
    const requestLifetime = lifetime.begin()
    try {
      const result = await clearChatHistory({
        documentId: selectedDoc.id,
        userId,
        sessionId,
        signal: requestLifetime.signal,
      })
      if (!requestLifetime.current()) return
      setDocumentHistory((prev) =>
        prev.filter(
          (row) =>
            !(
              row.document_id === selectedDoc.id && row.session_id === sessionId
            )
        )
      )

      setMessages([])
      setExpandedSources(new Set())

      toast.success(
        result.deleted_rows > 0 ? copy.cleared : copy.nothingToClear
      )
    } catch (error) {
      if (!requestLifetime.current()) return
      toast.error(copy.clearError, {
        description: error instanceof Error ? error.message : copy.retryLater,
      })
    } finally {
      requestLifetime.finish()
    }
  }

  const chatStatus = loading ? "streaming" : "ready"

  const docPublicUrl = selectedDoc?.public_url ?? null
  const pdfOpen = pdfViewerState !== null

  return (
    <div className="flex h-full min-h-0 bg-background">
      <AiChat status={chatStatus} className="h-full min-w-0 flex-1 font-sans">
        <AiChatBody className="min-h-0">
          {selectedDoc && showHistory && hasSavedHistory ? (
            <div className="mx-auto w-full max-w-5xl px-4 pt-3 sm:px-10 sm:pt-6">
              <AnimatePresence>
                <ThreadHistoryPanel
                  threads={threads}
                  activeSessionId={sessionId}
                  copy={copy}
                  onSelectThread={handleSelectThread}
                  onNewChat={handleNewChat}
                />
              </AnimatePresence>
            </div>
          ) : null}

          {selectedDoc && !historyLoading && messages.length > 0 ? (
            <MessageScrollerProvider
              autoScroll
              defaultScrollPosition="last-anchor"
              scrollPreviousItemPeek={64}
            >
              <MessageScroller>
                <MessageScrollerViewport className="scrollbar-thumb-muted scrollbar-track-transparent">
                  <MessageScrollerContent
                    aria-busy={loading}
                    className="mx-auto w-full max-w-5xl gap-3 px-4 py-3 sm:gap-4 sm:px-10 sm:py-6"
                  >
                    {messages.map((message, index) => (
                      <React.Fragment key={message.id}>
                        <MessageScrollerItem
                          messageId={`${message.id}-q`}
                          scrollAnchor
                        >
                          <UserMessageBubble
                            message={message}
                            copiedId={copiedId}
                            copyToClipboard={copyToClipboard}
                          />
                        </MessageScrollerItem>
                        <MessageScrollerItem messageId={message.id}>
                          <AIMessageCard
                            message={message}
                            isLatest={index === messages.length - 1}
                            expandedSources={expandedSources}
                            toggleSources={toggleSources}
                            copiedId={copiedId}
                            copyToClipboard={copyToClipboard}
                            docPublicUrl={selectedDoc?.public_url ?? undefined}
                            autoSpeak={autoSpeak}
                            onOpenPdf={handleOpenPdf}
                            onSuggestionClick={handleSuggestionClick}
                            sessionId={sessionId}
                            docId={selectedDoc?.id}
                            simpleMode={simpleMode}
                          />
                        </MessageScrollerItem>
                      </React.Fragment>
                    ))}

                    {loading &&
                    !messages.some((message) => message.isStreaming) ? (
                      <MessageScrollerItem messageId="typing-indicator">
                        <TypingIndicator />
                      </MessageScrollerItem>
                    ) : null}
                  </MessageScrollerContent>
                </MessageScrollerViewport>
                <MessageScrollerButton />
              </MessageScroller>
            </MessageScrollerProvider>
          ) : (
            <div className="scrollbar-thin scrollbar-thumb-muted scrollbar-track-transparent h-full overflow-y-auto overscroll-contain">
              <div className="mx-auto max-w-5xl px-4 py-3 sm:px-10 sm:py-6">
                {(() => {
                  const docsLoadingState = externalDocsLoading ?? false
                  if (
                    docsLoadingState ||
                    readyDocs.length === 0 ||
                    (selectedDoc && !historyLoading)
                  ) {
                    return (
                      <EmptyState
                        onChipClick={(q) => submitQuestion(q)}
                        readyDocs={readyDocs}
                        docsLoading={docsLoadingState}
                      />
                    )
                  }
                  if (!selectedDoc) {
                    return (
                      emptyState ?? (
                        <div className="flex min-h-[60vh] flex-col items-center justify-center">
                          <div className="max-w-md p-8 text-center">
                            <div className="mx-auto mb-6 inline-flex">
                              <div className="neo-card p-8">
                                <FileText className="mx-auto h-16 w-16 text-primary/60" />
                              </div>
                            </div>
                            <h3 className="mb-3 text-2xl font-semibold tracking-tight text-foreground">
                              {copy.noDoc}
                            </h3>
                            <p className="text-muted-foreground">
                              {copy.noDocDesc}
                            </p>
                          </div>
                        </div>
                      )
                    )
                  }
                  return (
                    <div className="flex min-h-[40vh] items-center justify-center">
                      <TypingIndicator />
                    </div>
                  )
                })()}
              </div>
            </div>
          )}
        </AiChatBody>

        <AiChatFooter className="bg-background">
          <div className="mx-auto max-w-5xl">
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
              <div className="flex min-w-0 items-center gap-2">
                {onBack ? (
                  <button
                    type="button"
                    onClick={onBack}
                    className="neo-btn shrink-0 p-2 text-muted-foreground hover:bg-muted hover:text-foreground"
                    title={copy.back}
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                ) : null}

                <Attachment
                  size="xs"
                  state={selectedDoc ? "done" : "idle"}
                  className="min-w-0"
                >
                  <AttachmentMedia>
                    {askAllDocs && readyDocIds.length > 1 && selectedDoc ? (
                      <Library className="text-primary" />
                    ) : (
                      <FileText className="text-primary" />
                    )}
                  </AttachmentMedia>
                  <AttachmentContent>
                    <AttachmentTitle className="max-w-[120px] sm:max-w-[280px]">
                      {selectedDoc?.name ?? copy.noDoc}
                    </AttachmentTitle>
                    <AttachmentDescription className="text-[11px]">
                      {selectedDoc
                        ? askAllDocs && readyDocIds.length > 1
                          ? t("PDF · {value0} · {value1} ({value2})", {
                              value0: copy.ready,
                              value1: copy.allDocsBadge,
                              value2: allDocsCount,
                            })
                          : t("PDF · {value0}", { value0: copy.ready })
                        : copy.noDocDesc}
                    </AttachmentDescription>
                  </AttachmentContent>
                </Attachment>
              </div>

              <div className="flex shrink-0 items-center gap-1">
                {selectedDoc && readyDocIds.length > 1 ? (
                  <Popover>
                    <PopoverTrigger asChild>
                      <button
                        type="button"
                        title={copy.scopeTitle}
                        aria-label={copy.scopeTitle}
                        className="neo-btn flex items-center gap-1.5 bg-background px-2.5 py-1.5 text-[11px] text-muted-foreground hover:border-primary hover:text-primary"
                      >
                        {mentionDoc ? (
                          <FileText className="h-3 w-3 shrink-0" />
                        ) : askAllDocs ? (
                          <Library className="h-3 w-3 shrink-0" />
                        ) : (
                          <FileText className="h-3 w-3 shrink-0" />
                        )}
                        <span className="max-w-[100px] truncate sm:inline sm:max-w-[140px]">
                          {mentionDoc
                            ? `@${mentionDoc.name}`
                            : askAllDocs
                              ? `${copy.allDocsBadge} · ${allDocsCount}`
                              : copy.scopeOneShort}
                        </span>
                        <ChevronDown className="h-3 w-3 shrink-0 opacity-60" />
                      </button>
                    </PopoverTrigger>

                    <PopoverContent align="end" className="w-72 p-1">
                      <div className="px-3 py-1.5 text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
                        {copy.scopeTitle}
                      </div>
                      <div className="space-y-0.5">
                        <button
                          type="button"
                          onClick={() => {
                            setMentionDoc(null)
                            setAskAllDocs(true)
                          }}
                          className={cn(
                            "flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm transition-colors hover:bg-muted",
                            !mentionDoc && askAllDocs && "bg-muted"
                          )}
                        >
                          <Library className="h-3.5 w-3.5 shrink-0 text-primary" />
                          <span className="flex-1">
                            {copy.askAll} ({allDocsCount})
                          </span>
                          {!mentionDoc && askAllDocs ? (
                            <Check className="h-3.5 w-3.5 shrink-0 text-primary" />
                          ) : null}
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setMentionDoc(null)
                            setAskAllDocs(false)
                          }}
                          className={cn(
                            "flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm transition-colors hover:bg-muted",
                            !mentionDoc && !askAllDocs && "bg-muted"
                          )}
                        >
                          <FileText className="h-3.5 w-3.5 shrink-0 text-primary" />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate">
                              {copy.askOne}
                            </span>
                            <span className="block truncate text-[11px] text-muted-foreground">
                              {selectedDoc.name}
                            </span>
                          </span>
                          {!mentionDoc && !askAllDocs ? (
                            <Check className="h-3.5 w-3.5 shrink-0 text-primary" />
                          ) : null}
                        </button>
                      </div>

                      <div className="mt-1 border-t border-border/40 pt-1">
                        <div className="px-3 py-1.5 text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
                          {copy.mentionListTitle}
                        </div>
                        {readyDocs.slice(0, 6).map((doc) => (
                          <button
                            key={doc.id}
                            type="button"
                            onClick={() => setMentionDoc(doc)}
                            className={cn(
                              "flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm transition-colors hover:bg-muted",
                              mentionDoc?.id === doc.id && "bg-muted"
                            )}
                          >
                            <FileText className="h-3.5 w-3.5 shrink-0 text-primary" />
                            <span className="flex-1 truncate">{doc.name}</span>
                            {mentionDoc?.id === doc.id ? (
                              <Check className="h-3.5 w-3.5 shrink-0 text-primary" />
                            ) : null}
                          </button>
                        ))}
                      </div>
                    </PopoverContent>
                  </Popover>
                ) : null}

                <button
                  type="button"
                  onClick={() =>
                    setTextSize((p) => (p === "large" ? "normal" : "large"))
                  }
                  aria-label={
                    largeText ? copy.textSizeNormal : copy.textSizeLarge
                  }
                  aria-pressed={largeText}
                  className="neo-btn bg-background px-2.5 py-1.5 text-[11px] text-muted-foreground hover:border-primary hover:text-primary"
                >
                  {largeText ? "A" : "A⁺"}
                </button>

                <button
                  type="button"
                  onClick={toggleLanguage}
                  className="neo-btn bg-background px-2.5 py-1.5 text-[11px] tracking-[0.18em] text-muted-foreground uppercase hover:border-primary hover:text-primary"
                  title={copy.language}
                >
                  {language === "ms"
                    ? t("EN")
                    : language === "en"
                      ? "中文"
                      : t("BM")}
                </button>

                <button
                  type="button"
                  onClick={handleNewChat}
                  className="neo-btn p-2 text-muted-foreground hover:bg-muted hover:text-foreground"
                  title={copy.newChat}
                >
                  <Plus className="h-4 w-4" />
                </button>

                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      className="neo-btn p-2 text-muted-foreground hover:bg-muted hover:text-foreground"
                      title={copy.options}
                    >
                      <MoreVertical className="h-4 w-4" />
                    </button>
                  </DropdownMenuTrigger>

                  <DropdownMenuContent align="end" className="w-56">
                    <DropdownMenuLabel>{copy.options}</DropdownMenuLabel>
                    <DropdownMenuSeparator />

                    {hasSavedHistory ? (
                      <>
                        <DropdownMenuItem
                          onClick={() => setShowHistory((prev) => !prev)}
                        >
                          <History className="mr-2 h-4 w-4" />
                          {showHistory ? copy.hideHistory : copy.history}
                        </DropdownMenuItem>

                        <DropdownMenuSeparator />
                      </>
                    ) : null}

                    <DropdownMenuItem
                      onClick={() => setSimpleMode((prev) => !prev)}
                    >
                      <SlidersHorizontal className="mr-2 h-4 w-4" />
                      {simpleMode ? copy.simpleViewOff : copy.simpleViewOn}
                    </DropdownMenuItem>

                    <DropdownMenuItem
                      onClick={() =>
                        setEnableQueryAugmentation((prev) => !prev)
                      }
                    >
                      <Languages className="mr-2 h-4 w-4" />
                      {enableQueryAugmentation ? copy.smartOff : copy.smartOn}
                    </DropdownMenuItem>

                    {messages.length > 0 ? (
                      <DropdownMenuItem onClick={exportChatHistory}>
                        <Download className="mr-2 h-4 w-4" />
                        {copy.exportHistory}
                      </DropdownMenuItem>
                    ) : null}

                    {messages.length > 0 ? (
                      <DropdownMenuItem
                        onClick={clearChat}
                        variant="destructive"
                      >
                        <X className="mr-2 h-4 w-4" />
                        {copy.clearThread}
                      </DropdownMenuItem>
                    ) : null}
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </div>

            {composerTop ? <div className="mb-1.5">{composerTop}</div> : null}

            {mentionDoc ? (
              <div className="mb-1.5 flex items-center gap-1.5">
                <span
                  title={copy.mentionOnlyTitle}
                  className="neo-btn inline-flex max-w-full items-center gap-1.5 bg-secondary px-2.5 py-1 text-[11px] text-secondary-foreground"
                >
                  <FileText className="h-3 w-3 shrink-0" />
                  <span className="truncate">@{mentionDoc.name}</span>
                  <button
                    type="button"
                    onClick={() => setMentionDoc(null)}
                    aria-label={copy.askAll}
                    className="ml-0.5 transition-colors hover:text-primary/70"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              </div>
            ) : null}

            <div className="relative" onKeyDownCapture={handleMentionKeyDown}>
              {mentionQuery !== null ? (
                <div className="absolute bottom-full left-0 z-20 mb-2 w-full max-w-sm overflow-hidden rounded-lg border border-border bg-popover shadow-lg">
                  <div className="px-3 py-1.5 text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
                    {copy.mentionListTitle}
                  </div>
                  {mentionMatches.length === 0 ? (
                    <div className="px-3 pb-2 text-xs text-muted-foreground">
                      {copy.mentionNoMatch}
                    </div>
                  ) : (
                    mentionMatches.map((doc, i) => (
                      <button
                        key={doc.id}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault()
                          selectMention(doc)
                        }}
                        className={cn(
                          "flex w-full items-center gap-2 px-3 py-2 text-left text-sm transition-colors hover:bg-muted",
                          i === mentionIndex && "bg-muted"
                        )}
                      >
                        <FileText className="h-3.5 w-3.5 shrink-0 text-primary" />
                        <span className="truncate">{doc.name}</span>
                      </button>
                    ))
                  )}
                </div>
              ) : null}

              <ChatInput
                value={input}
                onChange={handleInputChange}
                ref={inputRef}
                onSubmit={submitQuestion}
                loading={loading}
                disabled={
                  !selectedDoc ||
                  !sessionId ||
                  !userId ||
                  rateLimitedUntil !== null
                }
                placeholder={
                  rateLimitedUntil !== null
                    ? `${copy.waitAgain} ${rateLimitSecondsLeft}s...`
                    : selectedDoc
                      ? copy.askPlaceholder
                      : copy.selectDocPlaceholder
                }
                className="bg-card"
              >
                <Popover>
                  <PopoverTrigger asChild>
                    <button
                      type="button"
                      title={copy.modelTitle}
                      aria-label={copy.modelTitle}
                      className="neo-btn flex h-8 w-fit items-center gap-1 bg-background px-3 text-xs text-muted-foreground hover:bg-muted"
                    >
                      <Cpu className="h-3 w-3 shrink-0" />
                      <span className="max-w-[110px] truncate sm:max-w-[160px]">
                        {shortModelLabel(selectedPopoverModel)}
                      </span>
                      <ChevronDown className="h-3 w-3 shrink-0 opacity-60" />
                    </button>
                  </PopoverTrigger>

                  <PopoverContent align="start" className="w-72 p-1">
                    <div className="px-3 py-1.5 text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
                      {copy.modelTitle}
                    </div>
                    <div className="space-y-0.5">
                      <button
                        type="button"
                        onClick={() => setSelectedPopoverModel("")}
                        className={cn(
                          "flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm transition-colors hover:bg-muted",
                          !selectedPopoverModel && "bg-muted"
                        )}
                      >
                        <span className="flex-1">{copy.autoServer}</span>
                        {!selectedPopoverModel ? (
                          <Check className="h-3.5 w-3.5 shrink-0 text-primary" />
                        ) : null}
                      </button>

                      {GROQ_MODELS.map((model) => (
                        <button
                          key={model.id}
                          type="button"
                          onClick={() => setSelectedPopoverModel(model.id)}
                          className={cn(
                            "flex w-full items-center gap-2 rounded-md px-3 py-2 text-left transition-colors hover:bg-muted",
                            selectedPopoverModel === model.id && "bg-muted"
                          )}
                        >
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm">
                              {<UiText text={model.label} />}
                            </span>
                            {model.tag ? (
                              <span className="block truncate text-[11px] text-muted-foreground">
                                {model.tag}
                              </span>
                            ) : null}
                          </span>
                          {selectedPopoverModel === model.id ? (
                            <Check className="h-3.5 w-3.5 shrink-0 text-primary" />
                          ) : null}
                        </button>
                      ))}
                    </div>
                  </PopoverContent>
                </Popover>

                <VoiceMicButton
                  key={sessionId}
                  disabled={loading}
                  onTranscript={(text) => {
                    if (isMountedRef.current) setInput(text)
                  }}
                  onError={(msg) => toast.error(msg)}
                  titleIdle={copy.voiceStart}
                  titleRecording={copy.voiceStop}
                  uiLanguage={language}
                />

                <button
                  type="button"
                  onClick={toggleAutoSpeak}
                  className={cn(
                    "neo-btn flex items-center gap-1 bg-background px-2.5 py-1 text-[10px]",
                    autoSpeak
                      ? "border-primary bg-primary/10 text-primary"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground"
                  )}
                  title={copy.autoSpeakTitle}
                  aria-label={copy.autoSpeakTitle}
                  aria-pressed={autoSpeak}
                >
                  <Volume2
                    className={cn("h-3 w-3", autoSpeak && "fill-current")}
                  />
                  <span className="hidden sm:inline">
                    {copy.autoSpeakShort}
                  </span>
                </button>
              </ChatInput>
            </div>

            <p className="mt-1.5 hidden px-1 text-[10px] text-muted-foreground sm:block">
              {" "}
              <UiText text="Enter →" /> {copy.send}{" "}
              <UiText text="· Shift+Enter →" /> {copy.newLine}
            </p>
          </div>
        </AiChatFooter>
      </AiChat>

      <PdfPanel
        open={pdfOpen}
        url={docPublicUrl ?? ""}
        targetPage={pdfViewerState?.page ?? 1}
        highlightText={pdfViewerState?.highlightText ?? null}
        docName={pdfViewerState?.docName || selectedDoc?.name || ""}
        documentId={pdfViewerState?.documentId || selectedDoc?.id || ""}
        document={selectedDoc}
        messages={messages}
        language={language}
        onClose={handleClosePdf}
      />
    </div>
  )
}
