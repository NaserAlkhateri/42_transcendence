import { randomPassword } from '../support/data'
import { expect, test } from '../support/fixtures'
import { S } from '../support/strings'

test.describe('profile', () => {
  test('change the name and the password, then sign in with the new password', async ({ page, freshConsumer, playwright }, testInfo) => {
    const { email, password } = await freshConsumer()
    await page.goto('/profile')
    await expect(page.getByRole('heading', { level: 1, name: S.profile.heading })).toBeVisible()

    const fullName = page.getByLabel(new RegExp(`^${S.profile.fullName}`))
    await fullName.fill('Fatima Al Zaabi')
    await page.getByRole('button', { name: S.profile.saveName }).click()
    await expect(page.getByText(S.profile.nameSaved)).toBeVisible()
    await page.reload()
    await expect(page.getByLabel(new RegExp(`^${S.profile.fullName}`))).toHaveValue('Fatima Al Zaabi')

    // A mismatched confirmation is caught before the API, and focus moves to the field to fix.
    const next = randomPassword()
    await page.getByLabel(new RegExp(`^${S.profile.current}`)).fill(password)
    await page.getByLabel(new RegExp(`^${S.profile.next}`)).fill(next)
    await page.getByLabel(new RegExp(`^${S.profile.confirm}`)).fill(`${next}x`)
    await page.getByRole('button', { name: S.profile.changePassword }).click()
    await expect(page.getByLabel(new RegExp(`^${S.profile.confirm}`))).toBeFocused()

    await page.getByLabel(new RegExp(`^${S.profile.confirm}`)).fill(next)
    await page.getByRole('button', { name: S.profile.changePassword }).click()
    await expect(page.getByText(S.profile.passwordChanged)).toBeVisible()

    // The new password works from a fresh session.
    const other = await playwright.request.newContext({ baseURL: testInfo.project.use.baseURL, ignoreHTTPSErrors: true })
    const { csrf_token } = (await (await other.get('/api/v1/auth/csrf')).json()) as { csrf_token: string }
    const login = await other.post('/api/v1/auth/login', { headers: { 'X-CSRF-Token': csrf_token }, data: { email, password: next } })
    expect(login.status()).toBe(200)
    await other.dispose()
  })
})

test.describe('language', () => {
  test('switch to Arabic: the whole layout mirrors, the choice is kept, and English comes back @mobile', async ({ page }) => {
    await page.goto('/')
    const html = page.locator('html')
    await expect(html).toHaveAttribute('dir', 'ltr')

    await page.getByRole('button', { name: S.language.arabic }).click()
    await expect(html).toHaveAttribute('dir', 'rtl')
    await expect(html).toHaveAttribute('lang', 'ar')
    await expect(page.getByRole('heading', { level: 1, name: S.language.arabicHeading })).toBeVisible()

    // Mirrored, not only right-aligned text: the logo moves to the right-hand side of the header.
    const logo = await page.getByRole('link', { name: 'سجل', exact: true }).boundingBox()
    const switcher = await page.getByRole('button', { name: S.language.english }).boundingBox()
    expect(logo && switcher && logo.x > switcher.x).toBeTruthy()
    // VINs stay left-to-right inside the Arabic page.
    await expect(page.getByRole('textbox').first()).toHaveAttribute('dir', 'ltr')

    await page.reload()
    await expect(html).toHaveAttribute('dir', 'rtl')

    await page.getByRole('button', { name: S.language.english }).click()
    await expect(html).toHaveAttribute('dir', 'ltr')
    await expect(page.getByRole('heading', { level: 1, name: S.home.heading })).toBeVisible()
  })
})
