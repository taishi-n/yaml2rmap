import {
  dict,
  fail,
  header,
  needsDraftId,
  publicationTypes,
  publications,
  str,
  type Ledger,
} from '../../core/src/model.js'
import { pendingReviews } from '../../core/src/history.js'
import { acknowledgementStatus, selectedGrants } from '../../core/src/grants.js'
import { timelineFields } from './timeline.js'

// Count all ledger rows, including those excluded from the public timeline.
export function summarize(x: Ledger, startMonth = 4) {
  if (!Number.isInteger(startMonth) || startMonth < 1 || startMonth > 12)
    fail('MONTH', '年度開始月は1から12の整数です。')
  const types: Record<string, number> = {},
    years: Record<string, number> = {},
    grants: Record<string, number> = Object.fromEntries(Object.keys(x.local?.grants ?? {}).map((k) => [k, 0]))
  let undated = 0,
    unmigrated = 0,
    undetermined = 0,
    unverified = 0,
    unchecked = 0
  for (const r of x.records) {
    const type = header(r)!.type as keyof typeof timelineFields
    types[type] = (types[type] ?? 0) + 1
    if (needsDraftId(r) && publicationTypes.includes(type)) unmigrated++
    const date = timelineFields[type]?.date,
      b = dict(r.merge ?? r.doc ?? r.force ?? r.similar_merge)
    if (!date) {
      undated++
      continue
    }
    const d = [date]
      .flat()
      .map((k) => str(b[k]))
      .find(Boolean)
    if (!d) {
      undated++
      continue
    }
    const [y, m] = d.split('-').map(Number)
    if (!m && startMonth !== 1) {
      undetermined++
      continue
    }
    const year = y! - (m && m < startMonth ? 1 : 0)
    years[year] = (years[year] ?? 0) + 1
  }
  for (const w of publications(x, { skipLegacyDrafts: true })) {
    if (!w.meta.crossref?.last || w.meta.crossref.suspended) unchecked++
    for (const { key, grant } of selectedGrants(x, w)) {
      grants[key] = (grants[key] ?? 0) + 1
      if (acknowledgementStatus(grant, w.meta.acknowledgement) !== '記載あり') unverified++
    }
  }
  return {
    types,
    years,
    grants,
    undated,
    undetermined,
    unmigrated,
    unverified,
    unchecked,
    pending: pendingReviews(x).length,
  }
}
