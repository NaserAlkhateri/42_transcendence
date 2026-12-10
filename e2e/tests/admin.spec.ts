import { expect, test } from '../support/fixtures'
import { ACCOUNTS, VINS } from '../support/data'
import { S } from '../support/strings'

test.describe('platform admin', () => {
  test.beforeEach(async ({ loginAs }) => loginAs('admin'))

  test('organisations list, filter and manage panel', async ({ page }) => {
    await page.goto('/admin/organizations')
    await expect(page.getByRole('heading', { level: 1, name: S.admin.organisations })).toBeVisible()
    const table = page.getByRole('table', { name: S.admin.orgTable })
    await expect(table.getByRole('row', { name: /Sand Dune Garage/ })).toBeVisible()
    await page.getByLabel('Search by name or trade licence').fill('Falcon')
    await page.getByRole('button', { name: S.admin.search, exact: true }).click()
    await expect(table.getByRole('row', { name: /Sand Dune Garage/ })).toHaveCount(0)
    await table.getByRole('button', { name: 'Manage Falcon Bay Auto Care' }).click()
    await expect(page.getByRole('region', { name: 'Manage Falcon Bay Auto Care' })).toBeVisible()
  })

  test('users search and manage panel', async ({ page }) => {
    await page.goto('/admin/users')
    await page.getByLabel(S.admin.userSearch).fill('consumer@sijil')
    await page.getByRole('button', { name: S.admin.search, exact: true }).click()
    const table = page.getByRole('table', { name: S.admin.userTable })
    await expect(table.getByRole('row', { name: new RegExp(ACCOUNTS.consumer) })).toBeVisible()
    await expect(table.getByRole('row')).toHaveCount(2)
    await table.getByRole('button', { name: /^Manage / }).click()
    await expect(page.getByRole('textbox', { name: S.auth.email, exact: true })).toHaveValue(ACCOUNTS.consumer)
  })

  test('flags queue and corrections trail', async ({ page }) => {
    await page.goto('/admin/flags')
    await expect(page.getByRole('heading', { level: 1, name: S.admin.flags })).toBeVisible()
    const flags = page.getByRole('table', { name: S.admin.flagTable })
    await expect(flags.getByRole('link', { name: `Vehicle history for ${VINS.flagged}` }).first()).toBeVisible()
    await page.getByRole('navigation', { name: 'Review lists' }).getByRole('link').nth(1).click()
    await expect(page).toHaveURL(/view=corrections/)
    await expect(page.getByRole('table', { name: /Corrections with the original records/ })).toBeVisible()
  })

  test('audit log lists events and filters', async ({ page }, testInfo) => {
    // A fresh database has no audit events, and the page shows no table without rows. Issue and revoke a key
    // through the API first, so the log has rows whichever browser project runs first.
    const csrf = await page.request.get('/api/v1/auth/csrf')
    const headers = { 'X-CSRF-Token': ((await csrf.json()) as { csrf_token: string }).csrf_token }
    const issued = await page.request.post('/api/v1/admin/api-keys', {
      headers,
      data: { partner_name: `E2E Audit ${testInfo.project.name} ${Date.now()}` },
    })
    expect(issued.status(), 'issue key').toBe(201)
    const { key } = (await issued.json()) as { key: { id: string } }
    expect((await page.request.post(`/api/v1/admin/api-keys/${key.id}/revoke`, { headers })).status(), 'revoke key').toBe(200)

    await page.goto('/admin/audit')
    const table = page.getByRole('table', { name: S.admin.auditTable })
    await expect(table.getByRole('row').nth(1)).toBeVisible()
    await page.getByRole('search', { name: 'Filter audit events' }).getByRole('button', { name: 'Apply filters' }).click()
    await expect(table.getByRole('row').nth(1)).toBeVisible()
  })

  test('issue and revoke a partner API key through modals', async ({ page }, testInfo) => {
    const partner = `E2E Partner ${testInfo.project.name} ${Date.now()}`
    await page.goto('/admin/api-keys')
    await page.getByRole('button', { name: S.admin.issueKey }).click()
    const dialog = page.getByRole('dialog', { name: S.admin.issueKeyDialog })
    await expect(dialog).toBeVisible()
    await dialog.getByLabel(S.admin.partnerName).fill(partner)
    await dialog.getByRole('button', { name: S.admin.issueKey }).click()
    await expect(dialog).toBeHidden()
    await expect(page.getByText(`Key issued for ${partner}`)).toBeVisible()
    await expect(page.getByTestId('issued-api-key')).toHaveText(/^sjl_/)

    await page.getByRole('button', { name: `Revoke key for ${partner}` }).click()
    const confirm = page.getByRole('dialog', { name: `Revoke key for ${partner}?` })
    await confirm.getByRole('button', { name: 'Revoke key' }).click()
    await expect(confirm).toBeHidden()
    await expect(page.getByRole('button', { name: `Revoke key for ${partner}` })).toHaveCount(0)
  })
})
