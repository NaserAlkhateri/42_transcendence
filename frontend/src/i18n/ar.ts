// Arabic catalog (Modern Standard Arabic, UAE terminology from doc/UAE_MARKET.md, Western digits).
// Each area is typed as Translation<English area>, so a missing or extra key fails `tsc`.
import type { Catalog } from './en'
import { commonAr } from './messages/common'
import { apiErrorsAr } from './messages/apiErrors'
import { designSystemAr } from './messages/designSystem'
import { auditAr } from './messages/audit'
import { flagsAr } from './messages/flags'
import { adminOrgsAr } from './messages/adminOrgs'
import { apiKeysAr } from './messages/apiKeys'
import { usersAr } from './messages/users'
import { dashboardAr } from './messages/dashboard'
import { searchAr } from './messages/search'
import { importPageAr } from './messages/importPage'
import { recordsAr } from './messages/records'
import { membersAr } from './messages/members'
import { organizationsAr } from './messages/organizations'
import { notificationsAr } from './messages/notifications'
import { timelineAr } from './messages/timeline'
import { watchlistAr } from './messages/watchlist'
import { profileAr } from './messages/profile'
import { authAr } from './messages/auth'
import { importAr } from './messages/import'

export const ar: Catalog = {
  ...commonAr,
  ...apiErrorsAr,
  ...designSystemAr,
  ...auditAr,
  ...flagsAr,
  ...adminOrgsAr,
  ...apiKeysAr,
  ...usersAr,
  ...dashboardAr,
  ...searchAr,
  ...importPageAr,
  ...recordsAr,
  ...membersAr,
  ...organizationsAr,
  ...notificationsAr,
  ...timelineAr,
  ...watchlistAr,
  ...profileAr,
  ...authAr,
  ...importAr,
}
