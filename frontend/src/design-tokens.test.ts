import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

/*
 * Guards the HA-02 palette at the source level. Tailwind v4 silently emits nothing for a utility whose
 * token is undefined, so a wrong shade number renders with no colour at all, and it happily emits stock
 * palette colours that are not part of the design system. Neither shows up as a build or lint error, so
 * these checks walk the whole tree instead of a hand-maintained file list.
 */

const SRC = new URL('.', import.meta.url)
const TOKEN_FAMILIES = ['brand', 'gulf', 'ink', 'sand', 'success', 'warning', 'danger', 'info']
const STOCK_FAMILIES = [
  'slate', 'gray', 'zinc', 'neutral', 'stone', 'red', 'orange', 'amber', 'yellow', 'lime', 'green',
  'emerald', 'teal', 'cyan', 'sky', 'blue', 'indigo', 'violet', 'purple', 'fuchsia', 'pink', 'rose',
]
const COLOR_PREFIX =
  '(?:text|bg|border|ring|accent|divide|from|via|to|outline|fill|stroke|shadow|decoration|caret|placeholder)'

function sourceFiles(): string[] {
  return readdirSync(SRC, { recursive: true, encoding: 'utf8' })
    .filter((name) => /\.tsx?$/.test(name))
    .map((name) => name.replace(/\\/g, '/'))
    .sort()
}

function read(relative: string): string {
  return readFileSync(new URL(relative, SRC), 'utf8')
}

const files = sourceFiles()

it('finds the source tree it is meant to scan', () => {
  // A broken glob would make every assertion below pass vacuously.
  expect(files).toContain('App.tsx')
  expect(files).toContain('routes/guards.tsx')
  expect(files.filter((f) => f.startsWith('components/ui/')).length).toBeGreaterThan(15)
})

it('only uses colour tokens that index.css actually defines', () => {
  const css = read('index.css')
  const defined = new Set(
    [...css.matchAll(/--color-([a-z]+-\d+)\s*:/g)].map((match) => match[1]),
  )
  expect(defined.size).toBeGreaterThan(20)

  const referenced = new RegExp(`\\b${COLOR_PREFIX}-(${TOKEN_FAMILIES.join('|')})-(\\d+)\\b`, 'g')
  const missing: string[] = []
  for (const file of files) {
    for (const match of read(file).matchAll(referenced)) {
      const token = `${match[1]}-${match[2]}`
      if (!defined.has(token)) missing.push(`${file}: ${match[0]} (no --color-${token})`)
    }
  }
  expect(missing).toEqual([])
})

it('keeps stock Tailwind palette colours out of every source file', () => {
  const stock = new RegExp(`\\b${COLOR_PREFIX}-(?:${STOCK_FAMILIES.join('|')})-\\d+\\b`, 'g')
  const offenders: string[] = []
  for (const file of files) {
    const hits = [...read(file).matchAll(stock)].map((match) => match[0])
    if (hits.length) offenders.push(`${file}: ${[...new Set(hits)].join(', ')}`)
  }
  expect(offenders).toEqual([])
})

/*
 * HA-08: text needs 4.5:1 and control borders 3:1 (doc/UAE_MARKET.md, read on phones in strong sunlight). The pairs
 * below are the ones the components and pages actually use; the colours are read from index.css, so retuning a token
 * that breaks a pair fails here.
 */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (light + 0.05) / (dark + 0.05)
}

it('meets 4.5:1 for text and 3:1 for control borders', () => {
  const css = read('index.css')
  const colour = (token: string) => {
    if (token === 'white') return '#ffffff'
    const value = css.match(new RegExp(`--color-${token}:\\s*(#[0-9a-f]{6})`, 'i'))?.[1]
    if (!value) throw new Error(`no --color-${token} in index.css`)
    return value
  }
  const TEXT: [string, string][] = [
    ['ink-900', 'ink-50'], ['ink-700', 'ink-100'], ['ink-600', 'white'], ['ink-600', 'ink-50'],
    ['ink-500', 'white'], ['ink-500', 'ink-50'], ['ink-500', 'ink-100'], ['ink-500', 'brand-50'],
    ['brand-700', 'white'], ['brand-800', 'brand-50'], ['brand-800', 'brand-100'], ['white', 'brand-700'],
    ['danger-700', 'white'], ['danger-700', 'danger-50'], ['white', 'danger-600'], ['warning-700', 'warning-50'],
    ['success-700', 'success-50'], ['info-700', 'info-50'],
    ['ink-900', 'sand-100'], ['ink-700', 'sand-100'], ['ink-600', 'sand-100'], ['ink-500', 'sand-100'],
    ['brand-700', 'sand-100'], ['brand-800', 'sand-100'], ['sand-800', 'sand-100'], ['sand-700', 'sand-50'],
    // The dark shell: nav text and group labels on the sidebar, the active item, hover rows, the odometer readout.
    ['gulf-100', 'gulf-900'], ['gulf-300', 'gulf-900'], ['white', 'gulf-900'], ['white', 'brand-600'],
    ['gulf-100', 'gulf-800'], ['gulf-300', 'gulf-800'], ['white', 'gulf-800'], ['sand-100', 'gulf-900'],
    ['brand-800', 'brand-100'], ['gulf-100', 'gulf-950'],
    // The VIN plate, table headers, the notification count and the inbox filter.
    ['ink-900', 'sand-50'], ['ink-600', 'ink-100'], ['ink-700', 'ink-100'], ['brand-700', 'brand-50'],
  ]
  const BORDERS: [string, string][] = [
    ['ink-400', 'white'], ['ink-400', 'ink-50'], ['ink-400', 'ink-100'], ['ink-400', 'sand-100'],
    ['danger-600', 'white'], ['danger-600', 'ink-50'], ['brand-600', 'white'], ['brand-600', 'ink-50'],
    // Icons on the sidebar and its hover surface, the active-item bar, the StatCard icon tiles.
    ['gulf-300', 'gulf-900'], ['gulf-300', 'gulf-800'], ['sand-300', 'gulf-900'], ['brand-700', 'brand-50'],
    ['warning-700', 'warning-50'], ['danger-700', 'danger-50'], ['ink-700', 'ink-100'],
  ]
  const failures = [
    ...TEXT.filter(([fg, bg]) => contrast(colour(fg), colour(bg)) < 4.5).map(([fg, bg]) => `text ${fg} on ${bg}`),
    ...BORDERS.filter(([fg, bg]) => contrast(colour(fg), colour(bg)) < 3).map(([fg, bg]) => `border ${fg} on ${bg}`),
  ]
  expect(failures).toEqual([])
})

it('gives form controls borders that reach 3:1 (never the decorative ink-200/300)', () => {
  for (const file of ['components/ui/control-styles.ts', 'components/ui/button-styles.ts', 'components/ui/Checkbox.tsx']) {
    expect(read(file), file).not.toMatch(/\bborder-ink-(?:100|200|300)\b/)
  }
  expect(read('components/ui/control-styles.ts')).toMatch(/\bborder-ink-400\b/)
  expect(read('components/ui/control-styles.ts')).not.toMatch(/placeholder:text-ink-(?:100|200|300|400)\b/)
})

it('stops infinite animations (the spinner) under prefers-reduced-motion', () => {
  const reduced = read('index.css').match(/@media \(prefers-reduced-motion: reduce\)\s*\{([\s\S]*?)\n {2}\}/)?.[1] ?? ''
  expect(reduced).toMatch(/animation-iteration-count:\s*1\s*!important/)
  expect(reduced).toMatch(/animation-duration:/)
})

it('self-hosts Noto Sans and Noto Sans Arabic: woff2 from public/fonts, swap, split by unicode-range, no CDN', () => {
  const css = read('index.css')
  const faces = [...css.matchAll(/@font-face\s*\{([\s\S]*?)\}/g)].map((match) => match[1])
  expect(faces).toHaveLength(4)
  for (const face of faces) {
    expect(face).toMatch(/font-display:\s*swap/)
    expect(face).toMatch(/unicode-range:/)
    const url = face.match(/url\('([^']+)'\)/)?.[1] ?? ''
    expect(url).toMatch(/^\/fonts\/Noto[\w-]+\.woff2$/)
    expect(existsSync(new URL(`../public${url}`, SRC)), url).toBe(true)
  }
  expect(faces.filter((face) => face.includes("'Noto Sans Arabic'"))).toHaveLength(2)
  expect(css).not.toMatch(/https?:\/\//)
  expect(css).toMatch(/--font-sans:\s*'Noto Sans', 'Noto Sans Arabic'/)
  // The licence travels with the fonts.
  expect(existsSync(new URL('../public/fonts/OFL-arabic.txt', SRC))).toBe(true)
  expect(existsSync(new URL('../public/fonts/OFL-latin-greek-cyrillic.txt', SRC))).toBe(true)
})
