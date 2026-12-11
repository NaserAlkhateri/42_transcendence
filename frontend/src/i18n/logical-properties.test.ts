// Full RTL mirroring (HA-03) relies on logical layout utilities: ms-/me-, ps-/pe-, start-/end-, text-start/end,
// rounded-s/e, border-s/e. A physical class (ml-4, left-0, text-right…) would stay put when the page turns
// right to left, so this test walks every source file and fails on one. See README.md, Right-to-left.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const SRC = fileURLToPath(new URL('..', import.meta.url))

// A Tailwind utility, with any variant prefixes (sm:, hover:, focus:, rtl:) and an optional "!" or "-".
const PHYSICAL = new RegExp(
  String.raw`(?<![\w-])(?:[a-z-]+:)*!?-?(?:` +
    [
      String.raw`(?:m|p|scroll-m|scroll-p)[lr]-[\w.[\]/-]+`,
      String.raw`(?:left|right)-[\w.[\]/-]+`,
      String.raw`text-(?:left|right)`,
      String.raw`float-(?:left|right)`,
      String.raw`clear-(?:left|right)`,
      String.raw`rounded-(?:[lr]|tl|tr|bl|br)(?:-[\w]+)?`,
      String.raw`border-[lr](?:-[\w-]+)?`,
      String.raw`space-x-[\w.]+`,
      String.raw`divide-x(?:-[\w]+)?`,
      String.raw`origin-(?:top-|bottom-)?(?:left|right)`,
    ].join('|') +
    String.raw`)(?![\w-])`,
  'g',
)

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return sources(path)
    return /\.(tsx|ts)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : []
  })
}

/** Class names live in string literals; scan only those, so prose in comments cannot trip the check. */
function stringLiterals(source: string): string[] {
  return [...source.matchAll(/'[^'\n]*'|"[^"\n]*"|`[^`]*`/g)].map((m) => m[0])
}

describe('logical layout utilities', () => {
  it('the pattern catches physical classes and lets logical ones through', () => {
    const hits = (text: string) => text.match(PHYSICAL) ?? []
    expect(hits('ml-2 pr-4 left-0 sm:text-right rounded-l-md border-r space-x-2 focus:left-2 -mr-1')).toHaveLength(9)
    expect(hits('ms-2 pe-4 start-0 sm:text-end rounded-s-md border-e gap-2 focus:start-2 -me-1 rtl:-scale-x-100')).toEqual([])
  })

  it('no source file uses a physical left/right utility', () => {
    const offenders: string[] = []
    const files = sources(SRC)
    expect(files.length).toBeGreaterThan(50) // the walk really found the app
    for (const file of files) {
      for (const literal of stringLiterals(readFileSync(file, 'utf8'))) {
        for (const match of literal.match(PHYSICAL) ?? []) offenders.push(`${relative(SRC, file)}: ${match}`)
      }
    }
    expect(offenders).toEqual([])
  })
})
