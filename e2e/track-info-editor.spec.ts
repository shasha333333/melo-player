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
  const toggle = page.getByRole('button', { name: '设置' })
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
  const panel = page.getByRole('complementary', { name: '设置面板' })
  await expect(panel).toBeVisible()
  await panel.getByRole('tab', { name: '歌曲' }).click()
  return panel
}

test('edits every song text field from the drawer and shows cleared or fallback copy immediately on the stage', async ({
  page,
}) => {
  await openSong(page, 'synthetic-dawn.mp3')
  const title = page.getByRole('heading', { level: 1 })
  const subtitle = page.locator('.track-subtitle')
  const identity = page.locator('.top-meta__identity')
  const serial = page.locator('.serial-number')

  await expect(title).toHaveText('Synthetic Dawn')
  await expect(subtitle).toHaveText('Synthetic Album')
  await expect(identity).toHaveText('Test Artist // 2026')
  await expect(serial).toHaveCount(0)
  await expect(page.getByRole('heading', { name: '歌曲文字' })).toHaveCount(0)

  const panel = await openSettings(page)
  await expect(panel.getByRole('heading', { name: '歌曲文字' })).toBeVisible()
  const titleInput = panel.getByRole('textbox', { name: '标题', exact: true })
  const artistInput = panel.getByRole('textbox', { name: '艺术家', exact: true })
  const albumInput = panel.getByRole('textbox', { name: '专辑', exact: true })
  const yearInput = panel.getByRole('textbox', { name: '年份', exact: true })
  const subtitleInput = panel.getByRole('textbox', { name: '副标题', exact: true })
  const serialInput = panel.getByRole('textbox', { name: '编号', exact: true })

  await expect(titleInput).toHaveValue('Synthetic Dawn')
  await expect(artistInput).toHaveValue('Test Artist')
  await expect(albumInput).toHaveValue('Synthetic Album')
  await expect(yearInput).toHaveValue('2026')
  await expect(subtitleInput).toHaveValue('')
  await expect(serialInput).toHaveValue('')

  await titleInput.fill('Manually Edited Dawn')
  await expect(title).toHaveText('Manually Edited Dawn')

  await titleInput.fill('')
  await titleInput.fill('Typed With Spaces')
  await expect(title).toHaveText('Typed With Spaces')
  await expect(titleInput).toHaveValue('Typed With Spaces')

  await subtitleInput.fill('A Hand Written Subtitle')
  await expect(subtitle).toHaveText('A Hand Written Subtitle')

  await albumInput.fill('Renamed Album')
  await expect(subtitle).toHaveText('A Hand Written Subtitle')

  await subtitleInput.fill('   ')
  await expect(subtitle).toHaveText('Renamed Album')
  await subtitleInput.blur()
  await expect(subtitleInput).toHaveValue('')

  await albumInput.fill('')
  await albumInput.blur()
  await expect(subtitle).toHaveCount(0)
  await expect(subtitleInput).toHaveValue('')

  await serialInput.fill('No. 09 / Limited')
  await expect(serial).toHaveText('No. 09 / Limited')
  await serialInput.fill('   ')
  await serialInput.blur()
  await expect(serial).toHaveCount(0)
  await expect(serialInput).toHaveValue('')

  await artistInput.fill('')
  await artistInput.blur()
  await expect(identity).toHaveText('2026')
  await yearInput.fill('   ')
  await yearInput.blur()
  await expect(identity).toHaveCount(0)
  await expect(page.locator('.top-meta__time')).toBeVisible()

  await titleInput.fill('   ')
  await expect(title).toHaveText('synthetic-dawn')
  await titleInput.blur()
  await expect(titleInput).toHaveValue('synthetic-dawn')
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('keeps raw focused text through playback re-renders and shows the trimmed session value on blur', async ({
  page,
}) => {
  await openSong(page, 'long-tone.mp3')
  const panel = await openSettings(page)
  const titleInput = panel.getByRole('textbox', { name: '标题', exact: true })
  const title = page.getByRole('heading', { level: 1 })
  const timecode = page.getByText(/^\d{2}:\d{2} \/ \d{2}:\d{2}$/)

  await titleInput.fill('Focused Draft ')
  await expect(titleInput).toBeFocused()
  await expect(titleInput).toHaveValue('Focused Draft ')
  await expect(title).toHaveText('Focused Draft')

  // Start playback without moving focus, so the audio clock re-renders the
  // stage on animation frames while the title field stays focused.
  await page
    .getByRole('button', { name: '播放' })
    .evaluate((button: HTMLButtonElement) => button.click())
  await expect(page.getByRole('button', { name: '暂停' })).toBeVisible()
  await expect(timecode).toHaveText('00:01 / 00:03', { timeout: 2500 })
  await expect(titleInput).toBeFocused()
  await expect(titleInput).toHaveValue('Focused Draft ')
  await expect(title).toHaveText('Focused Draft')

  await titleInput.blur()
  await expect(titleInput).not.toBeFocused()
  await expect(titleInput).toHaveValue('Focused Draft')
})

test('keeps manual song text when switching theme and appearance controls', async ({ page }) => {
  await openSong(page, 'synthetic-dawn.mp3')
  const panel = await openSettings(page)
  const titleInput = panel.getByRole('textbox', { name: '标题', exact: true })
  const subtitleInput = panel.getByRole('textbox', { name: '副标题', exact: true })
  const title = page.getByRole('heading', { level: 1 })
  const subtitle = page.locator('.track-subtitle')

  await titleInput.fill('Kept Through Theme')
  await titleInput.blur()
  await subtitleInput.fill('Kept Subtitle')
  await subtitleInput.blur()

  await panel.getByRole('tab', { name: '画面' }).click()
  await panel.getByRole('combobox', { name: '明暗主题' }).selectOption('dark-gallery')
  await expect(page.getByRole('main', { name: '歌词海报舞台' })).toHaveAttribute(
    'data-polarity',
    'dark-gallery',
  )
  await expect(title).toHaveText('Kept Through Theme')
  await expect(subtitle).toHaveText('Kept Subtitle')
  await panel.getByRole('tab', { name: '歌曲' }).click()
  await expect(titleInput).toHaveValue('Kept Through Theme')
  await expect(subtitleInput).toHaveValue('Kept Subtitle')

  await panel.getByRole('tab', { name: '效果' }).click()
  await panel.getByRole('heading', { name: '呼吸动效' }).click()
  await panel.getByRole('checkbox', { name: '4. 压印斜向扫光' }).uncheck()
  await panel.getByRole('tab', { name: '画面' }).click()
  await panel.getByRole('checkbox', { name: '同步歌词' }).uncheck()
  await panel.getByRole('combobox', { name: '明暗主题' }).selectOption('light-paper')

  await expect(page.getByRole('main', { name: '歌词海报舞台' })).toHaveAttribute(
    'data-theme-strategy',
    'light-paper',
  )
  await expect(title).toHaveText('Kept Through Theme')
  await expect(subtitle).toHaveText('Kept Subtitle')
  await panel.getByRole('tab', { name: '歌曲' }).click()
  await expect(titleInput).toHaveValue('Kept Through Theme')
  await expect(subtitleInput).toHaveValue('Kept Subtitle')
})
