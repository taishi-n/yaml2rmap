import { expect, it } from 'vitest'
import { editedFields, editItem, moveItem } from '../../apps/web/src/edit.js'
import {
  addDraft,
  buildChanges,
  copyLedger,
  keepItemOrder,
  parseResearchmap,
  readLedger,
  writeLedger,
} from '../../index.js'

it('空欄の追加と同時に入力した数値の 0 と明示した「いいえ」を区別する', () => {
  const form = {
    invited: false,
    affiliations: [{ effort_rate: 0 }, { affiliation: { ja: '　' } }],
    authors: { ja: [{ name: '' }], en: [{ name: 'A. Example' }] },
    identifiers: { doi: ['  '] },
    see_also: [{}],
  }
  expect(editedFields(form, {})).toEqual({
    invited: false,
    affiliations: [{ effort_rate: 0 }],
    authors: { en: [{ name: 'A. Example' }] },
  })
})

it('登録済みの空文字・null・保管専用の値は保持し，入力した箇所を反映する', () => {
  const saved = {
    paper_title: { ja: '', en: 'Old' },
    identifiers: { doi: ['10.0000/example'], j_global_id: ['123'] },
    volume: null,
    referee: false,
  }
  const form = {
    ...saved,
    paper_title: { ja: '', en: 'New' },
    identifiers: { ...saved.identifiers, doi: [''], issn: [''] },
    volume: ' ',
  }
  expect(editedFields(form, saved)).toEqual({ ...saved, paper_title: { ja: '', en: 'New' } })
})

it('追加行と既存行の位置を入れ替えた後も，入力を取りやめた行の元の値を保つ', () => {
  const saved = { languages: ['jpn', 'eng'] }
  let rows = editItem(saved.languages, 2, '')
  rows = moveItem(rows, saved.languages, 1, 2)
  rows = editItem(rows, 2, 'deu')
  rows = moveItem(rows, saved.languages, 1, 0)
  rows = moveItem(rows, saved.languages, 2, 1)
  rows = editItem(rows, 1, '')
  expect(editedFields({ languages: rows }, saved)).toEqual({ languages: ['eng', 'jpn'] })
  expect(saved.languages).toEqual(['jpn', 'eng'])
})

it('同じ表記の著者を区別し，空欄と新しい著者を挟んで並べ替えても元のコメントを保つ', () => {
  const old = readLedger(`version: rm-yaml/1
records:
  - insert: { type: misc, id: '1' }
    merge:
      authors:
        en:
          - name: 'K. Tanaka' # university
          - name: 'K. Tanaka' # company
`)
  const saved = old.records[0]!.merge!
  const names = (saved.authors as { en: { name: string }[] }).en
  let rows = moveItem(names, names, 0, 1)
  rows = editItem(rows, 0, { name: 'Kei Tanaka' })
  rows = editItem(rows, 1, { name: 'Koji Tanaka' })
  rows = editItem(rows, 2, { name: '' })
  rows = editItem(rows, 3, { name: 'M. Kato' })
  rows = moveItem(rows, names, 1, 3)
  const moves = new Map<unknown[], number[]>()
  const edited = copyLedger(old)
  edited.records[0]!.merge = editedFields({ authors: { en: rows } }, saved, false, moves)
  keepItemOrder(old, edited, moves)
  const text = writeLedger(edited)
  expect(text).toMatch(/Kei Tanaka' # company\s+- name: 'M\. Kato'\s+- name: 'Koji Tanaka' # university/)
  expect(readLedger(text)).toEqual(edited)
})
it('旧版の下書きで空欄だった日本語タイトルに英語を追加し，新規登録候補を作れる', () => {
  const base = parseResearchmap('')
  const draft = addDraft(base, 'published_papers', 'R123456789', {
    paper_title: { ja: '' },
    publication_date: '',
  })
  const row = draft.records[0]!
  const form = { ...row.merge, paper_title: { ja: '', en: 'Title' }, publication_date: '2026' }
  row.merge = editedFields(form, row.merge!, true)
  expect(buildChanges(draft, base).records[0]?.merge).toEqual({
    display: 'closed',
    paper_title: { en: 'Title' },
    publication_date: '2026',
  })
})
