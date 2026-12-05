import { readFile } from 'node:fs/promises'
import { topology } from 'topojson-server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { readAtlasContours } from '@/__tests__/test-utils'
import { loadWorldCountries } from '@/services/data/world-countries'

// The file of the topology of the world; the tests serve a topology built from world-atlas by readAtlasContours
const WORLD_TOPOLOGY = 'world-territories-50m.json'

function stubFetch(answer: (url: string) => Promise<Response>) {
  vi.stubGlobal('fetch', vi.fn(answer))
}

describe('loadWorldCountries', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('reads the countries of the topology of the atlas world', async () => {
    const world = readAtlasContours('world')
    stubFetch(async url => url.endsWith(WORLD_TOPOLOGY)
      ? Response.json(topology({ territories: world }))
      : new Response(await readFile(`.${url}`, 'utf8')))

    const result = await loadWorldCountries()

    expect(result.ok && result.value.features.map(feature => feature.properties?.code))
      .toEqual(world.features.map(feature => feature.properties.code))
  })

  it('fails when the topology does not load', async () => {
    stubFetch(async url => url.endsWith(WORLD_TOPOLOGY)
      ? new Response('', { status: 404 })
      : new Response(await readFile(`.${url}`, 'utf8')))

    const result = await loadWorldCountries()

    expect(result).toEqual({ ok: false, error: { code: 'JSON_FILE_NOT_FOUND', path: expect.stringContaining(WORLD_TOPOLOGY) } })
  })
})
