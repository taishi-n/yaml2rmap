import type { Page } from '@playwright/test'
import { pathToFileURL } from 'node:url'

export async function openWeb(page: Page) {
  await page.context().setOffline(true)
  page.on('pageerror', (error) => {
    throw error
  })
  await page.goto(pathToFileURL('dist/yaml2rmap.html').href)
}

export const nav = (p: Page, name: string) => p.locator('nav').getByRole('button', { name }).click()
export const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })

export async function download(p: Page, label: string) {
  const [file] = await Promise.all([p.waitForEvent('download'), button(p, label).click()])
  return file
}
