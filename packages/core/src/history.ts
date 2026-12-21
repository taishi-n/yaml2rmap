import { compareWork, inputs, reference } from './compare.js'
import {
  copyLedger,
  dois,
  equal,
  fail,
  publications,
  recordLine,
  settings,
  workAt,
  type Audit,
  type Clock,
  type Ledger,
  type Pair,
  type Review,
  type Work,
} from './model.js'

const utc = () => new Date()
function log(
  a: Audit,
  at: string,
  action: string,
  field: string,
  before: unknown,
  after: unknown,
  note = '',
) {
  a.history.push(structuredClone({ at, action, field, before: before ?? null, after: after ?? null, note }))
}
export function sameReviewedValues(review: Review, pair: Pair, doi: string) {
  return review.doi === doi && equal(review.local, pair.local) && equal(review.remote, pair.remote)
}
function reconcile(a: Audit, at: string, current: Record<string, Pair>) {
  for (const [field, v] of Object.entries(a.reviews)) {
    const p = current[field]
    if (!p || p.status !== '要確認' || !sameReviewedValues(v, p, a.last?.doi ?? '')) {
      log(a, at, 'reopened', field, v, p)
      delete a.reviews[field]
    }
  }
  a.current = current
}
function audit(x: Ledger, w: Work): Audit {
  return (settings(x, w.key).crossref ??= {
    version: 1,
    checks: 0,
    history: [],
    reviews: {},
    current: {},
    local: inputs(x, w),
  })
}
export function reviewState(a: Audit, field: string) {
  const p = a.current[field],
    v = a.reviews[field]
  if (!p || a.suspended) return '未照合'
  if (p.status !== '要確認') return p.status
  if (v && sameReviewedValues(v, p, a.last?.doi ?? '')) return '確認済み'
  const recent = a.history.findLast(
    (e) => e.field === field && ['undo', 'reopened', 'accept'].includes(e.action),
  )
  return recent?.action === 'reopened' ? '再確認' : '要確認'
}
// Use the same state and filter for the summary, CLI list and Web comparison table.
export function reviewRows(audit: Audit | undefined, pendingOnly = false) {
  if (!audit) return []
  return Object.entries(audit.current).flatMap(([field, pair]) => {
    const state = reviewState(audit, field)
    const pending = state === '要確認' || state === '再確認'
    return pendingOnly && !pending ? [] : [{ field, pair, state, pending }]
  })
}
export function pendingReviews(x: Ledger) {
  return publications(x, { skipLegacyDrafts: true }).flatMap(({ key, meta }) =>
    reviewRows(meta.crossref, true).map(({ field, state }) => ({ key, field, state })),
  )
}
function sync(x: Ledger, w: Work, at: string, prev?: { ledger: Ledger; work: Work }) {
  let a = w.meta.crossref
  if (!a && !prev) return
  const old = prev ? inputs(prev.ledger, prev.work) : a!.local,
    next = inputs(x, w)
  if (!equal(old, next)) {
    a ??= audit(x, w)
    for (const k of new Set([...Object.keys(old), ...Object.keys(next)])) {
      if (!equal(old[k], next[k])) log(a, at, prev ? 'edit' : 'external', k, old[k], next[k])
    }
    if (!equal(old.doi, next.doi) && a.last) a.suspended = true
  }
  if (!a) return
  a.current ??= {}
  a.local = next
  if (a.last) {
    if (reference(a.last.metadata).DOI !== a.last.doi)
      fail('DOI', '前回照合したDOIと保存した書誌のDOIが一致しません。', 'local.publications', null, w.key)
    if (!equal(next.doi, [a.last.doi])) a.suspended = true
    reconcile(a, at, a.suspended ? {} : compareWork(x, w, a.last.metadata))
  }
}
// Supply both ledgers at the UI commit boundary. A file read has only the stored snapshot.
export function reconcileLedger(x: Ledger, previous?: Ledger, clock: Clock = utc): Ledger {
  const y = copyLedger(x),
    at = clock().toISOString()
  // Old positional IDs must be migrated explicitly before associating any reviews.
  const options = { skipLegacyDrafts: true }
  const prior = new Map(previous ? publications(previous, options).map((w) => [w.key, w]) : [])
  for (const w of publications(y, options)) {
    const old = prior.get(w.key)
    sync(y, w, at, previous && old ? { ledger: previous, work: old } : undefined)
  }
  return y
}
export interface CheckRecordOptions {
  clock?: Clock
  source?: 'api' | 'file' | 'demo'
}
// Keep the original immutable while processing a batch with only one copy of the ledger.
export function beginChecks(x: Ledger) {
  const y = copyLedger(x)
  const byKey = new Map<string, Work>()
  for (const w of publications(y)) {
    if (byKey.has(w.key))
      fail('DUPLICATE', '同じ文献IDが複数あります。', '/records/' + w.index, recordLine(x, w.index), w.key)
    byKey.set(w.key, w)
  }
  return {
    ledger: y,
    record(key: string, response: unknown, opts: CheckRecordOptions = {}) {
      const work = byKey.get(key)
      if (!work) fail('WORK', '照合対象の文献が見つかりません。', '', null, key)
      applyCheck(y, work, response, opts)
    },
  }
}
function applyCheck(y: Ledger, w: Work, response: unknown, opts: CheckRecordOptions) {
  const at = (opts.clock ?? utc)().toISOString(),
    key = w.key
  if (w.meta.status === 'unpublished')
    fail(
      'UNPUBLISHED',
      '未出版の文献です。出版状況を確認してください。',
      '/local/publications/' + key + '/status',
      null,
      key,
    )
  const m = reference(response)
  if (!equal(dois(w.body), [m.DOI]))
    fail(
      'DOI',
      '応答と文献のDOIが一致しません。',
      '/records/' + w.index + '/merge/identifiers/doi',
      recordLine(y, w.index),
      key,
    )
  sync(y, w, at)
  const a = audit(y, w),
    prev = a.last,
    source = opts.source ?? 'api',
    doi = String(m.DOI),
    results = compareWork(y, w, m)
  if (prev && !equal(prev.metadata, m)) log(a, at, 'crossref', 'metadata', prev.metadata, m)
  if (!prev || a.suspended || !equal(prev.results, results) || !equal(prev.metadata, m))
    log(a, at, 'check', 'results', null, { doi, source, results })
  a.checks++
  a.last = structuredClone({ at, source, doi, metadata: m, results })
  a.local = inputs(y, w)
  delete a.suspended
  reconcile(a, at, results)
}
export function recordCheck(
  x: Ledger,
  key: string,
  response: unknown,
  opts: CheckRecordOptions = {},
): Ledger {
  const batch = beginChecks(x)
  batch.record(key, response, opts)
  return batch.ledger
}
export function reviewDifference(
  x: Ledger,
  key: string,
  field: string,
  opts: { clock?: Clock; note?: string; undo?: boolean } = {},
): Ledger {
  const y = copyLedger(x),
    w = workAt(y, key),
    a = w.meta.crossref,
    at = (opts.clock ?? utc)().toISOString(),
    note = opts.note ?? ''
  sync(y, w, at)
  const p = a?.current[field]
  if (
    !a?.last ||
    !p ||
    p.status !== '要確認' ||
    !equal(p, x.local?.publications?.[key]?.crossref?.current[field])
  )
    fail('STALE', '差異が変わりました。比較表を読み直してください。', field, null, key)
  const old = a.reviews[field]
  if (!!old !== !!opts.undo) fail('DECISION', '確認状態が変わりました。', field, null, key)
  if (opts.undo) delete a.reviews[field]
  else a.reviews[field] = structuredClone({ at, doi: a.last.doi, local: p.local, remote: p.remote, note })
  log(a, at, opts.undo ? 'undo' : 'accept', field, old, a.reviews[field], note)
  return y
}
