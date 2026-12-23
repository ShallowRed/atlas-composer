import { readFile } from 'node:fs/promises'
import { createPinia, setActivePinia } from 'pinia'
import { topology } from 'topojson-server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { isReactive, reactive } from 'vue'
import { readAtlasContours } from '@/__tests__/test-utils'
import { EXAMPLES } from '@/core/examples'
import { useExamplesStore } from '@/stores/examples'
import { createPresetId } from '@/types/branded'

describe('loadExampleMap', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('gives the error of a missing data file before loading atlas contours', async () => {
    const fetchSpy = vi.fn(async (url: string) => url.includes('examples/')
      ? new Response('', { status: 404 })
      : new Response(await readFile(`.${url}`, 'utf8')))
    vi.stubGlobal('fetch', fetchSpy)

    const result = await useExamplesStore().loadExampleMap(EXAMPLES[0]!)

    expect(!result.ok && result.error.code).toBe('JSON_FILE_NOT_FOUND')
    expect(fetchSpy.mock.calls.some(([url]) => String(url).includes('territories-10m'))).toBe(false)
  })

  it('skips atlas contours when an example defines neither presetIds nor scaleRatioReferenceCode', async () => {
    const portugal = EXAMPLES.find(example => example.id === 'portugal-density')!
    const fetchSpy = vi.fn(async (url: string) => new Response(await readFile(`.${url.replace(/^\/(?!configs\/)/, '/src/public/')}`, 'utf8')))
    vi.stubGlobal('fetch', fetchSpy)

    const result = await useExamplesStore().loadExampleMap(portugal)

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value.territories).toBeUndefined()
      expect(result.value.territoryNames).toBeUndefined()
    }
    expect(fetchSpy.mock.calls.some(([url]) => String(url).includes('territories-10m'))).toBe(false)
  })

  it('loads and caches topology and atlas contours across France preset switches', async () => {
    const france = EXAMPLES.find(example => example.id === 'france-density')!
    const fetchSpy = vi.fn(async (url: string) => {
      if (url.endsWith('/france-territories-10m.json')) {
        return new Response(JSON.stringify(topology({ territories: readAtlasContours('france') })))
      }
      return new Response(await readFile(`.${url.replace(/^\/(?!configs\/)/, '/src/public/')}`, 'utf8'))
    })
    vi.stubGlobal('fetch', fetchSpy)
    const store = useExamplesStore()

    const first = await store.loadExampleMap(france, createPresetId('france-departments-equal'))
    const second = await store.loadExampleMap(france, createPresetId('france-inhabited-equal'))

    expect(first.ok).toBe(true)
    expect(second.ok).toBe(true)
    if (first.ok && second.ok) {
      expect(second.value.topology).toBe(first.value.topology)
      expect(second.value.territories).toBe(first.value.territories)
      expect(second.value.territoryNames?.has('FR-MET')).toBe(true)
    }
    expect(fetchSpy.mock.calls.filter(([url]) => String(url).endsWith('/france-departements.json'))).toHaveLength(1)
    expect(fetchSpy.mock.calls.filter(([url]) => String(url).endsWith('/france-territories-10m.json'))).toHaveLength(1)
  })
})

describe('loadEarthquakes', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('reads the feed once, and keeps the earthquakes that have a position and a magnitude', async () => {
    const feed = vi.fn(async () => Response.json({ features: [
      { geometry: { coordinates: [142, 38, 10] }, properties: { mag: 4.2, place: 'off the coast', time: 1 } },
      { geometry: { coordinates: [142, 38, 10] }, properties: { mag: null, place: 'no magnitude', time: 2 } },
    ] }))
    vi.stubGlobal('fetch', feed)
    const store = useExamplesStore()

    const [first, second] = await Promise.all([store.loadEarthquakes(), store.loadEarthquakes()])

    expect(first).toEqual([{ longitude: 142, latitude: 38, magnitude: 4.2, label: 'off the coast', time: 1 }])
    expect(second).toBe(first)
    expect(feed).toHaveBeenCalledOnce()
    expect(store.earthquakesUnavailable).toBe(false)
  })

  it.each([
    ['an unreachable feed', async () => Promise.reject(new TypeError('network'))],
    ['a response without features', async () => Response.json({ type: 'FeatureCollection' })],
  ])('gives no earthquake and marks the feed unavailable for %s', async (_case, response) => {
    vi.stubGlobal('fetch', response)
    const store = useExamplesStore()

    expect(await store.loadEarthquakes()).toEqual([])
    expect(store.earthquakesUnavailable).toBe(true)
  })
})

describe('loadCompositionDemo', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    // The configurations are served from configs/, the contours built from world-atlas as a topology, the other files from src/public/
    vi.stubGlobal('fetch', async (url: string) => new Response(url.endsWith('/japan-territories-10m.json')
      ? JSON.stringify(topology({ territories: readAtlasContours('japan') }))
      : await readFile(`.${url.replace(/^\/(?!configs\/)/, '/src/public/')}`, 'utf8')))
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('gives the preset, the contours of its atlas, the places and the names of the territories', async () => {
    const result = await useExamplesStore().loadCompositionDemo(createPresetId('japan-adjusted'))

    expect(result.ok).toBe(true)
    const source = result.ok ? result.value : null
    expect(source?.input.territories.features.map(({ properties }) => properties.code)).toContain('JP-RYU')
    expect(source?.input.places.length).toBeGreaterThan(1000)
    expect(source?.territoryNames.has('JP-01')).toBe(true)
  })
})

describe('loadPresetPreview', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('caches preset and raw atlas contours across calls, and merges fallback zone names like ZZ-1', async () => {
    const fetchSpy = vi.fn(async (url: string) => new Response(url.endsWith('/europe-territories-10m.json')
      ? JSON.stringify(topology({ territories: readAtlasContours('europe') }))
      : await readFile(`.${url}`, 'utf8')))
    vi.stubGlobal('fetch', fetchSpy)
    const store = useExamplesStore()

    const [first, second] = await Promise.all([
      store.loadPresetPreview(createPresetId('europe-adjusted-west')),
      store.loadPresetPreview(createPresetId('europe-adjusted-west')),
    ])

    expect(first.ok).toBe(true)
    expect(second.ok).toBe(true)
    if (first.ok && second.ok) {
      expect(second.value.territories).toBe(first.value.territories)
      expect(isReactive(reactive(first.value.territories))).toBe(false)
      expect(first.value.territoryNames.get('ZZ-1')).toBe('Europe')
      expect(first.value.territoryNames.has('FR')).toBe(true)
    }
    const topologyCalls = fetchSpy.mock.calls.filter(([url]) => String(url).endsWith('/europe-territories-10m.json'))
    expect(topologyCalls).toHaveLength(1)
  })

  it('evicts failed contour reads from cache so a subsequent retry succeeds', async () => {
    let failTopology = true
    vi.stubGlobal('fetch', async (url: string) => {
      if (url.endsWith('/fiji-territories-10m.json')) {
        return failTopology
          ? new Response('', { status: 500 })
          : new Response(JSON.stringify(topology({ territories: readAtlasContours('fiji') })))
      }
      return new Response(await readFile(`.${url}`, 'utf8'))
    })
    const store = useExamplesStore()

    const first = await store.loadPresetPreview(createPresetId('fiji-adjusted'))
    expect(first.ok).toBe(false)

    failTopology = false
    const second = await store.loadPresetPreview(createPresetId('fiji-adjusted'))
    expect(second.ok).toBe(true)
  })

  it('evicts failed preset reads from cache so a subsequent retry succeeds', async () => {
    let failPreset = true
    vi.stubGlobal('fetch', async (url: string) => {
      if (url.endsWith('/fiji-adjusted.json')) {
        return failPreset
          ? new Response('', { status: 500 })
          : new Response(await readFile(`.${url}`, 'utf8'))
      }
      if (url.endsWith('/fiji-territories-10m.json')) {
        return new Response(JSON.stringify(topology({ territories: readAtlasContours('fiji') })))
      }
      return new Response(await readFile(`.${url}`, 'utf8'))
    })
    const store = useExamplesStore()

    const first = await store.loadPresetPreview(createPresetId('fiji-adjusted'))
    expect(first.ok).toBe(false)

    failPreset = false
    const second = await store.loadPresetPreview(createPresetId('fiji-adjusted'))
    expect(second.ok).toBe(true)
  })
})
