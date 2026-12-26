import type { AreaGeometry, AtlasTerritoriesInput, FeatureInput, MultiPolygonGeometry, Position, Ring } from '../src'
import { readdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { geoContains } from 'd3-geo'
import { feature } from 'topojson-client'
import { describe, expect, it } from 'vitest'
import { buildTerritories, createNaturalEarthSource } from '../src'
import { hasArea, rewindToD3 } from '../src/rewind'

interface Coast extends FeatureInput {
  properties: { code: string, sources: string[] }
  geometry: MultiPolygonGeometry
}

const require = createRequire(import.meta.url)

function countriesAt(resolution: '10m' | '50m'): FeatureInput[] {
  const topology = JSON.parse(readFileSync(require.resolve(`world-atlas/countries-${resolution}.json`), 'utf8'))
  return feature(topology, topology.objects.countries).features
}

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
  // The third square is 9° from the island at 50m, and outside no bounds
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

  it('replaces the geometry of a territory at every resolution with a coast that asks for it', () => {
    const misplaced = { ...coast, properties: { ...coast.properties, atEveryResolution: true } }

    for (const source of [createNaturalEarthSource(at50m, '50m', undefined, [misplaced]), createNaturalEarthSource(at50m, '110m', at50m, [misplaced])]) {
      expect(geometriesByCode(buildTerritories(atlas, source))['AA-I']).toEqual(coast.geometry)
    }
  })

  it('leaves the other coasts out at another resolution', () => {
    expect(buildTerritories(atlas, createNaturalEarthSource(at50m, '50m', undefined, coastlines)))
      .toEqual(buildTerritories(atlas, createNaturalEarthSource(at50m, '50m')))
    expect(buildTerritories(atlas, createNaturalEarthSource(at50m, '110m', at50m, coastlines)))
      .toEqual(buildTerritories(atlas, createNaturalEarthSource(at50m, '110m', at50m)))
  })
})

describe('configs/coastlines.json', () => {
  const coasts = JSON.parse(readFileSync('configs/coastlines.json', 'utf8')).features as Coast[]
  const [countries10m, countries50m] = [countriesAt('10m'), countriesAt('50m')]
  const atlases = readdirSync('configs/atlases')
    .map(file => JSON.parse(readFileSync(`configs/atlases/${file}`, 'utf8')) as AtlasTerritoriesInput & { id: string })
    .filter(({ territories }) => territories !== '*')

  it.each(atlases.map(atlas => [atlas.id, atlas] as const))('gives the territories of %s their coast, and leaves the others to Natural Earth', (_id, atlas) => {
    const territories = atlas.territories as Array<{ id: string, code: string, extraction?: { duplicateFrom?: string } }>
    const codeById = new Map(territories.flatMap(({ id, code }) => [[id, code], [code, code]]))
    const coastByCode = new Map(coasts.map(({ properties, geometry }) => [properties.code, geometry]))
    const without = geometriesByCode(buildTerritories(atlas, createNaturalEarthSource(countries10m, '10m', countries50m)))
    const withCoasts = geometriesByCode(buildTerritories(atlas, createNaturalEarthSource(countries10m, '10m', countries50m, coasts)))

    for (const { code, extraction } of territories) {
      const drawnCode = extraction?.duplicateFrom ? codeById.get(extraction.duplicateFrom)! : code
      expect(withCoasts[code], code).toEqual(coastByCode.get(drawnCode) ?? without[code])
    }
  // Each case builds its atlas twice at 10m, which takes 2.5 s in the CI for the United States
  }, 20_000)

  // The ends of two segments of the ring that cross or touch, except those along the antimeridian, where d3-geo joins the halves of an island
  function crossingOf(ring: Ring): Position[] | undefined {
    const side = ([ax, ay]: Position, [bx, by]: Position, [cx, cy]: Position) => Math.sign((bx! - ax!) * (cy! - ay!) - (by! - ay!) * (cx! - ax!))
    const last = ring.length - 2
    const segments = ring.slice(1)
      .map((end, index) => ({ index, a: ring[index]!, b: end }))
      .filter(({ a, b }) => Math.abs(a[0]!) !== 180 || a[0] !== b[0])
    for (const [position, { index, a, b }] of segments.entries()) {
      const crossed = segments.slice(position + 1).find(({ index: other, a: c, b: d }) =>
        other > index + 1 && !(index === 0 && other === last)
        && Math.max(a[0]!, b[0]!) >= Math.min(c[0]!, d[0]!) && Math.max(c[0]!, d[0]!) >= Math.min(a[0]!, b[0]!)
        && Math.max(a[1]!, b[1]!) >= Math.min(c[1]!, d[1]!) && Math.max(c[1]!, d[1]!) >= Math.min(a[1]!, b[1]!)
        && side(a, b, c) * side(a, b, d) <= 0 && side(c, d, a) * side(c, d, b) <= 0)
      if (crossed) {
        return [a, b, crossed.a, crossed.b]
      }
    }
    return undefined
  }

  // Natural Earth draws the atoll of Vanavana as a sliver, which the grid of its topology crosses
  const crossedRings: Record<string, number> = { 'FR-PF': 1 }

  it.each(coasts.map(coast => [coast.properties.code, coast.geometry] as const))('draws %s with closed rings that have an area, turn as d3-geo reads them and do not cross themselves', (code, geometry) => {
    expect(rewindToD3(geometry)).toEqual(geometry)
    for (const polygon of geometry.coordinates) {
      expect(hasArea(polygon)).toBe(true)
      for (const ring of polygon) {
        expect(ring.at(-1)).toEqual(ring[0])
      }
    }
    expect(geometry.coordinates.flat().filter(crossingOf)).toHaveLength(crossedRings[code] ?? 0)
  })

  it.each<[string, string, [number, number]]>([
    ['the west of Taveuni', 'FJ-MAIN', [179.95, -16.93]],
    ['the east of Taveuni', 'FJ-MAIN', [-179.95, -16.85]],
    ['Rabi', 'FJ-MAIN', [-179.96, -16.48]],
    ['the east end of Vanua Levu', 'FJ-MAIN', [179.95, -16.16]],
    ['Gozo', 'MT', [14.25, 36.05]],
    ['Tubuai', 'FR-PF', [-149.48, -23.38]],
    ['Vanavana', 'FR-PF', [-139.144, -20.804]],
    ['Tenararo', 'FR-PF', [-136.742, -21.3184]],
  ])('holds %s', (_place, code, point) => {
    expect(geoContains(coasts.find(({ properties }) => properties.code === code)!.geometry, point)).toBe(true)
  })
})
