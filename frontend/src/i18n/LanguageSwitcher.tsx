import { cx } from '../components/ui/cx'
import { Icon } from '../components/ui/Icon'
import { useLanguage, useT } from './context'

/** One button that offers the other language, written in that language (العربية / English), after a globe icon. Its
 *  accessible name is just the language name. */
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
      className={cx(
        'inline-flex h-10 shrink-0 items-center gap-2 rounded-control px-3 text-sm font-semibold text-ink-700 transition-colors',
        'hover:bg-ink-100 hover:text-ink-900 active:bg-ink-200',
        className,
      )}
    >
      <Icon name="globe" size={18} className="text-ink-500" />
      <span>{other === 'ar' ? 'العربية' : 'English'}</span>
    </button>
  )
}
