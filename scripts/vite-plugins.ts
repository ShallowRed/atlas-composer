import type { Plugin } from 'vite'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { BASEMAP_SOURCE_DEFINITIONS, rasterTilesPrefix } from '../src/core/basemap/sources.js'
import { EARTHQUAKE_FEED } from '../src/core/examples/earthquake-feed.js'
import { ERROR_TRACKING_DSN, UMAMI_ORIGIN } from '../src/core/telemetry/endpoints.js'
import { PAGE_PATHS } from '../src/router/page-paths.js'

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const configsDir = path.resolve(rootDir, 'configs')

/**
 * Path of the JSON file under the configs directory that a request names, or null
 * An address that leaves the directory or that does not decode names no file
 */
function configFilePath(url: string | undefined): string | null {
  const pathname = url && new URL(url, 'http://localhost').pathname
  if (!pathname?.startsWith('/configs/')) {
    return null
  }
  let relativePath: string
  try {
    relativePath = decodeURIComponent(pathname.slice('/configs'.length))
  }
  catch {
    return null
  }
  const filePath = path.resolve(configsDir, `.${relativePath}`)
  return filePath.startsWith(configsDir + path.sep) && filePath.endsWith('.json') ? filePath : null
}

/**
 * Vite plugin to serve configs folder as public assets
 * Serves the JSON files under the root configs directory at /configs/
 */
export function serveConfigsPlugin(): Plugin {
  return {
    name: 'serve-configs',
    configureServer(server) {
      // Serve configs directory in dev mode
      server.middlewares.use((req, res, next) => {
        const filePath = configFilePath(req.url)
        if (filePath && fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
          const content = fs.readFileSync(filePath, 'utf-8')
          res.setHeader('Content-Type', 'application/json')
          res.end(content)
          return
        }
        next()
      })
    },
    generateBundle(options) {
      // Copy configs to dist in production build
      const distConfigsDir = path.join(options.dir!, 'configs')

      // Create configs directory in dist
      if (!fs.existsSync(distConfigsDir)) {
        fs.mkdirSync(distConfigsDir, { recursive: true })
      }

      // Recursively copy all JSON files and subdirectories from configs to dist/configs
      function copyRecursive(srcDir: string, destDir: string) {
        const files = fs.readdirSync(srcDir)
        for (const file of files) {
          const srcPath = path.join(srcDir, file)
          const destPath = path.join(destDir, file)

          if (fs.statSync(srcPath).isDirectory()) {
            // Create subdirectory and recurse
            if (!fs.existsSync(destPath)) {
              fs.mkdirSync(destPath, { recursive: true })
            }
            copyRecursive(srcPath, destPath)
          }
          else if (file.endsWith('.json')) {
            fs.copyFileSync(srcPath, destPath)
          }
        }
      }

      copyRecursive(configsDir, distConfigsDir)
    },
  }
}

/**
 * Writes the built page once per address of the application, whose router then reads the path
 * GitHub Pages serves about.html for /about with the status 200, even next to a folder of the same name: https://github.com/slorber/trailing-slash-guide
 * It serves 404.html with the status 404 for a path that matches no file: https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-custom-404-page-for-your-github-pages-site
 */
export function pageFilesPlugin(): Plugin {
  return {
    name: 'page-files',
    apply: 'build',
    writeBundle(options) {
      const write = (name: string, html: string) => fs.writeFileSync(path.join(options.dir!, `${name}.html`), html)
      const home = fs.readFileSync(path.join(options.dir!, 'index.html'), 'utf-8')
      const homeUrl = home.match(/<link rel="canonical" href="([^"]+)"/)![1]!

      write('404', home)
      for (const pagePath of Object.values(PAGE_PATHS)) {
        // The canonical address, a strong signal for a search engine, and those of the social previews: https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls
        const page = home.replaceAll(`"${homeUrl}"`, `"${new URL(pagePath.slice(1), homeUrl)}"`)
        write(pagePath, page)
        // GitHub Pages looks for index.html at the address of a folder, such as /examples/, which holds the data of the examples
        if (fs.existsSync(path.join(options.dir!, pagePath))) {
          write(`${pagePath}/index`, page)
        }
      }
    },
  }
}

/**
 * Content Security Policy of the built page, in a meta element since GitHub Pages sets no response header
 * The hashes of the inline scripts are computed from the built page, so the policy follows a change of these scripts
 * https://cheatsheetseries.owasp.org/cheatsheets/Content_Security_Policy_Cheat_Sheet.html
 */
export function contentSecurityPolicyPlugin(): Plugin {
  // A raster basemap is admitted by the path of its tiles, which leaves out the other buckets of a shared host; a vector basemap fetches its tiles from the template of its TileJSON, admitted here by the origin of the TileJSON
  const connectSources = [...new Set([
    UMAMI_ORIGIN,
    new URL(ERROR_TRACKING_DSN).origin,
    new URL(EARTHQUAKE_FEED).origin,
    ...Object.values(BASEMAP_SOURCE_DEFINITIONS).map(source => source.kind === 'raster' ? rasterTilesPrefix(source) : new URL(source.tileJson).origin),
  ])]
  return {
    name: 'content-security-policy',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        const scriptHashes = [...html.matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g)]
          .map(([, script]) => `'sha256-${createHash('sha256').update(script!).digest('base64')}'`)
        const policy = [
          `default-src 'none'`,
          `script-src 'self' ${scriptHashes.join(' ')}`,
          `style-src 'self'`,
          `img-src 'self' data: blob:`,
          `font-src 'self'`,
          `connect-src 'self' ${connectSources.join(' ')}`,
          `object-src 'none'`,
          `base-uri 'none'`,
          `form-action 'none'`,
        ].join('; ')
        return [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', 'content': policy }, injectTo: 'head-prepend' }]
      },
    },
  }
}
