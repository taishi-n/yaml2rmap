import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { bibTypes, readLedger, exportBibLaTeX } from '../../dist/index.js'

const cwd = mkdtempSync(join(tmpdir(), 'yaml2rmap-tex-'))
const run = (exe, args) =>
  execFileSync(exe, args, {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, TEXMFVAR: cwd, TEXMFCACHE: cwd },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
const work = readLedger(readFileSync('tests/fixtures/example.yaml', 'utf8'))
const paper = work.records[7]
const english = exportBibLaTeX(work, { key: 'published_papers/10007', keywords: true }).text
work.local.publications['published_papers/10007'].citekey = 'Japanese'
Object.assign(paper.merge, {
  published_paper_type: 'scientific_journal',
  paper_title: { ja: 'AuxIVAによるBSS と音響信号 #1 & 2_3' },
  authors: { ja: [{ name: '見本 花子' }, { name: '音響研究会' }] },
  publication_name: { ja: '日本語の見本誌' },
})
const japanese = exportBibLaTeX(work, { key: 'published_papers/10007', language: 'ja' }).text
// A dense record exposes fields unsupported by some standard BibLaTeX entry types.
Object.assign(paper.merge, {
  publisher: { en: 'A & B Press' },
  volume: '13',
  number: '2',
  total_page: '123',
  identifiers: { isbn: ['978-0-306-40615-7'], issn: ['0317-8471'], doi: ['10.0000/example'] },
})
const entries = bibTypes.map((type) => {
  Object.assign(work.local.publications['published_papers/10007'], {
    citekey: 'Test-' + type,
    entry_type: type,
    editors: type === 'incollection' ? ['山田 編子', 'E. Example'] : [],
    article_number: 'e102',
  })
  return exportBibLaTeX(work, { key: 'published_papers/10007' }).text
})
writeFileSync(join(cwd, 'papers.bib'), [english, japanese, ...entries].join('\n'))
writeFileSync(
  join(cwd, 'example.tex'),
  String.raw`\documentclass{article}
\usepackage{luatexja}
\usepackage[backend=biber,sorting=none]{biblatex}
\addbibresource{papers.bib}
\begin{document}
\nocite{*}\printbibliography
\end{document}
`,
)
const typeset = () =>
  run('lualatex', ['-no-shell-escape', '-interaction=nonstopmode', '-halt-on-error', 'example.tex'])
try {
  let biber = 'biber'
  if (process.platform === 'darwin') {
    try {
      run(biber, ['--version'])
    } catch {
      // A universal Biber can fail to unpack itself with Apple's lipo. Use a temporary native slice.
      const installed = run('/usr/bin/which', ['biber']).trim()
      biber = join(cwd, 'biber')
      run('/usr/bin/lipo', [
        installed,
        '-thin',
        process.arch === 'arm64' ? 'arm64' : 'x86_64',
        '-output',
        biber,
      ])
    }
  }
  typeset()
  const model = run(biber, ['--validate-datamodel', 'example'])
  assert.doesNotMatch(model, /WARN|ERROR/)
  typeset()
  typeset()
  const log = readFileSync(join(cwd, 'example.log'), 'utf8')
  assert.doesNotMatch(log, /Missing character|undefined references|Empty bibliography|Please \(re\)run Biber/)
  const pdf = run('pdftotext', ['example.pdf', '-']).replace(/\s/g, '')
  for (const phrase of ['Online', 'AuxIVAによるBSS', '見本花子', '音響研究会', '山田編子'])
    assert.ok(pdf.includes(phrase), phrase)
  console.log('和英2件と全' + entries.length + '種の Biber 検証，LuaLaTeX 組版，PDF テキスト照合に合格')
} catch (e) {
  console.error('組版の作業先', cwd)
  throw e
}
rmSync(cwd, { recursive: true })
