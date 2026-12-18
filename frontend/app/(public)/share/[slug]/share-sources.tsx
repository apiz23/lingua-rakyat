"use client"

import { UiText, useTranslations } from "@/components/i18n"
import { useState, useCallback, useEffect, useRef } from "react"
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet"
import { X, Loader2 } from "lucide-react"
import type { SourceChunk } from "@/lib/api"
import { publicFetch } from "@/lib/http"

export function ShareSources({ sources }: { sources: SourceChunk[] }) {
  const t = useTranslations()

  const [pdfUrl, setPdfUrl] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(false)
  const mountedRef = useRef(true)
  const abortRef = useRef<AbortController | null>(null)
  const pdfUrlRef = useRef<string | null>(null)

  const revokePdfUrl = useCallback(() => {
    if (pdfUrlRef.current) {
      URL.revokeObjectURL(pdfUrlRef.current)
      pdfUrlRef.current = null
    }
  }, [])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      abortRef.current?.abort()
      abortRef.current = null
      revokePdfUrl()
    }
  }, [revokePdfUrl])

  const openPdf = useCallback(async (documentId: string) => {
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    setLoading(true)
    setError(false)
    try {
      const res = await publicFetch(
        `/api/documents/${encodeURIComponent(documentId)}/pdf`,
        { signal: controller.signal }
      )
      if (!res.ok) throw new Error("Failed to load")
      const blob = await res.blob()
      if (controller.signal.aborted || !mountedRef.current) return
      const nextUrl = URL.createObjectURL(blob)
      revokePdfUrl()
      pdfUrlRef.current = nextUrl
      setPdfUrl(nextUrl)
    } catch {
      if (controller.signal.aborted || !mountedRef.current) return
      setError(true)
    } finally {
      if (abortRef.current === controller) abortRef.current = null
      if (!controller.signal.aborted && mountedRef.current) setLoading(false)
    }
  }, [revokePdfUrl])

  const closePdf = useCallback(() => {
    abortRef.current?.abort()
    abortRef.current = null
    revokePdfUrl()
    setPdfUrl(null)
    setLoading(false)
    setError(false)
  }, [revokePdfUrl])

  return (
    <>
      <div className="flex flex-wrap gap-1.5">
        {sources.map((s, index) => (
          <button
            key={`${s.document_id}-${s.source_id ?? "source"}-${index}`}
            onClick={() => openPdf(s.document_id)}
            type="button"
            className="max-w-full cursor-pointer rounded-md border border-border bg-muted/50 px-3 py-1 text-left text-xs break-words text-muted-foreground transition-colors hover:border-primary/30 hover:bg-primary/5 hover:text-primary"
          >
            {s.doc_name || s.document_id}
            {s.page_start ? ` · ${t("Page")} ${s.page_start}` : ""}
          </button>
        ))}
      </div>

      <Sheet
        open={!!pdfUrl || loading || error}
        onOpenChange={(o) => !o && closePdf()}
      >
        <SheetContent
          side="right"
          showCloseButton={false}
          className="flex flex-col gap-0 p-0"
          style={{ width: "min(680px, 92vw)", maxWidth: "min(680px, 92vw)" }}
        >
          <SheetTitle className="sr-only">
            <UiText text="PDF" />
          </SheetTitle>
          <div className="flex h-10 shrink-0 items-center justify-between border-b border-border px-3">
            <span className="min-w-0 flex-1 truncate text-xs font-medium text-foreground">
              {" "}
              <UiText text="PDF" />{" "}
            </span>
            <button
              onClick={closePdf}
              aria-label={t("Close")}
              className="shrink-0 p-1 text-muted-foreground transition-colors hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="flex min-h-0 flex-1 items-center justify-center bg-muted">
            {loading ? (
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            ) : error ? (
              <p role="alert" className="p-4 text-sm text-muted-foreground">
                <UiText text="Failed to load PDF. Close this preview and select the source to try again." />
              </p>
            ) : pdfUrl ? (
              <iframe
                src={pdfUrl}
                className="h-full w-full border-0"
                title={t("PDF")}
              />
            ) : null}
          </div>
        </SheetContent>
      </Sheet>
    </>
  )
}
