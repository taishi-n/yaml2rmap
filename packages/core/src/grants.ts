import {
  dict,
  fail,
  identifier,
  publications,
  strings,
  type Ledger,
  type Work,
  type Grant,
  type Entry,
} from './model.js'

export const programs = ['JSPS KAKENHI', 'MEXT KAKENHI', 'JST CREST', 'JST PRESTO', 'JST ACT-X']
export function grantNumber(g: Grant) {
  const program = g.program.trim()
  let n = g.number.trim()
  if (!n || !program) fail('GRANT', '制度名と助成番号を入力してください。')
  if (programs.includes(program)) {
    n = n.normalize('NFKC').toUpperCase()
    if (program.endsWith('KAKENHI') && !n.startsWith('JP')) n = 'JP' + n
    if (!/^JP[A-Z0-9]{8}$/.test(n)) fail('NUMBER', '体系的番号は JP と英数字8文字で入力してください。')
  }
  return n
}
export function prepareGrant(grants: Record<string, Grant>, input: Grant): Grant {
  const program = input.program.trim()
  const number = grantNumber(input)
  for (const [id, other] of Object.entries(grants)) {
    if (other.program.trim() === program && grantNumber(other) === number)
      fail('DUPLICATE_GRANT', '同じ助成を登録済みです。', '/local/grants/' + id)
  }
  return { ...input, program, number }
}
export function grantFromProject(r: Entry): Grant {
  if (r.insert?.type !== 'research_projects' || !r.merge) fail('PROJECT', '研究課題の行を選んでください。')
  const b = r.merge,
    ids = dict(b.identifiers),
    s = JSON.stringify([b.system_name, b.offer_organization, b.category])
  const program = /CREST/i.test(s)
    ? 'JST CREST'
    : /PRESTO|さきがけ/i.test(s)
      ? 'JST PRESTO'
      : /ACT-X/i.test(s)
        ? 'JST ACT-X'
        : /科研費|KAKENHI|科学研究費/i.test(s)
          ? /MEXT|文部科学省/i.test(s)
            ? 'MEXT KAKENHI'
            : 'JSPS KAKENHI'
          : ''
  const national = strings(ids.national_grant_number)[0],
    number = strings(ids.grant_number)[0],
    id = identifier(r.insert.id)
  return {
    program,
    number: national ?? number ?? '',
    ...(id ? { project_id: id } : {}),
    ...(national ? { national_grant_number: national } : {}),
    ...(number ? { grant_number: number } : {}),
  }
}
export function selectedGrants(x: Ledger, w: Work) {
  return (w.meta.funds ?? []).map((k) => {
    const grant = x.local?.grants?.[k]
    if (!grant || !Object.hasOwn(x.local?.grants ?? {}, k))
      fail('GRANT', '助成が見つかりません。', '/local/grants', null, w.key)
    return { key: k, grant }
  })
}
export function forGrant(x: Ledger, id: string) {
  const grants = x.local?.grants ?? {}
  let key = id
  if (!Object.hasOwn(grants, id)) {
    const matches = Object.keys(grants).filter((k) => grantNumber(grants[k]!) === id)
    if (matches.length !== 1) fail('GRANT', '助成を一意に特定できません。助成の管理IDを指定してください。')
    key = matches[0]!
  }
  return publications(x).filter((w) => w.meta.funds?.includes(key))
}
export function acknowledgementDraft(grants: Grant[]) {
  const groups = new Map<string, string[]>()
  for (const g of grants) {
    const program = g.program.trim()
    const ns = groups.get(program) ?? []
    const number = grantNumber(g)
    if (!ns.includes(number)) ns.push(number)
    groups.set(program, ns)
  }
  const ja: string[] = [],
    en: string[] = []
  for (const [program, nums] of groups) {
    const label = program.replace('KAKENHI', '科研費').replace('PRESTO', 'さきがけ')
    const many = nums.length > 1
    const ns = many ? nums.slice(0, -1).join(', ') + ' and ' + nums.at(-1) : nums[0]!
    const country = programs.includes(program) && program.startsWith('JST ') ? ', Japan,' : ''
    ja.push(`本研究は ${label} ${nums.join('、')} の助成を受けたものです。`)
    en.push(`This work was supported by ${program}${country} Grant Number${many ? 's' : ''} ${ns}.`)
  }
  return { ja: ja.join(''), en: en.join(' ') }
}
export function acknowledgementStatus(g: Grant, text?: string) {
  if (!text?.trim()) return '未確認'
  const n = grantNumber(g)
    .normalize('NFKC')
    .toUpperCase()
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp('(?:^|[^A-Z0-9])' + n + '(?![A-Z0-9])').test(text.normalize('NFKC').toUpperCase())
    ? '記載あり'
    : '番号を確認'
}
