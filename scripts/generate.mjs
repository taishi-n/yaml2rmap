import { readFileSync, writeFileSync } from 'node:fs'
import Ajv from 'ajv/dist/2020.js'
import standalone from 'ajv/dist/standalone/index.js'
import { build } from 'esbuild'

const fields = JSON.parse(readFileSync('schemas/fields.json', 'utf8'))
const dest = 'packages/formats/src/generated/'
const check = process.argv.includes('--check')
function emit(file, value) {
  if (check) {
    if (readFileSync(file, 'utf8') !== value) throw Error(file + ' を npm run generate で更新してください')
  } else writeFileSync(file, value)
}
const ajv = new Ajv({
  strict: true,
  ownProperties: true,
  inlineRefs: false,
  code: { source: true, esm: true, optimize: 1 },
})
ajv.addKeyword('x-options')
const exported = {}
// Share identical leaf and nested validation rules across all 62 body schemas.
// Display annotations belong in the dictionary, not in each compiled function.
const shared = new Map()
function intern(schema) {
  const node = { ...schema }
  delete node.title
  delete node.readOnly
  delete node['x-options']
  if (node.properties)
    node.properties = Object.fromEntries(Object.entries(node.properties).map(([k, v]) => [k, intern(v)]))
  if (node.items) node.items = intern(node.items)
  if (node.anyOf) node.anyOf = node.anyOf.map(intern)
  const key = JSON.stringify(node)
  if (!shared.has(key)) {
    const id = 'part_' + shared.size
    ajv.addSchema(node, id)
    shared.set(key, id)
  }
  return { $ref: shared.get(key) }
}
// Section 1.1 of the API specification separates the account from basic profile data.
const deny = [
  'password',
  'previous_password',
  'role',
  'permalink',
  'login_id',
  'email',
  'mobile_email',
  'other_email',
  'receive_email',
  'receive_mobile_email',
  'receive_other_email',
  'gender',
  'display_gender',
  'birth_date',
  'nationality',
  'timezone',
  'language',
  'custom_items',
  'dataset',
]
const display = fields.published_papers.properties.display.enum
function schema(input, write, key = '') {
  const { type, properties, items, write: rules, ...meta } = input
  const result = { ...meta }
  if (Array.isArray(type)) result.anyOf = type.map((t) => ({ type: t }))
  else result.type = type
  if (properties) {
    result.properties = Object.fromEntries(
      Object.entries(properties)
        .filter(([k, s]) => !write || (!s.readOnly && !deny.includes(k)))
        .map(([k, s]) => [k, schema(s, write, k)]),
    )
    if (write) result.additionalProperties = false
  }
  if (items) result.items = schema(items, write)
  if (write) {
    if (result.type === 'string') result.minLength = 1
    if (result.type === 'array') result.minItems = 1
    if (result.type === 'object') result.minProperties = 1
    if (result['x-options']) {
      const target = result.items ?? result
      target.enum = Object.keys(result['x-options'])
    }
    if (key === 'display' || (key.startsWith('display_') && result.type === 'string')) result.enum = display
    Object.assign(result, rules)
  } else {
    // Archive nulls and empty strings without coercion.
    if (result.enum) result.enum = [...result.enum, '']
    return { anyOf: [result, { type: 'null' }] }
  }
  return result
}
function tsType(s) {
  if (s.enum) return s.enum.map((x) => JSON.stringify(x)).join(' | ')
  if (s.items) return 'Array<' + tsType(s.items) + '>'
  if (s.properties)
    return (
      '{' +
      Object.entries(s.properties)
        .map(([n, v]) => JSON.stringify(n) + '?:' + tsType(v) + ' | null')
        .join(';') +
      '}'
    )
  if (Array.isArray(s.type)) return s.type.join(' | ')
  return s.type === 'object' ? 'Record<string,unknown>' : s.type
}
const types = Object.entries(fields)
  .map(([k, v]) => k + ': ' + tsType(v))
  .join('\n')
emit(
  dest + 'bodies.ts',
  '// Generated from schemas/fields.json\nexport interface Bodies {\n' + types + '\n}\n',
)
const textId = { type: 'string', minLength: 1 }
const id = { anyOf: [textId, { type: 'integer', minimum: 0, maximum: Number.MAX_SAFE_INTEGER }] }
for (const mode of ['records', 'new', 'update']) {
  const write = mode !== 'records',
    create = mode === 'new'
  const defs = {},
    branches = []
  for (const [t, s] of Object.entries(fields)) {
    if (create && t === 'researchers') continue
    const body = schema({ type: 'object', properties: s.properties }, write)
    const b = write ? body : body.anyOf[0]
    if (create) b.required = s.requiredNew
    defs[t] = b
    const name = mode + '_' + t
    exported[name] = intern(b).$ref
    const ref = { $ref: '#/$defs/' + t }
    const ops = write ? [create ? 'insert' : 'update'] : ['insert', 'update', 'delete']
    for (const op of ops) {
      const selector = create ? 'user_id' : 'id'
      const h = {
        type: 'object',
        properties: { type: { const: t }, [selector]: create ? textId : id },
        required: write || op !== 'insert' ? ['type', selector] : ['type'],
        additionalProperties: !write,
      }
      // Select a single body validator after inspecting the operation and type.
      const bodies =
        op === 'insert'
          ? create
            ? ['merge']
            : ['merge', 'force', 'similar_merge']
          : op === 'update'
            ? ['doc']
            : []
      const properties = { [op]: h, ...Object.fromEntries(bodies.map((k) => [k, ref])) }
      if (!write)
        for (const key of ['merge', 'force', 'similar_merge', 'doc'])
          if (!bodies.includes(key)) properties[key] = false
      branches.push({
        if: {
          type: 'object',
          required: [op],
          properties: { [op]: { type: 'object', properties: { type: { const: t } }, required: ['type'] } },
        },
        then: {
          type: 'object',
          properties,
          additionalProperties: !write,
          required: [op, ...(write ? bodies : [])],
          ...(bodies.length && !write
            ? { oneOf: bodies.map((k) => ({ type: 'object', properties: { [k]: true }, required: [k] })) }
            : {}),
        },
      })
    }
  }
  const ops = write ? [create ? 'insert' : 'update'] : ['insert', 'update', 'delete']
  const items = {
    type: 'object',
    properties: Object.fromEntries(
      ops.map((k) => [
        k,
        {
          type: 'object',
          properties: { type: write ? { enum: Object.keys(defs) } : textId },
          required: ['type'],
        },
      ]),
    ),
    oneOf: ops.map((k) => ({ type: 'object', properties: { [k]: true }, required: [k] })),
    allOf: branches,
  }
  const root = {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    $defs: defs,
    type: 'object',
    properties: {
      version: { enum: ['rm-yaml/1', 'rm-yaml/2'] },
      records: { type: 'array', items },
      ...(!write ? { local: { type: 'object' } } : {}),
    },
    required: ['version', 'records'],
    additionalProperties: !write,
  }
  ajv.compile(root)
  emit('schemas/' + mode + '.schema.json', JSON.stringify(root, null, 2) + '\n')
}
const code = standalone(ajv, exported)
const built = await build({
  stdin: { contents: code, resolveDir: process.cwd() },
  platform: 'browser',
  bundle: true,
  minify: true,
  format: 'esm',
  write: false,
  target: 'es2022',
})
emit(dest + 'validators.js', built.outputFiles[0].text)
emit(
  dest + 'validators.d.ts',
  Object.keys(exported)
    .map((n) => 'export declare const ' + n + ':import("ajv").ValidateFunction')
    .join('\n') + '\n',
)
emit(dest + 'blocked.ts', 'export const blockedKeys: readonly string[] = ' + JSON.stringify(deny) + '\n')
