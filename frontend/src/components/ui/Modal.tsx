import { useEffect, useId, useRef, type MouseEvent, type ReactNode } from 'react'
import { IconButton } from './Button'
import { useT } from '../../i18n/context'

/** True when a pointer event on the <dialog> itself landed on its ::backdrop (outside the panel box). */
function onBackdrop(event: MouseEvent<HTMLDialogElement>): boolean {
 if (event.target !== event.currentTarget) return false
 const rect = event.currentTarget.getBoundingClientRect()
 return event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom
}

/** Native modal dialog: focus isolation, Escape and focus restoration come from the browser. It fades and settles in
 *  (an answer to the click that opened it; instant with reduced motion); only a press that starts and ends on the
 *  backdrop closes it. */
export function Modal({open, title, onClose, children, footer}: {open: boolean; title: string; onClose: () => void; children: ReactNode; footer?: ReactNode}) {
 const id = useId()
 const t = useT()
 const ref = useRef<HTMLDialogElement>(null)
 // Where the press started. A drag that starts inside the panel (selecting text in a field) and is released on the
 // backdrop fires its click on the dialog with backdrop coordinates; only a press that also began there closes it.
 const pressedOnBackdrop = useRef(false)
 useEffect(() => {
  const dialog = ref.current
  if (!open || !dialog) return
  const previous = document.activeElement as HTMLElement | null
  if (typeof dialog.showModal === 'function') dialog.showModal()
  else dialog.setAttribute('open', '')
  return () => { if (typeof dialog.close === 'function') dialog.close(); previous?.focus() }
 }, [open])
 if (!open) return null
 return <dialog onPointerDown={event => { pressedOnBackdrop.current = onBackdrop(event) }} onClick={event => {
   const startedOnBackdrop = pressedOnBackdrop.current
   pressedOnBackdrop.current = false
   if (startedOnBackdrop && onBackdrop(event)) onClose()
  }} ref={ref} aria-modal="true" aria-labelledby={id} onCancel={event=>{event.preventDefault(); onClose()}}
  className="fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-card border border-ink-200 bg-white p-0 text-ink-900 shadow-overlay transition-[opacity,transform] duration-150 ease-out backdrop:bg-gulf-950/55 starting:translate-y-2 starting:opacity-0">
  <div className="px-5 pb-5 pt-4 sm:px-6 sm:pb-6">
   <div className="mb-4 flex items-start justify-between gap-3"><h2 id={id} className="pt-1.5 text-lg leading-7">{title}</h2><IconButton icon="close" label={t('ui.closeDialog')} onClick={onClose} className="-me-2 shrink-0" /></div>
   {children}
   {footer && <div className="-mx-5 -mb-5 mt-6 flex flex-wrap justify-end gap-2 rounded-b-card border-t border-ink-200 bg-ink-50 px-5 py-4 sm:-mx-6 sm:-mb-6 sm:px-6">{footer}</div>}
  </div>
 </dialog>
}
