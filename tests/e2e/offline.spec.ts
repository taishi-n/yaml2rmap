import { test, expect, type Page } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { readFile, writeFile } from 'node:fs/promises'
import { readLedger, reviewState, exportBibLaTeX, projectPublic, recordCheck } from '../../index.js'
import { makeSample, sampleResponse } from '../../apps/web/src/sample.js'
import { renderTimeline } from '../../sracc.js'
import { demo, fixture, paper } from '../fixtures.js'
import { button, download, nav, openWeb } from './web.js'

const open = (p: Page, file: string) => p.locator('header input[type=file]').setInputFiles(file)
async function save(p: Page, label: string, dest: string) {
  const d = await download(p, label)
  await d.saveAs(dest)
  return readFile(dest, 'utf8')
}
test.beforeEach(({ page }) => openWeb(page))
test('書きかけの確認理由は比較値が変わらなかった項目だけ引き継ぐ', async ({ page: p }, info) => {
  await open(p, 'tests/fixtures/example.json')
  await p.locator('[data-index="7"]').click()
  await nav(p, 'Crossref')
  const file = p.getByLabel('応答JSONを開く')
  const title = p.getByLabel('題名の確認理由')
  const venue = p.getByLabel('掲載先の確認理由')
  await file.setInputFiles('tests/fixtures/crossref-demo.json')
  await title.fill('元の題名を確認')
  await venue.fill('会議名の略記')
  await file.setInputFiles({
    name: 'fresh.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ ...demo, title: ['Another title'] })),
  })
  const row = p.locator('[data-field="title"]')
  await expect(row).toContainText('Another title')
  await expect(title).toHaveValue('')
  await expect(venue).toHaveValue('会議名の略記')
  await row.getByRole('button', { name: '確認済みにする' }).click()
  const saved = readLedger(await save(p, 'YAML を保存', info.outputPath('review.yaml')))
  expect(saved.local!.publications![paper]!.crossref!.reviews.title).toMatchObject({
    remote: 'Another title',
    note: '',
  })
})
test('管理IDと別の助成番号が重なっても，助成台帳と書誌の抽出先が一致する', async ({ page: p }) => {
  const ledger = fixture('example.yaml').replace('JP00X00000', 'demo2').replace('JSPS KAKENHI', 'Local')
  await p.getByLabel('台帳ファイル').setInputFiles({
    name: 'grants.yaml',
    mimeType: 'application/yaml',
    buffer: Buffer.from(ledger),
  })
  await nav(p, '助成・謝辞')
  await expect(p.getByRole('heading', { name: '助成台帳' })).toBeVisible()
  await expect(p.locator('summary').filter({ hasText: 'JPMJXX0000' })).toContainText('1件')
  await nav(p, 'BibLaTeX')
  await p.getByLabel('対象範囲').selectOption('grant')
  await p.getByRole('combobox', { name: '助成', exact: true }).selectOption('demo2')
  await expect(p.getByRole('heading', { name: 'プレビュー 1 件' })).toBeVisible()
})
test('file:// で JSON を取込，編集，確認，保存，再読込，差分，BibLaTeX', async ({ page: p }, info) => {
  const requests: string[] = []
  p.on('request', (r) => {
    if (/^https?:/.test(r.url())) requests.push(r.url())
  })
  await open(p, 'tests/fixtures/example.json')
  await p.locator('[data-index="7"]').click()
  await p.locator('[data-path="referee"]').uncheck()
  await button(p, '編集を確定').click()
  await nav(p, 'Crossref')
  await p.locator('input[type=file][accept=".json"]').setInputFiles('tests/fixtures/crossref-demo.json')
  const title = p.locator('[data-field=title]')
  await expect(title).toContainText('要確認')
  await title.getByPlaceholder('理由（任意）').fill('略称を確認')
  await title.getByRole('button', { name: '確認済みにする' }).click()
  await expect(title).toContainText('確認済み')
  const dest = info.outputPath('saved.yaml')
  const saved = readLedger(await save(p, 'YAML を保存', dest))
  const a = saved.local!.publications![paper]!.crossref!
  expect(reviewState(a, 'title')).toBe('確認済み')
  expect(a.reviews.title?.note).toBe('略称を確認')
  expect(saved.records[7]!.merge!.referee).toBe(false)
  await p.reload()
  await open(p, dest)
  await nav(p, 'Crossref')
  await expect(title).toContainText('確認済み')
  await nav(p, '検証・変換')
  await p.locator('input[accept=".json,.jsonl"]').first().setInputFiles('tests/fixtures/example.json')
  await button(p, '差分を表示').click()
  await p.getByLabel(/対象ID、公開範囲/).check()
  expect(JSON.parse(await save(p, '差分JSONを保存', info.outputPath('changes.json')))).toEqual({
    update: { type: 'published_papers', id: '10007' },
    doc: { referee: false },
  })
  await nav(p, 'BibLaTeX')
  const bib = await save(p, 'BibLaTeX を保存', info.outputPath('papers.bib'))
  expect(bib).toBe(exportBibLaTeX(saved).text)
  expect(requests).toEqual([])
})
test('誤った ISSN は台帳に保存でき，差分の作成時に修正箇所が分かる', async ({ page: p }, info) => {
  const yaml = fixture('example.yaml').replace('        doi:', "        issn: ['1234-5678']\n        doi:")
  const file = info.outputPath('input.yaml')
  await writeFile(file, yaml)
  await open(p, file)
  await nav(p, '検証・変換')
  await p.getByLabel('比較元の JSON を選択').setInputFiles('tests/fixtures/example.json')
  await button(p, '差分を表示').click()
  await expect(p.getByRole('alert')).toContainText(
    '63行目 published_papers/10007 /records/7/merge/identifiers/issn/0',
  )
  await expect(p.getByRole('alert')).toContainText('ISSN')
  await expect(button(p, '差分JSONを保存')).toHaveCount(0)
  const saved = readLedger(await save(p, 'YAML を保存', info.outputPath('saved.yaml')))
  expect(saved.records[7]!.merge!.identifiers).toMatchObject({ issn: ['1234-5678'] })
  await nav(p, 'BibLaTeX')
  await p.getByText(/^確認事項（/).click()
  await expect(p.getByText(/ISSN の形式.*除外/)).toBeVisible()
  await expect(p.locator('pre')).not.toContainText('1234-5678')
})
test('同じ制度・番号の助成は重複させず，番号を直すと登録できる', async ({ page: p }, info) => {
  await button(p, '見本で試す').click()
  await nav(p, '助成・謝辞')
  await button(p, '助成を登録').click()
  const number = p.getByLabel('助成番号', { exact: true })
  await number.fill('00x00000')
  await button(p, '登録する').click()
  await expect(p.getByRole('alert')).toContainText('同じ助成を登録済み')
  await number.fill('00x00001')
  await button(p, '登録する').click()
  const saved = readLedger(await save(p, 'YAML を保存', info.outputPath('saved.yaml')))
  const grants = Object.values(saved.local!.grants!)
  expect(grants).toHaveLength(3)
  expect(grants).toContainEqual({ program: 'JSPS KAKENHI', number: 'JP00X00001' })
})
test('狭い画面のキーボード操作と見本，助成，集計，年表', async ({ page: p }, info) => {
  await p.setViewportSize({ width: 375, height: 790 })
  await button(p, '見本で試す').press('Enter')
  await expect(p.locator('[data-path="paper_title/en"]')).toHaveValue(
    'Online beamforming for rapid turn-taking in the Toto Meeting Corpus',
  )
  await p.screenshot({ path: info.outputPath('narrow.png'), fullPage: true })
  await nav(p, '助成・謝辞')
  await expect(p.getByText('記載あり', { exact: true }).last()).toBeVisible()
  await expect(p.getByText('番号を確認', { exact: true }).last()).toBeVisible()
  await p.getByLabel('固定引用キー').fill('NewKey')
  await button(p, '文献設定を確定').click()
  await nav(p, '集計')
  await expect(p.getByText('台帳の集計')).toBeVisible()
  await nav(p, '年表')
  await p.getByLabel('ID と公開予定の内容を確認しました').check()
  const out = await save(p, '年表用JSONLを出力', info.outputPath('public.jsonl'))
  expect(out).toBe(projectPublic(makeSample(recordCheck).ledger).jsonl)
  expect(out).not.toMatch(/JP00|JPMJ|NewKey|悠介/)
  await nav(p, 'BibLaTeX')
  await expect(p.locator('pre')).toContainText('NewKey')
  expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
})
test('空の台帳から未登録行を作成し，データを別名保存', async ({ page: p }, info) => {
  await button(p, '空の台帳を作成').click()
  await button(p, '入力を始める').click()
  await expect(p.locator('[data-path="paper_title/ja"]')).toBeFocused()
  await p.locator('[data-path="paper_title/ja"]').fill('新規の業績')
  await p.locator('[data-path=publication_date]').fill('2026-03')
  await button(p, '編集を確定').click()
  const text = await save(p, 'YAML を保存', info.outputPath('draft.yaml'))
  const draft = readLedger(text)
  expect(draft.records[0]!.local!.uuid).toBeTruthy()
  await open(p, info.outputPath('draft.yaml'))
  await nav(p, '検証・変換')
  await button(p, '差分を表示').click()
  const id = p.getByLabel('会員ID', { exact: true })
  await expect(id).toBeFocused()
  await id.fill('123')
  await id.press('Enter')
  await expect(id).toHaveAccessibleDescription(/半角の R/)
  await id.fill('R123456789')
  await button(p, 'この会員IDで差分を表示').click()
  await expect(p.locator('.diff')).toContainText('closed')
  const ready = readLedger(await save(p, 'YAML を保存', info.outputPath('ready.yaml')))
  expect(ready.records).toEqual(draft.records)
  expect(ready.local?.member_id).toBe('R123456789')
  await open(p, info.outputPath('ready.yaml'))
  await nav(p, '検証・変換')
  await button(p, '差分を表示').click()
  await expect(p.locator('.diff')).toContainText('R123456789')
  const accept = p.getByLabel(/対象ID、公開範囲/)
  await accept.check()
  await button(p, '登録先を変更').click()
  await id.fill('R123456780')
  await id.press('Enter')
  await expect(p.locator('.diff')).toContainText('R123456780')
  await expect(accept).not.toBeChecked()
})
test('基本情報があれば会員IDを引き継いで追加した全業績に適用する', async ({ page: p }) => {
  await open(p, 'tests/fixtures/example.json')
  for (const title of ['海岸の音', '街路の音']) {
    await button(p, '新規業績').click()
    await button(p, '入力を始める').click()
    await p.locator('[data-path="paper_title/ja"]').fill(title)
    await p.locator('[data-path=publication_date]').fill('2025-04')
    await button(p, '編集を確定').click()
  }
  await nav(p, '検証・変換')
  await button(p, '差分を表示').click()
  await expect(p.getByText(/登録先の研究者.*R000000001/)).toBeVisible()
  const inserts = (await p.locator('.diff pre').allTextContents()).map((s) => JSON.parse(s))
  expect(inserts.map((e) => [e.insert.user_id, e.merge.paper_title.ja])).toEqual([
    ['R000000001', '海岸の音'],
    ['R000000001', '街路の音'],
  ])
})
test('オンライン操作はモックへ1回だけ，未保存警告と検証エラー', async ({ page: p }) => {
  await p.context().setOffline(false)
  let count = 0
  await p.route('https://api.crossref.org/**', async (route) => {
    count++
    await route.fulfill({
      contentType: 'application/json',
      body: fixture('crossref-demo.json'),
      headers: { 'access-control-allow-origin': '*' },
    })
  })
  await open(p, 'tests/fixtures/example.yaml')
  await p.locator('[data-index="7"]').click()
  await p.locator('[data-path=publication_date]').fill('2025-02-30')
  await button(p, '編集を確定').click()
  await expect(p.getByRole('alert')).toContainText('日付')
  await button(p, '元に戻す').click()
  await nav(p, 'Crossref')
  expect(count).toBe(0)
  p.once('dialog', (d) => d.accept())
  await button(p, 'この文献を照合').click()
  await expect(p.locator('[data-field=title]')).toContainText('要確認')
  expect(count).toBe(1)
  p.once('dialog', (d) => d.dismiss())
  await button(p, 'yaml2rmap ホーム').click()
  await expect(p.locator('nav')).toBeVisible()
})
test('外部接続なしの年表HTML', async ({ page: p }, info) => {
  const x = readLedger(fixture('example.yaml'))
  Object.assign(x.records[7]!.merge!, {
    display: 'disclosed',
    custom_items: { test: 'PRIVATE' },
    paper_title: { ja: '信号処理 & <音響>' },
  })
  Object.assign(x.records[6]!.merge!, { display: 'disclosed', award_date: '2025-10' })
  const r = await renderTimeline(x, { lastYear: 2026 })
  const path = info.outputPath('timeline.html')
  await writeFile(path, r.html)
  const network: string[] = []
  p.on('request', (r) => {
    if (/^https?:/.test(r.url())) network.push(r.url())
  })
  await p.goto(pathToFileURL(path).href)
  await expect(p.locator('figure')).toBeVisible()
  await expect(p.locator('[data-chart-award-id] .river-star-symbol')).toBeVisible()
  await p.locator('.river-output-bar').focus()
  await expect(p.locator('.river-output-bar .river-tooltip')).toBeVisible()
  expect(network).toEqual([])
  expect(r.html).not.toMatch(/PRIVATE|JPMJ|JP00|花子/)
})
test('見本の全21区分の入力欄を表示し，保管用の JSONL を復元', async ({ page: p }, info) => {
  await open(p, 'tests/fixtures/example.json')
  const records = fixture('example.json')
    .trim()
    .split('\n')
    .map((s) => JSON.parse(s))
  for (const [i, r] of records.entries()) {
    await p.locator('[data-index="' + i + '"]').click()
    await expect(p.locator('.panelHead')).toContainText(r.insert.type + '/' + r.insert.id)
    await expect(p.locator('.recordPanel [data-path]').first()).toBeVisible()
  }
  await nav(p, '検証・変換')
  await button(p, '差分を表示').click()
  await expect(p.getByText('変更はありません。')).toBeVisible()
  const archive = await save(p, '復元JSONを保存', info.outputPath('archive.json'))
  expect(
    archive
      .trim()
      .split('\n')
      .map((s) => JSON.parse(s)),
  ).toEqual(records)
})
test('再取得後の対応表で移行先を確認して助成と照合履歴を引き継ぐ', async ({ page: p }, info) => {
  await open(p, 'tests/fixtures/review-example.yaml')
  await nav(p, '検証・変換')
  const fresh = fixture('example.json').replace('10007', '90007')
  await p
    .locator('input[accept=".json,.jsonl"]')
    .last()
    .setInputFiles({ name: 'fresh.json', mimeType: 'application/json', buffer: Buffer.from(fresh) })
  await button(p, '移行内容を確認').click()
  await expect(p.getByText(paper + ' → published_papers/90007（DOI一致）')).toBeVisible()
  await button(p, '対応を確認して移行').click()
  await expect(p.getByLabel('YAML 保存名')).toHaveValue('refreshed.yaml')
  await button(p, '差分を表示').click()
  await expect(p.getByText('変更はありません。')).toBeVisible()
  const saved = readLedger(await save(p, 'YAML を保存', info.outputPath('refreshed.yaml')))
  const publication = saved.local!.publications!['published_papers/90007']!
  expect(publication.funds).toEqual(['demo1', 'demo2'])
  expect(reviewState(publication.crossref!, 'title')).toBe('確認済み')
})
async function openEditedReview(p: Page) {
  const input = fixture('review-example.yaml').replace('Online source separation', 'Changed by editor')
  await p
    .locator('header input[type=file]')
    .setInputFiles({ name: 'external.yaml', mimeType: 'application/yaml', buffer: Buffer.from(input) })
  await expect(p.getByText('未保存', { exact: true })).toBeVisible()
}
test('未確認の差異だけを表示すると再確認と要確認の件数がタブの表示と一致する', async ({ page: p }) => {
  await openEditedReview(p)
  await nav(p, 'Crossref')
  await p.getByLabel('未確認の差異だけ').check()
  await expect(p.locator('.compareRow .tag')).toHaveText(['再確認', '要確認'])
  await expect(p.locator('nav .count')).toHaveText('2')
  await p.locator('[data-field=title]').getByRole('button', { name: '確認済みにする' }).click()
  await expect(p.locator('.compareRow .tag')).toHaveText(['要確認'])
  await expect(p.locator('nav .count')).toHaveText('1')
  await p.getByLabel('未確認の差異だけ').uncheck()
  await expect(p.locator('[data-field=title] .tag')).toHaveText('確認済み')
})
test('外部編集を再確認に戻し，年表の設定も台帳に保存', async ({ page: p }, info) => {
  await openEditedReview(p)
  await nav(p, 'Crossref')
  await expect(p.locator('[data-field=title]')).toContainText('再確認')
  await nav(p, '年表')
  await p.getByLabel('年度開始月').selectOption('1')
  await p.getByLabel('最終年度').fill('2026')
  await p.getByLabel('表示言語').selectOption('en')
  await expect(p.getByText('編集中', { exact: true })).toBeVisible()
  const saved = readLedger(await save(p, 'YAML を保存', info.outputPath('settings.yaml')))
  expect(saved.local!.sracc).toMatchObject({ startMonth: 1, lastYear: 2026, language: 'en' })
  expect(
    saved.local!.publications![paper]!.crossref!.history.filter((e) => e.action === 'external'),
  ).toHaveLength(1)
})
test('Crossref の応答が一致しない場合は元の YAML の行と DOI の位置を示す', async ({ page: p }) => {
  await open(p, 'tests/fixtures/example.yaml')
  await nav(p, 'Crossref')
  const response = {
    name: 'other.json',
    mimeType: 'application/json',
    buffer: Buffer.from(fixture('crossref-demo.json').replace('10.0000/example', '10.0000/another')),
  }
  const location = '63行目 published_papers/10007 /records/7/merge/identifiers/doi'
  await p.locator('input[type=file][multiple]').setInputFiles(response)
  await expect(p.getByRole('status').filter({ hasText: '照合成功 0 件' })).toContainText(location)
  await p.locator('input[type=file][accept=".json"]').setInputFiles(response)
  await expect(p.getByRole('alert')).toContainText(location)
})
test('書籍の一章の編者を入力して BibLaTeX に反映する', async ({ page: p }, info) => {
  await button(p, '見本で試す').click()
  await nav(p, '助成・謝辞')
  await p.getByText('BibLaTeX の補正').click()
  await p.getByLabel('文献種別').selectOption('incollection')
  await p.getByLabel('編者（1行1名）').fill('見本 花子\nE. Example')
  await button(p, '文献設定を確定').click()
  const x = readLedger(await save(p, 'YAML を保存', info.outputPath('chapter.yaml')))
  expect(x.local!.publications![paper]!.editors).toEqual(['見本 花子', 'E. Example'])
  await nav(p, 'BibLaTeX')
  const bib = await save(p, 'BibLaTeX を保存', info.outputPath('chapter.bib'))
  expect(bib).toContain('editor = {{見本 花子} and E. Example}')
  expect(bib).toBe(exportBibLaTeX(x).text)
})
test('見本の助成を変更し，保存した応答で出版済みを一括照合', async ({ page: p }, info) => {
  await button(p, '見本で試す').click()
  await nav(p, '助成・謝辞')
  await button(p, '助成を登録').click()
  await p.getByLabel('制度名', { exact: true }).fill('JST ACT-X')
  await p.getByLabel('助成番号', { exact: true }).fill('JPMJXX0001')
  await button(p, '登録する').click()
  await p.getByRole('checkbox', { name: /JST ACT-X/ }).check()
  await button(p, '文献設定を確定').click()
  await nav(p, 'Crossref')
  await p.locator('input[type=file][multiple]').setInputFiles({
    name: 'crossref-demo.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(sampleResponse)),
  })
  await expect(p.getByText(/照合成功 1 件/)).toBeVisible()
  await expect(p.locator('[data-field^="grant:"]').filter({ hasText: 'JST ACT-X' })).toContainText('要確認')
  const x = readLedger(await save(p, 'YAML を保存', info.outputPath('grants.yaml')))
  expect(x.local!.publications![paper]!.funds).toHaveLength(3)
  expect(x.local!.publications![paper]!.crossref!.last?.source).toBe('file')
})
