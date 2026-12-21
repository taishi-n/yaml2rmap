import { expect, it } from 'vitest'
import { buildRiver, ledgerRows, publicRows } from '../../apps/web/src/river.js'
import {
  addDraft,
  exportBibLaTeX,
  projectPublic,
  timelineFields,
  type Data,
  type Entry,
  type Ledger,
} from '../../index.js'
import { renderTimeline } from '../../sracc.js'

const row = (type: string, id: string, merge: Data): Entry => ({
  insert: { type, id },
  merge: { display: 'disclosed', ...merge },
})
const paper = (id: string, publication_date: string, merge: Data = {}) =>
  row('published_papers', id, {
    paper_title: { ja: '論文' + id, en: 'Paper ' + id },
    publication_date,
    ...merge,
  })
const ledger = (...records: Entry[]): Ledger => ({ version: 'rm-yaml/1', records })

it.each(['ja', 'en'] as const)(
  '優先言語 %s の題名が空白だけなら他言語を年表と書誌に使う',
  async (language) => {
    const paper_title = { ja: '和文', en: 'English', [language]: ' 　\t' }
    const expected = language === 'ja' ? 'English' : '和文'
    const x = ledger(paper('1', '2025', { paper_title }))
    expect(buildRiver(ledgerRows(x), { language, lastYear: 2026 }, false).items[0]?.name).toBe(expected)
    expect((await renderTimeline(x, { language, lastYear: 2026 })).input.publications[0]?.title).toBe(
      expected,
    )
    expect(exportBibLaTeX(x, { language }).text).toContain('title = {{' + expected + '}}')
    expect(paper_title[language]).toBe(' 　\t')
  },
)

it('年表の全18種でWeb版の表示区分と公開用の直接描画の項目が一致する', async () => {
  const x = ledger(
    ...Object.entries(timelineFields).map(([type, s], i) =>
      row(type, String(i + 1), {
        [[s.title].flat()[0]!]: { ja: '業績' + i },
        [[s.date].flat()[0]!]: '2025-01',
        to_date: '2025-06',
      }),
    ),
  )
  const expected = await renderTimeline(x, { lastYear: 2026 })
  const chart = buildRiver(publicRows(projectPublic(x)), { lastYear: 2026 }, true)
  expect(chart.skipped).toEqual([])
  expect(chart.items).toHaveLength(18)
  expect(chart.columns[0]!.year).toBe(2024)
  const groups = [
    ...expected.input.publications.map((i) => [i.id, i.kind]),
    ...expected.input.awards.map((i) => [i.id, 'award']),
    ...expected.input.periodGroups.flatMap((g) => g.items.map((i) => [i.id, (g as { id?: string }).id])),
  ]
  expect(Object.fromEntries(chart.items.map((i) => [i.key.replace('/', ':'), i.kind]))).toEqual(
    Object.fromEntries(groups),
  )
})

it('手元の下書き，公開範囲の異なる業績，公開を許可した略称を区別する', () => {
  const x = addDraft(
    ledger(
      paper('1', '2025', { display: 'researchers_only' }),
      paper('2', '2025', { display: 'closed' }),
      row('education', '3', { affiliation: { ja: '見本大学' }, from_date: '2021-04', to_date: '2024-03' }),
      row('research_projects', '4', {
        research_project_title: { ja: '課題名' },
        from_date: '2024-04',
        to_date: '9999',
      }),
      paper('5', '2025-06'),
      {
        insert: { type: 'misc', id: '6' },
        merge: { paper_title: { ja: '未指定' }, publication_date: '2025' },
      },
      { update: { type: 'misc', id: '7' }, doc: { paper_title: { ja: '操作' }, publication_date: '2025' } },
    ),
    'published_papers',
    'R123',
    { paper_title: { ja: '下書き' }, publication_date: '2025', display: 'disclosed' },
  )
  const opts = {
    lastYear: 2026,
    shortLabels: {
      'education/3': { label: '非公開略称', public: false },
      'research_projects/4': { label: '公開略称', public: true },
    },
  }
  const before = structuredClone(x)
  const all = buildRiver(ledgerRows(x), opts, false)
  const published = buildRiver(publicRows(projectPublic(x)), opts, true)
  expect(all.items.map((i) => i.name)).toEqual([
    '論文1',
    '論文2',
    '見本大学',
    '課題名',
    '論文5',
    '未指定',
    '下書き',
  ])
  expect(all.items[2]?.short).toBe('非公開略称')
  expect(published.items.map((i) => [i.name, i.short])).toEqual([
    ['見本大学', ''],
    ['課題名', '公開略称'],
    ['論文5', ''],
  ])
  expect(x).toEqual(before)
})

it('年度境界と年だけの日付を扱い，受賞を業績と関連付けて受賞した年度に数える', () => {
  const x = ledger(
    paper('1', '2025-03-31', {
      published_paper_type: 'scientific_journal',
      published_paper_owner_roles: ['corresponding'],
    }),
    paper('2', '2025-04-01', { published_paper_type: 'international_conference_proceedings' }),
    paper('3', '2025'),
    paper('4', '2027-04'),
    row('awards', '5', { award_date: '2026-04', award_name: { ja: '論文賞' } }),
    row('awards', '6', { award_date: '2026-06', award_name: { ja: '発表賞' } }),
  )
  const s = { awards: { 'awards/5': 'published_papers/1', 'awards/6': 'published_papers/4' } }
  const a = buildRiver(
    ledgerRows(x),
    { ...s, firstAuthor: 'lead-or-corresponding' },
    false,
    new Date('2027-03-31T23:59:59Z'),
  )
  expect(a.columns.map((c) => [c.year, c.bars.length, c.awards.length, c.stars.length])).toEqual([
    [2024, 1, 0, 0],
    [2025, 2, 0, 0],
    [2026, 0, 2, 1],
  ])
  expect(a.columns[0]!.bars[0]).toMatchObject({ kind: 'journal', lead: true, stars: ['2026-04 論文賞'] })
  expect(a.columns[2]!.stars[0]!.name).toBe('発表賞')
  expect(a.skipped).toMatchObject([{ index: 3, reason: '最終年度より後' }])
  const b = buildRiver(
    ledgerRows(x),
    { ...s, lastYear: 2027, startMonth: 1, firstAuthor: 'none', language: 'en', splitPapers: false },
    false,
  )
  expect(b.columns[0]!.bars).toHaveLength(3)
  expect(b.items[0]).toMatchObject({ name: 'Paper 1', kind: 'paper', lead: null })
  expect(b.items[3]?.stars).toEqual(['2026-06 発表賞'])
})

it('期間が重なれば行を分け，終了月，継続中，終了日が空の期間を区別する', () => {
  const term = (id: string, from_date: string, to_date?: string) =>
    row('education', id, { affiliation: { ja: '学歴' + id }, from_date, ...(to_date && { to_date }) })
  const rows = ledgerRows(
    ledger(
      term('1', '2021-04', '2024-03'),
      term('2', '2023-09', '2024-04'),
      term('3', '2024-04', '9999'),
      term('4', '2025-07'),
    ),
  )
  const graph = buildRiver(rows, { lastYear: 2026 }, false)
  expect(graph.bands[0]?.lanes.map((l) => l.map((p) => p.item.key))).toEqual([
    ['education/1', 'education/3'],
    ['education/2', 'education/4'],
  ])
  expect(graph.items.map((i) => i.until - i.start)).toEqual([36, 8, 36, 1])
})

it('凡例，年度の内訳，濃淡の最大値に同じ著者区分と受賞年度を使う', () => {
  const rows = ledgerRows(
    ledger(
      paper('1', '2024-12', { published_paper_owner_roles: ['lead'] }),
      paper('2', '2024-10', { published_paper_owner_roles: ['corresponding'] }),
      paper('3', '2025-02'),
      row('misc', '4', { paper_title: { ja: '報告' }, publication_date: '2025-05' }),
      row('awards', '5', { award_name: { ja: '論文賞' }, award_date: '2025-09' }),
    ),
  )
  const settings = { lastYear: 2025, awards: { 'awards/5': 'published_papers/1' } }
  const chart = buildRiver(rows, settings, false)
  expect(chart.series.map((s) => [s.kind, s.split, s.total])).toEqual([
    ['paper', true, { first: 1, other: 2, total: 3 }],
    ['misc', false, { first: 0, other: 0, total: 1 }],
    ['award', false, { first: 0, other: 0, total: 1 }],
  ])
  expect(chart.series.map((s) => s.counts.map((c) => c.total))).toEqual([
    [3, 0],
    [0, 1],
    [0, 1],
  ])
  expect(chart.peak).toEqual(2)
  const responsible = buildRiver(rows, { ...settings, firstAuthor: 'lead-or-corresponding' }, false)
  expect(responsible.series[0]?.counts[0]).toEqual({ first: 2, other: 1, total: 3 })
  const combined = buildRiver(rows, { ...settings, firstAuthor: 'none' }, false)
  expect(combined.series[0]?.split).toBe(false)
  expect(combined.peak).toBe(3)
})

it('日付や題名が足りない行を編集用の行番号とともに案内する', () => {
  const x = ledger(
    row('misc', '1', { paper_title: { ja: '日付なし' } }),
    row('awards', '2', { award_date: '2024' }),
    paper('3', '2032-06'),
  )
  const chart = buildRiver(ledgerRows(x), { lastYear: 2026 }, false)
  expect(chart.skipped.map((s) => [s.index, s.reason])).toEqual([
    [0, '日付が未入力'],
    [1, '題名・名称が未入力'],
    [2, '最終年度より後'],
  ])
  expect(chart.nextYear).toBe(2032)
  expect(buildRiver(ledgerRows(x), { lastYear: 2032 }, false).columns[0]?.bars[0]?.name).toBe('論文3')
})
