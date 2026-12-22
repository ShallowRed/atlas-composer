// The build of the site reads this file for its Content Security Policy, so it imports nothing.
// The browser sends these values: none of them is a secret.
export const UMAMI_ORIGIN = 'https://stats.lucaspoulain.com'

// The website "Atlas composer" of Umami
export const UMAMI_WEBSITE_ID = 'b57570a2-ebf0-48ec-847d-7645848b7ff3'

// The project "atlas-composer" of GlitchTip and its public key
export const ERROR_TRACKING_DSN = 'https://00000000000000000000000000000000@errors.lucaspoulain.com/0'

// The hosts whose visits are counted and whose errors are reported: a local server, a preview, the rendering of the basemaps and a fork send nothing
export const PUBLISHED_HOSTS = ['shallowred.github.io']
