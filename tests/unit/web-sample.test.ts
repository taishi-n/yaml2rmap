import { it, expect } from 'vitest'
import {
  makeSample,
  sampleAfterUpdate,
  samplePaper,
  sampleReference,
  sampleVersion,
} from '../../apps/web/src/sample.js'
import { buildRiver, publicRows } from '../../apps/web/src/river.js'
import {
  buildChanges,
  checkCrossref,
  dois,
  fields,
  pendingReviews,
  projectPublic,
  publications,
  readLedger,
  recordCheck,
  refreshLedger,
  serializeResearchmap,
  validateBody,
  writeLedger,
} from '../../index.js'
import { renderTimeline } from '../../sracc.js'

it('見本の全種別を入力でき，保存，差分の反映，移行を順番に試せる', () => {
  const { base, ledger } = makeSample(recordCheck)
  const x = readLedger(writeLedger(ledger))
  const rows = x.records.slice(1)
  expect(new Set(rows.map((r) => r.insert!.type))).toEqual(
    new Set(Object.keys(fields).filter((t) => t !== 'researchers')),
  )
  for (const [i, row] of rows.entries()) {
    expect(validateBody(row.insert!.type, row.merge!, 'new', '', i + 2, String(row.insert!.id))).toEqual([])
  }
  expect(buildChanges(x, base).records).toEqual([
    { update: { type: 'published_papers', id: '10007' }, doc: { referee: true } },
  ])
  const fresh = sampleAfterUpdate()
  expect(serializeResearchmap(x)).toBe(serializeResearchmap(fresh))
  const migrated = refreshLedger(x, fresh).ledger
  expect(buildChanges(migrated, fresh).records).toEqual([])
  expect(pendingReviews(migrated)).toEqual(pendingReviews(x))
  expect(migrated.local?.sracc).toEqual(x.local?.sracc)
})

it('見本の公開用の全件を Web 版と静的 HTML の両方に描画できる', async () => {
  const { ledger } = makeSample(recordCheck)
  const projection = projectPublic(ledger)
  const graph = buildRiver(publicRows(projection), ledger.local!.sracc!, true)
  const { input, skipped } = await renderTimeline(ledger)
  expect(graph.skipped).toEqual([])
  expect(skipped).toEqual([])
  const cli = [...input.publications, ...input.awards, ...input.periodGroups.flatMap((g) => g.items)]
  expect(cli.map((i) => i.id).sort()).toEqual(graph.items.map((i) => i.key.replace('/', ':')).sort())
  expect(graph.items).toHaveLength(projection.keys.length)
})

it('見本の期間と業績が対応し，受賞から対象の論文や国内発表をたどれる', () => {
  const { ledger } = makeSample(recordCheck)
  const works = publications(ledger)
  const byId = (id: string) => ledger.records.find((r) => r.insert?.id === id)!.merge!
  for (const { body, meta } of works) {
    for (const grant of meta.funds ?? []) {
      const project = byId(ledger.local!.grants![grant]!.project_id!)
      const month = String(body.publication_date).slice(0, 7)
      expect(month >= String(project.from_date) && month <= String(project.to_date)).toBe(true)
    }
  }
  for (const [id, target] of Object.entries(ledger.local!.sracc!.awards!)) {
    const award = byId(id.split('/')[1]!)
    const work = works.find((w) => w.key === target)!
    expect(work.body.paper_title).toMatchObject(award.award_title as object)
    expect(String(award.award_date) >= String(work.body.publication_date)).toBe(true)
  }
})

it('以前の見本は論文が1件だけ残っていても今回の模擬応答と区別する', () => {
  const { ledger } = makeSample(recordCheck)
  expect(sampleVersion(ledger)).toBe('current')
  for (const [id, doi] of [
    ['10007', '10.0000/demo.icassp.2025.2417'],
    ['10101', '10.0000/demo.icassp.2019.0138'],
    ['10007', '10.0000/rooms.icassp.2025.2417'],
    ['10101', '10.0000/rooms.icassp.2019.0138'],
  ] as const) {
    const row = ledger.records.find((r) => r.insert?.id === id)!
    row.merge!.identifiers = { doi: [doi] }
    expect(sampleVersion({ version: ledger.version, records: [row] })).toBe('previous')
    expect(sampleReference([doi])).toBeUndefined()
  }
})

it('見本の全 DOI に照合前の値から作った応答があり，後から編集した値も比較できる', async () => {
  const { ledger } = makeSample(recordCheck)
  const works = publications(ledger).filter((w) => dois(w.body).length)
  expect(works).toHaveLength(16)
  const responses = works.map((w) => sampleReference(dois(w.body)))
  const paper = works.find((w) => w.key === samplePaper)!
  paper.body.paper_title = { en: 'Revised after recording' }
  const result = await checkCrossref(ledger, { published: true, responses })
  expect(result.success).toBe(works.length)
  expect(result.diagnostics).toEqual([])
  const title = result.ledger.local!.publications![samplePaper]!.crossref!.current!.title!
  expect(title.left).toContain('Revised after recording')
  expect(title.right).toContain('using blockwise covariance updates')
  expect(pendingReviews(result.ledger)).toHaveLength(2)
})
