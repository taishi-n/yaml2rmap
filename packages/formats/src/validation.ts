import source from '../../../schemas/fields.json' with { type: 'json' }
import * as validators from './generated/validators.js'
import { blockedKeys } from './generated/blocked.js'
import { checkShape } from './shape.js'
import { validIsbn, validIssn } from './identifiers.js'
import {
  header,
  identifier,
  fail,
  issue,
  keyOf,
  LedgerError,
  object,
  recordLine,
  sources,
  type Data,
  type Diagnostic,
  type Ledger,
} from '../../core/src/model.js'

export interface Field {
  type: string | string[]
  title?: string
  properties?: Record<string, Field>
  items?: Field
  enum?: string[]
  write?: { maxLength?: number; enum?: string[]; required?: string[]; pattern?: string }
  readOnly?: boolean
  pattern?: string
  'x-options'?: Record<string, string>
}
export interface Definition {
  title: string
  section: string
  properties: Record<string, Field>
  requiredNew: string[]
}
export const fields: Record<string, Definition> = source
export const displayOptions = source.published_papers.properties.display.enum
export const isBlocked = (k: string, s?: Field) => !s || !!s.readOnly || blockedKeys.includes(k)

export function validDate(value: string) {
  if (!/^\d{4}(-\d\d(-\d\d)?)?$/.test(value)) return false
  const [y, m = 1, d = 1] = value.split('-').map(Number)
  if (!y || m < 1 || m > 12 || d < 1) return false
  const leap = y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0)
  return d <= [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1]!
}
type Mode = 'records' | 'new' | 'update'
function dateRules(value: unknown, s: Field, path: string, add: (c: string, m: string, p: string) => void) {
  if (s.pattern && typeof value === 'string' && value && !validDate(value))
    add('DATE', '実在する日付を YYYY，YYYY-MM，YYYY-MM-DD で入力してください。', path)
  if (s.items && Array.isArray(value)) value.forEach((v, i) => dateRules(v, s.items!, path + '/' + i, add))
  if (s.properties && object(value))
    for (const [k, f] of Object.entries(s.properties))
      if (k in value) dateRules(value[k], f, path + '/' + k, add)
}
export function validateBody(
  t: string,
  b: Data,
  mode: Mode,
  path: string,
  line: number,
  id: string,
): Diagnostic[] {
  const errors: Diagnostic[] = []
  const add = (c: string, m: string, p = path) => errors.push(issue(c, m, p, line, id || null))
  const name = (mode + '_' + t) as keyof typeof validators
  if (!Object.hasOwn(validators, name)) {
    add('UNSUPPORTED', '対象外の種別です。復元のみ可能です。')
    return errors
  }
  const validate = validators[name]
  if (!validate(b)) {
    const e = validate.errors?.[0]
    const k = e?.params.additionalProperty ?? e?.params.missingProperty
    const formats: Record<string, string> = {
      '/discipline_number': '大分類は半角の A と3桁の数字で入力してください。',
      '/item_number': '小分類は半角の A と5桁の数字で入力してください。',
    }
    const reason: Record<string, string> = {
      additionalProperties: '送信できない項目が含まれています。',
      required: '必須項目がありません。',
      maxLength: '文字数の上限は ' + e?.params.limit + ' 文字です。',
      enum: '選択肢を確認してください。',
      pattern: formats[e?.instancePath ?? ''] ?? '入力形式を確認してください。',
      type: '値の型を確認してください。',
    }
    add(
      'SCHEMA',
      reason[e?.keyword ?? ''] ?? '型，選択肢または値の形式を確認してください。',
      path + (e?.instancePath ?? '') + (k ? '/' + k : ''),
    )
  }
  const s = fields[t]!
  dateRules(b, { type: 'object', properties: s.properties }, path, add)
  if (mode !== 'records' && object(b.identifiers)) {
    for (const k of ['issn', 'e_issn', 'isbn']) {
      const values = b.identifiers[k]
      if (!Array.isArray(values)) continue
      const label = s.properties.identifiers?.properties?.[k]?.title ?? k
      const valid = k === 'isbn' ? validIsbn : validIssn
      values.forEach((v, i) => {
        if (typeof v === 'string' && !valid(v))
          add(
            k === 'isbn' ? 'ISBN' : 'ISSN',
            label + ' の形式と末尾のチェックディジットを確認してください。',
            path + '/identifiers/' + k + '/' + i,
          )
      })
    }
  }
  for (const [a, z] of [
    ['from_date', 'to_date'],
    ['from_event_date', 'to_event_date'],
  ] as const) {
    const from = b[a],
      to = b[z]
    if (typeof from === 'string' && typeof to === 'string') {
      const n = Math.min(from.length, to.length)
      if (from.slice(0, n) > to.slice(0, n)) add('PERIOD', '終了日が開始日より前です。', path + '/' + z)
    }
  }
  if (
    mode !== 'update' &&
    t === 'research_data' &&
    b.access_right === 'embargoed access' &&
    !b.access_rights_date
  )
    add('EMBARGO', '公開予定日を入力してください。', path + '/access_rights_date')
  return errors
}
export function validateLedger(x: Ledger): Diagnostic[] {
  const lines = sources.get(x)?.lines ?? []
  try {
    checkShape(x, lines)
  } catch (e) {
    if (e instanceof LedgerError) return e.diagnostics
    throw e
  }
  const errors: Diagnostic[] = [],
    seen = new Set<string>(),
    uuids = new Set<string>()
  x.records.forEach((r, i) => {
    const t = header(r)!.type,
      id = keyOf(r),
      line = recordLine(x, i),
      path = '/records/' + i
    if (r.insert && r.merge && id) {
      if (seen.has(id) || (r.local && uuids.has(r.local.uuid.toLowerCase())))
        errors.push(issue('DUPLICATE', '種別とIDまたは UUID が重複しています。', path, line, id))
      seen.add(id)
      if (r.local) uuids.add(r.local.uuid.toLowerCase())
    }
    const key = ['merge', 'doc', 'force', 'similar_merge'].find((k) => Object.hasOwn(r, k))
    if (key && Object.hasOwn(fields, t))
      errors.push(...validateBody(t, r[key] as Data, 'records', path + '/' + key, line, id))
  })
  for (const [key, p] of Object.entries(x.local?.publications ?? {})) {
    if (
      p.funds?.some((k) => !Object.hasOwn(x.local?.grants ?? {}, k)) ||
      new Set(p.funds).size !== (p.funds?.length ?? 0)
    )
      errors.push(
        issue(
          'FUNDS',
          '未登録または重複した助成があります。',
          '/local/publications/' + key + '/funds',
          null,
          key,
        ),
      )
  }
  return errors
}
export function assertValid(x: Ledger) {
  const errors = validateLedger(x)
  if (errors.length) throw new LedgerError(errors)
}

// Archives retain the supplied IDs. Comparing or moving records requires one unambiguous ID.
export function assertMatchable(x: Ledger) {
  assertValid(x)
  x.records.forEach((r, i) => {
    const inner = r.merge?.['rm:id']
    if (r.insert?.id !== undefined && inner != null && identifier(inner) !== identifier(r.insert.id))
      fail(
        'CONFLICT',
        '業績IDが本文と一致しません。',
        '/records/' + i + '/merge/rm:id',
        recordLine(x, i),
        keyOf(r),
      )
  })
}
