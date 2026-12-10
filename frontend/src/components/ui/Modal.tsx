import { useEffect, useId, useRef, type MouseEvent, type ReactNode } from 'react'
import { IconButton } from './Button'
import { useT } from '../../i18n/context'

/** True when a pointer event on the <dialog> itself landed on its ::backdrop (outside the panel box). */
function onBackdrop(event: MouseEvent<HTMLDialogElement>): boolean {
 if (event.target !== event.currentTarget) return false
 const rect = event.currentTarget.getBoundingClientRect()
 return event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom
}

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
  className="fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-card border border-ink-200 bg-white p-0 text-ink-900 shadow-overlay backdrop:bg-ink-900/50">
  <div className="p-5"><div className="mb-4 flex items-center justify-between gap-3"><h2 id={id}>{title}</h2><IconButton icon="close" label={t('ui.closeDialog')} onClick={onClose} /></div>{children}{footer && <div className="mt-5 flex justify-end gap-2 border-t border-ink-200 pt-4">{footer}</div>}</div>
 </dialog>
}
