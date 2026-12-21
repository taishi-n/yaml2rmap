import { expect, test, type Locator } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { makeSample } from '../../apps/web/src/sample.js'
import { recordCheck } from '../../index.js'
import { renderTimeline } from '../../sracc.js'
import { button, nav, openWeb } from './web.js'

test.beforeEach(async ({ page }) => {
  await openWeb(page)
  await button(page, '見本で試す').click()
  await nav(page, '年表')
})

// Render the optional peer only in a separate offline test page. Use its own
// stylesheet to catch changes to palette order, stack heights and period lanes.
async function appearance(figure: Locator, source: boolean) {
  return figure.evaluate((root, source) => {
    const choose = (a: string, b: string) => (source ? a : b)
    const all = (a: string, b: string) => Array.from(root.querySelectorAll(choose(a, b)))
    const plot = root.querySelector(choose('.river-plot', '.riverGrid'))!.getBoundingClientRect()
    const bounds = (node: Element) => {
      const rect = node.getBoundingClientRect()
      // Ignore floating point noise from subtracting two viewport coordinates.
      return [rect.x - plot.x, rect.y - plot.y, rect.width, rect.height].map((n) => Number(n.toFixed(3)))
    }
    const marks = (a: string, b: string, pseudo: string) =>
      all(a, b)
        .map((el) => {
          const { backgroundColor, height, borderRadius } = getComputedStyle(el, pseudo)
          return { box: bounds(el), backgroundColor, height, borderRadius }
        })
        .sort((a, b) => a.box[1]! - b.box[1]! || a.box[0]! - b.box[0]!)
    return {
      categories: all('.river-media-legend .river-key', '.riverMedia .riverKey').map(
        (el) => getComputedStyle(el).backgroundColor,
      ),
      years: all('.river-year-trigger', '.riverYears button').map(bounds),
      output: marks('.river-output-bar', '.riverBar', '::before'),
      periods: marks('.river-grant', '.riverSpan', '::after'),
      stars: all('.river-star', '.riverStar').map(bounds),
      counts: all('.river-table-wrap td', '.riverTable td').map((el) => [
        el.textContent?.trim(),
        getComputedStyle(el).backgroundColor,
      ]),
    }
  }, source)
}

test('公開用の見本の配色，配置，年度別の濃淡を sracc-taishi 標準スタイルと照合する', async ({ page }) => {
  await button(page, '公開用のみ').click()
  const preview = page.getByRole('figure', { name: '年表プレビュー' })
  await preview.locator('summary').click()
  const reference = await page.context().newPage()
  const css = await readFile(new URL(import.meta.resolve('sracc-taishi/style.css')), 'utf8')
  const { ledger } = makeSample(recordCheck)
  const width = await preview.evaluate((el) => el.getBoundingClientRect().width)
  // No remote mask image is needed to measure the package's geometry.
  const styles = css.replace(/url\([^)]+\)/g, 'none')
  // Stopping in 2023 also exercises fractional colors (1/3 and 2/3).
  for (const lastYear of [2026, 2023]) {
    await page.getByLabel('最終年度').fill(String(lastYear))
    const { figure } = await renderTimeline(ledger, { lastYear })
    await reference.setContent(`<!doctype html><html lang="ja"><meta charset="utf-8">
      <style>body{margin:0;font-family:system-ui,sans-serif;width:${width}px}${styles}</style>
      ${figure}</html>`)
    const upstream = reference.locator('figure')
    await upstream.locator('summary').click()
    const actual = await appearance(preview, false)
    if (lastYear === 2026) {
      expect(actual.output).toHaveLength(55)
      expect(actual.periods).toHaveLength(18)
      expect(actual.counts).toHaveLength(130)
    }
    expect(actual).toEqual(await appearance(upstream, true))
  }
  await reference.close()
})

test('凡例と年度の内訳をキーボードで読み，著者の判定を切り替える', async ({ page }) => {
  const plot = page.getByRole('figure', { name: '年表プレビュー' })
  const tip = plot.getByRole('tooltip')
  const journal = plot.getByRole('button', { name: '学術雑誌', exact: true })
  await journal.focus()
  await expect(tip).toContainText('筆頭以外')
  await page.keyboard.press('Escape')
  await expect(tip).toBeHidden()
  const year = plot.getByRole('button', { name: /2022 · 年度別の件数/ })
  await page.setViewportSize({ width: 1320, height: 680 })
  await year.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  await year.focus()
  await expect(tip.locator('caption')).toHaveText('2022')
  const anchor = (await year.boundingBox())!
  const box = (await tip.boundingBox())!
  expect(box.x + box.width <= anchor.x || anchor.x + anchor.width <= box.x).toBeTruthy()
  await expect(tip.getByRole('row', { name: /MISC/ }).locator('td').last()).toHaveText('3')
  await expect(tip.getByRole('row', { name: /受賞/ }).locator('td').last()).toHaveText('1')
  await page.getByLabel('筆頭著者の判定').selectOption('none')
  await journal.hover()
  await expect(tip).toHaveText('6')
  await page.getByLabel('年度開始月').selectOption('1')
  await expect(plot).toContainText('1月から12月')
})

test('横向きの小さい画面で年度の内訳を最後まで読める', async ({ page }) => {
  await page.setViewportSize({ width: 568, height: 320 })
  const plot = page.getByRole('figure', { name: '年表プレビュー' })
  for (const language of ['ja', 'en']) {
    await page.getByLabel('表示言語').selectOption(language)
    await plot.locator('.riverYears button').last().click()
    const tip = plot.getByRole('tooltip')
    await expect(tip).toBeInViewport({ ratio: 0.99 })
    expect(await tip.evaluate((e) => e.scrollHeight - e.clientHeight)).toBeLessThanOrEqual(1)
    await expect(tip.locator('tbody tr').last()).toContainText(language === 'ja' ? '受賞' : 'Awards')
    await page.keyboard.press('Escape')
  }
})

test('幅が狭くても長い期間線の名前を表示中の年度の範囲に収める', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await button(page, '公開用のみ').click()
  const plot = page.locator('.riverScroll')
  const period = plot.locator('.riverSpan').filter({ hasText: '日本音響学会' })
  const label = period.locator('.riverSpanLabel')
  const line = (await period.boundingBox())!
  for (const end of [true, false]) {
    await plot.evaluate((el, end) => (el.scrollLeft = end ? el.scrollWidth : 0), end)
    await expect
      .poll(async () => {
        const name = (await label.boundingBox())!
        const axis = (await plot.locator('.riverAxis').first().boundingBox())!
        const frame = (await plot.boundingBox())!
        return name.x >= axis.x + axis.width && name.x + name.width <= frame.x + frame.width
      })
      .toBe(true)
    expect((await period.boundingBox())!.width).toBeCloseTo(line.width, 3)
  }
})
