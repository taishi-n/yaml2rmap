import { reconcileLedger } from '../../core/src/history.js'
import { parseTree, type ParseError, type Node as JsonNode } from 'jsonc-parser'
import {
  Document,
  isMap,
  isNode,
  isScalar,
  isSeq,
  isAlias,
  LineCounter,
  parseDocument,
  visit,
  type Node,
} from 'yaml'
import { sha256 } from '@noble/hashes/sha2.js'
import { bytesToHex } from '@noble/hashes/utils.js'
import { checkEntry, checkShape, unsafeKey } from './shape.js'
import {
  equal,
  fail,
  keyOf,
  needsDraftId,
  object,
  sources,
  stable,
  type Clock,
  type Entry,
  type Ledger,
} from '../../core/src/model.js'

// Compare decimal significands and scales, including underflow and rounded exponent notation.
function decimal(text: string) {
  const match = /^([+-]?)(\d*)(?:\.(\d*))?(?:e([+-]?\d+))?$/i.exec(text)
  if (!match) return null
  const digits = (match[2]! + (match[3] ?? '')).replace(/^0+/, '')
  if (!digits) return '0'
  const mantissa = digits.replace(/0+$/, '')
  return [
    match[1] === '-' ? '-' : '',
    mantissa,
    Number(match[4] ?? 0) - (match[3]?.length ?? 0) + digits.length - mantissa.length,
  ].join('/')
}
function checkNumber(text: string, n: number, line: number) {
  if (
    !Number.isFinite(n) ||
    Math.abs(n) > Number.MAX_SAFE_INTEGER ||
    /^[+-]?0\d/.test(text) ||
    decimal(text) !== decimal(String(n))
  )
    fail('PRECISION', '数値の精度や先頭のゼロを保てません。引用符で囲んでください。', '', line)
}
export function readJson(text: string, line = 1): unknown {
  const errors: ParseError[] = []
  const tree = parseTree(text, errors, { disallowComments: true, allowTrailingComma: false })
  if (!tree || errors.length) fail('JSON', 'JSONの文法と改行位置を確認してください。', '', line)
  function inspect(n: JsonNode, depth: number) {
    if (depth > 100) fail('DEPTH', '入れ子が深すぎます。', '', line)
    if (n.type === 'object') {
      const seen = new Set<string>()
      for (const pair of n.children ?? []) {
        const key = pair.children![0]!.value as string
        if (seen.has(key) || unsafeKey(key))
          fail('KEY', '重複したキーまたは安全に扱えないキーがあります。', '', line)
        seen.add(key)
      }
    }
    if (n.type === 'number') checkNumber(text.slice(n.offset, n.offset + n.length), n.value, line)
    for (const child of n.children ?? []) inspect(child, depth + 1)
  }
  inspect(tree, 0)
  // JSON.parse creates plain objects; getNodeValue would use null prototypes.
  return JSON.parse(text)
}
export function fingerprint(x: Ledger) {
  const rows = x.records.map((r) => JSON.stringify(stable(r))).sort()
  return bytesToHex(sha256(new TextEncoder().encode(JSON.stringify(rows))))
}
export function parseResearchmap(text: string): Ledger {
  const records: Entry[] = [],
    lines: number[] = []
  text
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .forEach((s, i) => {
      if (!s.trim()) return
      const r = readJson(s, i + 1)
      checkEntry(r, '/records/' + records.length, i + 1)
      if (r.local) fail('LOCAL', '一括JSONには行の local を含められません。', '', i + 1)
      records.push(r)
      lines.push(i + 1)
    })
  const x: Ledger = { version: 'rm-yaml/1', records }
  if (records.length && records.every((r) => r.insert?.id !== undefined && r.merge))
    x.local = { base_sha256: fingerprint(x) }
  sources.set(x, { lines })
  return x
}
export function serializeResearchmap(x: Ledger): string {
  checkShape(x)
  return x.records.map(({ local: _private, ...r }) => JSON.stringify(r) + '\n').join('')
}
function documentFor(text: string) {
  const counter = new LineCounter()
  const doc = parseDocument(text, {
    version: '1.2',
    uniqueKeys: true,
    lineCounter: counter,
    prettyErrors: false,
  })
  const problem = doc.errors[0] ?? doc.warnings[0]
  if (problem)
    fail(
      'YAML',
      problem.code === 'DUPLICATE_KEY'
        ? 'YAMLのキーが重複しています。'
        : 'YAMLの書式，インデント，タグを確認してください。',
      '',
      counter.linePos(problem.pos[0]).line,
    )
  if (doc.directives.yaml.version !== '1.2') fail('YAML', 'YAML 1.2 を使用してください。')
  visit(doc, (_, n, path) => {
    const line = isNode(n) && n.range ? counter.linePos(n.range[0]).line : 1
    if (path.length > 200 || isAlias(n) || (isNode(n) && n.tag))
      fail('YAML', 'タグ，エイリアス，深すぎる入れ子は使えません。', '', line)
    if (
      isMap(n) &&
      n.items.some((p) => !isScalar(p.key) || typeof p.key.value !== 'string' || unsafeKey(p.key.value))
    )
      fail('KEY', 'キーは文字列で指定してください。数字のキーには引用符が必要です。', '', line)
    if (isScalar(n) && typeof n.value === 'number') checkNumber(n.source ?? String(n.value), n.value, line)
  })
  const rows = doc.get('records', true)
  const lines = isSeq(rows)
    ? rows.items.map((n) => (isNode(n) && n.range ? counter.linePos(n.range[0]).line : 1))
    : []
  const x: unknown = doc.toJS({ maxAliasCount: 0 })
  checkShape(x, lines)
  return { doc, x, lines }
}
export function readLedger(text: string, clock?: Clock): Ledger {
  const { x, lines } = documentFor(text)
  sources.set(x, { yaml: text, lines })
  return reconcileLedger(x, undefined, clock)
}
// Reserve unchanged items before pairing edited items in occurrence order.
// Each YAML node, including its comments, may be claimed only once.
function itemPositions(old: unknown[], value: unknown[], recordKeys?: string[]) {
  const positions = value.map(() => -1)
  const used = new Set<number>()
  function match(before: string[], after: string[], keepPosition = false) {
    if (keepPosition) {
      // An edit can make two items equal. Keep unchanged occurrences in place.
      after.forEach((key, i) => {
        if (before[i] === key) {
          positions[i] = i
          used.add(i)
        }
      })
    }
    const available = new Map<string, number[]>()
    for (let i = before.length - 1; i >= 0; i--) {
      if (used.has(i)) continue
      const key = before[i]!
      const group = available.get(key) ?? []
      group.push(i)
      available.set(key, group)
    }
    after.forEach((key, i) => {
      if (positions[i] !== -1) return
      const j = available.get(key)?.pop()
      if (j === undefined) return
      positions[i] = j
      used.add(j)
    })
  }
  const signature = (v: unknown) => JSON.stringify(stable(v))
  if (recordKeys) {
    const next = (value as Entry[]).map((r) => operationKey(r, keyOf(r)))
    if (new Set(recordKeys).size !== recordKeys.length)
      match(
        old.map((v, i) => recordKeys[i] + signature(v)),
        value.map((v, i) => next[i] + signature(v)),
        true,
      )
    match(recordKeys, next)
  } else {
    match(old.map(signature), value.map(signature), true)
    let j = 0
    for (let i = 0; i < positions.length; i++) {
      if (positions[i] !== -1) continue
      while (used.has(j)) j++
      if (j === old.length) break
      positions[i] = j++
    }
  }
  return positions
}
function operationKey(r: Entry, key: string) {
  const action = ['merge', 'doc', 'force', 'similar_merge'].find((k) => Object.hasOwn(r, k)) ?? 'delete'
  return action + '/' + key
}

type ItemOrder = ReadonlyMap<unknown[], number[]>
function syncNode(doc: Document, n: unknown, old: unknown, value: unknown, order: ItemOrder): Node {
  if (isNode(n) && equal(old, value)) return n
  if (isMap(n) && object(old) && object(value)) {
    for (const k of Object.keys(old)) if (!Object.hasOwn(value, k)) n.delete(k)
    for (const [k, v] of Object.entries(value)) n.set(k, syncNode(doc, n.get(k, true), old[k], v, order))
    return n
  }
  if (isSeq(n) && Array.isArray(old) && Array.isArray(value)) {
    const positions = order.get(value) ?? itemPositions(old, value)
    n.items = value.map((item, i) => {
      const j = positions[i]!
      return syncNode(doc, n.items[j], old[j], item, order)
    })
    return n
  }
  const next = doc.createNode(value, { aliasDuplicateObjects: false })
  if (isNode(n)) {
    next.comment = n.comment ?? null
    next.commentBefore = n.commentBefore ?? null
  }
  return next
}
function checkedSource(doc: Document, x: Ledger) {
  const yaml = doc.toString({ lineWidth: 0, defaultStringType: 'QUOTE_SINGLE', defaultKeyType: 'PLAIN' })
  const { x: parsed, lines } = documentFor(yaml)
  if (!equal(parsed, x)) fail('ROUNDTRIP', '出力した台帳を再読込した結果が異なるため，保存を中止しました。')
  return { yaml, lines }
}

// The editor knows which indices were moved. Apply that information before
// cloning the ledger, while the edited sequences are still identifiable.
export function keepItemOrder(before: Ledger, after: Ledger, moves: ItemOrder) {
  if (!sources.get(before)?.yaml || !moves.size) return
  const doc: Document = documentFor(writeLedger(before)).doc
  doc.contents = syncNode(doc, doc.contents, before, after, moves)
  sources.set(after, checkedSource(doc, after))
}

export function writeLedger(x: Ledger): string {
  checkShape(x)
  const source = sources.get(x)
  const text = source?.yaml
  let doc: Document
  if (text) {
    const parsed = documentFor(text)
    if (equal(parsed.x, x)) return text
    doc = parsed.doc
    const moved = new Map<string, string>()
    for (const [to, from] of source.originalKeys ?? []) moved.set(from, to)
    const recordKeys = parsed.x.records.map((r, i) => {
      let key = keyOf(r)
      if (needsDraftId(r) && source.originalKeys)
        key = r.insert!.type + '/draft-' + (parsed.x.local?.draft_ids?.[i] ?? i)
      return operationKey(r, moved.get(key) ?? key)
    })
    // Rename key nodes in place so that comments on both keys and values travel with them.
    if (moved.size) {
      for (const path of [
        ['local', 'publications'],
        ['local', 'sracc', 'awards'],
        ['local', 'sracc', 'shortLabels'],
      ]) {
        const map = doc.getIn(path, true)
        if (!isMap(map)) continue
        for (const { key } of map.items) {
          if (isScalar(key) && typeof key.value === 'string') key.value = moved.get(key.value) ?? key.value
        }
      }
    }
    const previous = moved.size ? doc.toJS({ maxAliasCount: 0 }) : parsed.x
    const order = new Map([[x.records, itemPositions(previous.records, x.records, recordKeys)]])
    doc.contents = syncNode(doc, doc.contents, previous, x, order)
  } else doc = new Document(x, { aliasDuplicateObjects: false })
  return checkedSource(doc, x).yaml
}
