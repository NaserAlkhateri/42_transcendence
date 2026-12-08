// English catalog (UK spelling, doc/UAE_MARKET.md). The source of every key: ar.ts must match it exactly.
import { commonEn } from './messages/common'
import type { Message } from './types'

export const en = {
  ...commonEn,
} as const satisfies Record<string, Message>

export type MessageKey = keyof typeof en
export type Catalog = Record<MessageKey, Message>
