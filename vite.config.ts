import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { viteSingleFile } from 'vite-plugin-singlefile'
import { resolve } from 'node:path'
export default defineConfig({
  root: 'apps/web',
  plugins: [
    vue(),
    viteSingleFile({ removeViteModuleLoader: true }),
    {
      name: 'local-dev-modules',
      apply: 'serve',
      // The packaged page only allows its inline script. Vite serves modules individually in development.
      transformIndexHtml: {
        order: 'pre',
        handler: (html) => html.replace(/<meta\s+http-equiv="Content-Security-Policy"[^>]+>/i, ''),
      },
    },
  ],
  build: {
    outDir: resolve('dist'),
    emptyOutDir: false,
    target: 'es2022',
    modulePreload: false,
    rollupOptions: { input: resolve('apps/web/yaml2rmap.html') },
  },
})
