import type { AtlasTerritoriesInput, BuiltTerritories, CutInput, FeatureInput, TerritoryInput } from '../src'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { geoArea, geoBounds } from 'd3-geo'
import { feature } from 'topojson-client'
import { describe, expect, it } from 'vitest'
import { buildTerritories, createNaturalEarthSource, hasArea, TerritoryBuildError } from '../src'
import { crossingOf } from './rings'

const require = createRequire(import.meta.url)
const TOPOLOGY_PATHS = {
  '10m': require.resolve('world-atlas/countries-10m.json'),
  '50m': require.resolve('world-atlas/countries-50m.json'),
  '110m': require.resolve('world-atlas/countries-110m.json'),
} as const
type Resolution = keyof typeof TOPOLOGY_PATHS

const naturalEarthFeatures = new Map<Resolution, FeatureInput[]>()
function naturalEarthFeaturesOf(resolution: Resolution) {
  if (!naturalEarthFeatures.has(resolution)) {
    const topology = JSON.parse(readFileSync(TOPOLOGY_PATHS[resolution], 'utf8'))
    naturalEarthFeatures.set(resolution, feature(topology, topology.objects.countries).features)
  }
  return naturalEarthFeatures.get(resolution)!
}
function naturalEarth(resolution: Resolution) {
  return createNaturalEarthSource(naturalEarthFeaturesOf(resolution), resolution)
}
// A source at 10m, whose polygons the build attaches to the extraction rules of 50m
function naturalEarth10m() {
  return createNaturalEarthSource(naturalEarthFeaturesOf('10m'), '10m', naturalEarthFeaturesOf('50m'))
}

// The polygons of Natural Earth 10m without counterpart at 50m, farther than 50 km and outside the bounds of their territory
const LEFT_OUT_AT_10M: Record<string, Record<string, number>> = {
  'africa': { MU: 2, SC: 8 },
  'africa-claimed': { MU: 2, SC: 8 },
  'brazil': {},
  'chile': { 'CL-JF': 3, 'CL-IP': 1 },
  'ecuador': { 'EC-W': 5 },
  'equatorial-guinea': {},
  'europe': { 'IT': 2, 'PT-30': 2, 'ES': 3, 'FR-PF': 1, 'FR-NC': 1, 'NO': 1, 'GB': 2 },
  'fiji': {},
  'france': { 'FR-PF': 1, 'FR-NC': 1, 'FR-TF': 7 },
  'japan': { 'JP-OGA': 6 },
  'kiribati': {},
  'macaronesia': { 'PT-30': 2, 'ES-CONT': 3 },
  'malaysia': {},
  'new-zealand': { 'NZ-CIT': 1, 'NZ-MAIN': 2 },
  'norway': { 'NO-MAIN': 1 },
  'pacific': { 'FR-NC': 1, 'FR-PF': 1, 'US-AS': 2, 'US-MP': 3 },
  'portugal': { 'PT-30': 2 },
  'south-africa': {},
  'south-west-indian-ocean': { MU: 2, SC: 8 },
  'spain': { 'ES-CONT': 3 },
  'usa': { 'US-HI': 6, 'US-AS': 4, 'US-MP': 3 },
}

// The territories whose islands Natural Earth draws at 10m only
const DRAWN_AT_10M_ONLY: Record<string, string[]> = {
  'brazil': ['BR-FN', 'BR-SPP', 'BR-TMV'],
  'equatorial-guinea': ['GQ-AN'],
  'japan': ['JP-SEN', 'JP-DOK'],
  'pacific': ['TV', 'US-AS-M'],
}

// The territories that Natural Earth leaves out at 110m, with the copy FR-PF-2 of FR-PF
const NOT_DRAWN_AT_110M: Record<string, string[]> = {
  'africa': ['CV', 'KM', 'MU', 'SC', 'ST'],
  'africa-claimed': ['CV', 'KM', 'MU', 'SC', 'ST', 'XD-HAL', 'XD-ABY', 'XD-ILE'],
  'brazil': ['BR-FN', 'BR-SPP', 'BR-TMV'],
  'chile': ['CL-JF', 'CL-IP'],
  'ecuador': ['EC-W'],
  'equatorial-guinea': ['GQ-BI', 'GQ-AN'],
  'europe': ['MT', 'FR-GP', 'FR-MQ', 'FR-RE', 'FR-YT', 'FR-MF', 'FR-PM', 'FR-WF', 'FR-PF', 'PT-30', 'PT-20', 'ES-CN', 'NL-BQ1', 'NL-BQ2', 'NL-BQ3', 'NO-22'],
  'fiji': ['FJ-R', 'FJ-CR'],
  'france': ['FR-GP', 'FR-MQ', 'FR-RE', 'FR-YT', 'FR-BL', 'FR-MF', 'FR-PM', 'FR-WF', 'FR-PF', 'FR-PF-2'],
  'japan': ['JP-SEN', 'JP-RYU', 'JP-OGA', 'JP-KUR', 'JP-DOK'],
  'kiribati': ['KI-G', 'KI-BA', 'KI-P', 'KI-LN', 'KI-LS'],
  'macaronesia': ['PT-20', 'PT-30', 'ES-CN', 'CV'],
  'malaysia': [],
  'new-zealand': ['NZ-CIT', 'NZ-SUB', 'TK'],
  'norway': ['NO-22'],
  'pacific': ['FJ-R', 'FJ-CR', 'PW', 'FM', 'US-GU', 'US-MP', 'MH', 'NR', 'KI-G', 'KI-BA', 'KI-P', 'KI-LN', 'KI-LS', 'TV', 'TK', 'FR-WF', 'WS', 'US-AS', 'US-AS-M', 'TO', 'NU', 'CK', 'FR-PF', 'PN'],
  'portugal': ['PT-30', 'PT-20'],
  'south-africa': ['ZA-PE'],
  'south-west-indian-ocean': ['KM', 'FR-YT', 'MU', 'FR-RE', 'SC'],
  'spain': ['ES-CN'],
  'usa': ['US-VI', 'US-GU', 'US-AS', 'US-MP'],
}

const registry = JSON.parse(readFileSync('configs/atlas-registry.json', 'utf8')) as { atlases: Array<{ id: string, configPath: string }> }
function atlasConfig(id: string): AtlasTerritoriesInput {
  const entry = registry.atlases.find(atlas => atlas.id === id)!
  return JSON.parse(readFileSync(`configs/${entry.configPath.replace('./', '')}`, 'utf8'))
}

function issuesOf(run: () => unknown) {
  try {
    run()
  }
  catch (error) {
    if (error instanceof TerritoryBuildError)
      return error.issues
    throw error
  }
  throw new Error('The build did not fail')
}

function square(lon: number, lat: number, counterclockwise: boolean) {
  const ring = [[lon, lat], [lon + 1, lat], [lon + 1, lat + 1], [lon, lat + 1], [lon, lat]]
  return counterclockwise ? ring : ring.reverse()
}

describe('buildTerritories', () => {
  it.each(registry.atlases.map(atlas => atlas.id))('builds every territory of %s from Natural Earth', (id) => {
    const config = atlasConfig(id)
    const { collection } = buildTerritories(config, naturalEarth(config.territories === '*' ? '110m' : '50m'))

    if (config.territories !== '*') {
      const drawnAt10mOnly = DRAWN_AT_10M_ONLY[id] ?? []
      expect(collection.features.map(territory => territory.properties.code).sort())
        .toEqual(config.territories.map(territory => territory.code).filter(code => !drawnAt10mOnly.includes(code)).sort())
    }
    for (const territory of collection.features) {
      expect(geoArea(territory)).toBeLessThanOrEqual(2 * Math.PI)
    }
  })

  it.each(registry.atlases.map(atlas => atlas.id).filter(id => id !== 'world'))('names the territories of %s without polygon at 110m', (id) => {
    const config = atlasConfig(id)
    const { collection, emptyTerritories } = buildTerritories(config, createNaturalEarthSource(naturalEarthFeaturesOf('110m'), '110m', naturalEarthFeaturesOf('50m')))

    expect(emptyTerritories).toEqual(NOT_DRAWN_AT_110M[id])
    expect(collection.features).toHaveLength(config.territories.length - emptyTerritories.length)
  })

  it('refuses another resolution than 50m for an atlas with extraction rules, without the features of 50m', () => {
    expect(issuesOf(() => buildTerritories(atlasConfig('france'), naturalEarth('110m')))).toEqual({ unsupportedResolution: '110m' })
    expect(issuesOf(() => buildTerritories(atlasConfig('france'), naturalEarth('10m')))).toEqual({ unsupportedResolution: '10m' })
  })

  describe('at 10m, with the features of 50m', () => {
    // A country whose polygons have the given exterior rings
    const country = (rings: number[][][], id = '001'): FeatureInput => ({ type: 'Feature', id, properties: { name: 'Main' }, geometry: { type: 'MultiPolygon', coordinates: rings.map(ring => [ring]) } })

    const listed = registry.atlases.map(atlas => atlas.id).filter(id => atlasConfig(id).territories !== '*')

    it.each(listed)('builds the territories of %s within their 50m extent and their bounds', (id) => {
      const config = atlasConfig(id)
      const territories = config.territories as TerritoryInput[]
      const at50m = buildTerritories(config, naturalEarth('50m')).collection.features
      const { collection } = buildTerritories(config, naturalEarth10m())

      expect(collection.features.map(territory => territory.properties.code).sort()).toEqual(territories.map(territory => territory.code).sort())
      for (const territory of collection.features) {
        const [[west, south], [east, north]] = geoBounds(territory)
        const [[minLon, minLat], [maxLon, maxLat]] = territories.find(candidate => candidate.code === territory.properties.code)!.bounds as number[][]
        const territoryAt50m = at50m.find(candidate => candidate.properties.code === territory.properties.code)
        const [[west50, south50], [east50, north50]] = territoryAt50m ? geoBounds(territoryAt50m) : [[minLon!, minLat!], [maxLon!, maxLat!]]
        // 50 km is 0.45° of latitude, and 1° of longitude at 64° of latitude
        expect(south, territory.properties.code).toBeGreaterThanOrEqual(Math.min(south50, minLat!) - 0.5)
        expect(north, territory.properties.code).toBeLessThanOrEqual(Math.max(north50, maxLat!) + 0.5)
        // geoBounds gives west > east for a territory that crosses the antimeridian
        if (west <= east && west50 <= east50) {
          expect(west, territory.properties.code).toBeGreaterThanOrEqual(Math.min(west50, minLon!) - 1)
          expect(east, territory.properties.code).toBeLessThanOrEqual(Math.max(east50, maxLon!) + 1)
        }
        expect(geoArea(territory)).toBeLessThanOrEqual(2 * Math.PI)
      }
    })

    it.each(listed)('leaves out the islets of %s that 50m lacks, far from their territory', (id) => {
      const { leftOutPolygons } = buildTerritories(atlasConfig(id), naturalEarth10m())

      const counts: Record<string, number> = {}
      for (const { code } of leftOutPolygons) {
        counts[code] = (counts[code] ?? 0) + 1
      }
      expect(counts).toEqual(LEFT_OUT_AT_10M[id])
    })

    it('gives the parent every polygon of an id whose polygons are flat at 50m', () => {
      const config = { territories: [{ id: '1', code: 'MAIN', name: 'Main', iso: 'MAI', bounds: [[0, 0], [10, 10]] }] }
      const flat = [[1, 1], [2, 2], [3, 3], [1, 1]]
      const source = createNaturalEarthSource([country([square(1, 1, false)])], '10m', [country([flat, flat])])

      const { collection } = buildTerritories(config, source)

      expect(collection.features[0]!.geometry.coordinates).toEqual([[square(1, 1, false)]])
    })

    it('gives an island without counterpart at 50m to the territory whose bounds contain it, which 50m leaves out', () => {
      const config = {
        territories: [
          { id: '1', code: 'MAIN', name: 'Main', iso: 'MAI', bounds: [[0, 0], [10, 10]] },
          { id: '1-I', code: 'ISLAND', name: 'Island', iso: 'MAI', bounds: [[30, 30], [31, 31]], extraction: { extractFrom: '1' } },
        ],
      }
      const island = [[30.2, 30.2], [30.2, 30.3], [30.3, 30.3], [30.3, 30.2], [30.2, 30.2]]
      const features50m = [country([square(1, 1, false), square(3, 3, false)])]
      const source = createNaturalEarthSource([country([square(1, 1, false), square(3, 3, false), island])], '10m', features50m)

      const { collection, leftOutPolygons, emptyTerritories } = buildTerritories(config, source)
      const at50m = buildTerritories(config, createNaturalEarthSource(features50m, '50m'))

      expect(collection.features.find(territory => territory.properties.code === 'ISLAND')?.geometry.coordinates).toEqual([[island]])
      expect(leftOutPolygons).toEqual([])
      expect(emptyTerritories).toEqual([])
      expect(at50m.collection.features.map(territory => territory.properties.code)).toEqual(['MAIN'])
      expect(at50m.emptyTerritories).toEqual(['ISLAND'])

      const copy = { id: '1-C', code: 'COPY', name: 'Copy', iso: 'MAI', bounds: [[30, 30], [31, 31]], extraction: { duplicateFrom: 'ISLAND' } }
      expect(buildTerritories({ territories: [...config.territories, copy] }, createNaturalEarthSource(features50m, '50m')).emptyTerritories).toEqual(['ISLAND', 'COPY'])
    })

    it('attaches an islet without counterpart at 50m to the territory of the nearest polygon', () => {
      const config = {
        territories: [
          { id: '1', code: 'MAIN', name: 'Main', iso: 'MAI', bounds: [[0, 0], [10, 10]] },
          { id: '1-I', code: 'ISLAND', name: 'Island', iso: 'MAI', bounds: [[20.4, 20.4], [21.6, 21.6]], extraction: { extractFrom: '1', polygonIndices: [1] } },
        ],
      }
      // Outside the bounds of ISLAND, 34 km from its nearest vertex
      const islet = [[21.7, 21.7], [21.7, 21.75], [21.75, 21.75], [21.75, 21.7], [21.7, 21.7]]
      const farIslet = [[40, 40], [40, 40.1], [40.1, 40.1], [40.1, 40], [40, 40]]
      // In the bounds of MAIN, 300 km from its polygon
      const islandInBounds = [[8, 8], [8, 8.1], [8.1, 8.1], [8.1, 8], [8, 8]]
      const source = createNaturalEarthSource(
        [country([square(1, 1, false), square(20.5, 20.5, false), islet, farIslet, islandInBounds])],
        '10m',
        [country([square(1, 1, false), square(20.5, 20.5, false)])],
      )

      const { collection, leftOutPolygons } = buildTerritories(config, source)

      expect(collection.features.find(territory => territory.properties.code === 'ISLAND')?.geometry.coordinates).toEqual([[square(20.5, 20.5, false)], [islet]])
      expect(collection.features.find(territory => territory.properties.code === 'MAIN')?.geometry.coordinates).toEqual([[square(1, 1, false)], [islandInBounds]])
      expect(leftOutPolygons.map(({ code }) => code)).toEqual(['ISLAND'])
    })

    describe('with an island extracted from a country that is not a territory', () => {
      const config = {
        territories: [
          { id: '1', code: 'MAIN', name: 'Main', iso: 'MAI', bounds: [[0, 0], [10, 10]] },
          { id: '2-I', code: 'ISLAND', name: 'Island', iso: 'NEI', bounds: [[20.4, 20.4], [21.6, 21.6]], extraction: { extractFrom: '2' } },
        ],
      }
      const main = country([square(1, 1, false)])
      const islet = (longitude: number, latitude: number) => [[longitude, latitude], [longitude, latitude + 0.05], [longitude + 0.05, latitude + 0.05], [longitude + 0.05, latitude], [longitude, latitude]]
      const codesAndPolygons = ({ collection }: ReturnType<typeof buildTerritories>) => collection.features.map(({ properties, geometry }) => [properties.code, geometry.coordinates])

      it('extracts the island and none of the other polygons of the country', () => {
        const neighbor50m = country([square(30, 30, false), square(20.5, 20.5, false)], '002')
        const nearTheIsland = islet(21.7, 21.7)
        const neighbor10m = country([square(30, 30, false), square(20.5, 20.5, false), nearTheIsland, islet(31.1, 31.1), islet(50, 50), islet(15, 15)], '002')

        expect(codesAndPolygons(buildTerritories(config, createNaturalEarthSource([main, neighbor50m], '50m'))))
          .toEqual([['MAIN', [[square(1, 1, false)]]], ['ISLAND', [[square(20.5, 20.5, false)]]]])
        const at10m = buildTerritories(config, createNaturalEarthSource([main, neighbor10m], '10m', [main, neighbor50m]))
        expect(codesAndPolygons(at10m)).toEqual([['MAIN', [[square(1, 1, false)]]], ['ISLAND', [[square(20.5, 20.5, false)], [nearTheIsland]]]])
        // The islet far from both is nearest to the island; the one far from the rest of the country is not a loss of the atlas
        expect(at10m.leftOutPolygons.map(({ code }) => code)).toEqual(['ISLAND'])
      })

      it('extracts an island drawn at 10m only, and nothing from a country of one polygon', () => {
        const neighbor50m: FeatureInput = { type: 'Feature', id: '002', properties: { name: 'Neighbor' }, geometry: { type: 'Polygon', coordinates: [square(30, 30, false)] } }
        const neighbor10m = country([square(30, 30, false), islet(21, 21)], '002')

        const at50m = buildTerritories(config, createNaturalEarthSource([main, neighbor50m], '50m'))
        expect(codesAndPolygons(at50m)).toEqual([['MAIN', [[square(1, 1, false)]]]])
        expect(at50m.emptyTerritories).toEqual(['ISLAND'])
        for (const rules of [[main, neighbor50m], [main]]) {
          expect(codesAndPolygons(buildTerritories(config, createNaturalEarthSource([main, neighbor10m], '10m', rules))))
            .toEqual([['MAIN', [[square(1, 1, false)]]], ['ISLAND', [[islet(21, 21)]]]])
        }
      })
    })
  })

  it('reads aligned points far from the origin as a ring without area', () => {
    expect(hasArea([[[-179, 80], [-178.7, 80.3], [-178.4, 80.6], [-179, 80]]])).toBe(false)
  })

  it('reads a ring round a pole along one latitude as a ring with an area', () => {
    expect(hasArea([[[-180, -89.999], [90, -89.999], [0, -89.999], [-90, -89.999], [-180, -89.999]]])).toBe(true)
  })

  it.each(['10m', '50m', '110m'] as const)('gives the world a territory per id at %s', (resolution) => {
    const { collection, skippedFeatures } = buildTerritories(atlasConfig('world'), naturalEarth(resolution))
    const codes = collection.features.map(territory => territory.properties.code)

    expect(new Set(codes).size).toBe(codes.length)
    expect(collection.features.every(territory => territory.properties.name !== '')).toBe(true)
    expect(skippedFeatures).toEqual([])
    expect(codes).toEqual(expect.arrayContaining(['WD-Kosovo', 'WD-Somaliland', 'WD-N. Cyprus']))
    if (resolution !== '110m') {
      expect(codes).toContain('WD-Siachen Glacier')
      expect(collection.features.find(territory => territory.properties.code === 'WD-036')?.properties.name).toBe('Australia')
    }
    for (const territory of collection.features) {
      expect(geoArea(territory)).toBeLessThanOrEqual(2 * Math.PI)
    }
  })

  it.each([['japan', ['JP-KUR']], ['africa-claimed', ['EH', 'SO-SL', 'XD-HAL', 'XD-ABY', 'XD-ILE']]])('marks the territories of %s claimed by several governments, and no other', (id, codes) => {
    const { collection } = buildTerritories(atlasConfig(id), naturalEarth('50m'))

    expect(Object.fromEntries(collection.features.filter(({ properties }) => 'claimed' in properties).map(({ properties }) => [properties.code, properties.claimed])))
      .toEqual(Object.fromEntries(codes.map(code => [code, true])))
  })

  it('gives a feature of the world without id its name as id, and leaves out an id without name', () => {
    const feature = (id: string | undefined, name: string, lon: number): FeatureInput => ({
      type: 'Feature',
      ...(id !== undefined && { id }),
      properties: { name },
      geometry: { type: 'Polygon', coordinates: [square(lon, 0, false)] },
    })
    const source = createNaturalEarthSource([feature(undefined, 'Kosovo', 0), feature('999', '', 2), feature('998', '', 4), feature('998', 'Named', 6)], '110m')

    const { collection, skippedFeatures } = buildTerritories(atlasConfig('world'), source)

    expect(collection.features.map(territory => [territory.properties.code, territory.properties.name])).toEqual([['WD-Kosovo', 'Kosovo'], ['WD-998', 'Named']])
    expect(skippedFeatures).toEqual(['WD-999'])
  })

  it('names the polygon indices out of range', () => {
    const config = {
      territories: [
        { id: '1', code: 'MAIN', name: 'Main', iso: 'MAI', bounds: [[0, 0], [10, 10]], center: [5, 5] },
        { id: '1-I', code: 'ISLAND', name: 'Island', iso: 'MAI', bounds: [[20, 20], [22, 22]], center: [21, 21], extraction: { extractFrom: '1', polygonIndices: [5] } },
      ],
    }
    const source = createNaturalEarthSource([{
      type: 'Feature',
      id: '001',
      properties: { name: 'Main' },
      geometry: { type: 'MultiPolygon', coordinates: [[square(1, 1, false)], [square(3, 3, false)]] },
    }], '50m')

    expect(issuesOf(() => buildTerritories(config, source))).toEqual({ outOfRangeIndices: [{ code: 'ISLAND', index: 5 }] })
  })

  it('names a duplicated territory whose source is missing', () => {
    const config = {
      territories: [
        { id: '1', code: 'MAIN', name: 'Main', iso: 'MAI', bounds: [[0, 0], [10, 10]] },
        { id: '1-C', code: 'COPY', name: 'Copy', iso: 'MAI', bounds: [[0, 0], [10, 10]], extraction: { duplicateFrom: 'NONE' } },
      ],
    }
    const source = createNaturalEarthSource([{ type: 'Feature', id: '001', properties: { name: 'Main' }, geometry: { type: 'Polygon', coordinates: [square(1, 1, false)] } }], '50m')

    expect(issuesOf(() => buildTerritories(config, source))).toEqual({ missingDuplicateSources: ['COPY'] })
  })

  describe('with areas cut from the countries', () => {
    const box = (west: number, south: number, east: number, north: number) => [[west, south], [west, north], [east, north], [east, south], [west, south]]
    const country = (id: string, ring: number[][]): FeatureInput => ({ type: 'Feature', id, properties: { name: id }, geometry: { type: 'Polygon', coordinates: [ring] } })
    const territory = (id: string, code: string, cutFrom?: CutInput[]): TerritoryInput => ({ id, code, name: code, iso: 'AAA', bounds: [[0, 0], [8, 4]], ...(cutFrom && { extraction: { cutFrom } }) })
    const eastOf = (longitude: number, country = '001'): CutInput => ({ country, inside: [3.5, 1], line: [[longitude, 0], [longitude, 4]], resolutions: ['50m'] })
    const features = [country('001', box(0, 0, 4, 4)), country('002', box(4, 0, 8, 4))]
    const build = (cutFrom: CutInput[], { id = '001-X', resolution = '50m' } = {}) =>
      buildTerritories({ territories: [territory('1', 'AA'), ...(id === '2' ? [] : [territory('2', 'BB')]), territory(id, 'XD-A', cutFrom)] }, createNaturalEarthSource(features, resolution))
    const boxOf = ({ collection }: BuiltTerritories, code: string) => {
      const { geometry } = collection.features.find(({ properties }) => properties.code === code)!
      return { polygons: geometry.type === 'MultiPolygon' ? geometry.coordinates.length : 1, bounds: geoBounds(geometry).map(point => point.map(Math.round)) }
    }

    it('gives the area to its territory, takes it from the country and leaves the source as it is', () => {
      const before = structuredClone(features)
      const built = build([eastOf(3)])

      expect(built.collection.features.map(({ properties }) => properties.code)).toEqual(['AA', 'BB', 'XD-A'])
      expect(boxOf(built, 'AA').bounds).toEqual([[0, 0], [3, 4]])
      expect(boxOf(built, 'XD-A').bounds).toEqual([[3, 0], [4, 4]])
      expect(features).toEqual(before)
    })

    it('joins the areas of several countries, and the country of the territory itself, without a border inside', () => {
      const west = { ...eastOf(5, '002'), inside: [4.5, 1] }

      expect(boxOf(build([eastOf(3), west]), 'XD-A')).toEqual({ polygons: 1, bounds: [[3, 0], [5, 4]] })
      expect(boxOf(build([eastOf(3)], { id: '2' }), 'XD-A')).toEqual({ polygons: 1, bounds: [[3, 0], [8, 4]] })
    })

    it.each([['10m', '50m'], ['50m', '10m'], ['110m', '50m']])('leaves the area to the country at %s when the line names %s', (resolution, named) => {
      const built = build([{ ...eastOf(3), resolutions: [named] }], { resolution })

      expect(boxOf(built, 'AA').bounds).toEqual([[0, 0], [4, 4]])
      expect(built.emptyTerritories).toEqual(['XD-A'])
    })

    it.each(['10m', '50m'] as const)('gives africa-claimed the areas claimed by several governments at %s, without a gap nor an overlap', (resolution) => {
      const config = atlasConfig('africa-claimed')
      const territories = config.territories as TerritoryInput[]
      const whole = { territories: territories.filter(({ id }) => !id.includes('-')).map(({ extraction, ...territory }) => territory) }
      const source = resolution === '10m' ? naturalEarth10m() : naturalEarth('50m')
      const { collection, emptyTerritories } = buildTerritories(config, source)
      const squareKilometers = (features: BuiltTerritories['collection']['features']) => features.reduce((total, territory) => total + geoArea(territory), 0) * 6371 ** 2
      const areaOf = (code: string) => squareKilometers(collection.features.filter(({ properties }) => properties.code === code))
      const changed = new Set(territories.flatMap(({ code, extraction }) => extraction?.cutFrom ? [code] : []).concat('EG', 'KE', 'MA', 'SD', 'SS'))

      expect(emptyTerritories).toEqual([])
      expect(Math.abs(squareKilometers(collection.features) - squareKilometers(buildTerritories(whole, source).collection.features))).toBeLessThan(1)
      for (const [code, area] of Object.entries({ 'EH': 268700, 'XD-HAL': 18170, 'XD-ABY': 10880, 'XD-ILE': 9640 })) {
        expect(Math.abs(areaOf(code) / area - 1), code).toBeLessThan(0.01)
      }
      for (const { geometry, properties: { code } } of collection.features.filter(({ properties }) => changed.has(properties.code))) {
        const polygons = geometry.type === 'MultiPolygon' ? geometry.coordinates : [geometry.coordinates]
        expect(polygons.flat().map(crossingOf).filter(Boolean), code).toEqual([])
        if (code === 'EH' || code === 'XD-ILE')
          expect(polygons, code).toHaveLength(1)
      }
    })

    it('gives each side of the line the holes that it surrounds', () => {
      const holed: FeatureInput = { ...features[0]!, geometry: { type: 'Polygon', coordinates: [box(0, 0, 4, 4), box(1, 1, 2, 2).reverse(), box(3.2, 1, 3.4, 2).reverse()] } }
      const { collection } = buildTerritories({ territories: [territory('1', 'AA'), territory('001-X', 'XD-A', [eastOf(3)])] }, createNaturalEarthSource([holed], '50m'))

      expect(collection.features.map(({ geometry }) => (geometry.coordinates as number[][][][])[0]!.slice(1).map(ring => Math.min(...ring.map(([x]) => x!))))).toEqual([[1], [3.2]])
    })

    it('names a country that the source lacks, whose line names another resolution', () => {
      expect(issuesOf(() => build([eastOf(3)], { id: '9', resolution: '10m' }))).toEqual({ missingCodes: ['XD-A'] })
    })

    it('names the territories whose line does not cut its country', () => {
      const far = { ...eastOf(3), line: [[3, 1], [3, 4]] }

      for (const failed of [eastOf(3, '009'), { ...eastOf(3), inside: [6, 1] }, far]) {
        expect(issuesOf(() => build([failed]))).toEqual({ failedCuts: ['XD-A'] })
      }
    })
  })

  it('gives an atlas territory every feature of its Natural Earth id', () => {
    const config = {
      territories: [{ id: '36', code: 'AU', name: 'Australia', iso: 'AUS', bounds: [[112, -44], [154, -10]], center: [134, -25] }],
    }
    const sharedId = naturalEarth('50m').features.filter(feature => feature.id === '036')

    const { collection } = buildTerritories(config, naturalEarth('50m'))

    const polygonCount = sharedId.reduce((count, feature) => count + (feature.geometry?.type === 'MultiPolygon' ? feature.geometry.coordinates.length : 1), 0)
    expect(sharedId.map(feature => feature.properties?.name)).toEqual(['Australia', 'Ashmore and Cartier Is.'])
    expect(collection.features[0]!.geometry.coordinates.length).toBe(polygonCount)
    expect(collection.features[0]!.properties.name).toBe('Australia')
  })

  it('extracts a territory by its bounds when its rule has no polygon indices', () => {
    const config = {
      territories: [
        { id: '1', code: 'MAIN', name: 'Main', iso: 'MAI', bounds: [[0, 0], [10, 10]], center: [5, 5] },
        { id: '1-I', code: 'ISLAND', name: 'Island', iso: 'MAI', bounds: [[20, 20], [22, 22]], center: [21, 21], extraction: { extractFrom: '1' } },
      ],
    }
    const source = createNaturalEarthSource([{
      type: 'Feature',
      id: '001',
      properties: { name: 'Main' },
      geometry: { type: 'MultiPolygon', coordinates: [[square(1, 1, false)], [square(20.5, 20.5, false)]] },
    }], '50m')

    const { collection } = buildTerritories(config, source)

    expect(collection.features.find(territory => territory.properties.code === 'ISLAND')?.geometry.coordinates).toEqual([[square(20.5, 20.5, false)]])
    expect(collection.features.find(territory => territory.properties.code === 'MAIN')?.geometry.coordinates).toEqual([[square(1, 1, false)]])
  })

  it.each([
    ['takes', [[174.5, -21.8], [-178.2, -12.4]], true],
    ['leaves out', [[174.5, -21.8], [180, -12.4]], false],
    ['leaves out', [[-180, -21.8], [-178.2, -12.4]], false],
  ] as const)('%s the polygon of Fiji whose ring goes from 180 to -180 with the bounds %j', (_verb, bounds, takes) => {
    const config = {
      territories: [
        { id: '242', code: 'FJ', name: 'Fiji', iso: 'FJI', bounds: [[-180, -21.8], [180, -12.4]] },
        { id: '242-B', code: 'FJ-B', name: 'Box', iso: 'FJI', bounds, extraction: { extractFrom: '242' } },
      ],
    }
    const { collection } = buildTerritories(config, naturalEarth('50m'))
    const box = collection.features.find(territory => territory.properties.code === 'FJ-B')
    const polygons = box ? (box.geometry.type === 'MultiPolygon' ? box.geometry.coordinates : [box.geometry.coordinates]) : []
    const acrossAntimeridian = polygons.some(([ring]) => ring!.some(([lon]) => lon === 180) && ring!.some(([lon]) => lon === -180))

    expect(acrossAntimeridian).toBe(takes)
  })

  describe('features by code', () => {
    const portugal = atlasConfig('portugal')
    const byCode = (features: FeatureInput[]) => ({ kind: 'by-code' as const, features })
    const territory = (code: string, ring: number[][]): FeatureInput => ({ type: 'Feature', properties: { code }, geometry: { type: 'Polygon', coordinates: [ring] } })

    it('gathers the features of a code and orients the rings of RFC 7946 as d3-geo reads them', () => {
      const { collection } = buildTerritories(portugal, byCode([
        territory('PT-CONT', square(-9, 38, true)),
        territory('PT-CONT', square(-8, 40, true)),
        territory('PT-30', square(-17, 32, true)),
        territory('PT-20', square(-28, 38, false)),
      ]))

      const mainland = collection.features.find(feature => feature.properties.code === 'PT-CONT')!
      expect(mainland.geometry.coordinates).toEqual([[square(-9, 38, false)], [square(-8, 40, false)]])
      expect(mainland.properties).toEqual({ id: '620', code: 'PT-CONT', name: 'Mainland Portugal', iso: 'PRT' })
      for (const feature of collection.features) {
        expect(geoArea(feature)).toBeLessThan(0.01)
      }
    })

    it('names the unknown and the missing codes', () => {
      expect(issuesOf(() => buildTerritories(portugal, byCode([territory('XX', square(0, 0, true))])))).toEqual({ unknownCodes: ['XX'] })
      expect(issuesOf(() => buildTerritories(portugal, byCode([territory('PT-CONT', square(-9, 38, true))])))).toEqual({ missingCodes: ['PT-30', 'PT-20'] })
    })

    it('refuses a ring that crosses the antimeridian and an atlas of every country', () => {
      const wide = [[170, 0], [-170, 0], [-170, 1], [170, 1], [170, 0]]
      expect(issuesOf(() => buildTerritories(portugal, byCode([territory('PT-CONT', wide)])))).toEqual({ antimeridianRings: ['PT-CONT'] })
      expect(issuesOf(() => buildTerritories(atlasConfig('world'), byCode([])))).toEqual({ byCodeOnWildcard: true })
      expect(() => buildTerritories({ territories: 'all' }, byCode([]))).toThrow('a list or "*"')
      expect(issuesOf(() => buildTerritories(portugal, byCode([{ properties: { code: 'PT-CONT' }, geometry: { type: 'Point', coordinates: [0, 0] } }])))).toEqual({ missingCodes: ['PT-CONT', 'PT-30', 'PT-20'] })
    })
  })

  it('refuses an unknown Natural Earth resolution', () => {
    expect(issuesOf(() => createNaturalEarthSource([], '1m'))).toEqual({ unsupportedResolution: '1m' })
  })
})
