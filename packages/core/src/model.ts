export type Data = Record<string, unknown>
export type Language = 'en' | 'ja'
export type Clock = () => Date
export type UUID = () => string
export type ID = string | number
export interface Header extends Data {
  type: string
  id?: ID
  user_id?: string
}
export interface Entry extends Data {
  insert?: Header
  update?: Header
  delete?: Header
  merge?: Data
  force?: Data
  similar_merge?: Data
  doc?: Data
  local?: { uuid: string }
}
export interface Grant extends Data {
  program: string
  number: string
  project_id?: string
  grant_number?: string
  national_grant_number?: string
}
export const bibTypes = [
  'article',
  'inproceedings',
  'incollection',
  'book',
  'thesis',
  'report',
  'misc',
] as const
export type BibType = (typeof bibTypes)[number]
export interface Publication extends Data {
  funds?: string[]
  citekey?: string
  status?: 'published' | 'unpublished' | 'unknown'
  acknowledgement?: string
  entry_type?: BibType
  container?: string
  article_number?: string
  editors?: string[]
  literal_authors?: string[]
  preprint?: string
  crossref?: Audit
}
export interface Pair {
  label: string
  left: string
  right: string
  status: '一致' | '要確認' | '照合できず'
  local: unknown
  remote: unknown
}
export interface Review {
  doi: string
  at: string
  note: string
  local: unknown
  remote: unknown
}
export interface HistoryItem {
  at: string
  field: string
  action: string
  before: unknown
  after: unknown
  note?: string
}
export interface Audit {
  version: 1
  checks: number
  last?: { at: string; doi: string; source: string; metadata: Data; results: Record<string, Pair> }
  local: Data
  current: Record<string, Pair>
  reviews: Record<string, Review>
  history: HistoryItem[]
  suspended?: boolean
}
export interface TimelineSettings {
  language?: Language
  startMonth?: number
  lastYear?: number
  splitPapers?: boolean
  firstAuthor?: 'lead' | 'none' | 'lead-or-corresponding'
  awards?: Record<string, string>
  shortLabels?: Record<string, { label: string; public: boolean }>
}
export interface Local extends Data {
  member_id?: string
  grants?: Record<string, Grant>
  publications?: Record<string, Publication>
  draft_ids?: Record<string, string>
  sracc?: TimelineSettings
  base_sha256?: string
}
export interface Ledger {
  version: 'rm-yaml/1' | 'rm-yaml/2'
  records: Entry[]
  local?: Local
}
export interface Diagnostic {
  severity: 'error' | 'warning'
  code: string
  id: string | null
  path: string
  line: number | null
  message: string
}
export function issue(
  code: string,
  message: string,
  path = '',
  line: number | null = null,
  id: string | null = null,
): Diagnostic {
  return { severity: 'error', code, id, path, line, message }
}
export class LedgerError extends Error {
  constructor(public readonly diagnostics: Diagnostic[]) {
    super(diagnostics[0]?.message ?? 'データを確認してください')
    this.name = 'LedgerError'
  }
}
export function fail(
  code: string,
  message: string,
  path = '',
  line: number | null = null,
  id: string | null = null,
): never {
  throw new LedgerError([issue(code, message, path, line, id)])
}

export const object = (v: unknown): v is Data => v !== null && typeof v === 'object' && !Array.isArray(v)
export const dict = (v: unknown): Data => (object(v) ? v : {})
export const str = (v: unknown) => (typeof v === 'string' ? v : '')
export const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
export const strings = (v: unknown) => list(v).filter((x): x is string => typeof x === 'string' && !!x.trim())
export function localized(v: unknown, l: Language = 'en') {
  const values = dict(v)
  return [str(v), str(values[l]), str(values[l === 'en' ? 'ja' : 'en'])].find((s) => s.trim()) ?? ''
}
export function identifier(v: unknown) {
  return typeof v === 'string' && v.trim() === v
    ? v
    : typeof v === 'number' && Number.isSafeInteger(v) && v >= 0
      ? String(v)
      : ''
}
export const validUUID = (v: unknown): v is string =>
  typeof v === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v)
export function stable(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stable)
  if (!object(value)) return value ?? null
  return Object.fromEntries(
    Object.keys(value)
      .filter((k) => value[k] !== undefined)
      .sort()
      .map((k) => [k, stable(value[k])]),
  )
}
export const equal = (a: unknown, b: unknown) => JSON.stringify(stable(a)) === JSON.stringify(stable(b))

// Keep source formatting and locations outside serializable user data.
export const sources = new WeakMap<
  Ledger,
  {
    yaml?: string
    lines?: number[]
    originalKeys?: ReadonlyMap<string, string>
  }
>()
export function recordLine(x: Ledger, index: number) {
  return sources.get(x)?.lines?.[index] ?? index + 1
}
export function copyLedger(x: Ledger): Ledger {
  const y = structuredClone(x)
  const source = sources.get(x)
  if (source) sources.set(y, source)
  return y
}
export const header = (r: Entry) => r.insert ?? r.update ?? r.delete
// Some exports omit the outer achievement id. Only use this hint for the public projection.
export function projectedId(r: Entry) {
  const h = r.insert
  if (!h || r.local) return ''
  const id = identifier(h.id) || (!h.user_id && !h.permalink && !h.eppn ? identifier(r.merge?.['rm:id']) : '')
  return /^R\d+$/i.test(id) ? '' : id
}
export function needsDraftId(r: Entry) {
  return !!(r.insert && r.merge && r.insert.id === undefined && !r.local && !projectedId(r))
}
export function keyOf(r: Entry) {
  const h = header(r)
  if (!h) return ''
  const id = identifier(h.id) || (r.local?.uuid ? 'draft-' + r.local.uuid : '')
  return id ? h.type + '/' + id : ''
}
export function memberOf(x: Ledger): string {
  const members = new Set<string>()
  if (x.local?.member_id) members.add(x.local.member_id)
  for (const r of x.records) {
    const h = header(r)
    for (const id of [h?.type === 'researchers' ? h.id : null, h?.user_id, r.merge?.['rm:user_id']]) {
      if (identifier(id)) members.add(String(id))
    }
  }
  if (members.size > 1) fail('MEMBER_CONFLICT', '会員IDが異なります。本人のデータを1人分だけ選んでください。')
  return [...members][0] ?? ''
}
// Only registered records and the profile establish ownership for a public export.
export function checkPublicOwner(x: Ledger) {
  memberOf({
    ...x,
    records: x.records.filter(
      (r) => r.insert && r.merge && (r.insert.type === 'researchers' || projectedId(r)),
    ),
  })
}
export function normalizeDoi(v: string) {
  return v
    .trim()
    .replace(/^(https?:\/\/(dx\.)?doi\.org\/|doi:\s*)/i, '')
    .toLowerCase()
}
export const validDoi = (v: string) => /^10\.\d{4,9}\/[^\s{}\\\p{Cc}]+$/u.test(v)
export function dois(b: Data) {
  return [...new Set(strings(dict(b.identifiers).doi).map(normalizeDoi).filter(Boolean))]
}
export const publicationTypes = ['published_papers', 'misc', 'books_etc']
export interface Work {
  key: string
  index: number
  body: Data
  type: string
  meta: Publication
  title: string
}
export function publications(x: Ledger, options: { skipLegacyDrafts?: boolean } = {}): Work[] {
  const out: Work[] = []
  x.records.forEach((r, index) => {
    if (!r.insert || !r.merge || !publicationTypes.includes(r.insert.type)) return
    const key = keyOf(r)
    if (!key && needsDraftId(r) && !options.skipLegacyDrafts)
      fail(
        'MIGRATE',
        '未登録の文献があります。先に migrate で行の仮IDを移行してください。',
        '/records/' + index,
        recordLine(x, index),
      )
    if (!key) return
    out.push({
      key,
      index,
      body: r.merge,
      type: r.insert.type,
      meta: x.local?.publications?.[key] ?? {},
      title: localized(r.merge.paper_title ?? r.merge.book_title, 'ja') || key,
    })
  })
  return out
}
export function workAt(x: Ledger, key: string) {
  const matches = publications(x).filter((w) => w.key === key)
  if (matches.length !== 1)
    fail('WORK', '文献を1件に特定できません。種別とIDを確認してください。', 'local.publications', null, key)
  return matches[0]!
}
export function settings(x: Ledger, key: string) {
  return (((x.local ??= {}).publications ??= {})[key] ??= {})
}
