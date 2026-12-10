import { Link } from 'react-router-dom'

import { buttonClass, Icon } from '../components/ui'
import { useAuth } from '../auth/auth-context'
import { VinSearchForm } from '../components/VinSearchForm'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import { useT } from '../i18n/context'

export function HomePage() {
  useDocumentTitle()
  const t = useT()
  const { user } = useAuth()
  return (
    <section className="mx-auto flex max-w-3xl flex-col items-center gap-6 py-10 text-center">
      <Icon name="shield" size={48} className="text-brand-700" />
      <h1 className="text-3xl font-bold sm:text-4xl">{t('home.heading')}</h1>
      <p className="max-w-xl text-lg text-ink-600">
        {t('home.intro')}
      </p>
      <div className="w-full max-w-xl">
        <VinSearchForm />
      </div>
      {user ? (
        <Link to="/profile" className={buttonClass({size: 'lg'})}>
          {t('home.account')}
        </Link>
      ) : (
        <div className="flex flex-wrap justify-center gap-3">
          <Link to="/signup" className={buttonClass({size: 'lg'})}>
            {t('home.create')}
          </Link>
          <Link to="/login" className={buttonClass({size: 'lg', variant: 'secondary'})}>
            {t('home.login')}
          </Link>
        </div>
      )}
      <section aria-labelledby="home-buying" className="w-full rounded-card border border-sand-300 bg-sand-50 p-6 text-start">
        <h2 id="home-buying" className="mb-3">{t('home.buyingTitle')}</h2>
        <ol className="flex list-decimal flex-col gap-2 ps-5 text-ink-700">
          <li>{t('home.step1')}</li>
          <li>{t('home.step2')}</li>
          <li>{t('home.step3')}</li>
        </ol>
      </section>
      <section aria-labelledby="home-workshops" className="w-full text-start">
        <h2 id="home-workshops" className="mb-2">{t('home.workshopTitle')}</h2>
        <p className="mb-3 text-ink-700">{t('home.workshopBody')}</p>
        <Link to="/organizations/register" className={buttonClass({ variant: 'secondary' })}>
          {t('nav.registerBusiness')}
        </Link>
      </section>
    </section>
  )
}
