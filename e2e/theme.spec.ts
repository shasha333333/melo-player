import { fileURLToPath } from 'node:url'

import { expect, test, type Locator, type Page } from '@playwright/test'

const fixture = (name: string): string =>
  fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url))

async function openSong(page: Page, fileName: string): Promise<void> {
  await page.goto('/')
  const fileChooserPromise = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: '选择本地歌曲' }).click()
  const fileChooser = await fileChooserPromise
  await fileChooser.setFiles(fixture(fileName))
}

function cssVariable(locator: Locator, name: string): Promise<string> {
  return locator.evaluate(
    (element, variableName) => getComputedStyle(element).getPropertyValue(variableName).trim(),
    name,
  )
}

function computedStyle(locator: Locator, property: string): Promise<string> {
  return locator.evaluate(
    (element, propertyName) => getComputedStyle(element).getPropertyValue(propertyName),
    property,
  )
}

function stageOf(page: Page): Locator {
  return page.getByRole('main', { name: '歌词海报舞台' })
}

async function openSettings(page: Page): Promise<Locator> {
  const toggle = page.getByRole('button', { name: '设置' })
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
  const panel = page.getByRole('complementary', { name: '设置面板' })
  await expect(panel).toBeVisible()
  return panel
}

test('shows an embedded light cover and derives the follow-cover light-paper tint', async ({
  page,
}) => {
  await openSong(page, 'light-cover-song.mp3')

  await expect(page.getByRole('heading', { level: 1, name: 'Mosaic Morning' })).toBeVisible()
  const stage = stageOf(page)
  await expect(stage).toHaveAttribute('data-theme-strategy', 'follow-cover')
  await expect(stage).toHaveAttribute('data-polarity', 'light-paper')
  await expect(stage).toHaveClass(/light-paper/)

  const cover = page.getByRole('img', { name: 'Mosaic Morning 的封面' })
  await expect(cover).toBeVisible()
  await expect
    .poll(() => cover.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth))
    .toBe(128)
  await expect(page.getByRole('img', { name: '暂无封面' })).toHaveCount(0)

  expect(await cssVariable(stage, '--bg-center')).toBe('#eee5d4')
  expect(await cssVariable(stage, '--bg-edge')).toBe('#ddd9cf')
  expect(await cssVariable(stage, '--shadow-rgb')).toBe('66, 58, 46')
  expect(await computedStyle(stage, 'color')).toBe('rgb(42, 40, 37)')
  await expect.poll(() => computedStyle(stage, 'background-image')).toContain('rgb(238, 229, 212)')

  const panel = await openSettings(page)
  await panel.getByRole('tab', { name: '外观' }).click()
  const followCover = panel.getByRole('button', { name: '跟随封面' })
  const lightPaper = panel.getByRole('button', { name: '亮纸' })
  const darkGallery = panel.getByRole('button', { name: '暗场' })
  await expect(followCover).toHaveAttribute('aria-pressed', 'true')
  await expect(lightPaper).toHaveAttribute('aria-pressed', 'false')
  await expect(darkGallery).toHaveAttribute('aria-pressed', 'false')
  await expect(panel.getByText('未检测到内嵌封面')).toHaveCount(0)

  await page.getByRole('button', { name: '设置' }).click()
  await expect(page.getByRole('complementary', { name: '设置面板' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: '设置' })).toHaveAttribute('aria-expanded', 'false')
})

test('shows a neutral placeholder and a non-blocking missing-cover hint when the audio has no cover', async ({
  page,
}) => {
  await openSong(page, 'synthetic-dawn.mp3')

  await expect(page.getByRole('heading', { level: 1, name: 'Synthetic Dawn' })).toBeVisible()
  const placeholder = page.getByRole('img', { name: '暂无封面' })
  await expect(placeholder).toBeVisible()
  await expect(placeholder).toContainText('暂无封面')
  await expect(page.getByRole('img', { name: /的封面$/ })).toHaveCount(0)

  const frameText = (await placeholder.locator('..').innerText()).toLowerCase()
  expect(frameText).not.toContain('white album')
  expect(frameText).not.toContain('beatles')
  expect(frameText).not.toContain('0000102')

  const stage = stageOf(page)
  await expect(stage).toHaveAttribute('data-theme-strategy', 'follow-cover')
  await expect(stage).toHaveAttribute('data-polarity', 'light-paper')
  expect(await cssVariable(stage, '--bg-center')).toBe('#f4f2ec')
  expect(await cssVariable(stage, '--bg-edge')).toBe('#eae6dc')

  const panel = await openSettings(page)
  await expect(panel.getByText('未检测到内嵌封面，当前显示中性占位封面。')).toBeVisible()
  await panel.getByRole('tab', { name: '外观' }).click()
  await expect(panel.getByRole('button', { name: '跟随封面' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(page.getByRole('button', { name: '播放' })).toBeEnabled()
})

test('applies dark-gallery tokens for a dark cover and switches manual themes without losing cover-derived follow-cover', async ({
  page,
}) => {
  await openSong(page, 'dark-cover-song.mp3')

  await expect(page.getByRole('heading', { level: 1, name: 'Midnight Study' })).toBeVisible()
  const stage = stageOf(page)
  const coverImage = page.getByRole('img', { name: 'Midnight Study 的封面' })
  await expect(coverImage).toBeVisible()
  const coverFrame = coverImage.locator('..')
  await expect(stage).toHaveAttribute('data-theme-strategy', 'follow-cover')
  await expect(stage).toHaveAttribute('data-polarity', 'dark-gallery')
  await expect(stage).toHaveClass(/dark-gallery/)

  expect(await cssVariable(stage, '--bg-center')).toBe('#181e28')
  expect(await cssVariable(stage, '--bg-edge')).toBe('#090c11')
  expect(await cssVariable(stage, '--ink-primary')).toBe('#ece7dc')
  expect(await cssVariable(stage, '--shadow-rgb')).toBe('0, 0, 0')
  await expect.poll(() => computedStyle(stage, 'color')).toBe('rgb(236, 231, 220)')
  await expect.poll(() => computedStyle(stage, 'background-image')).toContain('rgb(24, 30, 40)')
  await expect.poll(() => computedStyle(coverFrame, 'box-shadow')).toContain('rgba(0, 0, 0, 0.647)')

  const panel = await openSettings(page)
  await panel.getByRole('tab', { name: '外观' }).click()
  const followCover = panel.getByRole('button', { name: '跟随封面' })
  const lightPaper = panel.getByRole('button', { name: '亮纸' })
  const darkGallery = panel.getByRole('button', { name: '暗场' })
  await expect(followCover).toHaveAttribute('aria-pressed', 'true')

  await lightPaper.click()
  await expect(stage).toHaveAttribute('data-theme-strategy', 'light-paper')
  await expect(stage).toHaveAttribute('data-polarity', 'light-paper')
  await expect(stage).not.toHaveClass(/dark-gallery/)
  await expect(lightPaper).toHaveAttribute('aria-pressed', 'true')
  await expect(followCover).toHaveAttribute('aria-pressed', 'false')
  expect(await cssVariable(stage, '--bg-center')).toBe('#f4f2ec')
  expect(await cssVariable(stage, '--bg-edge')).toBe('#eae6dc')
  expect(await cssVariable(stage, '--shadow-rgb')).toBe('66, 58, 46')
  await expect.poll(() => computedStyle(stage, 'background-image')).toContain('rgb(244, 242, 236)')
  await expect
    .poll(() => computedStyle(coverFrame, 'box-shadow'))
    .toContain('rgba(66, 58, 46, 0.153)')

  await darkGallery.click()
  await expect(stage).toHaveAttribute('data-theme-strategy', 'dark-gallery')
  await expect(stage).toHaveAttribute('data-polarity', 'dark-gallery')
  await expect(stage).toHaveClass(/dark-gallery/)
  await expect(darkGallery).toHaveAttribute('aria-pressed', 'true')
  expect(await cssVariable(stage, '--bg-center')).toBe('#161513')
  expect(await cssVariable(stage, '--bg-edge')).toBe('#0a0908')
  expect(await cssVariable(stage, '--shadow-rgb')).toBe('0, 0, 0')
  await expect.poll(() => computedStyle(stage, 'background-image')).toContain('rgb(22, 21, 19)')
  await expect.poll(() => computedStyle(coverFrame, 'box-shadow')).toContain('rgba(0, 0, 0, 0.647)')

  await followCover.click()
  await expect(stage).toHaveAttribute('data-theme-strategy', 'follow-cover')
  await expect(stage).toHaveAttribute('data-polarity', 'dark-gallery')
  await expect(followCover).toHaveAttribute('aria-pressed', 'true')
  expect(await cssVariable(stage, '--bg-center')).toBe('#181e28')
  expect(await cssVariable(stage, '--bg-edge')).toBe('#090c11')
  expect(await cssVariable(stage, '--shadow-rgb')).toBe('0, 0, 0')
})

test('forces dark-gallery manually from a light cover and returns to the light derived tint', async ({
  page,
}) => {
  await openSong(page, 'light-cover-song.mp3')

  const stage = stageOf(page)
  const coverFrame = page.getByRole('img', { name: 'Mosaic Morning 的封面' }).locator('..')
  const panel = await openSettings(page)

  await panel.getByRole('tab', { name: '外观' }).click()
  await panel.getByRole('button', { name: '暗场' }).click()
  await expect(stage).toHaveAttribute('data-theme-strategy', 'dark-gallery')
  await expect(stage).toHaveAttribute('data-polarity', 'dark-gallery')
  await expect(stage).toHaveClass(/dark-gallery/)
  expect(await cssVariable(stage, '--bg-center')).toBe('#161513')
  expect(await cssVariable(stage, '--bg-edge')).toBe('#0a0908')
  expect(await cssVariable(stage, '--ink-primary')).toBe('#ece7dc')
  expect(await cssVariable(stage, '--shadow-rgb')).toBe('0, 0, 0')
  await expect.poll(() => computedStyle(stage, 'color')).toBe('rgb(236, 231, 220)')
  await expect.poll(() => computedStyle(coverFrame, 'box-shadow')).toContain('rgba(0, 0, 0, 0.647)')
  await expect(page.getByRole('img', { name: 'Mosaic Morning 的封面' })).toBeVisible()

  await panel.getByRole('button', { name: '跟随封面' }).click()
  await expect(stage).toHaveAttribute('data-theme-strategy', 'follow-cover')
  await expect(stage).toHaveAttribute('data-polarity', 'light-paper')
  await expect(stage).not.toHaveClass(/dark-gallery/)
  expect(await cssVariable(stage, '--bg-center')).toBe('#eee5d4')
  expect(await cssVariable(stage, '--bg-edge')).toBe('#ddd9cf')
  expect(await cssVariable(stage, '--shadow-rgb')).toBe('66, 58, 46')
  await expect.poll(() => computedStyle(stage, 'background-image')).toContain('rgb(238, 229, 212)')
  await expect
    .poll(() => computedStyle(coverFrame, 'box-shadow'))
    .toContain('rgba(66, 58, 46, 0.153)')
})
