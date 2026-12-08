import { readFile } from 'node:fs/promises'

import { expect, test } from '../support/fixtures'
import { randomVin, uaeToday, VINS } from '../support/data'
import { S } from '../support/strings'

test.describe('record search, export and import', () => {
  test('filters, sorting and pagination on the admin search', async ({ page, loginAs }) => {
    await loginAs('admin')
    await page.goto('/admin/records')
    const table = page.getByRole('table', { name: S.search.table })
    await expect(table.getByRole('row').nth(1)).toBeVisible()

    // Filter by VIN fragment and flag.
    const form = page.getByRole('search', { name: S.search.form })
    await form.getByLabel(S.search.vin).fill(VINS.flagged.slice(0, 8))
    await form.getByLabel(S.search.mileageFlag).selectOption({ index: 1 })
    await form.getByRole('button', { name: S.search.search, exact: true }).click()
    await expect(page).toHaveURL(/vin=/)
    await expect(table.getByRole('row', { name: new RegExp(VINS.flagged) }).first()).toBeVisible()
    // Every data row (all rows but the header) belongs to that VIN.
    await expect(table.getByRole('row').filter({ hasNotText: VINS.flagged })).toHaveCount(1)

    // Sort by odometer: the column header reports its sort state.
    await page.goto('/admin/records')
    const odometer = table.getByRole('columnheader', { name: new RegExp(S.search.odometerSort) })
    await odometer.getByRole('button').click()
    await expect(odometer).toHaveAttribute('aria-sort', /ascending|descending/)
    const first = await odometer.getAttribute('aria-sort')
    await odometer.getByRole('button').click()
    await expect(odometer).not.toHaveAttribute('aria-sort', first!)

    // Smallest page size and the pager.
    await page.getByLabel(S.search.perPage).selectOption({ index: 0 })
    const next = page.getByRole('button', { name: S.search.next })
    if (await next.isEnabled()) {
      await next.click()
      await expect(page).toHaveURL(/page=2/)
      await expect(page.getByRole('button', { name: S.search.previous })).toBeEnabled()
    }
  })

  test('CSV export downloads the filtered rows', async ({ page, loginAs }) => {
    await loginAs('falconStaff')
    await page.goto(`/workshop/records?vin=${VINS.flagged}`)
    await expect(page.getByRole('table', { name: S.search.table })).toBeVisible()
    const downloadPromise = page.waitForEvent('download')
    await page.getByRole('button', { name: S.search.exportCsv }).click()
    const download = await downloadPromise
    expect(download.suggestedFilename()).toMatch(/\.csv$/)
    const csv = await readFile(await download.path(), 'utf-8')
    expect(csv.split(/\r?\n/)[0]).toContain('vin')
    expect(csv).toContain(VINS.flagged)
  })

  test('CSV import: check the file, confirm in the dialog, records appear', async ({ page, loginAs }) => {
    const vin = randomVin('E2M')
    const csv = [
      'vin,service_date,odometer_km,category,work_codes',
      `${vin},${uaeToday(-20)},30000,maintenance,OIL_CHANGE`,
      `${vin},${uaeToday(-5)},31000,repair,AC_SERVICE;BATTERY_REPLACE`,
    ].join('\n')
    await loginAs('falconStaff')
    await page.goto('/workshop/records/import')
    await expect(page.getByRole('heading', { level: 1, name: S.importPage.heading })).toBeVisible()
    await page.getByLabel(S.importPage.file).setInputFiles({ name: 'import.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) })
    await page.getByRole('button', { name: S.importPage.check }).click()
    await expect(page.getByText('All 2 rows are ready to import')).toBeVisible()
    await page.getByRole('button', { name: 'Import 2 records' }).click()
    const dialog = page.getByRole('dialog', { name: 'Import 2 records?' })
    await expect(dialog).toBeVisible()
    await dialog.getByRole('button', { name: 'Import 2 records' }).click()
    await expect(page.getByText('Imported 2 records (0 flagged)')).toBeVisible()
    await page.goto(`/vehicles/${vin}`)
    await expect(page.getByRole('list', { name: S.timeline.history }).getByRole('listitem')).toHaveCount(2)
  })

  test('CSV template download', async ({ page, loginAs }) => {
    await loginAs('falconStaff')
    await page.goto('/workshop/records/import')
    const downloadPromise = page.waitForEvent('download')
    await page.getByRole('button', { name: S.importPage.template }).click()
    const download = await downloadPromise
    expect(download.suggestedFilename()).toMatch(/\.csv$/)
    const text = await readFile(await download.path(), 'utf-8')
    expect(text).toContain('vin')
  })
})
