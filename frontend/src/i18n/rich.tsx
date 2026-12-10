import { Fragment, type ReactNode } from 'react'

/** Fill {name} placeholders that t() left in a message with React nodes (links, <code>, bold text), so a
 *  translator can move them anywhere in the sentence: rich(t('key'), { code: <Code>OIL_CHANGE</Code> }). */
export function rich(text: string, nodes: Record<string, ReactNode>): ReactNode {
  const parts = text.split(/\{(\w+)\}/g)
  return parts.map((part, index) =>
    index % 2 === 1 ? <Fragment key={index}>{part in nodes ? nodes[part] : `{${part}}`}</Fragment> : part,
  )
}
