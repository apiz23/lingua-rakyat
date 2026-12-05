import styles from "@/app/(public)/landing.module.css"

export function ExperienceShell({ children }: { children: React.ReactNode }) {
  return (
    <div className={styles.landing} data-immersive-landing>
      {children}
    </div>
  )
}
