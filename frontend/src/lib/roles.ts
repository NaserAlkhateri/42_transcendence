import type { EffectiveRole, MemberRole, PlatformRole, User } from '../auth/auth-context'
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
