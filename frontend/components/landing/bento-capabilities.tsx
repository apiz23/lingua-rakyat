"use client"

import { motion, useReducedMotion } from "framer-motion"
import { getLandingCopy } from "./content"
import { cn } from "@/lib/utils"

export function BentoCapabilities({ language }: { language: "en" | "ms" | "zh" }) {
  const copy = getLandingCopy(language)
  const reduced = useReducedMotion()

  const container = {
    hidden: { opacity: 0 },
    visible: {
      opacity: 1,
      transition: { staggerChildren: 0.08 },
    },
  }

  const item = {
    hidden: { opacity: 0, y: 14 },
    visible: {
      opacity: 1,
      y: 0,
      transition: { type: "spring" as const, stiffness: 120, damping: 20 },
    },
  }

  return (
    <section
      aria-labelledby="features-heading"
      className="mx-auto w-full max-w-7xl px-4 py-16 sm:px-6 lg:px-10 lg:py-24"
    >
      <div className="mb-10 grid items-end gap-4 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <h2
            id="features-heading"
            className="font-heading text-3xl font-bold tracking-tight text-balance text-foreground sm:text-4xl"
          >
            {copy.whatItDoes}
          </h2>
        </div>
        <p className="max-w-[60ch] text-base leading-relaxed text-muted-foreground lg:col-span-5">
          {copy.builtFor}
        </p>
      </div>

      <motion.div
        variants={reduced ? undefined : container}
        initial={reduced ? undefined : "hidden"}
        whileInView={reduced ? undefined : "visible"}
        viewport={{ once: true, amount: 0.15 }}
        className="grid grid-cols-1 gap-4 md:grid-cols-12"
      >
        {copy.features.map((feature, index) => {
          const spanClass =
            index === 0 || index === 3
              ? "md:col-span-7"
              : "md:col-span-5"
          const surfaceClass =
            index === 0
              ? "bg-secondary/45"
              : "bg-card"

          return (
            <motion.article
              key={feature.label}
              variants={reduced ? undefined : item}
              className={cn(
                "flex flex-col justify-between gap-6 rounded-2xl border border-border p-6 shadow-[inset_0_1px_0_rgba(255,255,255,0.25)] transition-colors duration-200 hover:border-primary/40 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] sm:p-7",
                spanClass,
                surfaceClass
              )}
            >
              <div className="flex items-center justify-between gap-4">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <feature.icon aria-hidden="true" size={20} strokeWidth={1.75} />
                </span>
                <span className="font-mono text-xs font-semibold tabular-nums text-muted-foreground">
                  {String(index + 1).padStart(2, "0")}
                </span>
              </div>
              <div>
                <h3 className="font-heading text-lg font-semibold text-foreground">
                  {feature.label}
                </h3>
                <p className="mt-2 max-w-[58ch] text-sm leading-relaxed text-muted-foreground">
                  {feature.desc}
                </p>
              </div>
            </motion.article>
          )
        })}
      </motion.div>
    </section>
  )
}
