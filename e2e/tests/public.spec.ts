import { expect, test } from '../support/fixtures'
import { VINS } from '../support/data'
import { S } from '../support/strings'

test.describe('public pages', () => {
  test('home page VIN lookup opens the timeline', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1, name: S.home.heading })).toBeVisible()
    // Lower case with spaces and dashes is normalised by the form.
    await page.getByLabel(S.home.vinLabel).fill(`jtmhx01j5m4-012 345`)
    await page.getByRole('button', { name: S.home.lookUp }).click()
    await expect(page).toHaveURL(new RegExp(`/vehicles/${VINS.clean}$`))
    await expect(page.getByRole('heading', { level: 1, name: /Toyota Land Cruiser/ })).toBeVisible()
    const history = page.getByRole('list', { name: S.timeline.history })
    await expect(history.getByRole('listitem').first()).toBeVisible()
  })

  test('invalid VIN shows the validation message', async ({ page }) => {
    await page.goto('/')
    await page.getByLabel(S.home.vinLabel).fill('IOQ123')
    await page.getByRole('button', { name: S.home.lookUp }).click()
    await expect(page.getByText(S.vin.invalid)).toBeVisible()
    await expect(page).toHaveURL(/\/$/)
  })

  test('flagged and corrected histories show their badges', async ({ page }) => {
    await page.goto(`/vehicles/${VINS.flagged}`)
    const flagged = page.getByRole('list', { name: S.timeline.history })
    await expect(flagged.getByText(S.timeline.mileageWarning, { exact: true }).first()).toBeVisible()
    await page.goto(`/vehicles/${VINS.corrected}`)
    const corrected = page.getByRole('list', { name: S.timeline.history })
    await expect(corrected.getByText(S.timeline.correction, { exact: true }).first()).toBeVisible()
    await expect(corrected.getByText(S.timeline.corrected, { exact: true }).first()).toBeVisible()
  })

  test('a VIN without history offers Watch', async ({ page }) => {
    await page.goto(`/vehicles/${VINS.empty}`)
    await expect(page.getByText(S.timeline.noHistoryHint)).toBeVisible()
    // Guests get a link to log in that brings them back here.
    await expect(page.getByRole('link', { name: S.timeline.guestWatch })).toBeVisible()
  })

  test('PDF report downloads as a PDF file', async ({ page }) => {
    await page.goto(`/vehicles/${VINS.clean}`)
    const link = page.getByRole('link', { name: S.timeline.downloadPdf })
    await expect(link).toHaveAttribute('download', '')
    const downloadPromise = page.waitForEvent('download')
    await link.click()
    const download = await downloadPromise
    expect(download.suggestedFilename()).toMatch(/\.pdf$/i)
    const path = await download.path()
    const fs = await import('node:fs/promises')
    const head = (await fs.readFile(path)).subarray(0, 5).toString('latin1')
    expect(head).toBe('%PDF-')
  })

  test('legal pages render with contents, English and Arabic', async ({ page }) => {
    await page.goto('/')
    await page.getByRole('navigation', { name: 'Legal' }).getByRole('link', { name: S.nav.privacy }).click()
    await expect(page.getByRole('heading', { level: 1, name: S.legal.privacy })).toBeVisible()
    await expect(page.getByRole('heading', { name: S.legal.contents })).toBeVisible()
    await page.goto('/terms')
    await expect(page.getByRole('heading', { level: 1, name: S.legal.terms })).toBeVisible()
    await page.goto('/terms?lang=ar')
    await expect(page.getByRole('heading', { level: 1, name: 'شروط الخدمة' })).toBeVisible()
    await expect(page.locator('[dir="rtl"]').first()).toBeVisible()
  })

  test('unknown route shows the 404 page', async ({ page }) => {
    await page.goto('/no-such-page')
    await expect(page.getByRole('heading', { level: 1, name: S.notFound.heading })).toBeVisible()
    await page.getByRole('link', { name: S.notFound.back }).click()
    await expect(page.getByRole('heading', { level: 1, name: S.home.heading })).toBeVisible()
  })
})
