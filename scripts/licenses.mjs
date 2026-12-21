import { readFileSync, writeFileSync, existsSync } from 'node:fs'
const text = [
  'vue',
  '@vue/shared',
  '@vue/runtime-dom',
  '@vue/runtime-core',
  '@vue/reactivity',
  'yaml',
  'jsonc-parser',
  '@noble/hashes',
  'ajv',
]
  .map((name) => {
    const path = 'node_modules/' + name + '/'
    const { version } = JSON.parse(readFileSync(path + 'package.json', 'utf8'))
    const file = ['LICENSE', 'LICENSE.md'].find((f) => existsSync(path + f))
    return name + ' ' + version + '\n' + readFileSync(path + file, 'utf8').trim()
  })
  .join('\n\n')
writeFileSync('dist/THIRD-PARTY.txt', text + '\n')
const page = 'dist/yaml2rmap.html'
const licenses = readFileSync('LICENSE.md', 'utf8') + '\n' + text
writeFileSync(page, readFileSync(page, 'utf8') + '\n<!--\n' + licenses.replaceAll('--', '- -') + '\n-->\n')
