import {
  fail,
  identifier,
  needsDraftId,
  object,
  validUUID,
  type Data,
  type Entry,
  type Ledger,
} from '../../core/src/model.js'

// Parsing checks structure before any record is interpreted or reconciled.
// Per-field constraints and cross-record rules are applied by validateLedger.
export const unsafeKey = (k: string) => ['constructor', 'prototype', '__proto__', '<<'].includes(k)
export function checkValue(x: unknown, path = '', depth = 0, parents = new Set<unknown>()) {
  if (depth > 100 || parents.has(x)) fail('DEPTH', '入れ子が深すぎるか循環参照があります。', path)
  if (typeof x === 'number' && (!Number.isFinite(x) || Math.abs(x) > Number.MAX_SAFE_INTEGER))
    fail('PRECISION', '精度を保てない数値です。文字列で指定してください。', path)
  if (x === null || ['string', 'boolean', 'number'].includes(typeof x)) return
  if (!object(x) && !Array.isArray(x)) fail('VALUE', 'JSONで表せない値です。', path)
  if (object(x) && ![Object.prototype, null].includes(Object.getPrototypeOf(x)))
    fail('VALUE', '通常のオブジェクトだけを使ってください。', path)
  parents.add(x)
  for (const [k, v] of Object.entries(x)) {
    if (unsafeKey(k)) fail('KEY', '安全に扱えないキーです。', path)
    checkValue(v, path + '/' + k, depth + 1, parents)
  }
  parents.delete(x)
}

export function checkEntry(r: unknown, path: string, line: number): asserts r is Entry {
  const invalid = (msg: string): never => fail('OPERATION', msg, path, line)
  if (!object(r)) return invalid('一括JSONの1行にはオブジェクトが必要です。')
  const ops = ['insert', 'update', 'delete'].filter((k) => Object.hasOwn(r, k))
  const bodies = ['merge', 'force', 'similar_merge', 'doc'].filter((k) => Object.hasOwn(r, k))
  const op = ops[0]!,
    b = bodies[0]!,
    h = r[op]
  if (
    ops.length !== 1 ||
    !object(h) ||
    typeof h.type !== 'string' ||
    !/^[a-z][a-z_0-9]*$/.test(h.type) ||
    h.type === 'assistants' ||
    unsafeKey(h.type)
  )
    return invalid('本人の基本情報または業績の一括JSONを選んでください。')
  if (
    (op === 'delete' ? bodies.length !== 0 : bodies.length !== 1 || !object(r[b])) ||
    (op === 'insert' && b === 'doc') ||
    (op === 'update' && b !== 'doc')
  )
    return invalid('操作と本文の組み合わせを確認してください。')
  if ((op !== 'insert' || 'id' in h) && !identifier(h.id))
    return invalid('有効なIDが必要です。数字だけの文字列は引用符で囲んでください。')
  if (h.user_id !== undefined && (typeof h.user_id !== 'string' || !identifier(h.user_id)))
    return invalid('会員IDは空でない文字列で入力してください。')
  if (
    r.local !== undefined &&
    (!object(r.local) ||
      !validUUID(r.local.uuid) ||
      Object.keys(r.local).length !== 1 ||
      op !== 'insert' ||
      b !== 'merge' ||
      h.id != null)
  )
    return invalid('未登録行の local.uuid を確認してください。')
}

export function checkShape(x: unknown, lines: number[] = []): asserts x is Ledger {
  checkValue(x)
  if (
    !object(x) ||
    typeof x.version !== 'string' ||
    !['rm-yaml/1', 'rm-yaml/2'].includes(x.version) ||
    !Array.isArray(x.records)
  )
    fail('FORMAT', 'rm-yaml/1 または rm-yaml/2 の台帳を選んでください。')
  x.records.forEach((r, i) => {
    const path = '/records/' + i
    checkEntry(r, path, lines[i] ?? i + 1)
    if (x.version === 'rm-yaml/2' && needsDraftId(r))
      fail('DRAFT', '未登録の業績には local.uuid が必要です。', path, lines[i] ?? i + 1)
    if (x.version === 'rm-yaml/1' && r.local)
      fail('DRAFT', '行の local.uuid は rm-yaml/2 専用です。', path, lines[i] ?? i + 1)
  })
  if (x.local !== undefined) checkLocal(x.local, x.version)
}

function checkLocal(local: unknown, version: string) {
  if (!object(local)) fail('LOCAL', 'local はマッピングで入力してください。', '/local')
  if (
    local.member_id !== undefined &&
    (typeof local.member_id !== 'string' || !/^R\d+$/.test(local.member_id))
  )
    fail('DESTINATION', '会員IDは半角の R と数字で入力してください。', '/local/member_id')
  if (
    local.base_sha256 !== undefined &&
    (typeof local.base_sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(local.base_sha256))
  )
    fail('BASE', '比較元の照合情報が壊れています。元の台帳を確認してください。', '/local/base_sha256')
  for (const k of ['grants', 'publications', 'draft_ids', 'sracc'])
    if (local[k] !== undefined && !object(local[k]))
      fail('LOCAL', 'マッピングで入力してください。', '/local/' + k)
  if (
    object(local.draft_ids) &&
    (version !== 'rm-yaml/1' ||
      Object.entries(local.draft_ids).some(
        ([k, id]) => !/^(0|[1-9]\d*)$/.test(k) || typeof id !== 'string' || !id,
      ))
  )
    fail('DRAFT', '旧版の行番号と仮IDを確認してください。', '/local/draft_ids')

  if (object(local.sracc)) checkTimeline(local.sracc)
  for (const [id, g] of Object.entries(local.grants ?? {})) {
    if (
      !object(g) ||
      typeof g.program !== 'string' ||
      typeof g.number !== 'string' ||
      !g.program.trim() ||
      !g.number.trim()
    )
      fail('GRANT', '制度名と助成番号を確認してください。', '/local/grants/' + id)
  }

  for (const [key, publication] of Object.entries(local.publications ?? {}))
    checkPublication(key, publication)
}

function checkTimeline(s: Data) {
  const bad = () =>
    fail('OPTIONS', '年表の設定，受賞の対応，略称の公開可否を確認してください。', '/local/sracc')
  if (
    s.lastYear !== undefined &&
    (!Number.isInteger(s.lastYear) || Number(s.lastYear) < 1 || Number(s.lastYear) > 9999)
  )
    fail('OPTIONS', '年表の最終年度は1から9999の整数です。', '/local/sracc/lastYear')
  if (
    s.startMonth !== undefined &&
    (!Number.isInteger(s.startMonth) || Number(s.startMonth) < 1 || Number(s.startMonth) > 12)
  )
    return bad()
  if (
    (s.language !== undefined && s.language !== 'ja' && s.language !== 'en') ||
    (s.splitPapers !== undefined && typeof s.splitPapers !== 'boolean') ||
    (s.firstAuthor !== undefined &&
      !['lead', 'none', 'lead-or-corresponding'].includes(String(s.firstAuthor)))
  )
    return bad()
  if (
    s.awards !== undefined &&
    (!object(s.awards) || Object.values(s.awards).some((k) => typeof k !== 'string'))
  )
    return bad()
  if (
    s.shortLabels !== undefined &&
    (!object(s.shortLabels) ||
      Object.values(s.shortLabels).some(
        (v) => !object(v) || typeof v.label !== 'string' || typeof v.public !== 'boolean',
      ))
  )
    return bad()
}

function checkPublication(key: string, p: unknown) {
  const bad = () =>
    fail(
      'PUBLICATION',
      '文献の設定または照合記録の形式を確認してください。',
      '/local/publications/' + key,
      null,
      key,
    )
  if (!object(p)) return bad()
  for (const k of ['funds', 'editors', 'literal_authors'])
    if (p[k] !== undefined && (!Array.isArray(p[k]) || p[k].some((v) => typeof v !== 'string'))) return bad()
  for (const k of [
    'citekey',
    'entry_type',
    'container',
    'status',
    'acknowledgement',
    'preprint',
    'article_number',
  ])
    if (p[k] !== undefined && typeof p[k] !== 'string') return bad()
  if (p.crossref !== undefined) checkAudit(p.crossref, bad)
}

function checkAudit(a: unknown, bad: () => never) {
  if (
    !object(a) ||
    a.version !== 1 ||
    !Number.isSafeInteger(a.checks) ||
    Number(a.checks) < 0 ||
    !object(a.reviews) ||
    !Array.isArray(a.history) ||
    !a.history.every(
      (e) =>
        object(e) && typeof e.at === 'string' && typeof e.action === 'string' && typeof e.field === 'string',
    )
  )
    return bad()
  if (
    a.last !== undefined &&
    (!object(a.last) || typeof a.last.doi !== 'string' || !object(a.last.metadata) || !object(a.last.results))
  )
    return bad()
  // The prototype omitted current on an edit before the first successful check.
  if (
    !Object.values(a.reviews).every(object) ||
    !object(a.local) ||
    (!object(a.current) && (a.last !== undefined || a.current !== undefined))
  )
    return bad()
}
