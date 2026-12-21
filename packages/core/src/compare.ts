import {
  dict,
  dois,
  fail,
  list,
  localized,
  normalizeDoi,
  object,
  stable,
  str,
  strings,
  validDoi,
  workAt,
  type Data,
  type Ledger,
  type Pair,
  type Work,
} from './model.js'
import { grantNumber, selectedGrants } from './grants.js'

const dates = ['issued', 'published', 'published-online', 'published-print']
const yearOf = (v: unknown) => list(list(dict(v)['date-parts'])[0])[0]
const clean = (v: string) =>
  v
    .normalize('NFKC')
    .toLowerCase()
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/[^\p{L}\p{N}]/gu, '')
const normalizeAward = (v: string) => clean(v).replace(/^jp(?=[0-9a-z]{8}$)/, '')
const variants = (v: unknown) => [str(dict(v).en), str(dict(v).ja)].filter(Boolean)
const equivalent = (s: string, t: string) => !!clean(s) && clean(s) === clean(t)
const unique = (a: string[]) => [...new Set(a)].sort()
const asName = (v: unknown, reverse = false) => {
  const a = dict(v)
  const parts = reverse ? [a.family, a.given] : [a.given, a.family]
  return str(a.name) || parts.filter(Boolean).join(' ')
}
function stringArray(v: unknown): v is string[] {
  return Array.isArray(v) && v.every((i) => typeof i === 'string')
}

// Accept a saved REST envelope or a work object. Retain only comparison inputs.
export function reference(response: unknown): Data {
  const bad = (): never => fail('RESPONSE', 'Crossref の応答形式を確認してください。')
  if (!object(response)) return bad()
  if (response.status !== undefined && response.status !== 'ok') return bad()
  const m = 'message' in response ? response.message : response
  if (!object(m) || !validDoi(normalizeDoi(str(m.DOI)))) return bad()
  const r: Data = { DOI: normalizeDoi(str(m.DOI)) }
  for (const k of ['title', 'container-title']) {
    if (m[k] == null) continue
    if (!stringArray(m[k])) return bad()
    if (m[k].length) r[k] = [m[k][0]]
  }
  for (const k of ['volume', 'issue', 'page', 'article-number']) {
    if (m[k] == null) continue
    if (typeof m[k] !== 'string' && typeof m[k] !== 'number') return bad()
    r[k] = String(m[k])
  }
  for (const k of dates) {
    if (m[k] == null) continue
    const y = yearOf(m[k])
    if (!/^\d{4}$/.test(String(y))) return bad()
    r[k] = { 'date-parts': [[y]] }
  }
  if (m.author != null) {
    if (!Array.isArray(m.author)) return bad()
    r.author = m.author.map((a) => {
      if (!object(a) || ['name', 'family', 'given'].some((k) => a[k] != null && typeof a[k] !== 'string'))
        return bad()
      return stable({ name: a.name, family: a.family, given: a.given })
    })
  }
  if (m.funder != null) {
    if (!Array.isArray(m.funder)) return bad()
    r.funder = m.funder
      .map((f) => {
        if (
          !object(f) ||
          (f.award != null && !stringArray(f.award)) ||
          (f.name != null && typeof f.name !== 'string')
        )
          return bad()
        return { name: str(f.name), award: unique(strings(f.award)) }
      })
      .sort((a, b) =>
        JSON.stringify(a) < JSON.stringify(b) ? -1 : JSON.stringify(a) > JSON.stringify(b) ? 1 : 0,
      )
  }
  return r
}
export function inputs(x: Ledger, w: Work): Data {
  const b = w.body
  const pages = w.meta.article_number || b.article_number || b.rep_page || [b.starting_page, b.ending_page]
  const a: Data = {
    doi: dois(b),
    title: b.paper_title ?? b.book_title ?? {},
    authors: b.authors,
    year: str(b.publication_date).slice(0, 4) || undefined,
    container: b.publication_name,
    volume: b.volume,
    issue: b.number,
    pages,
  }
  for (const { key, grant } of selectedGrants(x, w)) a['grant:' + key] = [grant.program, grantNumber(grant)]
  return stable(a) as Data
}
export function compareWork(x: Ledger, w: Work, remote: Data) {
  const local = inputs(x, w),
    pairs: Record<string, Pair> = {}
  function add(
    k: string,
    label: string,
    left: string,
    right: string,
    value: unknown,
    ok = equivalent(left, right),
  ) {
    const missing = !left.trim() || !right.trim()
    pairs[k] = {
      label,
      left: left || '—',
      right: right || '—',
      local: local[k] ?? null,
      remote: value ?? null,
      status: missing ? '照合できず' : ok ? '一致' : '要確認',
    }
  }
  const doi = str(remote.DOI)
  add(
    'doi',
    'DOI',
    strings(local.doi).join(' / '),
    doi,
    doi,
    strings(local.doi).length === 1 && strings(local.doi)[0] === doi,
  )
  function title(k: string, label: string, field: string) {
    const value = strings(remote[field])[0]
    const match = variants(local[k]).find((v) => equivalent(v, value ?? ''))
    add(k, label, match ?? localized(local[k]), value ?? '', value, !!match)
  }
  title('title', '題名', 'title')
  const authors = dict(local.authors),
    rows = [list(authors.en), list(authors.ja)]
      .filter((a) => a.length)
      .map((a) => a.map((v) => str(dict(v).name)))
  const people = list(remote.author)
  const matched = rows.find(
    (names) =>
      names.length === people.length &&
      people.every((v, i) => [asName(v), asName(v, true)].some((name) => equivalent(names[i]!, name))),
  )
  const names = matched ?? rows[0] ?? [],
    full = people.map((p) => asName(p))
  add(
    'authors',
    '著者・順序',
    names.every(Boolean) ? names.join(' / ') : '',
    full.every(Boolean) ? full.join(' / ') : '',
    remote.author,
    !!matched,
  )
  const years = unique(
    dates
      .map((k) => yearOf(remote[k]))
      .filter(Boolean)
      .map(String),
  )
  add(
    'year',
    '出版年',
    str(local.year),
    years.join(' / '),
    years.join(' / '),
    years.includes(str(local.year)),
  )
  title('container', '掲載先', 'container-title')
  add('volume', '巻', str(local.volume), str(remote.volume), remote.volume)
  add('issue', '号', str(local.issue), str(remote.issue), remote.issue)
  const left = str(local.pages) || strings(local.pages).join('-')
  const pages = [str(remote.page), str(remote['article-number'])].filter(Boolean)
  const normalizePage = (s: string) =>
    s
      .normalize('NFKC')
      .toLowerCase()
      .replace(/\s/g, '')
      .replace(/[-‐‑–—]+/g, '-')
  const right = pages.find((v) => normalizePage(v) === normalizePage(left)) ?? pages[0] ?? ''
  add(
    'pages',
    '頁・記事番号',
    left,
    right,
    pages.length > 1 ? pages : right || null,
    normalizePage(left) === normalizePage(right),
  )
  const awards = unique(list(remote.funder).flatMap((f) => strings(dict(f).award)))
  for (const { key, grant } of selectedGrants(x, w)) {
    const n = grantNumber(grant)
    add(
      'grant:' + key,
      '助成番号 ' + grant.program,
      n,
      awards.join(' / '),
      awards,
      awards.some((a) => normalizeAward(a) === normalizeAward(n)),
    )
  }
  return pairs
}
export function comparePublication(x: Ledger, key: string, response: unknown) {
  return compareWork(x, workAt(x, key), reference(response))
}
