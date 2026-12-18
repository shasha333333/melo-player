import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'

import { logPageDiagnostics, withFailureDiagnostics } from './playwright-diagnostics.mjs'

const repoRoot = dirname(dirname(fileURLToPath(import.meta.url)))
const outDir = join(tmpdir(), 'melo-layout-check')
mkdirSync(outDir, { recursive: true })
const fixture = (name) => join(repoRoot, 'e2e', 'fixtures', name)
const appUrl = process.env.MELO_URL ?? 'http://127.0.0.1:5173/'

const browser = await chromium.launch()
const context = await browser.newContext({
  viewport: { width: 1440, height: 810 },
  deviceScaleFactor: 1,
})
const page = await context.newPage()

try {
  await withFailureDiagnostics(page, 'layout check', async () => {
    await page.goto(appUrl)
    const chooserPromise = page.waitForEvent('filechooser')
    await page.getByRole('button', { name: '选择本地歌曲' }).click()
    const chooser = await chooserPromise
    // Use a fixture that is long enough to observe playback and pause safely.
    await chooser.setFiles(fixture('long-tone.mp3'))
    await page.getByRole('heading', { level: 1, name: 'Long Synthetic Tone' }).waitFor()

    await page.getByRole('button', { name: '设置' }).click()
    const panel = page.getByRole('complementary', { name: '设置面板' })
    await panel.waitFor({ state: 'visible' })
    await page.screenshot({ path: join(outDir, 'drawer-light.png') })
    await panel.getByRole('checkbox', { name: '底部 1px 幽灵呼吸线' }).check()
    await page.getByRole('button', { name: '设置' }).click()

    await page.getByRole('button', { name: '播放' }).click()
    const pauseButton = page.getByRole('button', { name: '暂停' })
    await pauseButton.waitFor({ state: 'visible' })
    await page.waitForFunction(() => {
      const sheen = document.querySelector('.cover-sheen')
      const ghost = document.querySelector('.ghost-line-wrap')
      return (
        sheen !== null &&
        Number.parseFloat(getComputedStyle(sheen).opacity) > 0.1 &&
        ghost !== null &&
        getComputedStyle(ghost).visibility === 'visible'
      )
    })
    await logPageDiagnostics(page, 'playing (fixed script)')

    await pauseButton.click()
    await page.getByRole('button', { name: '继续播放' }).waitFor({ state: 'visible' })
    await logPageDiagnostics(page, 'paused (fixed script)')
    await page.screenshot({ path: join(outDir, 'ghost-light.png') })

    await page.getByRole('button', { name: '设置' }).click()
    await page.getByRole('complementary', { name: '设置面板' }).waitFor({ state: 'visible' })
    await page.screenshot({ path: join(outDir, 'drawer-ghost-open.png') })
    await page.getByRole('button', { name: '设置' }).click()
    await page.keyboard.press('h')
    await page.getByRole('button', { name: '设置' }).waitFor({ state: 'detached' })
    await page.screenshot({ path: join(outDir, 'pure-light.png') })
  })
  console.log(outDir)
} finally {
  await browser.close()
}
