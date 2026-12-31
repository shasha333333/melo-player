import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

import { expect, test } from '@playwright/test'

const fixture = (name: string): string =>
  fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url))

test('saves only timed applied lyrics beside a directory song and restores them on startup', async ({
  page,
}) => {
  const audioBase64 = (await readFile(fixture('synthetic-dawn.mp3'))).toString('base64')
  await page.addInitScript((encodedAudio) => {
    const audioBytes = Uint8Array.from(atob(encodedAudio), (character) => character.charCodeAt(0))
    const audioFile = new File([audioBytes], 'synthetic-dawn.mp3', { type: 'audio/mpeg' })
    const sidecarStorageKey = 'melo-player-test-sidecar'

    const createFileEntry = (name: string, file: File) => ({
      kind: 'file' as const,
      name,
      getFile: async () => file,
      createWritable: async () => {
        let contents = ''
        return {
          write: async (chunk: string) => {
            contents = chunk
          },
          close: async () => {
            localStorage.setItem(sidecarStorageKey, contents)
          },
          abort: async () => {},
        }
      },
    })

    const audioEntry = createFileEntry('synthetic-dawn.mp3', audioFile)
    const directoryHandle = {
      kind: 'directory' as const,
      name: 'Test Music',
      queryPermission: async () =>
        localStorage.getItem('melo-player-test-permission-revoked') === 'true'
          ? ('prompt' as const)
          : ('granted' as const),
      requestPermission: async () => 'granted' as const,
      resolve: async (fileHandle: { readonly name: string }) =>
        fileHandle.name === 'synthetic-dawn.mp3' ? ['synthetic-dawn.mp3'] : null,
      async getFileHandle(name: string, options?: { create?: boolean }) {
        if (name === 'synthetic-dawn.mp3') {
          if (localStorage.getItem('melo-player-test-hide-audio') === 'true') {
            throw new DOMException('The file does not exist.', 'NotFoundError')
          }
          return audioEntry
        }
        if (name === 'synthetic-dawn.lrc') {
          const sidecarText = localStorage.getItem(sidecarStorageKey)
          if (sidecarText === null && options?.create !== true) {
            throw new DOMException('The sidecar does not exist.', 'NotFoundError')
          }
          return createFileEntry(name, new File([sidecarText ?? ''], name, { type: 'text/plain' }))
        }
        throw new DOMException('The file does not exist.', 'NotFoundError')
      },
    }

    Object.defineProperty(window, 'showDirectoryPicker', {
      configurable: true,
      value: async () => directoryHandle,
    })
    Object.defineProperty(window, 'showOpenFilePicker', {
      configurable: true,
      value: async () => [audioEntry],
    })

    const handleStorageKey = 'melo-player-test-directory-handle'
    const database = {
      createObjectStore: () => {},
      close: () => {},
      transaction: () => {
        const transaction = {
          oncomplete: null as (() => void) | null,
          onerror: null as (() => void) | null,
          onabort: null as (() => void) | null,
          objectStore: () => ({
            put: () => {
              localStorage.setItem(handleStorageKey, 'saved')
              queueMicrotask(() => transaction.oncomplete?.())
            },
            get: () => {
              const request = {
                result: undefined as unknown,
                onsuccess: null as (() => void) | null,
                onerror: null as (() => void) | null,
              }
              queueMicrotask(() => {
                request.result =
                  localStorage.getItem(handleStorageKey) === 'saved' ? directoryHandle : undefined
                request.onsuccess?.()
              })
              return request
            },
          }),
        }
        return transaction
      },
    }

    Object.defineProperty(window, 'indexedDB', {
      configurable: true,
      value: {
        open: () => {
          const request = {
            result: database,
            onupgradeneeded: null as (() => void) | null,
            onsuccess: null as (() => void) | null,
            onerror: null as (() => void) | null,
            onblocked: null as (() => void) | null,
          }
          queueMicrotask(() => {
            request.onupgradeneeded?.()
            request.onsuccess?.()
          })
          return request
        },
      },
    })
  }, audioBase64)

  await page.goto('/')
  await page.getByRole('button', { name: '选择音乐文件夹并授权读写' }).click()
  await expect(page.getByRole('button', { name: '更换音乐文件夹，当前为Test Music' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'synthetic-dawn.mp3' })).toHaveCount(0)
  await page.getByRole('button', { name: '选择本地歌曲' }).click()
  await expect(page.getByRole('main', { name: '歌词海报舞台' })).toBeVisible()

  const settingsButton = page.getByRole('button', { name: '设置' })
  await settingsButton.click()
  const panel = page.getByRole('complementary', { name: '设置面板' })
  await panel.getByRole('tab', { name: '歌曲' }).click()
  const editor = panel.getByRole('textbox', { name: '歌词原文' })
  const applyButton = panel.getByRole('button', { name: '重新解析并应用' })

  const firstLyrics = '[00:00.00]First sidecar line'
  await editor.fill(firstLyrics)
  await applyButton.click()
  await expect(page.locator('.lyric-active')).toHaveText('First sidecar line')
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('melo-player-test-sidecar')))
    .toBe(firstLyrics)

  await editor.fill('Plain lyrics must not replace the sidecar')
  await applyButton.click()
  await expect(panel.getByRole('status')).toContainText('未同步')
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('melo-player-test-sidecar')))
    .toBe(firstLyrics)

  const replacementLyrics = '[00:00.00]Replacement sidecar line'
  await editor.fill(replacementLyrics)
  await applyButton.click()
  await expect(page.locator('.lyric-active')).toHaveText('Replacement sidecar line')
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('melo-player-test-sidecar')))
    .toBe(replacementLyrics)

  await page.reload()
  await expect(page.getByRole('main', { name: '歌词海报舞台' })).toBeVisible()
  await expect(page.getByRole('heading', { level: 1, name: 'Synthetic Dawn' })).toBeVisible()
  await expect(page.getByRole('button', { name: '选择本地歌曲' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: '播放' })).toBeVisible()
  await page.getByRole('button', { name: '设置' }).click()
  await panel.getByRole('tab', { name: '歌曲' }).click()
  await expect(page.getByRole('textbox', { name: '歌词原文' })).toHaveValue(replacementLyrics)

  await page.evaluate(() => localStorage.setItem('melo-player-test-hide-audio', 'true'))
  await page.reload()
  await expect(
    page.getByRole('button', { name: '更换音乐文件夹，当前为Test Music' }),
  ).toBeVisible()
  await expect(page.getByRole('main', { name: '歌词海报舞台' })).toHaveCount(0)

  await page.evaluate(() => {
    localStorage.removeItem('melo-player-test-hide-audio')
    localStorage.setItem('melo-player-test-permission-revoked', 'true')
  })
  await page.reload()
  await expect(page.getByText(/请重新授权访问「Test Music」/)).toBeVisible()
  await expect(page.getByRole('button', { name: '重新授权' })).toBeVisible()
  await expect(page.getByRole('main', { name: '歌词海报舞台' })).toHaveCount(0)
})
