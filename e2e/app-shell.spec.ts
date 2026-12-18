import { expect, test } from '@playwright/test'

test('opens the Melo Player application shell', async ({ page }) => {
  await page.goto('/')

  await expect(page).toHaveTitle('Melo Player')
  await expect(page.getByRole('heading', { level: 1, name: 'Melo Player' })).toBeVisible()
  await expect(page.getByText('本地优先的歌词海报播放器')).toBeVisible()
})
