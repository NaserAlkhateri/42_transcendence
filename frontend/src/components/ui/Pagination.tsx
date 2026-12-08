import { Button } from './Button'
import { Icon } from './Icon'
import { useT } from '../../i18n/context'
export interface PaginationProps {total: number; pageSize: number; page: number; onPageChange: (page: number) => void}
export function Pagination({total, pageSize, page, onPageChange}: PaginationProps) {
 const t = useT()
 const validSize = Number.isInteger(pageSize) && pageSize > 0
 const count = Number.isFinite(total) ? Math.max(0, Math.floor(total)) : 0
 const pages = validSize ? Math.max(1, Math.ceil(count / pageSize)) : 1
 const current = Math.min(pages, Math.max(1, Number.isFinite(page) ? Math.floor(page) : 1))
 // Previous points to the reading start: left in English, right in Arabic (the chevrons mirror with rtl:).
 return <nav aria-label={t('ui.pagination')} className="flex flex-wrap items-center justify-between gap-3 text-sm text-ink-600">
  <span role="status">{t('ui.paginationStatus', {count: total, total, page: current, pages})}</span><div className="flex gap-2">
   <Button variant="secondary" size="sm" aria-label={t('ui.previousPage')} disabled={current <= 1} onClick={()=>onPageChange(current-1)}><Icon name="chevronLeft" size={16} className="rtl:-scale-x-100" />{t('ui.previous')}</Button>
   <Button variant="secondary" size="sm" aria-label={t('ui.nextPage')} disabled={current >= pages} onClick={()=>onPageChange(current+1)}>{t('ui.next')}<Icon name="chevronRight" size={16} className="rtl:-scale-x-100" /></Button>
  </div></nav>
}
