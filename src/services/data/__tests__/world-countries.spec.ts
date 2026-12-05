import { afterEach, describe, expect, it, vi } from 'vitest'
import { readAtlasContours, stubWorldTopology, WORLD_TOPOLOGY_FILE } from '@/__tests__/test-utils'
import { loadWorldCountries } from '@/services/data/world-countries'

describe('loadWorldCountries', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('reads the countries of the topology of the atlas world', async () => {
    stubWorldTopology()

    const result = await loadWorldCountries()

    expect(result.ok && result.value.features.map(feature => feature.properties?.code))
      .toEqual(readAtlasContours('world').features.map(feature => feature.properties.code))
  })

  it('fails when the topology does not load', async () => {
    stubWorldTopology(() => new Response('', { status: 404 }))

    const result = await loadWorldCountries()

    expect(result).toEqual({ ok: false, error: { code: 'JSON_FILE_NOT_FOUND', path: expect.stringContaining(WORLD_TOPOLOGY_FILE) } })
  })
})
