"use client"

import { UiText, useTranslations } from "@/components/i18n"
import { usePathname } from "@/components/i18n"

import { useAuth, UserButton } from "@clerk/nextjs"
import Image from "next/image"
import { motion, useReducedMotion } from "framer-motion"
import { ArrowRight, Globe } from "lucide-react"
import { useLanguage } from "@/components/language-provider"
import { LocalizedLink as Link } from "@/components/i18n"
import { cn } from "@/lib/utils"
import styles from "./landing-chrome.module.css"
import { useEffect } from "react"

type Item = { href: string; label: string }

export function ExperienceNav({
  label,
  items,
  editorial = false,
}: {
  label: string
  items: Item[]
  editorial?: boolean
}) {
  const t = useTranslations()
  const reduced = useReducedMotion()

  const { language, setLanguage } = useLanguage()
  const pathname = usePathname()
  const hasMainContent =
    editorial || pathname === "/about" || pathname === "/results"
  const { isLoaded, isSignedIn } = useAuth()

  useEffect(() => {
    if (!editorial) return
    const header = document.querySelector<HTMLElement>("[data-landing-header]")
    if (!header) return
    const updateHeight = () =>
      document.documentElement.style.setProperty(
        "--landing-header-height",
        `${header.getBoundingClientRect().height}px`
      )
    const observer = new ResizeObserver(updateHeight)
    observer.observe(header)
    updateHeight()
    let frame = 0
    const revealFocus = (event: FocusEvent) => {
      const target = event.target
      if (
        !(target instanceof HTMLElement) ||
        !target.closest("[data-immersive-landing]") ||
        header.contains(target)
      )
        return
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const box = target.getBoundingClientRect()
        const bottom = header.getBoundingClientRect().bottom
        if (box.top < bottom + 16 && box.bottom > 0)
          window.scrollBy({ top: box.top - bottom - 24, behavior: "instant" })
      })
    }
    document.addEventListener("focusin", revealFocus)
    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
      document.removeEventListener("focusin", revealFocus)
      document.documentElement.style.removeProperty("--landing-header-height")
    }
  }, [editorial])

  const isPublicPortal = label === "Public portal" || label === "Portal awam"

  return (
    <header
      data-landing-header={editorial ? "" : undefined}
      className={cn(
        styles.header,
        !editorial && "sticky top-0 z-40 border-b border-border/75 bg-background/88 backdrop-blur-md"
      )}
    >
      {hasMainContent && (
        <a
          className={styles.skipLink}
          href={editorial ? "#landing-main" : "#public-main"}
        >
          {language === "ms" ? "Langkau ke kandungan" : "Skip to content"}
        </a>
      )}

      <div className="mx-auto flex min-h-[4.25rem] max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6 lg:px-8">
        {/* Left: Clean Brand Lockup */}
        <Link
          href="/"
          className="group inline-flex min-w-0 shrink-0 items-center gap-2.5 rounded-lg text-foreground transition-opacity hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
        >
          <Image
            src="/icons/android-chrome-512x512.png"
            alt=""
            width={32}
            height={32}
            className="size-8 shrink-0 rounded-lg object-contain"
            priority
          />
          <span className="truncate font-heading text-base font-bold tracking-tight sm:text-[1.05rem]">
            <UiText text="Lingua Rakyat" />
          </span>
        </Link>

        {/* Center: Standalone Floating Pill Navigation */}
        <nav
          aria-label={t("{value0} navigation", { value0: t(label) })}
          className="order-3 flex w-full flex-wrap items-center justify-center gap-1 rounded-full border border-border bg-card/95 p-1 shadow-2xs sm:order-none sm:w-auto"
        >
          {!isPublicPortal ? (
            <span className="hidden px-3 text-[11px] font-semibold tracking-[0.12em] text-muted-foreground uppercase lg:inline">
              <UiText text={label} />
            </span>
          ) : null}
          {items.map((item) => {
            const active = pathname === item.href
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative rounded-full px-4 py-1.5 text-xs font-medium transition-colors sm:text-sm",
                  active
                    ? "text-foreground"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                {active && (
                  <motion.span
                    layoutId={reduced ? undefined : "experience-nav-active-pill"}
                    transition={{ type: "spring", stiffness: 300, damping: 28 }}
                    className="absolute inset-0 -z-10 rounded-full bg-muted shadow-2xs"
                    aria-hidden="true"
                  />
                )}
                <span className="relative z-10">
                  <UiText text={item.label} />
                </span>
              </Link>
            )
          })}
        </nav>

        {/* Right: Minimalist Actions */}
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <button
            type="button"
            onClick={() => setLanguage(language === "ms" ? "en" : "ms")}
            aria-label={
              language === "ms"
                ? t("Switch to English")
                : t("Tukar ke Bahasa Melayu")
            }
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-card px-3 font-mono text-xs font-medium text-foreground transition-colors hover:border-primary/40 hover:bg-muted active:scale-[0.98]"
          >
            <Globe className="size-3.5 text-muted-foreground" aria-hidden="true" />
            <span>{language === "ms" ? "BM" : "EN"}</span>
          </button>

          {isLoaded &&
            (isSignedIn ? (
              <>
                {isPublicPortal && (
                  <Link
                    href="/workspace"
                    className="inline-flex h-9 items-center gap-1.5 rounded-full bg-primary px-4 text-xs font-semibold text-primary-foreground shadow-xs transition-all hover:opacity-95 active:scale-[0.98] sm:text-sm"
                  >
                    <UiText text="My workspace" />
                    <ArrowRight className="size-3.5" aria-hidden="true" />
                  </Link>
                )}
                <UserButton />
              </>
            ) : (
              <>
                <Link
                  href="/sign-in"
                  className="inline-flex h-9 items-center rounded-full px-3.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground sm:text-sm"
                >
                  <UiText text="Sign in" />
                </Link>
                {isPublicPortal && (
                  <Link
                    href="/workspace"
                    className="inline-flex h-9 items-center gap-1.5 rounded-full bg-primary px-4 text-xs font-semibold text-primary-foreground shadow-xs transition-all hover:opacity-95 active:scale-[0.98] sm:text-sm"
                  >
                    <UiText text="Open workspace" />
                    <ArrowRight className="size-3.5" aria-hidden="true" />
                  </Link>
                )}
              </>
            ))}
        </div>
      </div>
    </header>
  )
}

export function ExperienceFrame({
  label,
  items,
  children,
}: {
  label: string
  items: Item[]
  children: React.ReactNode
}) {
  return (
    <>
      <ExperienceNav label={label} items={items} />
      <main>{children}</main>
    </>
  )
}
