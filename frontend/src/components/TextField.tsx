import type {ReactNode} from 'react'
import {Button} from './ui'
import {useT} from '../i18n/context'
export {TextField, FormAlert} from './ui'
/** Compatibility API for HA-01 forms; new code imports components/ui. */
export function SubmitButton({busy, children}: {busy: boolean; children: ReactNode}) {
 const t = useT()
 return <Button type="submit" loading={busy}>{busy ? t('auth.pleaseWait') : children}</Button>
}
