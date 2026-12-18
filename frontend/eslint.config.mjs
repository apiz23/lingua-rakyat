import { defineConfig, globalIgnores } from "eslint/config"
import nextVitals from "eslint-config-next/core-web-vitals"
import nextTs from "eslint-config-next/typescript"

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next*/**",
    "qa/**",
    "test-results*/**",
    "playwright-report/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Generated / static assets and unused vendored references.
    "public/**",
    "coverage/**",
    "dist/**",
    "components/ui/logo-carousel.tsx",
    "components/ui/terminal.tsx",
  ]),
  {
    // Vendored React Compiler-heavy player kept for video playback; rule
    // findings are upstream quirks rather than app-code issues.
    files: ["components/ui/media-player.tsx"],
    rules: {
      "react-hooks/preserve-manual-memoization": "off",
      "react-hooks/purity": "off",
      "react-hooks/refs": "off",
      "react-hooks/immutability": "off",
      "@typescript-eslint/no-empty-object-type": "off",
    },
  },
  {
    // Used by chat/pdf dialogs; upstream effect pattern.
    files: ["components/smoothui/dialog/index.tsx"],
    rules: {
      "react-hooks/set-state-in-effect": "off",
    },
  },
  {
    // Vendored ref helper consumed by media-player.
    files: ["lib/compose-refs.ts"],
    rules: {
      "react-hooks/use-memo": "off",
    },
  },
])

export default eslintConfig
