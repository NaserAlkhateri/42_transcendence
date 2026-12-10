/** A message with plural forms, chosen by Intl.PluralRules from `params.count` (Arabic uses all six). */
export interface PluralMessage {
  zero?: string
  one?: string
  two?: string
  few?: string
  many?: string
  other: string
}

export type Message = string | PluralMessage

/** The Arabic half of a message area: exactly the English keys, no more, no fewer (tsc fails otherwise). */
export type Translation<T> = { [K in keyof T]: T[K] extends string ? string : PluralMessage }
