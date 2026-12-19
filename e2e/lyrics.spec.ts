import { fileURLToPath } from 'node:url'

import { expect, test, type Page } from '@playwright/test'

const fixture = (name: string): string =>
  fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url))

async function openSong(page: Page, fileName: string): Promise<void> {
  await page.goto('/')
  const fileChooserPromise = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: '选择本地歌曲' }).click()
  const fileChooser = await fileChooserPromise
  await fileChooser.setFiles(fixture(fileName))
  await expect(page.getByRole('main', { name: '歌词海报舞台' })).toBeVisible()
}

test('switches embedded timed lyrics with the audio clock, freezes on pause, and holds the last line', async ({
  page,
}) => {
  await openSong(page, 'timed-lyrics.flac')
  await expect(page.getByRole('heading', { level: 1, name: 'Timed Lyrics Tone' })).toBeVisible()
  const active = page.locator('.lyric-active')
  const previous = page.locator('.lyric-prev')
  const activeIncoming = active.locator('.lyric-active__line--incoming')

  await expect(active).toHaveText('')
  await expect(previous).toHaveText('')

  await page.getByRole('button', { name: '播放' }).click()
  await expect(activeIncoming).toHaveText('First synthetic line', { timeout: 3000 })
  await expect(previous).toHaveText('')
  await expect(activeIncoming).toHaveText('Second synthetic line', { timeout: 3000 })
  await expect(active.locator('.lyric-line__outgoing')).toHaveText('First synthetic line')
  await expect(active.locator('.lyric-line__outgoing')).toHaveCount(0)
  await expect(active).toHaveText('Second synthetic line')
  await expect(previous).toHaveText('First synthetic line')

  await page.getByRole('button', { name: '暂停' }).click()
  await expect(page.getByRole('button', { name: '继续播放' })).toBeVisible()
  await expect(active).toHaveText('Second synthetic line')
  await expect(previous).toHaveText('First synthetic line')
  await page.waitForTimeout(500)
  await expect(active).toHaveText('Second synthetic line')
  await expect(previous).toHaveText('First synthetic line')

  await page.getByRole('button', { name: '继续播放' }).click()
  await expect(active).toHaveText('Third synthetic line', { timeout: 3000 })
  await expect(previous).toHaveText('Second synthetic line')
  await expect(active).toHaveText('Fourth synthetic line', { timeout: 3000 })
  await expect(previous).toHaveText('Third synthetic line')

  await expect(page.getByRole('button', { name: '重播' })).toBeVisible({ timeout: 4000 })
  await expect(active).toHaveText('Fourth synthetic line')
  await expect(previous).toHaveText('Third synthetic line')
})

test('keeps the stage clean for a song without embedded lyrics', async ({ page }) => {
  await openSong(page, 'synthetic-dawn.mp3')
  const active = page.locator('.lyric-active')
  const previous = page.locator('.lyric-prev')

  await expect(active).toHaveText('')
  await expect(previous).toHaveText('')
  await page.getByRole('button', { name: '播放' }).click()
  await expect(page.getByRole('button', { name: '重播' })).toBeVisible({ timeout: 4000 })
  await expect(active).toHaveText('')
  await expect(previous).toHaveText('')
})
