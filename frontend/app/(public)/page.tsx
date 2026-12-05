import Image from "next/image"
import { ArrowRight, ArrowDown, FileText, Globe, ShieldCheck } from "lucide-react"
import { Button } from "@/components/ui/button"
import { LocalizedLink as Link, UiText } from "@/components/i18n"
import { getLocale } from "@/lib/i18n/server"
import Footer from "@/components/footer"
import { TechStackLogos } from "@/components/tech-stack-logos"
import { getLandingCopy, getComparison } from "@/components/landing/content"
import {
  getExperienceCopy,
  TECH_STACK,
} from "@/components/landing/experience-copy"
import { HeroHeading } from "@/components/landing/hero-heading"
import { DocumentStory, AnswerExperience } from "@/components/landing/story"
import { DocumentComparison } from "@/components/landing/comparison"
import { ExperienceShell } from "@/components/landing/experience-shell"
import { LandingDemoPlayer } from "@/components/landing/demo-player"
import styles from "./landing.module.css"

const DEMO_VIDEO_SRC =
  "https://stream.mux.com/VZtzUzGRv02OhRnZCxcNg49OilvolTqdnFLEqBsTwaxU/medium.mp4"

export default async function Home() {
  const language = await getLocale()
  const copy = getLandingCopy(language)
  const experience = getExperienceCopy(language)
  const comparison = getComparison(language)

  return (
    <ExperienceShell>
      <main id="landing-main" tabIndex={-1}>
        <section className={styles.hero} data-hero aria-labelledby="hero-title">
          <div className={styles.heroCopy}>
            <div className={styles.eyebrowPill}>
              <span className={styles.eyebrowDot} aria-hidden="true" />
              <span>
                <UiText text="Lingua Rakyat" /> · {experience.languages}
              </span>
            </div>

            <div id="hero-title">
              <HeroHeading
                key={language}
                first={copy.headline1}
                second={copy.headline2}
              />
            </div>

            <p className={styles.heroSubhead}>{copy.subhead}</p>

            <div className={styles.actions}>
              <Button asChild size="lg">
                <Link href="/workspace">
                  {copy.cta}
                  <ArrowRight data-icon="inline-end" aria-hidden="true" />
                </Link>
              </Button>
              <a href="#demo-section" className={styles.textLink}>
                {copy.ctaSecondary}
                <ArrowRight aria-hidden="true" size={17} />
              </a>
            </div>

            <div
              className={styles.languages}
              aria-label={experience.languages}
            >
              <Globe aria-hidden="true" size={16} />
              <span className={styles.langChip} lang="ms">
                Bahasa Melayu
              </span>
              <span className={styles.langChip} lang="en">
                English
              </span>
              <span className={styles.langChip} lang="zh">
                中文
              </span>
            </div>
          </div>

          <div
            className={styles.heroVisual}
            role="img"
            aria-label={experience.illustration}
          >
            <div className={styles.heroBackdrop} aria-hidden="true">
              <Image
                src="/assets/background-new3.webp"
                alt=""
                fill
                sizes="(max-width: 1024px) 100vw, 45vw"
                priority
              />
            </div>

            <div className={styles.visualStage}>
              <div className={styles.heroCard} data-parallax="-30">
                <Image
                  src="/assets/MyKad.webp"
                  alt=""
                  width={1536}
                  height={1024}
                  sizes="(max-width: 700px) 45vw, 20vw"
                />
              </div>
              <div className={styles.heroPassport} data-parallax="-45">
                <Image
                  src="/assets/passport.webp"
                  alt=""
                  width={1536}
                  height={1024}
                  sizes="(max-width: 700px) 40vw, 18vw"
                />
              </div>
              <div className={styles.heroPerson} data-parallax="-15">
                <Image
                  src="/assets/person.webp"
                  alt=""
                  width={680}
                  height={1024}
                  sizes="(max-width: 700px) 58vw, 24vw"
                  priority
                />
              </div>
            </div>

            <div className={styles.citationFloat}>
              <span className={styles.citationBadge}>
                <ShieldCheck aria-hidden="true" size={16} />
                <UiText text="Grounded in source PDFs" />
              </span>
              <a href="#the-problem" className={styles.textLink}>
                {experience.journey}
                <ArrowDown aria-hidden="true" size={15} />
              </a>
            </div>
          </div>
        </section>

        <div className={styles.bandSurface}>
          <section
            id="the-problem"
            className={styles.sectionWrap}
            aria-labelledby="problem-heading"
          >
            <div className={styles.narrativeGrid}>
              <h2 id="problem-heading" className={styles.problemTitle}>
                {experience.problem.map((line) => (
                  <span key={line} data-progress-word>
                    {line}
                  </span>
                ))}
              </h2>

              <div id="the-solution" className={styles.solutionCard}>
                <div className="flex items-center gap-3">
                  <span className="inline-flex size-9 items-center justify-center rounded-md bg-primary/10 text-primary">
                    <FileText aria-hidden="true" size={18} />
                  </span>
                  <h2 id="solution-heading">{experience.solution}</h2>
                </div>
                <p>{experience.problemDescription}</p>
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

        <DocumentStory copy={experience} />
        <AnswerExperience copy={experience} />

        <section
          className={styles.sectionWrap}
          aria-labelledby="features-heading"
        >
          <div className={styles.sectionHeader}>
            <h2 id="features-heading">{copy.whatItDoes}</h2>
            <p>{copy.builtFor}</p>
          </div>
          <div className={styles.bentoGrid}>
            {copy.features.map((feature, index) => {
              const spanClass =
                index === 0
                  ? styles.bentoLead
                  : index === 1
                    ? styles.bentoCompanion
                    : ""
              return (
                <article
                  key={feature.label}
                  data-feature={index}
                  className={`${styles.bentoCard} ${spanClass}`}
                >
                  <div className={styles.bentoTop}>
                    <span className={styles.bentoIcon}>
                      <feature.icon aria-hidden="true" size={20} strokeWidth={1.6} />
                    </span>
                    <span className={styles.bentoIndex}>
                      {String(index + 1).padStart(2, "0")}
                    </span>
                  </div>
                  <div>
                    <h3>{feature.label}</h3>
                    <p>{feature.desc}</p>
                  </div>
                </article>
              )
            })}
          </div>
        </section>

        <DocumentComparison
          copy={comparison}
          language={language}
          label={experience.comparison}
        />

        <div className={styles.bandSurface}>
          <section
            id="how-it-works"
            className={styles.sectionWrap}
            aria-labelledby="technology-heading"
          >
            <div className={styles.sectionHeader}>
              <h2 id="technology-heading">{experience.stackHeading}</h2>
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

        <section
          className={styles.sectionWrap}
          id="demo-section"
          aria-labelledby="demo-heading"
        >
          <div className={styles.sectionHeader}>
            <h2 id="demo-heading">{copy.watchDemo}</h2>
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

        <section className={styles.sectionWrap} aria-labelledby="closing-heading">
          <div className={styles.closingBanner}>
            <h2 id="closing-heading">{experience.finalTitle}</h2>
            <div className={styles.closingActions}>
              <p>{copy.builtFor}</p>
              <Button asChild size="lg">
                <Link href="/workspace">
                  {copy.cta}
                  <ArrowRight aria-hidden="true" data-icon="inline-end" />
                </Link>
              </Button>
            </div>
          </div>
        </section>
      </main>
      <Footer editorial />
    </ExperienceShell>
  )
}
