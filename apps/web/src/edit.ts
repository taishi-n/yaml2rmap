import { dict, list, object, type Data } from '../../../index.js'

// Record indices instead of matching names. Two authors can have the same
// name, and a single edit can change every name as well as their order.
const positions = new WeakMap<unknown[], number[]>()

export function previousItems(rows: unknown[], saved: unknown) {
  const before = list(saved)
  return positions.get(rows)?.map((i) => before[i]) ?? before
}

export function editItem(rows: unknown[], i: number, value: unknown) {
  const next = rows.slice()
  next[i] = value
  const order = positions.get(rows)
  if (order) positions.set(next, i < order.length ? order : [...order, -1])
  return next
}

export function moveItem(rows: unknown[], saved: unknown, i: number, j: number) {
  const next = rows.slice()
  const count = list(saved).length
  const order = positions.get(rows)?.slice() ?? rows.map((_, i) => (i < count ? i : -1))
  for (const a of [next, order]) [a[i], a[j]] = [a[j], a[i]]
  positions.set(next, order)
  return next
}

type Moves = Map<unknown[], number[]>
function resolve(value: unknown, saved: unknown, draft: boolean, moves?: Moves): unknown {
  if (value === saved && !draft) return saved
  // Older drafts included empty strings for all required fields, e.g. paper_title.ja.
  if (typeof value === 'string' && !value.trim()) return draft && saved === '' ? undefined : saved
  if (Array.isArray(value)) {
    const previous = previousItems(value, saved)
    const order = positions.get(value)
    const resolved = value.map((v, i) => resolve(v, previous[i], draft, moves))
    const rows = resolved.filter((v) => v !== undefined)
    if (order && rows.length)
      moves?.set(
        rows,
        order.filter((_, i) => resolved[i] !== undefined),
      )
    return rows.length ? rows : saved
  }
  if (object(value)) {
    const fields = editedFields(value, dict(saved), draft, moves)
    return Object.keys(fields).length ? fields : saved
  }
  return value
}

// Empty inputs mean "leave unchanged". A newly opened blank input has no saved value.
export function editedFields(form: Data, saved: Data, draft = false, moves?: Moves): Data {
  const fields: Data = {}
  for (const [key, value] of Object.entries(form)) {
    const next = resolve(value, saved[key], draft, moves)
    if (next !== undefined) fields[key] = next
  }
  return fields
}
