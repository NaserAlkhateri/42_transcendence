import { expect, test } from '../support/fixtures'
import { VINS } from '../support/data'
import { S } from '../support/strings'

test.describe('watchlist', () => {
  test('watch from the timeline, switch alerts off, unwatch', async ({ page, freshConsumer }) => {
    await freshConsumer()
    await page.goto(`/vehicles/${VINS.clean}`)
    await page.getByRole('button', { name: S.timeline.watch }).click()
    await expect(page.getByRole('button', { name: S.timeline.stopWatching })).toBeVisible()

    await page.goto('/watchlist')
    const table = page.getByRole('table', { name: /Watched VINs/ })
    await expect(table.getByRole('row', { name: new RegExp(VINS.clean) })).toBeVisible()
    const alerts = page.getByRole('checkbox', { name: `Alerts for ${VINS.clean}` })
    await expect(alerts).toBeChecked()
    // Controlled checkbox: it flips once the server confirms (PATCH + refetch), so click and wait instead of uncheck().
    await alerts.click()
    await expect(alerts).not.toBeChecked()
    await page.reload()
    await expect(page.getByRole('checkbox', { name: `Alerts for ${VINS.clean}` })).not.toBeChecked()

    await page.getByRole('button', { name: `Stop watching ${VINS.clean}` }).click()
    await expect(table.getByRole('row', { name: new RegExp(VINS.clean) })).toHaveCount(0)
  })

  test('add a VIN with no history from the watchlist page', async ({ page, freshConsumer }) => {
    await freshConsumer()
    await page.goto('/watchlist')
    const form = page.getByRole('form', { name: S.watchlist.form })
    await form.getByLabel(S.watchlist.vinLabel).fill(VINS.empty.toLowerCase())
    await form.getByRole('button', { name: S.watchlist.watchButton }).click()
    await expect(page.getByRole('row', { name: new RegExp(VINS.empty) })).toBeVisible()
  })
})
