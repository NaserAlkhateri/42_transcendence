import { Link } from 'react-router-dom'

import { buttonClass, Icon, PageHeader, VinPlate } from '../components/ui'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import { useT } from '../i18n/context'

export function NotFoundPage() {
  const t = useT()
  useDocumentTitle(t('notFound.title'))
  return (
    <div className="mx-auto flex w-full max-w-xl flex-col items-center py-8 text-center sm:py-16">
      {/* The status code stamped like a chassis plate that matches no vehicle. Decorative: the h1 says it. */}
      <span aria-hidden="true" className="mb-8">
        <VinPlate vin="404" size="lg" />
      </span>
      <PageHeader title={t('notFound.title')} description={t('notFound.body')} className="w-full text-center [&_p]:mx-auto" />
      <Link to="/" className={`${buttonClass({ size: 'lg' })} mt-8`}>
        <Icon name="home" size={18} />
        {t('notFound.home')}
      </Link>
    </div>
  )
}
