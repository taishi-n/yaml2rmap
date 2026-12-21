// Include the check digit with weight 1. ISSN starts at 8 and ISBN-10 at 10.
function mod11(digits: string) {
  let sum = 0
  for (const [i, c] of [...digits].entries()) {
    const digit = c === 'X' || c === 'x' ? 10 : Number(c)
    sum += digit * (digits.length - i)
  }
  return sum % 11 === 0
}

export function splitIssns(value: string) {
  return value.trim().split(/\s*[,/|]\s*|\s+/)
}

export function validIssn(value: string) {
  return splitIssns(value).every((s) => /^\d{4}-?\d{3}[\dXx]$/.test(s) && mod11(s.replace('-', '')))
}

export function validIsbn(value: string) {
  const s = value.trim()
  // A space or a hyphen may separate groups, never lead, trail or repeat.
  if (!/^(?:\d[- ]?){9,12}[\dXx]$/.test(s)) return false
  const digits = s.replace(/[- ]/g, '')
  if (digits.length === 10) return mod11(digits)
  if (!/^97[89]\d{10}$/.test(digits)) return false
  let sum = 0
  for (const [i, c] of [...digits].entries()) sum += Number(c) * (i % 2 === 0 ? 1 : 3)
  return sum % 10 === 0
}
