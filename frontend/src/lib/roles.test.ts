import { describe, expect, it } from 'vitest'

import type { EffectiveRole, User } from '../auth/auth-context'
import { hasRole, isNavItemActive, navGroupsFor, navItemsFor } from './roles'

function user(effective_role: EffectiveRole, must_change_password = false): User {
  return {
    id: '1',
    email: 'a@example.ae',
    full_name: 'A',
    role: effective_role === 'platform_admin' ? 'platform_admin' : 'consumer',
    effective_role,
    must_change_password,
    created_at: '2026-10-12T00:00:00Z',
    memberships: [],
  }
}

describe('hasRole', () => {
  it('matches the effective role', () => {
    expect(hasRole(user('platform_admin'), ['platform_admin'])).toBe(true)
    expect(hasRole(user('entity_admin'), ['platform_admin'])).toBe(false)
    expect(hasRole(null, ['consumer'])).toBe(false)
  })

  it('denies everything while a temporary password is pending', () => {
    expect(hasRole(user('platform_admin', true), ['platform_admin'])).toBe(false)
  })
})

describe('navItemsFor', () => {
  it('shows the Users link only to platform admins', () => {
    const labels = (role: EffectiveRole) => navItemsFor(user(role)).map((item) => item.label)
    expect(labels('platform_admin')).toContain('Users')
    for (const role of ['entity_admin', 'entity_staff', 'consumer'] as const) {
      expect(labels(role)).not.toContain('Users')
    }
    expect(navItemsFor(null)).toEqual([])
  })
})

describe('record tools in the navigation', () => {
  it('are offered to entity admins and staff only', () => {
    const labels = (role: EffectiveRole) => navItemsFor(user(role)).map((item) => item.label)
    for (const role of ['entity_admin', 'entity_staff'] as const) {
      expect(labels(role)).toContain('Add record')
      expect(labels(role)).toContain('Correct a record')
    }
    for (const role of ['consumer', 'platform_admin'] as const) {
      expect(labels(role)).not.toContain('Add record')
      expect(labels(role)).not.toContain('Correct a record')
    }
  })
})

describe('record search in the navigation', () => {
  it('links entity roles to their organisation search and platform admins to every record', () => {
    for (const role of ['entity_admin', 'entity_staff'] as const) {
      expect(navItemsFor(user(role))).toContainEqual({ to: '/workshop/records', label: 'Search records' })
      expect(navItemsFor(user(role)).map((item) => item.to)).not.toContain('/admin/records')
    }
    expect(navItemsFor(user('platform_admin'))).toContainEqual({ to: '/admin/records', label: 'Records' })
    expect(navItemsFor(user('platform_admin')).map((item) => item.to)).not.toContain('/workshop/records')
    const consumerLinks = navItemsFor(user('consumer')).map((item) => item.to)
    expect(consumerLinks).not.toContain('/workshop/records')
    expect(consumerLinks).not.toContain('/admin/records')
  })
})

describe('record import in the navigation', () => {
  it('is offered to entity admins and staff only', () => {
    for (const role of ['entity_admin', 'entity_staff'] as const) {
      expect(navItemsFor(user(role))).toContainEqual({ to: '/workshop/records/import', label: 'Import records' })
    }
    for (const role of ['consumer', 'platform_admin'] as const) {
      expect(navItemsFor(user(role)).map((item) => item.to)).not.toContain('/workshop/records/import')
    }
  })
})

describe('organisation links in the navigation', () => {
  const labels = (u: User) => navItemsFor(u).map((item) => item.label)
  const member = (organization_status: 'pending' | 'approved' | 'rejected'): User => ({
    ...user(organization_status === 'approved' ? 'entity_admin' : 'consumer'),
    memberships: [{
      id: 'm1', organization_id: 'org-1', organization_name: 'Corniche Tyre Centre', organization_status,
      role: 'entity_admin', status: 'active',
    }],
  })

  it('invites consumers without a membership to register a business', () => {
    expect(labels(user('consumer'))).toContain('Register a business')
    expect(labels(user('consumer'))).not.toContain('Organisation')
  })

  it('links members to their organisation, even while it is pending', () => {
    for (const status of ['pending', 'approved', 'rejected'] as const) {
      const items = navItemsFor(member(status))
      expect(items).toContainEqual({ to: '/organizations/org-1', label: 'Organisation' })
      expect(items.map((item) => item.label)).not.toContain('Register a business')
    }
    // Record tools only once the organisation is approved (effective_role comes from the backend).
    expect(labels(member('pending'))).not.toContain('Add record')
  })

  it('gives platform admins the organisation admin page instead', () => {
    expect(labels(user('platform_admin'))).toContain('Organisations')
    expect(labels(user('platform_admin'))).toContain('API keys')
    expect(labels(user('entity_admin'))).not.toContain('API keys')
    expect(labels(user('platform_admin'))).not.toContain('Register a business')
    expect(labels(user('consumer'))).not.toContain('Organisations')
  })

  it('links platform admins, and only them, to the flags queue and the audit log', () => {
    expect(navItemsFor(user('platform_admin'))).toContainEqual({ to: '/admin/flags', label: 'Flags' })
    expect(navItemsFor(user('platform_admin'))).toContainEqual({ to: '/admin/audit', label: 'Audit log' })
    for (const role of ['entity_admin', 'entity_staff', 'consumer'] as const) {
      expect(labels(user(role))).not.toContain('Flags')
      expect(labels(user(role))).not.toContain('Audit log')
    }
    expect(labels(user('platform_admin', true))).toEqual(['Profile'])
  })

  it('offers nothing extra while a temporary password is pending', () => {
    expect(labels(user('consumer', true))).toEqual(['Profile'])
  })
})

describe('watchlist in the navigation', () => {
  it('is offered to every signed-in role, but not before a temporary password is changed', () => {
    for (const role of ['consumer', 'entity_admin', 'entity_staff', 'platform_admin'] as const) {
      expect(navItemsFor(user(role))).toContainEqual({ to: '/watchlist', label: 'Watchlist' })
    }
    expect(navItemsFor(user('consumer', true)).map((item) => item.to)).not.toContain('/watchlist')
  })
})

describe('navGroupsFor (the sidebar)', () => {
  const flat = (u: User) => navGroupsFor(u).flatMap((group) => group.items)
  const member = (role: 'entity_admin' | 'entity_staff'): User => ({
    ...user(role),
    memberships: [{
      id: 'm1', organization_id: 'org-1', organization_name: 'Falcon Bay Auto Care', organization_status: 'approved',
      role, status: 'active',
    }],
  })

  it('offers exactly the navItemsFor destinations plus "Look up a vehicle", for every role', () => {
    for (const u of [user('consumer'), user('platform_admin'), member('entity_admin'), member('entity_staff'),
      user('consumer', true), user('platform_admin', true)]) {
      const sidebar = flat(u).map(({ to, label }) => ({ to, label })).filter((item) => item.to !== '/')
      expect(sidebar).toHaveLength(navItemsFor(u).length)
      expect(sidebar).toEqual(expect.arrayContaining(navItemsFor(u)))
    }
    expect(navGroupsFor(null)).toEqual([])
    expect(navGroupsFor(undefined)).toEqual([])
  })

  it('groups items under labels, with an icon each, and leaves out empty groups', () => {
    const ids = (u: User) => navGroupsFor(u).map((group) => group.id)
    expect(ids(user('consumer'))).toEqual(['vehicles', 'business', 'account'])
    expect(ids(member('entity_staff'))).toEqual(['vehicles', 'records', 'business', 'account'])
    expect(ids(user('platform_admin'))).toEqual(['vehicles', 'admin', 'account'])
    expect(navGroupsFor(user('consumer')).map((group) => group.label)).toEqual(['Vehicles', 'Your business', 'Account'])
    for (const item of flat(user('platform_admin'))) expect(item.icon).toBeTruthy()
    expect(flat(user('consumer'))[0]).toMatchObject({ to: '/', label: 'Look up a vehicle', icon: 'search' })
  })

  it('shows only Profile while a temporary password is pending', () => {
    expect(navGroupsFor(user('platform_admin', true))).toEqual([
      { id: 'account', label: 'Account', items: [{ to: '/profile', label: 'Profile', icon: 'user' }] },
    ])
  })
})

describe('isNavItemActive', () => {
  const find = (u: User, to: string) => navGroupsFor(u).flatMap((group) => group.items).find((item) => item.to === to)!
  const staff: User = { ...user('entity_staff'), memberships: [{ id: 'm1', organization_id: 'org-1', organization_name: 'Falcon',
    organization_status: 'approved', role: 'entity_staff', status: 'active' }] }

  it('matches the exact page, so a parent path does not light up on its children', () => {
    expect(isNavItemActive(find(staff, '/workshop/records'), '/workshop/records')).toBe(true)
    expect(isNavItemActive(find(staff, '/workshop/records'), '/workshop/records/new')).toBe(false)
    expect(isNavItemActive(find(staff, '/workshop/records/new'), '/workshop/records/new')).toBe(true)
    expect(isNavItemActive(find(staff, '/profile'), '/profile/')).toBe(true)
  })

  it('keeps an item lit on the pages it leads to', () => {
    expect(isNavItemActive(find(staff, '/dashboard'), '/organizations/org-1/dashboard')).toBe(true)
    expect(isNavItemActive(find(staff, '/organizations/org-1'), '/organizations/org-1')).toBe(true)
    expect(isNavItemActive(find(staff, '/organizations/org-1'), '/organizations/org-1/dashboard')).toBe(false)
    expect(isNavItemActive(find(staff, '/'), '/vehicles/JTMHX01J5M4012345')).toBe(true)
    expect(isNavItemActive(find(staff, '/'), '/watchlist')).toBe(false)
    const admin = user('platform_admin')
    expect(isNavItemActive(find(admin, '/admin/organizations'), '/organizations/org-9')).toBe(true)
    expect(isNavItemActive(find(admin, '/admin/organizations'), '/organizations/register')).toBe(false)
  })
})
