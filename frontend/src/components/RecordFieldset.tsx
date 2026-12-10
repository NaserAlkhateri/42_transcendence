import type { ChangeEvent, ReactNode } from 'react'

import type { RecordFieldsForm, RecordField } from '../lib/records'
import { CATEGORY_LABELS, type RecordCategory } from '../lib/timeline'
import type { FieldErrors } from '../lib/validation'
import { useWorkCodes, workCodeLabel } from '../lib/workCodes'
import { Alert, Field, Icon, Select, Spinner, TextField, controlClass, type IconName } from './ui'
import { cx } from './ui/cx'
import { ltr } from '../i18n/core'
import { useLanguage, useT } from '../i18n/context'

export const NOTES_MAX = 1000

/** Heading level of a form's sections: 2 right under the page's h1, 3 inside a card that has its own h2. */
export type SectionLevel = 2 | 3

/** A section heading inside a long form: a quiet icon and the title, one size below the heading above it. */
export function SectionHeading({ level, icon, className, children }: { level: SectionLevel; icon?: IconName; className?: string; children: ReactNode }) {
  const Heading = level === 2 ? 'h2' : 'h3'
  return (
    <Heading className={cx('flex items-center gap-2 text-ink-900', level === 2 && 'text-lg leading-7', className)}>
      {icon ? <Icon name={icon} size={18} className="shrink-0 text-ink-500" /> : null}
      {children}
    </Heading>
  )
}

/** One titled part of a long form. Put sections in a `divide-y divide-ink-100` parent: a hairline separates them. */
export function FormSection({ title, icon, level, children }: { title: ReactNode; icon?: IconName; level: SectionLevel; children: ReactNode }) {
  return (
    <div className="py-6 first:pt-0 last:pb-0">
      <SectionHeading level={level} icon={icon} className="mb-4">{title}</SectionHeading>
      {children}
    </div>
  )
}

/** A work code as a selectable tile: the whole tile is the label, so it is an easy target on a phone (40px), and a
 *  checked tile turns brand-tinted so the selection reads at a glance. The checkbox itself still says it all. */
export function WorkCodeOption({ label, checked, onChange }: { label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <div>
      <label
        className={cx(
          'flex min-h-10 cursor-pointer items-center gap-3 rounded-control border px-3 py-2 text-sm leading-5 transition-colors',
          'border-ink-200 bg-white text-ink-800 hover:border-ink-400 hover:bg-ink-50',
          'has-checked:border-brand-600 has-checked:bg-brand-50 has-checked:text-brand-900',
        )}
      >
        <input type="checkbox" checked={checked} onChange={(event: ChangeEvent<HTMLInputElement>) => onChange(event.target.checked)}
          className="size-4 shrink-0 cursor-pointer accent-brand-700" />
        <span className="min-w-0">{label}</span>
      </label>
    </div>
  )
}

/** The fields a service record and a correction share, as three sections: the service (date, category, odometer),
 *  the work done and the private notes. Render it inside a `divide-y` parent, after the form's own sections. */
export function RecordFieldset({ value, onChange, errors, today, headingLevel = 2 }: {
  value: RecordFieldsForm
  onChange: (value: RecordFieldsForm) => void
  errors: FieldErrors<RecordField | 'notes'>
  today: string
  headingLevel?: SectionLevel
}) {
  const { codes, error: codesError } = useWorkCodes()
  const t = useT()
  const { language } = useLanguage()
  const errorId = 'work-codes-error'

  function toggleCode(code: string, checked: boolean) {
    onChange({ ...value, workCodes: checked ? [...value.workCodes, code] : value.workCodes.filter((c) => c !== code) })
  }

  return (
    <>
      <FormSection title={t('record.sectionService')} icon="wrench" level={headingLevel}>
        <div className="grid gap-4 sm:grid-cols-3">
          <TextField label={t('record.serviceDate')} type="date" required max={today} value={value.serviceDate} error={errors.serviceDate}
            onChange={(event) => onChange({ ...value, serviceDate: event.target.value })} />
          <Select label={t('record.category')} required placeholder={t('org.choose')} value={value.category} error={errors.category}
            options={(Object.keys(CATEGORY_LABELS) as RecordCategory[]).map((category) => ({ value: category, label: CATEGORY_LABELS[category] }))}
            onChange={(event) => onChange({ ...value, category: event.target.value })} />
          <TextField label={t('record.odometer')} required inputMode="numeric" dir="ltr" autoComplete="off" value={value.odometer}
            error={errors.odometer} hint={t('record.odometerHint')}
            onChange={(event) => onChange({ ...value, odometer: event.target.value })} />
        </div>
      </FormSection>

      <div className="py-6 first:pt-0 last:pb-0">
        <fieldset aria-describedby={errors.workCodes ? errorId : undefined}>
          {/* The legend is the section heading: it names the group of checkboxes and shows in the outline. */}
          <legend className="mb-4">
            <SectionHeading level={headingLevel} icon="records">
              <span>{t('record.workDone')}<span aria-hidden="true" className="text-danger-600"> *</span></span>
            </SectionHeading>
          </legend>
          {codes ? (
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {codes.map((code) => (
                <WorkCodeOption key={code.code} label={workCodeLabel(code, language) ?? code.code} checked={value.workCodes.includes(code.code)}
                  onChange={(checked) => toggleCode(code.code, checked)} />
              ))}
            </div>
          ) : codesError ? (
            <Alert variant="danger">{codesError}</Alert>
          ) : (
            <Spinner label={t('record.loadingCodes')} className="text-ink-600" />
          )}
          {errors.workCodes ? (
            <p id={errorId} className="mt-3 flex items-start gap-1.5 text-sm text-danger-700">
              <Icon name="alert" size={16} className="mt-0.5 shrink-0" />
              {errors.workCodes}
            </p>
          ) : null}
        </fieldset>
      </div>

      {/* The heading shows the name; the label stays for screen readers, so the field is still "Private notes". */}
      <FormSection title={t('record.notes')} icon="lock" level={headingLevel}>
        <Field label={t('record.notes')} hideLabel error={errors.notes} hint={t('record.notesHint')}
          counter={ltr(`${value.notes.length}/${NOTES_MAX}`)}>
          {(a11y) => (
            <textarea {...a11y} rows={4} maxLength={NOTES_MAX} value={value.notes}
              onChange={(event) => onChange({ ...value, notes: event.target.value })}
              className={controlClass(!!errors.notes, 'resize-y')} />
          )}
        </Field>
      </FormSection>
    </>
  )
}
