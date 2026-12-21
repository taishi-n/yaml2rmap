import { readFileSync } from 'node:fs'
import Ajv from 'ajv/dist/2020.js'
import { it, expect } from 'vitest'
import {
  readLedger,
  writeLedger,
  parseResearchmap,
  refreshLedger,
  addDraft,
  copyLedger,
  keyOf,
  buildChanges,
  serializeResearchmap,
  validateLedger,
  type Ledger,
} from '../../index.js'
import { example, fixture, uuid } from '../fixtures.js'

const source = () => parseResearchmap(example)
it.each([
  ['discipline_number', 'Z'],
  ['discipline_number', 'A1234'],
  ['item_number', '?xxx'],
  ['item_number', 'A１２３４５'],
  ['item_number', 'A12345 '],
])('研究分野の %s で %s を保管できても新規と更新には使えない', (key, value) => {
  const x = source()
  const b = x.records[2]!.merge!
  b[key] = value
  const stored = readLedger(writeLedger(x))
  expect(stored.records[2]!.merge![key]).toBe(value)
  const draft = addDraft(parseResearchmap(''), 'research_areas', 'R1', b)
  for (const [ledger, base] of [
    [stored, source()],
    [draft, parseResearchmap('')],
  ] as const) {
    expect(() => buildChanges(ledger, base)).toThrow(
      expect.objectContaining({
        diagnostics: [
          expect.objectContaining({
            path: expect.stringContaining('/merge/' + key),
            message: expect.stringContaining(key === 'discipline_number' ? '3桁' : '5桁'),
          }),
        ],
      }),
    )
  }
})
it('本人が不明でも下書きを保存し，新規差分でだけ登録先を共有する', () => {
  const base = parseResearchmap('')
  const x = addDraft(base, 'published_papers')
  Object.assign(x.records[0]!.merge!, { paper_title: { ja: '草稿' }, publication_date: '2025-03' })
  const y = readLedger(writeLedger(addDraft(x, 'awards', undefined, { award_name: { ja: '論文賞' } })))
  expect(() => buildChanges(y, base)).toThrow('会員ID')
  y.local = { member_id: 'R01234' }
  const saved = writeLedger(y)
  const changes = buildChanges(readLedger(saved), base)
  expect(changes.records.map((r) => r.insert)).toEqual([
    { type: 'published_papers', user_id: 'R01234' },
    { type: 'awards', user_id: 'R01234' },
  ])
  expect(serializeResearchmap(y)).toBe(serializeResearchmap({ version: y.version, records: y.records }))
  expect(() => readLedger(saved.replace('R01234', 'invalid'))).toThrow('会員ID')
})

it('基本情報または既存の宛先を使い，台帳や比較元で本人が異なる場合は止める', () => {
  const base = source()
  const draft = addDraft(base, 'awards', undefined, { award_name: { ja: '論文賞' } })
  expect(buildChanges(draft, base).records[0]?.insert).toEqual({ type: 'awards', user_id: 'R000000001' })
  const conflict = { ...draft, local: { member_id: 'R2' } }
  expect(() => buildChanges(conflict, base)).toThrow('会員ID')
  const other = source()
  other.records[0]!.insert!.id = 'R123'
  expect(() => buildChanges(draft, other)).toThrow('会員ID')
  const empty = parseResearchmap('')
  const legacy = addDraft(empty, 'awards', 'R1', { award_name: { ja: '奨励賞' } })
  const more = addDraft(legacy, 'awards', undefined, { award_name: { ja: '論文賞' } })
  expect(buildChanges(more, empty).records.map((r) => r.insert?.user_id)).toEqual(['R1', 'R1'])
})
it('Draft 2020-12 厳格設定で保存・新規・更新を区別する', () => {
  const ajv = new Ajv({ strict: true, inlineRefs: false })
  ajv.addKeyword('x-options')
  const compiled = (mode: string) =>
    ajv.compile(JSON.parse(readFileSync('schemas/' + mode + '.schema.json', 'utf8')))
  const archive = compiled('records'),
    insert = compiled('new'),
    update = compiled('update')
  const x = source(),
    y = copyLedger(x)
  y.records[7]!.merge!.extra = 'unknown'
  expect(archive(y)).toBe(true)
  expect(insert(y)).toBe(false)
  expect(update(y)).toBe(false)
  const changed: Ledger = {
    version: 'rm-yaml/1',
    records: [{ update: { type: 'published_papers', id: '12' }, doc: { referee: false } }],
  }
  expect(update(changed)).toBe(true)
  changed.records[0]!.doc!.identifiers = { doi: ['10.0000/test'], 'rm:research_project_id': ['5000'] }
  expect(update(changed)).toBe(false)
  const draft: Ledger = {
    version: 'rm-yaml/1',
    records: x.records
      .slice(1)
      .map((r) => ({ insert: { type: r.insert!.type, user_id: 'R000000001' }, merge: r.merge! })),
  }
  expect(insert(draft)).toBe(true)
  draft.records[6]!.merge!.referee = 'false'
  expect(insert(draft)).toBe(false)
  expect(archive(draft)).toBe(false)
})
it('基本情報の部分更新は未変更のアカウント情報を含めない', () => {
  const base = parseResearchmap(
    example.replace('"family_name"', '"email":"private@example.invalid","family_name"'),
  )
  const x = copyLedger(base)
  x.records[0]!.merge!.profile = { ja: '紹介' }
  expect(buildChanges(x, base).records).toEqual([
    { update: { type: 'researchers', id: 'R000000001' }, doc: { profile: { ja: '紹介' } } },
  ])
})
it.each(['gender', 'birth_date', 'nationality', 'timezone', 'language'])(
  'アカウント設定 %s の変更を拒否',
  (k) => {
    const x = source()
    x.records[0]!.merge![k] = k === 'birth_date' ? '1999-01' : 'test'
    expect(() => buildChanges(x, source())).toThrow()
  },
)
it('複合項目の取得専用キーと削除，変更なしの未知項目', () => {
  const old = readLedger(fixture('example.yaml'))
  const r = old.records[7]!
  r.merge!.identifiers = { doi: ['10.0000/example'], openalex_id: ['W1'] }
  const x = copyLedger(old)
  x.records[7]!.merge!.identifiers = { doi: ['10.0000/update'], openalex_id: ['W1'] }
  expect(() => buildChanges(x, old)).toThrow()
  x.records[7]!.merge!.identifiers = { doi: ['10.0000/update'] }
  expect(() => buildChanges(x, old)).toThrow()
  const z = readLedger(fixture('example.yaml'))
  z.records[7]!.merge!.custom_key = { note: 'private' }
  const changed = copyLedger(z)
  changed.records[7]!.merge!.referee = false
  expect(buildChanges(changed, z).jsonl).not.toContain('private')
})
it.each([
  [7, { paper_title: { en: '題'.repeat(501) } }],
  [7, { languages: ['en'] }],
  [7, { see_also: [{ label: 'url', '@id': 'https://example.invalid', doi_type: 'others' }] }],
  [7, { see_also: [{ label: 'scopus', '@id': 'https://example.invalid' }] }],
  [7, { related_url: ['file:///private/local'] }],
  [7, { published_paper_type: 'made_up' }],
  [14, { overall_grant_amount: { total_cost: '-1' } }],
  [3, { from_date: '2026-01-01' }],
  [20, { access_right: 'embargoed access' }],
  [0, { affiliations: [{ affiliation: { ja: '大学' } }] }],
] as const)('項目表の送信制約 %#', (i, changes) => {
  const x = source()
  Object.assign(x.records[i]!.merge!, changes)
  expect(() => buildChanges(x, source())).toThrow()
})
it('10 MB を文字数でなく UTF-8 バイト数で判定', () => {
  const old = parseResearchmap(''),
    x: Ledger = { version: 'rm-yaml/1', records: [] }
  for (let i = 0; i < 225; i++) {
    x.records.push({
      insert: { type: 'published_papers', user_id: 'R1' },
      merge: {
        paper_title: { ja: '文献' + i },
        publication_date: '2026',
        description: { ja: 'あ'.repeat(15000) },
      },
    })
  }
  expect(() => buildChanges(x, old)).toThrow('10 MB')
  x.records = x.records.slice(0, 200)
  expect(buildChanges(x, old).bytes).toBeGreaterThan(9_000_000)
})
it('未登録行は既存の業績と重ならない移行先を手動で指定する', () => {
  const x = addDraft(source(), 'awards', 'R000000001', { award_name: { ja: '表彰' } }, () => uuid)
  const dest = source()
  const draft = keyOf(x.records.at(-1)!)
  expect(() => refreshLedger(x, dest)).toThrow('対応')
  expect(() => refreshLedger(x, dest, { [draft]: 'awards/10006' })).toThrow('対応')
  dest.records.push({ insert: { type: 'awards', id: '90006' }, merge: { award_name: { ja: '表彰' } } })
  const result = refreshLedger(x, dest, { [draft]: 'awards/90006' })
  expect(result.mapping).toContainEqual({ from: draft, to: 'awards/90006', by: 'manual' })
})
it('1回目の照合前に修正した旧台帳を読める', () => {
  const input =
    fixture('example.yaml') +
    '      crossref:\n        version: 1\n        history: []\n        reviews: {}\n        checks: 0\n        local: {}\n'
  const y = readLedger(input)
  expect(validateLedger(y)).toEqual([])
  expect(serializeResearchmap(readLedger(writeLedger(y)))).toEqual(serializeResearchmap(source()))
})
