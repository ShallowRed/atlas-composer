import type { AtlasRegistry, JSONAtlasConfig, JSONTerritoryConfig } from '#types'
import { readdirSync, readFileSync } from 'node:fs'
import { boundsFromArray, isPointInBounds } from '@atlas-composer/projection-core'
import { describe, expect, it } from 'vitest'
import atlasRegistry from '#configs/atlas-registry.json'
import { readAtlasContours } from '@/__tests__/test-utils'

const ATLAS_DIR = 'configs/atlases'

const atlases = readdirSync(ATLAS_DIR)
  .filter(file => file.endsWith('.json'))
  .map(file => JSON.parse(readFileSync(`${ATLAS_DIR}/${file}`, 'utf8')) as JSONAtlasConfig)
  .filter((atlas): atlas is JSONAtlasConfig & { territories: JSONTerritoryConfig[] } => atlas.territories !== '*')

describe('atlas files', () => {
  it.each(atlases.map(atlas => [atlas.id, atlas] as const))('%s names each territory in English and in French', (_id, atlas) => {
    for (const territory of atlas.territories) {
      expect(territory.name, territory.code).toEqual({ en: expect.any(String), fr: expect.any(String) })
    }
  })

  it.each(atlases.map(atlas => [atlas.id, atlas] as const))('%s gives each collection of a set its own id', (_id, { territoryCollections = {} }) => {
    for (const [setId, { collections }] of Object.entries(territoryCollections)) {
      const ids = collections.map(({ id }) => id)
      expect(ids, setId).toEqual([...new Set(ids)])
    }
  })

  // The entry FR of the South-West Indian Ocean holds metropolitan France, the Antilles and French Guiana, and its bounds are those of metropolitan France
  const uncoveredByAtlas: Record<string, string[]> = { 'south-west-indian-ocean': ['FR'] }

  it.each(atlases.map(atlas => [atlas.id, atlas] as const))('%s gives each territory bounds that cover its coasts', (id, { territories }) => {
    const uncovered = readAtlasContours(id, '10m').features.filter(({ geometry, properties }) => {
      const bounds = boundsFromArray(territories.find(({ code }) => code === properties.code)!.bounds as [[number, number], [number, number]])
      const { type, coordinates } = geometry as GeoJSON.Polygon | GeoJSON.MultiPolygon
      const points = type === 'Polygon' ? coordinates.flat() : coordinates.flat(2)
      return points.some(([longitude, latitude]) => !isPointInBounds(longitude!, latitude!, bounds))
    })

    expect(uncovered.map(({ properties }) => properties.code)).toEqual(uncoveredByAtlas[id] ?? [])
  })

  const grouped = (atlasRegistry as AtlasRegistry).atlases.flatMap(({ id, behavior }) => {
    const setId = behavior?.collectionSets?.territoryManager
    return setId ? [[id, setId] as const] : []
  })

  it.each(grouped)('%s puts each territory in one group of the editor', (id, setId) => {
    const { territories, territoryCollections } = atlases.find(atlas => atlas.id === id)!
    const { selectionType, collections } = territoryCollections![setId]!

    expect(selectionType).toBe('mutually-exclusive')
    expect(collections.flatMap(collection => collection.territories).sort()).toEqual(territories.map(({ code }) => code).sort())
  })

  it('japan gathers the territories claimed by several states in one group of the editor', () => {
    const { territories, territoryCollections } = atlases.find(atlas => atlas.id === 'japan')!
    const group = territoryCollections!.claims!.collections.find(({ id }) => id === 'claimed')!

    expect(territories.filter(({ claimed }) => claimed).map(({ code }) => code)).toEqual(group.territories)
  })
})
