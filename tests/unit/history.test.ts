import { it, expect } from 'vitest'
import {
  readLedger,
  recordCheck,
  reviewDifference,
  writeLedger,
  reviewState,
  reconcileLedger,
  comparePublication,
  serializeResearchmap,
  pendingReviews,
  copyLedger,
  type Ledger,
  type Data,
} from '../../index.js'
import { fixture, paper, now, demo } from '../fixtures.js'
const audit = (x: Ledger) => x.local!.publications![paper]!.crossref!
const checked = () => readLedger(fixture('review-example.yaml'), now)
const check = (x: Ledger, m: Data = demo) => recordCheck(x, paper, m, { clock: now, source: 'file' })
const state = (x: Ledger, k = 'title') => reviewState(audit(x), k)
const edit = (x: Ledger, changes: Data) => {
  const y = copyLedger(x)
  Object.assign(y.records[7]!.merge!, changes)
  return reconcileLedger(y, x, now)
}
const accept = (x: Ledger, k = 'title') => reviewDifference(x, paper, k, { note: '略記', clock: now })
it('試作の記録と互換，索引時刻と助成順の変化を無視', () => {
  const first = check(readLedger(fixture('example.yaml')))
  expect(state(first)).toBe('要確認')
  expect(audit(first).current).toEqual(audit(checked()).current)
  const x = checked()
  expect(audit(x).history).toHaveLength(2)
  expect(state(x)).toBe('確認済み')
  expect(pendingReviews(x)).toEqual([{ key: paper, field: 'container', state: '要確認' }])
  const again = check(x, { ...demo, indexed: { at: 123 }, funder: demo.funder.toReversed() })
  expect(audit(again).checks).toBe(2)
  expect(audit(again).last!.at).toBe(now().toISOString())
  expect(audit(again).history).toEqual(audit(x).history)
  expect(state(again)).toBe('確認済み')
  expect(audit(x).checks).toBe(1)
})
it('一項目だけの変更，保存，取消，完全一致', () => {
  let x = accept(checked(), 'container')
  x = readLedger(writeLedger(x), now)
  expect(state(x, 'container')).toBe('確認済み')
  x = check(edit(x, { volume: '33' }), { ...demo, volume: '72' })
  expect(state(x)).toBe('確認済み')
  expect(state(x, 'volume')).toBe('要確認')
  x = edit(x, { paper_title: { en: 'Edited' } })
  expect(state(x)).toBe('再確認')
  expect(state(x, 'container')).toBe('確認済み')
  expect(audit(x).history.filter((h) => h.action === 'edit')).toHaveLength(2)
  x = check(accept(x), { ...demo, title: ['Revised'] })
  expect(state(x)).toBe('再確認')
  x = reviewDifference(accept(x), paper, 'title', { undo: true, clock: now })
  expect(state(x)).toBe('要確認')
  expect(audit(x).history.at(-1)?.action).toBe('undo')
  x = check(accept(x), { ...demo, title: ['Edited'] })
  expect(state(x)).toBe('一致')
  expect(audit(x).reviews.title).toBeUndefined()
  expect(serializeResearchmap(x)).not.toContain('略記')
})
it('値の欠落，DOI往復と外部編集', () => {
  const x = checked()
  const missing = check(x, { ...demo, title: [] })
  expect(state(missing)).toBe('照合できず')
  expect(audit(missing).reviews.title).toBeUndefined()
  const y = edit(x, { identifiers: { doi: ['10.0000/other'] } })
  expect(audit(y).current).toEqual({})
  const back = edit(readLedger(writeLedger(y), now), { identifiers: { doi: ['10.0000/example'] } })
  expect(state(back)).toBe('未照合')
  expect(state(check(back))).toBe('再確認')
  const external = readLedger(
    fixture('review-example.yaml').replace('Online source separation', 'Another title'),
    now,
  )
  expect(state(external)).toBe('再確認')
  expect(audit(external).history.at(-2)?.action).toBe('external')
  expect(readLedger(writeLedger(external), now)).toEqual(external)
})
it('日英，著者順，年，番号の集合，未収録', () => {
  const x = checked()
  x.records[7]!.merge!.paper_title = { ja: '日本語', en: 'English' }
  const result = comparePublication(x, paper, {
    ...demo,
    title: ['日本語'],
    author: demo.author.toReversed(),
    issued: { 'date-parts': [[2024]] },
    'published-online': { 'date-parts': [[2025]] },
    funder: [{ award: ['00X00000'] }],
  })
  expect(result.title!.status).toBe('一致')
  expect(result.authors!.status).toBe('要確認')
  expect(result.year!.status).toBe('一致')
  expect(result['grant:demo1']!.status).toBe('一致')
  expect(result['grant:demo2']!.status).toBe('要確認')
  expect(comparePublication(x, paper, { DOI: demo.DOI })['grant:demo1']!.status).toBe('照合できず')
})
it('両側の値の変更と拒否する応答', () => {
  const x = checked()
  const y = copyLedger(x)
  y.records[7]!.merge!.paper_title = { en: 'New input' }
  const z = check(y, { ...demo, title: ['New output'] })
  expect(state(z)).toBe('再確認')
  for (const r of [{ DOI: '10.0000/no' }, { DOI: demo.DOI, author: 1 }, { status: 'error', message: demo }])
    expect(() => check(x, r)).toThrow()
  expect(audit(x).history.length).toBe(2)
})
