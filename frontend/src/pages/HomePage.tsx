import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

import { Avatar, Badge, buttonClass, Icon, OdometerReadout, VinPlate, type IconName } from '../components/ui'
import { cx } from '../components/ui/cx'
import { useAuth, type User } from '../auth/auth-context'
import { VinSearchForm } from '../components/VinSearchForm'
import { navGroupsFor } from '../lib/roles'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import { useT } from '../i18n/context'
import type { MessageKey } from '../i18n/en'
import { rich } from '../i18n/rich'

/** The plate and reading drawn in the buyer's steps and on the login panel: illustrations only, never looked up. */
export const SAMPLE_VIN = 'JTMHX01J5M4012345'
export const SAMPLE_KM = 88300

/**
 * Home. Guests get the landing page: a full-width gulf hero with the VIN plate search, the buyer's three steps and
 * the two ways in (an account for buyers, a registration for workshops). Signed-in users get a start page inside the
 * sidebar shell: the same search first, then shortcuts for their role. No data is fetched here.
 */
export function HomePage() {
  useDocumentTitle()
  const { user } = useAuth()
  return user ? <MemberHome user={user} /> : <GuestHome />
}

function GuestHome() {
  const t = useT()
  // Full bleed: cancels the padding of <main> (AppLayout PageMain: px-4 sm:px-6 lg:px-8, pt-8 lg:pt-10), so the hero
  // runs edge to edge; each band then pads itself like the header bar, which lines every edge up with the logo.
  const band = 'mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-8'
  return (
    <div className="-mx-4 -mt-8 sm:-mx-6 lg:-mx-8 lg:-mt-10">
      <div className="relative isolate overflow-hidden bg-gulf-900">
        <DuneContours />
        <div className={cx('@container py-12 sm:py-16 lg:py-20', band)}>
          {/* Phones: heading, search, promises, so the search is on the first screen. Wide: the search card spans
              both rows at the inline end. */}
          <div className="grid gap-8 @4xl:grid-cols-[minmax(0,1fr)_minmax(0,27rem)] @4xl:gap-x-16">
            <div className="@4xl:col-start-1 @4xl:self-end">
              <HeroHeading size="lg" />
            </div>
            <div className="@4xl:col-start-2 @4xl:row-span-2 @4xl:row-start-1 @4xl:self-center">
              <SearchCard note={t('home.noAccount')} />
            </div>
            <TrustPoints className="@4xl:col-start-1 @4xl:self-start" />
          </div>
        </div>
      </div>
      <div className={band}>
        <BuyingGuide className="mt-12 lg:mt-16" />
        <div className="mt-12 grid gap-4 md:grid-cols-2 lg:mt-16 lg:gap-6">
          <CtaCard id="home-account" icon="star" title={t('home.accountTitle')} body={t('home.accountBody')}>
            <Link to="/signup" className={buttonClass()}>{t('home.create')}</Link>
            <Link to="/login" className={buttonClass({ variant: 'secondary' })}>{t('home.login')}</Link>
          </CtaCard>
          <CtaCard id="home-workshops" icon="building" title={t('home.workshopTitle')} body={t('home.workshopBody')}>
            <Link to="/organizations/register" className={buttonClass({ variant: 'secondary' })}>{t('nav.registerBusiness')}</Link>
          </CtaCard>
        </div>
      </div>
    </div>
  )
}

function MemberHome({ user }: { user: User }) {
  const t = useT()
  return (
    <div className="mx-auto w-full max-w-6xl">
      <div className="relative isolate overflow-hidden rounded-card bg-gulf-900">
        <DuneContours />
        <div className="@container p-5 sm:p-8 lg:p-10">
          <div className="grid gap-8 @4xl:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] @4xl:items-center @4xl:gap-12">
            <div>
              <p className="mb-4 flex items-center gap-2.5 text-sm font-semibold text-gulf-100">
                <Avatar name={user.full_name} size="sm" />
                <span className="min-w-0 truncate">{rich(t('home.hello'), { name: <bdi>{user.full_name}</bdi> })}</span>
              </p>
              <HeroHeading size="md" />
            </div>
            <SearchCard />
          </div>
        </div>
      </div>
      <Shortcuts user={user} />
      {/* The buyer's checklist is for buyers; workshop staff and admins get straight to work. */}
      {user.effective_role === 'consumer' ? <BuyingGuide className="mt-12" /> : null}
    </div>
  )
}

/** The page's h1 and intro, white on the gulf hero. Arabic gets a taller line and no negative tracking. */
function HeroHeading({ size }: { size: 'md' | 'lg' }) {
  const t = useT()
  return (
    <>
      <h1 className={cx(
        'text-white ltr:leading-[1.15] rtl:leading-[1.45]',
        size === 'lg' ? 'text-3xl sm:text-4xl lg:text-5xl' : 'text-3xl sm:text-4xl',
      )}>
        {t('home.heading')}
      </h1>
      <p className={cx('mt-4 max-w-xl text-pretty text-gulf-100', size === 'lg' && 'sm:text-lg')}>{t('home.intro')}</p>
    </>
  )
}

/** The VIN plate search on white paper: the centrepiece of the hero. */
function SearchCard({ note }: { note?: string }) {
  return (
    <div className="rounded-card bg-white p-5 sm:p-6">
      <VinSearchForm size="lg" />
      {note ? (
        <p className="mt-5 flex items-start gap-2 border-t border-ink-100 pt-4 text-sm text-ink-600">
          <Icon name="eye" size={16} className="mt-0.5 shrink-0 text-ink-500" />
          {note}
        </p>
      ) : null}
    </div>
  )
}

/** Three promises with a check each, for the dark brand surfaces (home hero, the login and sign-up panel). */
export function TrustPoints({ className }: { className?: string }) {
  const t = useT()
  const points: MessageKey[] = ['auth.trustApproved', 'auth.trustMileage', 'auth.trustCorrections']
  return (
    <ul className={cx('flex flex-col gap-3 text-gulf-100', className)}>
      {points.map((key) => (
        <li key={key} className="flex items-start gap-3">
          <span aria-hidden="true" className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-gulf-800 text-sand-300 ring-1 ring-inset ring-gulf-700">
            <Icon name="check" size={14} />
          </span>
          <span className="text-pretty">{t(key)}</span>
        </li>
      ))}
    </ul>
  )
}

// Contour lines of a dune field: parallel ripples whose swing grows down the hero. Rounded to keep the markup short.
const DUNE_PATHS = Array.from({ length: 16 }, (_, i) => {
  const y = 16 + i * 28
  const swing = 14 + i * 2.6
  const r = (n: number) => Math.round(n * 10) / 10
  return `M-40 ${y}C140 ${r(y - swing)} 270 ${r(y + swing * 1.3)} 430 ${y}S700 ${r(y - swing * 1.5)} 840 ${r(y - swing * 0.3)}`
})

/** Decorative dune contours in sand at a whisper of opacity, fading in towards the inline end (mirrored in Arabic).
 *  Put it first inside a `relative isolate overflow-hidden` dark surface. */
export function DuneContours({ className }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 800 460" preserveAspectRatio="xMidYMid slice"
      className={cx(
        'pointer-events-none absolute inset-0 -z-10 size-full text-sand-300 rtl:-scale-x-100',
        '[mask-image:linear-gradient(to_right,transparent_5%,black_70%)]',
        className,
      )}>
      <g fill="none" stroke="currentColor" strokeWidth={1.25} strokeOpacity={0.12}>
        {DUNE_PATHS.map((d) => <path key={d} d={d} vectorEffect="non-scaling-stroke" />)}
      </g>
    </svg>
  )
}

/**
 * "Buying a used car in the UAE?": a real sequence, so it gets numbered markers joined by a line. Each step shows the
 * thing it talks about (the plate, the odometer readout, the mileage stamp). The section is a size container, so
 * the steps sit side by side when there is room for them whether or not the sidebar takes part of the screen.
 */
function BuyingGuide({ className }: { className?: string }) {
  const t = useT()
  const steps: { text: string; visual: ReactNode }[] = [
    { text: t('home.step1'), visual: <VinPlate vin={SAMPLE_VIN} /> },
    { text: t('home.step2'), visual: <OdometerReadout km={SAMPLE_KM} /> },
    {
      text: t('home.step3'),
      visual: (
        <>
          <span className="inline-flex -rotate-2 items-center gap-1.5 rounded-plate border-2 border-warning-700 bg-warning-50 px-2.5 py-0.5 text-sm font-bold text-warning-700 rtl:rotate-2">
            <Icon name="flag" size={14} />
            {t('timeline.mileageWarning')}
          </span>
          <Badge variant="info" dot>{t('timeline.correction')}</Badge>
        </>
      ),
    },
  ]
  return (
    <section aria-labelledby="home-buying" className={cx('@container', className)}>
      <h2 id="home-buying">{t('home.buyingTitle')}</h2>
      <ol className="mt-5 grid gap-8 rounded-card border border-ink-200 bg-white p-5 sm:p-8 @4xl:grid-cols-3 @4xl:gap-6">
        {steps.map((step, index) => (
          <li key={step.text} className="relative ps-12 @4xl:ps-0 @4xl:pt-12">
            <span className="absolute start-0 top-0 flex size-8 items-center justify-center rounded-full bg-brand-700 text-sm font-bold text-white tabular-nums">
              {index + 1}
            </span>
            {index < steps.length - 1 ? (
              // The line to the next marker: down the inline-start edge when stacked, across when side by side.
              <span aria-hidden="true"
                className="absolute start-4 top-10 -bottom-6 w-px bg-ink-200 @4xl:start-12 @4xl:-end-2 @4xl:top-4 @4xl:bottom-auto @4xl:h-px @4xl:w-auto" />
            ) : null}
            <div className="flex flex-col gap-4 @xl:flex-row @xl:items-center @4xl:flex-col @4xl:items-stretch">
              <div aria-hidden="true"
                className="flex min-h-24 flex-wrap items-center justify-center gap-2 rounded-control bg-ink-50 px-3 py-3 @xl:w-64 @xl:shrink-0 @4xl:w-auto">
                {step.visual}
              </div>
              <p className="text-ink-700">{step.text}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  )
}

interface Shortcut {
  to: string
  label: string
  icon: IconName
  description: MessageKey
}

/** Which sidebar destinations make the home shortcuts, most useful first. Labels, targets and role rules come from
 *  navGroupsFor, so a shortcut never offers a page the sidebar would not. */
const SHORTCUT_RULES: { match: (to: string) => boolean; description: MessageKey }[] = [
  { match: (to) => to === '/dashboard', description: 'home.shortcutDashboard' },
  { match: (to) => to === '/workshop/records/new', description: 'home.shortcutAddRecord' },
  { match: (to) => to === '/workshop/records', description: 'home.shortcutSearchRecords' },
  { match: (to) => to === '/admin/organizations', description: 'home.shortcutOrganisations' },
  { match: (to) => to === '/admin/flags', description: 'home.shortcutFlags' },
  { match: (to) => to === '/admin/users', description: 'home.shortcutUsers' },
  { match: (to) => to === '/watchlist', description: 'home.shortcutWatchlist' },
  { match: (to) => to === '/organizations/register', description: 'home.shortcutRegister' },
  { match: (to) => /^\/organizations\/(?!register$)[^/]+$/.test(to), description: 'home.shortcutOrganisation' },
]

function shortcutsFor(user: User, accountLabel: string): Shortcut[] {
  const items = navGroupsFor(user).flatMap((group) => group.items)
  const picked = SHORTCUT_RULES.flatMap(({ match, description }) => {
    const item = items.find((candidate) => match(candidate.to))
    return item ? [{ to: item.to, label: item.label, icon: item.icon, description }] : []
  })
  return [...picked.slice(0, 3), { to: '/profile', label: accountLabel, icon: 'user', description: 'home.shortcutAccount' }]
}

function Shortcuts({ user }: { user: User }) {
  const t = useT()
  const shortcuts = shortcutsFor(user, t('home.account'))
  return (
    <section aria-labelledby="home-shortcuts" className="@container mt-10">
      <h2 id="home-shortcuts">{t('home.shortcutsTitle')}</h2>
      <ul className={cx('mt-4 grid gap-4 @lg:grid-cols-2', shortcuts.length > 3 ? '@4xl:grid-cols-4' : '@4xl:grid-cols-3')}>
        {shortcuts.map((shortcut) => (
          // A row (tile, text) while the cards are wide; a column once they share one line. In the two-column band an
          // odd last card (three shortcuts) takes the whole row instead of leaving an empty cell beside it.
          <li key={shortcut.to}
            className="group relative flex items-start gap-4 rounded-card border border-ink-200 bg-white p-5 transition-colors hover:border-brand-300 hover:bg-brand-50 @lg:last:odd:col-span-2 @4xl:flex-col @4xl:gap-3 @4xl:last:odd:col-span-1">
            <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-control bg-brand-50 text-brand-700 transition-colors group-hover:bg-brand-100">
              <Icon name={shortcut.icon} size={20} />
            </span>
            <div className="min-w-0 flex-1 pe-6 @4xl:pe-0">
              <h3 className="text-base leading-6">
                {/* The link names the card; its ::after stretches over the whole card so all of it is clickable. */}
                <Link to={shortcut.to}
                  className="text-ink-900 after:absolute after:inset-0 after:rounded-card focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-brand-600">
                  {shortcut.label}
                </Link>
              </h3>
              <p className="mt-1 text-sm text-ink-600">{t(shortcut.description)}</p>
            </div>
            <Icon name="chevronRight" size={18} className="pointer-events-none absolute end-5 top-6 text-ink-400 transition-colors group-hover:text-brand-700 @4xl:top-7.5" />
          </li>
        ))}
      </ul>
    </section>
  )
}

/** One of the two ways in at the foot of the guest page: an icon, a question, a sentence and its actions. */
function CtaCard({ id, icon, title, body, children }: { id: string; icon: IconName; title: string; body: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col items-start gap-4 rounded-card border border-ink-200 bg-white p-6 sm:p-8">
      <span aria-hidden="true" className="flex size-11 items-center justify-center rounded-control bg-brand-50 text-brand-700">
        <Icon name={icon} size={22} />
      </span>
      <div>
        <h2 id={id}>{title}</h2>
        <p className="mt-2 max-w-[60ch] text-ink-600">{body}</p>
      </div>
      <div className="mt-auto flex flex-wrap gap-3 pt-2">{children}</div>
    </section>
  )
}
