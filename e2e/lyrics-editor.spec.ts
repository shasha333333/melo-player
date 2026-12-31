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
  const toggle = page.getByRole('button', { name: '设置' })
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
  const panel = page.getByRole('complementary', { name: '设置面板' })
  await expect(panel).toBeVisible()
  await panel.getByRole('tab', { name: '歌曲' }).click()
  return panel
}

async function chooseLyricsFile(
  page: Page,
  panel: Locator,
  file: { readonly name: string; readonly contents: string | Uint8Array },
): Promise<void> {
  const chooserPromise = page.waitForEvent('filechooser')
  await panel.getByRole('button', { name: '上传歌词文件' }).click()
  const chooser = await chooserPromise
  await chooser.setFiles({
    name: file.name,
    mimeType: 'text/plain',
    buffer:
      typeof file.contents === 'string'
        ? Buffer.from(file.contents, 'utf8')
        : Buffer.from(file.contents),
  })
}

function encodeUtf16WithBom(text: string, littleEndian: boolean): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(2 + text.length * 2)
  bytes[0] = littleEndian ? 0xff : 0xfe
  bytes[1] = littleEndian ? 0xfe : 0xff
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index)
    const high = code >> 8
    const low = code & 0xff
    bytes[2 + index * 2] = littleEndian ? low : high
    bytes[3 + index * 2] = littleEndian ? high : low
  }
  return bytes
}

test('labels missing lyrics as non-blocking and fills them from the editor at the current position', async ({
  page,
}) => {
  await openSong(page, 'synthetic-dawn.mp3')
  const active = page.locator('.lyric-active')
  const previous = page.locator('.lyric-prev')
  await expect(active).toHaveText('')
  await expect(previous).toHaveText('')

  const panel = await openSettings(page)
  const status = panel.getByRole('region', { name: '歌词', exact: true }).getByRole('status')
  const editor = panel.getByRole('textbox', { name: '歌词原文' })
  await expect(status).toContainText('暂无歌词')
  await expect(editor).toHaveValue('')
  await expect(page.getByRole('button', { name: '播放' })).toBeEnabled()
  await expect(page.getByRole('alert')).toHaveCount(0)

  const suppliedText = '[00:00.00]补充的第一行\n[00:00.60]补充的第二行'
  await editor.fill(suppliedText)
  await panel.getByRole('button', { name: '重新解析并应用' }).click()

  await expect(status).toContainText('已同步')
  await expect(status).not.toContainText('暂无歌词')
  await expect(editor).toHaveValue(suppliedText)
  await expect(active).toHaveText('补充的第一行')
  await expect(previous).toHaveText('')
  await expect(page.getByRole('alert')).toHaveCount(0)

  await page.getByRole('button', { name: '播放' }).click()
  await expect(active).toHaveText('补充的第二行', { timeout: 3000 })
  await expect(previous).toHaveText('补充的第一行')
})

test('reparses edited and uploaded lyrics at the paused position, transitions through unsynced, and preserves old lyrics on bad files', async ({
  page,
}) => {
  await openSong(page, 'timed-lyrics.flac')
  const active = page.locator('.lyric-active')
  const previous = page.locator('.lyric-prev')

  await page.getByRole('button', { name: '播放' }).click()
  await expect(active).toHaveText('Second synthetic line', { timeout: 3000 })
  await page.getByRole('button', { name: '暂停' }).click()
  await expect(page.getByRole('button', { name: '继续播放' })).toBeVisible()
  await expect(active).toHaveText('Second synthetic line')
  await expect(previous).toHaveText('First synthetic line')

  const panel = await openSettings(page)
  const status = panel.getByRole('region', { name: '歌词', exact: true }).getByRole('status')
  const editor = panel.getByRole('textbox', { name: '歌词原文' })
  await expect(status).toContainText('已同步')
  await expect(editor).toHaveValue(/\[00:01\.80\]Second synthetic line/)

  const editedText = [
    '[00:00.20]Edited first',
    '[00:01.00]Edited current line',
    '[00:05.40]Edited future line',
  ].join('\n')
  await editor.fill(editedText)
  await expect(active).toHaveText('Second synthetic line')
  await expect(status).toContainText('已同步 · 4 行歌词')
  await panel.getByRole('button', { name: '重新解析并应用' }).click()

  await expect(status).toContainText('已同步 · 3 行歌词')
  await expect(editor).toHaveValue(editedText)
  await expect(active).toHaveText('Edited current line')
  await expect(previous).toHaveText('Edited first')
  await expect(page.getByRole('button', { name: '继续播放' })).toBeVisible()

  const plainText = 'Plain edited line\nNo timestamps here'
  await editor.fill(plainText)
  await panel.getByRole('button', { name: '重新解析并应用' }).click()

  await expect(status).toContainText('未同步')
  await expect(editor).toHaveValue(plainText)
  await expect(active).toHaveText('')
  await expect(previous).toHaveText('')
  await expect(page.getByRole('button', { name: '继续播放' })).toBeVisible()

  const restoredText = [
    '[00:00.00]Restored opener',
    '[00:01.00]Restored current line',
    '[00:05.40]Restored future line',
  ].join('\n')
  await editor.fill(restoredText)
  await panel.getByRole('button', { name: '重新解析并应用' }).click()

  await expect(status).toContainText('已同步 · 3 行歌词')
  await expect(editor).toHaveValue(restoredText)
  await expect(active).toHaveText('Restored current line')
  await expect(previous).toHaveText('Restored opener')
  await expect(page.getByRole('button', { name: '继续播放' })).toBeVisible()

  const uploadedText = [
    '[00:00.00]Uploaded opener',
    '[00:01.00]Uploaded current line',
    '[00:05.40]Uploaded future line',
  ].join('\n')
  await chooseLyricsFile(page, panel, { name: 'replacement.lrc', contents: uploadedText })

  await expect(status).toContainText('已同步 · 3 行歌词')
  await expect(editor).toHaveValue(uploadedText)
  await expect(active).toHaveText('Uploaded current line')
  await expect(previous).toHaveText('Uploaded opener')
  await expect(page.getByRole('button', { name: '继续播放' })).toBeVisible()
  await expect(panel.getByRole('alert')).toHaveCount(0)

  await chooseLyricsFile(page, panel, { name: 'empty-lyrics.lrc', contents: '' })
  const error = panel.getByRole('alert')
  await expect(error).toBeVisible()
  await expect(error).toContainText('empty-lyrics.lrc')
  await expect(error).toContainText('空')
  await expect(editor).toHaveValue(uploadedText)
  await expect(active).toHaveText('Uploaded current line')
  await expect(previous).toHaveText('Uploaded opener')
  await expect(status).toContainText('已同步 · 3 行歌词')
  await expect(page.getByRole('button', { name: '继续播放' })).toBeVisible()

  const invalidDraft = '[ti:Only A Title]\n[ar:Only An Artist]'
  await editor.fill(invalidDraft)
  await expect(error).toHaveCount(0)
  await expect(editor).toHaveValue(invalidDraft)
  await panel.getByRole('button', { name: '重新解析并应用' }).click()

  const textError = panel.getByRole('alert')
  await expect(textError).toContainText('没有可读的歌词内容')
  await expect(editor).toHaveValue(invalidDraft)
  await expect(active).toHaveText('Uploaded current line')
  await expect(previous).toHaveText('Uploaded opener')
  await expect(status).toContainText('已同步 · 3 行歌词')
  await expect(page.getByRole('button', { name: '继续播放' })).toBeVisible()
})

test('accepts BOM-marked UTF-16 lyric files and rejects binary, invalid UTF-8, and control characters without replacing old lyrics', async ({
  page,
}) => {
  await openSong(page, 'synthetic-dawn.mp3')
  const panel = await openSettings(page)
  const status = panel.getByRole('region', { name: '歌词', exact: true }).getByRole('status')
  const editor = panel.getByRole('textbox', { name: '歌词原文' })
  const active = page.locator('.lyric-active')
  const previous = page.locator('.lyric-prev')

  const littleEndianText = '[00:00.00]UTF-16LE opener\n[00:00.60]UTF-16LE second'
  await chooseLyricsFile(page, panel, {
    name: 'utf16le.lrc',
    contents: encodeUtf16WithBom(littleEndianText, true),
  })
  await expect(status).toContainText('已同步 · 2 行歌词')
  await expect(editor).toHaveValue(littleEndianText)
  await expect(active).toHaveText('UTF-16LE opener')

  const bigEndianText = '[00:00.00]UTF-16BE opener\n[00:00.60]UTF-16BE second'
  await chooseLyricsFile(page, panel, {
    name: 'utf16be.lrc',
    contents: encodeUtf16WithBom(bigEndianText, false),
  })
  await expect(status).toContainText('已同步 · 2 行歌词')
  await expect(editor).toHaveValue(bigEndianText)
  await expect(active).toHaveText('UTF-16BE opener')
  await expect(previous).toHaveText('')

  const badFiles = [
    { name: 'binary.lrc', contents: new Uint8Array([0, 1, 2, 3, 255, 254]) },
    { name: 'bomless-utf16.lrc', contents: encodeUtf16WithBom(bigEndianText, true).slice(2) },
    {
      name: 'nul-character.lrc',
      contents: new TextEncoder().encode('[00:00.00]Text\u0000with a NUL'),
    },
    {
      name: 'control-character.lrc',
      contents: new TextEncoder().encode('[00:00.00]Hidden \u0080 control'),
    },
    { name: 'invalid-utf8.lrc', contents: new Uint8Array([0xc3, 0x28, 0xa0, 0xa1]) },
  ]
  for (const file of badFiles) {
    await chooseLyricsFile(page, panel, file)
    const error = panel.getByRole('alert')
    await expect(error).toContainText(file.name)
    await expect(error).toContainText('不是有效的文本歌词')
    await expect(editor).toHaveValue(bigEndianText)
    await expect(active).toHaveText('UTF-16BE opener')
    await expect(status).toContainText('已同步 · 2 行歌词')
  }
})
