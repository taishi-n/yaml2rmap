import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { saveArtifact, webArchive } from './artifacts.mjs'
import { makeSample, samplePaper, sampleResponse } from '../apps/web/src/sample.ts'
import { recordCheck, reviewDifference, serializeResearchmap, writeLedger } from '../dist/index.js'

const cwd = mkdtempSync(join(tmpdir(), 'yaml2rmap-zip-'))
const zip = join(cwd, webArchive)
const { base, ledger } = makeSample(recordCheck)
const reviewed = reviewDifference(ledger, samplePaper, 'title', {
  note: '会議で発表したときの短い題名を台帳に残す',
  clock: () => new Date('2026-11-30T10:15:00Z'),
})
function example(name, text) {
  const file = join(cwd, name)
  writeFileSync(file, text)
  return file
}
const files = [
  'dist/yaml2rmap.html',
  'docs/quickstart.md',
  example('example.json', serializeResearchmap(base)),
  example('example.yaml', writeLedger(ledger)),
  example('crossref-demo.json', JSON.stringify(sampleResponse, null, 2) + '\n'),
  example('review-example.yaml', writeLedger(reviewed)),
  'LICENSE.md',
  'NOTICE.md',
]
execFileSync('zip', ['-X', '-j', '-q', zip, ...files])
const listing = execFileSync('unzip', ['-Z1', zip], { encoding: 'utf8' }).trim().split('\n')
assert.deepEqual(
  listing,
  files.map((f) => f.split('/').pop()),
)
for (const [i, f] of files.entries())
  assert.deepEqual(execFileSync('unzip', ['-p', zip, listing[i]], { maxBuffer: 10000000 }), readFileSync(f))
saveArtifact(zip)
rmSync(cwd, { recursive: true })
console.log('配布 ZIP の全ファイルを照合しました。')
