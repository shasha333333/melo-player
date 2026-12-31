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
  await panel.getByRole('tab', { name: '画面' }).click()
  return panel
}

test('saves as, applies and restores the default appearance', async ({ page }) => {
  const panel = await openSongAndSettings(page)

  await panel.getByRole('combobox', { name: '明暗主题' }).selectOption('dark-gallery')
  await panel.getByRole('button', { name: '管理预设与随机锁定' }).click()
  await panel.getByRole('textbox', { name: '新预设名称' }).fill('夜间海报')
  await panel.getByRole('button', { name: '另存为' }).click()
  await expect(panel.getByText('已另存为预设「夜间海报」。')).toBeVisible()

  const manage = panel.getByRole('button', { name: '管理预设与随机锁定' })
  const theme = panel.getByRole('combobox', { name: '明暗主题' })
  await panel.getByRole('button', { name: '全部恢复默认' }).click()
  await manage.click()
  await expect(theme).toHaveValue('follow-cover')
  await manage.click()
  await panel.getByRole('button', { name: '夜间海报', exact: true }).click()
  await manage.click()
  await expect(theme).toHaveValue('dark-gallery')

  await openSongAndSettings(page)
  await expect(theme).toHaveValue('dark-gallery')
  await manage.click()
  await expect(panel.getByRole('button', { name: '夜间海报', exact: true })).toBeVisible()
})
