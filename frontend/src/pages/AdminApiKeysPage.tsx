import { useCallback, useEffect, useState, type FormEvent } from 'react'

import { Alert, Badge, Button, FormAlert, Modal, Table, TextField, useFocusFirstInvalid } from '../components/ui'
import { errorMessage, http, serverFieldErrors } from '../lib/api'
import { validatePartnerName, type ApiKeyRow, type IssuedApiKey as Issued } from '../lib/apiKeys'
import { formatDay } from '../lib/organizations'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import { formatNumber } from '../i18n/core'
import { useT } from '../i18n/context'
import { LtrText } from '../i18n/LtrText'
import { rich } from '../i18n/rich'

/** /admin/api-keys: platform admins issue and revoke partner API keys (NA-05). */
export function AdminApiKeysPage() {
  const t = useT()
  useDocumentTitle(t('keys.title'))
  const [keys, setKeys] = useState<ApiKeyRow[]>()
  const [loadError, setLoadError] = useState<string>()
  const [issuing, setIssuing] = useState(false)
  const [issued, setIssued] = useState<Issued>()
  const [revoking, setRevoking] = useState<ApiKeyRow>()
  const [busy, setBusy] = useState(false)
  const [alert, setAlert] = useState<string>()

  const load = useCallback(async () => {
    try {
      setKeys(await http.get<ApiKeyRow[]>('/admin/api-keys'))
      setLoadError(undefined)
    } catch (error) {
      setLoadError(errorMessage(error))
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  async function revoke(key: ApiKeyRow) {
    setAlert(undefined)
    setBusy(true)
    try {
      await http.post(`/admin/api-keys/${key.id}/revoke`)
      await load()
    } catch (error) {
      setAlert(errorMessage(error))
    } finally {
      setBusy(false)
      setRevoking(undefined)
    }
  }

  return (
    <section className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1>{t('keys.title')}</h1>
        <Button onClick={() => { setIssued(undefined); setIssuing(true) }}>{t('keys.issue')}</Button>
      </div>
      <p className="text-ink-600">
        {rich(t('keys.intro'), {
          guide: <bdi dir="ltr" className="font-mono">doc/PARTNER_API.md</bdi>,
          docs: <a dir="ltr" className="text-brand-800 underline" href="/api/partner/v1/docs">/api/partner/v1/docs</a>,
        })}
      </p>

      {issued ? <IssuedKey issued={issued} onDismiss={() => setIssued(undefined)} /> : null}
      <FormAlert message={loadError ?? alert} />

      <Table<ApiKeyRow> caption={t('keys.caption')} rows={keys ?? []} rowKey={(k) => k.id}
        emptyMessage={keys ? t('keys.none') : loadError ? t('keys.loadFailed') : t('keys.loading')}
        columns={[
          { key: 'partner', header: t('keys.partner'), render: (k) => k.partner_name },
          { key: 'prefix', header: t('keys.key'), render: (k) => <bdi dir="ltr" className="font-mono">sjl_{k.key_prefix}_…</bdi> },
          {
            key: 'status', header: t('keys.status'),
            render: (k) => k.revoked_at
              ? <Badge variant="danger">{t('keys.revokedOn', { date: formatDay(k.revoked_at) })}</Badge>
              : <Badge variant="success">{t('keys.active')}</Badge>,
          },
          { key: 'used', header: t('keys.lastUsed'), render: (k) => k.last_used_at ? formatDay(k.last_used_at) : t('keys.never') },
          { key: 'watches', header: t('keys.watched'), render: (k) => formatNumber(k.watch_count) },
          { key: 'issued', header: t('keys.issued'), render: (k) => (k.issued_by ? rich(t('keys.issuedBy', { date: formatDay(k.created_at) }), { name: <LtrText>{k.issued_by}</LtrText> }) : formatDay(k.created_at)) },
          {
            key: 'actions', header: t('keys.actions'),
            render: (k) => k.revoked_at ? null : (
              <Button variant="ghost" size="sm" aria-label={t('keys.revokeFor', { name: k.partner_name })} onClick={() => setRevoking(k)}>
                {t('keys.revoke')}
              </Button>
            ),
          },
        ]} />

      <IssueKeyModal open={issuing} onClose={() => setIssuing(false)}
        onIssued={async (result) => { setIssuing(false); setIssued(result); await load() }} />

      <Modal open={!!revoking} title={revoking ? t('keys.revokeTitle', { name: revoking.partner_name }) : t('keys.revokeKey')}
        onClose={() => setRevoking(undefined)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setRevoking(undefined)}>{t('ui.cancel')}</Button>
            <Button variant="danger" loading={busy} onClick={() => { if (revoking) void revoke(revoking) }}>{t('keys.revokeKey')}</Button>
          </>
        }>
        <p>{t('keys.revokeBody')}</p>
      </Modal>
    </section>
  )
}

function IssuedKey({ issued, onDismiss }: { issued: Issued; onDismiss: () => void }) {
  const t = useT()
  return (
    <Alert variant="success" title={t('keys.issuedFor', { name: issued.key.partner_name })} onDismiss={onDismiss}>
      <p>{t('keys.copyNow')}</p>
      <p dir="ltr" className="mt-2 break-all font-mono select-all" data-testid="issued-api-key">{issued.api_key}</p>
      <p className="mt-2">{rich(t('keys.header'), { header: <bdi dir="ltr" className="font-mono">X-API-Key</bdi> })}</p>
    </Alert>
  )
}

function IssueKeyModal({ open, onClose, onIssued }: {
  open: boolean
  onClose: () => void
  onIssued: (issued: Issued) => Promise<void>
}) {
  const { ref: formRef, focusInvalid } = useFocusFirstInvalid()
  const t = useT()
  const [partnerName, setPartnerName] = useState('')
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)

  async function submit(event?: FormEvent) {
    event?.preventDefault()
    const problem = validatePartnerName(partnerName)
    setError(problem)
    focusInvalid()
    if (problem) return
    setBusy(true)
    try {
      const result = await http.post<Issued>('/admin/api-keys', { partner_name: partnerName.trim() })
      setPartnerName('')
      await onIssued(result)
    } catch (failure) {
      setError(serverFieldErrors(failure, { partner_name: 'partnerName' as const }).partnerName ?? errorMessage(failure))
      focusInvalid()
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal open={open} title={t('keys.modalTitle')} onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{t('ui.cancel')}</Button>
          <Button loading={busy} onClick={() => void submit()}>{t('keys.issue')}</Button>
        </>
      }>
      <form ref={formRef} noValidate onSubmit={(event) => void submit(event)}>
        <TextField label={t('keys.partnerName')} maxLength={120} required value={partnerName} error={error}
          hint={t('keys.partnerHint')} onChange={(event) => setPartnerName(event.target.value)} />
      </form>
    </Modal>
  )
}
