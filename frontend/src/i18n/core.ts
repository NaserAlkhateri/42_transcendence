// Sijil i18n core (HA-03): a small typed catalog lookup with interpolation and plurals, the current language,
// and number/date formatters that always print Western digits (doc/UAE_MARKET.md). No dependency, works offline.
//
// The current language lives here so plain modules (validation, labels, formatters) can translate too.
// React components subscribe through useT()/useLanguage() (i18n/context.ts) so they re-render on a switch.

import { ar } from './ar'
import { en, type Catalog, type MessageKey } from './en'
import type { PluralMessage } from './types'

export type Language = 'en' | 'ar'
export const LANGUAGES: readonly Language[] = ['en', 'ar']
export const DEFAULT_LANGUAGE: Language = 'en'
/** localStorage key of the language the user picked with the switcher. */
export const LANGUAGE_STORAGE_KEY = 'sijil.lang'

export const CATALOGS: Record<Language, Catalog> = { en, ar }

/** Intl locales: UK English, and UAE Arabic forced to Latin digits (0-9) as the market guide asks. */
export const LOCALES: Record<Language, string> = { en: 'en-GB', ar: 'ar-AE-u-nu-latn' }

export function isLanguage(value: unknown): value is Language {
  return value === 'en' || value === 'ar'
}

export function directionOf(language: Language): 'ltr' | 'rtl' {
  return language === 'ar' ? 'rtl' : 'ltr'
}

let current: Language = DEFAULT_LANGUAGE

export function getLanguage(): Language {
  return current
}

/** Change the language used by t() and the formatters. Components switch through useLanguage().setLanguage. */
export function setCurrentLanguage(language: Language): void {
  current = language
}

// --- detection and persistence -------------------------------------------------------------------------------------

function storage(): Storage | undefined {
  try {
    return typeof window !== 'undefined' ? window.localStorage : undefined
  } catch {
    return undefined // storage disabled (privacy mode, sandboxed iframe)
  }
}

export function readStoredLanguage(): Language | undefined {
  try {
    const value = storage()?.getItem(LANGUAGE_STORAGE_KEY)
    return isLanguage(value) ? value : undefined
  } catch {
    return undefined
  }
}

export function storeLanguage(language: Language): void {
  try {
    storage()?.setItem(LANGUAGE_STORAGE_KEY, language)
  } catch {
    // Not saved: the choice still applies until the page is reloaded.
  }
}

/** ?lang=ar / ?lang=en in an address, or undefined. */
export function languageFromSearch(search: string): Language | undefined {
  const value = new URLSearchParams(search).get('lang')
  return isLanguage(value) ? value : undefined
}

/** First Arabic or English entry of the browser's preferred languages. */
export function languageFromNavigator(languages: readonly string[] | undefined): Language | undefined {
  for (const tag of languages ?? []) {
    const base = tag.toLowerCase().split('-')[0]
    if (isLanguage(base)) return base
  }
  return undefined
}

/** Starting language: a ?lang= link, then the saved choice, then the browser's languages, then English. */
export function detectLanguage(): Language {
  if (typeof window === 'undefined') return DEFAULT_LANGUAGE
  const nav = typeof navigator !== 'undefined' ? (navigator.languages?.length ? navigator.languages : [navigator.language]) : []
  return languageFromSearch(window.location.search) ?? readStoredLanguage() ?? languageFromNavigator(nav) ?? DEFAULT_LANGUAGE
}

/** <html lang dir>: screen readers pick the voice from lang, and dir mirrors the whole layout. */
export function applyDocumentLanguage(language: Language): void {
  if (typeof document === 'undefined') return
  document.documentElement.lang = language
  document.documentElement.dir = directionOf(language)
}

// --- formatting ----------------------------------------------------------------------------------------------------

const numberFormats = new Map<string, Intl.NumberFormat>()

/** 88,300 in both languages: thousands separators and Western digits. */
export function formatNumber(value: number, language: Language = current): string {
  const locale = LOCALES[language]
  let format = numberFormats.get(locale)
  if (!format) {
    format = new Intl.NumberFormat(locale)
    numberFormats.set(locale, format)
  }
  return format.format(value)
}

export type DateStyle = 'day' | 'table' | 'dateTime' | 'notice'

const DATE_OPTIONS: Record<DateStyle, Intl.DateTimeFormatOptions> = {
  /** 11 Apr 2026 / 11 أبريل 2026 */
  day: { day: 'numeric', month: 'short', year: 'numeric' },
  /** 11/04/2026 */
  table: { day: '2-digit', month: '2-digit', year: 'numeric' },
  /** 11/04/2026, 13:05 */
  dateTime: { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false },
  /** 11 Apr 2026, 13:05 */
  notice: { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false },
}

const CALENDAR_DATE = /^\d{4}-\d{2}-\d{2}$/

/** Day before month, Western digits, in the current language. `timeZone` defaults to the browser's. A calendar
 *  date (YYYY-MM-DD) is printed as is, in UTC, so no time zone shifts it by a day. */
export function formatDate(value: Date | string | number, style: DateStyle = 'day', timeZone?: string, language: Language = current): string {
  const calendar = typeof value === 'string' && CALENDAR_DATE.test(value)
  const date = value instanceof Date ? value : new Date(calendar ? `${value}T00:00:00Z` : value)
  const zone = calendar ? 'UTC' : timeZone
  // Arabic inserts right-to-left marks around the slashes; strip them so 11/04/2026 reads the same in both.
  return date.toLocaleString(LOCALES[language], { ...DATE_OPTIONS[style], ...(zone ? { timeZone: zone } : {}) }).replace(/\u200f/g, '')
}

/** 11/04/2026, 13:05 (UAE time by default). */
export function formatDateTime(value: Date | string | number, timeZone = 'Asia/Dubai', language: Language = current): string {
  return formatDate(value, 'dateTime', timeZone, language)
}

/** A VIN, km value, email or code inside a translated sentence: wrapped in Unicode isolates (LRI…PDI) in Arabic so
 *  it keeps its left-to-right order. English text is returned unchanged. In JSX prefer <LtrText>. */
export function ltr(value: string | number, language: Language = current): string {
  const text = String(value)
  return language === 'ar' ? `\u2066${text}\u2069` : text
}

// --- lookup --------------------------------------------------------------------------------------------------------

export type Params = Record<string, string | number>

function isPlural(message: string | PluralMessage): message is PluralMessage {
  return typeof message === 'object'
}

/** Replace {name} placeholders. Numbers get thousands separators; pass a string to print a number as is. */
export function interpolate(template: string, params: Params = {}, language: Language = current): string {
  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = params[name]
    if (value === undefined) return match
    return typeof value === 'number' ? formatNumber(value, language) : value
  })
}

const pluralRules = new Map<Language, Intl.PluralRules>()

function pluralForm(message: PluralMessage, count: number, language: Language): string {
  let rules = pluralRules.get(language)
  if (!rules) {
    rules = new Intl.PluralRules(language)
    pluralRules.set(language, rules)
  }
  // An exact 0 may have its own wording ("No results") even in English, whose rules never answer "zero".
  if (count === 0 && message.zero !== undefined) return message.zero
  const category = rules.select(count) as keyof PluralMessage
  return message[category] ?? message.other
}

/** The message for `key` in the current language. Plural messages choose their form from `params.count`. */
export function t(key: MessageKey, params?: Params, language: Language = current): string {
  const message = CATALOGS[language][key] ?? CATALOGS.en[key] ?? key
  const text = isPlural(message) ? pluralForm(message, Number(params?.count ?? 0), language) : message
  return interpolate(text, params, language)
}

/** True when `key` names a message (for keys built at run time, such as API error codes). */
export function hasMessage(key: string): key is MessageKey {
  return Object.prototype.hasOwnProperty.call(CATALOGS.en, key)
}

/** Labels that follow the language: `labels({ a: 'key.a' }).a` is read through t() each time. */
export function labels<K extends string>(keys: Record<K, MessageKey>): Record<K, string> {
  const result = {} as Record<K, string>
  for (const name of Object.keys(keys) as K[]) {
    Object.defineProperty(result, name, { enumerable: true, get: () => t(keys[name]) })
  }
  return result
}
