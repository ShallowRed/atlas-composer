import { describe, expect, it } from 'vitest'
import atlasRegistry from '#configs/atlas-registry.json'
import { readAtlasConfig, readAtlasContours } from '@/__tests__/test-utils'
import { islandsOfNeighbors, neighborCountries, parentCountryId, withoutIslands } from '@/core/geometry'

interface AtlasTerritory {
  id: string
  code: string
  extraction?: { extractFrom?: string, duplicateFrom?: string, cutFrom?: { country: string }[] }
}

const ATLAS_IDS = atlasRegistry.atlases.map(atlas => atlas.id).filter(id => id !== 'world')

const idOf = (feature: GeoJSON.Feature) => String(feature.properties?.id)

function neighborIds(atlasId: string): string[] {
  return neighborCountries(readAtlasContours('world'), readAtlasContours(atlasId).features).map(idOf)
}

describe('neighborCountries', () => {
  const worldIds = new Set<string>(readAtlasContours('world').features.map(idOf))

  it.each(ATLAS_IDS)('reads the parent country of each territory of %s as the preparation of the data does, and leaves it out when it is a territory', (atlasId) => {
    const { territories } = readAtlasConfig<{ territories: AtlasTerritory[] }>(atlasId)
    const territoryIds = new Set(territories.map(({ id }) => id.padStart(3, '0')))
    const neighbors = new Set(neighborIds(atlasId))

    for (const territory of territories) {
      const { extractFrom, duplicateFrom, cutFrom } = territory.extraction ?? {}
      const cutCountry = territory.id.includes('-') ? cutFrom?.[0]?.country : undefined
      const source = extractFrom ?? duplicateFrom ?? cutCountry ?? territory.id
      const parent = parentCountryId(territory.id)
      expect(parent, territory.code).toBe(source.padStart(3, '0'))
      // Natural Earth draws Tuvalu at 10m only
      expect(worldIds.has(parent), territory.code).toBe(territory.code !== 'TV')
      expect(neighbors.has(parent), territory.code).toBe(worldIds.has(parent) && !territoryIds.has(parent))
    }
  })

  it('keeps a country that gives islands to the atlas without being one of its territories', () => {
    const island = (id: string): GeoJSON.Feature => ({ type: 'Feature', properties: { id }, geometry: { type: 'MultiPolygon', coordinates: [] } })
    const ids = neighborCountries(readAtlasContours('world'), [island('392'), island('643-KUR')]).map(idOf)

    expect(ids).toContain('643')
    expect(ids).not.toContain('392')
  })

  it('leaves out of Russia the Southern Kurils only, on a map that draws them', () => {
    const atlas = readAtlasContours('japan', '10m').features
    const neighbors = neighborCountries(readAtlasContours('world'), atlas)
    const polygonsOf = (features: readonly GeoJSON.Feature[], id: string) => (features.find(feature => idOf(feature) === id)!.geometry as GeoJSON.MultiPolygon).coordinates
    const islands = islandsOfNeighbors(neighbors, atlas)
    const around = withoutIslands(neighbors, islands)
    const removed = polygonsOf(neighbors, '643').filter(polygon => !polygonsOf(around, '643').includes(polygon))

    expect(islands.map(feature => feature.properties?.code)).toEqual(['JP-KUR', 'JP-DOK'])
    expect(removed).toHaveLength(6)
    expect(removed.flat(2).every(([longitude, latitude]) => longitude! > 145 && longitude! < 149 && latitude! > 43 && latitude! < 46)).toBe(true)
    expect(around.filter(feature => idOf(feature) !== '643')).toEqual(neighbors.filter(feature => idOf(feature) !== '643'))
  })

  it('leaves out the countries that contain a territory of France', () => {
    const ids = neighborIds('france')

    for (const parent of ['250', '258', '260', '540', '652', '663', '666', '876']) {
      expect(ids).not.toContain(parent)
    }
    expect(ids).toEqual(expect.arrayContaining(['724', '740']))
  })

  it('leaves out Austria from the neighbors of Europe', () => {
    expect(neighborIds('europe')).not.toContain('040')
  })
})
