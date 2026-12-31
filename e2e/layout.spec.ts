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
  await expect(page.getByRole('main', { name: '歌词海报舞台' })).toBeVisible()
}

async function openSettings(page: Page) {
  await page.getByRole('button', { name: '设置' }).click()
  const panel = page.getByRole('complementary', { name: '设置面板' })
  await expect(panel).toBeVisible()
  return panel
}

async function readRect(locator: Locator) {
  return locator.evaluate((element) => {
    const rect = element.getBoundingClientRect()
    return { x: rect.x, y: rect.y, width: rect.width, height: rect.height }
  })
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

test('switches settings tabs while keeping drafts, folds and scroll position', async ({ page }) => {
  await openSong(page, 'light-cover-song.mp3')
  const panel = await openSettings(page)
  const tab = (name: string) => panel.getByRole('tab', { name })
  await tab('歌曲').click()
  const activePage = panel.getByRole('tabpanel')
  const lyrics = panel.getByRole('textbox', { name: '歌词原文' })
  await lyrics.fill('未提交的歌词')
  await panel.getByRole('button', { name: '上传歌词文件' }).scrollIntoViewIfNeeded()
  const offset = await activePage.evaluate((el) => el.scrollTop)
  expect(offset).toBeGreaterThan(0)

  await tab('歌曲').press('ArrowRight')
  await expect(tab('画面')).toBeFocused()
  await expect(activePage).toHaveAccessibleName('画面')
  await expect(lyrics).toBeHidden()
  await expect(panel.getByRole('combobox', { name: '预设', exact: true })).toBeInViewport()
  await tab('画面').press('End')
  await expect(tab('导出')).toHaveAttribute('aria-selected', 'true')
  await panel.getByRole('heading', { name: '封面导出（4:3）' }).click()
  await tab('画面').click()
  await expect(panel.getByRole('combobox', { name: '明暗主题' })).toBeVisible()
  await expect(panel.getByRole('button', { name: '进入全屏' })).toBeInViewport()
  await tab('导出').click()
  await expect(panel.getByLabel('封面版式')).toBeHidden()

  await tab('导出').press('Home')
  await expect(lyrics).toHaveValue('未提交的歌词')
  expect(await activePage.evaluate((el) => el.scrollTop)).toBe(offset)
})

test('draws a read-only vertical progress rail below the recording control and advances it with playback', async ({
  page,
}) => {
  await page.goto('/')
  await expect(page.locator('.vertical-progress-wrap')).toHaveCount(0)

  const fileChooserPromise = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: '选择本地歌曲' }).click()
  const fileChooser = await fileChooserPromise
  await fileChooser.setFiles(fixture('long-tone.mp3'))
  await expect(page.getByRole('main', { name: '歌词海报舞台' })).toBeVisible()

  const viewport = page.viewportSize()
  if (viewport === null) {
    throw new Error('viewport size unavailable')
  }

  const playbackButton = page.getByRole('button', { name: '播放' })
  const recordingButton = page.getByRole('button', { name: '录制视频' })
  const wrap = page.locator('.vertical-progress-wrap')
  const track = page.locator('.vertical-track')
  const thumb = page.locator('.vertical-thumb')
  const fill = page.locator('.vertical-fill')

  const playbackBox = await readRect(playbackButton)
  const recordingBox = await readRect(recordingButton)
  const wrapBox = await readRect(wrap)
  const trackBox = await readRect(track)
  const thumbBox = await readRect(thumb)
  const axis = playbackBox.x + playbackBox.width / 2

  expect(wrapBox.width).toBe(28)
  expect(wrapBox.x + wrapBox.width / 2).toBeCloseTo(axis)
  expect(wrapBox.y).toBeCloseTo(recordingBox.y + recordingBox.height + 20 + 32)
  expect(wrapBox.y + wrapBox.height).toBeCloseTo(viewport.height - 18)
  expect(trackBox.width).toBe(1)
  expect(trackBox.x + trackBox.width / 2).toBeCloseTo(axis)
  expect(trackBox.y).toBeCloseTo(wrapBox.y)
  expect(trackBox.height).toBeCloseTo(wrapBox.height * 0.75)
  expect(thumbBox.width).toBe(7)
  expect(thumbBox.height).toBe(7)
  expect(thumbBox.x + thumbBox.width / 2).toBeCloseTo(axis)
  expect(thumbBox.y + thumbBox.height / 2).toBeCloseTo(trackBox.y)
  expect((await readRect(fill)).height).toBe(0)

  await playbackButton.click()
  await expect(page.getByRole('button', { name: '暂停' })).toBeVisible()
  await expect.poll(async () => (await readRect(thumb)).y).toBeGreaterThan(thumbBox.y + 4)
  const playingFill = await readRect(fill)
  expect(playingFill.height).toBeGreaterThan(0)
  expect(playingFill.height).toBeLessThan(trackBox.height)

  await expect(page.getByRole('button', { name: '重播' })).toBeVisible({ timeout: 5000 })
  const endedThumb = await readRect(thumb)
  expect(endedThumb.y + endedThumb.height / 2).toBeCloseTo(trackBox.y + trackBox.height)
  expect((await readRect(fill)).height).toBeCloseTo(trackBox.height)
})

test('previews a drag target with mm:ss and commits the seek on release', async ({ page }) => {
  await openSong(page, 'long-tone.mp3')
  const wrap = page.locator('.vertical-progress-wrap')
  const track = page.locator('.vertical-track')
  const thumb = page.locator('.vertical-thumb')
  const label = page.locator('.vertical-progress-label')

  await expect(page.getByText('00:00 / 00:03', { exact: true })).toBeVisible()
  await expect(label).toHaveCount(0)

  const wrapBox = await readRect(wrap)
  const trackBox = await readRect(track)
  const x = wrapBox.x + wrapBox.width / 2
  const midpointY = trackBox.y + trackBox.height / 2
  const targetY = trackBox.y + trackBox.height * 0.75
  const thumbDistanceFrom = async (y: number) => {
    const box = await readRect(thumb)
    return Math.abs(box.y + box.height / 2 - y)
  }

  await page.mouse.move(x, midpointY)
  await page.mouse.down()
  await expect(label).toHaveText('00:01')
  await expect.poll(async () => thumbDistanceFrom(midpointY)).toBeLessThan(1)
  await expect(page.getByRole('button', { name: '播放' })).toBeVisible()
  await expect(page.getByText('00:00 / 00:03', { exact: true })).toBeVisible()

  await page.mouse.move(x - 120, targetY)
  await expect(label).toHaveText('00:02')
  await expect.poll(async () => thumbDistanceFrom(targetY)).toBeLessThan(1)
  await expect(page.getByRole('button', { name: '播放' })).toBeVisible()

  await page.mouse.up()
  await expect(label).toHaveCount(0)
  await expect(page.getByText('00:02 / 00:03', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: '继续播放' })).toBeVisible()

  await page.getByRole('button', { name: '继续播放' }).click()
  await expect(page.getByRole('button', { name: '重播' })).toBeVisible({ timeout: 2500 })
})

test('toggles the single-song queue drawer with L/Q, Esc, arrows and the settings drawer', async ({
  page,
}) => {
  await openSong(page, 'long-tone.mp3')
  const queue = page.locator('.queue-drawer')
  const settingsButton = page.getByRole('button', { name: '设置' })
  const settingsPanel = page.getByRole('complementary', { name: '设置面板' })

  await expect(queue).toBeHidden()
  await page.keyboard.press('q')
  await expect(queue).toBeVisible()
  await expect(queue.getByRole('heading', { name: 'QUEUE' })).toBeVisible()
  await expect(queue.locator('.queue-count')).toHaveText('1')
  await expect(queue.locator('.queue-item')).toHaveCount(1)
  await expect(queue.locator('.queue-item')).toHaveAttribute('aria-current', 'true')
  await expect(queue.locator('.queue-item')).toHaveText('long-tone')
  await expect(queue.getByText('授权音乐文件夹后可显示整个目录。')).toBeVisible()
  await expect(queue.getByText('↑ ↓ 切歌 · / 搜索 · R 随机 · Esc 收起')).toBeVisible()

  await page.keyboard.press('l')
  await expect(queue).toBeHidden()
  await page.keyboard.press('l')
  await expect(queue).toBeVisible()
  await page.keyboard.press('q')
  await expect(queue).toBeHidden()

  await page.keyboard.press('q')
  await expect(queue).toBeVisible()
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('ArrowDown')
  await expect(queue).toBeVisible()
  await expect(queue.locator('.queue-item')).toHaveText('long-tone')
  await expect(page.getByRole('button', { name: '播放', exact: true })).toBeVisible()
  await expect(queue.getByRole('button', { name: '随机播放' })).toBeDisabled()
  await expect(page.getByText('00:00 / 00:03', { exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(queue).toBeHidden()
  await page.keyboard.press('Escape')
  await expect(queue).toBeHidden()

  await page.keyboard.press('q')
  await expect(queue).toBeVisible()
  await settingsButton.click()
  await expect(settingsPanel).toBeVisible()
  await expect(queue).toBeHidden()
  await expect(settingsButton).toHaveAttribute('aria-expanded', 'true')

  await page.keyboard.press('q')
  await expect(queue).toBeVisible()
  await expect(settingsPanel).toBeHidden()
  await expect(settingsButton).toHaveAttribute('aria-expanded', 'false')
  await expect(settingsButton).toBeFocused()

  await page.keyboard.press('h')
  await expect(page.getByRole('main', { name: '歌词海报舞台' })).toHaveAttribute(
    'data-pure-mode',
    'true',
  )
  await expect(queue).toHaveCount(0)
  await page.keyboard.press('h')
  await expect(page.getByRole('main', { name: '歌词海报舞台' })).toHaveAttribute(
    'data-pure-mode',
    'false',
  )
  await expect(queue).toBeHidden()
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
  await panel.getByRole('tab', { name: '画面' }).click()
  const topMeta = panel.getByRole('checkbox', { name: '顶部信息' })
  const subtitle = panel.getByRole('checkbox', { name: '副标题' })
  const lyrics = panel.getByRole('checkbox', { name: '同步歌词' })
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
  await panel.getByRole('tab', { name: '画面' }).click()
  const toggle = panel.getByRole('checkbox', { name: '底部呼吸线' })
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
  await panel.getByRole('tab', { name: '效果' }).click()
  await panel.getByRole('heading', { name: '呼吸动效' }).click()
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

  await panel.getByRole('button', { name: '隐藏界面' }).click()
  await expect(page.getByRole('main', { name: '歌词海报舞台' })).toHaveAttribute(
    'data-pure-mode',
    'true',
  )
  await expect(page.getByText('已进入纯净模式，按 H 键恢复控制界面。')).toBeAttached()
  await expect(page.getByRole('button', { name: '设置' })).toHaveCount(0)
  await expect(page.getByRole('complementary', { name: '设置面板' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: '播放' })).toHaveCount(0)
  await expect(page.locator('.vertical-progress-wrap')).toHaveCount(0)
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
  await expect(page.locator('.vertical-progress-wrap')).toBeVisible()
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
  await panel.getByRole('tab', { name: '效果' }).click()
  await panel.getByRole('heading', { name: '呼吸动效' }).click()
  await expect(panel.getByText(/系统已启用「减少动态」/)).toBeVisible()
  await expect(panel.getByRole('checkbox', { name: /窗影自然光/ })).toBeDisabled()
  await expect(panel.getByRole('slider', { name: '颗粒强度' })).toBeDisabled()
  await panel.getByRole('tab', { name: '画面' }).click()
  await expect(panel.getByRole('checkbox', { name: '顶部信息' })).toBeEnabled()
  await panel.getByRole('checkbox', { name: '底部呼吸线' }).check()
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
  await restoredPanel.getByRole('tab', { name: '效果' }).click()
  await expect(restoredPanel.getByRole('checkbox', { name: /窗影自然光/ })).toBeEnabled()
  await expect(restoredPanel.getByRole('slider', { name: '颗粒强度' })).toBeEnabled()
  await expect(restoredPanel.getByText(/系统已启用「减少动态」/)).toHaveCount(0)
})
