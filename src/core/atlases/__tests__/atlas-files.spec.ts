import type { JSONAtlasConfig, JSONTerritoryConfig } from '#types'
import { readdirSync, readFileSync } from 'node:fs'
import { boundsFromArray, isPointInBounds } from '@atlas-composer/projection-core'
import { describe, expect, it } from 'vitest'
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
})
