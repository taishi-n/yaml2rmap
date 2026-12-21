import {
  bibTypes,
  checkPublicOwner,
  projectedId,
  dict,
  dois,
  fail,
  list,
  localized,
  publications,
  str,
  strings,
  validDoi,
  workAt,
  type BibType,
  type Language,
  type Ledger,
  type Work,
} from '../../core/src/model.js'
import { forGrant, grantNumber, selectedGrants } from '../../core/src/grants.js'
import { splitIssns, validIsbn, validIssn } from './identifiers.js'
import { assertValid } from './validation.js'

export interface BibOptions {
  language?: Language
  key?: string
  grant?: string
  keywords?: boolean
  publicOnly?: boolean
}
export function bibType(w: Work): BibType {
  if (w.meta.entry_type) {
    if (!bibTypes.includes(w.meta.entry_type))
      fail('BIB_TYPE', 'BibLaTeXの文献種別を確認してください。', '', null, w.key)
    return w.meta.entry_type
  }
  if (w.meta.preprint) return 'misc'
  if (w.type === 'books_etc') return w.body.book_type === 'report' ? 'report' : 'book'
  if (w.type === 'misc') return w.body.misc_type === 'technical_report' ? 'report' : 'misc'
  switch (w.body.published_paper_type) {
    case 'scientific_journal':
    case 'research_institution':
      return 'article'
    case 'international_conference_proceedings':
    case 'symposium':
    case 'research_society':
      return 'inproceedings'
    case 'in_book':
      return 'incollection'
    case 'master_thesis':
    case 'doctoral_thesis':
    case 'others':
      return 'thesis'
    default:
      return 'misc'
  }
}
const special: Record<string, string> = {
  '\\': '\\textbackslash{}',
  '~': '\\textasciitilde{}',
  '^': '\\textasciicircum{}',
}
const tex = (s: string) =>
  s
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[\\{}#$%&_~^]/g, (c) => special[c] ?? '\\' + c)
function bibName(name: string, literals?: string[]) {
  const literal =
    /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]|\band\b|\b(?:Consortium|Society|Group|Association|Institute|University|Team|Committee|Organization|Collaboration)\b/iu.test(
      name,
    ) || literals?.includes(name)
  return literal ? '{' + tex(name) + '}' : tex(name)
}
export function exportBibLaTeX(x: Ledger, opts: BibOptions = {}) {
  assertValid(x)
  if (opts.publicOnly) checkPublicOwner(x)
  const lang = opts.language ?? 'en'
  if (opts.key && opts.grant) fail('SCOPE', '文献または助成のどちらかを選択してください。')
  const works = opts.key ? [workAt(x, opts.key)] : opts.grant ? forGrant(x, opts.grant) : publications(x)
  const keys = new Set<string>(),
    warnings: string[] = []
  const entries = works
    .filter(
      (w) =>
        !opts.publicOnly ||
        (w.body.display === 'disclosed' &&
          w.meta.status === 'published' &&
          w.meta.preprint === undefined &&
          x.records[w.index]?.insert?.id != null &&
          !!projectedId(x.records[w.index]!)),
    )
    .map((w) => {
      const b = w.body,
        m = w.meta,
        type = bibType(w),
        ids = dict(b.identifiers)
      const key = m.citekey || 'rm-' + w.key.replace(/[_/]/g, '-')
      const stop = (message: string) => fail('BIB', message, '/local/publications', null, w.key)
      if (!/^[\w.:-]+$/.test(key) || keys.has(key)) stop('引用キーが不正または重複しています。')
      keys.add(key)
      const warn = (msg: string) => warnings.push(w.key + ' ' + msg)
      const f: Record<string, string> = {}
      const notes: string[] = []
      function put(k: string, s: unknown) {
        if (str(s).trim()) f[k] = tex(str(s))
      }
      // Preserve values without emitting fields forbidden by the standard BibLaTeX data model.
      function detail(k: string, value: unknown, label: string, supported: boolean) {
        if (supported) put(k, value)
        else if (str(value).trim()) notes.push(label + ' ' + str(value))
      }
      const title = localized(b.paper_title ?? b.book_title, lang)
      if (!title.trim()) stop('文献の題名を入力してください。')
      f.title = '{' + tex(title) + '}'
      const authors = dict(b.authors)
      const people = list(authors[lang]).length
        ? list(authors[lang])
        : list(authors[lang === 'en' ? 'ja' : 'en'])
      if (people.length)
        f.author = people
          .map((person) => {
            const name = str(dict(person).name).trim()
            if (!name) stop('著者名が空です。')
            return bibName(name, m.literal_authors)
          })
          .join(' and ')
      else warn('著者未入力')
      const editors = strings(m.editors)
      if (editors.length) {
        if (type === 'thesis' || type === 'report') notes.push('Editors ' + editors.join(', '))
        else f.editor = editors.map((name) => bibName(name.trim())).join(' and ')
      } else if (type === 'incollection') warn('編者未入力（editors）')
      put('date', b.publication_date)
      if (!f.date) warn('出版日未入力')
      const venue = m.container || localized(b.publication_name, lang)
      if (type === 'article') put('journaltitle', venue)
      if (type === 'incollection' || type === 'inproceedings') put('booktitle', venue)
      if (['article', 'incollection', 'inproceedings'].includes(type) && !venue) warn('掲載先未入力')
      if (type === 'misc') put('howpublished', venue)
      const publisher = localized(b.publisher, lang)
      const book = type === 'book' || type === 'incollection' || type === 'inproceedings'
      if (type === 'thesis' || type === 'report') {
        put('institution', publisher || venue)
        put(
          'type',
          b.published_paper_type === 'master_thesis'
            ? 'mathesis'
            : b.published_paper_type === 'doctoral_thesis'
              ? 'phdthesis'
              : type,
        )
        if (!f.institution) warn('機関未入力')
      } else detail('publisher', publisher, 'Publisher', book)
      detail('volume', b.volume, 'Vol.', book || type === 'article')
      detail('number', b.number, 'No.', book || type === 'article' || type === 'report')
      const pages = str(b.rep_page) || [b.starting_page, b.ending_page].filter(Boolean).join('--')
      detail('pages', pages.replace(/(\d)\s*[-–—]\s*(?=\d)/g, '$1--'), 'pp.', type !== 'misc')
      detail('eid', m.article_number || b.article_number, 'Article', type !== 'misc')
      detail('pagetotal', b.total_page, 'Total pages', ['book', 'report', 'thesis'].includes(type))
      const isbn = strings(ids.isbn)[0]
      if (isbn && !validIsbn(isbn)) warn('ISBN の形式またはチェックディジットが不正なため除外')
      else detail('isbn', isbn, 'ISBN', book)
      const print = strings(ids.issn)
      const serials = (print.length ? print : strings(ids.e_issn)).flatMap(splitIssns)
      if (serials.length > 1) warn('複数ISSNのうち先頭を使用')
      const issn = serials[0]
      if (issn !== undefined && !validIssn(issn)) warn('ISSN の形式またはチェックディジットが不正なため除外')
      else detail('issn', issn, 'ISSN', type === 'article')
      put('note', notes.join(', '))
      const doi = dois(b)
      if (doi.length > 1) warn('複数DOIのうち先頭を使用')
      if (doi[0]) {
        if (!validDoi(doi[0])) stop('DOIの形式を確認してください。')
        f.doi = doi[0]
      }
      const preprint = m.preprint || strings(ids.arxiv_id)[0]
      if (preprint) {
        if (!/^[\w./-]+$/.test(preprint)) stop('arXiv IDを確認してください。')
        f.eprint = preprint
        f.eprinttype = 'arxiv'
      }
      if (opts.keywords) {
        const numbers = new Set(selectedGrants(x, w).map(({ grant }) => grantNumber(grant)))
        if (numbers.size) f.keywords = [...numbers].map(tex).join(', ')
      }
      return (
        '@' +
        type +
        '{' +
        key +
        ',\n' +
        Object.entries(f)
          .map(([k, v]) => '  ' + k + ' = {' + v + '}')
          .join(',\n') +
        '\n}\n'
      )
    })
  return { text: entries.join('\n'), warnings, count: entries.length }
}
