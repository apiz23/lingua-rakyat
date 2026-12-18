"use client"

import { motion, useReducedMotion } from "framer-motion"
import { ArrowRight, ArrowUpRight, BookOpen, ShieldCheck } from "lucide-react"
import { LocalizedLink as Link, UiText } from "@/components/i18n"
import { useLanguage } from "./language-provider"
import { GithubIcon } from "./ui/github"
import { LinkedinIcon } from "./ui/linkedin"

const WORDMARK = "Lingua Rakyat"

export default function Footer({ editorial = false }: { editorial?: boolean }) {
  const { language } = useLanguage()
  const reduced = useReducedMotion()
  const ms = language === "ms"

  const copy = {
    kicker: ms
      ? "Bahasa mudah. Sumber rasmi. Percuma untuk rakyat."
      : "Plain language. Official sources. Free for citizens.",
    title: ms
      ? "Fahami dasar awam dengan jelas."
      : "Make public documents yours.",
    desc: ms
      ? "Tanya soalan tentang LHDN, KWSP, JPN atau mana-mana PDF kerajaan dalam Bahasa Melayu, Inggeris, atau Cina — lengkap dengan petikan halaman."
      : "Ask about LHDN, KWSP, JPN, or any Malaysian government PDF in English, Bahasa Melayu, or Chinese — with every answer grounded in the source.",
    openWorkspace: ms ? "Buka ruang kerja" : "Open your workspace",
    architecture: ms ? "Lihat seni bina" : "Explore architecture",
    repo: ms ? "Teroka repositori" : "Explore the repository",
    exploreHeading: ms ? "Teroka Lingua Rakyat" : "Explore Lingua Rakyat",
    openHeading: ms ? "Dibina secara terbuka" : "Built in the open",
    openNote: ms
      ? "Sumber terbuka untuk akses maklumat awam yang lebih telus dan mudah difahami."
      : "Open-source civic RAG built for transparent, multilingual access to Malaysian public information.",
    home: ms ? "Utama" : "Home",
    workspace: ms ? "Ruang kerja" : "Workspace",
    results: ms ? "Keputusan & Penilaian" : "Results & Metrics",
    about: ms ? "Seni bina & Tentang" : "Architecture & About",
    bottomLeft: ms
      ? "Fahami maklumat awam dalam bahasa anda."
      : "Understand public information in your language.",
    bottomRight: ms
      ? "Berdasarkan PDF rasmi. Tiada akaun diperlukan untuk melayari."
      : "Grounded in official PDFs. No account required to browse.",
  }

  const exploreLinks = [
    { label: copy.home, href: "/" },
    { label: copy.workspace, href: "/workspace" },
    { label: copy.results, href: "/results" },
    { label: copy.about, href: "/about" },
  ]

  return (
    <footer
      data-editorial-footer={editorial ? "true" : undefined}
      className="relative overflow-hidden bg-[#060908] text-[#f5f7f5]"
    >
      {/* Subtle architectural grid lines */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_right,rgba(255,255,255,0.035)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.035)_1px,transparent_1px)] bg-[size:64px_64px]"
      />

      <div className="relative z-10 mx-auto max-w-7xl px-4 pt-20 pb-10 sm:px-6 lg:px-10 lg:pt-28">
        <div className="grid gap-14 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,0.9fr)] lg:gap-16">
          {/* Left Monumental CTA Column */}
          <div>
            <p className="font-mono text-xs font-semibold tracking-[0.14em] text-emerald-400/90 uppercase">
              {copy.kicker}
            </p>
            <h2 className="mt-4 max-w-[14ch] font-heading text-4xl font-bold tracking-[-0.04em] text-balance text-[#f5f7f5] sm:text-6xl lg:text-[4.5rem] lg:leading-[0.96]">
              {copy.title}
            </h2>
            <p className="mt-5 max-w-[48ch] text-sm leading-relaxed text-[#a6b3ab] sm:text-base">
              {copy.desc}
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                href="/workspace"
                className="inline-flex h-12 items-center gap-2 rounded-full bg-emerald-400 px-6 text-sm font-semibold text-[#05110b] transition-all hover:bg-emerald-300 active:scale-[0.98]"
              >
                <span>{copy.openWorkspace}</span>
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>

              <Link
                href="/about"
                className="inline-flex h-12 items-center gap-2 rounded-full border border-white/15 bg-white/[0.03] px-5 text-sm font-medium text-[#e8eee9] transition-colors hover:border-emerald-400/50 hover:bg-white/[0.07] active:scale-[0.98]"
              >
                <BookOpen className="size-4 text-emerald-400" aria-hidden="true" />
                <span>{copy.architecture}</span>
                <ArrowUpRight className="size-3.5 opacity-70" aria-hidden="true" />
              </Link>

              <a
                href="https://github.com/apiz23/lingua-rakyat"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-12 items-center gap-2 rounded-full border border-white/15 bg-white/[0.03] px-5 text-sm font-medium text-[#e8eee9] transition-colors hover:border-emerald-400/50 hover:bg-white/[0.07] active:scale-[0.98]"
              >
                <GithubIcon size={16} />
                <span>{copy.repo}</span>
                <ArrowUpRight className="size-3.5 opacity-70" aria-hidden="true" />
              </a>
            </div>
          </div>

          {/* Right Navigation Columns */}
          <nav
            aria-label="Footer"
            className="grid gap-10 sm:grid-cols-2 lg:pt-4"
          >
            <div>
              <h3 className="font-mono text-[11px] font-semibold tracking-[0.14em] text-[#839188] uppercase">
                {copy.exploreHeading}
              </h3>
              <ul className="mt-4 space-y-3 text-sm">
                {exploreLinks.map((item) => (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      className="inline-flex items-center gap-1.5 text-emerald-300/90 transition-colors hover:text-emerald-200 hover:underline hover:underline-offset-4"
                    >
                      {item.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h3 className="font-mono text-[11px] font-semibold tracking-[0.14em] text-[#839188] uppercase">
                {copy.openHeading}
              </h3>
              <ul className="mt-4 space-y-3 text-sm">
                <li>
                  <a
                    href="https://github.com/apiz23/lingua-rakyat"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-emerald-300/90 transition-colors hover:text-emerald-200 hover:underline hover:underline-offset-4"
                  >
                    <UiText text="GitHub" />
                    <ArrowUpRight className="size-3.5" aria-hidden="true" />
                  </a>
                </li>
                <li>
                  <a
                    href="https://www.linkedin.com/in/muh-hafizuddin/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-emerald-300/90 transition-colors hover:text-emerald-200 hover:underline hover:underline-offset-4"
                  >
                    <LinkedinIcon size={14} />
                    <UiText text="LinkedIn" />
                    <ArrowUpRight className="size-3.5" aria-hidden="true" />
                  </a>
                </li>
              </ul>
              <p className="mt-4 text-xs leading-relaxed text-[#839188]">
                {copy.openNote}
              </p>
            </div>
          </nav>
        </div>

        {/* Bottom Meta Divider */}
        <div className="mt-16 flex flex-col items-start justify-between gap-3 border-t border-emerald-400/20 pt-6 text-xs text-emerald-300/80 sm:flex-row sm:items-center">
          <span>{copy.bottomLeft}</span>
          <span className="inline-flex items-center gap-1.5 text-[#9eb0a5]">
            <ShieldCheck className="size-3.5 text-emerald-400" aria-hidden="true" />
            {copy.bottomRight}
          </span>
        </div>
      </div>

      {/* Signature Sunrise Giant Wordmark */}
      <div className="relative overflow-hidden pt-6 sm:pt-10">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-56 bg-[radial-gradient(ellipse_70%_80%_at_50%_100%,rgba(52,211,153,0.22),transparent_72%)]"
        />
        <Link
          href="/"
          aria-label="Lingua Rakyat home"
          className="group relative block w-full overflow-hidden text-center select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
        >
          <span className="sr-only">
            <UiText text="Lingua Rakyat" />
          </span>
          <div
            aria-hidden="true"
            className="mx-auto flex translate-y-[16%] items-baseline justify-center font-heading text-[clamp(3.25rem,12.5vw,12.25rem)] leading-[0.82] font-bold tracking-[-0.055em] whitespace-nowrap text-[#f5f7f5]"
          >
            {WORDMARK.split("").map((char, idx) => (
              <motion.span
                key={`${char}-${idx}`}
                initial={reduced ? false : { opacity: 0.15, y: 42 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{
                  type: "spring",
                  stiffness: 110,
                  damping: 22,
                  delay: idx * 0.025,
                }}
                className="inline-block transition-transform duration-300 group-hover:-translate-y-1"
              >
                {char === " " ? "\u00A0" : char}
              </motion.span>
            ))}
          </div>
        </Link>
      </div>
    </footer>
  )
}
