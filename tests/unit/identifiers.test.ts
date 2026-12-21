import { expect, it } from 'vitest'
import {
  addDraft,
  buildChanges,
  copyLedger,
  dict,
  parseResearchmap,
  readLedger,
  serializeResearchmap,
  writeLedger,
} from '../../index.js'
import { example, fixture, paper } from '../fixtures.js'

const base = parseResearchmap(example)
const empty = parseResearchmap('')
function withIdentifier(index: number, field: string, value: string) {
  const x = copyLedger(base)
  const b = x.records[index]!.merge!
  b.identifiers = { ...dict(b.identifiers), [field]: [value] }
  return x
}

it.each([
  [7, 'issn', '1234-5679'],
  [7, 'e_issn', '1092003x'],
  [8, 'issn', '0317-8471 / 1092-003X,12345679|2434-561x 03178471'],
  [7, 'isbn', '0-306-40615-2'],
  [8, 'isbn', '080442957X'],
  [9, 'isbn', '978-0-306-40615-7'],
  [9, 'isbn', '979 10 90636 07 1'],
  [9, 'asin', 'B00TEST123'],
  [9, 'ean', '4901234567894'],
] as const)('新規・更新で識別子を維持 %i %s %s', (i, field, value) => {
  const x = withIdentifier(i, field, value)
  const r = x.records[i]!
  const draft = addDraft(empty, r.insert!.type, 'R1', r.merge!)
  expect(buildChanges(x, base).records[0]!.doc!.identifiers).toEqual(r.merge!.identifiers)
  expect(buildChanges(draft, empty).records[0]!.merge!.identifiers).toEqual(r.merge!.identifiers)
})

it.each([
  [7, 'issn', '1234-5678', 'ISSN'],
  [7, 'issn', '1234-5679,12345678', 'ISSN'],
  [8, 'issn', '0317-8471/', 'ISSN'],
  [8, 'e_issn', '1092-0030', 'ISSN'],
  [7, 'e_issn', 'typo', 'ISSN'],
  [7, 'isbn', '123', 'ISBN'],
  [8, 'isbn', '0-306-40615-3', 'ISBN'],
  [9, 'isbn', '9780306406158', 'ISBN'],
  [9, 'isbn', '4006381333931', 'ISBN'],
  [9, 'isbn', '978-0--306-40615-7', 'ISBN'],
  [9, 'asin', 'B00-TEST', 'SCHEMA'],
  [9, 'ean', '４９０１', 'SCHEMA'],
] as const)('新規・更新で不正な識別子を拒否 %i %s %s', (i, field, value, code) => {
  const x = withIdentifier(i, field, value)
  const r = x.records[i]!
  const draft = addDraft(empty, r.insert!.type, 'R1', r.merge!)
  for (const [ledger, original, index] of [
    [x, base, i],
    [draft, empty, 0],
  ] as const) {
    expect(() => buildChanges(ledger, original)).toThrow(
      expect.objectContaining({
        diagnostics: [
          expect.objectContaining({ code, path: '/records/' + index + '/merge/identifiers/' + field + '/0' }),
        ],
      }),
    )
  }
})

it('既存の不正値は復元でき，他の項目だけを更新できる', () => {
  const old = parseResearchmap(serializeResearchmap(withIdentifier(7, 'issn', '1234-5678')))
  const x = readLedger(writeLedger(old))
  expect(serializeResearchmap(x)).toEqual(serializeResearchmap(old))
  x.records[7]!.merge!.referee = false
  expect(buildChanges(x, old).records[0]!.doc).toEqual({ referee: false })
})

it('識別子の配列で誤りのある要素と元の行番号を示す', () => {
  const x = readLedger(fixture('example.yaml'))
  const ids = dict(x.records[7]!.merge!.identifiers)
  ids.issn = ['0317-8471', '1234-5678']
  expect(() => buildChanges(x, base)).toThrow(
    expect.objectContaining({
      diagnostics: [
        expect.objectContaining({ id: paper, line: 63, path: '/records/7/merge/identifiers/issn/1' }),
      ],
    }),
  )
})
