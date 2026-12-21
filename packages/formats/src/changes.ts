import {
  equal,
  fail,
  identifier,
  keyOf,
  LedgerError,
  memberOf,
  object,
  recordLine,
  list,
  dict,
  type Entry,
  type Data,
  type Ledger,
} from '../../core/src/model.js'
import { assertMatchable, fields, validateBody } from './validation.js'
import { fingerprint, serializeResearchmap } from './io.js'

export interface Change {
  id: string
  operation: 'insert' | 'update'
  fields: string[]
  line: number
}
export interface Changes extends Ledger {
  summary: Change[]
  jsonl: string
  bytes: number
}
function blank(v: unknown): boolean {
  if (typeof v === 'string') return !v.trim()
  if (v === null || v === undefined) return true
  if (typeof v === 'object') return !Object.keys(v).length || Object.values(v).some(blank)
  return false
}
function loses(old: unknown, next: unknown): boolean {
  if (Array.isArray(old))
    return !Array.isArray(next) || old.length > next.length || old.some((v, i) => loses(v, next[i]))
  return (
    object(old) &&
    (!object(next) || Object.keys(old).some((k) => !Object.hasOwn(next, k) || loses(old[k], next[k])))
  )
}
function webUrl(v: unknown) {
  if (typeof v !== 'string' || new TextEncoder().encode(v).length > 5000) return false
  try {
    const u = new URL(v)
    return ['https:', 'http:'].includes(u.protocol) && !u.username && !u.password
  } catch {
    return false
  }
}
export function buildChanges(x: Ledger, base: Ledger): Changes {
  if (!base) fail('BASE', '比較元の一括JSONを選んでください。')
  assertMatchable(x)
  assertMatchable(base)
  const owner = memberOf(x),
    baseOwner = memberOf(base)
  if (owner && baseOwner && owner !== baseOwner) fail('MEMBER_CONFLICT', '比較元と会員IDが異なります。')
  if (x.local?.base_sha256 && x.local.base_sha256 !== fingerprint(base))
    fail('BASE_CONFLICT', '取込時と異なる比較元です。原本を選ぶか，再取得したデータに移行してください。')
  const old = new Map<string, Entry>()
  for (const r of base.records) {
    if (!r.insert || !r.merge || !identifier(r.insert.id))
      fail('BASE', '比較元は取得時のID付き一括JSONに限ります。')
    old.set(keyOf(r), r)
  }
  const records: Entry[] = [],
    summary: Change[] = []
  x.records.forEach((r, i) => {
    const line = recordLine(x, i)
    const id = keyOf(r) || r.insert?.type + '/新規'
    const stop = (c: string, m: string, k = ''): never => fail(c, m, '/records/' + i + k, line, id)
    if (!r.insert || !r.merge) return stop('ARCHIVE', '操作行は復元専用です。')
    const { insert: h, merge: b } = r,
      t = h.type,
      create = h.id === undefined
    // Only a UUID-backed draft can inherit the destination. Archive rows without
    // an outer ID must never become new registrations by accident.
    const destination = h.user_id ?? (r.local ? owner || baseOwner : '')
    const original = old.get(id)
    if (!create && !original) return stop('NO_BASE', '同じ種別とIDの比較元がありません。')
    old.delete(id)
    if (create) {
      if (
        t === 'researchers' ||
        !/^R\d+$/.test(destination) ||
        Object.keys(h).some((k) => !['type', 'user_id'].includes(k))
      )
        return stop(
          'DESTINATION',
          '新規登録には本人の会員IDが必要です。台帳の local.member_id に R と数字を指定してください。',
        )
      if (Object.keys(r).some((k) => !['insert', 'merge', 'local'].includes(k)))
        return stop('OPERATION', '新規操作に余分な指定があります。')
    } else {
      if ((t === 'researchers') !== /^R\d+$/.test(String(h.id)))
        return stop('DESTINATION', '会員IDと業績IDを区別して指定してください。')
      const { merge: _before, ...before } = original!,
        { merge: _after, ...after } = r
      if (!equal(before, after)) return stop('HEADER', 'IDや操作情報の変更は出力できません。')
    }
    const prev = original?.merge ?? {}
    const doc: Data = {}
    for (const k of new Set([...Object.keys(prev), ...Object.keys(b)])) {
      if (Object.hasOwn(prev, k) && Object.hasOwn(b, k) && equal(prev[k], b[k])) continue
      if (blank(b[k]) || loses(prev[k], b[k]))
        return stop('LOSS', '空欄，削除，配列の短縮は公式画面で確認してください。', '/merge/' + k)
      if (
        k === 'see_also' &&
        list(b[k]).some(
          (v) =>
            !object(v) ||
            !webUrl(v['@id']) ||
            (v.label !== 'doi' && ('doi_type' in v || 'doi_type_name' in v)),
        )
      )
        return stop(
          'LINK',
          '関連リンクのURLを確認してください。DOI の種別は label が doi の場合だけ指定できます。',
          '/merge/' + k,
        )
      if (k === 'related_url' && list(b[k]).some((v) => !webUrl(v)))
        return stop('LINK', '関連情報のURLを確認してください。', '/merge/' + k)
      if (
        k === 'affiliations' &&
        list(b[k]).some((v) => {
          const rate = dict(v).effort_rate
          return rate !== undefined && (!/^\d+(\.\d+)?$/.test(String(rate)) || Number(rate) > 100)
        })
      )
        return stop('EFFORT', 'エフォート率は0から100の数値で指定してください。', '/merge/' + k)
      doc[k] = b[k]
    }
    if (!create && !Object.keys(doc).length) return
    if (create && !Object.hasOwn(doc, 'display')) doc.display = 'closed'
    const errors = validateBody(t, doc, create ? 'new' : 'update', '/records/' + i + '/merge', line, id)
    if (errors.length) throw new LedgerError(errors)
    const s = fields[t]!
    for (const k of s.requiredNew) {
      if (s.properties[k]?.type !== 'object' || (!create && !b[k])) continue
      const v = b[k]
      if (!object(v) || (!v.ja && !v.en))
        return stop('REQUIRED', '日本語または英語で必須項目を入力してください。', '/merge/' + k)
      for (const lang of ['ja', 'en']) {
        if (
          Object.entries(b).some(
            ([name, val]) => s.properties[name]?.properties?.[lang] && object(val) && !blank(val[lang]),
          ) &&
          blank(v[lang])
        )
          return stop('LANGUAGE', '同じ言語で必須項目を入力してください。', '/merge/' + k + '/' + lang)
      }
    }
    records.push(
      create
        ? { insert: { type: t, user_id: destination }, merge: structuredClone(doc) }
        : { update: { type: t, id: h.id! }, doc: structuredClone(doc) },
    )
    summary.push({ id, operation: create ? 'insert' : 'update', fields: Object.keys(doc), line })
  })
  if (old.size)
    fail(
      'DELETE',
      '元の業績がなくなっています。削除は公式画面で行ってください。',
      '/records',
      null,
      old.keys().next().value ?? null,
    )
  const jsonl = serializeResearchmap({ version: 'rm-yaml/1', records }),
    bytes = new TextEncoder().encode(jsonl).length
  if (bytes > 10_000_000) fail('SIZE', '更新候補が10 MBを超えます。変更を分けてください。')
  return { version: 'rm-yaml/1', records, jsonl, summary, bytes }
}
