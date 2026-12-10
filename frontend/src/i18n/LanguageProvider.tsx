import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'

import { applyDocumentLanguage, detectLanguage, directionOf, setCurrentLanguage, storeLanguage, type Language } from './core'
import { LanguageContext, type LanguageContextValue } from './context'

/** Holds the app-wide language: starts from ?lang= / the saved choice / the browser, saves every switch,
 *  and keeps <html lang dir> in step so the whole layout mirrors. */
export function LanguageProvider({ children, initial }: { children: ReactNode; initial?: Language }) {
  const [language, setState] = useState<Language>(() => {
    const start = initial ?? detectLanguage()
    setCurrentLanguage(start)
    applyDocumentLanguage(start)
    return start
  })

  const setLanguage = useCallback((next: Language) => {
    // Plain modules (labels, validation, formatters) read the core, so update it before React re-renders.
    setCurrentLanguage(next)
    applyDocumentLanguage(next)
    storeLanguage(next)
    setState(next)
  }, [])

  useEffect(() => {
    setCurrentLanguage(language)
    applyDocumentLanguage(language)
  }, [language])

  const value = useMemo<LanguageContextValue>(() => ({ language, dir: directionOf(language), setLanguage }), [language, setLanguage])
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>
}
