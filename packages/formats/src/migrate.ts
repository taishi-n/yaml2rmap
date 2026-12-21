import { reconcileLedger } from '../../core/src/history.js'
import { assertMatchable, assertValid, fields } from './validation.js'
import { fingerprint } from './io.js'
import {
  copyLedger,
  dois,
  fail,
  keyOf,
  memberOf,
  needsDraftId,
  recordLine,
  sources,
  validUUID,
  type Ledger,
  type Local,
  type Data,
  type UUID,
  type Clock,
  type Entry,
  equal,
  validDoi,
} from '../../core/src/model.js'

export interface Mapping {
  from: string
  to: string
  by: 'uuid' | 'id' | 'doi' | 'manual'
}
function moveReferences(local: Local, mapping: Mapping[]) {
  const moved = new Map(mapping.map(({ from, to }) => [from, to]))
  const translated = (k: string) => moved.get(k) ?? k
  function rekey<T>(items: Record<string, T>): Record<string, T> {
    const result: Record<string, T> = {}
    for (const [k, value] of Object.entries(items)) {
      const name = translated(k)
      if (Object.hasOwn(result, name))
        fail('AMBIGUOUS', '移行先の設定が重複します。対応を確認してください。', '/local', null, name)
      result[name] = value
    }
    return result
  }
  if (local.publications) local.publications = rekey(local.publications)
  const timeline = local.sracc
  if (timeline?.awards) {
    timeline.awards = rekey(timeline.awards)
    for (const [k, v] of Object.entries(timeline.awards)) timeline.awards[k] = translated(v)
  }
  if (timeline?.shortLabels) timeline.shortLabels = rekey(timeline.shortLabels)
  for (const g of Object.values(local.grants ?? {})) {
    if (!g.project_id) continue
    const id = moved.get('research_projects/' + g.project_id)
    if (id) g.project_id = id.slice('research_projects/'.length)
  }
}
function report(old: Ledger, ledger: Ledger, mapping: Mapping[]) {
  const source = sources.get(old)
  if (source?.yaml && (old.version !== ledger.version || mapping.some(({ from, to }) => from !== to))) {
    // Compose migrations until the file is saved. The original ledger keeps its own key map.
    const originalKeys = new Map(mapping.map(({ from, to }) => [to, source.originalKeys?.get(from) ?? from]))
    sources.set(ledger, { ...source, originalKeys })
  }
  const pubs = Object.values(ledger.local?.publications ?? {})
  return {
    ledger,
    mapping,
    oldCount: old.records.length,
    newCount: ledger.records.length,
    from: old.version,
    to: ledger.version,
    grants: Object.keys(ledger.local?.grants ?? {}).length,
    publications: pubs.length,
    links: pubs.reduce((n, p) => n + (p.funds?.length ?? 0), 0),
    events: pubs.reduce((n, p) => n + (p.crossref?.history.length ?? 0), 0),
  }
}
export function migrateLedger(x: Ledger, uuid: UUID = () => crypto.randomUUID(), clock?: Clock) {
  assertValid(x)
  const y = copyLedger(x),
    mapping: Mapping[] = []
  const legacy = y.local?.draft_ids ?? {}
  const attached = new Set<string>()
  y.records.forEach((r, i) => {
    if (!r.insert || !needsDraftId(r)) return
    const previous = legacy[i] ?? String(i)
    if (typeof previous !== 'string') fail('DRAFT', '移行元の仮IDを確認してください。')
    const from = r.insert.type + '/draft-' + previous
    if (attached.has(from)) fail('DRAFT', '旧ファイルの仮IDが重複しています。')
    attached.add(from)
    const id = validUUID(previous) ? previous : uuid()
    r.local = { uuid: id }
    const to = keyOf(r)
    y.version = 'rm-yaml/2'
    mapping.push({ from, to, by: 'uuid' })
  })
  for (const i of Object.keys(legacy))
    if (!y.records[Number(i)]?.local)
      fail('DRAFT', '対応しない旧仮IDがあります。元の行順を確認してください。')
  if (y.local) {
    delete y.local.draft_ids
    if (mapping.length) moveReferences(y.local, mapping)
  }
  if (x.version === 'rm-yaml/1' && y.local) {
    const keys = new Set(y.records.map(keyOf))
    const checkDraft = (key: string, path: string) => {
      if (key.includes('/draft-') && !keys.has(key))
        fail('ORPHAN', '未登録行と設定の対応を手動で確認してください。', path, null, key)
    }
    for (const key of Object.keys(y.local.publications ?? {})) checkDraft(key, '/local/publications')
    for (const [award, work] of Object.entries(y.local.sracc?.awards ?? {})) {
      checkDraft(award, '/local/sracc/awards')
      checkDraft(work, '/local/sracc/awards')
    }
    for (const key of Object.keys(y.local.sracc?.shortLabels ?? {}))
      checkDraft(key, '/local/sracc/shortLabels')
    for (const grant of Object.values(y.local.grants ?? {}))
      if (grant.project_id) checkDraft('research_projects/' + grant.project_id, '/local/grants')
  }
  assertValid(y)
  return report(x, reconcileLedger(y, undefined, clock), mapping)
}
export function addDraft(
  x: Ledger,
  type: string,
  userId = '',
  body: Data = {},
  uuid: UUID = () => crypto.randomUUID(),
): Ledger {
  if (!Object.hasOwn(fields, type) || type === 'researchers') fail('DRAFT', '業績の種別を選んでください。')
  if (userId !== '' && !/^R\d+$/.test(userId)) fail('DRAFT', '会員IDは半角の R と数字で入力してください。')
  if (x.records.some(needsDraftId)) fail('MIGRATE', '先に未登録行の仮IDを移行してください。')
  const y = copyLedger(x)
  const id = uuid()
  const key = type + '/draft-' + id
  if (Object.hasOwn(y.local?.publications ?? {}, key))
    fail('DRAFT', '以前の文献設定と重複する UUID です。', '/local/publications', null, key)
  if (y.local?.draft_ids && !Object.keys(y.local.draft_ids).length) delete y.local.draft_ids
  y.version = 'rm-yaml/2'
  y.records.push({
    insert: userId ? { type, user_id: userId } : { type },
    merge: { display: 'closed', ...structuredClone(body) },
    local: { uuid: id },
  })
  memberOf(y)
  assertValid(y)
  return y
}

export function parseMappings(pairs: string[]) {
  const out: Record<string, string> = {}
  for (const pair of pairs) {
    if (!pair.trim()) continue
    const match = /^([a-z][a-z_0-9]*\/[^\s=/]+)=([a-z][a-z_0-9]*\/[^\s=/]+)$/.exec(pair.trim())
    if (!match || Object.hasOwn(out, match[1]!))
      fail('MAPPING', '対応は「元種別/ID=先種別/ID」の形式で，元のIDごとに1件だけ指定してください。')
    out[match[1]!] = match[2]!
  }
  return out
}

function byDoi(ledger: Ledger) {
  const groups = new Map<string, Entry[]>()
  for (const row of ledger.records) {
    for (const doi of dois(row.merge!)) {
      const id = row.insert!.type + '/' + doi
      const rows = groups.get(id) ?? []
      rows.push(row)
      groups.set(id, rows)
    }
  }
  return groups
}

export function refreshLedger(x: Ledger, fresh: Ledger, manual: Record<string, string> = {}, clock?: Clock) {
  assertMatchable(x)
  assertMatchable(fresh)
  const oldMember = memberOf(x),
    nextMember = memberOf(fresh)
  if (!oldMember || oldMember !== nextMember)
    fail('MEMBER_CONFLICT', '同一会員と確認できません。基本情報を含む原本を使ってください。')
  if (
    fresh.records.some((r) => !r.insert || !r.merge || r.insert.id === undefined) ||
    Object.keys(fresh.local ?? {}).some((k) => k !== 'base_sha256')
  )
    fail('REFRESH', '再取得したID付きの一括JSONを選んでください。')
  if (x.records.some((r) => !r.insert || !r.merge || (r.insert.id === undefined && !r.local)))
    fail('MIGRATE', '操作行は移行できません。旧版の未登録行は先に移行してください。')
  const y = copyLedger(x),
    local = (y.local ??= {})
  const old = new Map(x.records.map((r) => [keyOf(r), r])),
    next = new Map(fresh.records.map((r) => [keyOf(r), r]))
  const originalDoi = byDoi(x),
    freshDoi = byDoi(fresh)
  const mapping: Mapping[] = [],
    used = new Set<string>()
  const conflict = (k: string, message: string): never => {
    const i = x.records.findIndex((r) => keyOf(r) === k)
    return fail(
      'AMBIGUOUS',
      message + '対応先IDを手動で確認してください。',
      i < 0 ? '/records' : '/records/' + i,
      i < 0 ? null : recordLine(x, i),
      k,
    )
  }
  // The fresh export replaces every row, including rows with no private settings.
  const targets = new Set([...Object.keys(manual), ...Object.keys(local.publications ?? {}), ...old.keys()])
  for (const k of targets) {
    const from = old.get(k)
    if (!from) return conflict(k, '元の台帳に該当する行がありません。')
    const ids = dois(from.merge!)
    let by: Mapping['by'] = 'id'
    let to = next.get(k)
    if (Object.hasOwn(manual, k)) {
      by = 'manual'
      to = next.get(manual[k]!)
    } else if (to) {
      const other = dois(to.merge!)
      if (ids.length && other.length && !equal(ids.sort(), other.sort()))
        return conflict(k, '同じIDでDOIが異なります。')
    } else if (ids.length === 1 && validDoi(ids[0]!)) {
      const name = from.insert!.type + '/' + ids[0]
      const dest = freshDoi.get(name)
      if (dest?.length !== 1 || originalDoi.get(name)?.length !== 1 || dois(dest[0]!.merge!).length !== 1)
        return conflict(k, '同じIDがなく、DOIで1件に特定できません。')
      to = dest[0]
      by = 'doi'
    }
    if (!to) return conflict(k, '新しい原本に該当する行がありません。')
    if (to.insert!.type !== from.insert!.type) return conflict(k, '業績の種別が異なります。')
    const target = keyOf(to)
    if (used.has(target)) return conflict(k, '複数の行が同じ移行先を参照しています。')
    used.add(target)
    mapping.push({ from: k, to: target, by })
  }
  // Apply all references only after the complete one-to-one mapping has succeeded.
  y.records = structuredClone(fresh.records)
  moveReferences(local, mapping)
  local.base_sha256 = fingerprint(fresh)
  assertValid(y)
  return report(x, reconcileLedger(y, undefined, clock), mapping)
}
