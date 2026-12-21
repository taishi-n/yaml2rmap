import { migrateLedger, parseResearchmap, readLedger, writeLedger, type Ledger } from '../../../index.js'

export interface LedgerSource {
  name: string
  ledger: Ledger
}

export interface LedgerDocument {
  ledger: Ledger
  base: Ledger | null
  filename?: string
  modified?: boolean
  sample?: boolean
  migration?: string
}

// JSONL is its own baseline. A new ledger of local drafts started with no records.
export function parseLedgerFile(filename: string, text: string): LedgerDocument {
  const yaml =
    /\.ya?ml$/i.test(filename) || (!text.trimStart().startsWith('{') && !/\.jsonl?$/i.test(filename))
  const original = yaml ? readLedger(text) : parseResearchmap(text)
  const r = migrateLedger(original)
  const legacy = yaml && r.mapping.length > 0
  const draftsOnly =
    yaml && !legacy && !original.local?.base_sha256 && original.records.every((row) => row.local)

  return {
    ledger: r.ledger,
    base: draftsOnly ? parseResearchmap('') : yaml ? null : original,
    filename: legacy ? 'migrated.yaml' : yaml ? filename : outputName('ledger'),
    modified: legacy || !yaml || writeLedger(r.ledger) !== text,
    migration: legacy
      ? `未登録行を ${r.from} から ${r.to} に移行します。旧ファイルの行順と対応を確認してください。\n助成 ${r.grants}件，関連 ${r.links}件，履歴 ${r.events}件\n${r.mapping.map((m) => m.from + ' → ' + m.to).join('\n')}\n別名で保存してください。`
      : '',
  }
}

const defaults = {
  ledger: 'ledger.yaml',
  changes: 'changes.json',
  archive: 'archive.json',
  bib: 'publications.bib',
  timeline: 'timeline.jsonl',
}
type Output = keyof typeof defaults

export function outputName(kind: Output, name = '') {
  const fallback = defaults[kind]
  const suffix = fallback.slice(fallback.lastIndexOf('.'))
  const text = name.trim().replace(/[. ]+$/, '')
  // Only replace known format suffixes. Dots in titles and dates belong to the name.
  const stem = text.replace(/\.(?:ya?ml|jsonl?|bib)$/i, '').trimEnd()
  if (!stem) return fallback
  const ext = text.slice(stem.length).toLowerCase()
  if (ext === suffix || (suffix === '.yaml' && ext === '.yml') || (suffix === '.json' && ext === '.jsonl'))
    return text
  return stem + suffix
}

export function download(kind: Output, name: string, content: string) {
  const type = kind === 'ledger' ? 'application/yaml' : 'text/plain'
  const url = URL.createObjectURL(new Blob([content], { type: type + ';charset=utf-8' }))
  const link = document.createElement('a')
  link.download = outputName(kind, name)
  link.href = url
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
  return link.download
}
export async function fileText(file: File) {
  return new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())
}
export function pick(event: Event) {
  const input = event.target as HTMLInputElement
  const f = input.files?.[0]
  input.value = ''
  return f
}
