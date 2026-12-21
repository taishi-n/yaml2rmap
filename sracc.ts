import {
  fail,
  object,
  strings,
  type Data,
  type Ledger,
  type TimelineSettings,
} from './packages/core/src/model.js'
import { projectPublic, timelineFields } from './packages/formats/src/timeline.js'
import { standaloneTimeline } from './packages/formats/src/offline.js'

export interface Group {
  id: string
  label?: string
  types: string[]
  as?: 'bar' | 'period' | 'star'
  color?: string
  when?: (body: Data, type: string) => boolean
  firstAuthor?: (body: Data, type: string) => boolean
  totalOnly?: boolean
}
export interface ChartInput {
  publications: {
    id: string
    title: string
    year: number
    date?: string
    kind: string
    firstAuthor: boolean | null
  }[]
  awards: { id: string; date: string; publicationId?: string }[]
  periodGroups: { items: { id: string; startDate: string; shortLabel?: string }[] }[]
}
export interface TimelineOptions extends TimelineSettings {
  groups?: Group[]
  fields?: Record<string, Record<string, string | string[]>>
}
async function peer() {
  try {
    return await import('sracc-taishi')
  } catch {
    return fail(
      'PEER',
      '直接描画には npm install sracc-taishi@0.1.0 が必要です。単独では yaml2rmap export sracc で年表用JSONLを出力できます。',
    )
  }
}
function classify(defaults: Group[], split: boolean, role: string, en: boolean) {
  const lead = (b: Data) => {
    const roles = strings(b.published_paper_owner_roles)
    return roles.includes('lead') || (role === 'lead-or-corresponding' && roles.includes('corresponding'))
  }
  const author = role === 'none' ? {} : { firstAuthor: lead }
  return defaults.flatMap((g) => {
    if (g.id !== 'paper') return [g]
    if (!split) return [{ ...g, ...author }]
    return [
      {
        id: 'journal',
        types: ['published_papers'],
        label: en ? 'Journals' : '学術雑誌',
        color: '#17615d',
        when: (b: Data) => b.published_paper_type === 'scientific_journal',
        ...author,
      },
      {
        id: 'conference',
        types: ['published_papers'],
        label: en ? 'International conferences' : '国際会議',
        color: '#995124',
        when: (b: Data) => b.published_paper_type === 'international_conference_proceedings',
        ...author,
      },
      { ...g, label: en ? 'Other papers' : 'その他の論文', ...author },
    ]
  })
}
export async function renderTimeline(x: Ledger, opts: TimelineOptions = {}) {
  const projected = projectPublic(x)
  const preferences = x.local?.sracc
  const language = opts.language ?? preferences?.language ?? 'ja'
  const startMonth = opts.startMonth ?? preferences?.startMonth ?? 4
  const lastYear = opts.lastYear ?? preferences?.lastYear
  const split = opts.splitPapers ?? preferences?.splitPapers ?? true
  const role = opts.firstAuthor ?? preferences?.firstAuthor ?? 'lead'
  if (
    !Number.isInteger(startMonth) ||
    startMonth < 1 ||
    startMonth > 12 ||
    (lastYear !== undefined && (!Number.isInteger(lastYear) || lastYear < 1 || lastYear > 9999)) ||
    !['ja', 'en'].includes(language) ||
    typeof split !== 'boolean' ||
    !['none', 'lead', 'lead-or-corresponding'].includes(role)
  )
    fail('OPTIONS', '年表の開始月，最終年度，言語，分類設定を確認してください。')
  const api = await peer()
  const groups = opts.groups ?? classify(api.researchmapGroups, split, role, language === 'en')
  const { input, labels, skipped } = api.importResearchmap(projected.jsonl, {
    language,
    groups,
    fields: opts.fields ?? timelineFields,
  })
  const links = opts.awards ?? preferences?.awards,
    short = opts.shortLabels ?? preferences?.shortLabels
  for (const p of input.periodGroups.flatMap((g) => g.items)) {
    const item = short?.[p.id.replace(':', '/')]
    if (object(item) && item.public === true && typeof item.label === 'string' && item.label.trim())
      p.shortLabel = item.label
  }
  try {
    // buildChart applies the cutoff after import and throws if it hides every item.
    // Use the peer's calendar functions and keep import diagnostics in source order.
    const now = new Date()
    const end =
      lastYear ??
      api.publicationYear({ year: now.getUTCFullYear(), month: now.getUTCMonth() + 1 }, startMonth)
    const yearOf = (date: string) =>
      date.length === 4 ? Number(date) : Math.floor(api.monthPosition(date, false, startMonth))
    const future = new Set<string>()
    for (const p of input.publications) if (api.publicationYear(p, startMonth) > end) future.add(p.id)
    for (const a of input.awards) if (yearOf(a.date) > end) future.add(a.id)
    for (const group of input.periodGroups)
      for (const item of group.items) if (yearOf(item.startDate) > end) future.add(item.id)
    const omitted = new Map(skipped.map((s) => [s.line, s.reason]))
    const skippedRows = projected.keys.flatMap((key, i) => {
      const reason = future.has(key.replace('/', ':')) ? 'after-last-year' : omitted.get(i + 1)
      return reason
        ? [{ line: i + 1, type: key.split('/')[0]!, reason, sourceLine: projected.sourceLines[i]!, key }]
        : []
    })
    const result = { excluded: projected.excluded, skipped: skippedRows, input, figure: '', html: '' }
    if (skippedRows.length === projected.keys.length) return result
    const build = () => api.buildChart({ ...input, startMonth, lastYear: end })
    let chart = build()
    if (links && input.awards.length) {
      const ids = new Set(chart.columns.flatMap((c) => c.items.map((p) => p.id)))
      for (const award of input.awards) {
        const key = links[award.id.replace(':', '/')]
        if (typeof key === 'string' && ids.has(key.replace('/', ':')))
          award.publicationId = key.replace('/', ':')
      }
      chart = build()
    }
    const figure = api.renderChart(chart, { labels })
    return { ...result, figure, html: standaloneTimeline(figure, language) }
  } catch {
    return fail('CHART', '年表を作成できません。期間，年度の範囲，分類を確認してください。')
  }
}

const mounts = new WeakMap<HTMLElement, { dispose: () => void }>()
export function unmountTimeline(host: HTMLElement) {
  mounts.get(host)?.dispose()
  mounts.delete(host)
  host.replaceChildren()
}
export async function mountTimeline(host: HTMLElement, x: Ledger, opts: TimelineOptions = {}) {
  unmountTimeline(host)
  const token = { dispose: () => {} }
  mounts.set(host, token)
  const result = await renderTimeline(x, opts)
  const api = await peer()
  if (mounts.get(host) === token && result.figure) {
    host.innerHTML = result.figure
    token.dispose = api.initCareerChart(host.querySelector('figure')!)
  }
  return {
    ...result,
    dispose: () => {
      if (mounts.get(host) === token) unmountTimeline(host)
    },
  }
}
