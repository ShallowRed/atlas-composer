import atlasRegistry from '../../configs/atlas-registry.json' with { type: 'json' }

// The build, which cannot import the views of the router, writes an HTML file for each of these paths: scripts/vite-plugins.ts
export const PAGE_PATHS = {
  atlases: '/atlas',
  examples: '/examples',
  about: '/about',
  privacy: '/privacy',
} as const

export function atlasPagePath(atlasId: string): string {
  return `${PAGE_PATHS.atlases}/${atlasId}`
}

// The free world opens without a preset, so it has no page
export const ATLAS_PAGES = atlasRegistry.atlases
  .filter(({ presets }) => presets && presets.length > 0)
  .map(({ id, name }) => ({ atlasId: id, name, path: atlasPagePath(id) }))
