import { useEffect, useRef, useState } from 'react'
import type { PDFDocumentLoadingTask, RenderTask } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

import { Alert, Icon, Modal } from './ui'
import { useT } from '../i18n/context'
import { LtrText } from '../i18n/LtrText'

/** The preview sits on a light frame so a white page or a transparent image still shows its edges. */
const FRAME = 'overflow-hidden rounded-control border border-ink-200 bg-ink-50 p-2'

function PdfPreview({ blob }: { blob: Blob }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const t = useT()
  const [failed, setFailed] = useState(false)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    let active = true
    let loading: PDFDocumentLoadingTask | undefined
    let rendering: RenderTask | undefined
    async function render() {
      const [{ getDocument, GlobalWorkerOptions }, data] = await Promise.all([import('pdfjs-dist'), blob.arrayBuffer()])
      if (!active) return
      GlobalWorkerOptions.workerSrc = workerUrl
      loading = getDocument({ data, enableXfa: false, useWasm: false, isOffscreenCanvasSupported: false })
      const pdf = await loading.promise
      const page = await pdf.getPage(1)
      if (!active || !canvas.current) return
      const base = page.getViewport({ scale: 1 })
      if (base.width <= 0 || base.height <= 0) throw new Error('Invalid PDF page dimensions')
      const viewport = page.getViewport({ scale: Math.min(900 / base.width, 1200 / base.height) })
      canvas.current.width = Math.max(1, Math.ceil(viewport.width))
      canvas.current.height = Math.max(1, Math.ceil(viewport.height))
      rendering = page.render({ canvas: canvas.current, viewport })
      await rendering.promise
      if (active) setReady(true)
    }
    void render().catch(() => { if (active) setFailed(true) })
    return () => { active = false; rendering?.cancel(); void loading?.destroy().catch(() => {}) }
  }, [blob])

  if (failed) return <Alert variant="warning">{t('docs.pdfUnavailable')}</Alert>
  return <>
    {!ready ? (
      <p role="status" className={`${FRAME} flex items-center justify-center gap-2 py-16 text-sm text-ink-600`}>
        <span aria-hidden="true" className="size-4 rounded-full border-2 border-current border-e-transparent motion-safe:animate-spin" />
        {t('docs.rendering')}
      </p>
    ) : null}
    <div hidden={!ready} className={FRAME}>
      <canvas ref={canvas} role="img" aria-label={t('docs.firstPage')} className="mx-auto h-auto w-full bg-white" />
    </div>
    {ready ? <p className="mt-3 flex items-start gap-2 text-sm text-ink-600"><Icon name="info" size={16} className="mt-0.5 shrink-0" />{t('docs.firstPageNote')}</p> : null}
  </>
}

function ImagePreview({ blob, name }: { blob: Blob; name: string }) {
  const ref = useRef<HTMLImageElement>(null)
  const t = useT()
  useEffect(() => {
    const url = URL.createObjectURL(blob)
    if (ref.current) ref.current.src = url
    return () => URL.revokeObjectURL(url)
  }, [blob])
  return (
    <div className={FRAME}>
      <img ref={ref} alt={t('docs.imageAlt', { name })} className="mx-auto max-h-[60dvh] w-full object-contain" />
    </div>
  )
}

export function DocumentPreview({ name, blob, onClose }: { name: string; blob: Blob; onClose: () => void }) {
  const t = useT()
  return <Modal open title={t('docs.previewTitle')} onClose={onClose}>
    <p className="mb-3 flex items-start gap-2 text-sm font-medium text-ink-800">
      <Icon name="document" size={18} className="mt-0.5 shrink-0 text-ink-500" />
      <LtrText className="min-w-0 break-all">{name}</LtrText>
    </p>
    {blob.type === 'application/pdf' ? <PdfPreview blob={blob} /> : <ImagePreview blob={blob} name={name} />}
  </Modal>
}
