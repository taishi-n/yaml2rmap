declare module 'sracc-taishi' {
  export const researchmapFields: Record<string, Record<string, string | string[]>>
  export const researchmapGroups: import('../../../sracc.js').Group[]
  export function publicationYear(
    record: { year: number; month?: number; date?: string },
    startMonth: number,
  ): number
  export function monthPosition(date: string, inclusiveEnd: boolean, startMonth: number): number
  export function importResearchmap(
    text: string,
    opts: {
      language: 'ja' | 'en'
      groups: import('../../../sracc.js').Group[]
      fields: typeof researchmapFields
    },
  ): {
    input: import('../../../sracc.js').ChartInput
    labels: Record<string, string>
    skipped: { line: number; type: string; reason: string }[]
  }
  export function buildChart(
    x: import('../../../sracc.js').ChartInput & { startMonth: number; lastYear?: number },
  ): { columns: { items: { id: string }[] }[] }
  export function renderChart(chart: unknown, opts: { labels: Record<string, string> }): string
  export function initCareerChart(figure: HTMLElement): () => void
}
