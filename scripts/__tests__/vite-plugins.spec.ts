// @vitest-environment node
import type { HtmlTagDescriptor, ViteDevServer } from 'vite'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { contentSecurityPolicyPlugin, pageFilesPlugin, serveConfigsPlugin } from '#scripts/vite-plugins'

function requestConfig(url: string) {
  let handler: (req: { url: string }, res: unknown, next: () => void) => void = () => {}
  const server = {
    middlewares: {
      use: (fn: typeof handler) => {
        handler = fn
      },
    },
  }
  ;(serveConfigsPlugin().configureServer as (server: ViteDevServer) => void)(server as unknown as ViteDevServer)
  const res = { setHeader: vi.fn(), end: vi.fn() }
  const next = vi.fn()
  handler({ url }, res, next)
  return { served: res.end.mock.calls[0]?.[0] as string | undefined, next }
}

function policyOf(html: string): string {
  const { handler } = contentSecurityPolicyPlugin().transformIndexHtml as { handler: (html: string) => HtmlTagDescriptor[] }
  return handler(html)[0]!.attrs!.content as string
}

const sha256 = (script: string) => `'sha256-${createHash('sha256').update(script).digest('base64')}'`

describe('serveConfigsPlugin', () => {
  it('serves a JSON file of the configs directory', () => {
    expect(JSON.parse(requestConfig('/configs/atlas-registry.json?v=1').served!)).toHaveProperty('atlases')
  })

  it.each([
    '/configs/../package.json',
    '/configs/%2e%2e/package.json',
    '/configs/..%2fpackage.json',
    '/configs/%E0%A4%A',
    '/configs/schemas',
    '/package.json',
  ])('passes %s to the next middleware', (url) => {
    const { served, next } = requestConfig(url)
    expect(served).toBeUndefined()
    expect(next).toHaveBeenCalledOnce()
  })
})

describe('pageFilesPlugin', () => {
  it('writes one file per page with its own address, one more in the folder of the same name, and the not found page', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'page-files-'))
    onTestFinished(() => fs.rmSync(dir, { recursive: true }))
    fs.copyFileSync('src/index.html', path.join(dir, 'index.html'))
    fs.mkdirSync(path.join(dir, 'examples'))
    const home = 'https://shallowred.github.io/atlas-composer/'

    ;(pageFilesPlugin().writeBundle as (options: { dir: string }) => void)({ dir })

    const addressesOf = (file: string) => [...fs.readFileSync(path.join(dir, file), 'utf-8').matchAll(/(?:canonical" href|:url" content)="([^"]+)"/g)].map(([, url]) => url)
    expect(fs.readdirSync(dir).sort()).toEqual(['404.html', 'about.html', 'atlas', 'atlas.html', 'examples', 'examples.html', 'index.html', 'privacy.html'])
    expect(addressesOf('about.html')).toEqual([`${home}about`, `${home}about`, `${home}about`])
    expect(addressesOf('examples/index.html')).toEqual([`${home}examples`, `${home}examples`, `${home}examples`])
    expect(fs.readdirSync(path.join(dir, 'atlas'))).toEqual(expect.arrayContaining(['france.html', 'europe.html', 'index.html']))
    expect(addressesOf('atlas/france.html')).toEqual([`${home}atlas/france`, `${home}atlas/france`, `${home}atlas/france`])
    expect(addressesOf('atlas/index.html')).toEqual([`${home}atlas`, `${home}atlas`, `${home}atlas`])
    expect(addressesOf('index.html')).toEqual([home, home, home])
  })
})

describe('contentSecurityPolicyPlugin', () => {
  it('admits each inline script by its hash, and the external scripts by their origin', () => {
    const policy = policyOf('<script>a()</script><script type="text/javascript">b()</script><script type="module" src="main.js"></script>')
    expect(policy).toContain(`script-src 'self' ${sha256('a()')} ${sha256('b()')};`)
  })

  it('admits the addresses of each basemap, and the hosts of the audience measurement, of the error reports and of the earthquake feed', () => {
    expect(policyOf('')).toContain(`connect-src 'self' https://stats.lucaspoulain.com https://errors.lucaspoulain.com https://earthquake.usgs.gov https://tiles.mapterhorn.com/ https://tiles.openfreemap.org/ https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2024_3857/default/g/;`)
  })
})
