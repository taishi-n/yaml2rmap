import { expect, it } from 'vitest'
import {
  acknowledgementDraft,
  acknowledgementStatus,
  exportBibLaTeX,
  grantNumber,
  grantFromProject,
  prepareGrant,
  forGrant,
  readLedger,
  bibTypes,
} from '../../index.js'
import { fixture, paper } from '../fixtures.js'
const ledger = () => readLedger(fixture('review-example.yaml'))
it('管理IDを優先し，番号だけで検索したときは一意な助成を選ぶ', () => {
  const x = ledger()
  x.local!.grants = {
    demo1: { program: '第一制度', number: 'demo2' },
    demo2: { program: '第二制度', number: 'second' },
  }
  x.local!.publications!['misc/10008'] = { funds: ['demo1'] }
  expect(forGrant(x, 'demo1')).toHaveLength(2)
  expect(forGrant(x, 'demo2').map((w) => w.key)).toEqual([paper])
  expect(forGrant(x, 'second').map((w) => w.key)).toEqual([paper])
  x.local!.grants.other = { program: '第三制度', number: 'second' }
  expect(() => forGrant(x, 'second')).toThrow('管理ID')
})
it('旧台帳の異なる管理IDで番号が同じときは文案とキーワードに1回だけ出力する', () => {
  const x = ledger()
  const grants = x.local!.grants!
  grants.demo2 = { program: 'JSPS KAKENHI', number: '00X00000' }
  expect(exportBibLaTeX(x, { keywords: true, key: paper }).text).toContain('keywords = {JP00X00000}')
  const draft = acknowledgementDraft(Object.values(grants))
  expect(draft.ja.match(/JP00X00000/g)).toHaveLength(1)
  expect(draft.en.match(/JP00X00000/g)).toHaveLength(1)
  expect(x.local!.publications![paper]?.funds).toEqual(['demo1', 'demo2'])
})
it('助成で抽出した英文は従来の見本と一致', () => {
  const x = ledger()
  expect(exportBibLaTeX(x, { grant: 'JP00X00000', keywords: true }).text).toBe(fixture('example.bib'))
  const bib = exportBibLaTeX(x)
  expect(bib.count).toBe(3)
  expect(bib.text).not.toMatch(/確認例|Grant Number|JP00/)
  expect(exportBibLaTeX(x, { publicOnly: true }).count).toBe(0)
  x.records[7]!.merge!.display = 'disclosed'
  expect(exportBibLaTeX(x, { publicOnly: true }).count).toBe(1)
})
it('和英混在，略語，著者，団体，特別な記号，記事番号と識別子', () => {
  const x = ledger(),
    p = x.local!.publications![paper]!
  Object.assign(x.records[7]!.merge!, {
    paper_title: { ja: 'AuxIVAによるBSS #1 & 2_3 $4% {例} \\~^', en: 'English' },
    authors: { ja: [{ name: '見本 花子' }, { name: 'Acoustics Group' }, { name: 'M. Doe' }] },
    identifiers: {
      doi: ['10.0000/example'],
      isbn: ['978-0-306-40615-7'],
      issn: ['0317-8471'],
      arxiv_id: ['2401.12345'],
    },
  })
  p.article_number = 'e102'
  const bib = exportBibLaTeX(x, { key: paper, language: 'ja' }).text
  for (const str of [
    '{{AuxIVAによるBSS \\#1 \\& 2\\_3 \\$4\\% \\{例\\} \\textbackslash{}\\textasciitilde{}\\textasciicircum{}}}',
    '{{見本 花子} and {Acoustics Group} and M. Doe}',
    'eid = {e102}',
    'isbn = {978-0-306-40615-7}',
    'note = {ISSN 0317-8471}',
    'eprint = {2401.12345}',
  ])
    expect(bib).toContain(str)
  for (const type of bibTypes) {
    p.entry_type = type
    expect(exportBibLaTeX(x, { key: paper }).text).toContain('@' + type + '{Sample2025')
  }
  x.local!.publications!['misc/10008'] = { citekey: 'Sample2025' }
  expect(() => exportBibLaTeX(x)).toThrow('引用キー')
})
it('BibLaTeX は不正な識別子を警告して除外し，台帳と他の項目を維持する', () => {
  const x = ledger()
  const ids = { isbn: ['978-0-123'], issn: ['1234-5678'], doi: ['10.0000/example'] }
  x.records[7]!.merge!.identifiers = structuredClone(ids)
  const out = exportBibLaTeX(x, { key: paper })
  expect(out.warnings).toEqual([expect.stringContaining('ISBN'), expect.stringContaining('ISSN')])
  expect(out.text).toContain('doi = {10.0000/example}')
  expect(out.text).not.toMatch(/978-0-123|1234-5678/)
  expect(x.records[7]!.merge!.identifiers).toEqual(ids)
})
it('論文では eISSN の先頭を使い，書籍用の項目は注記に残す', () => {
  const x = ledger()
  x.local!.publications![paper]!.entry_type = 'article'
  Object.assign(x.records[7]!.merge!, {
    publisher: { en: 'A&B' },
    identifiers: { isbn: ['9780306406157'], e_issn: ['0317-8471 / 1092-003X'] },
  })
  const out = exportBibLaTeX(x, { key: paper })
  expect(out.text).toContain('issn = {0317-8471}')
  expect(out.text).toContain('note = {Publisher A\\&B, ISBN 9780306406157}')
  expect(out.warnings).toContainEqual(expect.stringContaining('複数'))
})
it('書籍の一章には編者を明示し，未入力の場合は警告する', () => {
  const x = ledger()
  const p = x.local!.publications![paper]!
  p.entry_type = 'incollection'
  const missing = exportBibLaTeX(x, { key: paper })
  expect(missing.warnings).toContainEqual(expect.stringContaining('編者'))
  p.editors = ['見本 花子', 'E. Example', 'A & B Group']
  const out = exportBibLaTeX(x, { key: paper })
  expect(out.text).toContain('editor = {{見本 花子} and E. Example and {A \\& B Group}}')
  expect(out.warnings).toEqual([])
  p.entry_type = 'report'
  expect(exportBibLaTeX(x, { key: paper }).text).toContain(
    'note = {Editors 見本 花子, E. Example, A \\& B Group}',
  )
})
it('登録時は制度と正規化した番号を照合し，転記元の番号と課題 ID を維持する', () => {
  const grants = { first: { program: ' JSPS KAKENHI ', number: '00x00000' } }
  const next = { program: 'JSPS KAKENHI', number: 'ＪＰ００Ｘ０００００' }
  expect(() => prepareGrant(grants, next)).toThrow('同じ助成')
  const project = { program: ' JSPS KAKENHI ', number: '00x00001', grant_number: '00x00001', project_id: '2' }
  expect(prepareGrant(grants, project)).toEqual({ ...project, program: 'JSPS KAKENHI', number: 'JP00X00001' })
  expect(project.number).toBe('00x00001')
  expect(prepareGrant(grants, { ...next, program: 'MEXT KAKENHI' }).number).toBe('JP00X00000')
})
it('助成の多対多と原文，和英の文案，課題IDと番号', () => {
  const x = ledger(),
    grants = Object.values(x.local!.grants!)
  x.local!.publications!['misc/10008'] = { funds: ['demo1'] }
  expect(forGrant(x, 'demo1')).toHaveLength(2)
  expect(forGrant(x, 'demo2')).toHaveLength(1)
  expect(acknowledgementStatus(grants[0]!)).toBe('未確認')
  const text = x.local!.publications![paper]!.acknowledgement
  expect(acknowledgementStatus(grants[0]!, text)).toBe('記載あり')
  expect(acknowledgementStatus(grants[1]!, text)).toBe('番号を確認')
  expect(acknowledgementDraft(grants).en).toContain('JST CREST, Japan, Grant Number JPMJXX0000')
  expect(grantNumber({ program: 'JSPS KAKENHI', number: '00x00000' })).toBe('JP00X00000')
  const p = x.records[14]!
  p.merge!.identifiers = { grant_number: ['00001'], national_grant_number: ['JPMJXX0000'] }
  p.merge!.system_name = { ja: 'さきがけ' }
  const g = grantFromProject(p)
  expect(g).toEqual({
    project_id: '10014',
    grant_number: '00001',
    national_grant_number: 'JPMJXX0000',
    number: 'JPMJXX0000',
    program: 'JST PRESTO',
  })
  expect(acknowledgementDraft([g]).ja).toContain('さきがけ')
})
