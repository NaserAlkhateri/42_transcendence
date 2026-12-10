import type { APIRequestContext, Page } from '@playwright/test'

import { expect, test } from '../support/fixtures'
import { ACCOUNTS, PASSWORD } from '../support/data'
import { S } from '../support/strings'

// A real 1×1 PNG: the API checks the magic bytes and decodes the image, so the bytes must be a valid file.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64')

/** An API client signed in as the seeded platform admin, separate from the page's own session. */
async function adminApi(request: APIRequestContext) {
  const login = async () => {
    const { csrf_token } = (await (await request.get('/api/v1/auth/csrf')).json()) as { csrf_token: string }
    return csrf_token
  }
  const token = await login()
  const response = await request.post('/api/v1/auth/login', {
    headers: { 'X-CSRF-Token': token }, data: { email: ACCOUNTS.admin, password: PASSWORD },
  })
  expect(response.status(), 'admin login').toBe(200)
  return { request, csrf: await login() }
}

/** Resolves once the page's live socket has said hello, so an event sent after this reaches it. */
function liveSocketReady(page: Page) {
  return page.waitForEvent('websocket', (socket) => socket.url().endsWith('/api/v1/ws'))
    .then((socket) => socket.waitForEvent('framereceived', {
      predicate: (frame) => String(frame.payload).includes('connection.ready'),
    }))
}

test.describe('organisations', () => {
  test('register a business with a licence, preview and remove it, then get approved live', async ({ page, freshConsumer, playwright }, testInfo) => {
    await freshConsumer()
    const suffix = `${testInfo.project.name}-${Date.now()}`
    const name = `E2E Garage ${suffix}`

    await page.goto('/organizations/register')
    await expect(page.getByRole('heading', { level: 1, name: S.org.registerHeading })).toBeVisible()
    await page.getByLabel(new RegExp(`^${S.org.name}`)).fill(name)
    await page.getByLabel(new RegExp(`^${S.org.kind}`)).selectOption({ label: S.org.workshop })
    await page.getByLabel(new RegExp(`^${S.org.licence}`)).fill(`E2E-${suffix}`.slice(0, 60))
    await page.getByLabel(new RegExp(`^${S.org.emirate}`)).selectOption({ label: 'Dubai' })
    await page.getByLabel(S.docs.picker).setInputFiles({ name: 'licence.png', mimeType: 'image/png', buffer: PNG })
    await page.getByRole('button', { name: S.org.submit }).click()

    // The organisation page: pending, with the uploaded licence.
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible()
    // The status badge and the notice both say so.
    await expect(page.getByText(S.org.awaiting)).toHaveCount(2)
    const organizationId = new URL(page.url()).pathname.split('/').pop() as string
    const documents = page.getByRole('region', { name: S.docs.title })
    await expect(documents.getByText('licence.png')).toBeVisible()

    // Preview opens the image in a dialog; Escape closes it.
    await documents.getByRole('button', { name: 'Preview licence.png' }).click()
    const preview = page.getByRole('dialog', { name: S.docs.previewTitle })
    await expect(preview.getByRole('img', { name: 'Preview of licence.png' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(preview).toBeHidden()

    // While the business is under review, its entity admin can remove the file.
    await documents.getByRole('button', { name: S.docs.remove }).click()
    const confirm = page.getByRole('dialog', { name: S.docs.confirmTitle })
    await confirm.getByRole('button', { name: S.docs.remove }).click()
    await expect(documents.getByText(S.docs.removed)).toBeVisible()

    // A platform admin approves it from another session; the applicant is told over the live socket.
    const ready = liveSocketReady(page)
    await page.reload()
    await ready
    const admin = await adminApi(await playwright.request.newContext({
      baseURL: testInfo.project.use.baseURL, ignoreHTTPSErrors: true,
    }))
    const approved = await admin.request.post(`/api/v1/admin/organizations/${organizationId}/approve`, {
      headers: { 'X-CSRF-Token': admin.csrf },
    })
    expect(approved.status(), 'approve').toBe(200)
    await expect(page.getByRole('status').filter({ hasText: `${name} was approved.` })).toBeVisible()

    // The notification centre lists it as unread until it is marked as read.
    await page.getByRole('button', { name: /^Notifications/ }).click()
    const inbox = page.getByRole('region', { name: S.notices.panel })
    const notice = inbox.getByRole('listitem').filter({ hasText: `${name} was approved.` })
    await expect(notice).toContainText(S.notices.unreadSuffix.trim())
    await notice.getByRole('button', { name: S.notices.markRead }).click()
    await expect(notice.getByRole('button', { name: S.notices.markUnread })).toBeVisible()
    await admin.request.dispose()
  })
})
