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

async function openSettings(page: Page) {
  await page.getByRole('button', { name: '设置' }).click()
  const panel = page.getByRole('complementary', { name: '设置面板' })
  await expect(panel).toBeVisible()
  return panel
}

async function readGhostCanvas(page: Page) {
  return page.getByRole('main', { name: '歌词海报舞台' }).evaluate((stage) => {
    const canvas = stage.querySelector('.ghost-line-canvas')
    if (!(canvas instanceof HTMLCanvasElement)) {
      throw new Error('ghost line canvas not found')
    }
    const context = canvas.getContext('2d')
    if (context === null) {
      throw new Error('ghost line canvas context unavailable')
    }
    if (canvas.width === 0 || canvas.height === 0) {
      return { width: canvas.width, height: canvas.height, alphaCount: 0, hash: 2166136261 }
    }
    const data = context.getImageData(0, 0, canvas.width, canvas.height).data
    let alphaCount = 0
    let hash = 2166136261
    for (let index = 3; index < data.length; index += 4) {
      if (data[index] > 0) {
        alphaCount += 1
        hash = Math.imul(hash ^ data[index], 16777619) >>> 0
      }
    }
    return { width: canvas.width, height: canvas.height, alphaCount, hash }
  })
}

async function readReducedStyles(page: Page) {
  return page.getByRole('main', { name: '歌词海报舞台' }).evaluate((stage) => {
    const styleOf = (selector: string): CSSStyleDeclaration => {
      const element = stage.querySelector(selector)
      if (!(element instanceof HTMLElement)) {
        throw new Error(`layer not found: ${selector}`)
      }
      return getComputedStyle(element)
    }
    return {
      windowOpacity: styleOf('.window-shadow-layer').opacity,
      coverShadow: styleOf('.cover-frame').boxShadow,
      sheenOpacity: styleOf('.cover-sheen').opacity,
      grainOpacity: styleOf('.grain-canvas').opacity,
    }
  })
}

test('shows an icon-only playback button directly below settings at the same size', async ({
  page,
}) => {
  await openSong(page, 'light-cover-song.mp3')

  const settingsButton = page.getByRole('button', { name: '设置' })
  const playbackButton = page.getByRole('button', { name: '播放' })
  await expect(playbackButton.locator('svg')).toHaveCount(1)
  await expect(playbackButton.locator('span')).toHaveCount(0)

  const settingsBounds = await settingsButton.boundingBox()
  const playbackBounds = await playbackButton.boundingBox()
  if (settingsBounds === null || playbackBounds === null) {
    throw new Error('playback controls are not visible')
  }
  expect(playbackBounds.width).toBe(settingsBounds.width)
  expect(playbackBounds.height).toBe(settingsBounds.height)
  expect(playbackBounds.x).toBe(settingsBounds.x)
  expect(playbackBounds.y).toBe(settingsBounds.y + settingsBounds.height * 1.5)

  await settingsButton.click()
  const panel = page.getByRole('complementary', { name: '设置面板' })
  await expect(panel).toBeVisible()
  const panelBounds = await panel.boundingBox()
  if (panelBounds === null) {
    throw new Error('settings panel is not visible')
  }
  const scrollbarRadius = await panel.evaluate(
    (element) => getComputedStyle(element, '::-webkit-scrollbar-thumb').borderRadius,
  )
  expect(panelBounds.y).toBe(settingsBounds.y)
  expect(panelBounds.x + panelBounds.width).toBe(settingsBounds.x - 10)
  expect(scrollbarRadius).toBe('0px')
})

test('toggles top meta, subtitle and lyrics from the drawer without shifting the stage', async ({
  page,
}) => {
  await openSong(page, 'light-cover-song.mp3')
  const cover = page.getByRole('img', { name: 'Mosaic Morning 的封面' })
  await expect(cover).toBeVisible()
  const coverFrame = cover.locator('..')
  const before = await coverFrame.boundingBox()
  expect(before).not.toBeNull()

  const panel = await openSettings(page)
  const topMeta = panel.getByRole('checkbox', { name: '顶部元信息与时间码' })
  const subtitle = panel.getByRole('checkbox', { name: '副标题' })
  const lyrics = panel.getByRole('checkbox', { name: '单语 LRC 歌词' })
  await expect(topMeta).toBeChecked()

  await topMeta.uncheck()
  await expect(page.getByText('Fixture Artisan // 2026')).toBeHidden()
  await expect(page.getByText('00:00 / 00:01', { exact: true })).toBeHidden()
  expect(await coverFrame.boundingBox()).toEqual(before)
  await topMeta.check()
  await expect(page.getByText('00:00 / 00:01', { exact: true })).toBeVisible()

  const subtitleText = page.getByText('Synthetic Skies')
  await expect(subtitleText).toBeVisible()
  await expect(subtitle).toBeChecked()
  await subtitle.uncheck()
  await expect(subtitleText).toBeHidden()
  expect(await coverFrame.boundingBox()).toEqual(before)
  await subtitle.check()
  await expect(subtitleText).toBeVisible()

  const lyricSlot = page.locator('.lyric-slot')
  await expect(lyricSlot).toBeVisible()
  await expect(lyrics).toBeChecked()
  await lyrics.uncheck()
  await expect(lyricSlot).toBeHidden()
  expect(await coverFrame.boundingBox()).toEqual(before)
  await lyrics.check()
  await expect(lyricSlot).toBeVisible()
})

test('keeps the ghost line hidden by default and draws a clock-driven wave when enabled', async ({
  page,
}) => {
  await openSong(page, 'long-tone.mp3')
  const ghostWrap = page.locator('.ghost-line-wrap')
  await expect(ghostWrap).toBeHidden()
  expect((await readGhostCanvas(page)).alphaCount).toBe(0)

  const panel = await openSettings(page)
  const toggle = panel.getByRole('checkbox', { name: '底部 1px 幽灵呼吸线' })
  await expect(toggle).not.toBeChecked()
  await toggle.check()
  await expect(ghostWrap).toBeVisible()
  await expect.poll(async () => (await readGhostCanvas(page)).alphaCount).toBeGreaterThan(0)
  const pausedWave = await readGhostCanvas(page)
  expect(pausedWave.width).toBeGreaterThan(0)
  expect(pausedWave.height).toBeGreaterThan(0)

  await page.getByRole('button', { name: '播放' }).click()
  await expect(page.getByRole('button', { name: '暂停' })).toBeVisible()
  await expect.poll(async () => (await readGhostCanvas(page)).hash).not.toBe(pausedWave.hash)
  await page.getByRole('button', { name: '暂停' }).click()
  await expect(page.getByRole('button', { name: '继续播放' })).toBeVisible()
  const frozenWave = await readGhostCanvas(page)
  await page.waitForTimeout(500)
  expect(await readGhostCanvas(page)).toEqual(frozenWave)

  await toggle.uncheck()
  await expect(ghostWrap).toBeHidden()
  const clearedWave = await readGhostCanvas(page)
  expect(clearedWave.alphaCount).toBe(0)
  expect(clearedWave.width).toBe(0)
  await toggle.check()
  await expect(ghostWrap).toBeVisible()
  await expect.poll(async () => (await readGhostCanvas(page)).hash).toBe(frozenWave.hash)
})

test('pure mode hides UI controls, closes the drawer, and ignores H inside inputs', async ({
  page,
}) => {
  await openSong(page, 'light-cover-song.mp3')
  const panel = await openSettings(page)
  const slider = panel.getByRole('slider', { name: '窗影浓度' })
  await slider.focus()
  await expect(slider).toBeFocused()
  await page.keyboard.press('h')
  await expect(panel).toBeVisible()
  await expect(page.getByRole('button', { name: '设置' })).toHaveAttribute('aria-expanded', 'true')
  await expect(page.getByRole('main', { name: '歌词海报舞台' })).toHaveAttribute(
    'data-pure-mode',
    'false',
  )

  await panel.getByRole('button', { name: '隐藏 UI (H)' }).click()
  await expect(page.getByRole('main', { name: '歌词海报舞台' })).toHaveAttribute(
    'data-pure-mode',
    'true',
  )
  await expect(page.getByText('已进入纯净模式，按 H 键恢复控制界面。')).toBeAttached()
  await expect(page.getByRole('button', { name: '设置' })).toHaveCount(0)
  await expect(page.getByRole('complementary', { name: '设置面板' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: '播放' })).toHaveCount(0)
  await expect(page.getByRole('heading', { level: 1, name: 'Mosaic Morning' })).toBeVisible()
  await expect(page.getByText('00:00 / 00:01', { exact: true })).toBeVisible()

  await page.keyboard.press('h')
  await expect(page.getByRole('main', { name: '歌词海报舞台' })).toHaveAttribute(
    'data-pure-mode',
    'false',
  )
  const settingsButton = page.getByRole('button', { name: '设置' })
  await expect(settingsButton).toBeVisible()
  await expect(settingsButton).toHaveAttribute('aria-expanded', 'false')
  await expect(page.getByRole('complementary', { name: '设置面板' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: '播放' })).toBeVisible()
  await expect(page.getByText('已退出纯净模式。')).toBeAttached()
})

test('toggles browser fullscreen from the drawer button', async ({ page }) => {
  await openSong(page, 'synthetic-dawn.mp3')
  const panel = await openSettings(page)
  const enterFullscreen = panel.getByRole('button', { name: '进入全屏' })
  await enterFullscreen.click()
  await expect.poll(async () => page.evaluate(() => document.fullscreenElement !== null)).toBe(true)
  const exitFullscreen = panel.getByRole('button', { name: '退出全屏' })
  await exitFullscreen.click()
  await expect
    .poll(async () => page.evaluate(() => document.fullscreenElement !== null))
    .toBe(false)
  await expect(panel.getByRole('button', { name: '进入全屏' })).toBeVisible()
})

test('respects prefers-reduced-motion while playback and timecode still advance', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await openSong(page, 'long-tone.mp3')
  const panel = await openSettings(page)
  await expect(panel.getByText(/系统已启用「减少动态」/)).toBeVisible()
  await expect(panel.getByRole('checkbox', { name: /窗影自然光/ })).toBeDisabled()
  await expect(panel.getByRole('slider', { name: '颗粒强度' })).toBeDisabled()
  await expect(panel.getByRole('checkbox', { name: '顶部元信息与时间码' })).toBeEnabled()
  await panel.getByRole('checkbox', { name: '底部 1px 幽灵呼吸线' }).check()
  await page.getByRole('button', { name: '设置' }).click()

  const initial = await readReducedStyles(page)
  expect(initial.windowOpacity).toBe('0')
  expect(initial.grainOpacity).toBe('0')
  expect(initial.sheenOpacity).toBe('0')
  expect(initial.coverShadow).toContain('rgba(66, 58, 46, 0.14)')
  expect(initial.coverShadow).toContain('26px 56px')
  const initialGhost = await readGhostCanvas(page)
  expect(initialGhost.alphaCount).toBeGreaterThan(0)

  await page.getByRole('button', { name: '播放' }).click()
  await expect(page.getByText('00:01 / 00:03', { exact: true })).toBeVisible({ timeout: 3000 })
  expect(await readReducedStyles(page)).toEqual(initial)
  expect(await readGhostCanvas(page)).toEqual(initialGhost)

  await page.getByRole('button', { name: '暂停' }).click()
  await expect(page.getByRole('button', { name: '继续播放' })).toBeVisible()
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await expect
    .poll(async () => Number((await readReducedStyles(page)).windowOpacity))
    .toBeGreaterThan(0)
  expect(Number((await readReducedStyles(page)).grainOpacity)).toBeGreaterThan(0)
  await page.getByRole('button', { name: '设置' }).click()
  const restoredPanel = page.getByRole('complementary', { name: '设置面板' })
  await expect(restoredPanel.getByRole('checkbox', { name: /窗影自然光/ })).toBeEnabled()
  await expect(restoredPanel.getByRole('slider', { name: '颗粒强度' })).toBeEnabled()
  await expect(restoredPanel.getByText(/系统已启用「减少动态」/)).toHaveCount(0)
})
