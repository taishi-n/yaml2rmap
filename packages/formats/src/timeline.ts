import { assertValid, fields } from './validation.js'
import {
  checkPublicOwner,
  fail,
  publicationTypes,
  projectedId,
  keyOf,
  object,
  recordLine,
  str,
  strings,
  type Data,
  type Ledger,
} from '../../core/src/model.js'
import type { Bodies } from './generated/bodies.js'

type Dated = Exclude<keyof Bodies, 'researchers' | 'research_interests' | 'research_areas'>
type FieldNames<K extends Dated> = keyof Bodies[K] | (keyof Bodies[K])[]
type ProjectionMap = {
  [K in Dated]: Partial<Record<'title' | 'date' | 'venue' | 'start' | 'end', FieldNames<K>>>
}
export const timelineFields = {
  published_papers: { title: 'paper_title', date: 'publication_date', venue: 'publication_name' },
  misc: { title: 'paper_title', date: 'publication_date', venue: 'publication_name' },
  books_etc: { title: 'book_title', date: 'publication_date', venue: 'publisher' },
  presentations: {
    title: 'presentation_title',
    date: ['publication_date', 'from_event_date', 'to_event_date'],
    venue: 'event',
    start: ['from_event_date', 'publication_date'],
    end: 'to_event_date',
  },
  research_data: { title: 'research_data_title', date: 'posted_date', venue: 'publisher' },
  works: { title: 'work_title', date: 'from_date', end: 'to_date', venue: 'location' },
  industrial_property_rights: {
    title: 'industrial_property_right_title',
    date: [
      'application_date',
      'patent_announcement_date',
      'patent_publication_date',
      'registration_date',
      'issue_date',
    ],
  },
  awards: { title: 'award_name', date: 'award_date', venue: 'association' },
  research_projects: {
    title: 'research_project_title',
    date: 'from_date',
    end: 'to_date',
    venue: ['system_name', 'offer_organization'],
  },
  research_experience: {
    title: ['job', 'job_title', 'affiliation'],
    date: 'from_date',
    end: 'to_date',
    venue: 'affiliation',
  },
  education: { title: 'affiliation', date: 'from_date', end: 'to_date', venue: ['department', 'course'] },
  committee_memberships: { title: 'committee_name', date: 'from_date', end: 'to_date', venue: 'association' },
  association_memberships: { title: 'academic_society_name', date: 'from_date', end: 'to_date' },
  teaching_experience: {
    title: 'subject_name',
    date: 'from_date',
    end: 'to_date',
    venue: 'institution_name',
  },
  social_contribution: {
    title: 'social_contribution_title',
    date: 'from_event_date',
    end: 'to_event_date',
    venue: 'promoter',
  },
  academic_contribution: {
    title: 'academic_contribution_title',
    date: 'from_event_date',
    end: 'to_event_date',
    venue: 'promoter',
  },
  media_coverage: { title: 'media_coverage_title', date: 'publication_date', venue: ['publisher', 'event'] },
  others: { title: 'other_title', date: 'from_date', end: 'to_date' },
} satisfies ProjectionMap
export const excludeReasons = {
  operation: '一括取得以外の操作',
  unsupported: '年表の対象外',
  'not-public': '公開の明示なし',
  'missing-id': '登録済みIDなし',
}
export interface Exclusion {
  index: number
  key: string
  reason: keyof typeof excludeReasons
}
export function projectPublic(x: Ledger) {
  assertValid(x)
  checkPublicOwner(x)
  const excluded: Exclusion[] = [],
    sourceLines: number[] = [],
    keys: string[] = [],
    lines: string[] = [],
    seen = new Set<string>()
  x.records.forEach((r, index) => {
    const skip = (reason: Exclusion['reason']) => {
      excluded.push({ index, key: keyOf(r), reason })
    }
    if (!r.insert || !r.merge || Object.keys(r).some((k) => !['insert', 'merge', 'local'].includes(k)))
      return skip('operation')
    const type = r.insert.type as Dated,
      b = r.merge
    if (!Object.hasOwn(timelineFields, type)) return skip('unsupported')
    if (b.display !== 'disclosed') return skip('not-public')
    // A draft or an insert addressed to a member cannot be promoted by a copied rm:id.
    const id = projectedId(r)
    if (!id || r.local || !/^[-.\w]+$/.test(id)) return skip('missing-id')
    const key = type + '/' + id
    if (seen.has(key))
      fail('DUPLICATE', '公開用の業績IDが重複しています。', '/records/' + index, recordLine(x, index), key)
    seen.add(key)
    const m: Data = { display: 'disclosed' }
    const names: string[] = Object.values(timelineFields[type]).flat()
    if (type === 'awards') names.push('award_title')
    if (
      type === 'published_papers' &&
      Object.hasOwn(
        fields[type]!.properties.published_paper_type!['x-options'] ?? {},
        str(b.published_paper_type),
      )
    )
      names.push('published_paper_type')
    for (const k of names) {
      const value = type === 'education' && k === 'course' ? (b.course ?? b.cource) : b[k]
      if (typeof value === 'string') m[k] = value
      if (object(value))
        m[k] = Object.fromEntries(
          Object.entries(value).filter(([lang, v]) => ['ja', 'en'].includes(lang) && typeof v === 'string'),
        )
    }
    if (['published_papers', 'misc'].includes(type) && Array.isArray(b.published_paper_owner_roles))
      m.published_paper_owner_roles = strings(b.published_paper_owner_roles).filter((v) =>
        ['lead', 'last', 'corresponding'].includes(v),
      )
    if (publicationTypes.includes(type) && typeof b.referee === 'boolean') m.referee = b.referee
    lines.push(JSON.stringify({ insert: { type, id }, merge: m }))
    sourceLines.push(index + 1)
    keys.push(key)
  })
  return { jsonl: lines.length ? lines.join('\n') + '\n' : '', excluded, sourceLines, keys }
}
