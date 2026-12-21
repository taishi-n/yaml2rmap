import { expect, it, vi } from 'vitest'
import { checkCrossref, fetchCrossref, readLedger } from '../../index.js'
import { fixture, paper, demo, now } from '../fixtures.js'
const x = () => readLedger(fixture('review-example.yaml'))
const ok = () => Response.json({ status: 'ok', message: demo })
it('照合失敗時にコメントと空行を含む元の YAML の行番号と対象を示す', async () => {
  const y = readLedger('# 確認用\n\n' + fixture('example.yaml'))
  const r = await checkCrossref(y, { key: paper, responses: [] })
  expect(r.diagnostics).toEqual([
    expect.objectContaining({
      code: 'OFFLINE',
      id: paper,
      path: '/records/7/merge/identifiers/doi',
      line: 65,
    }),
  ])
})
it('同一 DOI の失敗を再利用しても文献ごとに対象行を示す', async () => {
  const y = readLedger(fixture('example.yaml'))
  y.records.push({ ...y.records[7]!, insert: { type: 'published_papers', id: '2' } })
  y.local!.publications!['published_papers/2'] = { status: 'published' }
  const fetch = vi.fn().mockResolvedValueOnce(new Response(null, { status: 404 }))
  const r = await checkCrossref(y, { published: true, fetch })
  expect(fetch).toHaveBeenCalledTimes(1)
  expect(r.diagnostics).toEqual([
    expect.objectContaining({ id: paper, line: 63, path: '/records/7/merge/identifiers/doi' }),
    expect.objectContaining({
      id: 'published_papers/2',
      line: 22,
      path: '/records/21/merge/identifiers/doi',
    }),
  ])
})
it('明示した文献のみを照会し，429 と Retry-After を扱う', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 429, headers: { 'retry-after': '3' } }))
    .mockResolvedValueOnce(ok())
  const wait = vi.fn()
  const r = await checkCrossref(x(), { fetch, wait, clock: now, key: paper })
  expect(r.success).toBe(1)
  expect(fetch).toHaveBeenCalledWith(
    'https://api.crossref.org/works/10.0000%2Fexample',
    expect.objectContaining({ credentials: 'omit' }),
  )
  expect(wait.mock.calls[0]![0]).toBe(3000)
})
it('一括の重複照会と未指定の出版状況', async () => {
  const y = x(),
    fetch = vi.fn().mockResolvedValueOnce(ok())
  for (const id of ['1', '2', '3'])
    y.records.push({ ...y.records[7]!, insert: { type: 'published_papers', id } })
  y.local!.publications!['published_papers/1'] = { status: 'published' }
  y.local!.publications!['published_papers/2'] = { status: 'unpublished' }
  const r = await checkCrossref(y, { fetch, published: true })
  expect(fetch).toHaveBeenCalledTimes(1)
  expect(r.success).toBe(2)
})
it('404，DOI違い，オフライン失敗，中断の際は前回の記録を保持', async () => {
  const y = x(),
    fetch = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(Response.json({ message: { DOI: '10.0000/other' } }))
  for (const o of [{}, {}, { responses: [] }, { signal: AbortSignal.abort() }]) {
    const r = await checkCrossref(y, { key: paper, fetch, ...o })
    expect(r.ledger).toEqual(y)
    expect(r.diagnostics.length).toBe(1)
  }
  expect((await checkCrossref(y, { fetch, key: paper, responses: [{ message: demo }] })).success).toBe(1)
  expect(fetch).toHaveBeenCalledTimes(2)
})
it('タイムアウト', async () => {
  const fetch: typeof globalThis.fetch = async (_, opts) =>
    new Promise((_, reject) => opts?.signal?.addEventListener('abort', () => reject(opts.signal?.reason)))
  await expect(fetchCrossref('10.0000/example', { fetch, timeoutMs: 5, retries: 0 })).rejects.toThrow(
    'タイムアウト',
  )
})
