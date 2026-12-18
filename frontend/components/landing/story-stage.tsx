"use client"

import { useState } from "react"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import {
  BookOpen,
  FileText,
  MessageCircle,
  Quote,
} from "lucide-react"
import { getExperienceCopy, SAMPLE_PASSAGE } from "./experience-copy"
import { cn } from "@/lib/utils"

const DOCUMENT_LABEL = "MyKad FAQ"

export function StoryStage({ language }: { language: "en" | "ms" | "zh" }) {
  const copy = getExperienceCopy(language)
  const [active, setActive] = useState(0)
  const reduced = useReducedMotion()
  const stage = copy.stages[active] ?? copy.stages[0]

  return (
    <section
      id="how-it-works"
      aria-labelledby="story-heading"
      className="mx-auto w-full max-w-7xl px-4 py-16 sm:px-6 lg:px-10 lg:py-24"
    >
      <div className="mb-10 max-w-2xl">
        <p className="mb-2 font-mono text-xs font-semibold tracking-[0.14em] text-primary uppercase">
          01 — {copy.storyTitle}
        </p>
        <h2
          id="story-heading"
          className="font-heading text-3xl font-bold tracking-tight text-balance text-foreground sm:text-4xl"
        >
          {copy.storyTitle}
        </h2>
      </div>

      <div className="grid items-start gap-8 lg:grid-cols-12 lg:gap-12">
        <div className="lg:col-span-6">
          <div className="relative overflow-hidden rounded-2xl border border-border bg-muted/60 p-6 shadow-[inset_0_1px_0_rgba(255,255,255,0.25)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] sm:p-8">
            <div className="mb-5 flex items-center justify-between border-b border-border pb-4 font-mono text-xs">
              <span className="inline-flex items-center gap-2 font-semibold text-primary">
                <FileText className="h-4 w-4" strokeWidth={1.75} />
                {DOCUMENT_LABEL}
              </span>
              <span className="tabular-nums text-muted-foreground">
                0{active + 1} / 0{copy.stages.length}
              </span>
            </div>

            <AnimatePresence mode="wait">
              <motion.div
                key={active}
                initial={reduced ? false : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduced ? undefined : { opacity: 0, y: -8 }}
                transition={{ type: "spring", stiffness: 160, damping: 22 }}
                className="min-h-[14rem] rounded-xl border border-border bg-card p-6 shadow-sm"
              >
                <div className="mb-4 flex items-center gap-2.5 font-mono text-xs font-semibold tracking-wider text-primary uppercase">
                  {active === 0 ? (
                    <MessageCircle className="h-4 w-4" strokeWidth={1.75} />
                  ) : active === 1 ? (
                    <BookOpen className="h-4 w-4" strokeWidth={1.75} />
                  ) : (
                    <Quote className="h-4 w-4" strokeWidth={1.75} />
                  )}
                  <span>{stage?.label}</span>
                </div>

                {active === 0 && (
                  <div className="space-y-4">
                    <p className="text-base leading-relaxed font-medium text-foreground">
                      {copy.question}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {["BM", "EN", "中文"].map((lang) => (
                        <span
                          key={lang}
                          className="rounded-md bg-secondary px-2.5 py-1 font-mono text-xs font-semibold text-secondary-foreground"
                        >
                          {lang}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {active === 1 && (
                  <div className="space-y-4">
                    <p className="text-base leading-relaxed text-foreground">
                      {copy.answer}{" "}
                      <span className="inline-flex items-center rounded bg-primary/12 px-1.5 py-0.5 font-mono text-xs font-bold text-primary">
                        [1]
                      </span>
                    </p>
                  </div>
                )}

                {active === 2 && (
                  <div className="space-y-3">
                    <blockquote
                      lang="ms"
                      className="border-l-2 border-primary pl-4 text-sm leading-relaxed text-muted-foreground"
                    >
                      {SAMPLE_PASSAGE}
                    </blockquote>
                    <p className="font-mono text-xs text-primary">
                      {copy.sourceLabel}
                    </p>
                  </div>
                )}
              </motion.div>
            </AnimatePresence>

            <div className="mt-5 grid grid-cols-3 gap-2">
              {copy.stages.map((item, idx) => (
                <div
                  key={item.title}
                  className="h-1 overflow-hidden rounded-full bg-border"
                >
                  {idx <= active && (
                    <motion.div
                      layoutId={idx === active ? "story-progress-pill" : undefined}
                      className="h-full w-full bg-primary"
                      transition={{ type: "spring", stiffness: 160, damping: 24 }}
                    />
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>

        <ol className="space-y-3 lg:col-span-6">
          {copy.stages.map((item, index) => {
            const selected = index === active
            return (
              <li key={item.title}>
                <button
                  type="button"
                  onClick={() => setActive(index)}
                  aria-pressed={selected}
                  className={cn(
                    "w-full rounded-xl border p-5 text-left transition-all duration-200 active:scale-[0.99]",
                    selected
                      ? "border-primary/50 bg-card shadow-sm"
                      : "border-border bg-card/50 hover:border-primary/30 hover:bg-card"
                  )}
                >
                  <div className="mb-1.5 flex items-center justify-between gap-3">
                    <span className="font-mono text-xs font-semibold tabular-nums text-primary">
                      0{index + 1}
                    </span>
                    <span className="font-mono text-[11px] text-muted-foreground">
                      {item.label}
                    </span>
                  </div>
                  <h3 className="font-heading text-lg font-semibold text-foreground">
                    {item.title}
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                    {item.description}
                  </p>
                  <p className="mt-2 text-xs font-medium text-primary">
                    {item.detail}
                  </p>
                </button>
              </li>
            )
          })}
        </ol>
      </div>
    </section>
  )
}
