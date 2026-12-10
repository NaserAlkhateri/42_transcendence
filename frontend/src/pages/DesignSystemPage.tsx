import { useState } from 'react'
import { Alert, Badge, Button, Card, Checkbox, EmptyState, FormAlert, Icon, ICON_NAMES, IconButton, Modal, Pagination, Select, Spinner, Table, Textarea, TextField } from '../components/ui'
import { useT } from '../i18n/context'
import { LtrText } from '../i18n/LtrText'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import { ROLE_LABELS } from '../lib/roles'
import { formatOdometer } from '../lib/timeline'

/** UAE demo data (doc/UAE_MARKET.md): one row per page of the example table. */
type DemoRow = { id: string; name: string; km: number }
const DEMO_KM = [45_200, 68_900, 91_300]

export function DesignSystemPage() {
 const t = useT()
 useDocumentTitle(t('ds.title'))
 const [open, setOpen] = useState(false)
 const [page, setPage] = useState(1)
 const [notes, setNotes] = useState('')
 return <section className="mx-auto flex max-w-5xl flex-col gap-6">
  <h1>{t('ds.title')}</h1><p className="text-ink-600">{t('ds.intro')}</p>
  <Card title={t('ds.palette')}><div className="flex flex-wrap gap-3"><Badge variant="brand">{t('ds.brand')}</Badge><Badge>{t('ds.ink')}</Badge><Badge variant="success">{t('ds.success')}</Badge><Badge variant="warning">{t('ds.warning')}</Badge><Badge variant="danger">{t('ds.danger')}</Badge><Badge variant="info">{t('ds.info')}</Badge></div><p className="mt-4">{t('ds.type')}</p><p>{t('ds.vehicle')}</p><p className="font-mono">{t('ds.vin', { vin: '' })}<LtrText>JTMHX01J5M4012345</LtrText></p><div className="mt-4 rounded-card border border-sand-300 bg-sand-100 px-4 py-3 text-sand-800">{t('ds.sand')}</div></Card>
  <Card title={t('ds.buttons')}><div className="flex flex-wrap items-center gap-3">{(['primary','secondary','ghost','danger'] as const).map(variant=><Button key={variant} variant={variant}>{t(`ds.variant.${variant}`)}</Button>)}<Button disabled>{t('ds.disabled')}</Button><Button loading>{t('ds.saving')}</Button><IconButton icon="plus" label={t('ds.addExample')} /><Spinner /></div></Card>
  <Card title={t('ds.forms')}><div className="grid gap-4 sm:grid-cols-2"><TextField label={t('ds.name')} hint={t('ds.nameHint')} /><TextField label={t('ds.invalidEmail')} error={t('ds.invalidEmailError')} /><Select label={t('ds.exampleRole')} options={[{value:'consumer',label:ROLE_LABELS.consumer}]} /><Textarea label={t('ds.notes')} maxLength={120} value={notes} onChange={e=>setNotes(e.target.value)} /><Checkbox label={t('ds.updates')} description={t('ds.optional')} /><TextField label={t('ds.disabledField')} disabled /></div></Card>
  <Card title={t('ds.alerts')}><div className="flex flex-col gap-3"><Alert variant="success">{t('ds.saved')}</Alert><Alert variant="warning">{t('ds.checkMileage')}</Alert><Alert>{t('ds.demoInfo')}</Alert><FormAlert message={t('ds.formError')} /></div></Card>
  <Card title={t('ds.records')}><Table caption={t('ds.exampleRecords')} columns={[{key:'name',header:t('ds.record'),render:(r:DemoRow)=>r.name},{key:'km',header:t('ds.odometer'),render:(r:DemoRow)=><LtrText>{formatOdometer(r.km)}</LtrText>}]} rows={[{id:String(page),name:t(`ds.demoRecord.${page as 1 | 2 | 3}`),km:DEMO_KM[page - 1]}]} rowKey={r=>r.id} /><div className="mt-4"><Pagination total={3} pageSize={1} page={page} onPageChange={setPage} /></div><EmptyState title={t('ds.noMatching')} description={t('ds.changeFilters')} /></Card>
  <Card title={t('ds.modal')}><Button onClick={()=>setOpen(true)}>{t('ds.openModal')}</Button><Modal open={open} title={t('ds.exampleModal')} onClose={()=>setOpen(false)} footer={<Button onClick={()=>setOpen(false)}>{t('ds.done')}</Button>}><p>{t('ds.modalBody')}</p></Modal></Card>
  <Card title={t('ds.icons')}><p className="mb-3 text-sm text-ink-600">{t('ds.iconsNote')}</p><div className="grid grid-cols-3 gap-4 sm:grid-cols-6">{ICON_NAMES.map(name=><div key={name} className="flex flex-col items-center gap-2 text-xs text-ink-600"><Icon name={name} /><bdi dir="ltr">{name}</bdi></div>)}</div></Card>
 </section>
}
