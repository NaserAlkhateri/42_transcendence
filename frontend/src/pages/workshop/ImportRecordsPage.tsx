import { useEffect, useId, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode, type RefObject } from 'react'
import { Link } from 'react-router-dom'

import { useAuth, type Membership } from '../../auth/auth-context'
import {
  Alert,
  Badge,
  Button,
  Checkbox,
  Field,
  Icon,
  Modal,
  PageHeader,
  Spinner,
  Table,
  type IconName,
  type TableColumn,
} from '../../components/ui'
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
  type ImportRowError,
  type ImportRowReport,
} from '../../lib/recordImport'
import { submittingOrganizations } from '../../lib/records'
import { CATEGORY_LABELS, formatOdometer, formatTableDate } from '../../lib/timeline'
import { useDocumentTitle } from '../../lib/useDocumentTitle'
import { useWorkCodes, type WorkCode } from '../../lib/workCodes'
import { AwaitingApproval, OrganizationLine, OrganizationPicker, ResultsView } from './NewRecordPage'
import { formatNumber, hasMessage, t, type Language } from '../../i18n/core'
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
    <section className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <PageHeader title={t('importPage.title')} description={t('importPage.intro')}
        meta={organizations.length === 1 ? <OrganizationLine name={organizations[0].organization_name} /> : undefined} />
      {organizations.length > 0 ? <Importer organizations={organizations} /> : <AwaitingApproval />}
    </section>
  )
}

const count = { format: (n: number) => formatNumber(n) }

/** "Import 1 record", "Import 12 records" (Arabic has six plural forms). Every record count on this page follows a
 *  verb or a preposition, where Arabic needs the genitive dual: importPage.recordsGen, not importPage.records. */
function recordsAfter(n: number): string {
  return t('importPage.recordsGen', { count: n })
}

function rows(n: number): string {
  return t('importPage.rows', { count: n })
}

function rowsAfter(n: number): string {
  return t('importPage.rowsGen', { count: n })
}

/** Formats and examples inside a translated row problem. Isolated and kept whole: after Arabic letters a date such
 *  as 2026-03-01 would otherwise be drawn back to front (01-03-2026), and a line could break at its hyphens. */
const FORMAT_TOKENS = Object.fromEntries(
  Object.entries({ iso: 'YYYY-MM-DD', dmy: 'DD/MM/YYYY', isoExample: '2026-03-01', dmyExample: '01/03/2026' })
    .map(([name, text]) => [name, <bdi key={name} dir="ltr" className="whitespace-nowrap">{text}</bdi>]),
)

/**
 * A row problem in the page's language. The API writes them in English (shown as sent in English). In another
 * language the error code picks a translated message, keeping the details the English text carries (the unknown
 * work codes, the earlier row); a code without a translation shows the API's text in its own direction.
 */
function rowErrorText(error: ImportRowError, language: Language): ReactNode {
  if (language === 'en') return error.message
  if (error.code === 'invalid_work_code') {
    const unknown = /^Unknown work code: (.+?)\.?$/.exec(error.message)?.[1]
    if (unknown) return rich(t('importPage.rowError.unknownCodes'), { codes: <Code>{unknown}</Code> })
  }
  if (error.code === 'duplicate_in_file') {
    const first = /row (\d+)\.?$/.exec(error.message)?.[1]
    if (first) return t('importPage.rowError.duplicateOf', { row: first })
  }
  const key = `importPage.rowError.${error.code}`
  return hasMessage(key) ? rich(t(key), FORMAT_TOKENS) : <bdi dir="auto">{error.message}</bdi>
}

type Failure = { title: string; message: string }

/** How a step's number marker looks: ready to do, waiting for an earlier step, or finished. */
type StepState = 'ready' | 'pending' | 'done'

/**
 * One step of the import, numbered because it is a real sequence: prepare the file, check it, review and import.
 * The steps sit in an ordered list, so screen readers also hear "1 of 3"; the number marker itself is decorative.
 */
function Step({ number, title, state = 'ready', children }: { number: number; title: string; state?: StepState; children: ReactNode }) {
  const id = useId()
  return (
    <section aria-labelledby={id}
      className={cx('rounded-card border p-5 sm:p-6', state === 'pending' ? 'border-dashed border-ink-300' : 'border-ink-200 bg-white')}>
      <div className="flex items-center gap-3">
        <span aria-hidden="true"
          className={cx(
            'flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-bold tabular-nums',
            state === 'pending' ? 'bg-ink-100 text-ink-600'
              : state === 'done' ? 'bg-success-50 text-success-700 ring-1 ring-inset ring-success-200'
                : 'bg-brand-700 text-white',
          )}>
          {state === 'done' ? <Icon name="check" size={16} /> : number}
        </span>
        <h2 id={id} className="min-w-0 text-lg leading-7">{title}</h2>
      </div>
      {/* Under the title, past the marker (32px + 12px gap), so the content lines up with the heading. */}
      <div className="mt-4 sm:ps-11">{children}</div>
    </section>
  )
}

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
      <ol className="flex flex-col gap-5">
        <li>
          <Step number={1} title={t('importPage.prepare')}>
            <Instructions codes={codes} codesError={codesError} onTemplate={downloadTemplate} />
          </Step>
        </li>

        <li>
          <Step number={2} title={t('importPage.checkTitle')}>
            <form noValidate onSubmit={onCheck} className="flex flex-col gap-5 lg:max-w-2xl">
              <OrganizationPicker organizations={organizations} value={organizationId} onChange={chooseOrganization}
                error={organizationError} disabled={checking || importing} className="sm:max-w-sm" />
              <FileInput key={inputKey} inputRef={fileInputRef} fileName={file?.name} error={fileError} disabled={checking || importing}
                onChange={chooseFile} />
              <div className="flex flex-wrap items-center gap-3">
                <Button type="submit" loading={checking} disabled={importing}>{t('importPage.check')}</Button>
                {checking ? <p className="text-sm text-ink-600">{t('importPage.checking')}</p> : null}
              </div>
            </form>
            {failure ? <Alert variant="danger" title={failure.title} className="mt-5">{failure.message}</Alert> : null}
          </Step>
        </li>

        <li>
          <div ref={outcomeRef} tabIndex={-1} className="rounded-card outline-none">
            {report ? (
              <ReportView report={report} rejection={rejection} label={label}
                onImport={() => setConfirming(true)} onReset={() => { focusFileInput.current = true; reset() }}
                busy={importing} />
            ) : imported ? (
              <Step number={3} title={t('importPage.stepImport')} state="done">
                <Alert variant="success" title={t('importPage.imported', { records: recordsAfter(imported.result.imported), flagged: imported.result.flagged })}
                  onDismiss={() => setImported(undefined)}>
                  {imported.result.flagged > 0
                    ? t('importPage.flaggedNote')
                    : null}
                  <Link to={searchLink(imported.organizationId)} className="font-semibold underline underline-offset-2 hover:text-success-700">
                    {t('importPage.viewNewest')}
                  </Link>
                </Alert>
              </Step>
            ) : (
              <Step number={3} title={t('importPage.stepImport')} state="pending">
                <p className="max-w-[72ch] text-sm text-ink-600">{t('importPage.reviewPending')}</p>
              </Step>
            )}
          </div>
        </li>
      </ol>

      {report ? (
        <Modal open={confirming} title={t('importPage.confirmTitle', { records: recordsAfter(report.valid_rows) })} onClose={() => !importing && setConfirming(false)}
          footer={
            <>
              <Button variant="secondary" disabled={importing} onClick={() => setConfirming(false)}>{t('ui.cancel')}</Button>
              <Button loading={importing} onClick={() => void onImport()}>{t('importPage.importN', { records: recordsAfter(report.valid_rows) })}</Button>
            </>
          }>
          <div className="flex flex-col gap-3 text-sm text-ink-700">
            <p>
              {t('importPage.willAdd', { records: recordsAfter(report.valid_rows) })}
              {checkedName ? rich(t('importPage.forOrg'), { org: <span className="font-semibold text-ink-900">{checkedName}</span> }) : null}.
            </p>
            {report.flagged_rows > 0 ? (
              <p>{t('importPage.willFlag', { records: recordsAfter(report.flagged_rows) })}</p>
            ) : null}
            <p>{t('importPage.permanent')}</p>
          </div>
        </Modal>
      ) : null}
    </>
  )
}

function Code({ children }: { children: string }) {
  return <code dir="ltr" className="rounded bg-ink-100 px-1 py-px font-mono text-[0.9em] text-ink-900">{children}</code>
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
    <div className="flex flex-col gap-5">
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_17rem] lg:gap-8">
        <div className="flex flex-col gap-4">
          <ul className="flex max-w-[72ch] list-disc flex-col gap-2 ps-5 text-sm leading-6 text-ink-700 marker:text-ink-400">
            <li>{rich(t('importPage.ruleColumns'), { required: columns(REQUIRED_COLUMNS), optional: columns(OPTIONAL_COLUMNS) })}</li>
            <li>{rich(t('importPage.ruleDate'), { col: <Code>service_date</Code> })}</li>
            <li>{rich(t('importPage.ruleKm'), { col: <Code>odometer_km</Code> })}</li>
            <li>{rich(t('importPage.ruleCategory'), { col: <Code>category</Code> })}</li>
            <li>{rich(t('importPage.ruleCodes'), { col: <Code>work_codes</Code>, example: <Code>OIL_CHANGE;AC_SERVICE</Code> })}</li>
            <li>{rich(t('importPage.ruleJson'), { col: <Code>work_codes</Code> })}</li>
            <li>{t('importPage.ruleSize', { rows: count.format(MAX_IMPORT_ROWS) })}</li>
          </ul>
          <p className="flex max-w-[72ch] items-start gap-2.5 rounded-control border border-info-200 bg-info-50 px-3.5 py-2.5 text-sm leading-6 text-info-700">
            <Icon name="info" size={18} className="mt-0.5 shrink-0" />
            <span>
              <strong className="font-semibold">{t('importPage.allOrNothing')}</strong>{t('importPage.allOrNothingBody')}
            </span>
          </p>
        </div>
        <div className="flex flex-col items-start gap-1.5 self-start rounded-control border border-ink-200 bg-ink-50 p-4">
          <p className="text-sm font-semibold text-ink-900">{t('importPage.templateTitle')}</p>
          <p className="text-sm text-ink-600">{t('importPage.templateBody')}</p>
          <Button variant="secondary" icon="download" disabled={!codes} onClick={onTemplate} className="mt-2.5">{t('importPage.template')}</Button>
        </div>
      </div>
      {codesError ? <Alert variant="danger" title={t('importPage.codesFailed')}>{codesError}</Alert> : null}
      <details className="group rounded-control border border-ink-200">
        <summary className="flex min-h-10 cursor-pointer list-none items-center gap-2 rounded-control px-3 py-2 text-sm font-semibold text-ink-800 hover:bg-ink-50 [&::-webkit-details-marker]:hidden">
          <Icon name="chevronDown" size={16} className="shrink-0 text-ink-500 transition-transform group-open:rotate-180" />
          {codes ? t('importPage.codesCount', { count: codes.length }) : t('importPage.codes')}
        </summary>
        <div className="border-t border-ink-200 p-3">
          {codes ? (
            <Table<WorkCode> caption={t('importPage.codesCaption')} rows={codes} rowKey={(code) => code.code}
              columns={[
                { key: 'code', header: t('importPage.code'), render: (code) => <Code>{code.code}</Code> },
                { key: 'label', header: t('importPage.workDone'), render: (code) => workCodeLabel(code, language) },
              ]} />
          ) : codesError ? null : (
            <Spinner label={t('importPage.loadingCodes')} className="text-ink-600" />
          )}
        </div>
      </details>
    </div>
  )
}

/**
 * The file picker. The browser draws a file input's button and "No file chosen" in its own language, so the input
 * itself is visually hidden (still focusable and named by the field label) and the page draws the same control in
 * the page's language: a label that opens the picker, styled as a button, and the chosen file's name.
 */
function FileInput({ inputRef, fileName, error, disabled, onChange }: {
  inputRef: RefObject<HTMLInputElement | null>
  fileName?: string
  error?: string
  disabled: boolean
  onChange: (event: ChangeEvent<HTMLInputElement>) => void
}) {
  const t = useT()
  return (
    <Field label={t('importPage.file')} required error={error} hint={t('importPage.fileHint')}>
      {(a11y) => (
        <>
          <input {...a11y} ref={inputRef} type="file" accept=".csv,.json,text/csv,application/json" disabled={disabled} onChange={onChange}
            className="peer sr-only" />
          {/* The whole box opens the picker. Its text is hidden from screen readers: the input keeps the field label
              as its name and announces the chosen file itself. It shows the input's keyboard focus. */}
          <label htmlFor={a11y.id}
            className={cx(
              'group flex h-10 min-w-0 cursor-pointer items-stretch overflow-hidden rounded-control border bg-white text-sm transition-colors',
              'peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand-600',
              'peer-disabled:cursor-not-allowed peer-disabled:opacity-60',
              error ? 'border-danger-600' : 'border-ink-400 hover:border-ink-600',
            )}>
            <span aria-hidden="true"
              className="flex shrink-0 items-center gap-2 border-e border-ink-300 bg-ink-100 px-4 font-semibold text-ink-800 transition-colors group-hover:bg-ink-200">
              <Icon name="upload" size={16} />
              {t('importPage.chooseFile')}
            </span>
            <span aria-hidden="true" className={cx('flex min-w-0 items-center px-3', fileName ? 'font-medium text-ink-900' : 'text-ink-600')}>
              <span className="truncate">{fileName ? <bdi>{fileName}</bdi> : t('importPage.noFile')}</span>
            </span>
          </label>
        </>
      )}
    </Field>
  )
}

/** The edge colour of a result row: red for a row with errors, amber for one that will carry a mileage warning,
 *  green for a clean row. The status badges say the same in words. */
function rowTone(row: ImportRowReport): string {
  if (row.status === 'error') return 'bg-danger-600'
  return row.will_be_flagged ? 'bg-warning-700' : 'bg-success-700'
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
  const { language } = useLanguage()
  const [onlyErrors, setOnlyErrors] = useState(false)
  const hintId = useId()
  const hasErrors = report.invalid_rows > 0
  const canImport = !rejection && !hasErrors && report.valid_rows > 0
  const shown = onlyErrors && hasErrors ? report.rows.filter((row) => row.status === 'error') : report.rows
  const none = '—'

  const statusBadges = (r: ImportRowReport) => (
    <>
      {r.status === 'ok' ? <Badge variant="success" dot>{t('importPage.ok')}</Badge> : <Badge variant="danger" dot>{t('importPage.error')}</Badge>}
      {r.will_be_flagged ? <Badge variant="warning" dot className="whitespace-nowrap">{t('importPage.willBeFlagged')}</Badge> : null}
    </>
  )
  const vin = (r: ImportRowReport) => (r.vin
    ? <bdi dir="ltr" className="whitespace-nowrap font-mono text-[0.8125rem] font-medium tracking-wide text-ink-900">{r.vin}</bdi>
    : none)
  const serviceDate = (r: ImportRowReport) => (r.service_date
    ? <time dateTime={r.service_date} className="whitespace-nowrap">{formatTableDate(r.service_date)}</time>
    : none)
  const odometer = (r: ImportRowReport) => (r.odometer_km === null ? none : <bdi dir="ltr">{formatOdometer(r.odometer_km)}</bdi>)
  const work = (r: ImportRowReport) => (
    <>
      <span className="block text-ink-900">{r.work_codes.length ? r.work_codes.map(label).join(t('list.separator')) : none}</span>
      {r.category ? <span className="block text-xs text-ink-600">{CATEGORY_LABELS[r.category]}</span> : null}
    </>
  )
  const problems = (r: ImportRowReport) => (
    <ul className="flex flex-col gap-1 text-danger-700">
      {r.errors.map((error, index) => (
        <li key={index}>
          <span className="font-semibold">{error.field ? FIELD_LABELS[error.field] : t('importPage.rowProblem')}:</span> {rowErrorText(error, language)}
        </li>
      ))}
    </ul>
  )

  // Eight columns in a card: a little less room around each cell keeps the problems column in view on a laptop.
  const dense = '!px-3'
  const columns: TableColumn<ImportRowReport>[] = [
    {
      key: 'row', header: t('importPage.row'), className: cx(dense, 'relative w-px'),
      render: (r) => (
        <>
          <span aria-hidden="true" className={cx('absolute inset-y-0 start-0 w-[3px]', rowTone(r))} />
          <bdi dir="ltr" className="font-medium text-ink-900">{r.row}</bdi>
        </>
      ),
    },
    {
      key: 'status', header: t('importPage.status'), className: dense,
      render: (r) => <div className="flex flex-col items-start gap-1">{statusBadges(r)}</div>,
    },
    { key: 'vin', header: t('importPage.vin'), className: dense, render: vin },
    { key: 'service_date', header: t('importPage.serviceDate'), className: cx(dense, 'whitespace-nowrap'), render: serviceDate },
    { key: 'odometer', header: t('importPage.odometer'), numeric: true, className: dense, render: odometer },
    // The work and, under it, the category: one column, as in the search results.
    { key: 'work', header: t('importPage.workDone'), className: cx(dense, 'min-w-36'), render: work },
    { key: 'errors', header: t('importPage.problems'), className: cx(dense, 'min-w-56'), render: (r) => (r.errors.length ? problems(r) : none) },
  ]

  // Below lg each row is a card: its number and status first, then the values, then what to fix.
  const list = () => (
    <ul aria-label={t('importPage.rowsInFile')} className="flex flex-col gap-3">
      {shown.map((r) => (
        <li key={r.row} className="relative overflow-hidden rounded-control border border-ink-200 bg-white p-4 ps-5">
          <span aria-hidden="true" className={cx('absolute inset-y-0 start-0 w-1', rowTone(r))} />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold text-ink-900">{t('importPage.rowN', { row: r.row })}</p>
            <div className="flex flex-wrap gap-1.5">{statusBadges(r)}</div>
          </div>
          <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-4">
            <div className="col-span-2">
              <dt className="text-xs text-ink-600">{t('importPage.vin')}</dt>
              <dd className="mt-0.5">{vin(r)}</dd>
            </div>
            <div>
              <dt className="text-xs text-ink-600">{t('importPage.serviceDate')}</dt>
              <dd className="mt-0.5 text-ink-900">{serviceDate(r)}</dd>
            </div>
            <div>
              <dt className="text-xs text-ink-600">{t('importPage.odometer')}</dt>
              <dd className="mt-0.5 font-medium text-ink-900 tabular-nums">{odometer(r)}</dd>
            </div>
            <div className="col-span-2 sm:col-span-4">
              <dt className="text-xs text-ink-600">{t('importPage.workDone')}</dt>
              <dd className="mt-0.5">{work(r)}</dd>
            </div>
          </dl>
          {r.errors.length ? (
            <div className="mt-3 rounded-control bg-danger-50 px-3 py-2.5 text-sm">
              <p className="mb-1 font-semibold text-danger-700">{t('importPage.problems')}</p>
              {problems(r)}
            </div>
          ) : null}
        </li>
      ))}
    </ul>
  )

  return (
    <Step number={3} title={rejection ? t('importPage.refused') : t('importPage.results')}>
      <div className="flex flex-col gap-5">
        <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Summary term={t('importPage.rowsInFile')} value={report.total_rows} icon="document" />
          <Summary term={t('importPage.ready')} value={report.valid_rows} icon="check" tone={report.valid_rows ? 'brand' : undefined} />
          <Summary term={t('importPage.withErrors')} value={report.invalid_rows} icon="alert" tone={hasErrors ? 'danger' : undefined} />
          <Summary term={t('importPage.willBeFlagged')} value={report.flagged_rows} icon="flag" tone={report.flagged_rows ? 'warning' : undefined} />
        </dl>

        {rejection ? (
          <Alert variant="danger" title={t('importPage.nothingImported')}>
            {t('importPage.refusedBody', { reason: rejection })}
          </Alert>
        ) : hasErrors ? (
          <Alert variant="danger" title={t('importPage.rowsWithErrors', { rows: rowsAfter(report.invalid_rows) })}>
            {t('importPage.fixThem')}
          </Alert>
        ) : (
          <Alert variant="success" title={t('importPage.allReady', { rows: rows(report.total_rows) })}>
            {report.flagged_rows > 0
              ? t('importPage.willFlagBecause', { records: recordsAfter(report.flagged_rows) })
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
          <div className="flex flex-col gap-1.5">
            <Checkbox label={t('importPage.onlyErrors')} checked={onlyErrors && hasErrors} disabled={!hasErrors}
              onChange={(event) => setOnlyErrors(event.target.checked)} />
            <p className="max-w-[72ch] text-sm text-ink-600">
              {t('importPage.rowNumbers')}
            </p>
          </div>
          <ResultsView list={list}
            table={() => <Table<ImportRowReport> caption={t('importPage.rowsInFile')} rows={shown} rowKey={(r) => String(r.row)} columns={columns} />} />
        </div>

        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-ink-100 pt-5">
          {canImport ? null : (
            <p id={hintId} className="me-auto text-sm text-ink-600">
              {report.valid_rows === 0 && !hasErrors ? t('importPage.noRecords') : t('importPage.fixAll')}
            </p>
          )}
          <Button variant="secondary" disabled={busy} onClick={onReset}>{t('importPage.another')}</Button>
          <Button icon="upload" disabled={!canImport || busy} aria-describedby={canImport ? undefined : hintId} onClick={onImport}>
            {t('importPage.importN', { records: recordsAfter(report.valid_rows) })}
          </Button>
        </div>
      </div>
    </Step>
  )
}

type SummaryTone = 'brand' | 'warning' | 'danger'

const SUMMARY_TILE: Record<SummaryTone | 'neutral', string> = {
  neutral: 'bg-ink-100 text-ink-700',
  brand: 'bg-brand-50 text-brand-700',
  warning: 'bg-warning-50 text-warning-700',
  danger: 'bg-danger-50 text-danger-700',
}

/** One figure of the check, as a stat tile. A term/value pair (dt + dd) so the numbers stay tied to their labels. */
function Summary({ term, value, icon, tone }: { term: string; value: number; icon: IconName; tone?: SummaryTone }) {
  return (
    <div className="rounded-control border border-ink-200 bg-white px-4 py-3.5">
      <dt className="flex items-center gap-2 text-sm text-ink-600">
        <span aria-hidden="true" className={cx('flex size-6 shrink-0 items-center justify-center rounded-md', SUMMARY_TILE[tone ?? 'neutral'])}>
          <Icon name={icon} size={14} />
        </span>
        {term}
      </dt>
      <dd className={cx('mt-1.5 text-[1.75rem] font-bold leading-9 tracking-tight tabular-nums',
        tone === 'danger' ? 'text-danger-700' : tone === 'warning' ? 'text-warning-700' : 'text-ink-900')}>
        {count.format(value)}
      </dd>
    </div>
  )
}
