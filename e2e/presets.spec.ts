import { fileURLToPath } from 'node:url'

import { expect, test, type Page } from '@playwright/test'

const fixture = (name: string): string =>
  fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url))

async function openSongAndSettings(page: Page) {
  await page.goto('/')
  const fileChooserPromise = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: '选择本地歌曲' }).click()
  const fileChooser = await fileChooserPromise
  await fileChooser.setFiles(fixture('light-cover-song.mp3'))
  await expect(page.getByRole('main', { name: '歌词海报舞台' })).toBeVisible()

  await page.getByRole('button', { name: '设置' }).click()
  const panel = page.getByRole('complementary', { name: '设置面板' })
  await expect(panel).toBeVisible()
  await panel.getByRole('tab', { name: '外观' }).click()
  return panel
}

test('saves as, applies and restores the default appearance', async ({ page }) => {
  const panel = await openSongAndSettings(page)

  await panel.getByRole('button', { name: '暗场', exact: true }).click()
  await panel.getByRole('textbox', { name: '新预设名称' }).fill('夜间海报')
  await panel.getByRole('button', { name: '另存为' }).click()
  await expect(panel.getByText('已另存为预设「夜间海报」。')).toBeVisible()

  await panel.getByRole('button', { name: '恢复默认外观' }).click()
  await expect(panel.getByRole('button', { name: '跟随封面', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )

  await panel.getByRole('button', { name: '夜间海报', exact: true }).click()
  await expect(panel.getByRole('button', { name: '暗场', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )

  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: 'Melo Player' })).toBeVisible()

  const fileChooserPromise = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: '选择本地歌曲' }).click()
  const fileChooser = await fileChooserPromise
  await fileChooser.setFiles(fixture('light-cover-song.mp3'))
  await expect(page.getByRole('main', { name: '歌词海报舞台' })).toBeVisible()

  await page.getByRole('button', { name: '设置' }).click()
  const restoredPanel = page.getByRole('complementary', { name: '设置面板' })
  await expect(restoredPanel).toBeVisible()
  await restoredPanel.getByRole('tab', { name: '外观' }).click()
  await expect(restoredPanel.getByRole('button', { name: '夜间海报', exact: true })).toBeVisible()
  await expect(restoredPanel.getByRole('button', { name: '暗场', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
})
