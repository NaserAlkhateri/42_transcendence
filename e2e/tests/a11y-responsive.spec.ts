import type { Page } from '@playwright/test'

import { expect, mainNav, test } from '../support/fixtures'
import { VINS } from '../support/data'
import { S } from '../support/strings'

async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow, `page ${page.url()} scrolls sideways by ${overflow}px`).toBeLessThanOrEqual(0)
}

test.describe('keyboard and focus', () => {
  test('skip link moves focus to the main content', async ({ page, browserName }) => {
    await page.goto('/')
    // WebKit-style "Tab skips links" does not apply to the three engines here; Firefox and Chromium tab to links.
    await page.keyboard.press('Tab')
    const skip = page.getByRole('link', { name: S.skipLink })
    await expect(skip, `first Tab stop in ${browserName}`).toBeFocused()
    await expect(skip).toBeVisible()
    await page.keyboard.press('Enter')
    await expect(page.locator('#main')).toBeFocused()
  })

  test('modal traps focus, closes with Escape and returns focus', async ({ page }) => {
    await page.goto('/design-system')
    const opener = page.getByRole('button', { name: 'Open modal' })
    await opener.click()
    const dialog = page.getByRole('dialog', { name: 'Example modal' })
    await expect(dialog).toBeVisible()
    // Focus is inside the dialog, and stays there while tabbing.
    await expect.poll(() => dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true)
    for (let i = 0; i < 4; i += 1) {
      await page.keyboard.press('Tab')
      const inside = await dialog.evaluate((d) => d.contains(document.activeElement) || document.activeElement === document.body)
      expect(inside, `Tab ${i + 1} left the dialog`).toBe(true)
    }
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await expect(opener).toBeFocused()
  })

  test('the Close button closes the modal', async ({ page }) => {
    await page.goto('/design-system')
    await page.getByRole('button', { name: 'Open modal' }).click()
    const dialog = page.getByRole('dialog', { name: 'Example modal' })
    await dialog.getByRole('button', { name: S.admin.closeDialog }).click()
    await expect(dialog).toBeHidden()
  })
})

test.describe('responsive layout @mobile', () => {
  test.use({ viewport: { width: 375, height: 812 } })

  test('public pages do not scroll sideways at 375 px @mobile', async ({ page }) => {
    for (const path of ['/', `/vehicles/${VINS.flagged}`, '/login', '/signup', '/privacy', '/terms?lang=ar', '/no-such-page']) {
      await page.goto(path)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await expectNoHorizontalOverflow(page)
    }
  })

  test('the menu button opens the navigation at 375 px @mobile', async ({ page }) => {
    await page.goto('/')
    const nav = await mainNav(page)
    await expect(nav.getByRole('link', { name: S.nav.logIn })).toBeVisible()
    await expect(nav.getByRole('button', { name: 'Close menu' })).toHaveAttribute('aria-expanded', 'true')
  })

  test('signed-in pages do not scroll sideways at 375 px @mobile', async ({ page, loginAs }) => {
    await loginAs('admin')
    for (const path of ['/admin/records', '/admin/users', '/admin/organizations', '/admin/flags', '/admin/audit', '/admin/api-keys', '/watchlist']) {
      await page.goto(path)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await expectNoHorizontalOverflow(page)
    }
  })

  test('workshop pages do not scroll sideways at 375 px @mobile', async ({ page, loginAs }) => {
    await loginAs('falconAdmin')
    for (const path of ['/workshop/records/new', '/workshop/corrections', '/workshop/records', '/workshop/records/import', '/dashboard']) {
      await page.goto(path)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await expectNoHorizontalOverflow(page)
    }
  })
})
