import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

import { expect, test, type Page } from '@playwright/test'

const fixture = (name: string): string =>
  fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url))

// Recording uses WebCodecs H.264 + AAC; the installed desktop Chrome channel
// is the supported target (bundled Chromium lacks those encoders on Windows).
test.use({ channel: 'chrome' })

interface DisplayProbeWindow {
  __displayProbe?: {
    requests: number
    constraints: unknown
    stream: MediaStream | null
  }
}

async function openSong(page: Page, name = 'long-tone.mp3'): Promise<void> {
  await page.goto('/')
  const fileChooserPromise = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: '选择本地歌曲' }).click()
  const fileChooser = await fileChooserPromise
  await fileChooser.setFiles(fixture(name))
  await expect(page.getByRole('main', { name: '歌词海报舞台' })).toBeVisible()
}

async function installFakeDisplay(
  page: Page,
  behavior: 'ok' | 'cancel' | 'fail' = 'ok',
): Promise<void> {
  await page.addInitScript((mode) => {
    const probe = { requests: 0, constraints: null as unknown, stream: null as MediaStream | null }
    Object.assign(window, { __displayProbe: probe })
    const mediaDevices = navigator.mediaDevices
    if (!mediaDevices) {
      return
    }
    Object.defineProperty(mediaDevices, 'getDisplayMedia', {
      configurable: true,
      value: async (constraints?: MediaStreamConstraints) => {
        probe.requests += 1
        probe.constraints = constraints ?? null
        if (mode === 'cancel') {
          throw new DOMException('Permission dismissed', 'NotAllowedError')
        }
        if (mode === 'fail') {
          throw new DOMException('No screen source', 'NotFoundError')
        }
        const canvas = document.createElement('canvas')
        canvas.width = 1280
        canvas.height = 720
        const context = canvas.getContext('2d')
        if (context === null) {
          throw new Error('no 2d context')
        }
        const started = performance.now()
        const draw = (): void => {
          const t = (performance.now() - started) / 1000
          context.fillStyle = '#101820'
          context.fillRect(0, 0, 1280, 720)
          context.fillStyle = '#e8c37a'
          context.beginPath()
          context.arc(180 + ((t * 120) % 900), 360, 90, 0, Math.PI * 2)
          context.fill()
          context.fillStyle = '#f4ecdf'
          context.font = '56px sans-serif'
          context.fillText('SYNTHETIC SCREEN', 160, 180)
          requestAnimationFrame(draw)
        }
        draw()
        const stream = canvas.captureStream(30)
        probe.stream = stream
        return stream
      },
    })
  }, behavior)
}

async function displayRequests(page: Page): Promise<number> {
  return page.evaluate(
    () => (window as unknown as DisplayProbeWindow).__displayProbe?.requests ?? 0,
  )
}

async function displayTrackState(page: Page): Promise<string | null> {
  return page.evaluate(() => {
    const probe = (window as unknown as DisplayProbeWindow).__displayProbe
    return probe?.stream?.getVideoTracks()[0]?.readyState ?? null
  })
}

async function isFullscreen(page: Page): Promise<boolean> {
  return page.evaluate(() => document.fullscreenElement !== null)
}

function readAvc1Dimensions(bytes: Buffer): { width: number; height: number } | null {
  const tag = Buffer.from('avc1', 'latin1')
  let index = bytes.indexOf(tag)
  while (index !== -1) {
    if (index + 32 <= bytes.length) {
      const width = bytes.readUInt16BE(index + 28)
      const height = bytes.readUInt16BE(index + 30)
      if (width > 0 && height > 0) {
        return { width, height }
      }
    }
    index = bytes.indexOf(tag, index + 4)
  }
  return null
}

test('places the record button under settings and playback, then records a complete 3840×2160 MP4 from start to finish', async ({
  page,
}) => {
  test.setTimeout(90_000)
  await installFakeDisplay(page)
  await openSong(page, 'long-tone.mp3')

  const settingsBox = await page.getByRole('button', { name: '设置' }).boundingBox()
  const playBox = await page.getByRole('button', { name: '播放', exact: true }).boundingBox()
  const record = page.getByRole('button', { name: '录制视频' })
  const recordBox = await record.boundingBox()
  expect(settingsBox).not.toBeNull()
  expect(playBox).not.toBeNull()
  expect(recordBox).not.toBeNull()
  expect(playBox!.y).toBeGreaterThan(settingsBox!.y)
  expect(recordBox!.y).toBeGreaterThan(playBox!.y)
  expect(recordBox!.x).toBeCloseTo(playBox!.x, 0)

  const downloadPromise = page.waitForEvent('download', { timeout: 60_000 })
  await record.click()

  await expect(page.locator('[data-pure-mode="true"]')).toBeVisible()
  await expect.poll(() => isFullscreen(page)).toBe(true)
  await expect(page.getByRole('button', { name: '录制视频' })).toHaveCount(0)
  await expect(page.locator('.ui-control-anchor')).toHaveCount(0)
  await expect.poll(async () => (await displayRequests(page)) >= 1).toBe(true)

  const constraints = await page.evaluate(() => {
    const probe = (window as unknown as DisplayProbeWindow).__displayProbe
    return probe?.constraints as {
      video?: { cursor?: unknown }
      audio?: unknown
      preferCurrentTab?: unknown
    } | null
  })
  expect(constraints).not.toBeNull()
  expect(constraints?.audio).toBe(false)
  expect(constraints?.video?.cursor).toBe('never')
  expect(constraints?.preferCurrentTab).toBe(true)

  // Real playback has started before the global shortcuts are exercised.
  await expect(page.getByText('00:01 / 00:03', { exact: true })).toBeVisible({ timeout: 15000 })
  await page.keyboard.press('h')
  await expect(page.locator('[data-pure-mode="true"]')).toBeVisible()
  await page.keyboard.press('r')
  await page.keyboard.press(' ')
  await page.waitForTimeout(150)
  await expect(page.locator('.top-meta__time')).not.toHaveText('00:00 / 00:03')
  await expect(page.locator('[data-pure-mode="true"]')).toBeVisible()

  const download = await downloadPromise
  expect(download.suggestedFilename()).toMatch(
    /^Melo Player - Long Synthetic Tone - \d{8}-\d{6}\.mp4$/,
  )
  const outputPath = test.info().outputPath('melo-recording.mp4')
  await download.saveAs(outputPath)
  const bytes = await readFile(outputPath)
  expect(bytes.length).toBeGreaterThan(10_000)
  expect(bytes.subarray(4, 8).toString('latin1')).toBe('ftyp')
  expect(bytes.includes(Buffer.from('mp4a', 'latin1'))).toBe(true)
  expect(readAvc1Dimensions(bytes)).toEqual({ width: 3840, height: 2160 })
  const audioRms = await page.evaluate(async (base64: string) => {
    const raw = atob(base64)
    const data = new Uint8Array(raw.length)
    for (let i = 0; i < raw.length; i++) data[i] = raw.charCodeAt(i)
    const context = new OfflineAudioContext(2, 48000, 48000)
    const buffer = await context.decodeAudioData(data.buffer)
    const samples = buffer.getChannelData(0)
    let sum = 0
    for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i]
    return {
      channels: buffer.numberOfChannels,
      seconds: buffer.duration,
      rms: Math.sqrt(sum / samples.length),
    }
  }, bytes.toString('base64'))
  expect(audioRms.channels).toBeGreaterThan(0)
  expect(audioRms.seconds).toBeGreaterThan(2.5)
  expect(audioRms.rms).toBeGreaterThan(0.001)

  await expect(page.locator('[data-pure-mode="false"]')).toBeVisible()
  await expect.poll(() => isFullscreen(page)).toBe(false)
  await expect(page.getByRole('button', { name: '录制视频' })).toBeEnabled()
  await expect(
    page.getByText(/录制完成，已自动下载 Melo Player - Long Synthetic Tone -/),
  ).toBeVisible()
  await expect.poll(() => displayTrackState(page)).toBe('ended')
  await expect(page.locator('.poster-experience')).not.toHaveClass(/is-recording/)

  await page.getByRole('button', { name: '关闭录制提示' }).click()
  await expect(page.getByText(/录制完成，已自动下载/)).toHaveCount(0)
})

test('fails before asking for a share when MP4 H.264 + AAC is unsupported', async ({ page }) => {
  await installFakeDisplay(page)
  await page.addInitScript(() => {
    Object.defineProperty(VideoEncoder, 'isConfigSupported', {
      configurable: true,
      value: async () => ({ supported: false }),
    })
  })
  await openSong(page)
  await page.getByRole('button', { name: '录制视频' }).click()

  const alert = page.getByRole('alert')
  await expect(alert).toContainText('不支持录制 MP4（H.264 + AAC）视频')
  await expect(alert).toContainText('OBS')
  await expect(alert).toContainText('降低规格')
  expect(await displayRequests(page)).toBe(0)
  expect(await isFullscreen(page)).toBe(false)
  await expect(page.locator('[data-pure-mode="false"]')).toBeVisible()
  await expect(page.getByRole('button', { name: '录制视频' })).toBeEnabled()

  await page.getByRole('button', { name: '关闭录制提示' }).click()
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('cancelling the share chooser leaves the stage untouched and explains that nothing was recorded', async ({
  page,
}) => {
  await installFakeDisplay(page, 'cancel')
  await openSong(page)
  await page.getByRole('button', { name: '录制视频' }).click()

  await expect(page.getByText('已取消屏幕共享，未开始录制。')).toBeVisible()
  expect(await isFullscreen(page)).toBe(false)
  await expect(page.locator('[data-pure-mode="false"]')).toBeVisible()
  await expect(page.getByRole('button', { name: '录制视频' })).toBeEnabled()
  await expect(page.locator('.poster-play')).toBeEnabled()
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('reports a non-cancellation share failure with OBS/lower-spec advice and no state change', async ({
  page,
}) => {
  await installFakeDisplay(page, 'fail')
  await openSong(page)
  await page.getByRole('button', { name: '录制视频' }).click()

  const alert = page.getByRole('alert')
  await expect(alert).toContainText('无法开始屏幕共享')
  await expect(alert).toContainText('OBS')
  await expect(alert).toContainText('降低规格')
  expect(await isFullscreen(page)).toBe(false)
  await expect(page.locator('[data-pure-mode="false"]')).toBeVisible()
  await expect(page.getByRole('button', { name: '录制视频' })).toBeEnabled()
})

test('Escape cancels the locked recording, restores UI/fullscreen, discards the partial video and frees the capture', async ({
  page,
}) => {
  test.setTimeout(60_000)
  await installFakeDisplay(page)
  await openSong(page)
  const downloads: string[] = []
  page.on('download', (download) => {
    downloads.push(download.suggestedFilename())
  })

  await page.getByRole('button', { name: '录制视频' }).click()
  await expect(page.locator('[data-pure-mode="true"]')).toBeVisible()
  await expect.poll(() => isFullscreen(page)).toBe(true)
  await expect.poll(async () => (await displayRequests(page)) >= 1).toBe(true)
  await page.waitForTimeout(300)
  await page.keyboard.press('Escape')

  await expect(page.locator('[data-pure-mode="false"]')).toBeVisible()
  await expect.poll(() => isFullscreen(page)).toBe(false)
  await expect(page.getByText('已取消录制，未保存视频。')).toBeVisible()
  await expect(page.getByRole('button', { name: '录制视频' })).toBeEnabled()
  await expect.poll(() => displayTrackState(page)).toBe('ended')
  await expect(page.locator('.poster-experience')).not.toHaveClass(/is-recording/)
  await page.waitForTimeout(400)
  expect(downloads).toEqual([])
  await expect(page.locator('.poster-play')).toBeEnabled()
})

test('exiting fullscreen cancels through the same cleanup path without saving a video', async ({
  page,
}) => {
  test.setTimeout(60_000)
  await installFakeDisplay(page)
  await openSong(page)
  const downloads: string[] = []
  page.on('download', (download) => {
    downloads.push(download.suggestedFilename())
  })

  await page.getByRole('button', { name: '录制视频' }).click()
  await expect(page.locator('[data-pure-mode="true"]')).toBeVisible()
  await expect.poll(() => isFullscreen(page)).toBe(true)
  await page.waitForTimeout(300)
  await page.evaluate(async () => {
    await document.exitFullscreen()
  })

  await expect(page.locator('[data-pure-mode="false"]')).toBeVisible()
  await expect(page.getByText('已取消录制，未保存视频。')).toBeVisible()
  await expect(page.getByRole('button', { name: '录制视频' })).toBeEnabled()
  await expect.poll(() => displayTrackState(page)).toBe('ended')
  await page.waitForTimeout(400)
  expect(downloads).toEqual([])
})

test('stopping the shared screen mid-recording aborts, restores UI and shows a failure notice', async ({
  page,
}) => {
  test.setTimeout(60_000)
  await installFakeDisplay(page)
  await openSong(page)

  await page.getByRole('button', { name: '录制视频' }).click()
  await expect(page.locator('[data-pure-mode="true"]')).toBeVisible()
  await expect.poll(() => isFullscreen(page)).toBe(true)
  await page.waitForTimeout(400)
  await page.evaluate(() => {
    const probe = (window as unknown as DisplayProbeWindow).__displayProbe
    probe?.stream?.getVideoTracks()[0]?.stop()
  })

  await expect(page.locator('[data-pure-mode="false"]')).toBeVisible()
  const alert = page.getByRole('alert')
  await expect(alert).toContainText('屏幕共享已停止')
  await expect(alert).toContainText('OBS')
  await expect(alert).toContainText('降低规格')
  await expect.poll(() => isFullscreen(page)).toBe(false)
  await expect(page.getByRole('button', { name: '录制视频' })).toBeEnabled()
  await expect(page.locator('.poster-play')).toBeEnabled()
})
