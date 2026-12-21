import { it, expect, vi } from 'vitest'
import { researchmapFields } from 'sracc-taishi'
import {
  timelineFields,
  projectPublic,
  readLedger,
  summarize,
  type Entry,
  type Ledger,
  type Data,
} from '../../index.js'
import { renderTimeline, mountTimeline } from '../../sracc.js'
import { fixture } from '../fixtures.js'
const row = (type: string, id: string, data: Data): Entry => ({
  insert: { type, id },
  merge: { display: 'disclosed', ...data },
})
function ledger(): Ledger {
  return {
    version: 'rm-yaml/1',
    records: [
      row('published_papers', '1', {
        paper_title: { ja: '論文', en: 'Paper', secret: 'PRIVATE' },
        publication_date: '2025-03',
        published_paper_type: 'scientific_journal',
        published_paper_owner_roles: ['lead'],
        email: 'PRIVATE',
      }),
      row('awards', '2', { award_name: { ja: '賞' }, award_date: '2025-06' }),
      row('education', '3', {
        affiliation: { ja: '大学' },
        cource: { ja: '情報専攻' },
        from_date: '2023-05',
        to_date: '9999',
      }),
      row('research_projects', '4', {
        research_project_title: { ja: '課題' },
        from_date: '2025-04',
        to_date: '9999',
        overall_grant_amount: { total_cost: 'PRIVATE' },
      }),
      row('published_papers', '5', {
        paper_title: { ja: '会議' },
        publication_date: '2025-04',
        published_paper_type: 'international_conference_proceedings',
      }),
      row('others', '6', { other_title: { ja: '日付なし' } }),
      ...['closed', 'researchers_only'].map((display, i) =>
        row('misc', String(i), { display, paper_title: { ja: 'PRIVATE' } }),
      ),
      { insert: { type: 'misc', id: '3' }, merge: { paper_title: { ja: 'PRIVATE' } } },
      {
        insert: { type: 'misc', user_id: 'R1' },
        merge: { 'rm:id': '99', display: 'disclosed', paper_title: { ja: 'PRIVATE' } },
      },
      { update: { type: 'misc', id: '4' }, doc: { display: 'disclosed' } },
      row('unknown', '10', { memo: 'PRIVATE' }),
      ...readLedger(fixture('example.yaml')).records,
    ],
    local: {
      secret: 'PRIVATE',
      sracc: {
        awards: { 'awards/2': 'published_papers/1' },
        shortLabels: {
          'education/3': { label: '学歴略称', public: true },
          'research_projects/4': { label: 'PRIVATE', public: false },
        },
      },
    },
  }
}
it('独立した表の全18種を上流で取込', async () => {
  expect(timelineFields).toEqual(researchmapFields)
  const records = Object.entries(researchmapFields).map(([type, s], i) =>
    row(type, String(i + 1), {
      [[s.title!].flat()[0]!]: { ja: '項目' + i },
      [[s.date!].flat()[0]!]: '2024-05',
      to_date: '2025-03',
    }),
  )
  const r = await renderTimeline({ version: 'rm-yaml/1', records }, { lastYear: 2026 })
  expect(r.skipped).toEqual([])
  expect(
    r.input.publications.length + r.input.awards.length + r.input.periodGroups.flatMap((g) => g.items).length,
  ).toBe(18)
  expect(r.html).toContain('項目')
})
it('非公開項目の遮断，日付欠損，対象ID，略称，3月と4月，公開状態の維持', async () => {
  const x = ledger(),
    before = structuredClone(x),
    p = projectPublic(x)
  expect(p.sourceLines).toEqual([1, 2, 3, 4, 5, 6])
  expect(p.jsonl).not.toMatch(/PRIVATE|email|user_id|overall_grant_amount/)
  expect(p.jsonl).toContain('"course"')
  const result = await renderTimeline(x, { lastYear: 2026 })
  expect(result.skipped).toMatchObject([{ reason: 'missing-date', sourceLine: 6, key: 'others/6' }])
  expect(result.input.awards[0]?.publicationId).toBe('published_papers:1')
  expect(result.input.publications.map((p) => p.kind)).toEqual(['journal', 'conference'])
  expect(result.input.publications[0]?.firstAuthor).toBe(true)
  expect(result.html).not.toMatch(/PRIVATE|cdn\.|<script/)
  expect(result.html).toContain('学歴略称')
  expect(result.html).toContain('情報専攻')
  expect(result.html.match(/data-chart-year="2024"[^]*?data-chart-year="2025"/)?.[0]).toContain(
    'published_papers:1',
  )
  expect(result.html.match(/data-chart-year="2025"[^]*?data-chart-year="2026"/)?.[0]).toContain(
    'published_papers:5',
  )
  expect(summarize(x).years[2024]).toBeGreaterThan(0)
  expect(x).toEqual(before)
  const alt = await renderTimeline(x, {
    language: 'en',
    startMonth: 1,
    lastYear: 2026,
    splitPapers: false,
    firstAuthor: 'none',
    awards: { 'awards/2': 'misc/1' },
  })
  expect(alt.input.awards[0]?.publicationId).toBeUndefined()
  expect(alt.input.publications[0]).toMatchObject({ kind: 'paper', firstAuthor: null, title: 'Paper' })
  expect(alt.html).toContain('data-chart-award-id="awards:2"')
})
it('insert.id 優先，取得済み rm:id と重複，空の年表', async () => {
  const x = ledger()
  x.records[0]!.merge!['rm:id'] = '9'
  expect(projectPublic(x).keys[0]).toBe('published_papers/1')
  delete x.records[0]!.insert!.id
  expect(projectPublic(x).keys[0]).toBe('published_papers/9')
  x.records.push(row('published_papers', '9', {}))
  expect(() => projectPublic(x)).toThrow('重複')
  const r = await renderTimeline(readLedger(fixture('example.yaml')))
  expect(r.html).toBe('')
  expect(r.excluded).toHaveLength(21)
})
it('公開用の rm:id が重複した場合は YAML の該当レコードの開始行を示す', () => {
  const x = readLedger(`version: rm-yaml/1
records:
  - insert: { type: published_papers }
    merge: { display: disclosed, 'rm:id': '1' }

  - insert: { type: published_papers, id: '1' }
    merge: { display: disclosed }
`)
  expect(() => projectPublic(x)).toThrow(
    expect.objectContaining({
      diagnostics: [expect.objectContaining({ code: 'DUPLICATE', line: 6, path: '/records/1' })],
    }),
  )
})
it('再描画，破棄で解除する', async () => {
  const dispose = vi.fn()
  vi.doMock('sracc-taishi', async () => ({
    ...(await vi.importActual<object>('sracc-taishi')),
    initCareerChart: () => dispose,
  }))
  const host = { replaceChildren: vi.fn(), querySelector: vi.fn() } as unknown as HTMLElement
  try {
    const first = await mountTimeline(host, ledger())
    const second = await mountTimeline(host, ledger())
    first.dispose()
    expect(dispose).toHaveBeenCalledTimes(1)
    second.dispose()
    expect(dispose).toHaveBeenCalledTimes(2)
  } finally {
    vi.doUnmock('sracc-taishi')
  }
})
it('表示期間外の論文とは受賞を結合しない', async () => {
  const x = ledger()
  x.records[0]!.merge!.publication_date = '2028-04'
  const r = await renderTimeline(x, { lastYear: 2026 })
  expect(r.input.awards[0]?.publicationId).toBeUndefined()
  expect(r.html).toContain('data-chart-award-id="awards:2"')
  expect(r.skipped).toContainEqual(
    expect.objectContaining({ key: 'published_papers/1', reason: 'after-last-year' }),
  )
})
it('一括取込時と最終年度による除外を元の行に対応付け，全件が範囲外でも理由を返す', async () => {
  const x: Ledger = {
    version: 'rm-yaml/1',
    records: [
      row('misc', '1', { display: 'closed' }),
      row('awards', '2', { award_name: { ja: '表彰' }, award_date: '2027-04-01' }),
      row('others', '3', { other_title: { ja: '日付なし' } }),
      row('education', '4', { affiliation: { ja: '大学' }, from_date: '2027', to_date: '9999' }),
      row('misc', '5', { paper_title: { ja: '年度末' }, publication_date: '2027-03-31' }),
    ],
  }
  const partial = await renderTimeline(x, { lastYear: 2026, startMonth: 4 })
  expect(partial.figure).toContain('年度末')
  expect(partial.excluded).toHaveLength(1)
  expect(partial.skipped).toMatchObject([
    { line: 1, sourceLine: 2, key: 'awards/2', reason: 'after-last-year' },
    { line: 2, sourceLine: 3, key: 'others/3', reason: 'missing-date' },
    { line: 3, sourceLine: 4, key: 'education/4', reason: 'after-last-year' },
  ])
  const empty = await renderTimeline(x, { lastYear: 2026, startMonth: 1 })
  expect(empty.html).toBe('')
  expect(empty.skipped).toHaveLength(4)
  expect(empty.skipped.at(-1)).toMatchObject({
    line: 4,
    sourceLine: 5,
    key: 'misc/5',
    reason: 'after-last-year',
  })
})
it('設定を省略した最終年度は UTC の現在日と年度開始月から決まる', async () => {
  vi.useFakeTimers()
  try {
    vi.setSystemTime(new Date('2027-03-31T23:59:59Z'))
    const x: Ledger = {
      version: 'rm-yaml/1',
      records: [row('awards', '1', { award_name: { ja: '表彰' }, award_date: '2027-04' })],
    }
    expect((await renderTimeline(x)).skipped[0]?.reason).toBe('after-last-year')
    vi.setSystemTime(new Date('2027-04-01T00:00:00Z'))
    expect((await renderTimeline(x)).html).toContain('表彰')
  } finally {
    vi.useRealTimers()
  }
})
it('別会員の登録済み業績を混ぜず，未定義の分類コードを公開しない', () => {
  const x = ledger()
  x.records[0]!.merge!.published_paper_type = 'PRIVATE-CUSTOM-TYPE'
  expect(projectPublic(x).jsonl).not.toContain('PRIVATE')
  x.records[0]!.merge!['rm:user_id'] = 'R000000099'
  expect(() => projectPublic(x)).toThrow('会員')
})
