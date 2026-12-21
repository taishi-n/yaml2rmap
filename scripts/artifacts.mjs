import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import manifest from '../package.json' with { type: 'json' }

export const webArchive = 'yaml2rmap-web.zip'
const archives = [webArchive, `${manifest.name}-${manifest.version}.tgz`]
const checksumFile = 'artifacts/SHA256SUMS'

// Rebuilding one archive must not silently approve changes to the other.
function checksums(name, bytes) {
  const previous = existsSync(checksumFile) ? readFileSync(checksumFile, 'utf8').split('\n') : []
  const digest = createHash('sha256').update(bytes).digest('hex')
  const lines = []
  for (const file of archives) {
    if (file === name) {
      lines.push(digest + '  ' + file)
      continue
    }
    const saved = previous.find((line) => /^[a-f0-9]{64} {2}(.+)$/.exec(line)?.[1] === file)
    if (saved && existsSync(join('artifacts', file))) lines.push(saved)
  }
  return lines.join('\n') + '\n'
}

// Only replace a distribution file after its caller has verified it.
export function saveArtifact(source) {
  const name = basename(source)
  if (!archives.includes(name)) throw new Error('予期しない配布ファイル名 ' + name)
  mkdirSync('artifacts', { recursive: true })
  const stage = mkdtempSync('artifacts/.stage-')
  try {
    const bytes = readFileSync(source)
    writeFileSync(join(stage, name), bytes)
    writeFileSync(join(stage, 'SHA256SUMS'), checksums(name, bytes))
    renameSync(join(stage, name), join('artifacts', name))
    renameSync(join(stage, 'SHA256SUMS'), checksumFile)
  } finally {
    rmSync(stage, { recursive: true })
  }
}
