import { useEffect, useId, useRef, useState, type ChangeEvent, type FormEvent, type RefObject } from 'react'
import { Link } from 'react-router-dom'

import { useAuth, type Membership } from '../../auth/auth-context'
import { Alert, Badge, Button, Card, Checkbox, Field, Modal, Spinner, Table, type TableColumn } from '../../components/ui'
import { cx } from '../../components/ui/cx'
import { errorMessage } from '../../lib/api'
import { saveBlob } from '../../lib/download'
import {
  FIELD_LABELS,
  MAX_IMPORT_ROWS,
  OPTIONAL_COLUMNS,
  REQUIRED_COLUMNS,
  TEMPLATE_FILENAME,
  checkImport,
  checkImportFile,
  csvTemplate,
  describeImportError,
  rejectedImportReport,
  runImport,
  type ImportReport,
  type ImportResult,
  type ImportRowReport,
} from '../../lib/recordImport'
import { submittingOrganizations } from '../../lib/records'
import { CATEGORY_LABELS, formatOdometer, formatTableDate } from '../../lib/timeline'
import { useDocumentTitle } from '../../lib/useDocumentTitle'
import { useWorkCodes, type WorkCode } from '../../lib/workCodes'
import { AwaitingApproval, OrganizationPicker } from './NewRecordPage'
import { formatNumber, t } from '../../i18n/core'
import { useLanguage, useT } from '../../i18n/context'
import { rich } from '../../i18n/rich'
import { workCodeLabel } from '../../lib/workCodes'

/** /workshop/records/import: entity staff and admins add many records at once from a CSV or JSON file (AG-07). */
export function ImportRecordsPage() {
  const t = useT()
  useDocumentTitle(t('importPage.title'))
  const { user } = useAuth()
  const organizations = user ? submittingOrganizations(user) : []

  return (
    <section className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1>{t('importPage.title')}</h1>
        <p className="text-ink-600">
          {t('importPage.intro')}
        </p>
      </header>
      {organizations.length > 0 ? <Importer organizations={organizations} /> : <AwaitingApproval />}
    </section>
  )
}

const count = { format: (n: number) => formatNumber(n) }

/** "1 record", "12 records" (Arabic has six plural forms). */
function records(n: number): string {
  return t('importPage.records', { count: n })
}

function rows(n: number): string {
  return t('importPage.rows', { count: n })
}

type Failure = { title: string; message: string }

function Importer({ organizations }: { organizations: Membership[] }) {
  const { codes, error: codesError, label } = useWorkCodes()
  useLanguage() // texts below come from t(); re-render on a switch
  const [organizationId, setOrganizationId] = useState(organizations.length === 1 ? organizations[0].organization_id : '')
  const [organizationError, setOrganizationError] = useState<string>()
  const [file, setFile] = useState<File>()
  const [fileError, setFileError] = useState<string>()
  const [inputKey, setInputKey] = useState(0) // a new key empties the file input
  const fileInputRef = useRef<HTMLInputElement>(null)
  const focusFileInput = useRef(false)
  const [checking, setChecking] = useState(false)
  // The report of the last check, with the organisation it was made for: an import goes to that one.
  const [checked, setChecked] = useState<{ report: ImportReport; organizationId: string }>()
  const report = checked?.report
  // Bumped whenever the outcome is cleared, so the answer of an outdated check is dropped.
  const checkSeq = useRef(0)
  // Set when a real import was refused: the report then explains why nothing was imported.
  const [rejection, setRejection] = useState<string>()
  const [failure, setFailure] = useState<Failure>()
  const [confirming, setConfirming] = useState(false)
  const [importing, setImporting] = useState(false)
  const [imported, setImported] = useState<{ result: ImportResult; organizationId: string }>()
  const outcomeRef = useRef<HTMLDivElement>(null)

  // Move focus to the outcome of a check or an import, so keyboard and screen-reader users land on it.
  useEffect(() => {
    if (report || imported) outcomeRef.current?.focus()
  }, [report, imported])

  // After "Choose another file" the focused button is gone: continue at the new, empty file input.
  useEffect(() => {
    if (!focusFileInput.current) return
    focusFileInput.current = false
    fileInputRef.current?.focus()
  }, [inputKey])

  function clearOutcome() {
    checkSeq.current += 1
    setChecked(undefined)
    setRejection(undefined)
    setFailure(undefined)
    setImported(undefined)
  }

  function chooseOrganization(id: string) {
    setOrganizationId(id)
    setOrganizationError(undefined)
    clearOutcome() // "already recorded" depends on the organisation
  }

  function chooseFile(event: ChangeEvent<HTMLInputElement>) {
    const chosen = event.target.files?.[0]
    clearOutcome()
    setFile(chosen)
    const check = chosen ? checkImportFile(chosen) : undefined
    setFileError(check && !check.ok ? check.error : undefined)
  }

  function reset() {
    clearOutcome()
    setFile(undefined)
    setFileError(undefined)
    setInputKey((key) => key + 1)
  }

  async function onCheck(event: FormEvent) {
    event.preventDefault()
    clearOutcome()
    const check = checkImportFile(file)
    setFileError(check.ok ? undefined : check.error)
    setOrganizationError(organizationId ? undefined : t('record.chooseOrg'))
    if (!check.ok || !file || !organizationId) return
    const seq = checkSeq.current
    setChecking(true)
    try {
      const result = await checkImport(organizationId, file, check.format)
      if (seq === checkSeq.current) setChecked({ report: result, organizationId })
    } catch (error) {
      if (seq === checkSeq.current) setFailure(describeImportError(error, t('importPage.checkFailed')))
    } finally {
      setChecking(false)
    }
  }

  async function onImport() {
    if (!file || !checked) return
    const target = checked.organizationId
    setImporting(true)
    try {
      const result = await runImport(target, file, checked.report.format)
      reset()
      setImported({ result, organizationId: target })
    } catch (error) {
      const refused = rejectedImportReport(error)
      if (refused) {
        setChecked({ report: refused, organizationId: target })
        setRejection(errorMessage(error))
      } else {
        setChecked(undefined)
        setFailure(describeImportError(error, t('importPage.nothingImported')))
      }
    } finally {
      setImporting(false)
      setConfirming(false)
    }
  }

  function downloadTemplate() {
    if (codes) saveBlob(new Blob([csvTemplate(codes)], { type: 'text/csv;charset=utf-8' }), TEMPLATE_FILENAME)
  }

  const checkedName = organizations.find((m) => m.organization_id === checked?.organizationId)?.organization_name
  const searchLink = (id: string) => {
    const params = new URLSearchParams({ sort: 'created_at' })
    if (organizations.length > 1) params.set('org', id)
    return `/workshop/records?${params}`
  }

  return (
    <>
      <Instructions codes={codes} codesError={codesError} onTemplate={downloadTemplate} />

      <Card title={t('importPage.checkTitle')}>
        <form noValidate onSubmit={onCheck} className="flex flex-col gap-5">
          <OrganizationPicker organizations={organizations} value={organizationId} onChange={chooseOrganization}
            error={organizationError} disabled={checking || importing} />
          <FileInput key={inputKey} inputRef={fileInputRef} error={fileError} disabled={checking || importing}
            onChange={chooseFile} />
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" loading={checking} disabled={importing} className="self-start">{t('importPage.check')}</Button>
            {checking ? <p className="text-sm text-ink-600">{t('importPage.checking')}</p> : null}
          </div>
        </form>
      </Card>

      {failure ? <Alert variant="danger" title={failure.title}>{failure.message}</Alert> : null}

      <div ref={outcomeRef} tabIndex={-1} className="flex flex-col gap-6 outline-none">
        {imported ? (
          <Alert variant="success" title={t('importPage.imported', { records: records(imported.result.imported), flagged: imported.result.flagged })}
            onDismiss={() => setImported(undefined)}>
            {imported.result.flagged > 0
              ? t('importPage.flaggedNote')
              : null}
            <Link to={searchLink(imported.organizationId)} className="font-medium underline">{t('importPage.viewNewest')}</Link>
          </Alert>
        ) : null}
        {report ? (
          <ReportView report={report} rejection={rejection} label={label}
            onImport={() => setConfirming(true)} onReset={() => { focusFileInput.current = true; reset() }}
            busy={importing} />
        ) : null}
      </div>

      {report ? (
        <Modal open={confirming} title={t('importPage.confirmTitle', { records: records(report.valid_rows) })} onClose={() => !importing && setConfirming(false)}
          footer={
            <>
              <Button variant="secondary" disabled={importing} onClick={() => setConfirming(false)}>{t('ui.cancel')}</Button>
              <Button loading={importing} onClick={() => void onImport()}>{t('importPage.importN', { records: records(report.valid_rows) })}</Button>
            </>
          }>
          <div className="flex flex-col gap-3 text-sm text-ink-700">
            <p>
              {t('importPage.willAdd', { records: records(report.valid_rows) })}
              {checkedName ? rich(t('importPage.forOrg'), { org: <span className="font-semibold text-ink-900">{checkedName}</span> }) : null}.
            </p>
            {report.flagged_rows > 0 ? (
              <p>{t('importPage.willFlag', { records: records(report.flagged_rows) })}</p>
            ) : null}
            <p>{t('importPage.permanent')}</p>
          </div>
        </Modal>
      ) : null}
    </>
  )
}

function Code({ children }: { children: string }) {
  return <code dir="ltr" className="rounded bg-ink-100 px-1 font-mono text-[0.9em] text-ink-900">{children}</code>
}

function Instructions({ codes, codesError, onTemplate }: {
  codes?: WorkCode[]
  codesError?: string
  onTemplate: () => void
}) {
  const t = useT()
  const { language } = useLanguage()
  const columns = (names: readonly string[]) =>
    names.map((name, index) => <span key={name}>{index > 0 ? t('list.separator') : null}<Code>{name}</Code></span>)
  return (
    <Card title={t('importPage.prepare')}>
      <div className="flex flex-col gap-4 text-sm text-ink-700">
        <ul className="flex list-disc flex-col gap-2 ps-5">
          <li>{rich(t('importPage.ruleColumns'), { required: columns(REQUIRED_COLUMNS), optional: columns(OPTIONAL_COLUMNS) })}</li>
          <li>{rich(t('importPage.ruleDate'), { col: <Code>service_date</Code> })}</li>
          <li>{rich(t('importPage.ruleKm'), { col: <Code>odometer_km</Code> })}</li>
          <li>{rich(t('importPage.ruleCategory'), { col: <Code>category</Code> })}</li>
          <li>{rich(t('importPage.ruleCodes'), { col: <Code>work_codes</Code>, example: <Code>OIL_CHANGE;AC_SERVICE</Code> })}</li>
          <li>{rich(t('importPage.ruleJson'), { col: <Code>work_codes</Code> })}</li>
          <li>{t('importPage.ruleSize', { rows: count.format(MAX_IMPORT_ROWS) })}</li>
          <li>
            <strong className="font-semibold text-ink-900">{t('importPage.allOrNothing')}</strong>{t('importPage.allOrNothingBody')}
          </li>
        </ul>
        <div>
          <Button variant="secondary" icon="document" disabled={!codes} onClick={onTemplate}>{t('importPage.template')}</Button>
        </div>
        {codesError ? <Alert variant="danger" title={t('importPage.codesFailed')}>{codesError}</Alert> : null}
        <details className="rounded-control border border-ink-200">
          <summary className="cursor-pointer px-3 py-2 font-medium text-ink-800">
            {codes ? t('importPage.codesCount', { count: codes.length }) : t('importPage.codes')}
          </summary>
          <div className="px-3 pb-3">
            {codes ? (
              <Table<WorkCode> caption={t('importPage.codesCaption')} rows={codes} rowKey={(code) => code.code}
                columns={[
                  { key: 'code', header: t('importPage.code'), render: (code) => <Code>{code.code}</Code> },
                  { key: 'label', header: t('importPage.workDone'), render: (code) => workCodeLabel(code, language) },
                ]} />
            ) : codesError ? null : (
              <Spinner label={t('importPage.loadingCodes')} />
            )}
          </div>
        </details>
      </div>
    </Card>
  )
}

function FileInput({ inputRef, error, disabled, onChange }: {
  inputRef: RefObject<HTMLInputElement | null>
  error?: string
  disabled: boolean
  onChange: (event: ChangeEvent<HTMLInputElement>) => void
}) {
  const t = useT()
  return (
    <Field label={t('importPage.file')} required error={error} hint={t('importPage.fileHint')}>
      {(a11y) => (
        <input {...a11y} ref={inputRef} type="file" accept=".csv,.json,text/csv,application/json" disabled={disabled} onChange={onChange}
          className={cx(
            'block w-full rounded-control border bg-white text-sm text-ink-700',
            'file:me-3 file:h-10 file:cursor-pointer file:border-0 file:border-e file:border-ink-300 file:bg-ink-100',
            'file:px-4 file:font-medium file:text-ink-800 hover:file:bg-ink-200 disabled:cursor-not-allowed disabled:opacity-60',
            error ? 'border-danger-600' : 'border-ink-300',
          )} />
      )}
    </Field>
  )
}

function ReportView({ report, rejection, label, onImport, onReset, busy }: {
  report: ImportReport
  rejection?: string
  label: (code: string) => string
  onImport: () => void
  onReset: () => void
  busy: boolean
}) {
  const t = useT()
  const [onlyErrors, setOnlyErrors] = useState(false)
  const hintId = useId()
  const hasErrors = report.invalid_rows > 0
  const canImport = !rejection && !hasErrors && report.valid_rows > 0
  const shown = onlyErrors && hasErrors ? report.rows.filter((row) => row.status === 'error') : report.rows

  const columns: TableColumn<ImportRowReport>[] = [
    { key: 'row', header: t('importPage.row'), render: (r) => <bdi dir="ltr">{r.row}</bdi> },
    {
      key: 'status', header: t('importPage.status'),
      render: (r) => (
        <div className="flex flex-wrap gap-1.5">
          {r.status === 'ok' ? <Badge variant="success">{t('importPage.ok')}</Badge> : <Badge variant="danger">{t('importPage.error')}</Badge>}
          {r.will_be_flagged ? <Badge variant="warning" className="whitespace-nowrap">{t('importPage.willBeFlagged')}</Badge> : null}
        </div>
      ),
    },
    { key: 'vin', header: t('importPage.vin'), render: (r) => (r.vin ? <bdi dir="ltr" className="font-mono">{r.vin}</bdi> : '—') },
    {
      key: 'service_date', header: t('importPage.serviceDate'),
      render: (r) => (r.service_date
        ? <time dateTime={r.service_date} className="whitespace-nowrap">{formatTableDate(r.service_date)}</time>
        : '—'),
    },
    {
      key: 'odometer', header: t('importPage.odometer'),
      render: (r) => (r.odometer_km === null ? '—' : <bdi dir="ltr" className="whitespace-nowrap">{formatOdometer(r.odometer_km)}</bdi>),
    },
    { key: 'category', header: t('importPage.category'), render: (r) => (r.category ? CATEGORY_LABELS[r.category] : '—') },
    { key: 'work', header: t('importPage.workDone'), render: (r) => (r.work_codes.length ? r.work_codes.map(label).join(t('list.separator')) : '—') },
    {
      key: 'errors', header: t('importPage.problems'),
      render: (r) => (r.errors.length ? (
        <ul className="flex flex-col gap-1 text-danger-700">
          {r.errors.map((error, index) => (
            <li key={index}>
              <span className="font-semibold">{error.field ? FIELD_LABELS[error.field] : t('importPage.rowProblem')}:</span> {error.message}
            </li>
          ))}
        </ul>
      ) : '—'),
    },
  ]

  return (
    <Card title={rejection ? t('importPage.refused') : t('importPage.results')}>
      <div className="flex flex-col gap-5">
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Summary term={t('importPage.rowsInFile')} value={report.total_rows} />
          <Summary term={t('importPage.ready')} value={report.valid_rows} />
          <Summary term={t('importPage.withErrors')} value={report.invalid_rows} tone={hasErrors ? 'danger' : undefined} />
          <Summary term={t('importPage.willBeFlagged')} value={report.flagged_rows} tone={report.flagged_rows ? 'warning' : undefined} />
        </dl>

        {rejection ? (
          <Alert variant="danger" title={t('importPage.nothingImported')}>
            {t('importPage.refusedBody', { reason: rejection })}
          </Alert>
        ) : hasErrors ? (
          <Alert variant="danger" title={t('importPage.rowsWithErrors', { rows: rows(report.invalid_rows) })}>
            {t('importPage.fixThem')}
          </Alert>
        ) : (
          <Alert variant="success" title={t('importPage.allReady', { rows: rows(report.total_rows) })}>
            {report.flagged_rows > 0
              ? t('importPage.willFlagBecause', { records: records(report.flagged_rows) })
              : t('importPage.noWarnings')}
          </Alert>
        )}

        {report.warnings.length > 0 ? (
          <Alert variant="warning" title={t('importPage.warnings')}>
            <ul className="list-disc ps-5">
              {report.warnings.map((warning) => <li key={warning}>{warning}</li>)}
            </ul>
          </Alert>
        ) : null}

        <div className="flex flex-col gap-3">
          <Checkbox label={t('importPage.onlyErrors')} checked={onlyErrors && hasErrors} disabled={!hasErrors}
            onChange={(event) => setOnlyErrors(event.target.checked)} />
          <p className="text-sm text-ink-500">
            {t('importPage.rowNumbers')}
          </p>
          <Table<ImportRowReport> caption={t('importPage.rowsInFile')} rows={shown} rowKey={(r) => String(r.row)} columns={columns} />
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap gap-3">
            <Button disabled={!canImport || busy} aria-describedby={canImport ? undefined : hintId} onClick={onImport}>
              {t('importPage.importN', { records: records(report.valid_rows) })}
            </Button>
            <Button variant="secondary" disabled={busy} onClick={onReset}>{t('importPage.another')}</Button>
          </div>
          {canImport ? null : (
            <p id={hintId} className="text-sm text-ink-600">
              {report.valid_rows === 0 && !hasErrors ? t('importPage.noRecords') : t('importPage.fixAll')}
            </p>
          )}
        </div>
      </div>
    </Card>
  )
}

function Summary({ term, value, tone }: { term: string; value: number; tone?: 'danger' | 'warning' }) {
  return (
    <div className={cx('rounded-control border px-3 py-2',
      tone === 'danger' ? 'border-danger-200 bg-danger-50' : tone === 'warning' ? 'border-warning-200 bg-warning-50' : 'border-ink-200 bg-ink-50')}>
      <dt className="text-sm text-ink-600">{term}</dt>
      <dd className={cx('text-xl font-semibold', tone === 'danger' ? 'text-danger-700' : tone === 'warning' ? 'text-warning-700' : 'text-ink-900')}>
        {count.format(value)}
      </dd>
    </div>
  )
}
