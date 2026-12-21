import { build } from 'esbuild'
import { chmodSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
rmSync('dist', { recursive: true, force: true })
await build({
  entryPoints: { index: 'index.ts', sracc: 'sracc.ts', cli: 'apps/cli/src/main.ts' },
  outdir: 'dist',
  bundle: true,
  format: 'esm',
  platform: 'neutral',
  target: 'es2023',
  splitting: true,
  packages: 'external',
  chunkNames: 'chunks/[hash]',
  legalComments: 'eof',
  minifyWhitespace: true,
})
writeFileSync('dist/cli.js', '#!/usr/bin/env node\n' + readFileSync('dist/cli.js', 'utf8'))
chmodSync('dist/cli.js', 0o755)
