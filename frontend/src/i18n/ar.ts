// Arabic catalog (Modern Standard Arabic, UAE terminology from doc/UAE_MARKET.md, Western digits).
// Each area is typed as Translation<English area>, so a missing or extra key fails `tsc`.
import type { Catalog } from './en'
import { commonAr } from './messages/common'
import { importAr } from './messages/import'

export const ar: Catalog = {
  ...commonAr,
  ...importAr,
}
