import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'

import type { EffectiveRole } from '../auth/auth-context'
import {
  Alert, Avatar, Badge, Button, Card, Checkbox, DIRECTIONAL_ICONS, EmptyState, FormAlert, Icon, ICON_NAMES, IconButton, Modal,
  OdometerReadout, PageHeader, Pagination, Select, Spinner, StatCard, Table, Textarea, TextField, Toolbar, VinPlate,
  type BadgeVariant, type IconName, type StatTone, type TableColumn,
} from '../components/ui'
import { cx } from '../components/ui/cx'
import { useLanguage, useT } from '../i18n/context'
import { formatDate, formatNumber, ltr, t as translate } from '../i18n/core'
import type { MessageKey } from '../i18n/en'
import { LtrText } from '../i18n/LtrText'
import { ROLE_LABELS } from '../lib/roles'
import { CATEGORY_LABELS, formatOdometer, type RecordCategory } from '../lib/timeline'
import { useDocumentTitle } from '../lib/useDocumentTitle'

/*
 * The living style guide (/design-system, public, linked from the footer). Every value on it is read from the real
 * tokens and components: swatch hex codes and contrast ratios are measured from what the browser painted, so the page
 * cannot drift from index.css. All examples are UAE demo data (doc/UAE_MARKET.md).
 */

// --- page sections and the in-page index ---------------------------------------------------------------------------

const SECTIONS = [
  { id: 'ds-palette', title: 'ds.palette' },
  { id: 'ds-identity', title: 'ds.identity' },
  { id: 'ds-structure', title: 'ds.structure' },
  { id: 'ds-buttons', title: 'ds.buttons' },
  { id: 'ds-forms', title: 'ds.forms' },
  { id: 'ds-badges', title: 'ds.badges' },
  { id: 'ds-alerts', title: 'ds.alerts' },
  { id: 'ds-records', title: 'ds.records' },
  { id: 'ds-modal', title: 'ds.modal' },
  { id: 'ds-icons', title: 'ds.icons' },
] as const satisfies readonly { id: string; title: MessageKey }[]

type SectionId = (typeof SECTIONS)[number]['id']
const SECTION_IDS: readonly SectionId[] = SECTIONS.map((section) => section.id)

/** The section being read: the first one crossing a band under the sticky top bar. Without IntersectionObserver
 *  (old browsers, tests) nothing is highlighted and the index still works as plain links. */
function useActiveSection(ids: readonly SectionId[]): SectionId | undefined {
  const [active, setActive] = useState<SectionId>()
  useEffect(() => {
    if (typeof IntersectionObserver !== 'function') return
    const inBand = new Map<string, boolean>()
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) inBand.set(entry.target.id, entry.isIntersecting)
      const first = ids.find((id) => inBand.get(id))
      if (first) setActive(first)
    }, { rootMargin: '-96px 0px -55% 0px' })
    for (const id of ids) {
      const element = document.getElementById(id)
      if (element) observer.observe(element)
    }
    return () => observer.disconnect()
  }, [ids])
  return active
}

function PageIndex({ active }: { active?: SectionId }) {
  const t = useT()
  const labelId = useId()
  return (
    <nav aria-labelledby={labelId} className="min-w-0 @min-[68rem]/page:sticky @min-[68rem]/page:top-24 @min-[68rem]/page:col-start-2 @min-[68rem]/page:row-start-1">
      <p id={labelId} className="text-sm font-semibold text-ink-900">{t('ds.onThisPage')}</p>
      {/* Phones: one row of chips that scrolls on its own. Tablets: chips that wrap. A page wide enough for a side
          column next to full-width sections (guests from 1280px, under the sidebar from 1440px): a sticky list. */}
      <ul className="-mx-4 mt-2 flex gap-2 overflow-x-auto px-4 py-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 @min-[68rem]/page:mt-3 @min-[68rem]/page:flex-col @min-[68rem]/page:gap-0 @min-[68rem]/page:border-s @min-[68rem]/page:border-ink-200 @min-[68rem]/page:py-0">
        {SECTIONS.map((section) => (
          <li key={section.id} className="shrink-0">
            <a
              href={`#${section.id}`}
              aria-current={active === section.id ? 'true' : undefined}
              className={cx(
                'flex h-10 items-center whitespace-nowrap rounded-full bg-white px-4 text-sm text-ink-700 ring-1 ring-inset ring-ink-200 transition-colors hover:text-ink-900 hover:ring-ink-400',
                'aria-[current=true]:bg-brand-50 aria-[current=true]:font-semibold aria-[current=true]:text-brand-800 aria-[current=true]:ring-brand-200',
                '@min-[68rem]/page:-ms-px @min-[68rem]/page:h-auto @min-[68rem]/page:min-h-9 @min-[68rem]/page:whitespace-normal @min-[68rem]/page:rounded-none @min-[68rem]/page:border-s-2 @min-[68rem]/page:border-transparent @min-[68rem]/page:bg-transparent @min-[68rem]/page:py-1.5 @min-[68rem]/page:ring-0',
                '@min-[68rem]/page:hover:border-ink-400 @min-[68rem]/page:aria-[current=true]:border-brand-600 @min-[68rem]/page:aria-[current=true]:bg-transparent',
              )}
            >
              {t(section.title)}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  )
}

// --- layout helpers --------------------------------------------------------------------------------------------------

/** One section of the page: a titled Card (a named region) that is also the container its contents measure against.
 *  Its h2 is set at the section-heading step of the type scale (20/28 px), so that the three heading levels below the
 *  page title read as three steps: section 20 px, sub-topic 17 px, colour family 14 px. */
function Section({ id, title, description, actions, children }: { id: SectionId; title: string; description?: ReactNode; actions?: ReactNode; children: ReactNode }) {
  return (
    <Card id={id} title={title} description={description && <span className="block max-w-[72ch]">{description}</span>} actions={actions}
      className="@container scroll-mt-6 [&>div:first-child_h2]:text-xl">
      <div className="flex flex-col gap-8">{children}</div>
    </Card>
  )
}

/** A sub-topic inside a section: an h3, an optional note and the specimens, separated from the previous one by a rule. */
function Block({ title, note, first = false, children }: { title: string; note?: ReactNode; first?: boolean; children: ReactNode }) {
  return (
    <div className={cx('min-w-0', !first && 'border-t border-ink-100 pt-8')}>
      <h3>{title}</h3>
      {note && <p className="mt-1 max-w-[72ch] text-sm text-ink-600">{note}</p>}
      <div className="mt-4">{children}</div>
    </div>
  )
}

/** A labelled row of specimens: the label in a fixed column at the inline start from medium widths up. */
function SpecRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-3 border-t border-ink-100 py-4 first:border-t-0 first:pt-0 last:pb-0 @xl:grid-cols-[9rem_minmax(0,1fr)] @xl:items-center @xl:gap-6">
      <p className="text-sm font-medium text-ink-600">{label}</p>
      <div className="flex flex-wrap items-center gap-3">{children}</div>
    </div>
  )
}

/** Size variants listed one under the other, the size name in a narrow column so the specimens line up (above the
 *  specimen on phones, where a large VIN plate needs the whole width). */
function SizeList({ items }: { items: { label: string; node: ReactNode }[] }) {
  return (
    <dl className="flex flex-col gap-4">
      {items.map((item) => (
        <div key={item.label} className="flex min-w-0 flex-col items-start gap-1.5 @sm:flex-row @sm:items-center @sm:gap-4">
          <dt className="shrink-0 text-xs text-ink-600 @sm:w-16">{item.label}</dt>
          <dd className="min-w-0">{item.node}</dd>
        </div>
      ))}
    </dl>
  )
}

const SIZES = ['sm', 'md', 'lg'] as const

// --- measured colours -----------------------------------------------------------------------------------------------

type Rgb = readonly [number, number, number]

/** "rgb(18, 97, 80)" → [18, 97, 80]. Anything else (no stylesheet, a translucent colour) → undefined. */
function parseRgb(value: string): Rgb | undefined {
  const match = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)\s*(?:[,/]\s*([\d.]+)(%?)\s*)?\)$/.exec(value.trim())
  if (!match) return undefined
  const alpha = match[4] === undefined ? 1 : Number(match[4]) / (match[5] ? 100 : 1)
  return alpha < 1 ? undefined : [Number(match[1]), Number(match[2]), Number(match[3])]
}

function toHex(rgb: Rgb): string {
  return `#${rgb.map((value) => Math.round(value).toString(16).padStart(2, '0')).join('')}`
}

/** WCAG 2 relative luminance and contrast ratio (the same formula as design-tokens.test.ts). */
function luminance(rgb: Rgb): number {
  const linear = rgb.map((value) => value / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2]
}

function contrastRatio(a: Rgb, b: Rgb): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (light + 0.05) / (dark + 0.05)
}

/** The text and background colours the browser painted on an element, read once it is in the document. */
function usePaintedColours<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [colours, setColours] = useState<{ fg?: Rgb; bg?: Rgb }>({})
  useLayoutEffect(() => {
    const element = ref.current
    if (!element) return
    const style = getComputedStyle(element)
    setColours({ fg: parseRgb(style.color), bg: parseRgb(style.backgroundColor) })
  }, [])
  return [ref, colours] as const
}

// --- palette and typography -----------------------------------------------------------------------------------------

type Swatch = readonly [shade: string, className: string]
interface Family { name: MessageKey; use?: MessageKey; swatches: readonly Swatch[] }

const CORE_FAMILIES: Family[] = [
  {
    name: 'ds.family.brand', use: 'ds.use.brand', swatches: [
      ['50', 'bg-brand-50'], ['100', 'bg-brand-100'], ['200', 'bg-brand-200'], ['300', 'bg-brand-300'], ['400', 'bg-brand-400'],
      ['500', 'bg-brand-500'], ['600', 'bg-brand-600'], ['700', 'bg-brand-700'], ['800', 'bg-brand-800'], ['900', 'bg-brand-900'],
    ],
  },
  {
    name: 'ds.family.gulf', use: 'ds.use.gulf', swatches: [
      ['100', 'bg-gulf-100'], ['300', 'bg-gulf-300'], ['700', 'bg-gulf-700'], ['800', 'bg-gulf-800'], ['900', 'bg-gulf-900'], ['950', 'bg-gulf-950'],
    ],
  },
  {
    name: 'ds.family.sand', use: 'ds.use.sand', swatches: [
      ['50', 'bg-sand-50'], ['100', 'bg-sand-100'], ['200', 'bg-sand-200'], ['300', 'bg-sand-300'], ['700', 'bg-sand-700'], ['800', 'bg-sand-800'],
    ],
  },
  {
    name: 'ds.family.ink', use: 'ds.use.ink', swatches: [
      ['50', 'bg-ink-50'], ['100', 'bg-ink-100'], ['200', 'bg-ink-200'], ['300', 'bg-ink-300'], ['400', 'bg-ink-400'],
      ['500', 'bg-ink-500'], ['600', 'bg-ink-600'], ['700', 'bg-ink-700'], ['800', 'bg-ink-800'], ['900', 'bg-ink-900'],
    ],
  },
]

const STATUS_FAMILIES: Family[] = [
  { name: 'ds.success', swatches: [['50', 'bg-success-50'], ['200', 'bg-success-200'], ['700', 'bg-success-700']] },
  { name: 'ds.warning', swatches: [['50', 'bg-warning-50'], ['200', 'bg-warning-200'], ['700', 'bg-warning-700']] },
  { name: 'ds.danger', swatches: [['50', 'bg-danger-50'], ['200', 'bg-danger-200'], ['600', 'bg-danger-600'], ['700', 'bg-danger-700']] },
  { name: 'ds.info', swatches: [['50', 'bg-info-50'], ['200', 'bg-info-200'], ['700', 'bg-info-700']] },
]

function SwatchTile({ shade, className }: { shade: string; className: string }) {
  const [ref, { bg }] = usePaintedColours<HTMLSpanElement>()
  return (
    <li className="flex min-w-0 items-center gap-3 @xl:flex-col @xl:items-stretch @xl:gap-2">
      <span ref={ref} aria-hidden="true" className={cx('size-10 shrink-0 rounded-control ring-1 ring-inset ring-ink-900/10 @xl:h-12 @xl:w-auto', className)} />
      <span className="min-w-0 text-xs leading-5">
        <span className="block font-semibold text-ink-900 tabular-nums">{shade}</span>
        {/* font-mono on the bdi itself, so the code keeps the mono face inside Arabic text. */}
        <span className="block text-ink-600">{bg ? <bdi dir="ltr" className="font-mono">{toHex(bg)}</bdi> : null}</span>
      </span>
    </li>
  )
}

/** One colour family: its name, what it is for, and its shades (a list on phones, a row of tiles from medium widths). */
function FamilyRow({ family, columns }: { family: Family; columns: string }) {
  const t = useT()
  const id = useId()
  return (
    <div className="min-w-0">
      <h4 id={id} className="text-sm font-semibold text-ink-900">{t(family.name)}</h4>
      {family.use && <p className="mt-0.5 max-w-[72ch] text-sm text-ink-600">{t(family.use)}</p>}
      <ul aria-labelledby={id} className={cx('mt-3 grid grid-cols-2 gap-x-4 gap-y-3 @xl:gap-x-2', columns)}>
        {family.swatches.map(([shade, className]) => <SwatchTile key={shade} shade={shade} className={className} />)}
      </ul>
    </div>
  )
}

interface Pair { use: MessageKey; fg: string; bg: string; className: string; graphic?: boolean }

const PAIRS: Pair[] = [
  { use: 'ds.pair.body', fg: 'ink-900', bg: 'white', className: 'bg-white text-ink-900' },
  { use: 'ds.pair.secondary', fg: 'ink-600', bg: 'white', className: 'bg-white text-ink-600' },
  { use: 'ds.pair.lightest', fg: 'ink-500', bg: 'white', className: 'bg-white text-ink-500' },
  { use: 'ds.pair.link', fg: 'brand-700', bg: 'white', className: 'bg-white text-brand-700' },
  { use: 'ds.pair.button', fg: 'white', bg: 'brand-700', className: 'bg-brand-700 text-white' },
  { use: 'ds.pair.border', fg: 'ink-400', bg: 'white', className: 'bg-white text-ink-400', graphic: true },
  { use: 'ds.pair.plate', fg: 'ink-900', bg: 'sand-50', className: 'bg-sand-50 text-ink-900' },
  { use: 'ds.pair.odometer', fg: 'sand-100', bg: 'gulf-900', className: 'bg-gulf-900 text-sand-100' },
  { use: 'ds.pair.navLabel', fg: 'gulf-300', bg: 'gulf-900', className: 'bg-gulf-900 text-gulf-300' },
  { use: 'ds.pair.success', fg: 'success-700', bg: 'success-50', className: 'bg-success-50 text-success-700' },
  { use: 'ds.pair.flag', fg: 'warning-700', bg: 'warning-50', className: 'bg-warning-50 text-warning-700' },
  { use: 'ds.pair.error', fg: 'danger-700', bg: 'danger-50', className: 'bg-danger-50 text-danger-700' },
]

function ContrastTile({ pair }: { pair: Pair }) {
  const t = useT()
  const { language } = useLanguage()
  const [ref, { fg, bg }] = usePaintedColours<HTMLDivElement>()
  // Rounded down, so a pair never "passes" by rounding up.
  const ratio = fg && bg ? Math.floor(contrastRatio(fg, bg) * 100) / 100 : undefined
  const target = pair.graphic ? 3 : 4.5
  let verdict: { variant: BadgeVariant; label: MessageKey } | undefined
  if (ratio !== undefined) {
    if (ratio < target) verdict = { variant: 'danger', label: 'ds.contrast.fail' }
    else if (pair.graphic) verdict = { variant: 'success', label: 'ds.contrast.graphic' }
    else verdict = { variant: 'success', label: ratio >= 7 ? 'ds.contrast.aaa' : 'ds.contrast.aa' }
  }
  return (
    <li className="flex flex-col overflow-hidden rounded-control border border-ink-200">
      <div ref={ref} className={cx('flex h-20 items-center justify-between gap-3 px-4', pair.className)}>
        {pair.graphic
          ? <span aria-hidden="true" className="h-10 w-24 rounded-control border border-current bg-white" />
          : <span aria-hidden="true" className="text-2xl font-bold">{t('ds.sample')}</span>}
        {ratio !== undefined && (
          <span className={cx('text-sm font-semibold tabular-nums', pair.graphic && 'text-ink-600')}>
            <bdi dir="ltr">{t('ds.contrast.ratio', { ratio: ratio.toFixed(2) })}</bdi>
          </span>
        )}
      </div>
      <div className="flex flex-1 items-start justify-between gap-3 border-t border-ink-200 bg-white px-4 py-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-ink-900">{t(pair.use)}</p>
          <p className="text-xs text-ink-600">{t('ds.contrast.on', { fg: ltr(pair.fg, language), bg: ltr(pair.bg, language) })}</p>
        </div>
        {verdict && <Badge variant={verdict.variant} dot className="shrink-0 whitespace-nowrap">{t(verdict.label)}</Badge>}
      </div>
    </li>
  )
}

const TYPE_STEPS: { name: MessageKey; spec: MessageKey; specimen: MessageKey; latin: string; arabic: string }[] = [
  {
    name: 'ds.type.h1', spec: 'ds.type.h1Spec', specimen: 'ds.vehicle',
    latin: 'text-[1.875rem] font-bold leading-[2.375rem] tracking-[-0.015em] text-balance', arabic: 'text-[1.875rem] font-bold leading-[1.4] text-balance',
  },
  {
    name: 'ds.type.h2', spec: 'ds.type.h2Spec', specimen: 'ds.specimen.h2',
    latin: 'text-xl font-[650] leading-7 tracking-[-0.005em]', arabic: 'text-xl font-[650] leading-[1.4]',
  },
  {
    name: 'ds.type.h3', spec: 'ds.type.h3Spec', specimen: 'ds.specimen.h3',
    latin: 'text-[1.0625rem] font-semibold leading-6', arabic: 'text-[1.0625rem] font-semibold leading-[1.4]',
  },
  { name: 'ds.type.body', spec: 'ds.type.bodySpec', specimen: 'ds.specimen.body', latin: 'text-base leading-[1.6]', arabic: 'text-base leading-[1.7]' },
  { name: 'ds.type.small', spec: 'ds.type.smallSpec', specimen: 'ds.specimen.small', latin: 'text-sm text-ink-600', arabic: 'text-sm text-ink-600' },
]

const DEMO_VIN = 'JTMHX01J5M4012345'
/** One row of the type scale: stacked on phones; the label above the two scripts side by side on a medium card; the
 *  label in its own column next to them on a wide one. */
const TYPE_GRID = 'grid gap-x-8 gap-y-2 @xl:grid-cols-2 @2xl:grid-cols-[8rem_minmax(0,1fr)_minmax(0,1fr)]'
const TYPE_LABEL = '@xl:col-span-2 @2xl:col-span-1'

/** The type scale in both scripts, whatever the page language: Latin from the English catalog, Arabic from the Arabic
 *  one, each marked with its own lang so the Arabic rules (font, line height, no letter-spacing) apply. */
function TypeScale() {
  const t = useT()
  const scripts = [
    { lang: 'en', dir: 'ltr', font: 'font-sans', name: t('ds.typeface.latin') },
    { lang: 'ar', dir: 'rtl', font: 'font-arabic', name: t('ds.typeface.arabic') },
  ] as const
  return (
    <div>
      <div className={cx(TYPE_GRID, 'gap-y-4 @xl:items-center')}>
        <div className={TYPE_LABEL}>
          <p className="text-sm font-semibold text-ink-900">{t('ds.type.faces')}</p>
          <p className="text-xs text-ink-600">{t('ds.type.facesSpec')}</p>
        </div>
        {scripts.map((script) => (
          <div key={script.lang} className="rounded-control bg-ink-50 px-5 py-4">
            {/* A fixed-height line: the taller Arabic glyphs must not push the tile's text lower than the Latin one. */}
            <p lang={script.lang} dir={script.dir} className={cx(script.font, 'flex h-12 items-center gap-3 text-4xl leading-none text-ink-900')}>
              <span className="font-normal">{translate('ds.sample', undefined, script.lang)}</span>
              <span className="font-bold">{translate('ds.sample', undefined, script.lang)}</span>
            </p>
            <p className="mt-3 text-sm font-semibold text-ink-900">{script.name}</p>
            <p className="text-xs text-ink-600">{t('ds.typeface.weights')}</p>
          </div>
        ))}
      </div>
      <div className="mt-2">
        {TYPE_STEPS.map((step) => (
          <div key={step.name} className={cx(TYPE_GRID, 'border-b border-ink-100 py-5 @xl:items-baseline')}>
            <div className={TYPE_LABEL}>
              <p className="text-sm font-semibold text-ink-900">{t(step.name)}</p>
              <p className="text-xs text-ink-600">{t(step.spec)}</p>
            </div>
            {scripts.map((script) => (
              <p key={script.lang} lang={script.lang} dir={script.dir} className={cx(script.font, 'min-w-0 text-ink-900', script.lang === 'en' ? step.latin : step.arabic)}>
                {translate(step.specimen, undefined, script.lang)}
              </p>
            ))}
          </div>
        ))}
        <div className={cx(TYPE_GRID, 'pt-5 @xl:items-center')}>
          <div className={TYPE_LABEL}>
            <p className="text-sm font-semibold text-ink-900">{t('ds.type.mono')}</p>
            <p className="text-xs text-ink-600">{t('ds.type.monoSpec')}</p>
          </div>
          {scripts.map((script) => (
            <p key={script.lang} lang={script.lang} dir={script.dir} className={cx(script.font, 'flex min-w-0 flex-wrap items-center gap-2 text-sm text-ink-600')}>
              <span>{translate('ds.vin', { vin: '' }, script.lang).trim()}</span>
              <VinPlate vin={DEMO_VIN} size="sm" />
            </p>
          ))}
        </div>
      </div>
    </div>
  )
}

function PaletteSection() {
  const t = useT()
  return (
    <Section id="ds-palette" title={t('ds.palette')} description={t('ds.paletteNote')}>
      <Block first title={t('ds.colour')}>
        <div className="flex flex-col gap-7">
          {/* All shades in one row on a wide card. On a narrower one, rows of five, or one row of six for the six-shade
              families so that no shade sits alone on a second row. */}
          {CORE_FAMILIES.map((family) => (
            <FamilyRow key={family.name} family={family} columns={family.swatches.length > 6 ? '@xl:grid-cols-5 @3xl:grid-cols-10' : '@xl:grid-cols-6 @3xl:grid-cols-10'} />
          ))}
        </div>
      </Block>
      <Block title={t('ds.semantic')} note={t('ds.semanticNote')}>
        <div className="grid gap-7 @2xl:grid-cols-2 @2xl:gap-x-8">
          {STATUS_FAMILIES.map((family) => <FamilyRow key={family.name} family={family} columns="@xl:grid-cols-5" />)}
        </div>
      </Block>
      <Block title={t('ds.contrast')} note={t('ds.contrastNote')}>
        <ul className="grid gap-3 @xl:grid-cols-2 @3xl:grid-cols-3">
          {PAIRS.map((pair) => <ContrastTile key={pair.use} pair={pair} />)}
        </ul>
      </Block>
      <Block title={t('ds.typeScale')} note={t('ds.typeNote')}>
        <TypeScale />
      </Block>
    </Section>
  )
}

// --- record identity ------------------------------------------------------------------------------------------------

const PEOPLE: { name: MessageKey; role: EffectiveRole }[] = [
  { name: 'ds.person.1', role: 'entity_staff' },
  { name: 'ds.person.2', role: 'entity_admin' },
  { name: 'ds.person.3', role: 'platform_admin' },
]

function IdentitySection() {
  const t = useT()
  const person = t('ds.person.1')
  return (
    <Section id="ds-identity" title={t('ds.identity')} description={t('ds.identityNote')}>
      <Block first title={t('ds.inContext')} note={t('ds.inContextNote')}>
        {/* A specimen of the vehicle page header, not a real heading of this page. */}
        <div className="overflow-hidden rounded-card border border-ink-200">
          <div className="flex flex-col gap-5 p-5 @2xl:flex-row @2xl:items-start @2xl:justify-between sm:p-6">
            <div className="min-w-0">
              <p className="text-2xl font-bold leading-8 text-ink-900">{t('ds.vehicle')}</p>
              <div className="mt-3"><VinPlate vin={DEMO_VIN} size="lg" /></div>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <Badge variant="warning" dot>{t('ds.mileageFlag')}</Badge>
                <Badge variant="info" dot>{t('ds.status.corrected')}</Badge>
              </div>
            </div>
            <OdometerReadout km={91_300} size="lg" label={t('ds.latestReading')} />
          </div>
          <div className="flex items-center gap-3 border-t border-ink-100 bg-ink-50 px-5 py-3 sm:px-6">
            <Avatar name={person} size="sm" />
            <p className="min-w-0 text-sm text-ink-600">{t('ds.recordedBy', { name: person, workshop: t('ds.demoWorkshop.oasis') })}</p>
          </div>
        </div>
      </Block>
      <div className="grid gap-8 border-t border-ink-100 pt-8 @2xl:grid-cols-2">
        <Block first title={t('ds.vinPlate')} note={t('ds.vinPlateNote')}>
          <SizeList items={SIZES.map((size) => ({ label: t(`ds.size.${size}`), node: <VinPlate vin={DEMO_VIN} size={size} /> }))} />
        </Block>
        <Block first title={t('ds.odometerReadout')} note={t('ds.odometerNote')}>
          <SizeList items={[
            ...SIZES.map((size) => ({ label: t(`ds.size.${size}`), node: <OdometerReadout km={45_200} size={size} /> })),
            { label: t('ds.withLabel'), node: <OdometerReadout km={91_300} label={t('ds.latestReading')} /> },
          ]} />
        </Block>
      </div>
      <Block title={t('ds.avatar')} note={t('ds.avatarNote')}>
        <div className="flex flex-col gap-6 @2xl:flex-row @2xl:items-center @2xl:gap-16">
          <div className="flex items-end gap-6">
            {SIZES.map((size) => (
              <div key={size} className="flex flex-col items-center gap-2">
                <Avatar name={person} size={size} />
                <span className="text-xs text-ink-600">{t(`ds.size.${size}`)}</span>
              </div>
            ))}
          </div>
          <ul className="grid gap-4 @xl:grid-cols-3 @2xl:flex-1">
            {PEOPLE.map(({ name, role }) => (
              <li key={name} className="flex min-w-0 items-center gap-3">
                <Avatar name={t(name)} />
                <div className="min-w-0 leading-tight">
                  <p className="truncate text-sm font-semibold text-ink-900">{t(name)}</p>
                  <p className="mt-0.5 truncate text-xs text-ink-600">{ROLE_LABELS[role]}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </Block>
    </Section>
  )
}

// --- page structure -------------------------------------------------------------------------------------------------

const SLOTS = ['title', 'meta', 'description', 'actions'] as const

/** A wireframe of PageHeader with numbered callouts, and the slots it stands for. The wireframe is decorative. */
function HeaderAnatomy() {
  const t = useT()
  const marker = 'flex size-5 shrink-0 items-center justify-center rounded-full bg-brand-700 text-[0.6875rem] font-bold leading-none text-white'
  return (
    <div className="grid gap-6 @2xl:grid-cols-2 @2xl:items-center @2xl:gap-10">
      <div aria-hidden="true" className="rounded-card border border-dashed border-ink-300 bg-ink-50 p-5">
        <div className="flex items-start gap-4">
          <div className="flex min-w-0 flex-1 flex-col gap-3">
            <div className="flex items-center gap-2.5"><span className={marker}>1</span><span className="h-4 w-3/4 rounded-full bg-ink-800" /></div>
            <div className="flex items-center gap-2.5"><span className={marker}>2</span><span className="h-3.5 w-12 rounded-full bg-brand-200" /><span className="h-3.5 w-16 rounded-full bg-ink-200" /></div>
            <div className="flex items-center gap-2.5"><span className={marker}>3</span><span className="h-2.5 flex-1 rounded-full bg-ink-300" /></div>
          </div>
          <div className="flex items-center gap-2.5"><span className={marker}>4</span><span className="h-9 w-16 rounded-control bg-brand-700" /></div>
        </div>
      </div>
      <ol className="flex flex-col gap-3 text-sm text-ink-700">
        {SLOTS.map((slot, index) => (
          <li key={slot} className="flex items-start gap-3">
            <span aria-hidden="true" className={cx(marker, 'mt-0.5')}>{index + 1}</span>
            <span>{t(`ds.slot.${slot}`)}</span>
          </li>
        ))}
      </ol>
    </div>
  )
}

const STATS: { label: MessageKey; hint: MessageKey; value: number; icon: IconName; tone: StatTone }[] = [
  { label: 'ds.stat.records', hint: 'ds.stat.recordsHint', value: 1284, icon: 'records', tone: 'brand' },
  { label: 'ds.stat.vehicles', hint: 'ds.stat.vehiclesHint', value: 312, icon: 'car', tone: 'neutral' },
  { label: 'ds.stat.flags', hint: 'ds.stat.flagsHint', value: 7, icon: 'flag', tone: 'warning' },
  { label: 'ds.stat.rejected', hint: 'ds.stat.rejectedHint', value: 2, icon: 'alert', tone: 'danger' },
]

function StructureSection() {
  const t = useT()
  const { language } = useLanguage()
  return (
    <Section id="ds-structure" title={t('ds.structure')} description={t('ds.structureNote')}>
      <Block first title={t('ds.pageHeader')} note={t('ds.pageHeaderNote')}>
        <HeaderAnatomy />
      </Block>
      <Block title={t('ds.statCards')} note={t('ds.statCardsNote')}>
        <div className="grid gap-4 @xl:grid-cols-2">
          {STATS.map((stat) => (
            <StatCard key={stat.label} label={t(stat.label)} value={formatNumber(stat.value, language)} hint={t(stat.hint)} icon={stat.icon} tone={stat.tone} />
          ))}
        </div>
      </Block>
    </Section>
  )
}

// --- buttons, forms, badges, alerts ---------------------------------------------------------------------------------

function ButtonsSection() {
  const t = useT()
  return (
    <Section id="ds-buttons" title={t('ds.buttons')} description={t('ds.buttonsNote')}>
      <div>
        <SpecRow label={t('ds.row.variants')}>
          {(['primary', 'secondary', 'ghost', 'danger'] as const).map((variant) => <Button key={variant} variant={variant}>{t(`ds.variant.${variant}`)}</Button>)}
        </SpecRow>
        <SpecRow label={t('ds.row.sizes')}>
          {SIZES.map((size) => <Button key={size} size={size} variant="secondary">{t(`ds.size.${size}`)}</Button>)}
        </SpecRow>
        <SpecRow label={t('ds.row.withIcon')}>
          <Button icon="plus">{t('ds.button.add')}</Button>
          <Button variant="secondary" icon="download">{t('ds.button.download')}</Button>
          <Button variant="ghost" icon="edit">{t('ds.button.edit')}</Button>
        </SpecRow>
        <SpecRow label={t('ds.row.states')}>
          <Button disabled>{t('ds.disabled')}</Button>
          <Button loading>{t('ds.saving')}</Button>
        </SpecRow>
        <SpecRow label={t('ds.row.iconOnly')}>
          <IconButton icon="plus" label={t('ds.addExample')} />
          <IconButton icon="edit" variant="secondary" label={t('ds.editExample')} />
          <IconButton icon="trash" variant="danger" label={t('ds.deleteExample')} />
        </SpecRow>
        <SpecRow label={t('ds.row.progress')}>
          <span className="flex items-center gap-5 text-brand-700">
            {SIZES.map((size) => <Spinner key={size} size={size} />)}
          </span>
        </SpecRow>
      </div>
    </Section>
  )
}

const EMIRATES: MessageKey[] = [
  'emirate.Abu Dhabi', 'emirate.Dubai', 'emirate.Sharjah', 'emirate.Ajman', 'emirate.Umm Al Quwain', 'emirate.Ras Al Khaimah', 'emirate.Fujairah',
]

function FormsSection() {
  const t = useT()
  const [notes, setNotes] = useState('')
  const emirates = EMIRATES.map((key) => ({ value: key, label: t(key) }))
  return (
    <Section id="ds-forms" title={t('ds.forms')} description={t('ds.formsNote')}>
      <div className="grid gap-x-6 gap-y-5 @xl:grid-cols-2">
        <TextField label={t('ds.name')} hint={t('ds.nameHint')} />
        <TextField label={t('ds.invalidEmail')} error={t('ds.invalidEmailError')} />
        <Select label={t('ds.exampleRole')} options={[{ value: 'consumer', label: ROLE_LABELS.consumer }]} />
        <Select label={t('ds.emirate')} placeholder={t('ds.chooseEmirate')} options={emirates} error={t('validation.emirate')} />
        <Textarea label={t('ds.notes')} maxLength={120} value={notes} onChange={(event) => setNotes(event.target.value)} className="@xl:col-span-2" />
        <TextField label={t('ds.disabledField')} disabled />
        <Checkbox label={t('ds.updates')} description={t('ds.optional')} className="@xl:self-center @xl:pt-6" />
      </div>
    </Section>
  )
}

const BADGE_VARIANTS: { variant: BadgeVariant; label: MessageKey }[] = [
  { variant: 'neutral', label: 'ds.neutral' },
  { variant: 'brand', label: 'ds.family.brand' },
  { variant: 'success', label: 'ds.success' },
  { variant: 'warning', label: 'ds.warning' },
  { variant: 'danger', label: 'ds.danger' },
  { variant: 'info', label: 'ds.info' },
]

const STATUS_BADGES: { variant: BadgeVariant; label: MessageKey }[] = [
  { variant: 'success', label: 'orgStatus.approved' },
  { variant: 'warning', label: 'orgStatus.pending' },
  { variant: 'danger', label: 'orgStatus.rejected' },
  { variant: 'info', label: 'ds.status.corrected' },
  { variant: 'neutral', label: 'ds.status.recorded' },
  { variant: 'warning', label: 'ds.mileageFlag' },
]

function BadgesSection() {
  const t = useT()
  return (
    <Section id="ds-badges" title={t('ds.badges')} description={t('ds.badgesNote')}>
      <div>
        <SpecRow label={t('ds.row.labels')}>
          {BADGE_VARIANTS.map((badge) => <Badge key={badge.variant} variant={badge.variant}>{t(badge.label)}</Badge>)}
        </SpecRow>
        <SpecRow label={t('ds.row.status')}>
          {STATUS_BADGES.map((badge) => <Badge key={badge.label} variant={badge.variant} dot>{t(badge.label)}</Badge>)}
        </SpecRow>
      </div>
    </Section>
  )
}

function AlertsSection() {
  const t = useT()
  return (
    <Section id="ds-alerts" title={t('ds.alerts')} description={t('ds.alertsNote')}>
      <div className="flex flex-col gap-3">
        <Alert variant="success">{t('ds.saved')}</Alert>
        <Alert variant="warning" title={t('ds.mileageFlag')}>{t('ds.checkMileage')}</Alert>
        <Alert>{t('ds.demoInfo')}</Alert>
        <FormAlert message={t('ds.formError')} />
      </div>
    </Section>
  )
}

// --- records: toolbar, table, pagination, empty state ---------------------------------------------------------------

type DemoStatus = 'recorded' | 'corrected' | 'flagged'
type Workshop = 'falcon' | 'oasis' | 'sanddune'

/** One car's service history (the VIN plate above), newest first. The 41,800 km reading is lower than the 45,200 km
 *  recorded before it, so it carries the mileage flag the warning alert describes. */
interface DemoRow { id: string; date: string; service: 1 | 2 | 3 | 4 | 5 | 6; workshop: Workshop; category: RecordCategory; status: DemoStatus; km: number }

const DEMO_ROWS: DemoRow[] = [
  { id: 'r1', date: '2026-11-02', service: 1, workshop: 'oasis', category: 'repair', status: 'recorded', km: 91_300 },
  { id: 'r2', date: '2026-06-15', service: 2, workshop: 'falcon', category: 'maintenance', status: 'recorded', km: 82_400 },
  { id: 'r3', date: '2026-01-20', service: 3, workshop: 'sanddune', category: 'maintenance', status: 'corrected', km: 68_900 },
  { id: 'r4', date: '2025-08-09', service: 4, workshop: 'oasis', category: 'repair', status: 'recorded', km: 57_100 },
  { id: 'r5', date: '2025-03-14', service: 5, workshop: 'sanddune', category: 'maintenance', status: 'flagged', km: 41_800 },
  { id: 'r6', date: '2024-12-05', service: 6, workshop: 'falcon', category: 'maintenance', status: 'recorded', km: 45_200 },
]
const PAGE_SIZE = 2

const WORKSHOPS: Record<Workshop, { name: MessageKey; emirate: MessageKey }> = {
  falcon: { name: 'ds.demoWorkshop.falcon', emirate: 'emirate.Dubai' },
  oasis: { name: 'ds.demoWorkshop.oasis', emirate: 'emirate.Abu Dhabi' },
  sanddune: { name: 'ds.demoWorkshop.sanddune', emirate: 'emirate.Sharjah' },
}

const STATUSES: Record<DemoStatus, { label: MessageKey; variant: BadgeVariant }> = {
  recorded: { label: 'ds.status.recorded', variant: 'neutral' },
  corrected: { label: 'ds.status.corrected', variant: 'info' },
  flagged: { label: 'ds.mileageFlag', variant: 'warning' },
}

function RecordsSection() {
  const t = useT()
  const { language } = useLanguage()
  const [page, setPage] = useState(1)
  const emirates = EMIRATES.map((key) => ({ value: key, label: t(key) }))
  const categories = (Object.keys(CATEGORY_LABELS) as RecordCategory[]).map((value) => ({ value, label: CATEGORY_LABELS[value] }))
  const columns: TableColumn<DemoRow>[] = [
    { key: 'date', header: t('ds.date'), className: 'whitespace-nowrap', render: (row) => <LtrText>{formatDate(row.date, 'table', undefined, language)}</LtrText> },
    // Five columns, each secondary fact on a second line under its main one, so the odometer stays in view on a
    // laptop under the sidebar instead of behind a sideways scroll. On phones the table scrolls inside its own box,
    // so workshop names stay on one line there rather than breaking after every word.
    {
      key: 'record', header: t('ds.record'), render: (row) => (
        <>
          <span className="block font-medium text-ink-900">{t(`ds.demoService.${row.service}`)}</span>
          <span className="block text-xs text-ink-600">{CATEGORY_LABELS[row.category]}</span>
        </>
      ),
    },
    {
      key: 'workshop', header: t('ds.workshop'), render: (row) => (
        <>
          <span className="block whitespace-nowrap @xl:whitespace-normal">{t(WORKSHOPS[row.workshop].name)}</span>
          <span className="block text-xs text-ink-600">{t(WORKSHOPS[row.workshop].emirate)}</span>
        </>
      ),
    },
    { key: 'status', header: t('ds.status'), render: (row) => <Badge variant={STATUSES[row.status].variant} dot className="whitespace-nowrap">{t(STATUSES[row.status].label)}</Badge> },
    { key: 'km', header: t('ds.odometer'), numeric: true, render: (row) => <LtrText>{formatOdometer(row.km)}</LtrText> },
  ]
  const rows = DEMO_ROWS.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
  return (
    <Section id="ds-records" title={t('ds.records')} description={t('ds.recordsNote')}>
      <Block first title={t('ds.toolbar')}>
        <Toolbar role="search" aria-label={t('ds.filtersLabel')} noValidate onSubmit={(event) => event.preventDefault()}
          actions={<><Button type="reset" variant="secondary">{t('ui.clear')}</Button><Button type="submit" icon="filter">{t('ui.applyFilters')}</Button></>}>
          <TextField label={t('ds.filter.vin')} dir="ltr" autoComplete="off" spellCheck={false} maxLength={17} />
          <Select label={t('ds.filter.emirate')} placeholder={t('ui.all')} options={emirates} />
          <Select label={t('ds.category')} placeholder={t('ui.all')} options={categories} />
          <TextField label={t('ds.filter.from')} type="date" />
        </Toolbar>
      </Block>
      <Block title={t('ds.tableAndPagination')}>
        {/* Pagination's buttons are the small size, 32 px tall: on phones they grow to the 40 px touch target. */}
        <div className="flex flex-col gap-4 max-sm:[&_nav_button]:min-h-10">
          <Table caption={t('ds.exampleRecords')} columns={columns} rows={rows} rowKey={(row) => row.id} />
          <Pagination total={DEMO_ROWS.length} pageSize={PAGE_SIZE} page={page} onPageChange={setPage} />
        </div>
      </Block>
      <Block title={t('ds.emptyState')}>
        <div className="rounded-card border border-dashed border-ink-300">
          <EmptyState headingLevel={4} icon="filter" title={t('ds.noMatching')} description={t('ds.changeFilters')}
            action={<Button variant="secondary">{t('ui.clearFilters')}</Button>} />
        </div>
      </Block>
    </Section>
  )
}

// --- modal and icons ------------------------------------------------------------------------------------------------

function ModalSection() {
  const t = useT()
  const [open, setOpen] = useState(false)
  return (
    <Section id="ds-modal" title={t('ds.modal')} description={t('ds.modalNote')}>
      <div>
        <Button onClick={() => setOpen(true)}>{t('ds.openModal')}</Button>
        <Modal open={open} title={t('ds.exampleModal')} onClose={() => setOpen(false)} footer={<Button onClick={() => setOpen(false)}>{t('ds.done')}</Button>}>
          <p>{t('ds.modalBody')}</p>
        </Modal>
      </div>
    </Section>
  )
}

function IconsSection() {
  const t = useT()
  return (
    <Section id="ds-icons" title={t('ds.icons')} description={t('ds.iconsNote', { count: ICON_NAMES.length })}>
      <ul className="grid grid-cols-2 gap-x-4 gap-y-3 @xl:grid-cols-3 @3xl:grid-cols-4">
        {ICON_NAMES.map((name) => {
          const mirrors = DIRECTIONAL_ICONS.has(name)
          return (
            <li key={name} className="flex min-w-0 items-center gap-3">
              <span className={cx('flex size-10 shrink-0 items-center justify-center rounded-control', mirrors ? 'bg-brand-50 text-brand-700' : 'bg-ink-100 text-ink-800')}>
                <Icon name={name} size={20} />
              </span>
              <span className="min-w-0 text-xs leading-5">
                <span className="block truncate text-ink-900"><bdi dir="ltr" className="font-mono">{name}</bdi></span>
                {mirrors && <span className="block text-brand-700">{t('ds.mirrors')}</span>}
              </span>
            </li>
          )
        })}
      </ul>
    </Section>
  )
}

// --- the page -------------------------------------------------------------------------------------------------------

export function DesignSystemPage() {
  const t = useT()
  useDocumentTitle(t('ds.title'))
  const active = useActiveSection(SECTION_IDS)
  // A link to one section (/design-system#ds-icons) lands on it: this lazy page renders after the browser's own jump.
  useEffect(() => {
    const id = decodeURIComponent(window.location.hash.slice(1))
    const target = SECTION_IDS.includes(id as SectionId) ? document.getElementById(id) : null
    if (target && typeof target.scrollIntoView === 'function') target.scrollIntoView()
  }, [])
  return (
    // The layout follows the page's own width, not the viewport's: under the signed-in sidebar a 1280px window leaves
    // the page 960px, too little for a side index next to sections that still show their wide layouts.
    <div className="@container/page mx-auto max-w-6xl">
      <PageHeader
        title={t('ds.title')}
        description={t('ds.intro')}
        meta={<>
          <Badge variant="brand"><Icon name="globe" size={14} />{t('ds.metaLanguages')}</Badge>
          <Badge variant="success"><Icon name="check" size={14} />{t('ds.metaContrast')}</Badge>
          <Badge><Icon name="star" size={14} />{t('ds.metaIcons', { count: ICON_NAMES.length })}</Badge>
        </>}
      />
      <div className="mt-8 flex flex-col gap-8 @min-[68rem]/page:grid @min-[68rem]/page:grid-cols-[minmax(0,1fr)_12.5rem] @min-[68rem]/page:items-start @min-[68rem]/page:gap-10">
        <PageIndex active={active} />
        <div className="flex min-w-0 flex-col gap-8 @min-[68rem]/page:col-start-1 @min-[68rem]/page:row-start-1">
          <PaletteSection />
          <IdentitySection />
          <StructureSection />
          <ButtonsSection />
          <FormsSection />
          <BadgesSection />
          <AlertsSection />
          <RecordsSection />
          <ModalSection />
          <IconsSection />
        </div>
      </div>
    </div>
  )
}
