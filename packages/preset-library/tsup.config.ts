import { copyFile, mkdir, readdir } from 'node:fs/promises'
import { defineConfig } from 'tsup'

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],
  dts: { resolve: ['@atlas-composer/specification'] },
  clean: true,
  publicDir: '../../configs/presets',
  minify: false,
  sourcemap: true,
  treeshake: true,
  splitting: false,
  // The `$schema` of the atlas configurations and of the coasts resolves in dist/ too
  async onSuccess() {
    await mkdir('dist/atlases', { recursive: true })
    await mkdir('dist/schemas', { recursive: true })
    for (const file of await readdir('../../configs/atlases')) {
      await copyFile(`../../configs/atlases/${file}`, `dist/atlases/${file}`)
    }
    await copyFile('../../configs/coastlines.json', 'dist/coastlines.json')
    for (const file of ['atlas.schema.json', 'coastlines.schema.json']) {
      await copyFile(`../../configs/schemas/${file}`, `dist/schemas/${file}`)
    }
  },
})
