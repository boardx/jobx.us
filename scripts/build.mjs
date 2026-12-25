import { build } from 'esbuild'
import { cp, mkdir, copyFile } from 'node:fs/promises'
await mkdir('dist', { recursive: true })
await cp('public', 'dist', { recursive: true })
for (const family of ['inter', 'manrope']) {
  const dir = 'node_modules/@fontsource-variable/' + family
  await copyFile(dir + '/files/' + family + '-latin-wght-normal.woff2', 'dist/' + family + '.woff2')
  await copyFile(dir + '/LICENSE', 'dist/' + family + '-LICENSE.txt')
}
await build({
  entryPoints: ['web/app.ts', 'web/style.css'],
  outdir: 'dist',
  target: 'es2022',
  format: 'esm',
  minify: true,
  bundle: true,
  external: ['/*.woff2', '/*.webp'],
})
