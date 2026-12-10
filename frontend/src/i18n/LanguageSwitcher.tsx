import { cx } from '../components/ui/cx'
import { useLanguage, useT } from './context'

/** One button that offers the other language, written in that language (العربية / English). */
export function LanguageSwitcher({ className }: { className?: string }) {
  const { language, setLanguage } = useLanguage()
  const t = useT()
  const other = language === 'ar' ? 'en' : 'ar'
  return (
    <button
      type="button"
      lang={other}
      title={t('language.switchTo')}
      onClick={() => setLanguage(other)}
      className={cx('rounded-control px-3 py-2 text-sm font-medium text-brand-800 hover:bg-brand-50', className)}
    >
      {other === 'ar' ? 'العربية' : 'English'}
    </button>
  )
}
