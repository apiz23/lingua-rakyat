"use client"

import Image from "next/image"
import { motion, useReducedMotion } from "framer-motion"
import {
  ArrowRight,
  CheckCircle2,
  FileText,
  Play,
  Search,
  Share2,
  ShieldCheck,
} from "lucide-react"
import { LocalizedLink as Link } from "@/components/i18n"
import { MagneticButton } from "./magnetic-button"

export function NodusHero({
  language,
  headline1,
  headline2,
  subhead,
  cta,
  ctaSecondary,
  howItWorks,
}: {
  language: "en" | "ms" | "zh"
  headline1: string
  headline2: string
  subhead: string
  cta: string
  ctaSecondary: string
  howItWorks: string
}) {
  const reduced = useReducedMotion()
  const ms = language === "ms"

  const copy = ms
    ? {
        documentTitle: "FAQ MyKad",
        documentMeta: "JPN · PDF",
        searchResults: [
          { label: "Penggantian MyKad", agency: "JPN" },
          { label: "Akaun 3 KWSP", agency: "KWSP" },
          { label: "e-Filing LHDN", agency: "CUKAI" },
        ],
        workspaceTitle: "Lingua Rakyat — Ruang Kerja",
        citedBadge: "● DIRUJUK",
        passportSource: "FAQ Imigresen · hlm. 4",
        graphTitle: "GRAF SUMBER",
        graphCount: "3 DIRUJUK",
      }
    : {
        documentTitle: "MyKad FAQ",
        documentMeta: "JPN · PDF",
        searchResults: [
          { label: "MyKad Replacement", agency: "JPN" },
          { label: "KWSP Account 3", agency: "EPF" },
          { label: "LHDN e-Filing", agency: "TAX" },
        ],
        workspaceTitle: "Lingua Rakyat — Workspace",
        citedBadge: "● CITED",
        passportSource: "Imigresen FAQ · p. 4",
        graphTitle: "SOURCE GRAPH",
        graphCount: "3 CITED",
      }

  const words1 = headline1.trim().split(" ")
  const leadWords = words1.slice(0, -1).join(" ")
  const boxedWord = words1.at(-1) ?? headline1

  const words2 = headline2.trim().split(" ")
  const midIdx = Math.ceil(words2.length / 2)
  const secondPartA = words2.slice(0, midIdx).join(" ")
  const secondPartB = words2.slice(midIdx).join(" ")

  return (
    <section
      data-hero
      aria-labelledby="hero-title"
      className="relative overflow-hidden border-b border-border/70 bg-[linear-gradient(to_right,color-mix(in_oklab,var(--border)_45%,transparent)_1px,transparent_1px),linear-gradient(to_bottom,color-mix(in_oklab,var(--border)_45%,transparent)_1px,transparent_1px)] bg-[size:56px_56px]"
    >
      {/* Subtle radial top vignette */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_75%_60%_at_50%_40%,transparent_35%,var(--background)_100%)]"
      />

      <div className="relative mx-auto flex min-h-[calc(100dvh-5rem)] max-w-[1400px] flex-col items-center justify-center px-4 py-20 text-center sm:px-6 lg:py-28">
        {/* Floating Artifact 1: Top-left verified toast */}
        <motion.div
          aria-hidden="true"
          initial={reduced ? false : { opacity: 0, y: -12, rotate: -2 }}
          animate={{ opacity: 1, y: 0, rotate: -2 }}
          transition={{ type: "spring", stiffness: 120, damping: 20, delay: 0.1 }}
          className="pointer-events-none absolute top-10 left-[14%] hidden items-center gap-2.5 rounded-2xl border border-border bg-card/95 px-4 py-2.5 text-left shadow-sm backdrop-blur-sm xl:flex"
        >
          <span className="flex size-7 items-center justify-center rounded-full bg-primary/12 text-primary">
            <CheckCircle2 className="size-4" strokeWidth={2} />
          </span>
          <div>
            <p className="text-xs font-semibold text-foreground">
              {ms ? "Disahkan daripada PDF rasmi" : "Grounded in official PDF"}
            </p>
            <p className="font-mono text-[10px] text-muted-foreground">
              {ms ? "sebentar tadi · petikan halaman" : "just now · page citation"}
            </p>
          </div>
        </motion.div>

        {/* Floating Artifact 2: Mid-left MyKad document mockup card + cursor badge */}
        <motion.div
          aria-hidden="true"
          initial={reduced ? false : { opacity: 0, x: -24, rotate: -3 }}
          animate={{ opacity: 1, x: 0, rotate: -3 }}
          transition={{ type: "spring", stiffness: 110, damping: 20, delay: 0.18 }}
          className="pointer-events-none absolute top-[26%] left-4 hidden w-64 rounded-2xl border border-border bg-card/95 p-3.5 text-left shadow-md xl:block 2xl:left-10"
        >
          <div className="mb-2.5 flex items-center justify-between border-b border-border/70 pb-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <FileText className="size-3.5 text-primary" />
              {copy.documentTitle}
            </span>
            <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[9px] font-semibold text-muted-foreground uppercase">
              {copy.documentMeta}
            </span>
          </div>
          <div className="mb-2.5 overflow-hidden rounded-lg border border-border/70 bg-muted/40">
            <Image
              src="/assets/MyKad.webp"
              alt=""
              width={1536}
              height={1024}
              className="h-24 w-full object-cover"
              sizes="240px"
            />
          </div>
          <p className="text-[11px] leading-relaxed text-muted-foreground">
            {ms
              ? "Pemohon berumur 18 tahun ke atas perlu memohon gantian MyKad…"
              : "Citizens aged 18 and above can apply for MyKad replacement at JPN…"}
          </p>
          <span className="absolute -right-3 -bottom-4 rounded-md bg-warning px-2 py-0.5 font-mono text-[10px] font-bold text-warning-foreground shadow-xs">
            {ms ? "rakyat" : "citizen"}
          </span>
        </motion.div>

        {/* Floating Artifact 3: Bottom-left command search card */}
        <motion.div
          aria-hidden="true"
          initial={reduced ? false : { opacity: 0, y: 20, rotate: 2 }}
          animate={{ opacity: 1, y: 0, rotate: 2 }}
          transition={{ type: "spring", stiffness: 110, damping: 20, delay: 0.25 }}
          className="pointer-events-none absolute bottom-10 left-8 hidden w-64 rounded-2xl border border-border bg-card/95 p-3.5 text-left shadow-md xl:block 2xl:left-16"
        >
          <div className="mb-2 flex items-center justify-between border-b border-border/70 pb-2 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <Search className="size-3.5 text-primary" />
              {ms ? "Cari dokumen & soalan…" : "Ask LHDN, KWSP, JPN…"}
            </span>
            <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px]">
              ⌘K
            </kbd>
          </div>
          <div className="space-y-1.5 text-[11px]">
            {copy.searchResults.map((item, index) => (
              <div
                key={item.label}
                className={
                  index === 0
                    ? "flex items-center justify-between rounded-md bg-accent/60 px-2 py-1 font-medium text-foreground"
                    : "flex items-center justify-between px-2 py-1 text-muted-foreground"
                }
              >
                <span>{item.label}</span>
                <span
                  className={`font-mono text-[9px] ${
                    index === 0 ? "text-primary" : ""
                  }`}
                >
                  {item.agency}
                </span>
              </div>
            ))}
          </div>
        </motion.div>

        {/* Floating Artifact 4: Top-right workspace + passport mockup window */}
        <motion.div
          aria-hidden="true"
          initial={reduced ? false : { opacity: 0, x: 24, rotate: 2.5 }}
          animate={{ opacity: 1, x: 0, rotate: 2.5 }}
          transition={{ type: "spring", stiffness: 110, damping: 20, delay: 0.16 }}
          className="pointer-events-none absolute top-12 right-4 hidden w-72 overflow-hidden rounded-2xl border border-border bg-card/95 text-left shadow-md xl:block 2xl:right-10"
        >
          <div className="flex items-center justify-between border-b border-border/70 bg-muted/60 px-3.5 py-2">
            <div className="flex items-center gap-1.5">
              <span className="size-2 rounded-full bg-border" />
              <span className="size-2 rounded-full bg-border" />
              <span className="size-2 rounded-full bg-border" />
              <span className="ml-1.5 font-mono text-[10px] text-muted-foreground">
                {copy.workspaceTitle}
              </span>
            </div>
            <span className="font-mono text-[9px] font-bold text-primary">
              {copy.citedBadge}
            </span>
          </div>
          <div className="space-y-2.5 p-3.5">
            <div className="overflow-hidden rounded-lg border border-border/70 bg-muted/40">
              <Image
                src="/assets/passport.webp"
                alt=""
                width={1536}
                height={1024}
                className="h-24 w-full object-cover"
                sizes="260px"
              />
            </div>
            <p className="font-heading text-xs font-semibold text-foreground">
              {ms ? "Syarat kelayakan pasport?" : "Passport renewal requirements?"}
            </p>
            <p className="text-[11px] leading-relaxed text-muted-foreground">
              {ms
                ? "Bawa MyKad asal dan pasport lama ke pejabat Imigresen atau mohon dalam talian [1]."
                : "Bring your original MyKad and current passport or renew online via MyOnline Passport [1]."}
            </p>
            <div className="flex items-center gap-2 pt-0.5 font-mono text-[10px] text-primary">
              <ShieldCheck className="size-3.5" />
              <span>{copy.passportSource}</span>
            </div>
          </div>
        </motion.div>

        {/* Floating Artifact 5: Bottom-right citation graph */}
        <motion.div
          aria-hidden="true"
          initial={reduced ? false : { opacity: 0, y: 20, rotate: -2 }}
          animate={{ opacity: 1, y: 0, rotate: -2 }}
          transition={{ type: "spring", stiffness: 110, damping: 20, delay: 0.28 }}
          className="pointer-events-none absolute right-8 bottom-10 hidden w-60 rounded-2xl border border-border bg-card/95 p-4 text-left shadow-md xl:block 2xl:right-16"
        >
          <div className="mb-3 flex items-center justify-between font-mono text-[10px] text-muted-foreground">
            <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
              <Share2 className="size-3 text-primary" />
              {copy.graphTitle}
            </span>
            <span className="text-primary">{copy.graphCount}</span>
          </div>
          <svg viewBox="0 0 200 72" className="w-full" fill="none">
            <line x1="28" y1="18" x2="100" y2="38" stroke="currentColor" className="text-border" strokeWidth="1.5" />
            <line x1="28" y1="58" x2="100" y2="38" stroke="currentColor" className="text-border" strokeWidth="1.5" />
            <line x1="172" y1="18" x2="100" y2="38" stroke="currentColor" className="text-primary/60" strokeWidth="1.5" strokeDasharray="3 3" />
            <line x1="172" y1="58" x2="100" y2="38" stroke="currentColor" className="text-border" strokeWidth="1.5" />
            <circle cx="28" cy="18" r="4" className="fill-foreground/70" />
            <circle cx="28" cy="58" r="4" className="fill-foreground/70" />
            <circle cx="172" cy="18" r="4" className="fill-primary" />
            <circle cx="172" cy="58" r="4" className="fill-foreground/70" />
            <circle cx="100" cy="38" r="6" className="fill-primary" />
          </svg>
        </motion.div>

        {/* Centerpiece Hero Copy */}
        <motion.div
          initial={reduced ? false : { opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ type: "spring", stiffness: 120, damping: 22 }}
          className="relative z-10 flex max-w-3xl flex-col items-center"
        >
          <p className="mb-6 inline-flex items-center gap-2 font-mono text-[11px] font-semibold tracking-[0.14em] text-muted-foreground uppercase sm:text-xs">
            <span className="size-2 rounded-full bg-primary" aria-hidden="true" />
            {ms
              ? "DOKUMEN KERAJAAN MALAYSIA · BM · EN · 中文 · PERCUMA"
              : "MALAYSIAN PUBLIC PDFS · BM · EN · 中文 · FREE CITIZEN ACCESS"}
          </p>

          <h1
            id="hero-title"
            className="font-heading text-4xl font-bold tracking-[-0.04em] text-balance text-foreground sm:text-6xl lg:text-[4.65rem] lg:leading-[0.98]"
          >
            <span className="block">
              {leadWords}{" "}
              <span className="relative inline-block border border-dashed border-primary/70 bg-primary/[0.04] px-2.5 py-0.5 text-foreground">
                {/* 4 corner Figma selection handles */}
                <span aria-hidden="true" className="absolute -top-1 -left-1 size-2 border border-primary bg-background" />
                <span aria-hidden="true" className="absolute -top-1 -right-1 size-2 border border-primary bg-background" />
                <span aria-hidden="true" className="absolute -bottom-1 -left-1 size-2 border border-primary bg-background" />
                <span aria-hidden="true" className="absolute -bottom-1 -right-1 size-2 border border-primary bg-background" />
                {boxedWord}
                <span
                  aria-hidden="true"
                  className="absolute -right-1 -bottom-5 rounded bg-primary px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-normal text-primary-foreground shadow-xs"
                >
                  {ms ? "anda" : "plain"}
                </span>
              </span>
            </span>
            <span className="mt-2 block text-3xl font-bold tracking-[-0.03em] sm:text-5xl lg:text-[3.4rem]">
              <span className="text-muted-foreground">{secondPartA}</span>{" "}
              <span className="text-foreground">{secondPartB}</span>
            </span>
          </h1>

          <p className="mt-7 max-w-[58ch] text-base leading-relaxed text-muted-foreground sm:text-lg">
            {subhead}
          </p>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <MagneticButton>
              <Link
                href="/workspace"
                className="inline-flex h-12 items-center gap-2 rounded-full bg-primary px-6 text-sm font-semibold text-primary-foreground shadow-sm transition-all hover:opacity-95 active:scale-[0.98]"
              >
                <span>{cta}</span>
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </MagneticButton>

            <a
              href="#demo-section"
              className="inline-flex h-12 items-center gap-2 rounded-full border border-border bg-card px-5 text-sm font-semibold text-foreground transition-colors hover:border-primary/40 hover:bg-muted active:scale-[0.98]"
            >
              <Play className="size-3.5 text-primary" aria-hidden="true" />
              <span>{ctaSecondary}</span>
            </a>

            <a
              href="#how-it-works"
              className="inline-flex h-12 items-center gap-2 rounded-full border border-border bg-card px-5 text-sm font-semibold text-foreground transition-colors hover:border-primary/40 hover:bg-muted active:scale-[0.98]"
            >
              <span>{howItWorks}</span>
              <ArrowRight className="size-4 text-muted-foreground" aria-hidden="true" />
            </a>
          </div>

          <p className="mt-7 font-mono text-[11px] text-muted-foreground sm:text-xs">
            {ms
              ? "LHDN · KWSP · JPN · PERKESO · Petikan Halaman Rasmi · Bahasa Melayu, English & 中文"
              : "LHDN · KWSP · JPN · PERKESO · Verified Page Citations · Bahasa Melayu, English & 中文"}
          </p>
        </motion.div>
      </div>
    </section>
  )
}
