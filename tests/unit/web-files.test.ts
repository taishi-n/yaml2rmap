import { expect, it } from 'vitest'
import { outputName, parseLedgerFile } from '../../apps/web/src/files.js'
import { buildChanges, writeLedger } from '../../index.js'
import { example, fixture, uuid } from '../fixtures.js'

it('出力先の名前が空でもそれぞれの形式に合う既定名を使う', () => {
  expect(outputName('ledger', '  ')).toBe('ledger.yaml')
  expect(outputName('changes', '')).toBe('changes.json')
  expect(outputName('archive', '　')).toBe('archive.json')
  expect(outputName('bib', '')).toBe('publications.bib')
  expect(outputName('timeline', '')).toBe('timeline.jsonl')
})

it('形式に合う拡張子を維持し，取り違えた拡張子を補正する', () => {
  expect(outputName('ledger', ' 台帳.YML ')).toBe('台帳.YML')
  expect(outputName('ledger', '台帳.JSONL')).toBe('台帳.yaml')
  expect(outputName('ledger', '台帳.2026.12')).toBe('台帳.2026.12.yaml')
  expect(outputName('changes', '差分.jsonl')).toBe('差分.jsonl')
  expect(outputName('archive', '原本.yml')).toBe('原本.json')
  expect(outputName('bib', 'list.yaml')).toBe('list.bib')
  expect(outputName('timeline', '年表')).toBe('年表.jsonl')
})

it('一括 JSONL の取込後も比較元は編集前の状態を保つ', () => {
  const doc = parseLedgerFile('original.jsonl', example)
  expect(doc).toMatchObject({ filename: 'ledger.yaml', modified: true })
  expect(buildChanges(doc.ledger, doc.base!).records).toEqual([])
  doc.ledger.records[7]!.merge!.referee = false
  expect(buildChanges(doc.ledger, doc.base!).records).toEqual([
    { update: { type: 'published_papers', id: '10007' }, doc: { referee: false } },
  ])
})

it('保存済みの台帳は元の名前と照合履歴を維持し，比較元は別に選ぶ', () => {
  const yaml = fixture('review-example.yaml')
  const doc = parseLedgerFile('checked.YML', yaml)
  expect(doc).toMatchObject({ filename: 'checked.YML', base: null, modified: false })
  expect(writeLedger(doc.ledger)).toBe(yaml)
})

it('旧台帳の未登録行は移行先を提示し，別の保存名を使う', () => {
  const yaml = `version: rm-yaml/1
records:
  - insert: {type: misc, user_id: R000000001}
    merge: {display: closed}
local:
  draft_ids: {'0': '${uuid}'}
`
  const doc = parseLedgerFile('draft.yaml', yaml)
  expect(doc).toMatchObject({ filename: 'migrated.yaml', base: null, modified: true })
  expect(doc.migration).toContain('misc/draft-' + uuid)
  expect(doc.ledger.records[0]?.local?.uuid).toBe(uuid)
})
