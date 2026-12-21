import {
  dict,
  fields,
  keyOf,
  localized,
  projectedId,
  readJson,
  str,
  strings,
  timelineFields,
  type Data,
  type Entry,
  type Language,
  type Ledger,
  type projectPublic,
  type TimelineSettings,
} from '../../../index.js'

type Dated = keyof typeof timelineFields
type Row = { key: string; index: number; row: Entry }
export type EditTarget = { index: number; field: string }
type Period = 'project' | 'career' | 'service' | 'teaching'
const groups = {
  published_papers: 'paper',
  misc: 'misc',
  books_etc: 'book',
  presentations: 'talk',
  research_data: 'data',
  works: 'data',
  industrial_property_rights: 'ip',
  academic_contribution: 'contribution',
  social_contribution: 'contribution',
  media_coverage: 'media',
  others: 'other',
  awards: 'award',
  research_projects: 'project',
  education: 'career',
  research_experience: 'career',
  committee_memberships: 'service',
  association_memberships: 'service',
  teaching_experience: 'teaching',
} as const satisfies Record<Dated, string>
const bars = [
  'journal',
  'conference',
  'paper',
  'misc',
  'book',
  'talk',
  'data',
  'ip',
  'contribution',
  'media',
  'other',
] as const
const periods: Period[] = ['project', 'career', 'service', 'teaching']
type Kind = (typeof bars)[number] | Period | 'award'

export function isPeriod(row: Entry) {
  return periods.includes(groups[row.insert!.type as Dated] as Period)
}

// Keep the private view in memory. The export always uses projectPublic directly.
export function ledgerRows(ledger: Ledger): Row[] {
  return ledger.records.flatMap((row, index) => {
    if (
      !row.insert ||
      !row.merge ||
      !Object.hasOwn(timelineFields, row.insert.type) ||
      Object.keys(row).some((k) => !['insert', 'merge', 'local'].includes(k))
    )
      return []
    const id = projectedId(row)
    const key = keyOf(row) || (id ? row.insert.type + '/' + id : '')
    return [{ key, row, index }]
  })
}

export function publicRows(projection: ReturnType<typeof projectPublic>): Row[] {
  const lines = projection.jsonl.split('\n')
  return projection.keys.map((key, i) => ({
    key,
    index: projection.sourceLines[i]! - 1,
    row: readJson(lines[i]!) as Entry,
  }))
}

function text(body: Data, names: string | string[] | undefined, lang: Language) {
  if (!names) return ''
  for (const key of [names].flat()) {
    const value = key === 'course' ? (body.course ?? body.cource) : body[key]
    const label = localized(value, lang).trim()
    if (label) return label
  }
  return ''
}

// A year by itself names the fiscal year. An exact month belongs to the year
// in which its fiscal period began. The end month of a span is inclusive.
function position(date: string, startMonth: number, end = false) {
  const [year, month] = date.split('-').map(Number)
  return year! * 12 + (month ? month - startMonth : end ? 11 : 0)
}

function category(type: Dated, body: Data, settings: TimelineSettings): Kind {
  if (type === 'published_papers' && settings.splitPapers !== false) {
    if (body.published_paper_type === 'scientific_journal') return 'journal'
    if (body.published_paper_type === 'international_conference_proceedings') return 'conference'
  }
  return groups[type]
}

// sracc-taishi 0.1.0 assigns its palette by position in the visible legend.
// The paper split and researchmap groups with explicit colors take precedence.
const palette = ['#3366aa', '#bb5511', '#087770', '#833da5', '#9a405e', '#67751c']
const categories: Record<Kind, [string, string, string?]> = {
  journal: ['学術雑誌', 'Journals', '#17615d'],
  conference: ['国際会議', 'International conferences', '#995124'],
  paper: ['その他の論文', 'Other papers'],
  misc: ['MISC', 'MISC'],
  book: ['書籍等出版物', 'Books'],
  talk: ['講演・口頭発表等', 'Presentations'],
  data: ['研究データと作品', 'Data & works'],
  ip: ['産業財産権', 'Industrial property'],
  contribution: ['学術貢献と社会貢献', 'Academic & social contributions', '#00798c'],
  media: ['メディア報道', 'Media coverage', '#755336'],
  other: ['その他', 'Others', '#576574'],
  award: ['受賞', 'Awards', '#dc9106'],
  project: ['研究課題', 'Projects', '#357665'],
  career: ['学歴と経歴', 'Education & career', '#496178'],
  service: ['委員歴と所属学協会', 'Service & memberships', '#805483'],
  teaching: ['担当科目', 'Teaching', '#806027'],
}
export type RiverItem = {
  key: string
  index: number
  kind: Kind
  name: string
  venue: string
  date: string
  end: string
  year: number
  start: number
  until: number
  short: string
  lead: boolean | null
  stars: string[]
}
const byId = (a: RiverItem, b: RiverItem) => a.key.localeCompare(b.key) || a.index - b.index
function tracks(items: RiverItem[], limit: number) {
  const lanes: { item: RiverItem; right: number }[][] = []
  for (const item of items.sort((a, b) => a.start - b.start || byId(a, b))) {
    // An unknown end reserves the rest of the lane, but only the start is marked.
    const lane = lanes.find((l) => l.at(-1)!.right <= item.start)
    const span = { item, right: item.end ? item.until : limit }
    if (lane) lane.push(span)
    else lanes.push([span])
  }
  return lanes
}

type Column = { year: number; bars: RiverItem[]; awards: RiverItem[]; stars: RiverItem[] }
type Count = { first: number; other: number; total: number }
const combine = (values: Count[]) =>
  values.reduce(
    (a, b) => ({
      first: a.first + b.first,
      other: a.other + b.other,
      total: a.total + b.total,
    }),
    { first: 0, other: 0, total: 0 },
  )

// The table, legend and year tooltips all count a linked award in its own year.
function summarize(columns: Column[], legend: Kind[]) {
  const series = legend.map((kind) => {
    const counts = columns.map((c) => {
      const list = kind === 'award' ? c.awards : c.bars.filter((item) => item.kind === kind)
      return {
        first: list.filter((i) => i.lead === true).length,
        other: list.filter((i) => i.lead === false).length,
        total: list.length,
      }
    })
    const total = combine(counts)
    const split = total.first + total.other > 0
    return { kind, counts, total, split }
  })
  const authors = combine(series.map((s) => s.total))
  const peak = Math.max(
    0,
    ...series.flatMap((s) => s.counts.map((c) => (s.split ? Math.max(c.first, c.other) : c.total))),
  )
  return {
    series,
    authors,
    peak,
    byAuthor: series.some((s) => s.split),
    showTotal: series.some((s) => !s.split),
  }
}

export function buildRiver(rows: Row[], settings: TimelineSettings, publicOnly: boolean, now = new Date()) {
  const { language = 'ja', startMonth = 4, firstAuthor = 'lead', splitPapers = true } = settings
  const en = language === 'en'
  const corresponding = firstAuthor === 'lead-or-corresponding'
  const firstLabel = corresponding
    ? en
      ? 'First or corresponding author'
      : '筆頭または責任著者'
    : en
      ? 'First author'
      : '筆頭著者'
  const firstShort = corresponding ? (en ? 'First / corresp.' : '筆頭・責任') : en ? 'First' : '筆頭'
  const otherLabel = en ? 'Other' : corresponding ? 'その他' : '筆頭以外'
  const label = (kind: Kind) =>
    kind === 'paper' && !splitPapers ? (en ? 'Papers' : '論文') : categories[kind][en ? 1 : 0]
  const last = settings.lastYear ?? now.getUTCFullYear() - Number(now.getUTCMonth() + 1 < startMonth)
  const limit = (last + 1) * 12
  const skipped: (EditTarget & { name: string; reason: string })[] = []
  const items: RiverItem[] = []
  let nextYear = Infinity
  for (const { index, key, row } of rows) {
    const t = row.insert!.type as Dated,
      b = row.merge!,
      f = timelineFields[t]
    const name = text(b, f.title, language),
      date = text(b, f.date, language)
    const kind = category(t, b, settings)
    const start = position(date, startMonth),
      year = Math.floor(start / 12)
    const end = isPeriod(row) && 'end' in f ? str(b[f.end]) : ''
    const until =
      end === '9999' ? limit : end ? Math.min(limit, position(end, startMonth, true) + 1) : start + 1
    if (!name || !date || year > last || until <= start) {
      const reason = !name
        ? '題名・名称が未入力'
        : !date
          ? '日付が未入力'
          : year > last
            ? '最終年度より後'
            : '期間の開始・終了を確認'
      if (name && date && year > last) nextYear = Math.min(year, nextYear)
      let field: string = [f.date].flat()[0]!
      if (!name) {
        const titles: string[] = [f.title].flat()
        field = fields[t]!.requiredNew.find((k) => titles.includes(k)) ?? titles[0]!
      } else if (until <= start && year <= last && 'end' in f) field = f.end
      skipped.push({ index, field, name: name || fields[t]!.title + '（' + (index + 1) + '件目）', reason })
      continue
    }
    const roles = strings(b.published_paper_owner_roles)
    const lead =
      t !== 'published_papers' || firstAuthor === 'none'
        ? null
        : roles.includes('lead') ||
          (firstAuthor === 'lead-or-corresponding' && roles.includes('corresponding'))
    const entry = dict(settings.shortLabels?.[key])
    const short = !publicOnly || entry.public === true ? str(entry.label).trim() : ''
    const venue = text(b, 'venue' in f ? f.venue : undefined, language)
    const summary = t === 'awards' ? text(b, 'award_title', language) : ''
    items.push({
      index,
      key,
      kind,
      lead,
      name,
      date,
      start,
      until,
      end,
      year,
      short,
      stars: [],
      venue: [venue, summary].filter((v) => v && v !== name).join(' · '),
    })
  }
  const first = items.reduce((y, row) => Math.min(y, row.year), last)
  const count = items.length ? last - first + 1 : 0
  // Avoid constructing thousands of DOM columns for a mistyped date.
  const error =
    !Number.isInteger(last) || last < 1 || last > 9999
      ? '最終年度は1から9999の整数で入力してください。'
      : count > 200
        ? `表示期間が${first}年度から${last}年度まであります。最初の日付と最終年度を確認してください。`
        : ''
  const columns: Column[] = Array.from({ length: error ? 0 : count }, (_, i) => ({
    year: first + i,
    bars: [],
    awards: [],
    stars: [],
  }))
  const outputs = new Map<string, RiverItem>()
  const present = new Set<Kind>()
  for (const item of items) {
    present.add(item.kind)
    const column = columns[item.year - first]
    if (!column) continue
    if (item.kind === 'award') column.awards.push(item)
    else if (!periods.includes(item.kind as Period)) {
      column.bars.push(item)
      if (item.key) outputs.set(item.key, item)
    }
  }
  const order = (i: RiverItem) =>
    (i.lead === true ? 0 : i.lead === false ? 1 : 2) * bars.length + bars.findIndex((k) => k === i.kind)
  for (const c of columns) {
    c.bars.sort((a, b) => order(a) - order(b) || byId(a, b))
    for (const award of c.awards) {
      const target = outputs.get(settings.awards?.[award.key] ?? '')
      if (target) target.stars.push(award.date + ' ' + award.name)
      else c.stars.push(award)
    }
  }
  const bands = periods
    .filter((k) => present.has(k))
    .map((kind) => ({
      kind,
      lanes: tracks(
        items.filter((i) => i.kind === kind),
        limit,
      ),
    }))
  const legend = ([...bars, 'award'] as const).filter((k) => present.has(k))
  const color = (kind: Kind) =>
    categories[kind][2] ?? palette[legend.findIndex((k) => k === kind) % palette.length]!
  return {
    first,
    last,
    limit,
    columns,
    bands,
    items,
    skipped,
    error,
    nextYear: Number.isFinite(nextYear) ? nextYear : null,
    ...summarize(columns, legend),
    firstLabel,
    firstShort,
    otherLabel,
    label,
    color,
    en,
    startMonth,
    standalone: columns.some((c) => c.stars.length),
    yearOnly: items.some((i) => i.date.length === 4),
  }
}

export type RiverGraph = ReturnType<typeof buildRiver>
