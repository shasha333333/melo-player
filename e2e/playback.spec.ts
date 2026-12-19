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
}

test('shows ready playback controls with zero elapsed time and the total duration', async ({
  page,
}) => {
  await openSong(page, 'synthetic-dawn.mp3')

  await expect(page.getByRole('button', { name: '播放' })).toBeVisible()
  await expect(page.getByText('00:00 / 00:01', { exact: true })).toBeVisible()
})

test('plays real audio to the end, stops without looping, and replays from the start', async ({
  page,
}) => {
  await openSong(page, 'synthetic-dawn.mp3')
  const timecode = page.getByText(/^\d{2}:\d{2} \/ \d{2}:\d{2}$/)

  await page.getByRole('button', { name: '播放' }).click()
  await expect(page.getByRole('button', { name: '暂停' })).toBeVisible()
  await expect(page.getByRole('button', { name: '重播' })).toBeVisible({ timeout: 5000 })
  await expect(timecode).toHaveText('00:01 / 00:01')

  await page.waitForTimeout(500)
  await expect(page.getByRole('button', { name: '重播' })).toBeVisible()
  await expect(timecode).toHaveText('00:01 / 00:01')

  await page.getByRole('button', { name: '重播' }).click()
  await expect(page.getByRole('button', { name: '暂停' })).toBeVisible()
  await expect(timecode).toHaveText('00:00 / 00:01')
  await expect(page.getByRole('button', { name: '重播' })).toBeVisible({ timeout: 5000 })
})

test('pauses at the current audio position, freezes elapsed time, and resumes from there', async ({
  page,
}) => {
  await openSong(page, 'long-tone.mp3')
  const timecode = page.getByText(/^\d{2}:\d{2} \/ \d{2}:\d{2}$/)

  await page.getByRole('button', { name: '播放' }).click()
  await expect(timecode).toHaveText('00:01 / 00:03', { timeout: 2500 })
  await page.getByRole('button', { name: '暂停' }).click()
  await expect(page.getByRole('button', { name: '继续播放' })).toBeVisible()

  const pausedTimecode = await timecode.textContent()
  await page.waitForTimeout(1200)
  await expect(timecode).toHaveText(pausedTimecode ?? '')

  await page.getByRole('button', { name: '继续播放' }).click()
  await expect(page.getByRole('button', { name: '暂停' })).toBeVisible()
  await expect(timecode).toHaveText('00:02 / 00:03', { timeout: 2500 })
  await expect(page.getByRole('button', { name: '重播' })).toBeVisible({ timeout: 5000 })
  await expect(timecode).toHaveText('00:03 / 00:03')
})

test('preserves spaces in text controls without triggering playback', async ({ page }) => {
  await openSong(page, 'long-tone.mp3')
  await page.getByRole('button', { name: '设置' }).click()
  const panel = page.getByRole('complementary', { name: '设置面板' })
  const titleInput = panel.getByRole('textbox', { name: '标题', exact: true })
  const lyricsEditor = panel.getByRole('textbox', { name: '歌词原文' })

  await titleInput.fill('Edited')
  await titleInput.press('Space')
  await expect(titleInput).toBeFocused()
  await expect(titleInput).toHaveValue('Edited ')
  await expect(page.getByRole('heading', { level: 1, name: 'Edited' })).toBeVisible()
  await expect(page.getByRole('button', { name: '播放' })).toBeVisible()

  await lyricsEditor.fill('Typed')
  await lyricsEditor.press('Space')
  await expect(lyricsEditor).toHaveValue('Typed ')
  await expect(page.getByRole('button', { name: '播放' })).toBeVisible()
})

test('replays from the start with r before and after playback has ended', async ({ page }) => {
  await openSong(page, 'long-tone.mp3')
  const timecode = page.getByText(/^\d{2}:\d{2} \/ \d{2}:\d{2}$/)

  await expect(page.getByRole('button', { name: '播放' })).toBeVisible()
  await page.keyboard.press('r')
  await expect(page.getByRole('button', { name: '暂停' })).toBeVisible()
  await expect(timecode).toHaveText('00:00 / 00:03')

  await expect(timecode).toHaveText('00:01 / 00:03', { timeout: 2500 })
  await page.keyboard.press('r')
  await expect(page.getByRole('button', { name: '暂停' })).toBeVisible()
  await expect(timecode).toHaveText('00:00 / 00:03')

  await expect(timecode).toHaveText('00:01 / 00:03', { timeout: 2500 })
  await page.keyboard.press('Space')
  await expect(page.getByRole('button', { name: '继续播放' })).toBeVisible()
  await page.keyboard.press('r')
  await expect(page.getByRole('button', { name: '暂停' })).toBeVisible()
  await expect(timecode).toHaveText('00:00 / 00:03')

  await expect(page.getByRole('button', { name: '重播' })).toBeVisible({ timeout: 5000 })
  await expect(timecode).toHaveText('00:03 / 00:03')
  await page.keyboard.press('r')
  await expect(page.getByRole('button', { name: '暂停' })).toBeVisible()
  await expect(timecode).toHaveText('00:00 / 00:03')
})
