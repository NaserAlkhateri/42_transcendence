// English catalog (UK spelling, doc/UAE_MARKET.md). The source of every key: ar.ts must match it exactly.
import { commonEn } from './messages/common'
import type { Message } from './types'
import { apiErrorsEn } from './messages/apiErrors'
import { designSystemEn } from './messages/designSystem'
import { auditEn } from './messages/audit'
import { flagsEn } from './messages/flags'
import { adminOrgsEn } from './messages/adminOrgs'
import { apiKeysEn } from './messages/apiKeys'
import { usersEn } from './messages/users'
import { dashboardEn } from './messages/dashboard'
import { searchEn } from './messages/search'
import { importPageEn } from './messages/importPage'
import { recordsEn } from './messages/records'
import { membersEn } from './messages/members'
import { organizationsEn } from './messages/organizations'
import { notificationsEn } from './messages/notifications'
import { timelineEn } from './messages/timeline'
import { watchlistEn } from './messages/watchlist'
import { profileEn } from './messages/profile'
import { authEn } from './messages/auth'
import { importEn } from './messages/import'

export const en = {
  ...commonEn,
  ...apiErrorsEn,
  ...designSystemEn,
  ...auditEn,
  ...flagsEn,
  ...adminOrgsEn,
  ...apiKeysEn,
  ...usersEn,
  ...dashboardEn,
  ...searchEn,
  ...importPageEn,
  ...recordsEn,
  ...membersEn,
  ...organizationsEn,
  ...notificationsEn,
  ...timelineEn,
  ...watchlistEn,
  ...profileEn,
  ...authEn,
  ...importEn,
} as const satisfies Record<string, Message>

export type MessageKey = keyof typeof en
export type Catalog = Record<MessageKey, Message>
