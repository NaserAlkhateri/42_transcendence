import { test as base, expect, type Page } from '@playwright/test'

import { ACCOUNTS, PASSWORD, randomPassword, type Account } from './data'

type Fixtures = {
  /** Console messages matching these patterns do not fail the test (for specs that provoke an error on purpose). */
  allowedConsoleErrors: RegExp[]
  /** Fails the test when the page logs a console error or warning, or throws an uncaught exception. */
  consoleGuard: void
  /** Signs the browser context in as a seeded demo account through the API (fast, no UI). */
  loginAs: (account: Account) => Promise<void>
  /** Creates and signs in a brand-new consumer through the API, so tests that change user data never collide. */
  freshConsumer: () => Promise<{ email: string; password: string }>
}

export const test = base.extend<Fixtures>({
  allowedConsoleErrors: [[], { option: true }],
  consoleGuard: [
    async ({ page, allowedConsoleErrors }, use, testInfo) => {
      const problems: string[] = []
      page.on('console', (message) => {
        // The evaluation sheet asks for a console without errors or warnings.
        if (message.type() !== 'error' && message.type() !== 'warning') return
        const text = `${message.text()} (${message.location().url})`
        if (!allowedConsoleErrors.some((pattern) => pattern.test(text))) problems.push(`console.${message.type()}: ${text}`)
      })
      page.on('pageerror', (error) => problems.push(`uncaught: ${error.message}`))
      await use()
      if (problems.length) await testInfo.attach('console-errors', { body: problems.join('\n') })
      expect(problems, 'the page logged errors').toEqual([])
    },
    { auto: true },
  ],
  loginAs: async ({ page }, use) => {
    await use(async (account) => {
      const csrf = await page.request.get('/api/v1/auth/csrf')
      expect(csrf.ok()).toBeTruthy()
      const { csrf_token } = (await csrf.json()) as { csrf_token: string }
      const response = await page.request.post('/api/v1/auth/login', {
        headers: { 'X-CSRF-Token': csrf_token },
        data: { email: ACCOUNTS[account], password: PASSWORD },
      })
      expect(response.status(), `login as ${account}`).toBe(200)
    })
  },
  freshConsumer: async ({ page }, use, testInfo) => {
    await use(async () => {
      const email = `e2e.${testInfo.project.name}.${Date.now()}.${Math.floor(Math.random() * 1e6)}@example.com`
      const password = randomPassword()
      const csrf = await page.request.get('/api/v1/auth/csrf')
      const { csrf_token } = (await csrf.json()) as { csrf_token: string }
      const response = await page.request.post('/api/v1/auth/signup', {
        headers: { 'X-CSRF-Token': csrf_token },
        data: { email, password, full_name: 'E2E Consumer' },
      })
      expect(response.status(), 'signup').toBeLessThan(300)
      return { email, password }
    })
  },
})

export { expect }

/** The header nav. On a phone it is behind the menu button, which this opens when needed. */
export async function mainNav(page: Page) {
  const nav = page.getByRole('navigation', { name: 'Main' })
  const width = page.viewportSize()?.width ?? 1280
  if (width < 768) {
    // Below Tailwind's md breakpoint the links sit behind the menu button, which appears once the session is known.
    const menu = nav.getByRole('button', { name: 'Open menu' })
    await menu.click()
  }
  return nav
}
