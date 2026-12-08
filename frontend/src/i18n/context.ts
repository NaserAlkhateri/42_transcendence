import { createContext, useContext } from 'react'

import { getLanguage, t, type Language, type Params } from './core'
import type { MessageKey } from './en'

export interface LanguageContextValue {
  language: Language
  dir: 'ltr' | 'rtl'
  setLanguage: (language: Language) => void
}

export const LanguageContext = createContext<LanguageContextValue | undefined>(undefined)

const FALLBACK: LanguageContextValue = {
  get language() {
    return getLanguage()
  },
  get dir() {
    return getLanguage() === 'ar' ? 'rtl' : 'ltr'
  },
  setLanguage: () => undefined,
}

/** The current language and a setter. Outside a LanguageProvider (isolated component tests) it reads the core. */
export function useLanguage(): LanguageContextValue {
  return useContext(LanguageContext) ?? FALLBACK
}

export type Translate = (key: MessageKey, params?: Params) => string

/** t() bound to the current language; the component re-renders when the language changes. */
export function useT(): Translate {
  const { language } = useLanguage()
  return (key, params) => t(key, params, language)
}
