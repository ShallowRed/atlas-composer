// The site reads the prepared topology, and its first display does not load preset-library: this rule copies the one of
// packages/preset-library/src/territories.ts, which reads extraction.extractFrom or extraction.duplicateFrom, and
// neighbors.spec.ts compares the two on each atlas of the registry
/** The identifier of the country of the world that contains a territory of an atlas, from the identifier of the territory */
export function parentCountryId(territoryId: string): string {
  return territoryId.split('-')[0]!.padStart(3, '0')
}

/** The countries of the world without the countries that contain a geometry of the atlas */
export function neighborCountries(world: GeoJSON.FeatureCollection, atlasFeatures: readonly GeoJSON.Feature[]): GeoJSON.Feature[] {
  const parents = new Set(atlasFeatures.flatMap((feature) => {
    const id = feature.properties?.id
    return id === undefined || id === null ? [] : [parentCountryId(String(id))]
  }))
  return world.features.filter(feature => !parents.has(String(feature.properties?.id)))
}
