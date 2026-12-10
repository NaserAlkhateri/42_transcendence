import { useEffect, useRef } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { isLanguage } from '../../i18n/core'
import { useLanguage } from '../../i18n/context'
import { useDocumentTitle } from '../../lib/useDocumentTitle'
import type { BilingualDocument, LegalLanguage } from './types'

const LANGUAGE_LABELS: Record<LegalLanguage, { label: string; switchTo: string }> = {
  en: { label: 'English', switchTo: 'Read in English' },
  ar: { label: 'العربية', switchTo: 'اقرأ بالعربية' },
}

const UPDATED_LABEL: Record<LegalLanguage, string> = { en: 'Last updated: ', ar: 'آخر تحديث: ' }
const CONTENTS_LABEL: Record<LegalLanguage, string> = { en: 'Contents', ar: 'المحتويات' }

/** One legal document in English or Arabic. It follows the app-wide language (HA-03). A link can still point
 *  straight at the Arabic text with ?lang=ar: opening it switches the whole app to Arabic, and the address keeps
 *  ?lang=ar while the page is in Arabic so it can be shared. */
export function LegalPage({ document: bilingual, otherPage }: {
  document: BilingualDocument
  otherPage: { to: string; label: Record<LegalLanguage, string> }
}) {
  const [searchParams, setSearchParams] = useSearchParams()
  const { language, setLanguage } = useLanguage()
  const requested = searchParams.get('lang')

  // ?lang= in the address (a shared link, or the link at the bottom of the other document) wins.
  useEffect(() => {
    if (isLanguage(requested)) setLanguage(requested)
  }, [requested, setLanguage])

  // When the language changes (this page's button or the header switcher), keep the address in step.
  const previous = useRef(language)
  useEffect(() => {
    if (previous.current === language) return
    previous.current = language
    setSearchParams((params) => {
      const next = new URLSearchParams(params)
      if (language === 'ar') next.set('lang', 'ar')
      else next.delete('lang')
      return next
    }, { replace: true })
  }, [language, setSearchParams])

  const doc = bilingual[language]
  const other: LegalLanguage = language === 'en' ? 'ar' : 'en'
  useDocumentTitle(doc.title)

  return (
    <article lang={language} dir={language === 'ar' ? 'rtl' : 'ltr'} className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <header className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1>{doc.title}</h1>
          <button
            type="button"
            lang={other}
            className="text-sm font-medium text-brand-800 underline"
            onClick={() => setLanguage(other)}
          >
            {LANGUAGE_LABELS[other].switchTo}
          </button>
        </div>
        <p className="text-sm text-ink-600">
          {UPDATED_LABEL[language]}
          {doc.updated}
        </p>
        {doc.intro.map((paragraph) => (
          <p key={paragraph} className="text-ink-800">{paragraph}</p>
        ))}
      </header>

      <nav aria-label={CONTENTS_LABEL[language]} className="rounded-card border border-ink-200 bg-white p-4">
        <h2 className="mb-2 text-base">{CONTENTS_LABEL[language]}</h2>
        <ol className="list-decimal space-y-1 ps-5 text-sm">
          {doc.sections.map((section) => (
            <li key={section.id}>
              <a className="text-brand-800 underline" href={`#${section.id}`}>{section.heading}</a>
            </li>
          ))}
        </ol>
      </nav>

      {doc.sections.map((section, index) => (
        <section key={section.id} id={section.id} aria-labelledby={`${section.id}-heading`} className="flex scroll-mt-20 flex-col gap-3">
          <h2 id={`${section.id}-heading`}>{index + 1}. {section.heading}</h2>
          {section.paragraphs?.map((paragraph) => (
            <p key={paragraph} className="text-ink-800">{paragraph}</p>
          ))}
          {section.items ? (
            <ul className="list-disc space-y-1 ps-5 text-ink-800">
              {section.items.map((item) => <li key={item}>{item}</li>)}
            </ul>
          ) : null}
        </section>
      ))}

      <p className="border-t border-ink-200 pt-4 text-sm text-ink-600">
        <Link className="text-brand-800 underline" to={language === 'ar' ? `${otherPage.to}?lang=ar` : otherPage.to}>
          {otherPage.label[language]}
        </Link>
      </p>
    </article>
  )
}
