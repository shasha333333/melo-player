import { fileURLToPath } from 'node:url'

import { expect, test } from '@playwright/test'

const fixture = (name: string): string =>
  fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url))

test('chooses a local audio file and opens the paused poster stage with parsed tags', async ({
  page,
}) => {
  await page.goto('/')

  const fileChooserPromise = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: '选择本地歌曲' }).click()
  const fileChooser = await fileChooserPromise

  expect(fileChooser.isMultiple()).toBe(false)
  await fileChooser.setFiles(fixture('synthetic-dawn.mp3'))

  await expect(page.getByRole('heading', { level: 1, name: 'Synthetic Dawn' })).toBeVisible()
  await expect(page.getByText('Test Artist // 2026')).toBeVisible()
  await expect(page.getByText('Synthetic Album')).toBeVisible()
  await expect(page.getByText('No.')).toHaveCount(0)
  await expect(page.getByRole('button', { name: '选择本地歌曲' })).toHaveCount(0)
})

test('falls back to the filename when the chosen audio has no title tag', async ({ page }) => {
  await page.goto('/')

  const fileChooserPromise = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: '选择本地歌曲' }).click()
  const fileChooser = await fileChooserPromise
  await fileChooser.setFiles(fixture('untagged-tone.mp3'))

  await expect(page.getByRole('heading', { level: 1, name: 'untagged-tone' })).toBeVisible()
  await expect(page.getByText('untagged-tone.mp3')).toHaveCount(0)
})

test('reads embedded tags from a FLAC file', async ({ page }) => {
  await page.goto('/')

  const fileChooserPromise = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: '选择本地歌曲' }).click()
  const fileChooser = await fileChooserPromise
  await fileChooser.setFiles(fixture('synthetic-dawn.flac'))

  await expect(page.getByRole('heading', { level: 1, name: 'Synthetic Dawn' })).toBeVisible()
  await expect(page.getByText('Test Artist // 2026')).toBeVisible()
  await expect(page.getByText('Synthetic Album')).toBeVisible()
})

test('keeps the start screen with a visible error when the chosen file is not valid audio', async ({
  page,
}) => {
  await page.goto('/')

  const fileChooserPromise = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: '选择本地歌曲' }).click()
  const fileChooser = await fileChooserPromise
  await fileChooser.setFiles(fixture('corrupt.mp3'))

  const alert = page.getByRole('alert')
  await expect(alert).toBeVisible()
  await expect(alert).toContainText('corrupt.mp3')
  await expect(page.getByRole('heading', { level: 1, name: 'Melo Player' })).toBeVisible()
  await expect(page.getByRole('button', { name: '选择本地歌曲' })).toBeEnabled()
})

test('rejects a truncated audio file even though its metadata headers are readable', async ({
  page,
}) => {
  await page.goto('/')

  const fileChooserPromise = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: '选择本地歌曲' }).click()
  const fileChooser = await fileChooserPromise
  await fileChooser.setFiles(fixture('truncated-dawn.mp3'))

  const alert = page.getByRole('alert')
  await expect(alert).toBeVisible()
  await expect(alert).toContainText('truncated-dawn.mp3')
  await expect(page.getByRole('heading', { level: 1, name: 'Melo Player' })).toBeVisible()
  await expect(page.getByRole('heading', { level: 1, name: 'Synthetic Dawn' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: '选择本地歌曲' })).toBeEnabled()
})
