import Image from "next/image"
import { ArrowDown, ArrowRight, FileText } from "lucide-react"
import { LocalizedLink as Link } from "@/components/i18n"
import { getLocale } from "@/lib/i18n/server"
import Footer from "@/components/footer"
import { TechStackLogos } from "@/components/tech-stack-logos"
import { getLandingCopy, getComparison } from "@/components/landing/content"
import {
  getExperienceCopy,
  TECH_STACK,
} from "@/components/landing/experience-copy"
import { NodusHero } from "@/components/landing/nodus-hero"
import { AnswerExperience } from "@/components/landing/story"
import { StoryStage } from "@/components/landing/story-stage"
import { BentoCapabilities } from "@/components/landing/bento-capabilities"
import { DocumentComparison } from "@/components/landing/comparison"
import { ExperienceShell } from "@/components/landing/experience-shell"
import { LandingDemoPlayer } from "@/components/landing/demo-player"
import styles from "./landing.module.css"

const DEMO_VIDEO_SRC =
  "https://stream.mux.com/VZtzUzGRv02OhRnZCxcNg49OilvolTqdnFLEqBsTwaxU/medium.mp4"

const MARQUEE_ITEMS = [
  "LHDN",
  "KWSP",
  "JPN",
  "PERKESO",
  "IMIGRESEN",
  "PTPTN",
  "BAHASA MELAYU",
  "ENGLISH",
  "中文",
  "VERIFIED CITATIONS",
]

export default async function Home() {
  const language = await getLocale()
  const copy = getLandingCopy(language)
  const experience = getExperienceCopy(language)
  const comparison = getComparison(language)
  const ms = language === "ms"

  return (
    <ExperienceShell>
      <main id="landing-main" tabIndex={-1}>
        <NodusHero
          language={language}
          headline1={copy.headline1}
          headline2={copy.headline2}
          subhead={copy.subhead}
          cta={copy.cta}
          ctaSecondary={copy.ctaSecondary}
          howItWorks={copy.howItWorks}
        />

        {/* Editorial Statement Interlude */}
        <section
          aria-labelledby="statement-heading"
          className="mx-auto max-w-5xl px-4 py-24 text-center sm:px-6 lg:py-36"
        >
          <p className="mb-5 font-mono text-xs font-semibold tracking-[0.14em] text-primary uppercase">
            {ms
              ? "Dokumen anda. Bahasa anda. Bukti sebenar."
              : "Your documents. Your language. Verified proof."}
          </p>
          <h2
            id="statement-heading"
            className="font-heading text-3xl font-bold tracking-[-0.035em] text-balance text-foreground sm:text-5xl lg:text-6xl lg:leading-[1.05]"
          >
            {experience.problem.map((line) => (
              <span key={line} className="block">
                {line}
              </span>
            ))}
          </h2>
        </section>

        {/* Problem -> Solution Editorial Band */}
        <div className={styles.bandSurface}>
          <section
            id="the-problem"
            className={styles.sectionWrap}
            aria-labelledby="solution-heading"
          >
            <div className={styles.narrativeGrid}>
              <div>
                <p className="mb-3 font-mono text-xs font-semibold tracking-[0.14em] text-primary uppercase">
                  01 — {experience.solution}
                </p>
                <h2 id="solution-heading" className={styles.problemTitle}>
                  {experience.solution}
                </h2>
                <p className="mt-5 max-w-[52ch] text-base leading-relaxed text-muted-foreground">
                  {experience.problemDescription}
                </p>
              </div>

              <div id="the-solution" className={styles.solutionCard}>
                <div className="grid grid-cols-3 gap-2.5 overflow-hidden rounded-xl border border-border/80 bg-muted/50 p-2.5">
                  <div className="overflow-hidden rounded-lg border border-border/60 bg-card">
                    <Image
                      src="/assets/MyKad.webp"
                      alt="MyKad document illustration"
                      width={1536}
                      height={1024}
                      className="h-24 w-full object-cover"
                      sizes="(max-width: 768px) 30vw, 180px"
                    />
                  </div>
                  <div className="overflow-hidden rounded-lg border border-border/60 bg-card">
                    <Image
                      src="/assets/passport.webp"
                      alt="Malaysian passport illustration"
                      width={1536}
                      height={1024}
                      className="h-24 w-full object-cover"
                      sizes="(max-width: 768px) 30vw, 180px"
                    />
                  </div>
                  <div className="overflow-hidden rounded-lg border border-border/60 bg-card">
                    <Image
                      src="/assets/person.webp"
                      alt="Malaysian citizen reading plain-language answers"
                      width={680}
                      height={1024}
                      className="h-24 w-full object-cover object-top"
                      sizes="(max-width: 768px) 30vw, 180px"
                    />
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <span className="inline-flex size-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <FileText aria-hidden="true" size={18} />
                  </span>
                  <h3 className="font-heading text-lg font-semibold text-foreground">
                    {ms ? "Jawapan terus dengan petikan rasmi" : "Plain answers with verified citations"}
                  </h3>
                </div>
                <p>{experience.solutionDescription}</p>
                <div>
                  <a href="#how-it-works" className={styles.textLink}>
                    {copy.howItWorks}
                    <ArrowDown aria-hidden="true" size={16} />
                  </a>
                </div>
              </div>
            </div>
          </section>
        </div>

        <StoryStage language={language} />
        <AnswerExperience copy={experience} />

        {/* Horizontal Marquee Ticker */}
        <div className={styles.marqueeWrap} aria-hidden="true">
          <div className={styles.marqueeTrack}>
            {[...MARQUEE_ITEMS, ...MARQUEE_ITEMS].map((item, idx) => (
              <span key={`${item}-${idx}`}>
                {item}
                <i className={styles.marqueeDot} />
              </span>
            ))}
          </div>
        </div>

        <BentoCapabilities language={language} />

        <DocumentComparison
          copy={comparison}
          language={language}
          label={experience.comparison}
        />

        {/* Technology & 4-Step Pipeline */}
        <div className={styles.bandSurface}>
          <section
            className={styles.sectionWrap}
            aria-labelledby="technology-heading"
          >
            <div className={styles.sectionHeader}>
              <div>
                <p className="mb-2 font-mono text-xs font-semibold tracking-[0.14em] text-primary uppercase">
                  02 — {copy.howItWorks}
                </p>
                <h2 id="technology-heading">{experience.stackHeading}</h2>
              </div>
              <p>{experience.stackDescription}</p>
            </div>
            <TechStackLogos techs={TECH_STACK} />
            <ol className={styles.pipelineGrid}>
              {copy.steps.map((step) => (
                <li key={step.n} className={styles.pipelineStep}>
                  <span className={styles.pipelineNum}>{step.n}</span>
                  <h3>{step.title}</h3>
                  <p>{step.desc}</p>
                </li>
              ))}
            </ol>
          </section>
        </div>

        {/* Interactive Desktop + Mobile Demo Stage */}
        <section
          className={styles.sectionWrap}
          id="demo-section"
          aria-labelledby="demo-heading"
        >
          <div className={styles.sectionHeader}>
            <div>
              <p className="mb-2 font-mono text-xs font-semibold tracking-[0.14em] text-primary uppercase">
                03 — {copy.watchDemo}
              </p>
              <h2 id="demo-heading">{copy.watchDemo}</h2>
            </div>
            <p>{copy.seeItWork}</p>
          </div>
          <div className={styles.videoFrame}>
            <LandingDemoPlayer src={DEMO_VIDEO_SRC} />
            <noscript>
              <p>{experience.demoLoading}</p>
              <Link href="/workspace" className={styles.textLink}>
                {copy.cta}
                <ArrowRight aria-hidden="true" size={18} />
              </Link>
            </noscript>
          </div>
        </section>
      </main>
      <Footer editorial />
    </ExperienceShell>
  )
}
