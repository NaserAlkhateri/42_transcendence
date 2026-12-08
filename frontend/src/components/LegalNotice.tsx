import { Link } from 'react-router-dom'

import { useT } from '../i18n/context'

/** "By … you agree to …" with links, shown above the button that creates an account or registers a business.
 *  `action` is already translated ("creating an account"). */
export function LegalNotice({ action }: { action: string }) {
  const t = useT()
  return (
    <p className="text-sm text-ink-600">
      {t('legalNotice.before', { action })}
      <Link className="text-brand-800 underline" to="/terms">{t('layout.terms')}</Link>
      {t('legalNotice.middle')}
      <Link className="text-brand-800 underline" to="/privacy">{t('layout.privacy')}</Link>
      {t('legalNotice.after')}
    </p>
  )
}
