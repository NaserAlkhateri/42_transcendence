import { useEffect, useId, useRef, useState, type FormEvent } from 'react'

import { useAuth, type Membership } from '../../auth/auth-context'
import { RecordFieldset } from '../../components/RecordFieldset'
import {
  Badge,
  Button,
  Card,
  EmptyState,
  FormAlert,
  OdometerReadout,
  PageHeader,
  Select,
  Table,
  TextField,
  VinPlate,
  useFocusFirstInvalid,
} from '../../components/ui'
import { errorMessage, http } from '../../lib/api'
import {
  recordFieldErrors,
  recordFieldsBody,
  recordToFields,
  submittingOrganizations,
  uaeToday,
  validateRecordFields,
  type CorrectionSubmission,
  type OrgRecord,
  type RecordField,
} from '../../lib/records'
import {
  CATEGORY_LABELS,
  CORRECTION_REASON_LABELS,
  formatOdometer,
  formatServiceDate,
  type CorrectionReason,
} from '../../lib/timeline'
import { useDocumentTitle } from '../../lib/useDocumentTitle'
import type { FieldErrors } from '../../lib/validation'
import { parseVin } from '../../lib/vin'
import { useWorkCodes } from '../../lib/workCodes'
import { AwaitingApproval, OrganizationLine, OrganizationPicker, ResultsView, SavedNotice } from './NewRecordPage'
import { ltr } from '../../i18n/core'
import { useT } from '../../i18n/context'
import { LtrText } from '../../i18n/LtrText'

/** /workshop/corrections: staff find their organization's records for a VIN and append a correction. */
export function CorrectRecordPage() {
  const t = useT()
  useDocumentTitle(t('correct.title'))
  const { user } = useAuth()
  const organizations = user ? submittingOrganizations(user) : []

  return (
    <section className="mx-auto flex w-full max-w-4xl flex-col gap-6">
      <PageHeader title={t('correct.title')} description={t('correct.intro')}
        meta={organizations.length === 1 ? <OrganizationLine name={organizations[0].organization_name} /> : undefined} />
      {organizations.length > 0 ? <Corrections organizations={organizations} /> : <AwaitingApproval />}
    </section>
  )
}

function Corrections({ organizations }: { organizations: Membership[] }) {
  const { label } = useWorkCodes()
  const t = useT()
  const [organizationId, setOrganizationId] = useState(organizations.length === 1 ? organizations[0].organization_id : '')
  const [vinInput, setVinInput] = useState('')
  const [searchError, setSearchError] = useState<string>()
  const [found, setFound] = useState<{ vin: string; records: OrgRecord[] }>()
  const [editing, setEditing] = useState<OrgRecord>()
  const [saved, setSaved] = useState<OrgRecord>()
  // Each row's Correct button, so Cancel can return the focus to the one that opened the form.
  const correctButtons = useRef(new Map<string, HTMLButtonElement>())

  function cancelEditing() {
    const id = editing?.id
    setEditing(undefined)
    if (id) correctButtons.current.get(id)?.focus()
  }

  function correctButton(r: OrgRecord, { size, className }: { size?: 'sm'; className?: string } = {}) {
    return (
      <Button variant="secondary" size={size} icon="edit" aria-label={t('correct.correctThe', { date: formatServiceDate(r.service_date) })}
        ref={(button) => {
          if (button) correctButtons.current.set(r.id, button)
          else correctButtons.current.delete(r.id)
        }}
        onClick={() => { setSaved(undefined); setEditing(r) }} className={className}>
        {t('correct.correct')}
      </Button>
    )
  }

  function badges(r: OrgRecord) {
    return (
      <>
        {r.correction_reason ? <Badge variant="info" dot>{t('correct.correctionBadge', { reason: CORRECTION_REASON_LABELS[r.correction_reason] })}</Badge> : null}
        {r.is_mileage_flagged ? <Badge variant="warning" dot className="whitespace-nowrap">{t('correct.mileageWarning')}</Badge> : null}
        {r.corrected_by_id ? <Badge dot>{t('correct.corrected')}</Badge> : null}
      </>
    )
  }

  async function load(vin: string, organization = organizationId) {
    setFound({ vin, records: await http.get<OrgRecord[]>(`/organizations/${organization}/records?vin=${vin}`) })
  }

  async function onSearch(event: FormEvent) {
    event.preventDefault()
    setSaved(undefined)
    setEditing(undefined)
    const vin = parseVin(vinInput)
    if (!organizationId) return setSearchError(t('record.chooseOrg'))
    if (!vin.ok) return setSearchError(vin.error)
    setSearchError(undefined)
    try {
      await load(vin.vin)
    } catch (failure) {
      setSearchError(errorMessage(failure))
    }
  }

  async function onSaved(correction: OrgRecord) {
    setEditing(undefined)
    setSaved(correction)
    await load(correction.vin).catch(() => undefined) // the list refreshes; the success notice stays either way
  }

  return (
    <>
      <form role="search" aria-label={t('correct.find')} noValidate onSubmit={onSearch}
        className="flex flex-col gap-4 rounded-card border border-ink-200 bg-white p-4 sm:p-5">
        <OrganizationPicker organizations={organizations} value={organizationId}
          onChange={(id) => { setOrganizationId(id); setFound(undefined) }} className="sm:max-w-sm" />
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
          <TextField label={t('vin.label')} required hint={t('record.vinHint')} dir="ltr"
            autoComplete="off" spellCheck={false} maxLength={40} value={vinInput} error={searchError}
            onChange={(event) => setVinInput(event.target.value)} className="min-w-0 flex-1 sm:max-w-md" />
          {/* Lined up with the input under its label (label 20px + 6px gap). */}
          <Button type="submit" icon="search" className="self-start sm:mt-6.5">{t('correct.find')}</Button>
        </div>
      </form>

      {saved ? <SavedNotice record={saved} message={t('correct.saved')} onDismiss={() => setSaved(undefined)} /> : null}

      {editing ? (
        <CorrectionForm organizationId={organizationId} original={editing} onCancel={cancelEditing} onSaved={onSaved} />
      ) : null}

      {found ? (
        <div className="flex flex-col gap-4">
          <h2 className="flex flex-wrap items-center gap-x-3 gap-y-2">
            {t('correct.recordsFor')} <VinPlate vin={found.vin} />
          </h2>
          {found.records.length === 0 ? (
            <div className="rounded-card border border-ink-200 bg-white">
              <EmptyState headingLevel={3} icon="records" title={t('correct.none')} />
            </div>
          ) : (
            <ResultsView
              table={() => (
                <Table<OrgRecord>
                  caption={t('correct.caption', { vin: ltr(found.vin) })}
                  rows={found.records}
                  rowKey={(record) => record.id}
                  columns={[
                    {
                      key: 'date', header: t('correct.date'),
                      render: (r) => <time dateTime={r.service_date} className="whitespace-nowrap">{formatServiceDate(r.service_date)}</time>,
                    },
                    { key: 'category', header: t('correct.category'), render: (r) => CATEGORY_LABELS[r.category] },
                    { key: 'work', header: t('correct.workDone'), render: (r) => r.work_codes.map(label).join(t('list.separator')) },
                    {
                      key: 'odometer', header: t('correct.odometer'), numeric: true,
                      render: (r) => <LtrText className="font-medium text-ink-900">{formatOdometer(r.odometer_km)}</LtrText>,
                    },
                    {
                      key: 'state', header: t('correct.status'),
                      render: (r) => <div className="flex flex-wrap items-center gap-1.5">{badges(r)}</div>,
                    },
                    {
                      key: 'action', header: <span className="sr-only">{t('ui.actions')}</span>, className: 'w-px',
                      render: (r) => (r.corrected_by_id ? null : (
                        <div className="flex justify-end">{correctButton(r, { size: 'sm', className: 'max-sm:h-10' })}</div>
                      )),
                    },
                  ]}
                />
              )}
              list={() => (
                <ul aria-label={t('correct.caption', { vin: ltr(found.vin) })} className="flex flex-col gap-3">
                  {found.records.map((r) => (
                    <li key={r.id} className="flex flex-col gap-3 rounded-card border border-ink-200 bg-white p-4">
                      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
                        <div className="min-w-0">
                          <time dateTime={r.service_date} className="block font-semibold text-ink-900">{formatServiceDate(r.service_date)}</time>
                          <p className="text-sm text-ink-600">{CATEGORY_LABELS[r.category]}</p>
                        </div>
                        <LtrText className="font-semibold text-ink-900 tabular-nums">{formatOdometer(r.odometer_km)}</LtrText>
                      </div>
                      <p className="text-sm text-ink-800">{r.work_codes.map(label).join(t('list.separator'))}</p>
                      {r.correction_reason || r.is_mileage_flagged || r.corrected_by_id ? (
                        <div className="flex flex-wrap items-center gap-1.5">{badges(r)}</div>
                      ) : null}
                      {r.corrected_by_id ? null : correctButton(r, { className: 'w-full sm:w-auto sm:self-start' })}
                    </li>
                  ))}
                </ul>
              )}
            />
          )}
        </div>
      ) : null}
    </>
  )
}

/** The record being corrected, as it stands: what the form starts from. */
function OriginalSummary({ record }: { record: OrgRecord }) {
  const t = useT()
  return (
    <div className="rounded-control border border-ink-200 bg-ink-50 p-4">
      <p className="text-sm font-semibold text-ink-800">{t('correct.original')}</p>
      <dl className="mt-3 grid gap-x-6 gap-y-4 sm:grid-cols-[auto_auto_auto_1fr] sm:items-start">
        <div>
          <dt className="text-xs text-ink-600">{t('search.vinShort')}</dt>
          <dd className="mt-1"><VinPlate vin={record.vin} size="sm" /></dd>
        </div>
        <div>
          <dt className="text-xs text-ink-600">{t('correct.date')}</dt>
          <dd className="mt-1 text-sm font-medium text-ink-900">
            <time dateTime={record.service_date}>{formatServiceDate(record.service_date)}</time>
          </dd>
        </div>
        <div>
          <dt className="text-xs text-ink-600">{t('correct.category')}</dt>
          <dd className="mt-1 text-sm font-medium text-ink-900">{CATEGORY_LABELS[record.category]}</dd>
        </div>
        <div>
          <dt className="text-xs text-ink-600">{t('correct.odometer')}</dt>
          <dd className="mt-1"><OdometerReadout km={record.odometer_km} size="sm" /></dd>
        </div>
      </dl>
    </div>
  )
}

function CorrectionForm({ organizationId, original, onCancel, onSaved }: {
  organizationId: string; original: OrgRecord; onCancel: () => void; onSaved: (correction: OrgRecord) => void
}) {
  const { ref: formRef, focusInvalid } = useFocusFirstInvalid()
  const t = useT()
  const [reason, setReason] = useState('')
  const [fields, setFields] = useState(() => recordToFields(original))
  const [errors, setErrors] = useState<FieldErrors<RecordField | 'notes' | 'reason'>>({})
  const [alert, setAlert] = useState<string>()
  const [busy, setBusy] = useState(false)
  const today = uaeToday()
  const headingId = useId()
  const headingRef = useRef<HTMLHeadingElement>(null)

  // The form opens above the list, out of view of the Correct button that opened it: take the focus there and
  // bring its top into view, so keyboard and screen-reader users land on it too.
  useEffect(() => {
    const heading = headingRef.current
    if (!heading) return
    heading.focus({ preventScroll: true })
    heading.scrollIntoView?.({ block: 'start' })
  }, [original.id])

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    setAlert(undefined)
    const clientErrors = { ...validateRecordFields(fields, today), ...(reason ? {} : { reason: t('correct.chooseReason') }) }
    setErrors(clientErrors)
    focusInvalid()
    if (Object.keys(clientErrors).length > 0) return

    const body: CorrectionSubmission = { correction_reason: reason as CorrectionReason, ...recordFieldsBody(fields) }
    setBusy(true)
    try {
      onSaved(await http.post<OrgRecord>(`/organizations/${organizationId}/records/${original.id}/corrections`, body))
    } catch (failure) {
      const fieldErrors = recordFieldErrors(failure)
      setErrors(fieldErrors)
      focusInvalid()
      if (Object.keys(fieldErrors).length === 0) setAlert(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card aria-labelledby={headingId}>
      {/* Card's own title, with a heading that can take the focus. scroll-mt clears the sticky top bar. */}
      <div className="mb-5">
        <h2 id={headingId} ref={headingRef} tabIndex={-1} className="scroll-mt-24 text-lg leading-7 outline-none">
          {t('correct.correctThe', { date: formatServiceDate(original.service_date) })}
        </h2>
        <p className="mt-1 text-sm text-ink-600">{t('correct.startsWith', { km: ltr(formatOdometer(original.odometer_km)) })}</p>
      </div>
      <OriginalSummary record={original} />
      <form ref={formRef} noValidate onSubmit={onSubmit} className="mt-6">
        {alert ? <div className="mb-6"><FormAlert message={alert} /></div> : null}
        <div className="divide-y divide-ink-100">
          <div className="pb-6">
            <Select label={t('correct.whatFix')} required placeholder={t('correct.choose')} value={reason} error={errors.reason}
              className="sm:max-w-sm"
              options={(Object.keys(CORRECTION_REASON_LABELS) as CorrectionReason[]).map((value) => ({ value, label: CORRECTION_REASON_LABELS[value] }))}
              onChange={(event) => setReason(event.target.value)} />
          </div>
          <RecordFieldset value={fields} onChange={setFields} errors={errors} today={today} headingLevel={3} />
        </div>
        <div className="mt-6 flex flex-wrap items-center justify-end gap-3 border-t border-ink-100 pt-5">
          <Button variant="ghost" onClick={onCancel}>{t('ui.cancel')}</Button>
          <Button type="submit" loading={busy}>{t('correct.save')}</Button>
        </div>
      </form>
    </Card>
  )
}
