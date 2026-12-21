import { fetchCrossref } from '../../dist/index.js'
import assert from 'node:assert/strict'
const doi = '10.1109/aspaa.2011.6082320'
const response = await fetchCrossref(doi)
assert.equal(response.DOI, doi)
assert.ok(response.title?.length)
console.log('公開DOIに対する Crossref 応答を確認しました。')
