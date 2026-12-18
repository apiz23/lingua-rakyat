import { existsSync, statSync } from "node:fs"
import { registerHooks } from "node:module"
import path from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")

function resolveExisting(base) {
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    `${base}.js`,
    `${base}.mjs`,
    `${base}.json`,
    path.join(base, "index.ts"),
    path.join(base, "index.tsx"),
    path.join(base, "index.js"),
  ]
  return (
    candidates.find((candidate) => {
      try {
        return existsSync(candidate) && statSync(candidate).isFile()
      } catch {
        return false
      }
    }) ?? null
  )
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith("@/")) {
      const target = resolveExisting(path.join(root, specifier.slice(2)))
      if (target) return nextResolve(pathToFileURL(target).href, context)
    }
    if (
      (specifier.startsWith("./") || specifier.startsWith("../")) &&
      !path.extname(specifier) &&
      context.parentURL?.startsWith("file:")
    ) {
      const parent = fileURLToPath(context.parentURL)
      const target = resolveExisting(path.resolve(path.dirname(parent), specifier))
      if (target) return nextResolve(pathToFileURL(target).href, context)
    }
    return nextResolve(specifier, context)
  },
})
