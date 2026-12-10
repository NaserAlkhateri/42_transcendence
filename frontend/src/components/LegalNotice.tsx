import { Link } from 'react-router-dom'

import { useT } from '../i18n/context'

const LINK = 'text-brand-800 underline decoration-brand-300 underline-offset-2 hover:decoration-brand-800'

/** "By … you agree to …" with links, shown above the button that creates an account or registers a business.
 *  `action` is already translated ("creating an account"). */
export function LegalNotice({ action }: { action: string }) {
  const t = useT()
  return (
    <p className="text-sm leading-6 text-ink-600">
      {t('legalNotice.before', { action })}
      <Link className={LINK} to="/terms">{t('layout.terms')}</Link>
      {t('legalNotice.middle')}
      <Link className={LINK} to="/privacy">{t('layout.privacy')}</Link>
      {t('legalNotice.after')}
    </p>
  )
}
