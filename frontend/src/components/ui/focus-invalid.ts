import { useCallback, useEffect, useRef, useState } from 'react'

/** Focus the first control marked aria-invalid="true" inside `root`, in document order. Returns it, if any. */
export function focusFirstInvalid(root: ParentNode | null | undefined): HTMLElement | undefined {
  const target = root?.querySelector<HTMLElement>('[aria-invalid="true"]') ?? undefined
  if (target) {
    target.focus()
    // Bring a field hidden under a sticky header or above the fold into view; focus() alone may not on every browser.
    target.scrollIntoView?.({ block: 'center' })
  }
  return target
}

/**
 * For forms that check their fields on submit. Put `ref` on the <form> and call `focusInvalid()` right after setting
 * the field errors (client-side or from the server). Once React has rendered them, focus moves to the first invalid
 * field, so a screen reader reads its label, "invalid" and the error linked through aria-describedby (Field does the
 * wiring), and a keyboard user lands where the fix is needed. Nothing moves if no field is invalid.
 */
export function useFocusFirstInvalid<T extends HTMLElement = HTMLFormElement>() {
  const ref = useRef<T>(null)
  const [request, setRequest] = useState(0)
  useEffect(() => {
    if (request > 0) focusFirstInvalid(ref.current)
  }, [request])
  const focusInvalid = useCallback(() => setRequest((count) => count + 1), [])
  return { ref, focusInvalid }
}
