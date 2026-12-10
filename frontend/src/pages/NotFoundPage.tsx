import { Link } from 'react-router-dom'

import { buttonClass } from '../components/ui'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import { useT } from '../i18n/context'

export function NotFoundPage() {
  const t = useT()
  useDocumentTitle(t('notFound.title'))
  return (
    <section className="mx-auto max-w-md py-10 text-center">
      <p className="mb-2 text-sm font-semibold text-brand-800">404</p>
      <h1 className="mb-2">{t('notFound.title')}</h1>
      <p className="mb-6 text-ink-600">{t('notFound.body')}</p>
      <Link to="/" className={buttonClass()}>
        {t('notFound.home')}
      </Link>
    </section>
  )
}
