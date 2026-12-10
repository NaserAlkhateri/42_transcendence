import { useCallback, useEffect, useState, type FormEvent } from 'react'

import { EmailAddress, Labelled, ResponsiveTable, STACK_CELL } from '../components/AdminReview'
import { Alert, Badge, Button, FormAlert, Modal, PageHeader, StatCard, Table, TextField, useFocusFirstInvalid } from '../components/ui'
import { cx } from '../components/ui/cx'
import { errorMessage, http, serverFieldErrors } from '../lib/api'
import { validatePartnerName, type ApiKeyRow, type IssuedApiKey as Issued } from '../lib/apiKeys'
import { formatDay } from '../lib/organizations'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import { formatNumber } from '../i18n/core'
import { useT } from '../i18n/context'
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

  // The summary is read from the list itself: partners with live access, and what their keys watch.
  const active = keys?.filter((key) => !key.revoked_at) ?? []
  const watched = active.reduce((sum, key) => sum + key.watch_count, 0)

  return (
    <section className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <PageHeader title={t('keys.title')}
        description={rich(t('keys.intro'), {
          guide: <bdi dir="ltr" className="font-mono text-[0.9375em] text-ink-800">doc/PARTNER_API.md</bdi>,
          docs: <a dir="ltr" className="font-medium text-brand-800 underline underline-offset-2 hover:text-brand-900" href="/api/partner/v1/docs">/api/partner/v1/docs</a>,
        })}
        actions={<Button icon="key" onClick={() => { setIssued(undefined); setIssuing(true) }}>{t('keys.issue')}</Button>} />

      {issued ? <IssuedKey issued={issued} onDismiss={() => setIssued(undefined)} /> : null}
      <FormAlert message={loadError ?? alert} />

      {keys?.length ? (
        <div className="grid gap-4 sm:grid-cols-3">
          <StatCard icon="key" tone="brand" label={t('keys.statActive')} value={formatNumber(active.length)} />
          <StatCard icon="eye" label={t('keys.statWatched')} value={formatNumber(watched)} hint={t('keys.statWatchedHint')} />
          <StatCard icon="lock" label={t('keys.statRevoked')} value={formatNumber(keys.length - active.length)} />
        </div>
      ) : null}

      {/* A table from lg (the issuing admin only from xl), a card per key under it. The key's prefix sits under the
          partner's name and the last use under the status, so the row stays short. */}
      <ResponsiveTable>
        <Table<ApiKeyRow> caption={t('keys.caption')} rows={keys ?? []} rowKey={(k) => k.id}
          emptyMessage={keys ? t('keys.none') : loadError ? t('keys.loadFailed') : t('keys.loading')}
          columns={[
            {
              key: 'partner', header: t('keys.partner'), className: STACK_CELL.title,
              render: (k) => (
                <div className="flex min-w-0 flex-col items-start gap-1">
                  <div className={cx('break-words', k.revoked_at ? 'text-ink-600' : 'font-medium text-ink-900')}>{k.partner_name}</div>
                  <bdi dir="ltr" className="inline-flex whitespace-nowrap rounded-md bg-ink-100 px-2 py-0.5 font-mono text-xs leading-5 text-ink-800 ring-1 ring-inset ring-ink-200">
                    sjl_{k.key_prefix}_…
                  </bdi>
                </div>
              ),
            },
            {
              key: 'status', header: t('keys.status'), className: STACK_CELL.detail,
              render: (k) => (
                <Labelled label={t('keys.status')}>
                  <div className="flex flex-col items-start gap-1">
                    {k.revoked_at
                      ? <Badge dot variant="danger" className="whitespace-nowrap">{t('keys.revokedOn', { date: formatDay(k.revoked_at) })}</Badge>
                      : <Badge dot variant="success" className="whitespace-nowrap">{t('keys.active')}</Badge>}
                    <span className="text-ink-600">{k.last_used_at ? t('keys.lastUsedOn', { date: formatDay(k.last_used_at) }) : t('keys.neverUsed')}</span>
                  </div>
                </Labelled>
              ),
            },
            {
              key: 'watches', header: t('keys.watched'), numeric: true, className: STACK_CELL.detail,
              render: (k) => <Labelled label={t('keys.watched')}>{formatNumber(k.watch_count)}</Labelled>,
            },
            {
              key: 'issued', header: t('keys.issued'), className: cx(STACK_CELL.detail, 'lg:max-xl:hidden'),
              render: (k) => (
                <Labelled label={t('keys.issued')}>
                  <div className="text-ink-700 xl:min-w-[11rem]">
                    {k.issued_by ? rich(t('keys.issuedBy', { date: formatDay(k.created_at) }), { name: <EmailAddress value={k.issued_by} /> }) : formatDay(k.created_at)}
                  </div>
                </Labelled>
              ),
            },
            {
              // Row actions sit at the inline end, like the numbers; 40px tall where the rows are cards (touch).
              key: 'actions', header: t('keys.actions'), numeric: true, className: STACK_CELL.action,
              render: (k) => k.revoked_at ? null : (
                <Button variant="secondary" size="sm" className="max-lg:h-10" aria-label={t('keys.revokeFor', { name: k.partner_name })} onClick={() => setRevoking(k)}>
                  {t('keys.revoke')}
                </Button>
              ),
            },
          ]} />
      </ResponsiveTable>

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
      <p dir="ltr" className="mt-3 break-all rounded-control border border-success-200 bg-white px-3 py-2 font-mono text-sm text-ink-900 select-all" data-testid="issued-api-key">{issued.api_key}</p>
      <p className="mt-3">{rich(t('keys.header'), { header: <bdi dir="ltr" className="font-mono">X-API-Key</bdi> })}</p>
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
