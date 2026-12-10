import { useEffect, useId, useState, type FormEvent } from 'react'

import { apiResponse, errorMessage, http } from '../lib/api'
import { downloadFile } from '../lib/download'
import { DOCUMENT_ACCEPT, documentIssue, documentsPath, uploadDocuments, validateDocuments, type LicenceDocument } from '../lib/licenceDocuments'
import { formatDay } from '../lib/organizations'
import { DocumentPreview } from './DocumentPreview'
import { Badge, Button, Card, FormAlert, Icon, Modal } from './ui'
import { cx } from './ui/cx'
import { formatNumber, t as translate } from '../i18n/core'
import { useT } from '../i18n/context'
import { LtrText } from '../i18n/LtrText'

/** "120 KB" / "1.4 MB" in the current language (Western digits, 1 KB = 1,024 bytes as the browser counts). */
function fileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return translate('docs.sizeKb', { size: formatNumber(Math.max(1, Math.ceil(bytes / 1024))) })
  return translate('docs.sizeMb', { size: formatNumber(Math.round(bytes / (1024 * 1024) * 10) / 10) })
}

/** The small file tile at the start of a document row. */
function FileTile({ muted = false }: { muted?: boolean }) {
  return (
    <span aria-hidden="true" className={cx('flex size-10 shrink-0 items-center justify-center rounded-control',
      muted ? 'bg-ink-100 text-ink-500' : 'bg-brand-50 text-brand-700')}>
      <Icon name="document" size={20} />
    </span>
  )
}

const ROW = 'grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2 px-4 py-3 sm:grid-cols-[auto_minmax(0,1fr)_auto]'
const ROW_ACTIONS = 'col-start-2 flex flex-wrap items-center gap-1 sm:col-start-3 sm:justify-end'

export function DocumentPicker({ files, onChange, disabled }: {
  files: File[]; onChange: (files: File[]) => void; disabled: boolean
}) {
  const id = useId()
  const t = useT()
  const [preview, setPreview] = useState<File>()
  const [issue, setIssue] = useState<string>()

  return <div className="flex flex-col gap-3">
    <div className="flex flex-col gap-1.5">
      <label id={`${id}-label`} htmlFor={id} className="text-sm font-semibold text-ink-800">{t('docs.label')}</label>
      {/* The native input covers the whole drop zone (invisible), so a click anywhere or a dropped file both reach it,
          and the keyboard still focuses a real file input; the zone draws its focus ring. */}
      <div className={cx(
        'relative flex flex-col items-center gap-2 rounded-card border border-dashed border-ink-400 bg-ink-50 px-4 py-6 text-center transition-colors',
        'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand-600',
        disabled ? 'opacity-60' : 'hover:border-brand-600 hover:bg-brand-50',
      )}>
        <span aria-hidden="true" className="flex size-10 items-center justify-center rounded-full bg-white text-brand-700 ring-1 ring-ink-200">
          <Icon name="upload" size={20} />
        </span>
        <p aria-hidden="true" className="text-sm">
          <span className="font-semibold text-brand-700">{t('docs.choose')}</span>{' '}
          <span className="text-ink-600 max-sm:hidden">{t('docs.drop')}</span>
        </p>
        <p id={`${id}-hint`} className="text-sm text-ink-600">{t('docs.hint')}</p>
        <input id={id} aria-labelledby={`${id}-label`} aria-describedby={`${id}-hint`} type="file" multiple accept={DOCUMENT_ACCEPT}
          disabled={disabled}
          className="absolute inset-0 size-full cursor-pointer opacity-0 file:cursor-pointer disabled:cursor-not-allowed"
          onChange={(event) => {
            onChange(Array.from(event.currentTarget.files ?? []))
            event.currentTarget.value = ''
            setIssue(undefined)
          }} />
      </div>
    </div>
    <FormAlert message={issue} />
    {files.length ? <ul className="divide-y divide-ink-100 rounded-card border border-ink-200 bg-white text-sm">
      {files.map((file, i) => <li key={`${i}-${file.name}`} className={ROW}>
        <FileTile />
        <div className="min-w-0">
          <p className="break-all font-medium text-ink-900"><LtrText>{file.name}</LtrText></p>
          <p className="text-ink-600 tabular-nums">{fileSize(file.size)}</p>
        </div>
        <div className={ROW_ACTIONS}>
          <Button variant="ghost" size="sm" icon="eye" disabled={disabled} className="max-sm:h-10" aria-label={t('docs.previewSelected', { name: file.name })} onClick={() => {
            void documentIssue(file).then((problem) => { setIssue(problem); if (!problem) setPreview(file) })
              .catch(() => setIssue(t('docs.readFailed')))
          }}>{t('docs.preview')}</Button>
          <Button variant="ghost" size="sm" icon="close" disabled={disabled} className="max-sm:h-10" aria-label={t('docs.removeSelected', { name: file.name })}
            onClick={() => { onChange(files.filter((_, index) => index !== i)); setIssue(undefined) }}>{t('docs.removeSelection')}</Button>
        </div>
      </li>)}
    </ul> : null}
    {preview ? <DocumentPreview name={preview.name} blob={preview} onClose={() => setPreview(undefined)} /> : null}
  </div>
}

export function DocumentProgress({ percent }: { percent: number | undefined }) {
  const t = useT()
  return percent === undefined ? null : <div className="flex items-center gap-3">
    <progress aria-label={t('docs.progress')} max="100" value={percent}
      className={cx(
        'h-2 min-w-0 flex-1 appearance-none overflow-hidden rounded-full border-0 bg-ink-100',
        '[&::-webkit-progress-bar]:bg-ink-100 [&::-webkit-progress-value]:rounded-full [&::-webkit-progress-value]:bg-brand-600',
        '[&::-webkit-progress-value]:transition-[width] [&::-moz-progress-bar]:rounded-full [&::-moz-progress-bar]:bg-brand-600',
      )} />
    <span className="w-12 shrink-0 text-end text-sm font-semibold text-ink-700 tabular-nums" dir="ltr">{formatNumber(percent ?? 0)}%</span>
  </div>
}

export function DocumentList({ documents, path, onRemoved }: {
  documents: LicenceDocument[]; path: string; onRemoved?: (document: LicenceDocument) => void
}) {
  const t = useT()
  const [preview, setPreview] = useState<{ name: string; blob: Blob }>()
  const [confirming, setConfirming] = useState<LicenceDocument>()
  const [busy, setBusy] = useState(false)
  const [issue, setIssue] = useState<string>()

  async function act(request: () => Promise<void>) {
    setIssue(undefined)
    setBusy(true)
    try { await request() }
    catch (error) { setIssue(errorMessage(error)) }
    finally { setBusy(false) }
  }

  return <>
    <FormAlert message={issue} />
    {documents.length ? <ul className={cx('divide-y divide-ink-100 rounded-card border border-ink-200 bg-white text-sm', issue && 'mt-3')}>
      {documents.map((file) => {
        const url = `${path}/${file.id}`
        return <li key={file.id} className={ROW}>
          <FileTile muted={!!file.deleted_at} />
          <div className="min-w-0">
            <p className={cx('break-all font-medium', file.deleted_at ? 'text-ink-600' : 'text-ink-900')}><LtrText>{file.file_name}</LtrText></p>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-ink-600">
              {file.deleted_at ? <Badge>{t('docs.removed')}</Badge> : <>
                <span>{t('docs.uploaded', { date: formatDay(file.created_at) })}</span>
                <span className="tabular-nums">{fileSize(file.size_bytes)}</span>
              </>}
            </div>
          </div>
          <div className={ROW_ACTIONS}>
            {!file.deleted_at ? <>
              <Button variant="ghost" size="sm" icon="eye" disabled={busy} className="max-sm:h-10" aria-label={t('docs.previewFile', { name: file.file_name })}
                onClick={() => void act(async () => {
                  const response = await apiResponse(url)
                  setPreview({ name: file.file_name, blob: await response.blob() })
                })}>{t('docs.preview')}</Button>
              <Button variant="ghost" size="sm" icon="download" disabled={busy} className="max-sm:h-10" aria-label={t('docs.downloadFile', { name: file.file_name })}
                onClick={() => void act(async () => { await downloadFile(url, { fallbackName: file.file_name }) })}>{t('docs.download')}</Button>
            </> : null}
            {onRemoved && (!file.deleted_at || file.removal_pending) ? (
              <Button variant="ghost" size="sm" icon="trash" disabled={busy} onClick={() => setConfirming(file)}
                className="!text-danger-700 hover:!bg-danger-50 active:!bg-danger-50 max-sm:h-10">
                {file.removal_pending ? t('docs.retryRemoval') : t('docs.remove')}
              </Button>
            ) : null}
          </div>
        </li>
      })}
    </ul> : (
      <p className={cx('flex items-center gap-3 rounded-card border border-ink-200 bg-ink-50 px-4 py-3 text-sm text-ink-600', issue && 'mt-3')}>
        <Icon name="document" size={18} className="shrink-0 text-ink-500" />
        {t('docs.none')}
      </p>
    )}
    {preview ? <DocumentPreview name={preview.name} blob={preview.blob} onClose={() => setPreview(undefined)} /> : null}
    {confirming && onRemoved ? <Modal open title={t('docs.confirmTitle')}
      onClose={() => { if (!busy) setConfirming(undefined) }}
      footer={<>
        <Button variant="secondary" disabled={busy} onClick={() => setConfirming(undefined)}>{t('ui.cancel')}</Button>
        <Button variant="danger" loading={busy} onClick={() => void act(async () => {
          try {
            onRemoved(await http.delete<LicenceDocument>(`${path}/${confirming.id}`))
          } catch (error) {
            // The audit and removal marker may have been saved even if storage was unavailable.
            const detail = await http.get<{ documents: LicenceDocument[] }>(path.replace(/\/documents$/, '')).catch(() => null)
            const latest = detail?.documents?.find((file) => file.id === confirming.id)
            if (latest) onRemoved(latest)
            throw error
          } finally {
            setConfirming(undefined)
          }
        })}>{t('docs.remove')}</Button>
      </>}>
      <p className="text-ink-700">{t('docs.confirmBody', { name: confirming.file_name })}</p>
    </Modal> : null}
  </>
}

/** The entity admin's licence files. They can remove a file while the business is pending or rejected; after
 *  approval the files are the evidence for it, so only a platform admin can remove one (the API enforces this). */
export function EntityDocuments({ id, canRemove }: { id: string; canRemove: boolean }) {
  const path = documentsPath(id)
  const t = useT()
  const [documents, setDocuments] = useState<LicenceDocument[]>([])
  const [files, setFiles] = useState<File[]>([])
  const [issue, setIssue] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState<number>()

  useEffect(() => {
    const controller = new AbortController()
    void http.get<LicenceDocument[]>(path, { signal: controller.signal }).then(setDocuments).catch((error: unknown) => {
      if (!controller.signal.aborted) setIssue(errorMessage(error))
    })
    return () => controller.abort()
  }, [path])

  async function upload(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setIssue(undefined)
    try {
      const problem = await validateDocuments(files)
      if (problem) { setIssue(problem); return }
      setProgress(0)
      await uploadDocuments(id, files, setProgress, (saved) => setFiles((rest) => rest.filter((file) => file !== saved)))
    } catch (error) {
      setIssue(errorMessage(error))
    } finally {
      await http.get<LicenceDocument[]>(path).then(setDocuments).catch(() => {})
      setBusy(false)
      setProgress(undefined)
    }
  }

  return <Card title={t('docs.title')} description={canRemove ? t('docs.description') : t('docs.lockedNote')}>
    <DocumentList documents={documents} path={path} onRemoved={canRemove
      ? (removed) => setDocuments((current) => current.map((file) => file.id === removed.id ? removed : file))
      : undefined} />
    <form className="mt-6 flex flex-col gap-4 border-t border-ink-100 pt-6" onSubmit={upload}>
      <FormAlert message={issue} />
      <DocumentPicker files={files} onChange={setFiles} disabled={busy} />
      <DocumentProgress percent={progress} />
      <div className="flex justify-end">
        <Button type="submit" icon="upload" disabled={!files.length} loading={busy} className="max-sm:w-full">{t('docs.upload')}</Button>
      </div>
    </form>
  </Card>
}
