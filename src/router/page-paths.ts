// The build, which cannot import the views of the router, writes an HTML file for each of these paths: scripts/vite-plugins.ts
export const PAGE_PATHS = {
  atlases: '/atlas',
  examples: '/examples',
  about: '/about',
  privacy: '/privacy',
} as const
