import { fileURLToPath } from 'node:url'

import { expect, test } from '@playwright/test'

const fixture = (name: string): string =>
  fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url))

test('operates from loaded local assets without external requests', async ({ page, context }) => {
  const externalRequests: string[] = []
  page.on('request', (request) => {
    const url = new URL(request.url())
    if (url.protocol === 'http:' && url.hostname !== '127.0.0.1') {
      externalRequests.push(request.url())
    }
  })

  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1, name: 'Melo Player' })).toBeVisible()

  const fileChooserPromise = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: '选择本地歌曲' }).click()
  const fileChooser = await fileChooserPromise
  await fileChooser.setFiles(fixture('synthetic-dawn.mp3'))

  await expect(page.getByRole('main', { name: '歌词海报舞台' })).toBeVisible()
  await expect(page.getByRole('heading', { level: 1, name: 'Synthetic Dawn' })).toBeVisible()
  await expect(page.getByRole('button', { name: '播放' })).toBeEnabled()

  await context.setOffline(true)
  await page.getByRole('button', { name: '播放' }).click()
  await expect(page.getByRole('button', { name: '暂停' })).toBeVisible()
  await page.getByRole('button', { name: '暂停' }).click()
  await expect(page.getByRole('button', { name: '继续播放' })).toBeVisible()
  expect(externalRequests).toEqual([])
})

test('keeps core controls keyboard reachable with visible names and focus styles', async ({
  page,
}) => {
  await page.goto('/')

  await page.keyboard.press('Tab')
  const primary = page.getByRole('button', { name: '选择本地歌曲' })
  await expect(primary).toBeFocused()
  const primaryOutline = await primary.evaluate((element) => getComputedStyle(element).outlineStyle)
  expect(primaryOutline).not.toBe('none')

  const fileChooserPromise = page.waitForEvent('filechooser')
  await page.keyboard.press('Enter')
  const fileChooser = await fileChooserPromise
  await fileChooser.setFiles(fixture('long-tone.mp3'))

  await expect(page.getByRole('main', { name: '歌词海报舞台' })).toBeVisible()
  const settings = page.getByRole('button', { name: '设置' })
  await settings.focus()
  await page.keyboard.press('Enter')

  const panel = page.getByRole('complementary', { name: '设置面板' })
  await expect(panel).toBeVisible()
  await panel.getByRole('tab', { name: '画面' }).click()
  await expect(settings).toHaveAttribute('aria-expanded', 'true')

  const theme = panel.getByRole('combobox', { name: '明暗主题' })
  await theme.focus()
  await expect(theme).toBeFocused()
  await page.keyboard.press('Space')
  await page.keyboard.press('End')
  await page.keyboard.press('Enter')
  await expect(theme).toHaveValue('dark-gallery')

  await panel.getByRole('tab', { name: '效果' }).click()
  await panel.getByRole('heading', { name: '呼吸动效' }).click()
  const slider = panel.getByRole('slider', { name: '窗影浓度' })
  await slider.focus()
  await page.keyboard.press('ArrowRight')
  await expect(slider).toHaveAttribute('aria-valuetext', '10%')
})
