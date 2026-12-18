"use client"

import { useState } from "react"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { useLanguage } from "@/components/language-provider"
import { LocalizedLink as Link } from "@/components/i18n"
import { Button } from "@/components/ui/button"
import { FileVideo, Laptop, Smartphone, Layers } from "lucide-react"
import {
  MediaPlayer,
  MediaPlayerVideo,
  MediaPlayerControls,
  MediaPlayerControlsOverlay,
  MediaPlayerPlay,
  MediaPlayerSeekBackward,
  MediaPlayerSeekForward,
  MediaPlayerVolume,
  MediaPlayerSeek,
  MediaPlayerTime,
  MediaPlayerPlaybackSpeed,
  MediaPlayerFullscreen,
  MediaPlayerPiP,
} from "@/components/ui/media-player"
import { Safari } from "@/components/ui/safari"
import { Iphone } from "@/components/ui/iphone"
import mobileWallpaper from "@/assets/mobile-wallpaper.png"
import { cn } from "@/lib/utils"

interface DemoVideoProps {
  src: string
}

const PREVIEW_HOST = "lingua-rakyat.my"

type ViewportMode = "split" | "desktop" | "mobile"

export function DemoVideo({ src }: DemoVideoProps) {
  const [unavailable, setUnavailable] = useState(false)
  const [mode, setMode] = useState<ViewportMode>("split")
  const { language } = useLanguage()
  const reduced = useReducedMotion()
  const ms = language === "ms"

  if (unavailable) {
    return (
      <div
        role="status"
        className="flex min-h-72 flex-col items-center justify-center gap-5 rounded-xl border border-border bg-secondary/40 px-6 py-12 text-center text-secondary-foreground"
      >
        <FileVideo aria-hidden="true" className="size-8 text-primary" strokeWidth={1.5} />
        <p className="text-sm text-muted-foreground">
          {ms
            ? "Video demo tidak tersedia buat masa ini."
            : "The demo video is currently unavailable."}
        </p>
        <Button asChild size="lg">
          <Link href="/workspace">
            {ms ? "Tanya soalan" : "Ask a question"}
          </Link>
        </Button>
      </div>
    )
  }

  const modes: { id: ViewportMode; label: string; Icon: typeof Layers }[] = [
    { id: "split", label: ms ? "Desktop + Mudah Alih" : "Desktop + Mobile", Icon: Layers },
    { id: "desktop", label: ms ? "Komputer" : "Desktop", Icon: Laptop },
    { id: "mobile", label: ms ? "Mudah Alih" : "Mobile", Icon: Smartphone },
  ]

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
        <div className="flex items-center gap-2 font-mono text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5" aria-hidden="true">
            <span className="size-2.5 rounded-full border border-border bg-muted" />
            <span className="size-2.5 rounded-full border border-border bg-muted" />
            <span className="size-2.5 rounded-full border border-border bg-muted" />
          </span>
          <span className="ml-2 font-medium text-foreground">{PREVIEW_HOST}</span>
          <span className="hidden text-muted-foreground/70 sm:inline">
            · {ms ? "Pratonton Antara Muka" : "Workspace Preview"}
          </span>
        </div>

        <div
          role="tablist"
          aria-label={ms ? "Mod pratonton peranti" : "Device preview mode"}
          className="hidden items-center gap-1 rounded-lg border border-border bg-muted/60 p-1 sm:inline-flex"
        >
          {modes.map(({ id, label, Icon }) => {
            const active = mode === id
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setMode(id)}
                className={cn(
                  "relative inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors active:scale-[0.98]",
                  active
                    ? "text-foreground"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                {active && (
                  <motion.span
                    layoutId={reduced ? undefined : "demo-device-tab"}
                    transition={{ type: "spring", stiffness: 280, damping: 26 }}
                    className="absolute inset-0 rounded-md border border-border bg-card shadow-2xs"
                    aria-hidden="true"
                  />
                )}
                <Icon className="relative z-10 size-3.5 text-primary" strokeWidth={1.75} />
                <span className="relative z-10">{label}</span>
              </button>
            )
          })}
        </div>
      </div>

      {/* Small mobile viewport fallback */}
      <div className="overflow-hidden rounded-xl border border-border bg-card sm:hidden">
        <MediaPlayer className="aspect-video w-full rounded-none">
          <MediaPlayerVideo
            preload="none"
            onError={() => setUnavailable(true)}
            className="h-full w-full object-cover"
          >
            <source
              src={src}
              type="video/mp4"
              onError={() => setUnavailable(true)}
            />
          </MediaPlayerVideo>
          <MediaPlayerControls className="flex-col items-start gap-2">
            <MediaPlayerControlsOverlay />
            <MediaPlayerSeek />
            <div className="flex w-full items-center gap-1.5 px-1">
              <MediaPlayerPlay />
              <MediaPlayerTime />
              <div className="ml-auto flex items-center gap-1.5">
                <MediaPlayerFullscreen />
              </div>
            </div>
          </MediaPlayerControls>
        </MediaPlayer>
      </div>

      {/* Desktop & Tablet interactive device stage */}
      <div className="relative hidden sm:block">
        <AnimatePresence mode="wait">
          {mode === "mobile" ? (
            <motion.div
              key="mobile-only"
              initial={reduced ? false : { opacity: 0, y: 12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={reduced ? undefined : { opacity: 0, y: -8, scale: 0.98 }}
              transition={{ type: "spring", stiffness: 150, damping: 22 }}
              className="mx-auto grid max-w-2xl items-center gap-8 py-4 md:grid-cols-[240px_1fr]"
            >
              <div className="mx-auto w-[220px]">
                <Iphone
                  src={mobileWallpaper.src}
                  className="drop-shadow-[0_12px_28px_rgba(0,0,0,0.08)]"
                />
              </div>
              <div className="space-y-3 text-left">
                <span className="inline-block rounded-full border border-border bg-secondary px-2.5 py-0.5 font-mono text-[11px] font-semibold tracking-wider text-secondary-foreground uppercase">
                  {ms ? "Responsif Mudah Alih" : "Mobile Ready"}
                </span>
                <h3 className="font-heading text-xl font-semibold text-foreground">
                  {ms
                    ? "Direka untuk bacaan pantas pada skrin kecil"
                    : "Built for clear reading on any phone screen"}
                </h3>
                <p className="text-sm leading-relaxed text-muted-foreground">
                  {ms
                    ? "Semak dokumen kerajaan, tanya soalan suara atau teks, dan buka petikan halaman terus dari telefon anda."
                    : "Ask by text or voice, read plain-language answers, and inspect page citations smoothly on mobile."}
                </p>
              </div>
            </motion.div>
          ) : (
            <motion.div
              key={mode}
              initial={reduced ? false : { opacity: 0, y: 14 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              exit={reduced ? undefined : { opacity: 0, y: -8 }}
              transition={{ type: "spring", stiffness: 140, damping: 22 }}
              className={cn(
                "relative",
                mode === "split" && "md:pr-10 md:pb-8"
              )}
            >
              <div className="relative rounded-xl border border-border/80 bg-background p-1 shadow-[0_8px_28px_rgba(0,0,0,0.04)]">
                <Safari url="lingua-rakyat.my" className="w-full" />
                <div
                  className="absolute z-20 overflow-hidden"
                  style={{
                    left: "0.5%",
                    top: "7.2%",
                    width: "99%",
                    height: "92.2%",
                    borderRadius: "0 0 10px 10px",
                  }}
                >
                  <MediaPlayer className="h-full w-full rounded-none">
                    <MediaPlayerVideo
                      preload="none"
                      onError={() => setUnavailable(true)}
                      className="h-full w-full object-cover"
                    >
                      <source
                        src={src}
                        type="video/mp4"
                        onError={() => setUnavailable(true)}
                      />
                    </MediaPlayerVideo>
                    <MediaPlayerControls className="flex-col items-start gap-2.5">
                      <MediaPlayerControlsOverlay />
                      <MediaPlayerSeek />
                      <div className="flex w-full flex-wrap items-center gap-2 px-2 sm:px-0">
                        <div className="flex flex-1 flex-wrap items-center gap-1 sm:gap-2">
                          <MediaPlayerPlay />
                          <MediaPlayerSeekBackward />
                          <MediaPlayerSeekForward />
                          <MediaPlayerVolume expandable />
                          <MediaPlayerTime />
                        </div>
                        <div className="flex flex-wrap items-center gap-1 sm:gap-2">
                          <MediaPlayerPlaybackSpeed />
                          <MediaPlayerPiP />
                          <MediaPlayerFullscreen />
                        </div>
                      </div>
                    </MediaPlayerControls>
                  </MediaPlayer>
                </div>
              </div>

              {mode === "split" && (
                <motion.div
                  initial={reduced ? false : { opacity: 0, y: 24 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.25 }}
                  whileHover={reduced ? undefined : { y: -6 }}
                  transition={{ type: "spring", stiffness: 150, damping: 20 }}
                  onClick={() => setMode("mobile")}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault()
                      setMode("mobile")
                    }
                  }}
                  aria-label={ms ? "Buka pratonton mudah alih" : "Focus mobile preview"}
                  className="absolute right-0 bottom-0 z-30 hidden w-[19%] max-w-[185px] cursor-pointer md:block"
                >
                  <Iphone
                    src={mobileWallpaper.src}
                    className="drop-shadow-[0_12px_28px_rgba(0,0,0,0.09)]"
                  />
                </motion.div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}
