import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

import { expect, test } from '@playwright/test'

const fixture = (name: string): string =>
  fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url))

test('lists the authorized directory queue and switches tracks with arrow keys and row clicks', async ({
  page,
}) => {
  const [alphaBytes, betaBytes, gammaBytes] = await Promise.all([
    readFile(fixture('long-tone.mp3')),
    readFile(fixture('timed-lyrics.flac')),
    readFile(fixture('untagged-tone.mp3')),
  ])

  await page.addInitScript(
    ({ alpha, beta, gamma }) => {
      const decode = (encoded: string) =>
        Uint8Array.from(atob(encoded), (character) => character.charCodeAt(0))
      const alphaFile = new File([decode(alpha)], 'A - Alpha Song.mp3', { type: 'audio/mpeg' })
      const betaFile = new File([decode(beta)], 'B - Beta Song.flac', { type: 'audio/flac' })
      const gammaFile = new File([decode(gamma)], 'C - Gamma Song.mp3', { type: 'audio/mpeg' })
      const files = [betaFile, gammaFile, alphaFile]
      const entries = new Map(
        files.map((file) => [
          file.name,
          {
            kind: 'file' as const,
            name: file.name,
            getFile: async () => file,
          },
        ]),
      )
      const notesEntry = {
        kind: 'file' as const,
        name: 'notes.txt',
        getFile: async () => new File(['notes'], 'notes.txt', { type: 'text/plain' }),
      }
      const nestedEntry = {
        kind: 'directory' as const,
        name: 'Nested',
        values: () => {
          throw new Error('The directory queue must not recurse into subdirectories.')
        },
      }
      const directoryHandle = {
        kind: 'directory' as const,
        name: 'Queue Music',
        queryPermission: async () => 'granted' as const,
        requestPermission: async () => 'granted' as const,
        resolve: async (handle: { readonly name: string }) =>
          handle.name === alphaFile.name ? [alphaFile.name] : null,
        getFileHandle: async () => {
          throw new DOMException('The file does not exist.', 'NotFoundError')
        },
        async *values() {
          for (const entry of [...entries.values(), notesEntry, nestedEntry]) {
            yield entry
          }
        },
      }

      Object.defineProperty(window, 'showDirectoryPicker', {
        configurable: true,
        value: async () => directoryHandle,
      })
      Object.defineProperty(window, 'showOpenFilePicker', {
        configurable: true,
        value: async () => [entries.get(alphaFile.name)],
      })
    },
    {
      alpha: alphaBytes.toString('base64'),
      beta: betaBytes.toString('base64'),
      gamma: gammaBytes.toString('base64'),
    },
  )

  await page.goto('/')
  await page.getByRole('button', { name: '选择音乐文件夹并授权读写' }).click()
  await expect(
    page.getByRole('button', { name: '更换音乐文件夹，当前为Queue Music' }),
  ).toBeVisible()
  await page.getByRole('button', { name: '选择本地歌曲' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Long Synthetic Tone' })).toBeVisible()

  const settings = page.getByRole('button', { name: '设置', exact: true })
  await settings.click()
  await page.getByRole('combobox', { name: '预设', exact: true }).selectOption('bloom')
  const stage = page.getByRole('main')
  await page.getByRole('combobox', { name: '舞台布局' }).selectOption('split')
  await page.getByRole('combobox', { name: '背景', exact: true }).selectOption('ink')
  await page.getByRole('tab', { name: '效果' }).click()
  await page.getByRole('combobox', { name: '可视化', exact: true }).selectOption('wave')
  await settings.click()
  const readMix = () => page.evaluate(() => JSON.parse(localStorage.getItem('melo.atmosphere') ?? 'null'))
  const mix = await readMix()
  expect(mix).toMatchObject({ background: 'ink', lyrics: 'bloom', visualizer: 'wave', arrangement: 'split' })

  const queue = page.locator('.queue-drawer')
  const rows = queue.locator('.queue-item')
  await page.keyboard.press('q')
  await expect(queue).toBeVisible()
  await expect(queue.locator('.queue-count')).toHaveText('3')
  await expect(queue.locator('.queue-item__title')).toHaveText([
    'Alpha Song',
    'Beta Song',
    'Gamma Song',
  ])
  await expect(rows.nth(0)).toHaveAttribute('aria-current', 'true')

  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('heading', { level: 1, name: 'Timed Lyrics Tone' })).toBeVisible()
  await expect(page.getByRole('button', { name: '继续播放' })).toBeVisible()
  await expect(page.getByText('00:00 / 00:05', { exact: true })).toBeVisible()
  await expect(rows.nth(1)).toHaveAttribute('aria-current', 'true')
  await expect(stage).toHaveAttribute('data-arrangement', 'split')
  await expect(rows.nth(0)).not.toHaveAttribute('aria-current', 'true')
  await expect(queue.locator('.queue-item__status')).toHaveCount(0)

  await queue.getByRole('button', { name: 'Beta Song' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Timed Lyrics Tone' })).toBeVisible()
  await expect(page.getByRole('button', { name: '继续播放' })).toBeVisible()
  await expect(page.getByText('00:00 / 00:05', { exact: true })).toBeVisible()

  await queue.getByRole('button', { name: 'Alpha Song' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Long Synthetic Tone' })).toBeVisible()
  await expect(page.getByRole('button', { name: '继续播放' })).toBeVisible()
  await expect(rows.nth(0)).toHaveAttribute('aria-current', 'true')

  await page.getByRole('button', { name: '继续播放' }).click()
  await expect(page.getByRole('button', { name: '暂停' })).toBeVisible()

  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('heading', { level: 1, name: 'Timed Lyrics Tone' })).toBeVisible()
  await expect(page.getByRole('button', { name: '暂停' })).toBeVisible()
  await expect(rows.nth(1)).toHaveAttribute('aria-current', 'true')
  await expect(queue).toBeVisible()

  await page.keyboard.press('ArrowUp')
  await expect(page.getByRole('heading', { level: 1, name: 'Long Synthetic Tone' })).toBeVisible()
  await expect(page.getByRole('button', { name: '暂停' })).toBeVisible()
  await expect(rows.nth(0)).toHaveAttribute('aria-current', 'true')
  await expect(queue).toBeVisible()

  // Switching from timed lyrics to an instrumental must keep the rendered layout too.
  await expect(stage).toHaveAttribute('data-arrangement', 'split')
  await page.keyboard.press('Space')
  await expect(page.getByRole('button', { name: '继续播放' })).toBeVisible()
  await page.keyboard.press('r')
  await expect(rows.nth(0)).not.toHaveAttribute('aria-current', 'true')
  await expect(queue.locator('.queue-item[aria-current="true"]')).toHaveCount(1)
  await expect(page.getByRole('button', { name: '继续播放' })).toBeVisible()
  await expect(stage).toHaveAttribute('data-arrangement', 'split')
  expect(await readMix()).toEqual(mix)

  // Simulate a second shortcut trying to click the hidden shuffle button on R.
  const previous = rows.nth(await rows.nth(1).getAttribute('aria-current') === 'true' ? 1 : 2)
  await page.evaluate(() => {
    document.addEventListener('keydown', (event) => {
      if (event.key === 'r') document.querySelector<HTMLButtonElement>('button[aria-label="随机搭配画面"]')!.click()
    }, { once: true })
  })
  await page.keyboard.press('r')
  await expect(previous).not.toHaveAttribute('aria-current', 'true')
  expect(await readMix()).toEqual(mix)
})
