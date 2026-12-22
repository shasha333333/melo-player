import { expect, test } from '@playwright/test'

test('opens the Melo Player application shell', async ({ page }) => {
  await page.goto('/')

  await expect(page).toHaveTitle('Melo Player')
  await expect(page.getByRole('heading', { level: 1, name: 'Melo Player' })).toBeVisible()
  await expect(page.getByText('本地优先的歌词海报播放器')).toBeVisible()
})

test('keeps the start screen when a last-played record has no authorized music folder', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'melo-player.last-played.v1',
      JSON.stringify({ schemaVersion: 1, fileName: 'Artist - Song.mp3' }),
    )
  })
  await page.goto('/')

  await expect(page.getByRole('heading', { level: 1, name: 'Melo Player' })).toBeVisible()
  await expect(page.getByRole('button', { name: '选择本地歌曲' })).toBeVisible()
  await expect(page.getByRole('main', { name: '歌词海报舞台' })).toHaveCount(0)
})
