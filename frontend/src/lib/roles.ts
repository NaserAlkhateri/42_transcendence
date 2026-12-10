import type { EffectiveRole, MemberRole, PlatformRole, User } from '../auth/auth-context'
import type { IconName } from '../components/ui/Icon'
import { labels, t } from '../i18n/core'

/** Read through t() on every access, so labels follow the language switch. */
export const ROLE_LABELS: Record<EffectiveRole, string> = labels({
  platform_admin: 'role.platform_admin',
  entity_admin: 'role.entity_admin',
  entity_staff: 'role.entity_staff',
  consumer: 'role.consumer',
})

export const PLATFORM_ROLES: PlatformRole[] = ['consumer', 'platform_admin']
export const MEMBER_ROLES: MemberRole[] = ['entity_admin', 'entity_staff']

/** Signed-in, past any temporary password, and holding one of `roles`. The backend re-checks every call. */
export function hasRole(user: User | null | undefined, roles: readonly EffectiveRole[]): boolean {
  return !!user && !user.must_change_password && roles.includes(user.effective_role)
}

export interface NavItem {
  to: string
  label: string
}

/** Role-specific navigation. Later cards add entries (organization dashboard, record form, review queue). */
export function navItemsFor(user: User | null | undefined): NavItem[] {
  if (!user) return []
  const items: NavItem[] = [{ to: '/profile', label: t('nav.profile') }]
  // Everything below is hidden while a temporary password is pending: the user must change it first.
  if (!user.must_change_password) items.push({ to: '/watchlist', label: t('nav.watchlist') })
  if (hasRole(user, ['entity_admin', 'entity_staff'])) {
    items.push(
      { to: '/dashboard', label: t('nav.dashboard') },
      { to: '/workshop/records/new', label: t('nav.addRecord') },
      { to: '/workshop/corrections', label: t('nav.correctRecord') },
      { to: '/workshop/records', label: t('nav.searchRecords') },
      { to: '/workshop/records/import', label: t('nav.importRecords') },
    )
  }
  if (!user.must_change_password && user.role !== 'platform_admin') {
    // Any active membership, approved or not, so a pending registrant can follow their review.
    const membership = user.memberships.find((m) => m.status === 'active')
    if (membership) items.push({ to: `/organizations/${membership.organization_id}`, label: t('nav.organisation') })
    else items.push({ to: '/organizations/register', label: t('nav.registerBusiness') })
  }
  if (hasRole(user, ['platform_admin'])) {
    items.push(
      { to: '/admin/organizations', label: t('nav.organisations') },
      { to: '/admin/users', label: t('nav.users') },
      { to: '/admin/records', label: t('nav.records') },
      { to: '/admin/api-keys', label: t('nav.apiKeys') },
      { to: '/admin/flags', label: t('nav.flags') },
      { to: '/admin/audit', label: t('nav.audit') },
    )
  }
  return items
}

export type NavGroupId = 'vehicles' | 'records' | 'business' | 'admin' | 'account'

export interface NavGroupItem extends NavItem {
  icon: IconName
  /** Paths that also light this item up (a detail page under it, or where its link redirects). Default: `to` only. */
  activeOn?: readonly RegExp[]
}

export interface NavGroup {
  id: NavGroupId
  label: string
  items: NavGroupItem[]
}

const ORG_PAGE = /^\/organizations\/(?!register(?:\/|$))[^/]+\/?$/
const ORG_DASHBOARD = /^\/organizations\/[^/]+\/dashboard\/?$/

/**
 * The sidebar: the same destinations as navItemsFor (same labels, same role rules, same temporary-password limit), plus
 * "Look up a vehicle", grouped under short labels and given icons. Groups with nothing in them are left out.
 */
export function navGroupsFor(user: User | null | undefined): NavGroup[] {
  if (!user) return []
  const ready = !user.must_change_password
  const groups: NavGroup[] = []
  const add = (id: NavGroupId, items: NavGroupItem[]) => {
    if (items.length) groups.push({ id, label: t(`navGroup.${id}`), items })
  }

  add('vehicles', ready ? [
    { to: '/', label: t('nav.lookUp'), icon: 'search', activeOn: [/^\/$/, /^\/vehicles\//] },
    { to: '/watchlist', label: t('nav.watchlist'), icon: 'star' },
  ] : [])

  add('records', hasRole(user, ['entity_admin', 'entity_staff']) ? [
    // /dashboard redirects to the organisation's own dashboard page; keep the item lit there.
    { to: '/dashboard', label: t('nav.dashboard'), icon: 'dashboard', activeOn: [/^\/dashboard\/?$/, ORG_DASHBOARD] },
    { to: '/workshop/records/new', label: t('nav.addRecord'), icon: 'plus' },
    { to: '/workshop/corrections', label: t('nav.correctRecord'), icon: 'edit' },
    { to: '/workshop/records', label: t('nav.searchRecords'), icon: 'records' },
    { to: '/workshop/records/import', label: t('nav.importRecords'), icon: 'upload' },
  ] : [])

  if (ready && user.role !== 'platform_admin') {
    // Any active membership, approved or not, so a pending registrant can follow their review.
    const membership = user.memberships.find((m) => m.status === 'active')
    add('business', [membership
      ? { to: `/organizations/${membership.organization_id}`, label: t('nav.organisation'), icon: 'building' }
      : { to: '/organizations/register', label: t('nav.registerBusiness'), icon: 'building' }])
  }

  add('admin', hasRole(user, ['platform_admin']) ? [
    // Platform admins reach an organisation's own page from the review list.
    { to: '/admin/organizations', label: t('nav.organisations'), icon: 'building', activeOn: [/^\/admin\/organizations/, ORG_PAGE, ORG_DASHBOARD] },
    { to: '/admin/users', label: t('nav.users'), icon: 'users' },
    { to: '/admin/records', label: t('nav.records'), icon: 'records' },
    { to: '/admin/flags', label: t('nav.flags'), icon: 'flag' },
    { to: '/admin/audit', label: t('nav.audit'), icon: 'history' },
    { to: '/admin/api-keys', label: t('nav.apiKeys'), icon: 'key' },
  ] : [])

  add('account', [{ to: '/profile', label: t('nav.profile'), icon: 'user' }])
  return groups
}

/** True when `pathname` is the item's page (exactly, so /workshop/records is not lit on /workshop/records/new) or one
 *  of its `activeOn` paths. */
export function isNavItemActive(item: Pick<NavGroupItem, 'to' | 'activeOn'>, pathname: string): boolean {
  if (item.activeOn) return item.activeOn.some((pattern) => pattern.test(pathname))
  return pathname.replace(/\/+$/, '') === item.to.replace(/\/+$/, '') || (item.to === '/' && pathname === '/')
}
