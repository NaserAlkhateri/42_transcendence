import type { EffectiveRole, MemberRole, PlatformRole, User } from '../auth/auth-context'

export const ROLE_LABELS: Record<EffectiveRole, string> = {
  platform_admin: 'Platform admin',
  entity_admin: 'Entity admin',
  entity_staff: 'Entity staff',
  consumer: 'Consumer',
}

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
  const items: NavItem[] = [{ to: '/profile', label: 'Profile' }]
  // Everything below is hidden while a temporary password is pending: the user must change it first.
  if (!user.must_change_password) items.push({ to: '/watchlist', label: 'Watchlist' })
  if (hasRole(user, ['entity_admin', 'entity_staff'])) {
    items.push(
      { to: '/dashboard', label: 'Dashboard' },
      { to: '/workshop/records/new', label: 'Add record' },
      { to: '/workshop/corrections', label: 'Correct a record' },
      { to: '/workshop/records', label: 'Search records' },
      { to: '/workshop/records/import', label: 'Import records' },
    )
  }
  if (!user.must_change_password && user.role !== 'platform_admin') {
    // Any active membership, approved or not, so a pending registrant can follow their review.
    const membership = user.memberships.find((m) => m.status === 'active')
    if (membership) items.push({ to: `/organizations/${membership.organization_id}`, label: 'Organisation' })
    else items.push({ to: '/organizations/register', label: 'Register a business' })
  }
  if (hasRole(user, ['platform_admin'])) {
    items.push(
      { to: '/admin/organizations', label: 'Organisations' },
      { to: '/admin/users', label: 'Users' },
      { to: '/admin/records', label: 'Records' },
      { to: '/admin/api-keys', label: 'API keys' },
      { to: '/admin/flags', label: 'Flags' },
      { to: '/admin/audit', label: 'Audit log' },
    )
  }
  return items
}
