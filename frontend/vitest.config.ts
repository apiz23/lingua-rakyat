import { defineConfig } from "vitest/config"
import tsconfigPaths from "vite-tsconfig-paths"

// Provide compiler options inline so Vite/esbuild does not load the mobile
// tsconfig (which extends `expo/tsconfig.base`, unavailable in frontend-only
// installs) when tests import mobile source files.
const esbuildTsconfig = JSON.stringify({
  compilerOptions: {
    target: "ES2022",
    jsx: "react-jsx",
    useDefineForClassFields: true,
  },
})

export default defineConfig({
  plugins: [tsconfigPaths()],
  esbuild: {
    tsconfigRaw: esbuildTsconfig,
  },
  test: {
    environment: "node",
    include: ["lib/**/*.test.ts"],
  },
})
