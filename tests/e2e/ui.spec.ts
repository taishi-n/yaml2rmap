import { expect, test, type Locator, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { readLedger, recordCheck, serializeResearchmap } from '../../index.js'
import { makeSample, samplePaper as paper, sampleResponse } from '../../apps/web/src/sample.js'
import { button, download, nav, openWeb } from './web.js'

const example = serializeResearchmap(makeSample(recordCheck).ledger)

test.beforeEach(async ({ page }) => {
  await openWeb(page)
  await button(page, '見本で試す').click()
})

const json = (name: string, text: string) => ({
  name,
  mimeType: 'application/json',
  buffer: Buffer.from(text),
})
const broken = json('broken.json', '{"insert":')

test('比較元を選び直したら以前の差分を無効にし，復旧後も再確認を求める', async ({ page: p }) => {
  await p.locator('[data-path=referee]').uncheck()
  await nav(p, '検証・変換')
  const file = p.getByLabel('比較元の JSON を選択')
  const preview = button(p, '差分を表示')
  const accept = p.getByLabel(/対象ID、公開範囲/)
  const save = button(p, '差分JSONを保存')
  await preview.click()
  await accept.check()
  await expect(save).toBeEnabled()

  await file.setInputFiles(broken)
  await expect(p.getByRole('alert')).toContainText('JSON')
  await expect(preview).toBeDisabled()
  await expect(save).toHaveCount(0)
  await nav(p, '集計')
  await nav(p, '検証・変換')
  await expect(preview).toBeDisabled()
  await file.setInputFiles(broken)
  await expect(p.getByRole('alert')).toBeVisible()
  await file.setInputFiles(json('元の台帳.json', example))
  await preview.click()
  await expect(p.getByRole('alert')).toHaveCount(0)
  await expect(p.getByText(/元の台帳\.json/)).toBeVisible()
  await expect(p.locator('.diff')).toContainText(paper)
  await expect(accept).not.toBeChecked()
  await expect(save).toBeDisabled()
})

test('移行先の読込失敗で前の対応表を破棄し，正常な原本で移行をやり直す', async ({ page: p }) => {
  await nav(p, '検証・変換')
  const file = p.getByLabel('新しい一括 JSON を選択')
  const inspect = button(p, '移行内容を確認')
  const commit = button(p, '対応を確認して移行')
  await file.setInputFiles(json('first.json', example.replace('10007', '90007')))
  await inspect.click()
  await expect(p.getByText(/→ published_papers\/90007/)).toBeVisible()
  await file.setInputFiles(broken)
  await expect(p.getByRole('alert')).toContainText('JSON')
  await expect(commit).toHaveCount(0)
  await expect(inspect).toHaveCount(0)
  await expect(button(p, '差分を表示')).toBeEnabled()
  await file.setInputFiles(json('second.json', example.replace('10007', '80007')))
  await inspect.click()
  await expect(p.getByRole('alert')).toHaveCount(0)
  await expect(p.getByText(/→ published_papers\/80007/)).toBeVisible()
  await commit.click()
  await expect(p.getByText(/second\.json/)).toBeVisible()
  await nav(p, '登録・編集')
  await expect(p.locator('.panelHead')).toContainText('published_papers/80007')
})

async function delayRead(file: Locator, content: string) {
  await file.evaluate(async (input: HTMLInputElement, data) => {
    const transfer = new DataTransfer()
    const slow = new File([data], 'slow.json')
    const bytes = await slow.arrayBuffer()
    slow.arrayBuffer = () =>
      new Promise((resolve) => {
        document.addEventListener('finish-read', () => resolve(bytes), { once: true })
      })
    transfer.items.add(slow)
    input.files = transfer.files
    input.dispatchEvent(new Event('change'))
  }, content)
}
async function finishRead(p: Page) {
  await p.evaluate(() => {
    document.dispatchEvent(new Event('finish-read'))
    return new Promise<void>((done) => requestAnimationFrame(() => done()))
  })
}

test('台帳の読込順が逆転しても最後に指定したファイルの内容を保存する', async ({ page: p }) => {
  const file = p.getByLabel('台帳ファイル')
  await delayRead(file, example)
  await file.setInputFiles('tests/fixtures/example.yaml')
  const name = p.getByLabel('YAML 保存名')
  await expect(name).toHaveValue('example.yaml')
  await finishRead(p)
  const saved = await download(p, 'YAML を保存')
  expect(saved.suggestedFilename()).toBe('example.yaml')
  expect(readLedger(await readFile(await saved.path(), 'utf8')).records).toHaveLength(21)
})

test('台帳の読込中にホームへ戻って新しい台帳を選べば古い読込エラーを表示しない', async ({ page: p }) => {
  await delayRead(p.getByLabel('台帳ファイル'), '{')
  await button(p, 'yaml2rmap ホーム').click()
  await button(p, '空の台帳を作成').click()
  await finishRead(p)
  await expect(p.getByLabel('YAML 保存名')).toHaveValue('ledger.yaml')
  await expect(p.getByRole('alert')).toHaveCount(0)
})

test('照合応答を選び直したら先のファイルのエラーで確認作業を中断しない', async ({ page: p }) => {
  await nav(p, 'Crossref')
  const file = p.getByLabel('応答JSONを開く')
  await delayRead(file, '{')
  const next = { ...sampleResponse.message, title: ['Latest response'] }
  await file.setInputFiles(json('latest.json', JSON.stringify(next)))
  await expect(p.locator('[data-field=title]')).toContainText('Latest response')
  const reason = p.getByLabel('題名の確認理由')
  await reason.fill('採択時の表記')
  await finishRead(p)
  await expect(p.getByRole('alert')).toHaveCount(0)
  await expect(reason).toHaveValue('採択時の表記')
})
test('先に選んだ比較元の読込が遅れても，後の選択と確認結果を維持する', async ({ page: p }) => {
  await nav(p, '検証・変換')
  const file = p.getByLabel('比較元の JSON を選択')
  await delayRead(file, example.replace('"referee":true', '"referee":false'))
  await expect(button(p, '差分を表示')).toBeDisabled()
  await file.setInputFiles(json('current.json', example))
  await button(p, '差分を表示').click()
  await expect(p.getByText('変更はありません。')).toBeVisible()
  await finishRead(p)
  await expect(p.getByText(/current\.json/)).toBeVisible()
  await expect(p.getByText('変更はありません。')).toBeVisible()
})

test('台帳を別形式の名前で保存しても，保存名のまま再読込できる', async ({ page: p }, info) => {
  const name = p.getByLabel('YAML 保存名')
  const title = p.locator('[data-path="paper_title/en"]')
  await title.fill('保存した論文の例')
  await name.fill('台帳.json')
  const file = await download(p, 'YAML を保存')
  expect(file.suggestedFilename()).toBe('台帳.yaml')
  await expect(name).toHaveValue('台帳.yaml')
  const path = info.outputPath(file.suggestedFilename())
  await file.saveAs(path)
  await button(p, 'yaml2rmap ホーム').click()
  await p.locator('header input[type=file]').setInputFiles(path)
  await p.locator('[data-index="7"]').click()
  await expect(title).toHaveValue('保存した論文の例')
})

test('保存名を空にしても各形式の既定名を使う', async ({ page: p }) => {
  async function check(input: string, label: string, expected: string) {
    const field = p.getByLabel(input)
    await field.fill('  ')
    const file = await download(p, label)
    expect(file.suggestedFilename()).toBe(expected)
    await expect(field).toHaveValue(expected)
  }
  await p.locator('[data-path=display]').selectOption('disclosed')
  await nav(p, '検証・変換')
  await button(p, '差分を表示').click()
  await p.getByLabel(/対象ID、公開範囲/).check()
  await check('差分ファイル名', '差分JSONを保存', 'changes.json')
  await check('復元ファイル名', '復元JSONを保存', 'archive.json')
  await nav(p, 'BibLaTeX')
  await check('出力ファイル名', 'BibLaTeX を保存', 'publications.bib')
  await nav(p, '年表')
  await p.getByLabel('ID と公開予定の内容を確認しました').check()
  await check('年表ファイル名', '年表用JSONLを出力', 'timeline.jsonl')
})

async function expectVisibleFocus(field: Locator) {
  await expect(field).toBeFocused()
  await expect
    .poll(() =>
      field.evaluate((el) => {
        const r = el.getBoundingClientRect()
        return [r.top + 1, r.bottom - 1].every((y) =>
          el.contains(document.elementFromPoint(r.left + r.width / 2, y)),
        )
      }),
    )
    .toBe(true)
}

test('TabとShift＋Tabで移動する著者名を操作バーの上に表示する', async ({ page: p }) => {
  await p.setViewportSize({ width: 1280, height: 720 })
  const author = p.locator('[data-path="authors/en/1/name"]')
  await p.locator('[data-path="authors/en/0/name"]').focus()
  await p.keyboard.press('Tab')
  await expect(button(p, '著者 英語 1 を下へ')).toBeFocused()
  await p.keyboard.press('Tab')
  await expectVisibleFocus(author)
  await p.keyboard.press('Tab')
  await p.evaluate(() => window.scrollTo(0, 0))
  await p.keyboard.press('Shift+Tab')
  await expectVisibleFocus(author)
})

test('横向きの狭い画面で一覧をTabキーでたどっても各行が見える', async ({ page: p }) => {
  await p.setViewportSize({ width: 844, height: 390 })
  const rows = p.locator('.recordList button')
  await rows.first().focus()
  for (const row of (await rows.all()).slice(1)) {
    await p.keyboard.press('Tab')
    await expect(row).toBeFocused()
    await expect(row).toBeInViewport({ ratio: 0.98 })
  }
})

test('直接移動，件数の変化，幅の変更でも選択中のタブ全体が見える', async ({ page: p }) => {
  const active = p.locator('nav [aria-current="page"]')
  await p.setViewportSize({ width: 390, height: 844 })
  await p.locator('.panelHead').getByRole('button', { name: 'Crossref' }).click()
  await expect(active).toContainText('Crossref')
  await expect(active).toBeInViewport({ ratio: 0.99 })
  await button(p, '見本の応答で照合').click()
  await expect(active.locator('.count')).toHaveText('2')
  await expect(active).toBeInViewport({ ratio: 0.99 })
  await nav(p, '年表')
  await nav(p, 'Crossref')
  await button(p, '台帳を修正').click()
  await expect(active).toHaveText('登録・編集')
  await expect(active).toBeInViewport({ ratio: 0.99 })
  await p.setViewportSize({ width: 1280, height: 720 })
  await nav(p, '年表')
  await p.setViewportSize({ width: 320, height: 568 })
  await expect(active).toBeInViewport({ ratio: 0.99 })
})

test('入力エラーを入力欄に関連付けて，欄全体が見える位置に戻す', async ({ page: p }) => {
  await p.setViewportSize({ width: 390, height: 844 })
  const date = p.locator('[data-path=publication_date]')
  await date.fill('2025-02-30')
  await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
  await button(p, '編集を確定').click()
  await expectVisibleFocus(date)
  await expect(date).toHaveAttribute('aria-invalid', 'true')
  await expect(date).toHaveAccessibleDescription(/実在する日付/)
  await date.fill('2025-02-28')
  await button(p, '編集を確定').click()
  await expect(date).not.toHaveAttribute('aria-invalid', 'true')
  await expect(p.getByRole('alert')).toHaveCount(0)
})

test('保存やタブ移動を入力エラーで中止したときも，入力欄と現在のタブに戻れる', async ({ page: p }) => {
  await p.setViewportSize({ width: 390, height: 844 })
  const date = p.locator('[data-path=publication_date]')
  await date.fill('2025-02-30')
  await p.evaluate(() => window.scrollTo(0, 0))
  await p.keyboard.press('Control+s')
  await expectVisibleFocus(date)
  await nav(p, '年表')
  const active = p.locator('nav [aria-current="page"]')
  await expect(active).toHaveText('登録・編集')
  await expectVisibleFocus(date)
  await p.evaluate(() => window.scrollTo(0, 0))
  await expect(active).toBeInViewport({ ratio: 0.99 })
  await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
  await p.keyboard.press('Meta+s')
  await expectVisibleFocus(date)
  await expect(date).toHaveValue('2025-02-30')
})

test('絞り込みで編集中の業績が一覧から外れたことを示し，入力途中でも戻れる', async ({ page: p }) => {
  const title = p.locator('[data-path="paper_title/en"]')
  await title.fill('編集中の題名')
  await p.getByLabel('業績を検索').fill('10008')
  await expect(p.locator('.recordList button')).toHaveCount(1)
  await expect(p.getByRole('status').filter({ hasText: '検索結果' })).toContainText(paper)
  await button(p, '絞り込みを解除').click()
  await expect(p.locator('.recordList .selected')).toContainText('10007')
  await expect(title).toHaveValue('編集中の題名')
})

test('画面の見出しと著者の順番で編集対象を区別できる', async ({ page: p }) => {
  const heading = p.getByRole('heading', { level: 1 })
  await expect(heading).toContainText('登録・編集')
  const first = p.locator('[data-path="authors/en/0/name"]')
  await button(p, '著者 英語 2 を上へ').click()
  await expect(first).toHaveValue('Reiko Ogawa')
  await button(p, '著者 英語 1 を下へ').click()
  await expect(first).toHaveValue('Yusuke Matsuda')
  await button(p, '元に戻す').click()
  await nav(p, '助成・謝辞')
  await expect(heading).toContainText('助成・謝辞')
})

async function addField(p: Page, key: string) {
  await p.getByLabel('追加項目', { exact: true }).selectOption(key)
  await button(p, '項目を追加').click()
}

test('任意欄を空のまま確定し，入力した変更だけを差分に出す', async ({ page: p }) => {
  await expect(p.locator('[data-path="paper_title/en"]')).toHaveAccessibleDescription(/新規登録時に必須/)
  await expect(p.locator('[data-path="authors/en/0/name"]')).toHaveAccessibleDescription(/任意/)
  await button(p, '＋ 日本語').first().click()
  await expectVisibleFocus(p.locator('[data-path="paper_title/ja"]'))
  await button(p, '＋ 著者 英語を追加').click()
  await expectVisibleFocus(p.locator('[data-path="authors/en/2/name"]'))
  await addField(p, 'volume')
  await expect(p.locator('[data-path=volume]')).toHaveAccessibleDescription(/任意/)
  await p.locator('[data-path=volume]').fill('   ')
  await addField(p, 'invited')
  await addField(p, 'see_also')
  await p.locator('[data-path=referee]').uncheck()
  await button(p, '編集を確定').click()
  await nav(p, '検証・変換')
  await button(p, '差分を表示').click()
  expect(JSON.parse(await p.locator('.diff pre').innerText())).toEqual({
    update: { type: 'published_papers', id: '10007' },
    doc: { referee: false },
  })
})

test('関連リンクは入力を再開したときも必要な欄を示し，完成した行を差分に出す', async ({ page: p }) => {
  await addField(p, 'see_also')
  const url = p.locator('[data-path="see_also/0/@id"]')
  const kind = p.locator('[data-path="see_also/0/label"]')
  await url.fill('https://example.org/article')
  await button(p, '編集を確定').click()
  await expect(kind).toHaveAccessibleDescription(/この行では必須/)
  await kind.selectOption('url')
  await nav(p, '検証・変換')
  await p.getByLabel('比較元の JSON を選択').setInputFiles(json('current.json', example))
  await button(p, '差分を表示').click()
  expect(JSON.parse(await p.locator('.diff pre').innerText())).toEqual({
    update: { type: 'published_papers', id: '10007' },
    doc: { see_also: [{ '@id': 'https://example.org/article', label: 'url' }] },
  })
})

test('公開期間の猶予を選ぶと公開予定日が必須になり，日付と一緒に確定できる', async ({ page: p }) => {
  await p.locator('[data-index="20"]').click()
  await addField(p, 'access_right')
  const access = p.locator('[data-path=access_right]')
  await expect(access).toHaveAccessibleDescription('任意')
  await access.selectOption('embargoed access')
  const date = p.locator('[data-path=access_rights_date]')
  await expect(date).toHaveAccessibleDescription('必須')
  await button(p, '編集を確定').click()
  await expectVisibleFocus(date)
  await date.fill('2027-04')
  await nav(p, '検証・変換')
  await p.getByLabel('比較元の JSON を選択').setInputFiles(json('current.json', example))
  await button(p, '差分を表示').click()
  expect(JSON.parse(await p.locator('.diff pre').innerText())).toEqual({
    update: { type: 'research_data', id: '10020' },
    doc: { access_right: 'embargoed access', access_rights_date: '2027-04' },
  })
})

test('著者を上下矢印で並べ替えて保存すると，YAML のコメントも著者と一緒に移る', async ({ page: p }) => {
  const source = (await readFile('tests/fixtures/example.yaml', 'utf8'))
    .replace("name: 'H. Sample'", "name: 'H. Sample' # affiliation A")
    .replace("name: 'A. Example'", "name: 'A. Example' # affiliation B")
  await p.getByLabel('台帳ファイル').setInputFiles({
    name: 'authors.yaml',
    mimeType: 'application/yaml',
    buffer: Buffer.from(source),
  })
  await p.locator('[data-index="7"]').click()
  await button(p, '著者 英語 2 を上へ').click()
  const file = await download(p, 'YAML を保存')
  const text = await readFile(await file.path(), 'utf8')
  expect(text).toMatch(/A\. Example' # affiliation B\s+- name: 'H\. Sample' # affiliation A/)
  await button(p, '著者 英語 2 を上へ').click()
  await p.locator('[data-path="authors/en/0/name"]').fill('Hanako Sample')
  await p.locator('[data-path="authors/en/1/name"]').fill('Akira Example')
  await button(p, '編集を確定').click()
  await button(p, '著者 英語 2 を上へ').click()
  await p.locator('[data-path="authors/en/0/name"]').fill('Example, Akira')
  await p.locator('[data-path="authors/en/1/name"]').fill('Sample, Hanako')
  const revised = await download(p, 'YAML を保存')
  const final = await readFile(await revised.path(), 'utf8')
  expect(final).toMatch(/Example, Akira' # affiliation B\s+- name: 'Sample, Hanako' # affiliation A/)
})
test('入力済みの欄を空にしても，並べ替えた各著者と元の値を保持する', async ({ page: p }) => {
  await button(p, '著者 英語 2 を上へ').click()
  await p.locator('[data-path="authors/en/0/name"]').fill('')
  await p.locator('[data-path=starting_page]').fill('')
  await addField(p, 'invited')
  await p.locator('[data-path=invited]').selectOption({ label: 'いいえ' })
  const file = await download(p, 'YAML を保存')
  const saved = readLedger(await readFile(await file.path(), 'utf8'))
  expect(saved.records[7]!.merge).toMatchObject({
    authors: { en: [{ name: 'Reiko Ogawa' }, { name: 'Yusuke Matsuda' }] },
    starting_page: '1',
    invited: false,
  })
})

test('新規論文の必須項目と任意項目を示し，英語だけで登録候補を作れる', async ({ page: p }) => {
  await button(p, 'yaml2rmap ホーム').click()
  await button(p, '空の台帳を作成').click()
  await button(p, '入力を始める').click()
  await expect(p.locator('[data-path=publication_date]')).toHaveAccessibleDescription('必須')
  await button(p, '＋ 英語').click()
  await p.locator('[data-path="paper_title/en"]').fill('Example title')
  await p.locator('[data-path=publication_date]').fill('2026')
  await addField(p, 'authors')
  await expectVisibleFocus(p.locator('[data-path="authors/ja/0/name"]'))
  await expect(p.locator('[data-path="authors/ja/0/name"]')).toHaveAccessibleDescription(/任意/)
  await nav(p, '検証・変換')
  await button(p, '差分を表示').click()
  await p.getByLabel('会員ID', { exact: true }).fill('R123456789')
  await button(p, 'この会員IDで差分を表示').click()
  expect(JSON.parse(await p.locator('.diff pre').innerText())).toEqual({
    insert: { type: 'published_papers', user_id: 'R123456789' },
    merge: { display: 'closed', paper_title: { en: 'Example title' }, publication_date: '2026' },
  })
})
