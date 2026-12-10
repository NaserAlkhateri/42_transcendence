import type { Page } from '@playwright/test'

import { expect, test } from '../support/fixtures'
import { randomVin, uaeToday } from '../support/data'
import { S } from '../support/strings'

async function addRecord(page: Page, vin: string, date: string, odometer: string) {
  await page.getByLabel(S.record.vin).fill(vin)
  // A native date input: Playwright fills the ISO value in every engine.
  await page.getByLabel(S.record.serviceDate).fill(date)
  await page.getByLabel(S.record.category).selectOption({ label: S.record.maintenance })
  await page.getByLabel(S.record.odometer).fill(odometer)
  await page.getByRole('checkbox', { name: S.record.oilChange }).check()
  await page.getByRole('button', { name: S.record.save }).click()
}

test.describe('workshop records', () => {
  test('add records, a lower reading is flagged, then correct it', async ({ page, loginAs }) => {
    const vin = randomVin()
    await loginAs('falconStaff')
    await page.goto('/workshop/records/new')
    await expect(page.getByRole('heading', { level: 1, name: S.record.newHeading })).toBeVisible()

    await addRecord(page, vin, uaeToday(-10), '50000')
    await expect(page.getByText(S.record.saved)).toBeVisible()
    await expect(page.getByText(S.record.flagNotice)).toHaveCount(0)

    await addRecord(page, vin, uaeToday(), '40000')
    await expect(page.getByText(S.record.flagNotice)).toBeVisible()

    // The public timeline shows the warning.
    await page.getByRole('link', { name: 'View vehicle history' }).click()
    await expect(page).toHaveURL(new RegExp(`/vehicles/${vin}$`))
    const history = page.getByRole('list', { name: S.timeline.history })
    await expect(history.getByRole('listitem')).toHaveCount(2)
    await expect(history.getByText(S.timeline.mileageWarning, { exact: true })).toHaveCount(1)

    // Correct the flagged reading.
    await page.goto('/workshop/corrections')
    await expect(page.getByRole('heading', { level: 1, name: S.correction.heading })).toBeVisible()
    const finder = page.getByRole('search', { name: S.correction.find })
    await finder.getByLabel(S.record.vin).fill(vin)
    await finder.getByRole('button', { name: S.correction.find }).click()
    const table = page.getByRole('table', { name: new RegExp(vin) })
    await expect(table.getByRole('row')).toHaveCount(3) // header + 2
    const flaggedRow = table.getByRole('row').filter({ hasText: S.timeline.mileageWarning })
    await flaggedRow.getByRole('button', { name: /^Correct the / }).click()
    await page.getByLabel(S.correction.reason).selectOption({ label: 'Odometer reading' })
    await page.getByLabel(S.record.odometer).fill('60000')
    await page.getByRole('button', { name: S.correction.save }).click()
    await expect(page.getByText(S.correction.saved)).toBeVisible()

    await page.goto(`/vehicles/${vin}`)
    await expect(history.getByText(S.timeline.correction, { exact: true })).toHaveCount(1)
    await expect(history.getByText(S.timeline.corrected, { exact: true })).toHaveCount(1)
  })

  test('entity dashboard shows the overview and staff activity', async ({ page, loginAs }) => {
    await loginAs('falconAdmin')
    await page.goto('/dashboard')
    await expect(page).toHaveURL(/\/organizations\/[^/]+\/dashboard$/)
    await expect(page.getByRole('heading', { level: 1, name: 'Falcon Bay Auto Care' })).toBeVisible()
    await expect(page.getByRole('region', { name: S.dashboard.overview })).toBeVisible()
    await expect(page.getByRole('region', { name: S.dashboard.staff })).toContainText('Arjun Nair')
  })

  test('a pending organisation cannot add records', async ({ page, loginAs }) => {
    await loginAs('sanddune')
    await page.goto('/workshop/records/new')
    await expect(page.getByRole('heading', { level: 1, name: S.guard.denied })).toBeVisible()
  })
})
