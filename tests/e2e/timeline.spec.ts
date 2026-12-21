import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { projectPublic, readLedger, writeLedger, type Ledger } from '../../index.js'
import { fixture } from '../fixtures.js'
import { button, download, nav, openWeb } from './web.js'

test.beforeEach(async ({ page }) => openWeb(page))
async function openTimeline(p: Page, x: Ledger) {
  await p.locator('header input[type=file]').setInputFiles({
    name: 'sample.yaml',
    mimeType: 'text/plain',
    buffer: Buffer.from(writeLedger(x)),
  })
  await nav(p, '年表')
}

test('非公開の台帳を年表に描き，年度の変更で棒を移し，表示範囲を切り替える', async ({ page: p }) => {
  await p.clock.setFixedTime(new Date('2026-12-01T12:00:00Z'))
  await openTimeline(p, readLedger(fixture('example.yaml')))
  const plot = p.getByRole('figure', { name: '年表プレビュー' })
  await expect(plot).toBeVisible()
  await expect(plot.locator('[data-year="2024"] .riverBar')).toHaveCount(2)
  await expect(plot.locator('[data-year="2026"] .riverBar')).toHaveCount(1)
  await expect(plot.getByRole('button', { name: /音響信号処理/ })).toBeVisible()
  const paper = plot.getByRole('button', { name: /Online source separation/ })
  await paper.focus()
  await expect(p.getByRole('tooltip')).toContainText('Online source separation')
  await p.keyboard.press('Escape')
  await button(p, '公開用のみ').click()
  await expect(p.getByText('公開用に出力できる業績がありません。')).toBeVisible()
  await button(p, '台帳全体').click()
  await p.getByLabel('年度開始月').selectOption('1')
  await expect(plot.locator('[data-year="2025"] .riverBar')).toHaveCount(2)
  await p.getByLabel('表示言語').selectOption('en')
  await expect(plot).toContainText('International conferences')
  await p.getByLabel('論文誌と国際会議を分ける').uncheck()
  await expect(plot).toContainText('Papers')
  await p.getByLabel('最終年度').fill('2023')
  await expect(p.getByText(/最終年度を.*以降/)).toBeVisible()
  await p.getByLabel('最終年度').fill('2026')
  await expect(plot.locator('.riverBar')).toHaveCount(3)
})

test('年表で台帳全体を見ても，公開用の表示と保存は許可された業績だけに限る', async ({ page: p }) => {
  const x = readLedger(fixture('example.yaml'))
  x.records[7]!.merge!.display = 'disclosed'
  const expected = projectPublic(x)
  await openTimeline(p, x)
  const plot = p.getByRole('figure', { name: '年表プレビュー' })
  await expect(plot.locator('.riverBar')).toHaveCount(3)
  await button(p, '公開用のみ').click()
  await expect(plot.locator('.riverBar')).toHaveCount(1)
  await expect(plot.getByRole('button', { name: /Online source separation/ })).toBeVisible()
  await button(p, '台帳全体').click()
  await p.getByLabel('ID と公開予定の内容を確認しました').check()
  const file = await download(p, '年表用JSONLを出力')
  expect(await readFile(await file.path(), 'utf8')).toBe(expected.jsonl)
  const yaml = await download(p, 'YAML を保存')
  expect(readLedger(await readFile(await yaml.path(), 'utf8')).records).toEqual(x.records)
})

test('空の台帳から非公開の論文を下書きして，編集直後の内容を年表で確認する', async ({ page: p }) => {
  await p.setViewportSize({ width: 375, height: 740 })
  await button(p, '空の台帳を作成').click()
  await nav(p, '年表')
  await expect(p.getByText(/論文タイトルと出版年月日/)).toBeVisible()
  await button(p, '業績を入力').click()
  await button(p, '入力を始める').click()
  await p.locator('[data-path="paper_title/ja"]').fill('草稿のタイトル')
  await nav(p, '年表')
  await p.getByText(/表示できなかった業績/).click()
  await button(p, '草稿のタイトルを編集').click()
  await expect(p.locator('[data-path=publication_date]')).toBeFocused()
  await p.locator('[data-path=publication_date]').fill('2025-05')
  await nav(p, '年表')
  await p.getByRole('button', { name: /草稿のタイトル/ }).click()
  await expect(p.getByRole('tooltip')).toContainText('2025-05')
  expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
  await expect(p.getByText('公開用に出力できる業績がありません。')).toBeVisible()
})

test('年表から任意の受賞年月を補い，受賞と略称の公開設定を保存できる', async ({ page: p }) => {
  const x = readLedger(fixture('example.yaml'))
  for (const i of [6, 7, 11]) x.records[i]!.merge!.display = 'disclosed'
  x.local!.sracc = { lastYear: 2026 }
  await openTimeline(p, x)
  await button(p, '公開用のみ').click()
  await p.getByText(/表示できなかった業績/).click()
  await button(p, '受賞の例を編集').click()
  const date = p.locator('[data-path=award_date]')
  await expect(date).toBeFocused()
  await expect(date).toHaveAccessibleDescription('任意')
  await date.fill('2026-06')
  await nav(p, '年表')
  const graph = p.getByRole('figure', { name: '年表プレビュー' })
  await expect(graph.locator('button.riverStar')).toHaveCount(1)
  await p.getByText('受賞と業績の関連付け', { exact: true }).click()
  await p.getByLabel('受賞の例の対象').selectOption('published_papers/10007')
  await expect(graph.locator('.riverBar:has(b)')).toHaveAccessibleName(/2026-06 受賞の例/)
  const labels = p.getByText('期間の略称', { exact: true })
  await labels.click()
  const short = p.getByLabel('音響信号処理の略称')
  await short.fill('音響')
  await expect(graph.locator('.riverSpan')).toHaveText('音響')
  await button(p, '公開用のみ').click()
  await expect(graph.locator('.riverSpan')).toHaveText('音響信号処理')
  await button(p, '台帳全体').click()
  await labels.click()
  await short.locator('../..').getByRole('checkbox').check()
  await button(p, '公開用のみ').click()
  await expect(graph.locator('.riverSpan')).toHaveText('音響')
  const file = await download(p, 'YAML を保存')
  const saved = readLedger(await readFile(await file.path(), 'utf8'))
  expect(saved.local!.sracc).toMatchObject({
    awards: { 'awards/10006': 'published_papers/10007' },
    shortLabels: { 'teaching_experience/10011': { label: '音響', public: true } },
  })
  await openTimeline(p, saved)
  await expect(graph.locator('.riverBar:has(b)')).toHaveAccessibleName(/2026-06 受賞の例/)
  await expect(graph.locator('.riverSpan')).toHaveText('音響')
})

test.describe('タッチ操作', () => {
  test.use({ hasTouch: true, viewport: { width: 320, height: 568 } })
  test('長い年表を前後に移動し，受賞した論文の詳細をタップで読める', async ({ page: p }) => {
    const x = readLedger(fixture('example.yaml'))
    x.records[6]!.merge!.award_date = '2026-04'
    x.records[11]!.merge!.from_date = '2012-04'
    x.local!.sracc = { lastYear: 2026, awards: { 'awards/10006': 'published_papers/10007' } }
    await openTimeline(p, x)
    const chart = p.getByRole('figure', { name: '年表プレビュー' })
    const previous = button(p, '前の年度を表示')
    const next = button(p, '次の年度を表示')
    await expect(previous).toBeEnabled()
    await expect(next).toBeDisabled()
    await previous.tap()
    await expect(next).toBeEnabled()
    await next.tap()
    await expect(next).toBeDisabled()
    const paper = chart.getByRole('button', { name: /Online source separation/ })
    await paper.tap()
    await expect(p.getByRole('tooltip')).toContainText('2026-04 受賞の例')
    await expect(p.getByRole('tooltip')).toBeInViewport({ ratio: 0.99 })
    await p.getByText('年度別の件数', { exact: true }).tap()
    await expect(chart.getByRole('row', { name: /受賞/ })).toContainText('1')
    expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  })
})
