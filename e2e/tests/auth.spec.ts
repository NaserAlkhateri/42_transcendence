import { expect, mainNav, test } from '../support/fixtures'
import { ACCOUNTS, PASSWORD, VINS } from '../support/data'
import { S } from '../support/strings'

test.describe('authentication', () => {
  test('sign up, log out and log back in', async ({ page }, testInfo) => {
    const email = `e2e.${testInfo.project.name}.${Date.now()}@example.com`
    const password = 'E2e-password-123'
    await page.goto('/')
    await (await mainNav(page)).getByRole('link', { name: S.nav.signUp }).click()
    await expect(page.getByRole('heading', { level: 1, name: S.auth.signupHeading })).toBeVisible()
    await page.getByLabel(S.auth.fullName).fill('E2E Tester')
    await page.getByLabel(S.auth.email).fill(email)
    await page.getByLabel(S.auth.password).fill(password)
    await page.getByRole('button', { name: S.auth.signUpButton }).click()
    await expect(page).toHaveURL(/\/profile$/)

    await (await mainNav(page)).getByRole('button', { name: S.nav.logOut }).click()
    await expect(page).toHaveURL(/\/$/)
    await expect((await mainNav(page)).getByRole('link', { name: S.nav.logIn })).toBeVisible()

    await (await mainNav(page)).getByRole('link', { name: S.nav.logIn }).click()
    await page.getByLabel(S.auth.email).fill(email)
    await page.getByLabel(S.auth.password).fill(password)
    await page.getByRole('button', { name: S.auth.logInButton }).click()
    await expect(page).toHaveURL(/\/profile$/)
  })

  test.describe(() => {
    // The browser itself logs the expected 401 response as a console error.
    test.use({ allowedConsoleErrors: [/status of 401.*\/api\/v1\/auth\/login/] })
    test('wrong password shows an error and stays on login', async ({ page }) => {
    await page.goto('/login')
    await page.getByLabel(S.auth.email).fill(ACCOUNTS.consumer)
    await page.getByLabel(S.auth.password).fill('not-the-password')
    await page.getByRole('button', { name: S.auth.logInButton }).click()
    await expect(page.getByText('Email or password is incorrect.')).toBeVisible()
    await expect(page).toHaveURL(/\/login$/)
    })
  })

  test('a protected page redirects to login and back', async ({ page }) => {
    await page.goto('/watchlist')
    await expect(page).toHaveURL(/\/login$/)
    await page.getByLabel(S.auth.email).fill(ACCOUNTS.consumer)
    await page.getByLabel(S.auth.password).fill(PASSWORD)
    await page.getByRole('button', { name: S.auth.logInButton }).click()
    await expect(page).toHaveURL(/\/watchlist$/)
    await expect(page.getByRole('heading', { level: 1, name: S.watchlist.heading })).toBeVisible()
  })

  test('guest Watch link logs in and returns to the vehicle', async ({ page }) => {
    await page.goto(`/vehicles/${VINS.empty}`)
    await page.getByRole('link', { name: S.timeline.guestWatch }).click()
    await page.getByLabel(S.auth.email).fill(ACCOUNTS.consumer)
    await page.getByLabel(S.auth.password).fill(PASSWORD)
    await page.getByRole('button', { name: S.auth.logInButton }).click()
    await expect(page).toHaveURL(new RegExp(`/vehicles/${VINS.empty}$`))
  })
})

test.describe('role guards', () => {
  test('consumer sees no admin or workshop links and is denied admin pages', async ({ page, loginAs }) => {
    await loginAs('consumer')
    await page.goto('/')
    const nav = await mainNav(page)
    await expect(nav.getByRole('link', { name: S.nav.watchlist })).toBeVisible()
    await expect(nav.getByRole('link', { name: S.nav.users })).toHaveCount(0)
    await expect(nav.getByRole('link', { name: S.nav.addRecord })).toHaveCount(0)
    for (const path of ['/admin/users', '/admin/audit', '/workshop/records/new']) {
      await page.goto(path)
      await expect(page.getByRole('heading', { level: 1, name: S.guard.denied })).toBeVisible()
    }
  })

  test('workshop staff are denied admin pages but see workshop tools', async ({ page, loginAs }) => {
    await loginAs('falconStaff')
    await page.goto('/')
    const nav = await mainNav(page)
    await expect(nav.getByRole('link', { name: S.nav.addRecord })).toBeVisible()
    await page.goto('/admin/organizations')
    await expect(page.getByRole('heading', { level: 1, name: S.guard.denied })).toBeVisible()
  })

  test('platform admin sees every admin link', async ({ page, loginAs }) => {
    await loginAs('admin')
    await page.goto('/')
    const nav = await mainNav(page)
    for (const name of [S.nav.organisations, S.nav.users, S.nav.records, S.nav.apiKeys, S.nav.flags, S.nav.auditLog]) {
      await expect(nav.getByRole('link', { name, exact: true })).toBeVisible()
    }
  })
})
