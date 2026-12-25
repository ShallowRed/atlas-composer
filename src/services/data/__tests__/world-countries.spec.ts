import type { BorderRule } from '@/core/atlases/border-rule'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { readAtlasContours, stubWorldTopology, WORLD_TOPOLOGY_FILE } from '@/__tests__/test-utils'
import { loadWorldCountries } from '@/services/data/world-countries'

function codesOf(world: Awaited<ReturnType<typeof loadWorldCountries>>, rule: BorderRule) {
  const countries = world.ok ? world.value[rule] : world
  return countries.ok && countries.value.features.map(feature => feature.properties?.code)
}

describe('loadWorldCountries', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('reads the countries of the topology of the atlas world', async () => {
    stubWorldTopology()

    const result = await loadWorldCountries()
    const codes = readAtlasContours('world').features.map(feature => feature.properties.code)

    expect(codesOf(result, 'de-facto')).toEqual(codes)
    expect(codesOf(result, 'un-maps')).toEqual(codes.filter(code => code !== 'WD-Kosovo'))
  })

  it('keeps the countries by de facto control of a topology written before the maps of the United Nations', async () => {
    stubWorldTopology((world) => {
      const { objects: { territories }, ...topology } = JSON.parse(world)
      return new Response(JSON.stringify({ ...topology, objects: { territories } }))
    })

    const result = await loadWorldCountries()

    expect(codesOf(result, 'de-facto')).toContain('WD-Kosovo')
    expect(result.ok && result.value['un-maps']).toEqual({ ok: false, error: { code: 'GEODATA_MISSING_OBJECT', objectName: 'unMaps' } })
  })

  it('fails when the topology does not load', async () => {
    stubWorldTopology(() => new Response('', { status: 404 }))

    const result = await loadWorldCountries()

    expect(result).toEqual({ ok: false, error: { code: 'JSON_FILE_NOT_FOUND', path: expect.stringContaining(WORLD_TOPOLOGY_FILE) } })
  })
})
