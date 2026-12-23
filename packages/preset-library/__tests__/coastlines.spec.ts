import type { AreaGeometry, AtlasTerritoriesInput, FeatureInput, Ring } from '../src'
import { describe, expect, it } from 'vitest'
import { buildTerritories, createNaturalEarthSource } from '../src'

function geometriesByCode({ collection }: ReturnType<typeof buildTerritories>): Record<string, AreaGeometry> {
  return Object.fromEntries(collection.features.map(({ geometry, properties }) => [properties.code, geometry]))
}

describe('coasts of a Natural Earth source', () => {
  const square = (longitude: number, latitude: number, size = 1): Ring =>
    [[longitude, latitude], [longitude, latitude + size], [longitude + size, latitude + size], [longitude + size, latitude], [longitude, latitude]]
  const country = (rings: Ring[]): FeatureInput => ({ type: 'Feature', id: '001', properties: { name: 'Main' }, geometry: { type: 'MultiPolygon', coordinates: rings.map(ring => [ring]) } })
  const territory = (code: string, extraction?: object) => ({ id: code === 'AA' ? '001' : code, code, name: code, iso: 'AAA', bounds: [[-5, -5], [25, 15]], ...(extraction && { extraction }) })
  const atlas = {
    territories: [territory('AA'), territory('AA-I', { extractFrom: '001', polygonIndices: [1] }), territory('AA-J', { duplicateFrom: 'AA-I' })],
  } as AtlasTerritoriesInput

  const at50m = [country([square(0, 0), square(10, 0)])]
  // The third square is far from the polygons at 50m and outside the bounds: the build leaves it out, next to AA-I, the nearest territory
  const at10m = [country([square(0, 0), square(10, 0), square(60, 0)])]
  const coast = { type: 'Feature', properties: { code: 'AA-I' }, geometry: { type: 'MultiPolygon', coordinates: [[square(10.1, 0.1, 0.5)], [square(11, 1, 0.2)]] } }
  const islet = { type: 'Feature', properties: { code: 'AA-I' }, geometry: { type: 'Polygon', coordinates: [square(12, 2, 0.1)] } }
  const otherAtlas = { type: 'Feature', properties: { code: 'BB' }, geometry: { type: 'Polygon', coordinates: [square(20, 10)] } }
  const coastlines = { features: [coast, otherAtlas] }

  it('replaces the geometry of a territory and of its copy at 10m, and keeps the other territories', () => {
    const without = buildTerritories(atlas, createNaturalEarthSource(at10m, '10m', at50m))
    const withCoasts = buildTerritories(atlas, createNaturalEarthSource(at10m, '10m', at50m, coastlines))

    expect(without.leftOutPolygons.map(({ code }) => code)).toEqual(['AA-I'])
    expect(withCoasts.leftOutPolygons).toEqual(without.leftOutPolygons)
    expect(geometriesByCode(withCoasts)).toEqual({ ...geometriesByCode(without), 'AA-I': coast.geometry, 'AA-J': coast.geometry })
  })

  it('gathers the coasts that share a code, and keeps the territory when its coast is empty', () => {
    const emptyCoast = { type: 'Feature', properties: { code: 'AA' }, geometry: { type: 'MultiPolygon', coordinates: [] } }
    const without = geometriesByCode(buildTerritories(atlas, createNaturalEarthSource(at10m, '10m', at50m)))
    const gathered = geometriesByCode(buildTerritories(atlas, createNaturalEarthSource(at10m, '10m', at50m, { features: [coast, emptyCoast, islet] })))

    expect(gathered['AA-I']).toEqual({ type: 'MultiPolygon', coordinates: [...coast.geometry.coordinates, islet.geometry.coordinates] })
    expect(gathered.AA).toEqual(without.AA)
  })

  it('leaves the coasts out at another resolution', () => {
    expect(buildTerritories(atlas, createNaturalEarthSource(at50m, '50m', undefined, coastlines)))
      .toEqual(buildTerritories(atlas, createNaturalEarthSource(at50m, '50m')))
    expect(buildTerritories(atlas, createNaturalEarthSource(at50m, '110m', at50m, coastlines)))
      .toEqual(buildTerritories(atlas, createNaturalEarthSource(at50m, '110m', at50m)))
  })
})
