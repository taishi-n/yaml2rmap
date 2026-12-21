import { randomUUID } from 'node:crypto'
import { link, open, readFile, rename, stat, unlink } from 'node:fs/promises'
import { dirname, resolve, join } from 'node:path'
import { fail } from '../../../packages/core/src/model.js'

export async function read(path: string) {
  let buffer: Uint8Array
  if (path === '-') {
    const data: Buffer[] = []
    for await (const part of process.stdin) data.push(part)
    buffer = Buffer.concat(data)
  } else buffer = await readFile(path)
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer)
  } catch {
    return fail('UTF8', 'UTF-8で保存したファイルを指定してください。')
  }
}
export async function output(path: string, data: string, force: boolean, protect: string[] = []) {
  if (path === '-') {
    process.stdout.write(data)
    return
  }
  const old = await stat(path).catch(() => null)
  for (const input of protect) {
    if (input === '-') continue
    const origin = await stat(input).catch(() => null)
    if (
      resolve(input) === resolve(path) ||
      (old && origin && old.ino === origin.ino && old.dev === origin.dev)
    )
      fail('ORIGINAL', '原本とは別の出力名を指定してください。')
  }
  if (old && !force) fail('EXISTS', '保存先が存在します。別名を指定するか --force を使ってください。')
  const tmp = join(dirname(path), '.yaml2rmap-' + randomUUID() + '.tmp')
  const handle = await open(tmp, 'wx', 0o600)
  try {
    try {
      await handle.writeFile(data, 'utf8')
      await handle.sync()
    } finally {
      await handle.close()
    }
    if (force) await rename(tmp, path)
    else await link(tmp, path)
  } finally {
    await unlink(tmp).catch(() => {})
  }
}
