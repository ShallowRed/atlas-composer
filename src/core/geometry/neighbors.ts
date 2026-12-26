import { geoBounds, geoCentroid } from 'd3-geo'

// The site reads the prepared topology, and its first display does not load preset-library: this rule copies the one of
// packages/preset-library/src/territories.ts, which reads extraction.extractFrom or extraction.duplicateFrom, and
// neighbors.spec.ts compares the two on each atlas of the registry. The identifier of an area without a country of its own
// starts with the first country of its extraction.cutFrom
/** The identifier of the country of the world that contains a territory of an atlas, from the identifier of the territory */
export function parentCountryId(territoryId: string): string {
  return territoryId.split('-')[0]!.padStart(3, '0')
}

/** The countries of the world without the countries that are a territory of the atlas */
export function neighborCountries(world: GeoJSON.FeatureCollection, atlasFeatures: readonly GeoJSON.Feature[]): GeoJSON.Feature[] {
  const territoryIds = new Set(atlasFeatures.map(feature => String(feature.properties?.id).padStart(3, '0')))
  return world.features.filter(feature => !territoryIds.has(String(feature.properties?.id)))
}

function isInBounds([longitude, latitude]: [number, number], [[west, south], [east, north]]: [[number, number], [number, number]]): boolean {
  const inLongitudes = west <= east ? longitude >= west && longitude <= east : longitude >= west || longitude <= east
  return inLongitudes && latitude >= south && latitude <= north
}

/** The territories drawn that are extracted from a neighbor country, such as the Southern Kurils from Russia */
export function islandsOfNeighbors(neighbors: readonly GeoJSON.Feature[], drawn: readonly GeoJSON.Feature[]): GeoJSON.Feature[] {
  return drawn.filter(({ properties }) => {
    const id = String(properties?.id ?? '')
    return id.includes('-') && neighbors.some(neighbor => neighbor.properties?.id === parentCountryId(id))
  })
}

/**
 * The neighbor countries without the islands that the map draws as territories. The neighbors come from coarser data than
 * the territories: a polygon is one of these islands when its centroid is in the bounds of the territory.
 */
export function withoutIslands(neighbors: readonly GeoJSON.Feature[], islands: readonly GeoJSON.Feature[]): readonly GeoJSON.Feature[] {
  return neighbors.map((neighbor) => {
    const bounds = islands.filter(({ properties }) => parentCountryId(String(properties?.id)) === neighbor.properties?.id).map(island => geoBounds(island))
    if (bounds.length === 0 || neighbor.geometry.type !== 'MultiPolygon') {
      return neighbor
    }
    const coordinates = neighbor.geometry.coordinates.filter((polygon) => {
      const centroid = geoCentroid({ type: 'Polygon', coordinates: polygon })
      return !bounds.some(box => isInBounds(centroid, box))
    })
    return { ...neighbor, geometry: { ...neighbor.geometry, coordinates } }
  })
}
