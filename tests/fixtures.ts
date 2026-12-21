import { readFileSync } from 'node:fs'
export const fixture = (name: string) => readFileSync(new URL('./fixtures/' + name, import.meta.url), 'utf8')
export const example = fixture('example.json')
export const paper = 'published_papers/10007'
export const uuid = '7d8b795e-d871-4f06-99a1-3604e8029dbd'
export const now = () => new Date('2026-12-18T00:00:00Z')
export const demo = JSON.parse(fixture('crossref-demo.json')).message
