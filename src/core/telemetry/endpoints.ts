// The build of the site reads this file for its Content Security Policy, so it imports nothing.
// The browser sends these values: none of them is a secret.
export const UMAMI_ORIGIN = 'https://stats.vignettes.io'

// The website "Atlas composer" of Umami. While it is empty, the site sends nothing
export const UMAMI_WEBSITE_ID: string = ''

// The hosts whose visits are counted: a local server, a preview, the rendering of the basemaps and a fork send nothing
export const PUBLISHED_HOSTS = ['shallowred.github.io']
