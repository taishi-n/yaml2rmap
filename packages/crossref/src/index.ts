import {
  dois,
  fail,
  issue,
  LedgerError,
  normalizeDoi,
  publications,
  recordLine,
  validDoi,
  workAt,
  type Clock,
  type Data,
  type Diagnostic,
  type Ledger,
} from '../../core/src/model.js'
import { reference } from '../../core/src/compare.js'
import { beginChecks } from '../../core/src/history.js'

export interface ClientOptions {
  fetch?: typeof fetch
  signal?: AbortSignal
  timeoutMs?: number
  retries?: number
  wait?: (ms: number, signal?: AbortSignal) => Promise<void>
  clock?: Clock
}
function aborted(): never {
  return fail('ABORT', '照合を中断しました。')
}
function delay(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(new LedgerError([issue('ABORT', '照合を中断しました。')]))
    const stop = () => {
      clearTimeout(timer)
      reject(new LedgerError([issue('ABORT', '照合を中断しました。')]))
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', stop)
      resolve()
    }, ms)
    signal?.addEventListener('abort', stop, { once: true })
  })
}
function interval(response: Response) {
  const sec = /^([\d.]+)s$/.exec(response.headers.get('x-rate-limit-interval') ?? '')?.[1]
  const limit = Number(response.headers.get('x-rate-limit-limit'))
  return Math.max(250, sec && limit > 0 ? Math.ceil((1000 * Number(sec)) / limit) : 250)
}
async function request(doi: string, opts: ClientOptions) {
  if (!validDoi(doi)) fail('DOI', '有効なDOIを指定してください。')
  const fetcher = opts.fetch ?? globalThis.fetch,
    wait = opts.wait ?? delay
  const retries = opts.retries ?? 2
  for (let attempt = 0; ; attempt++) {
    if (opts.signal?.aborted) aborted()
    const timeout = AbortSignal.timeout(opts.timeoutMs ?? 15000)
    const signal = opts.signal ? AbortSignal.any([opts.signal, timeout]) : timeout
    let backoff = 1000 * 2 ** attempt
    try {
      const res = await fetcher('https://api.crossref.org/works/' + encodeURIComponent(doi), {
        signal,
        credentials: 'omit',
        redirect: 'error',
        referrerPolicy: 'no-referrer',
      })
      if (signal.aborted) throw signal.reason
      if (res.ok) {
        let json: unknown
        try {
          json = await res.json()
        } catch (e) {
          if (signal.aborted) throw e
          return fail('RESPONSE', '応答のJSONを読み取れません。')
        }
        if (signal.aborted) throw signal.reason
        const m = reference(json)
        if (m.DOI !== doi) fail('DOI', '要求したDOIと応答が一致しません。')
        return { m, spacing: interval(res) }
      }
      if (res.status === 404) fail('NOT_FOUND', 'Crossref にこのDOIは見つかりません。')
      if (res.status !== 429 && res.status < 500)
        fail('HTTP', 'Crossref から応答を取得できません。HTTP ' + res.status)
      const retry = res.headers.get('retry-after')
      if (retry) {
        const ms = /^\d+$/.test(retry)
          ? Number(retry) * 1000
          : Date.parse(retry) - (opts.clock?.() ?? new Date()).getTime()
        if (Number.isFinite(ms)) backoff = Math.max(ms, backoff)
      }
      if (attempt >= retries || backoff > 60000)
        fail(
          res.status === 429 ? 'RATE_LIMIT' : 'HTTP',
          'Crossref が混雑しています。時間を置いて再実行してください。',
        )
    } catch (err) {
      if (err instanceof LedgerError) throw err
      if (opts.signal?.aborted) aborted()
      if (attempt >= retries)
        fail(
          timeout.aborted ? 'TIMEOUT' : 'NETWORK',
          timeout.aborted
            ? 'Crossref の応答がタイムアウトしました。'
            : '通信に失敗しました。保存した応答JSONでも照合できます。',
        )
    }
    await wait(backoff, opts.signal)
  }
}
export async function fetchCrossref(doi: string, opts: ClientOptions = {}): Promise<Data> {
  return (await request(normalizeDoi(doi), opts)).m
}
export type CheckOptions = ClientOptions & {
  key?: string
  published?: boolean
  responses?: unknown[]
  progress?: (done: number, total: number) => void
}
export async function checkCrossref(x: Ledger, opts: CheckOptions) {
  if (!!opts.key === !!opts.published) fail('SCOPE', '文献1件または出版済み一括を明示してください。')
  const works = opts.key
    ? [workAt(x, opts.key)]
    : publications(x).filter((w) => w.meta.status === 'published' && dois(w.body).length === 1)
  if (!works.length) fail('SCOPE', '出版済みで単一のDOIを持つ文献がありません。')
  const cache = new Map<string, Data | Diagnostic>()
  for (const raw of opts.responses ?? []) {
    const m = reference(raw),
      doi = String(m.DOI)
    if (cache.has(doi)) fail('DUPLICATE', '同じDOIの応答が複数あります。')
    cache.set(doi, m)
  }
  const batch = beginChecks(x)
  let success = 0,
    spacing = 0
  const diagnostics: Diagnostic[] = []
  for (const [index, w] of works.entries()) {
    const ids = dois(w.body),
      doi = ids[0] ?? ''
    try {
      if (opts.signal?.aborted) aborted()
      if (ids.length !== 1 || !validDoi(doi) || w.meta.status === 'unpublished')
        fail('DOI', '未出版を除き，単一のDOIを持つ文献を選んでください。')
      if (!cache.has(doi)) {
        if (opts.responses !== undefined) fail('OFFLINE', 'この文献のDOIに一致する応答がありません。')
        if (spacing) await (opts.wait ?? delay)(spacing, opts.signal)
        spacing = 250
        const result = await request(doi, opts)
        cache.set(doi, result.m)
        spacing = result.spacing
      }
      const m = cache.get(doi)!
      if ('severity' in m) throw new LedgerError([m as Diagnostic])
      batch.record(w.key, m, {
        source: opts.responses ? 'file' : 'api',
        ...(opts.clock ? { clock: opts.clock } : {}),
      })
      success++
    } catch (err) {
      const d = err instanceof LedgerError ? err.diagnostics[0]! : issue('NETWORK', '照合に失敗しました。')
      if (doi && !cache.has(doi)) cache.set(doi, d)
      diagnostics.push({
        ...d,
        id: w.key,
        line: recordLine(x, w.index),
        path: d.path || '/records/' + w.index + '/merge/identifiers/doi',
      })
      if (d.code === 'ABORT' || d.code === 'RATE_LIMIT') break
    }
    opts.progress?.(index + 1, works.length)
  }
  return { ledger: success ? batch.ledger : x, success, diagnostics }
}
