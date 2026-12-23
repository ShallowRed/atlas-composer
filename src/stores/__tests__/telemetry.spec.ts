import type { AtlasId } from '@/types/branded'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { startApplication } from '@/__tests__/composite-utils'
import { err } from '@/core/types/result'
import router from '@/router'
import { sendErrorReport } from '@/services/telemetry/error-reporting'
import { useAtlasStore } from '@/stores/atlas'
import { useCompositionStore } from '@/stores/composition'
import { useTelemetryStore } from '../telemetry'

const HOST = 'published.test'
vi.mock('@/core/telemetry/endpoints', () => ({ UMAMI_ORIGIN: 'https://stats.test', UMAMI_WEBSITE_ID: 'site', PUBLISHED_HOSTS: ['published.test'] }))

vi.mock('@/services/telemetry/error-reporting', () => ({ sendErrorReport: vi.fn() }))

const send = vi.fn(async (_url: string, _init: RequestInit) => new Response('{}'))
const payloads = () => send.mock.calls.map(([, init]) => JSON.parse(init.body as string).payload)
const sentVias = () => payloads().map(({ data }) => data.via)
const sentUrls = () => payloads().map(({ url }) => url)

function visitFrom(hostname: string, referrer = '') {
  vi.stubGlobal('location', { hostname, origin: `https://${hostname}` })
  vi.spyOn(document, 'referrer', 'get').mockReturnValue(referrer)
}

function go(address: string, failure?: unknown) {
  useTelemetryStore().countPageView(router.resolve(address), failure)
}

describe('telemetry store', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.stubGlobal('fetch', send)
    visitFrom(HOST)
  })

  afterEach(() => {
    send.mockClear()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('sends the declared path of each route, and one name for an unknown address', () => {
    router.getRoutes().forEach(({ path }) => go(path.startsWith('/:') ? '/someone@example.org' : path))

    expect(sentUrls()).toContain('/not-found')
    expect(sentUrls()).toHaveLength(router.getRoutes().length)
    expect(sentUrls().filter(url => /[:@]/.test(url))).toEqual([])
  })

  it('counts the page once when the link leaves the address', () => {
    go('/?atlas=france&utm_source=notebook')
    go('/')
    go('/about')
    go('/')

    expect(sentUrls()).toEqual(['/?utm_source=notebook', '/about', '/'])
  })

  it('skips a refused navigation, and counts the same one once accepted', () => {
    go('/')
    go('/about', new Error('refused'))
    expect(sentUrls()).toEqual(['/'])

    go('/about')
    expect(sentUrls()).toEqual(['/', '/about'])
  })

  it('gives the referrer to the first page only', () => {
    visitFrom(HOST, 'https://observablehq.com/')
    go('/')
    go('/about')

    expect(payloads().map(({ referrer }) => referrer)).toEqual(['https://observablehq.com', ''])
  })

  it('sends nothing from another host', () => {
    visitFrom('localhost')
    go('/')

    expect(send).not.toHaveBeenCalled()
  })

  it('sends nothing after a refusal, in this visit and in the next ones', () => {
    expect(useTelemetryStore().setCounted(false)).toEqual({ ok: true, value: undefined })
    go('/')
    setActivePinia(createPinia())
    expect(useTelemetryStore().isCounted).toBe(false)
    go('/about')
    expect(send).not.toHaveBeenCalled()

    useTelemetryStore().setCounted(true)
    go('/')
    expect(sentUrls()).toEqual(['/'])
  })

  it('counts an opening that nobody asks for only as the first one of the visit', () => {
    const map = { atlasId: 'france' as AtlasId, presetId: null }
    const { countOpening } = useTelemetryStore()
    countOpening('default', map)
    countOpening('default', map)
    countOpening('saved', map)
    countOpening('choice', map)
    countOpening('link', map)
    countOpening('link', map)

    expect(sentVias()).toEqual(['default', 'choice', 'link', 'link'])
  })

  it('counts one opening for the returns to the editor, after a failed opening and during another one', async () => {
    await startApplication('france' as AtlasId)
    const serveSiteFile = fetch
    vi.stubGlobal('fetch', (url: string, init: RequestInit) => init?.method === 'POST' ? send(url, init) : serveSiteFile(url))
    const { startMapView } = useCompositionStore()
    vi.spyOn(useAtlasStore(), 'loadAtlas').mockResolvedValueOnce(err({ code: 'JSON_FILE_UNREACHABLE', path: 'france' }))

    await startMapView()
    expect(send).not.toHaveBeenCalled()

    await Promise.all([startMapView(), startMapView()])
    await startMapView()
    expect(payloads().map(({ data }) => data)).toEqual([{ atlas: 'france', preset: 'france-inhabited-adjusted', via: 'default' }])
  })

  it('gives an action the path of the page, without its labels', () => {
    go('/atlas?utm_source=notebook')
    useTelemetryStore().countAction({ name: 'link-copied' }, { atlasId: 'france' as AtlasId, presetId: null })

    expect(sentUrls()).toEqual(['/atlas?utm_source=notebook', '/atlas'])
  })

  it('sends no action after a refusal', () => {
    useTelemetryStore().setCounted(false)
    useTelemetryStore().countAction({ name: 'link-copied' }, { atlasId: 'france' as AtlasId, presetId: null })

    expect(send).not.toHaveBeenCalled()
  })

  it('follows a refusal made in another tab', () => {
    go('/')
    localStorage.setItem('atlas-composer:audience-choice', 'refused')
    go('/about')

    expect(sentUrls()).toEqual(['/'])
    expect(useTelemetryStore().isCounted).toBe(false)
  })

  it('reports an error with the declared path of the page, whatever the choice about the audience', () => {
    const error = new Error('Unexpected')
    useTelemetryStore().setCounted(false)
    useTelemetryStore().reportError(error)
    go('/about?atlas=france')
    useTelemetryStore().reportError(error)
    expect(vi.mocked(sendErrorReport).mock.calls).toEqual([[error, '/'], [error, '/about']])

    visitFrom('localhost')
    useTelemetryStore().reportError(error)
    expect(sendErrorReport).toHaveBeenCalledTimes(2)
  })

  it('posts to Umami, and lets the event leave after the page', () => {
    go('/')

    expect(send).toHaveBeenCalledWith('https://stats.test/api/send', expect.objectContaining({ method: 'POST', keepalive: true }))
  })

  it('counts when the storage is unreadable, and keeps its state when a choice is not written', () => {
    const fail = () => {
      throw new DOMException('refused', 'SecurityError')
    }
    vi.stubGlobal('localStorage', { getItem: fail, setItem: fail, removeItem: fail })

    expect(useTelemetryStore().setCounted(false).ok).toBe(false)
    expect(useTelemetryStore().isCounted).toBe(true)
  })

  // Not a vi.fn, which observes the promise that it returns and hides an unhandled rejection
  it.each([
    ['an unreachable service', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['a fetch that throws', () => {
      throw new TypeError('blocked')
    }],
  ])('ignores %s', async (_title, failingFetch) => {
    vi.stubGlobal('fetch', failingFetch)

    expect(() => go('/')).not.toThrow()
    // A rejection left unhandled fails the run of Vitest
    await new Promise(resolve => setTimeout(resolve))
  })
})
