// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'

import { ar } from './ar'
import {
  LANGUAGE_STORAGE_KEY,
  applyDocumentLanguage,
  detectLanguage,
  directionOf,
  formatDate,
  formatDateTime,
  formatNumber,
  getLanguage,
  hasMessage,
  interpolate,
  labels,
  languageFromNavigator,
  languageFromSearch,
  ltr,
  readStoredLanguage,
  setCurrentLanguage,
  storeLanguage,
  t,
} from './core'
import { en } from './en'

const ARABIC_INDIC = /[\u0660-\u0669\u06f0-\u06f9]/
const ARABIC_LETTER = /[\u0600-\u06ff]/
const PLACEHOLDER = /\{(\w+)\}/g

function forms(message: unknown): string[] {
  return typeof message === 'string' ? [message] : Object.values(message as Record<string, string>)
}

function placeholders(message: unknown): Set<string> {
  return new Set(forms(message).flatMap((text) => [...text.matchAll(PLACEHOLDER)].map((m) => m[1])))
}

afterEach(() => {
  window.history.replaceState(null, '', '/')
})

describe('catalogs', () => {
  it('Arabic has exactly the English keys', () => {
    expect(Object.keys(ar).sort()).toEqual(Object.keys(en).sort())
  })

  it('no message is empty, and every Arabic message is translated', () => {
    // Messages that are only a code, a brand or punctuation may stay the same in both languages.
    const sameAllowed = new Set(['legalNotice.after', 'org.adminsAddAfter', 'importPage.ok'])
    for (const key of Object.keys(en) as (keyof typeof en)[]) {
      for (const text of [...forms(en[key]), ...forms(ar[key])]) expect(text.trim(), key).not.toBe('')
      if (key === 'language.switchTo' || sameAllowed.has(key)) continue
      const arabic = forms(ar[key]).join(' ')
      if (/[A-Za-z]{3,}/.test(forms(en[key]).join(' ').replace(PLACEHOLDER, ''))) {
        expect(ARABIC_LETTER.test(arabic), `${key} is not translated: ${arabic}`).toBe(true)
      }
    }
  })

  it('Arabic keeps the placeholders of the English message', () => {
    for (const key of Object.keys(en) as (keyof typeof en)[]) {
      const english = placeholders(en[key])
      english.delete('count') // plural forms may spell the number out ("سجلان")
      const arabic = placeholders(ar[key])
      for (const name of english) expect(arabic.has(name), `${key} lost {${name}}`).toBe(true)
    }
  })

  it('Arabic uses Western digits only', () => {
    for (const key of Object.keys(ar) as (keyof typeof ar)[]) {
      for (const text of forms(ar[key])) expect(ARABIC_INDIC.test(text), key).toBe(false)
    }
  })

  it('uses the UAE market terminology', () => {
    expect(t('vin.label', undefined, 'ar')).toContain('رقم الشاصي')
    expect(t('vin.hint', undefined, 'ar')).toContain('الملكية')
    expect(t('kind.workshop', undefined, 'ar')).toBe('ورشة')
    expect(t('org.licence', undefined, 'ar')).toContain('الرخصة التجارية')
    expect(t('record.odometer', undefined, 'ar')).toBe('قراءة العداد (كم)')
    expect(t('org.emirate', undefined, 'ar')).toBe('الإمارة')
  })
})

describe('lookup', () => {
  it('interpolates {name} placeholders and formats numbers with Western digits', () => {
    expect(interpolate('Hello {name}', { name: 'Mariam' })).toBe('Hello Mariam')
    expect(interpolate('{n} km', { n: 88300 }, 'ar')).toBe('88,300 km')
    expect(interpolate('{missing} stays')).toBe('{missing} stays')
    expect(t('validation.atLeast', { count: 10 })).toBe('Use at least 10 characters.')
    expect(t('validation.atLeast', { count: 10 }, 'ar')).toBe('استخدم 10 أحرف على الأقل.')
  })

  it('chooses plural forms (English one/other, Arabic zero/one/two/few/many/other)', () => {
    expect(t('importPage.records', { count: 1 })).toBe('1 record')
    expect(t('importPage.records', { count: 12 })).toBe('12 records')
    expect(t('importPage.records', { count: 1200 })).toBe('1,200 records')
    expect(t('importPage.records', { count: 0 }, 'ar')).toBe('لا توجد سجلات')
    expect(t('importPage.records', { count: 1 }, 'ar')).toBe('سجل واحد')
    expect(t('importPage.records', { count: 2 }, 'ar')).toBe('سجلان')
    expect(t('importPage.records', { count: 3 }, 'ar')).toBe('3 سجلات')
    expect(t('importPage.records', { count: 11 }, 'ar')).toBe('11 سجلًا')
    expect(t('importPage.records', { count: 100 }, 'ar')).toBe('100 سجل')
  })

  it('follows the current language and exposes live labels', () => {
    const role = labels({ admin: 'role.platform_admin' })
    expect(role.admin).toBe('Platform admin')
    setCurrentLanguage('ar')
    expect(getLanguage()).toBe('ar')
    expect(t('nav.profile')).toBe('الملف الشخصي')
    expect(role.admin).toBe('مسؤول المنصة')
    setCurrentLanguage('en')
    expect(t('nav.profile')).toBe('Profile')
    expect(hasMessage('nav.profile')).toBe(true)
    expect(hasMessage('nope.nothing')).toBe(false)
  })

  it('isolates left-to-right values only in Arabic', () => {
    expect(ltr('JTEBR3FJ0PK012345', 'en')).toBe('JTEBR3FJ0PK012345')
    expect(ltr('JTEBR3FJ0PK012345', 'ar')).toBe('\u2066JTEBR3FJ0PK012345\u2069')
  })
})

describe('formatters', () => {
  it('print Western digits and day-before-month dates in both languages', () => {
    expect(formatNumber(88300, 'en')).toBe('88,300')
    expect(formatNumber(88300, 'ar')).toBe('88,300')
    expect(formatDate('2026-04-11', 'table', undefined, 'en')).toBe('11/04/2026')
    expect(formatDate('2026-04-11', 'table', undefined, 'ar')).toBe('11/04/2026')
    expect(formatDate('2026-04-11', 'day', undefined, 'en')).toBe('11 Apr 2026')
    const arabicDay = formatDate('2026-04-11', 'day', undefined, 'ar')
    expect(arabicDay).toMatch(/^11 .+ 2026$/)
    expect(ARABIC_INDIC.test(arabicDay)).toBe(false)
    expect(formatDateTime('2026-04-11T09:05:00Z', 'Asia/Dubai', 'en')).toBe('11/04/2026, 13:05')
    expect(ARABIC_INDIC.test(formatDateTime('2026-04-11T09:05:00Z', 'Asia/Dubai', 'ar'))).toBe(false)
  })

  it('keep calendar dates on their day whatever the time zone', () => {
    expect(formatDate('2026-01-01', 'table', 'Pacific/Honolulu', 'en')).toBe('01/01/2026')
  })
})

describe('detection, persistence and the document', () => {
  it('reads ?lang=, then the saved choice, then the browser, then English', () => {
    expect(languageFromSearch('?lang=ar')).toBe('ar')
    expect(languageFromSearch('?lang=fr')).toBeUndefined()
    expect(languageFromNavigator(['fr-FR', 'ar-AE'])).toBe('ar')
    expect(languageFromNavigator(['fr-FR'])).toBeUndefined()

    storeLanguage('ar')
    expect(window.localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('ar')
    expect(readStoredLanguage()).toBe('ar')
    expect(detectLanguage()).toBe('ar')

    window.history.replaceState(null, '', '/?lang=en')
    expect(detectLanguage()).toBe('en')

    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, 'xx')
    expect(readStoredLanguage()).toBeUndefined()
  })

  it('sets <html lang dir>', () => {
    applyDocumentLanguage('ar')
    expect(document.documentElement.lang).toBe('ar')
    expect(document.documentElement.dir).toBe('rtl')
    expect(directionOf('ar')).toBe('rtl')
    applyDocumentLanguage('en')
    expect(document.documentElement.dir).toBe('ltr')
    expect(directionOf('en')).toBe('ltr')
  })
})
