import { fileURLToPath } from 'node:url'

import { expect, test, type Page } from '@playwright/test'

const fixture = (name: string): string =>
  fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url))

const DARK_PIXEL_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGOQ03X7DwACjwGRQy5uBQAAAABJRU5ErkJggg==',
  'base64',
)
const LIGHT_PIXEL_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGN4fWfffwAIwAOFeaTAgAAAAABJRU5ErkJggg==',
  'base64',
)

async function openSongAndSettings(page: Page, fileName: string) {
  await page.goto('/')
  const chooserPromise = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: '选择本地歌曲' }).click()
  await (await chooserPromise).setFiles(fixture(fileName))
  await expect(page.getByRole('main', { name: '歌词海报舞台' })).toBeVisible()

  await page.getByRole('button', { name: '设置' }).click()
  const panel = page.getByRole('complementary', { name: '设置面板' })
  await expect(panel).toBeVisible()
  return panel
}

async function selectCover(panel: ReturnType<Page['getByRole']>, name: string, buffer: Buffer) {
  await expect(panel.getByRole('button', { name: '选择封面图片' })).toBeVisible()
  await panel
    .locator('input[type="file"][accept^="image/"]')
    .setInputFiles({ name, mimeType: 'image/png', buffer })
}

test('fills or replaces the cover, updates follow-cover colours, and rejects broken images atomically', async ({
  page,
}) => {
  const panel = await openSongAndSettings(page, 'synthetic-dawn.mp3')
  const stage = page.getByRole('main', { name: '歌词海报舞台' })

  await expect(page.getByRole('img', { name: '暂无封面' })).toBeVisible()
  await expect(panel.getByText('未检测到内嵌封面，当前显示中性占位封面。')).toBeVisible()
  await selectCover(panel, 'dark-pixel.png', DARK_PIXEL_PNG)

  const cover = page.getByRole('img', { name: 'Synthetic Dawn 的封面' })
  await expect(cover).toBeVisible()
  await expect.poll(() => cover.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(1)
  await expect(page.getByRole('img', { name: '暂无封面' })).toHaveCount(0)
  await expect(panel.getByText('未检测到内嵌封面，当前显示中性占位封面。')).toHaveCount(0)
  await expect(stage).toHaveAttribute('data-polarity', 'dark-gallery')

  await panel.getByRole('button', { name: '亮纸', exact: true }).click()
  await selectCover(panel, 'light-pixel.png', LIGHT_PIXEL_PNG)
  await expect(stage).toHaveAttribute('data-polarity', 'light-paper')
  await panel.getByRole('button', { name: '跟随封面', exact: true }).click()
  await expect(stage).toHaveAttribute('data-polarity', 'light-paper')

  const previousSource = await cover.getAttribute('src')
  await selectCover(panel, 'empty.png', Buffer.alloc(0))
  await expect(panel.getByRole('alert')).toContainText('为空')
  await expect(cover).toHaveAttribute('src', previousSource ?? '')

  await selectCover(panel, 'broken.png', Buffer.from('not a valid image'))
  await expect(panel.getByRole('alert')).toContainText('无法解码或取色')
  await expect(cover).toBeVisible()
  await expect(cover).toHaveAttribute('src', previousSource ?? '')
  await expect(stage).toHaveAttribute('data-polarity', 'light-paper')
})
