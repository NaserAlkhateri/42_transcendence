import type { ReactNode } from 'react'

/** Text that always reads left to right, even inside Arabic: VINs, km, emails, codes, file names.
 *  <bdi> isolates it so neighbouring Arabic words keep their order. */
export function LtrText({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <bdi dir="ltr" className={className}>
      {children}
    </bdi>
  )
}
