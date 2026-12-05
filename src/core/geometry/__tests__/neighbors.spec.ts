import { describe, expect, it } from 'vitest'
import atlasRegistry from '#configs/atlas-registry.json'
import { readAtlasConfig, readAtlasContours } from '@/__tests__/test-utils'
import { neighborCountries, parentCountryId } from '@/core/geometry'

interface AtlasTerritory {
  id: string
  code: string
  extraction?: { extractFrom?: string, duplicateFrom?: string }
}

const ATLAS_IDS = atlasRegistry.atlases.map(atlas => atlas.id).filter(id => id !== 'world')

const idOf = (feature: GeoJSON.Feature) => String(feature.properties?.id)

function neighborIds(atlasId: string): string[] {
  return neighborCountries(readAtlasContours('world'), readAtlasContours(atlasId).features).map(idOf)
}

describe('neighborCountries', () => {
  const worldIds = new Set<string>(readAtlasContours('world').features.map(idOf))

  it.each(ATLAS_IDS)('reads the parent country of each territory of %s as the preparation of the data does', (atlasId) => {
    const { territories } = readAtlasConfig<{ territories: AtlasTerritory[] }>(atlasId)

    for (const territory of territories) {
      const source = territory.extraction?.extractFrom ?? territory.extraction?.duplicateFrom ?? territory.id
      const parent = parentCountryId(territory.id)
      expect(parent, territory.code).toBe(source.padStart(3, '0'))
      expect(worldIds.has(parent), territory.code).toBe(true)
    }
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
