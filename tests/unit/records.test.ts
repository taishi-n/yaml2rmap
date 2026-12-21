import { describe, expect, it } from 'vitest'
import {
  parseResearchmap,
  serializeResearchmap,
  readLedger,
  writeLedger,
  validateLedger,
  buildChanges,
  fields,
  type Field,
  type Ledger,
} from '../../index.js'
import { example, fixture } from '../fixtures.js'

const source = () => parseResearchmap(example)
function fill(s: Field): unknown {
  if (s.type === 'object')
    return Object.fromEntries(Object.entries(s.properties ?? {}).map(([k, v]) => [k, fill(v)]))
  if (s.type === 'array') return [fill(s.items!), fill(s.items!)]
  return s.enum?.[0] ?? (s.type === 'boolean' ? false : s.pattern ? '2024-02' : '0012')
}
describe('保管と差分', () => {
  it('21区分と試作の保存ファイルを復元し変更ゼロ', () => {
    const x = source()
    expect(new Set(x.records.map((r) => r.insert?.type)).size).toBe(21)
    for (const name of ['example.yaml', 'review-example.yaml']) {
      const y = readLedger(fixture(name))
      expect(y.records).toEqual(x.records)
      expect(readLedger(writeLedger(y))).toEqual(y)
      expect(validateLedger(y)).toEqual([])
      expect(buildChanges(y, x).records).toEqual([])
    }
    expect(
      serializeResearchmap(readLedger(writeLedger(x)))
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line)),
    ).toEqual(x.records)
  })
  it('全項目と未知の型と順序を保持', () => {
    const x = source()
    for (const r of x.records) {
      const s = fields[r.insert!.type]!
      r.merge = {
        ...(fill({ type: 'object', properties: s.properties }) as object),
        unknown: { list: [false, null, '', '改行\n引用"', '001', 0, true, {}, []] },
      }
    }
    expect(readLedger(writeLedger(x))).toEqual(x)
  })
  it('20種の新規と非公開の既定値', () => {
    const x = source()
    x.records.shift()
    for (const r of x.records) {
      delete r.insert!.id
      r.insert!.user_id = 'R000000001'
      delete r.merge!.display
    }
    const result = buildChanges({ version: x.version, records: x.records }, parseResearchmap(''))
    expect(result.records).toHaveLength(20)
    expect(result.records.every((r) => r.merge?.display === 'closed')).toBe(true)
  })
  it('査読だけが変わったときの差分', () => {
    const x = source()
    x.records[7]!.merge!.referee = false
    expect(buildChanges(x, source()).records).toEqual([
      { update: { type: 'published_papers', id: '10007' }, doc: { referee: false } },
    ])
  })
  it.each([
    { update: { type: 'researchers', id: 'R1' }, doc: { profile: { en: 'example' } } },
    { delete: { id: '10007', type: 'published_papers' }, delete_reason: 'mine' },
    { insert: { type: 'misc', user_id: 'R1' }, force: {} },
    { insert: { type: 'misc', user_id: 'R1' }, similar_merge: {}, priority: 'input_data' },
  ])('操作は保管専用 %j', (op) => {
    const x = parseResearchmap(JSON.stringify(op))
    expect(JSON.parse(serializeResearchmap(readLedger(writeLedger(x))))).toEqual(op)
    expect(() => buildChanges(x, parseResearchmap(''))).toThrow()
  })
  it.each([
    (x: Ledger) => x.records.pop(),
    (x: Ledger) => x.records.push(x.records[7]!),
    ...[
      { 'rm:created': 'x' },
      { dataset: {} },
      { referee: 'false' },
      { paper_title: {} },
      { paper_title: { ja: '別の言語' } },
      { identifiers: { doi: [] } },
      { authors: { en: [{ name: 'H. Sample' }] } },
      { unknown: 2 },
      { publication_date: '2026-02-30' },
    ].map((delta) => (x: Ledger) => Object.assign(x.records[7]!.merge!, delta)),
    (x: Ledger) => {
      x.records[0]!.merge!.password = 'private'
    },
  ])('安全に生成できない変更を拒否 %#', (fn) => {
    const x = source()
    fn(x)
    expect(() => buildChanges(x, source())).toThrow()
  })
})
