import { fileURLToPath } from 'node:url'

import { expect, test, type Page } from '@playwright/test'

const fixture = (name: string): string =>
  fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url))

interface MotionStyles {
  readonly windowOpacity: string
  readonly windowTransform: string
  readonly coverShadow: string
  readonly sheenOpacity: string
  readonly sheenTransform: string
  readonly grainOpacity: string
  readonly grainSignature: string
}

async function openSong(page: Page, fileName: string): Promise<void> {
  await page.goto('/')
  const fileChooserPromise = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: '选择本地歌曲' }).click()
  const fileChooser = await fileChooserPromise
  await fileChooser.setFiles(fixture(fileName))
  await expect(page.getByRole('main', { name: '歌词海报舞台' })).toBeVisible()
}

async function readMotionStyles(page: Page): Promise<MotionStyles> {
  return page.getByRole('main', { name: '歌词海报舞台' }).evaluate((stage) => {
    if (!(stage instanceof HTMLElement)) {
      throw new Error('poster stage not found')
    }

    const styleOf = (selector: string): CSSStyleDeclaration => {
      const element = stage.querySelector(selector)
      if (!(element instanceof HTMLElement)) {
        throw new Error(`motion layer not found: ${selector}`)
      }
      return getComputedStyle(element)
    }

    const canvas = stage.querySelector('.grain-canvas')
    if (!(canvas instanceof HTMLCanvasElement)) {
      throw new Error('grain canvas not found')
    }
    const context = canvas.getContext('2d')
    if (context === null) {
      throw new Error('grain canvas context unavailable')
    }
    const pixels = context.getImageData(0, 0, 8, 1).data
    const windowShadow = styleOf('.window-shadow-layer')
    const coverFrame = styleOf('.cover-frame')
    const sheen = styleOf('.cover-sheen')
    const grain = styleOf('.grain-canvas')

    return {
      windowOpacity: windowShadow.opacity,
      windowTransform: windowShadow.transform,
      coverShadow: coverFrame.boxShadow,
      sheenOpacity: sheen.opacity,
      sheenTransform: sheen.transform,
      grainOpacity: grain.opacity,
      grainSignature: Array.from(pixels).join(','),
    }
  })
}

test('drives all four motion layers from the audio clock and freezes them on pause', async ({
  page,
}) => {
  await openSong(page, 'long-tone.mp3')

  const ready = await readMotionStyles(page)
  expect(Number(ready.windowOpacity)).toBeGreaterThan(0)
  expect(Number(ready.sheenOpacity)).toBe(0)
  expect(Number(ready.grainOpacity)).toBeGreaterThan(0)
  expect(ready.coverShadow).toContain('rgba(66, 58, 46,')

  await page.getByRole('button', { name: '播放' }).click()
  await expect(page.getByRole('button', { name: '暂停' })).toBeVisible()
  await expect
    .poll(async () => (await readMotionStyles(page)).windowTransform)
    .not.toBe(ready.windowTransform)
  await expect
    .poll(async () => (await readMotionStyles(page)).coverShadow)
    .not.toBe(ready.coverShadow)
  await expect
    .poll(async () => Number((await readMotionStyles(page)).sheenOpacity))
    .toBeGreaterThan(0.05)
  await expect
    .poll(async () => (await readMotionStyles(page)).grainSignature)
    .not.toBe(ready.grainSignature)

  await page.getByRole('button', { name: '暂停' }).click()
  await expect(page.getByRole('button', { name: '继续播放' })).toBeVisible()
  const paused = await readMotionStyles(page)
  await page.waitForTimeout(650)
  expect(await readMotionStyles(page)).toEqual(paused)

  await page.getByRole('button', { name: '继续播放' }).click()
  await expect(page.getByRole('button', { name: '暂停' })).toBeVisible()
  await expect
    .poll(async () => (await readMotionStyles(page)).grainSignature)
    .not.toBe(paused.grainSignature)
  await expect
    .poll(async () => (await readMotionStyles(page)).windowTransform)
    .not.toBe(paused.windowTransform)
})

test('toggles each motion layer off into its static state and re-enables it from the drawer', async ({
  page,
}) => {
  await openSong(page, 'long-tone.mp3')
  await page.getByRole('button', { name: '播放' }).click()
  await expect
    .poll(async () => Number((await readMotionStyles(page)).sheenOpacity))
    .toBeGreaterThan(0.05)
  await page.getByRole('button', { name: '暂停' }).click()
  await expect(page.getByRole('button', { name: '继续播放' })).toBeVisible()

  await page.getByRole('button', { name: '设置' }).click()
  const panel = page.getByRole('complementary', { name: '设置面板' })
  await expect(panel).toBeVisible()
  await panel.getByRole('tab', { name: '效果' }).click()
  await panel.getByRole('heading', { name: '呼吸动效' }).click()
  const enabled = await readMotionStyles(page)
  expect(Number(enabled.windowOpacity)).toBeGreaterThan(0)
  expect(Number(enabled.sheenOpacity)).toBeGreaterThan(0.05)

  const windowShadow = panel.getByRole('checkbox', { name: /窗影自然光/ })
  await expect(windowShadow).toBeChecked()
  await windowShadow.uncheck()
  await expect.poll(async () => Number((await readMotionStyles(page)).windowOpacity)).toBe(0)
  expect((await readMotionStyles(page)).windowTransform).toBe('matrix(1, 0, 0, 1, 0, 0)')
  await windowShadow.check()
  await expect
    .poll(async () => (await readMotionStyles(page)).windowOpacity)
    .toBe(enabled.windowOpacity)
  expect((await readMotionStyles(page)).windowTransform).toBe(enabled.windowTransform)

  const breath = panel.getByRole('checkbox', { name: /封面投影微呼吸/ })
  await expect(breath).toBeChecked()
  await breath.uncheck()
  await expect
    .poll(async () => (await readMotionStyles(page)).coverShadow)
    .toContain('rgba(66, 58, 46, 0.14)')
  expect((await readMotionStyles(page)).coverShadow).toContain('26px 56px')
  await breath.check()
  await expect
    .poll(async () => (await readMotionStyles(page)).coverShadow)
    .toBe(enabled.coverShadow)

  const grain = panel.getByRole('checkbox', { name: /棉纸颗粒微动/ })
  await expect(grain).toBeChecked()
  await grain.uncheck()
  await expect.poll(async () => Number((await readMotionStyles(page)).grainOpacity)).toBe(0)
  await grain.check()
  await expect
    .poll(async () => (await readMotionStyles(page)).grainOpacity)
    .toBe(enabled.grainOpacity)
  expect((await readMotionStyles(page)).grainSignature).toBe(enabled.grainSignature)

  const sheen = panel.getByRole('checkbox', { name: /压印斜向扫光/ })
  await expect(sheen).toBeChecked()
  await sheen.uncheck()
  await expect.poll(async () => Number((await readMotionStyles(page)).sheenOpacity)).toBe(0)
  await sheen.check()
  await expect
    .poll(async () => (await readMotionStyles(page)).sheenOpacity)
    .toBe(enabled.sheenOpacity)
  expect((await readMotionStyles(page)).sheenTransform).toBe(enabled.sheenTransform)
})

test('updates slider readouts and live layer styles from the motion drawer', async ({ page }) => {
  await openSong(page, 'long-tone.mp3')
  await page.getByRole('button', { name: '设置' }).click()
  const panel = page.getByRole('complementary', { name: '设置面板' })
  await expect(panel).toBeVisible()
  await panel.getByRole('tab', { name: '效果' }).click()
  await panel.getByRole('heading', { name: '呼吸动效' }).click()

  const motion = panel.getByRole('region', { name: '呼吸动效' })
  const shadowOpacity = motion.getByRole('slider', { name: '窗影浓度' })
  await expect(shadowOpacity).toHaveAttribute('min', '2')
  await expect(shadowOpacity).toHaveAttribute('max', '26')
  await expect(shadowOpacity).toHaveValue('9')
  await expect(shadowOpacity).toHaveAttribute('aria-valuetext', '9%')
  await expect(motion.getByText('9%', { exact: true })).toBeVisible()
  await shadowOpacity.fill('20')
  await expect(shadowOpacity).toHaveValue('20')
  await expect(shadowOpacity).toHaveAttribute('aria-valuetext', '20%')
  await expect(motion.getByText('20%', { exact: true })).toBeVisible()
  await expect
    .poll(async () => Number((await readMotionStyles(page)).windowOpacity))
    .toBeCloseTo(0.156, 3)
  await shadowOpacity.fill('2')
  await expect
    .poll(async () => Number((await readMotionStyles(page)).windowOpacity))
    .toBeCloseTo(0.016, 3)
  await shadowOpacity.fill('26')
  await expect
    .poll(async () => Number((await readMotionStyles(page)).windowOpacity))
    .toBeCloseTo(0.203, 3)
  await expect(motion.getByText('26%', { exact: true })).toBeVisible()

  const breathAmplitude = panel.getByRole('slider', { name: '呼吸幅度' })
  await expect(breathAmplitude).toHaveAttribute('min', '20')
  await expect(breathAmplitude).toHaveAttribute('max', '180')
  await expect(breathAmplitude).toHaveValue('100')
  await expect(breathAmplitude).toHaveAttribute('aria-valuetext', '100%')
  await expect(motion.getByText('100%', { exact: true })).toBeVisible()
  const shadowBefore = (await readMotionStyles(page)).coverShadow
  await breathAmplitude.fill('150')
  await expect(breathAmplitude).toHaveValue('150')
  await expect(breathAmplitude).toHaveAttribute('aria-valuetext', '150%')
  await expect(motion.getByText('150%', { exact: true })).toBeVisible()
  await expect.poll(async () => (await readMotionStyles(page)).coverShadow).not.toBe(shadowBefore)
  expect((await readMotionStyles(page)).coverShadow).toContain('32.1px')
  await breathAmplitude.fill('180')
  await expect(breathAmplitude).toHaveAttribute('aria-valuetext', '180%')
  await expect(motion.getByText('180%', { exact: true })).toBeVisible()
  await breathAmplitude.fill('20')
  await expect(breathAmplitude).toHaveAttribute('aria-valuetext', '20%')
  expect((await readMotionStyles(page)).coverShadow).not.toBe(shadowBefore)

  const grainOpacity = panel.getByRole('slider', { name: '颗粒强度' })
  await expect(grainOpacity).toHaveAttribute('min', '1')
  await expect(grainOpacity).toHaveAttribute('max', '14')
  await expect(grainOpacity).toHaveValue('5')
  await expect(grainOpacity).toHaveAttribute('aria-valuetext', '5%')
  await expect(motion.getByText('5%', { exact: true })).toBeVisible()
  await grainOpacity.fill('12')
  await expect(grainOpacity).toHaveValue('12')
  await expect(grainOpacity).toHaveAttribute('aria-valuetext', '12%')
  await expect(motion.getByText('12%', { exact: true })).toBeVisible()
  await expect
    .poll(async () => Number((await readMotionStyles(page)).grainOpacity))
    .toBeCloseTo(0.12, 3)
  await grainOpacity.fill('14')
  await expect
    .poll(async () => Number((await readMotionStyles(page)).grainOpacity))
    .toBeCloseTo(0.14, 3)
  await grainOpacity.fill('1')
  await expect(motion.getByText('1%', { exact: true })).toBeVisible()
  await expect
    .poll(async () => Number((await readMotionStyles(page)).grainOpacity))
    .toBeCloseTo(0.01, 3)
})

test('uses real playback energy to lift the cover shadow beyond the breath-only ceiling', async ({
  page,
}) => {
  await openSong(page, 'long-tone.mp3')
  await page.getByRole('button', { name: '播放' }).click()
  await expect(page.getByRole('button', { name: '暂停' })).toBeVisible()

  const firstShadowAlpha = async (): Promise<number> => {
    const shadow = (await readMotionStyles(page)).coverShadow
    const match = shadow.match(/rgba\(66, 58, 46, ([0-9.]+)\)/)
    return match === null ? 0 : Number(match[1])
  }

  // With amplitude 1 and light-paper, breath alone tops out at 0.1875 alpha;
  // any reading above the ceiling comes from the live analyser energy term.
  await expect.poll(firstShadowAlpha, { timeout: 5000 }).toBeGreaterThan(0.19)
})
