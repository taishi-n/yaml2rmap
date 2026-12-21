import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { buildChanges, exportBibLaTeX, readLedger, serializeResearchmap, writeLedger } from '../../index.js'
import { sampleAfterUpdate, sampleBase, samplePaper } from '../../apps/web/src/sample.js'
import { button, download, nav, openWeb } from './web.js'

test.beforeEach(async ({ page }) => {
  await openWeb(page)
  await button(page, '見本で試す').click()
})

test('旧版の見本は保存時の比較元と模擬応答でオフラインのまま使える', async ({ page: p }) => {
  const doi = '10.0000/urban-listening.2025.014'
  const row = {
    insert: { type: 'published_papers', id: '10007' },
    merge: {
      paper_title: { en: 'Original title' },
      publication_date: '2025-02',
      identifiers: { doi: [doi] },
    },
  }
  const old = writeLedger({ version: 'rm-yaml/1', records: [row] })
  await p.getByLabel('台帳ファイル').setInputFiles({
    name: 'previous.yaml',
    mimeType: 'application/yaml',
    buffer: Buffer.from(old),
  })
  await expect(p.locator('.filebar')).toContainText('以前の見本')
  const json = (value: unknown) => ({
    name: 'previous.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(value)),
  })
  await nav(p, '検証・変換')
  await p.getByLabel('比較元の JSON を選択').setInputFiles(json(row))
  await button(p, '差分を表示').click()
  await expect(p.getByText('変更はありません。')).toBeVisible()
  await nav(p, 'Crossref')
  await expect(p.getByText(/以前の見本の照合/)).toBeVisible()
  await p.getByLabel('応答JSONを開く').setInputFiles(json({ DOI: doi, title: ['Original title'] }))
  await expect(p.locator('[data-field=title] .tag')).toHaveText('一致')
})

test('見本だけで年表の全種別，公開用の範囲，助成別の書誌を確認できる', async ({ page: p }) => {
  await nav(p, '年表')
  const graph = p.getByRole('figure', { name: '年表プレビュー' })
  await expect(graph.locator('.riverYears strong')).toHaveText(
    Array.from({ length: 10 }, (_, i) => String(2017 + i)),
  )
  await expect(graph.locator('.riverBar')).toHaveCount(58)
  await expect(graph.locator('.riverSpan')).toHaveCount(19)
  await expect(graph.locator('.riverBar b')).toHaveCount(2)
  await expect(graph.locator('button.riverStar')).toHaveCount(1)
  await expect(graph.getByRole('button', { name: /優秀論文賞/ })).toContainText('★')
  await expect(graph.getByRole('button', { name: /幹事補佐/ })).toBeVisible()
  await button(p, '公開用のみ').click()
  await expect(graph.locator('.riverBar')).toHaveCount(55)
  await expect(graph.locator('.riverSpan')).toHaveCount(18)
  await expect(graph.locator('.riverRange')).toContainText('76 件')
  await expect(p.getByRole('heading', { name: '公開用 JSONL 76 件' })).toBeVisible()
  await nav(p, '集計')
  await expect(p.locator('.metrics b')).toHaveText(['83', '46', '2', '2'])
  await nav(p, 'BibLaTeX')
  const preview = p.locator('section h2').filter({ hasText: 'プレビュー' })
  await expect(preview).toHaveText('プレビュー 47 件')
  await p.getByLabel('公開用に限定する').check()
  await expect(preview).toHaveText('プレビュー 45 件')
  await p.getByLabel('公開用に限定する').uncheck()
  await p.getByLabel('対象範囲').selectOption('grant')
  const grants = p.getByRole('combobox', { name: '助成', exact: true })
  await grants.selectOption('kakenhi')
  await expect(preview).toHaveText('プレビュー 7 件')
  await p.getByLabel('助成番号を keywords に含める').check()
  await expect(p.locator('pre')).toContainText('JP00X00000')
  await grants.selectOption('crest')
  await expect(preview).toHaveText('プレビュー 5 件')
  await expect(p.locator('pre')).toContainText('JPMJXX0000')
})

test('見本の照合結果，更新候補，再取得時の移行をオフラインで確認し，保存して開き直せる', async ({
  page: p,
}, info) => {
  const requests: string[] = []
  p.on('request', (r) => {
    if (/^https?:/.test(r.url())) requests.push(r.url())
  })
  await nav(p, 'Crossref')
  await expect(p.locator('[data-field=title] .tag')).toHaveText('要確認')
  await expect(p.locator('[data-field=authors] .tag')).toHaveText('一致')
  await button(p, '見本の応答で一括照合').click()
  await expect(p.getByRole('status').filter({ hasText: '照合成功' })).toContainText('16 件')
  await nav(p, '検証・変換')
  await button(p, '差分を表示').click()
  await expect(p.locator('.diff')).toContainText(samplePaper)
  expect(JSON.parse(await p.locator('.diff pre').innerText())).toEqual({
    update: { type: 'published_papers', id: '10007' },
    doc: { referee: true },
  })
  await button(p, '見本で移行をプレビュー').click()
  await expect(p.getByText(/助成 2 件、文献設定 47 件、関連 12 件/)).toBeVisible()
  const file = await download(p, 'YAML を保存')
  const path = info.outputPath('sample.yaml')
  await file.saveAs(path)
  const ledger = readLedger(await readFile(path, 'utf8'))
  expect(serializeResearchmap(ledger)).toBe(serializeResearchmap(sampleAfterUpdate()))
  expect(buildChanges(ledger, sampleBase()).records).toHaveLength(1)
  const bib = exportBibLaTeX(ledger)
  expect(bib.count).toBe(47)
  expect(bib.warnings).toEqual([])
  await button(p, 'yaml2rmap ホーム').click()
  await p.locator('header input[type=file]').setInputFiles(path)
  await nav(p, '検証・変換')
  await button(p, '見本を比較元に指定').click()
  await button(p, '差分を表示').click()
  await expect(p.locator('.diff')).toContainText(samplePaper)
  await button(p, '見本で移行をプレビュー').click()
  await button(p, '対応を確認して移行').click()
  await button(p, '差分を表示').click()
  await expect(p.getByText('変更はありません。')).toBeVisible()
  await nav(p, 'Crossref')
  await expect(p.locator('[data-field=title]')).toContainText('要確認')
  expect(requests).toEqual([])
})
