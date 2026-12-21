import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync, existsSync, rmSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
import { saveArtifact } from '../../scripts/artifacts.mjs'

const cwd = mkdtempSync(join(tmpdir(), 'yaml2rmap-test-'))
const run = (bin, args) => execFileSync(bin, args, { cwd, encoding: 'utf8', maxBuffer: 6e6 })
const file = (path) => readFileSync(join(cwd, path), 'utf8')
const save = (path, s) => writeFileSync(join(cwd, path), s)
const fixture = (name) => resolve('tests/fixtures', name)
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm'
const [packed] = JSON.parse(
  execFileSync(npm, ['pack', '--json', '--pack-destination', cwd], { encoding: 'utf8' }),
)
const allowed =
  /^(?:package\.json|README\.md|LICENSE\.md|NOTICE\.md|docs\/[a-z-]+\.md|dist\/(?:[a-zA-Z0-9_/-]+(?:\.d\.ts|\.js)|yaml2rmap\.html|THIRD-PARTY\.txt))$/
for (const f of packed.files) assert.match(f.path, allowed, '予期しないファイル ' + f.path)
const install = (s) => run(npm, ['install', '--ignore-scripts', '--no-fund', '--no-audit', s])
save('package.json', JSON.stringify({ private: true, type: 'module' }))
const tarball = join(cwd, packed.filename)
install(tarball)
const manifest = JSON.parse(file('node_modules/yaml2rmap/package.json'))
assert.equal(manifest.license, 'CC-BY-NC-4.0')
assert.equal(manifest.repository.url, 'git+https://github.com/taishi-n/yaml2rmap.git')
for (const name of ['LICENSE.md', 'NOTICE.md']) {
  assert.equal(file('node_modules/yaml2rmap/' + name), readFileSync(name, 'utf8'))
}
const bin = join(cwd, 'node_modules/.bin/yaml2rmap')
const cli = (...args) => run(bin, args)
function failure(status, ...args) {
  const p = spawnSync(bin, [...args, '--json'], { cwd, encoding: 'utf8' })
  assert.equal(p.status, status, p.stderr)
  const diagnostics = p.stderr
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line))
  const error = diagnostics.findLast((d) => d.severity === 'error')
  assert.ok(error, p.stderr)
  return error
}
assert.equal(existsSync(join(cwd, 'node_modules/sracc-taishi')), false)
assert.match(cli('--help'), /終了コード/)
assert.match(cli('export', '--help'), /sracc/)
cli('gui', '-o', 'copy.html')
assert.equal(file('copy.html'), readFileSync('dist/yaml2rmap.html', 'utf8'))
assert.ok(file('copy.html').includes(file('node_modules/yaml2rmap/LICENSE.md')))
assert.ok(existsSync(cli('gui', '--path').trim()))
const moduleTest = (code) => run(process.execPath, ['--input-type=module', '-e', code])
moduleTest(
  "import assert from 'node:assert/strict';const api=await import('yaml2rmap');assert.equal(api.parseResearchmap('').records.length,0);await import('yaml2rmap/sracc')",
)
const orig = fixture('example.json'),
  ledger = fixture('example.yaml'),
  demo = fixture('crossref-demo.json'),
  paper = 'published_papers/10007'
cli('import', orig)
const before = file('ledger.yaml')
assert.equal(statSync(join(cwd, 'ledger.yaml')).mode & 0o077, 0)
cli('validate')
assert.equal(failure(3, 'import', orig).code, 'EXISTS')
cli('import', orig, '--force')
assert.equal(file('ledger.yaml'), before)
assert.equal(failure(2, 'export', 'researchmap').code, 'USAGE')
assert.equal(failure(1, 'validate', 'missing.yaml').code, 'IO')
save('bad.yaml', before.replace('referee: true', "referee: 'false'"))
const error = failure(3, 'migrate', 'bad.yaml', '--force', '-o', 'ledger.yaml')
assert.equal(error.id, paper)
assert.ok(error.path.includes('referee') && error.line > 0)
assert.equal(file('ledger.yaml'), before)
cli('migrate', '--dry-run')
assert.equal(existsSync(join(cwd, 'migrated.yaml')), false)
assert.equal(failure(3, 'migrate', '--force', '-o', 'ledger.yaml').code, 'ORIGINAL')
cli('export', 'researchmap', '--archive', '-o', 'archive.json')
const rows = (s) =>
  s
    .trim()
    .split('\n')
    .map((v) => JSON.parse(v))
assert.deepEqual(rows(file('archive.json')), rows(readFileSync(orig, 'utf8')))
assert.equal(cli('export', 'researchmap', '--diff', '--base', orig), '')
// The archive APIs also accept pipes. Check the installed executable end to end.
const piped = execFileSync(bin, ['import', '-', '-o', '-'], {
  cwd,
  input: readFileSync(orig),
  encoding: 'utf8',
})
assert.equal(piped, before)
assert.deepEqual(
  rows(
    execFileSync(bin, ['export', 'researchmap', '-', '--archive'], { cwd, input: piped, encoding: 'utf8' }),
  ),
  rows(readFileSync(orig, 'utf8')),
)
save('other.json', readFileSync(demo, 'utf8').replace('10.0000/example', '10.0000/another'))
const offline = failure(4, 'check', 'crossref', ledger, '--published', '--offline', 'other.json')
assert.equal(offline.code, 'OFFLINE')
assert.equal(offline.line, 63)
assert.equal(offline.path, '/records/7/merge/identifiers/doi')
assert.equal(existsSync(join(cwd, 'checked.yaml')), false)
cli('check', 'crossref', ledger, '--published', '--offline', demo, '-o', 'checked.yaml')
assert.match(cli('review', 'checked.yaml', '--pending'), /title/)
const differences = JSON.parse(cli('review', 'checked.yaml', '--pending', '--field', 'title', '--values'))
assert.equal(differences[0].local, 'Online source separation')
assert.equal(differences[0].crossref, 'Online source separation with microphone arrays')
const edited = readFileSync(fixture('review-example.yaml'), 'utf8').replace(
  'Online source separation',
  'Changed by editor',
)
save('external.yaml', edited)
const pending = JSON.parse(cli('review', 'external.yaml', '--pending', '--json'))
assert.deepEqual(pending, [
  { key: paper, field: 'title', state: '再確認' },
  { key: paper, field: 'container', state: '要確認' },
])
assert.equal(JSON.parse(cli('summary', 'external.yaml')).pending, pending.length)
cli('review', 'checked.yaml', '--key', paper, '--field', 'title', '--accept', '--note', '理由の例')
assert.doesNotMatch(cli('review', 'reviewed.yaml', '--pending'), /title/)
cli('review', 'reviewed.yaml', '--key', paper, '--field', 'title', '--undo', '-o', 'undo.yaml')
assert.match(cli('review', 'undo.yaml', '--pending'), /title/)
const events = JSON.parse(cli('review', 'undo.yaml', '--history', '--key', paper))
assert.equal(events.at(-1).action, 'undo')
assert.equal(events.at(-2).note, '理由の例')
cli('export', 'biblatex', 'checked.yaml', '--grant', 'JP00X00000', '--keywords', '-o', 'papers.bib')
assert.equal(file('papers.bib'), readFileSync(fixture('example.bib'), 'utf8'))
cli(
  'publication',
  ledger,
  '--key',
  paper,
  '--entry-type',
  'incollection',
  '--editor',
  '見本 花子',
  'E. Example',
  '-o',
  'chapter.yaml',
)
const chapter = cli('export', 'biblatex', 'chapter.yaml', '--key', paper, '-o', '-')
assert.match(chapter, /@incollection\{Sample2025/)
assert.match(chapter, /editor = \{\{見本 花子\} and E\. Example\}/)
assert.equal(cli('export', 'researchmap', 'chapter.yaml', '--diff', '--base', orig), '')
const duplicate = failure(
  3,
  'grant',
  'add',
  ledger,
  '--id',
  'extra',
  '--program',
  ' JSPS KAKENHI ',
  '--number',
  '００x０００００',
)
assert.equal(duplicate.code, 'DUPLICATE_GRANT')
assert.equal(duplicate.path, '/local/grants/demo1')
assert.equal(existsSync(join(cwd, 'funded.yaml')), false)
cli('grant', 'add', '--program', 'JST ACT-X', '--number', 'JPMJXX0001', '--id', 'act')
cli('publication', 'funded.yaml', '--key', paper, '--funds', 'act', '--status', 'published')
assert.match(cli('grant', 'list', 'edited.yaml', '--key', paper), /JPMJXX0001/)
assert.equal(JSON.parse(cli('summary', 'edited.yaml')).grants.act, 1)
const disclosed = before.replace(/(type: 'published_papers'[^]*?display: )'closed'/, "$1'disclosed'")
save('public.yaml', disclosed)
cli('export', 'sracc', 'public.yaml')
assert.equal(rows(file('timeline.jsonl')).length, 1)
assert.doesNotMatch(file('timeline.jsonl'), /R000000001|見本|花子|10\.0000/)
assert.equal(failure(3, 'timeline', 'public.yaml').code, 'PEER')
const changes = JSON.parse(cli('export', 'researchmap', 'public.yaml', '--diff', '--base', orig))
assert.deepEqual(changes, {
  update: { type: 'published_papers', id: '10007' },
  doc: { display: 'disclosed' },
})
save(
  'consumer.ts',
  `import {parseResearchmap, type Bodies, type Ledger} from 'yaml2rmap'
import {renderTimeline} from 'yaml2rmap/sracc'
const ledger: Ledger = parseResearchmap('')
const p: Bodies['published_papers'] = {referee:true}
void p
void renderTimeline(ledger)
`,
)
run(process.execPath, [
  resolve('node_modules/typescript/bin/tsc'),
  '--target',
  'es2023',
  '--module',
  'nodenext',
  '--strict',
  '--noEmit',
  'consumer.ts',
])
install('sracc-taishi@0.1.0')
moduleTest("const sracc=await import('yaml2rmap/sracc'); if(!sracc.renderTimeline) process.exit(1)")
cli('timeline', 'public.yaml', '--last-year', '2026', '--language', 'ja')
assert.match(file('timeline.html'), /Online source separation/)
assert.doesNotMatch(file('timeline.html'), /JPMJ|花子|R000000001|cdn\.jsdelivr/)
const emptyChart = spawnSync(
  bin,
  ['timeline', 'public.yaml', '--last-year', '2023', '--json', '-o', 'empty.html'],
  { cwd, encoding: 'utf8' },
)
assert.equal(emptyChart.status, 3)
const omitted = rows(emptyChart.stderr)
assert.ok(
  omitted.some(
    ({ info, message }) =>
      info?.key === paper && info.reason === 'after-last-year' && message.includes('最終年度より後'),
  ),
)
assert.equal(omitted.at(-1).code, 'EMPTY')
assert.equal(existsSync(join(cwd, 'empty.html')), false)
saveArtifact(tarball)
rmSync(cwd, { recursive: true })
console.log(
  '配布試験に合格',
  packed.filename,
  packed.files.length + ' ファイル，任意依存なし／あり，型，ESM，CLI，単一HTML',
)
