import { useEffect } from 'react'

import { t } from '../i18n/core'
import { useLanguage } from '../i18n/context'

/** Sets the browser tab title for the current page ("Users · Sijil" / "المستخدمون · سجل"). Pass a translated
 *  title; it is set again when the language changes. */
export function useDocumentTitle(title?: string) {
  const { language } = useLanguage()
  useEffect(() => {
    document.title = title ? t('app.titleSuffix', { title }, language) : t('app.name', undefined, language)
  }, [title, language])
}
