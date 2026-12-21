import { it, expect } from 'vitest'
import {
  parseResearchmap,
  readLedger,
  writeLedger,
  buildChanges,
  serializeResearchmap,
  migrateLedger,
  refreshLedger,
  addDraft,
  keyOf,
  validateLedger,
  parseMappings,
  exportBibLaTeX,
  summarize,
} from '../../index.js'
import { example, fixture, paper, uuid } from '../fixtures.js'
it('削除済みの未登録文献の UUID に別の文献を関連付けない', () => {
  const x = addDraft(parseResearchmap(''), 'misc', 'R1', {}, () => uuid)
  x.local = { publications: { [keyOf(x.records[0]!)]: { citekey: 'Reserved' } } }
  x.records.pop()
  const y = readLedger(writeLedger(x))
  expect(() => addDraft(y, 'misc', 'R1', {}, () => uuid)).toThrow('UUID')
})
it('旧版の未登録行は集計でき，仮IDの移行後に引用キーを固定して出力する', () => {
  const row = {
    insert: { type: 'misc', user_id: 'R1' },
    merge: { paper_title: { ja: '草稿' }, publication_date: '2025-03' },
  }
  const x = parseResearchmap(JSON.stringify(row))
  x.local = { publications: { 'misc/draft-0': { citekey: 'Draft2025' } } }
  const y = readLedger(writeLedger(x))
  expect(summarize(y)).toMatchObject({ unmigrated: 1, years: { 2024: 1 } })
  expect(() => exportBibLaTeX(y)).toThrow('移行')
  const migrated = migrateLedger(y, () => uuid).ledger
  expect(exportBibLaTeX(migrated).text).toContain('@misc{Draft2025')
  expect(summarize(migrated)).toMatchObject({ unmigrated: 0, unchecked: 1 })
})
it('コメントと精度と欠落を区別して並べ替え', () => {
  const x = readLedger('# 台帳\n' + fixture('example.yaml').replace("id: '10007'", "id: '10007' # 論文"))
  x.records.reverse()
  x.records.find((r) => keyOf(r) === paper)!.merge!.referee = false
  const text = writeLedger(x)
  expect(text).toContain('# 論文')
  expect(text).toContain('# 台帳')
  expect(readLedger(text)).toEqual(x)
  const z = parseResearchmap(
    '{"insert":{"type":"misc","id":"001"},"merge":{"publication_date":"","volume":null,"authors":{"en":[]},"referee":false,"test":0.025}}',
  )
  expect(validateLedger(z)).toEqual([])
  expect(readLedger(writeLedger(z))).toEqual(z)
})
it('著者を移動してから名前を直しても氏名ごとにコメントを維持する', () => {
  const yaml = fixture('example.yaml')
    .replace("name: 'H. Sample'", "name: 'H. Sample' # first author")
    .replace("name: 'A. Example'", "name: 'A. Example' # second author")
  const x = readLedger(yaml)
  const authors = x.records[7]!.merge!.authors as { en: { name: string }[] }
  authors.en.reverse()
  authors.en[0]!.name = 'A. Example Jr'
  const saved = writeLedger(x)
  expect(saved).toContain("name: 'A. Example Jr' # second author")
  expect(saved).toContain("name: 'H. Sample' # first author")
  expect(readLedger(saved)).toEqual(x)
})
it('著者を同じ表記に直したとき，編集していない著者とコメントが入れ替わらない', () => {
  const yaml = fixture('example.yaml')
    .replace("name: 'H. Sample'", "name: 'H. Sample' # lab A")
    .replace("name: 'A. Example'", "name: 'A. Example' # lab B")
  const x = readLedger(yaml)
  const authors = x.records[7]!.merge!.authors as { en: { name: string }[] }
  authors.en[0]!.name = 'A. Example'
  const saved = writeLedger(x)
  expect(saved).toMatch(/name: 'A\. Example' # lab A\s+- name: 'A\. Example' # lab B/)
  expect(readLedger(saved)).toEqual(x)
})
it('同じ業績の複数の更新行とそれぞれのコメントを保ったまま編集する', () => {
  const yaml = `version: rm-yaml/1
records:
  - update: {type: misc, id: '2'}
    doc: {volume: '8'} # first
  - update: {type: misc, id: '2'}
    doc: {number: '99'} # second
  - insert: {type: misc, id: '3'}
    merge: {volume: '6'}
`
  const x = readLedger(yaml)
  x.records[2]!.merge!.volume = '10'
  expect(readLedger(writeLedger(x))).toEqual(x)
  x.records[0]!.doc!.volume = '9'
  const saved = writeLedger(x)
  expect(saved).toMatch(/volume: '9'.*# first/)
  expect(saved).toMatch(/number: '99'.*# second/)
  expect(readLedger(saved)).toEqual(x)
})
it('DOI と手動の両方で ID を変更し，保存前に再移行してもコメントを保持する', () => {
  const yaml = fixture('review-example.yaml')
    .replace('paper_title:', 'paper_title: # paper title')
    .replace("citekey: 'Sample2025'", "citekey: 'Sample2025' # citekey")
    .replace('published_papers/10007:', 'published_papers/10007: # metadata')
  const x = readLedger(yaml)
  const once = refreshLedger(x, parseResearchmap(example.replace('10007', '90007'))).ledger
  const other = parseResearchmap(example.replace('10007', '80007'))
  other.records.reverse()
  const twice = refreshLedger(once, other, { 'published_papers/90007': 'published_papers/80007' }).ledger
  for (const moved of [once, twice]) {
    const saved = writeLedger(moved)
    for (const note of ['# paper title', '# citekey', '# metadata']) expect(saved).toContain(note)
    expect(readLedger(saved)).toEqual(moved)
  }
  expect(writeLedger(x)).toBe(yaml)
})
it.each([
  'x: !custom 2',
  'x: &a [a,b]\ny: [*a, *a]',
  'x: 1\nx: 2',
  'x: 12345678901234567890',
  'x: 0.123456789012345678901',
  'x: 0012',
  '__proto__: 1',
  'x: .inf',
  'x: !!js/function a',
])('危険なYAML %s', (s) => {
  expect(() => readLedger('version: rm-yaml/1\nrecords: []\n' + s)).toThrow()
})
it.each([
  '"a":4,"\\u0061":3',
  '"__proto__":1',
  '"a":0.9999999999999999999',
  '"a":1234567890123456789',
  '"a":1e-400',
])('曖昧なJSON %s', (s) => {
  expect(() => parseResearchmap('{"insert":{"type":"misc","id":"42"},"merge":{' + s + '}}')).toThrow()
})
it.each(['[]', '{"@type":"misc"}', '{"insert":{"type":"assistants"},"merge":{}}'])('対象外の入力 %s', (s) =>
  expect(() => parseResearchmap(s)).toThrow(),
)
it('診断の行は物理行を指す', () => {
  const x = parseResearchmap('\n\n' + example)
  x.records[7]!.merge!.referee = 'false'
  expect(validateLedger(x)[0]).toMatchObject({ id: paper, line: 10, path: '/records/7/merge/referee' })
})
it('比較元の取り違えと会員の競合を拒否', () => {
  const x = parseResearchmap(example)
  expect(() => buildChanges(x, parseResearchmap(example.replace('Online', 'Offline')))).toThrow()
  expect(() => buildChanges(x, parseResearchmap(example.replace('R000000001', 'R1234')))).toThrow()
})
it('旧 draft_ids は一度だけ移行し以降の並べ替えや削除で対応を変えない', () => {
  const x = readLedger(fixture('review-example.yaml'))
  const r = x.records[7]!
  delete r.insert!.id
  r.insert!.user_id = 'R000000001'
  const key = 'published_papers/draft-' + uuid
  x.local!.draft_ids = { 7: uuid }
  const p = x.local!.publications!
  p[key] = p[paper]!
  delete p[paper]
  const m = migrateLedger(x)
  expect(m).toMatchObject({ from: 'rm-yaml/1', to: 'rm-yaml/2', grants: 2, links: 2, events: 2 })
  const added = addDraft(m.ledger, 'misc', 'R000000001', { paper_title: { ja: '別件' } })
  added.records.reverse()
  added.records.pop()
  const saved = readLedger(writeLedger(added))
  expect(saved.local!.publications![key]?.crossref?.checks).toBe(1)
  expect(saved.records.find((e) => keyOf(e) === key)?.merge?.paper_title).toEqual(r.merge?.paper_title)
  expect(serializeResearchmap(saved)).not.toContain(uuid)
  expect(x.version).toBe('rm-yaml/1')
})
it('再取得時の関連と旧履歴，一意なDOIと競合', () => {
  const x = readLedger(fixture('review-example.yaml'))
  const fresh = parseResearchmap(example.replace('10007', '90007'))
  const result = refreshLedger(x, fresh)
  expect(result.mapping[0]?.by).toBe('doi')
  expect(result.ledger.local?.publications?.['published_papers/90007']).toEqual(x.local!.publications![paper])
  expect(() => refreshLedger(x, parseResearchmap(example.replace('R000000001', 'R2')))).toThrow()
  expect(() =>
    refreshLedger(x, parseResearchmap(example.replace('10.0000/example', '10.0000/other'))),
  ).toThrow()
  fresh.records.push({ ...fresh.records[7]!, insert: { type: 'published_papers', id: '99' } })
  expect(() => refreshLedger(x, fresh)).toThrow()
  expect(refreshLedger(x, fresh, { [paper]: 'published_papers/99' }).mapping[0]?.by).toBe('manual')
})
it('文献設定がない場合も別DOIを検出し，手動の対応を重複させない', () => {
  const x = parseResearchmap(example)
  const fresh = parseResearchmap(example.replace('10.0000/example', '10.0000/other'))
  expect(() => refreshLedger(x, fresh)).toThrow('DOI')
  expect(() => parseMappings([paper + '=' + paper, paper + '=published_papers/90007'])).toThrow('対応')
  expect(() => parseMappings([paper + '=' + paper + '=misc/5'])).toThrow('対応')
  expect(() => refreshLedger(x, fresh, { [paper]: 'misc/10008' })).toThrow('対応')
  expect(refreshLedger(x, fresh, parseMappings([paper + '=' + paper])).mapping[0]?.by).toBe('manual')
})
it.each([13, 20])('個人設定のない業績でも同じIDの別DOIを手動確認に回す（行位置 %i）', (i) => {
  const old = parseResearchmap(example)
  const fresh = parseResearchmap(example)
  const key = keyOf(old.records[i]!)
  old.records[i]!.merge!.identifiers = { doi: ['10.0000/old'] }
  fresh.records[i]!.merge!.identifiers = { doi: ['10.0000/new'] }
  expect(() => refreshLedger(old, fresh)).toThrow(
    expect.objectContaining({
      diagnostics: [expect.objectContaining({ id: key, code: 'AMBIGUOUS' })],
    }),
  )
  expect(refreshLedger(old, fresh, { [key]: key }).mapping).toContainEqual({
    from: key,
    to: key,
    by: 'manual',
  })
  fresh.records[i]!.insert!.id = '90000'
  fresh.records[i]!.merge!.identifiers = { doi: ['10.0000/old'] }
  expect(refreshLedger(old, fresh).mapping).toContainEqual({
    from: key,
    to: keyOf(fresh.records[i]!),
    by: 'doi',
  })
})
it('再取得時は全業績の有無を検査し，欠落した行を特定する', () => {
  const old = parseResearchmap(example)
  for (const [i, r] of old.records.entries()) {
    if (!i) continue
    const fresh = parseResearchmap(example)
    fresh.records.splice(i, 1)
    expect(() => refreshLedger(old, fresh)).toThrow(
      expect.objectContaining({
        diagnostics: [expect.objectContaining({ code: 'AMBIGUOUS', id: keyOf(r), line: i + 1 })],
      }),
    )
  }
})
it.each(['old', 'fresh'])('本文と操作のIDが矛盾した台帳では手動対応でも移行しない（%s）', (side) => {
  const old = readLedger(fixture('review-example.yaml'))
  const fresh = parseResearchmap('\n' + example)
  const bad = side === 'old' ? old : fresh
  bad.records[7]!.merge!['rm:id'] = '90123'
  const before = structuredClone(old)
  const diagnostic = expect.objectContaining({
    code: 'CONFLICT',
    id: paper,
    line: side === 'old' ? 63 : 9,
    path: '/records/7/merge/rm:id',
  })
  expect(() => refreshLedger(old, fresh, { [paper]: paper })).toThrow(
    expect.objectContaining({ diagnostics: [diagnostic] }),
  )
  expect(old).toEqual(before)
  expect(readLedger(writeLedger(bad)).records).toEqual(bad.records)
})
it('旧仮IDがすでに UUID のときも，移行後の未登録行にコメントを残す', () => {
  const source = `version: rm-yaml/1
records:
  - insert: {type: misc, user_id: R1}
    merge:
      paper_title:
        ja: '仮題' # 題名を再確認
local:
  draft_ids: {'0': '${uuid}'}
`
  const { ledger } = migrateLedger(readLedger(source))
  const text = writeLedger(ledger)
  expect(text).toContain("ja: '仮題' # 題名を再確認")
  expect(readLedger(text).records[0]!.local?.uuid).toBe(uuid)
})
it('UUID の付け直しで受賞元と対象業績，略称，文献設定の参照がすべて移る', () => {
  const x = readLedger(fixture('review-example.yaml'))
  for (const i of [6, 7, 14]) delete x.records[i]!.insert!.id
  const l = x.local!
  l.draft_ids = { 6: 'a', 7: 'p', 14: 'g' }
  l.publications = { 'published_papers/draft-p': l.publications![paper]! }
  l.grants!.demo1!.project_id = 'draft-g'
  const label = { public: false, label: '略称' }
  l.sracc = {
    awards: { 'awards/draft-a': 'published_papers/draft-p' },
    shortLabels: { 'research_projects/draft-g': label },
  }
  let n = 0
  const result = migrateLedger(readLedger(writeLedger(x)), () => uuid.slice(0, -1) + ++n)
  const y = readLedger(writeLedger(result.ledger))
  const [award, work, project] = [6, 7, 14].map((i) => keyOf(y.records[i]!)) as [string, string, string]
  expect(y.local?.publications?.[work]?.crossref?.checks).toBe(1)
  expect(y.local?.sracc).toEqual({ awards: { [award]: work }, shortLabels: { [project]: label } })
  expect(y.local?.grants?.demo1?.project_id).toBe(project.split('/')[1])
  expect(l.grants!.demo1!.project_id).toBe('draft-g')
  expect(migrateLedger(y).mapping).toEqual([])
})
it.each([
  { awards: { 'awards/draft-a': paper } },
  { awards: { 'awards/10006': 'published_papers/draft-p' } },
  { shortLabels: { 'research_projects/draft-g': { label: '助成', public: false } } },
])('行を特定できない旧仮IDの年表設定を残して移行しない（%j）', (sracc) => {
  const x = readLedger(fixture('example.yaml'))
  x.local!.sracc = sracc
  expect(() => migrateLedger(x)).toThrow(
    expect.objectContaining({
      diagnostics: [
        expect.objectContaining({ code: 'ORPHAN', path: expect.stringContaining('/local/sracc/') }),
      ],
    }),
  )
})
it('再取得で受賞と論文の ID，期間の略称，助成の課題IDを同時に引き継ぐ', () => {
  const x = readLedger(fixture('review-example.yaml'))
  const label = { label: '略称', public: true }
  x.local!.sracc = { awards: { 'awards/10006': paper }, shortLabels: { 'research_projects/10014': label } }
  x.local!.grants!.demo1!.project_id = '10014'
  const fresh = parseResearchmap(
    example.replace('10007', '90007').replace('10006', '90006').replace('10014', '90014'),
  )
  const changes = parseMappings([
    'awards/10006=awards/90006',
    'research_projects/10014=research_projects/90014',
  ])
  const y = refreshLedger(x, fresh, changes).ledger
  expect(y.local!.sracc).toEqual({
    awards: { 'awards/90006': 'published_papers/90007' },
    shortLabels: { 'research_projects/90014': label },
  })
  expect(y.local!.grants!.demo1!.project_id).toBe('90014')
  expect(x.local!.grants!.demo1!.project_id).toBe('10014')
  expect(buildChanges(readLedger(writeLedger(y)), fresh).records).toHaveLength(0)
})
