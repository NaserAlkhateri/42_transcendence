import { useEffect, useRef } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { Button, Icon, PageHeader } from '../../components/ui'
import { isLanguage, t as translate } from '../../i18n/core'
import { useLanguage, useT } from '../../i18n/context'
import type { MessageKey } from '../../i18n/en'
import { useDocumentTitle } from '../../lib/useDocumentTitle'
import type { BilingualDocument, LegalLanguage } from './types'

/** One legal document in English or Arabic. It follows the app-wide language (HA-03). A link can still point
 *  straight at the Arabic text with ?lang=ar: opening it switches the whole app to Arabic, and the address keeps
 *  ?lang=ar while the page is in Arabic so it can be shared.
 *
 *  Layout: the title, date and introduction on top; then the text on a white sheet kept to a readable line length,
 *  with the contents beside it (sticky) on wide screens and above it on narrow ones. */
export function LegalPage({ document: bilingual, otherPage }: {
  document: BilingualDocument
  otherPage: { to: string; label: MessageKey }
}) {
  const [searchParams, setSearchParams] = useSearchParams()
  const { language, setLanguage } = useLanguage()
  const t = useT()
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
    <article lang={language} dir={language === 'ar' ? 'rtl' : 'ltr'}
      className="mx-auto grid w-full max-w-5xl items-start gap-6 lg:grid-cols-[minmax(0,1fr)_15rem] lg:gap-x-10">
      <header className="flex flex-col gap-5 lg:col-span-2">
        <PageHeader
          title={doc.title}
          meta={
            <p className="flex items-center gap-1.5 text-sm text-ink-600">
              <Icon name="calendar" size={16} className="shrink-0 text-ink-500" />
              {t('legal.updated', { date: doc.updated })}
            </p>
          }
          actions={
            // Offered in the other language, so a reader who cannot read this one still finds it.
            <Button variant="secondary" icon="globe" lang={other} onClick={() => setLanguage(other)}>
              {translate('legal.readIn', undefined, other)}
            </Button>
          }
        />
        <div className="flex max-w-[72ch] flex-col gap-3 text-[1.0625rem] leading-7 text-ink-700">
          {doc.intro.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
        </div>
      </header>

      <nav aria-label={t('legal.contents')}
        className="rounded-card border border-ink-200 bg-white p-4 sm:p-5 lg:sticky lg:top-24 lg:col-start-2 lg:row-start-2 lg:max-h-[calc(100dvh-8rem)] lg:overflow-y-auto">
        <h2 className="text-[0.9375rem] leading-6">{t('legal.contents')}</h2>
        <ol className="mt-3 text-sm sm:columns-2 sm:gap-6 lg:columns-1">
          {doc.sections.map((section, index) => (
            <li key={section.id} className="break-inside-avoid">
              <a href={`#${section.id}`}
                className="-mx-2 flex gap-2.5 rounded-control px-2 py-1.5 text-ink-700 transition-colors hover:bg-ink-100 hover:text-ink-900">
                {/* The list is already numbered for screen readers; the visible number matches the section's. */}
                <span aria-hidden="true" className="w-5 shrink-0 text-ink-500 tabular-nums">{index + 1}</span>
                <span className="min-w-0">{section.heading}</span>
              </a>
            </li>
          ))}
        </ol>
      </nav>

      <div className="rounded-card border border-ink-200 bg-white px-5 py-6 sm:px-10 sm:py-10 lg:col-start-1 lg:row-start-2">
        <div className="flex max-w-[72ch] flex-col divide-y divide-ink-100">
          {doc.sections.map((section, index) => (
            <section key={section.id} id={section.id} aria-labelledby={`${section.id}-heading`}
              className="flex scroll-mt-4 flex-col gap-3 py-8 first:pt-0 last:pb-0">
              <h2 id={`${section.id}-heading`} className="flex gap-3">
                <span className="shrink-0 text-ink-500 tabular-nums">{index + 1}.</span>{' '}
                <span className="min-w-0">{section.heading}</span>
              </h2>
              {section.paragraphs?.map((paragraph) => (
                <p key={paragraph} className="leading-7 text-ink-800">{paragraph}</p>
              ))}
              {section.items ? (
                <ul className="flex list-disc flex-col gap-2 ps-5 leading-7 text-ink-800 marker:text-brand-600">
                  {section.items.map((item) => <li key={item} className="ps-1">{item}</li>)}
                </ul>
              ) : null}
            </section>
          ))}
        </div>

        <p className="mt-10 border-t border-ink-200 pt-6">
          <Link to={language === 'ar' ? `${otherPage.to}?lang=ar` : otherPage.to}
            className="inline-flex items-center gap-2 rounded-control font-semibold text-brand-700 underline-offset-4 hover:text-brand-800 hover:underline">
            <Icon name="document" size={18} className="shrink-0" />
            {t(otherPage.label)}
          </Link>
        </p>
      </div>
    </article>
  )
}
