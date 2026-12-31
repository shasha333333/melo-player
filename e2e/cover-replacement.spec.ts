import { readFile } from 'node:fs/promises'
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
  await panel.getByRole('tab', { name: '歌曲' }).click()
  return panel
}

async function selectCover(panel: ReturnType<Page['getByRole']>, name: string, buffer: Buffer) {
  await panel.getByRole('tab', { name: '歌曲' }).click()
  await expect(panel.getByRole('button', { name: '选择本地图片' })).toBeVisible()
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

  await panel.getByRole('tab', { name: '画面' }).click()
  await panel.getByRole('combobox', { name: '明暗主题' }).selectOption('light-paper')
  await selectCover(panel, 'light-pixel.png', LIGHT_PIXEL_PNG)
  await expect(stage).toHaveAttribute('data-polarity', 'light-paper')
  await panel.getByRole('tab', { name: '画面' }).click()
  await panel.getByRole('combobox', { name: '明暗主题' }).selectOption('follow-cover')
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

test('keeps local effects independent through cover replacement, background changes and reset', async ({ page }) => {
  const panel = await openSongAndSettings(page, 'timed-lyrics.flac')
  const coating = panel.getByRole('combobox', { name: '封面效果', exact: true })
  const visualizer = panel.getByRole('combobox', { name: '可视化', exact: true })
  const lens = page.locator('.atmo-lens')
  await panel.getByRole('tab', { name: '效果' }).click()
  await coating.selectOption('glass')
  await expect(panel.getByText('添加封面后自动应用折射。')).toBeVisible()
  await expect(lens).toHaveCount(0)
  await selectCover(panel, 'art.png', DARK_PIXEL_PNG)
  await expect(lens).toBeVisible()
  await panel.getByRole('tab', { name: '效果' }).click()
  await visualizer.selectOption('wave')
  await expect(page.locator('.atmo-wave')).toBeVisible()
  await expect(page.locator('.atmo-layer')).toHaveCount(0)
  await panel.getByRole('tab', { name: '画面' }).click()
  await panel.getByRole('combobox', { name: '背景', exact: true }).selectOption('ink')
  await expect(page.getByRole('main')).toHaveAttribute('data-atmosphere', 'ink')
  await panel.getByRole('tab', { name: '效果' }).click()
  await coating.selectOption('haze')
  await selectCover(panel, 'new-art.png', LIGHT_PIXEL_PNG)
  await expect(lens).toHaveCount(1)
  await panel.getByRole('tab', { name: '效果' }).click()
  await visualizer.selectOption('vu')
  await expect(page.locator('.atmo-vu')).toBeVisible()
  await expect(page.locator('.atmo-wave')).toHaveCount(0)
  await panel.getByRole('tab', { name: '画面' }).click()
  await panel.getByRole('combobox', { name: '背景', exact: true }).selectOption('vu')
  await expect(page.getByRole('main')).toHaveAttribute('data-atmosphere', 'vu')
  await expect(page.locator('.atmo-vu')).toHaveCount(0)
  await panel.getByRole('tab', { name: '画面' }).click()
  await panel.getByRole('combobox', { name: '背景', exact: true }).selectOption('original')
  await expect(page.locator('.atmo-vu')).toBeVisible()
  await panel.getByRole('tab', { name: '效果' }).click()
  await panel.getByRole('slider', { name: '封面效果强度' }).press('Home')
  await expect(lens).toHaveCount(0)
  await expect(page.locator('.atmo-vu')).toBeVisible()
  await panel.getByRole('slider', { name: '宽银幕遮幅' }).press('End')
  await expect(page.locator('.atmo-matte')).toBeVisible()
  await panel.getByRole('combobox', { name: '预设', exact: true }).selectOption('original')
  await expect(page.locator('.atmo-matte, .atmo-lens, .atmo-vu, .atmo-layer')).toHaveCount(0)
})

test('exports art-free PNGs and preserves a pinned atmosphere across playback', async ({ page }) => {
  const panel = await openSongAndSettings(page, 'synthetic-dawn.mp3')
  await panel.getByRole('tab', { name: '导出' }).click()
  const field = (name: string) => panel.getByLabel(name, { exact: true })
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const download = async () => {
    const ready = page.waitForEvent('download')
    await button('导出封面').click()
    return readFile(await (await ready).path())
  }
  await expect(button('导出封面')).toBeDisabled()
  await field('封面版式').selectOption('type')
  const thumbnail = panel.getByRole('img', { name: '封面预览' })
  const large = page.getByRole('img', { name: '封面大图' })
  await thumbnail.dblclick()
  await expect(large).toBeVisible()
  const art = await large.boundingBox()
  const drawer = await panel.boundingBox()
  expect(art && drawer && art.x + art.width <= drawer.x).toBe(true)
  await expect.poll(() => large.evaluate((canvas: HTMLCanvasElement) => canvas.width)).toBeGreaterThan(1)
  const pixels = () => large.evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())
  const before = await pixels()
  await field('歌名字号').press('End')
  await expect.poll(async () => (await pixels()) !== before).toBe(true)
  await page.keyboard.press('Escape')
  await expect(large).toHaveCount(0)
  await thumbnail.dblclick()
  await expect(large).toBeVisible()
  await panel.getByRole('tab', { name: '歌曲' }).click()
  await expect(large).toHaveCount(0)
  await panel.getByRole('tab', { name: '导出' }).click()
  const png = await download()
  expect(png.toString('ascii', 1, 4)).toBe('PNG')
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1440, 1080])

  await field('封面版式').selectOption('still')
  await field('剧照来源').selectOption('scene')
  await expect(button('导出封面')).toBeDisabled()
  await panel.getByRole('tab', { name: '画面' }).click()
  await field('背景').selectOption('ink')
  await panel.getByRole('tab', { name: '导出' }).click()
  await button('固定当前画面').click()
  await expect(button('解除定格')).toBeVisible()
  const pinned = await download()
  expect(pinned.equals(png)).toBe(false)
  await button('设置').click()
  await button('播放').click()
  await expect(page.locator('.top-meta__time')).toContainText('00:01 /')
  await button('设置').click()
  await panel.getByRole('tab', { name: '画面' }).click()
  await field('背景').selectOption('original')
  await panel.getByRole('tab', { name: '导出' }).click()
  expect((await download()).equals(pinned)).toBe(true)
  await button('解除定格').click()
  await expect(button('导出封面')).toBeDisabled()
})

test('restores edited text and local cover by file and forgets restored artwork', async ({ page }) => {
  await page.route('https://**', route => route.abort())
  const panel = await openSongAndSettings(page, 'synthetic-dawn.mp3')
  const title = panel.getByRole('textbox', { name: '标题', exact: true })
  await title.fill('本机标题')
  await panel.getByLabel('艺术家', { exact: true }).clear()
  await selectCover(panel, 'dark.png', DARK_PIXEL_PNG)
  await expect(panel.getByText('图片已存到本机')).toBeVisible()
  await openSongAndSettings(page, 'timed-lyrics.flac')
  await expect(title).not.toHaveValue('本机标题')
  await openSongAndSettings(page, 'synthetic-dawn.mp3')
  await expect(title).toHaveValue('本机标题')
  await expect(panel.getByLabel('艺术家', { exact: true })).toHaveValue('')
  await expect(page.getByRole('img', { name: '本机标题 的封面' })).toBeVisible()
  await panel.getByRole('button', { name: '恢复原封面' }).click()
  await expect(panel.locator('.cover-memory-status')).toHaveCount(0)
  await openSongAndSettings(page, 'synthetic-dawn.mp3')
  await expect(page.getByRole('img', { name: '暂无封面' })).toBeVisible()
})
