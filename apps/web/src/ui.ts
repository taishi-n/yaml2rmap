import {
  dict,
  fields,
  header,
  isBlocked,
  keyOf,
  LedgerError,
  localized,
  object,
  str,
  type Diagnostic,
  type Entry,
  type Field,
} from '../../../index.js'
export function describeDiagnostic(d: Diagnostic) {
  return [d.line ? d.line + '行目' : '', d.id, d.path, d.message].filter(Boolean).join(' ')
}
export function describeError(e: unknown) {
  if (e instanceof LedgerError) return e.diagnostics.map(describeDiagnostic).join('\n')
  if (e instanceof Error && /[ぁ-ん一-龥]/.test(e.message)) return e.message
  return '処理できませんでした。UTF-8 のファイルを選び、形式と内容を確認してください。'
}
export function title(r: Entry) {
  const t = header(r)?.type ?? '',
    b = dict(r.merge ?? r.doc ?? r.force ?? r.similar_merge)
  if (t === 'researchers')
    return (
      [b.family_name, b.given_name]
        .map((v) => localized(v, 'ja'))
        .join(' ')
        .trim() || '基本情報'
    )
  const k = fields[t]?.requiredNew[0] ?? ''
  return localized(b[k], 'ja') || str(b[k]) || (!r.local && keyOf(r)) || '新しい業績'
}
export const labels: Record<string, string> = {
  ja: '日本語',
  en: '英語',
  'ja-Kana': 'カナ',
  name: '氏名',
  disclosed: '公開',
  closed: '非公開',
  researchers_only: '研究者のみ公開',
  display: '公開範囲',
  referee: '査読',
  volume: '巻',
  number: '号',
  identifiers: '識別子',
  paper_title: '論文タイトル',
  publication_date: '出版年月日',
  authors: '著者',
  publication_name: '掲載誌名',
  doi: 'DOI',
  dataset: '添付情報',
  major_achievement: '主要な業績',
  access_rights_date: '公開予定日',
}
export const fieldName = (k: string, s: Field) => labels[k] || s.title || k
export function iconLabel(text: string) {
  return { title: text, 'aria-label': text }
}
export function canEdit(key: string, spec?: Field): boolean {
  if (!spec || isBlocked(key, spec)) return false
  const children = (spec.items ?? spec).properties
  return !children || Object.entries(children).some(([k, s]) => canEdit(k, s))
}
export function initial(s: Field): unknown {
  if (s.items) return [initial(s.items)]
  if (s.properties) {
    if (s.properties.ja) return { ja: initial(s.properties.ja) }
    if (s.properties.name) return { name: '' }
    return {}
  }
  return ''
}
export function show(v: unknown): string {
  if (object(v))
    return Object.entries(v)
      .map(([k, item]) => k + '　' + show(item))
      .join(' ／ ')
  if (Array.isArray(v)) return v.map(show).join(' ／ ')
  return v == null ? '—' : String(v)
}
