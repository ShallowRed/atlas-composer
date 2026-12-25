import type { GeometryCollection } from 'topojson-specification'
import type { TerritoryFeature } from '../../packages/preset-library/src/territories.js'
import { createHash } from 'node:crypto'
import { geoContains, geoDistance } from 'd3-geo'
import { feature } from 'topojson-client'
import { describe, expect, it } from 'vitest'
import { loadConfig } from '#scripts/config/loader'
import { prepareAtlasData, toTopology } from '#scripts/geodata/prepare'
import { readWorldData } from '#scripts/utils/ne-data'

// Keys sorted, features ordered by id and the creation date left out, so that a reordering alone keeps the digest
function canonical(value: unknown): unknown {
  if (Array.isArray(value))
    return value.map(canonical)
  if (value && typeof value === 'object')
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical((value as Record<string, unknown>)[key])]))
  return value
}

function digest(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex')
}

const EARTH_RADIUS_M = 6_371_000

const PREPARED_ATLASES = [
  ['france', '50m'],
  ['portugal', '50m'],
  ['spain', '50m'],
  ['usa', '50m'],
  ['europe', '50m'],
  ['world', '110m'],
  ['france', '10m'],
  ['portugal', '10m'],
  ['spain', '10m'],
  ['usa', '10m'],
  ['europe', '10m'],
  ['world', '50m'],
] as const

async function prepare(atlas: string, resolution: '10m' | '50m' | '110m') {
  const ruleTopology = resolution === '10m' ? await readWorldData('50m') : undefined
  return prepareAtlasData(await loadConfig(atlas), await readWorldData(resolution), { resolution, created: '', ruleTopology })
}

describe('prepareAtlasData', () => {
  it.each(PREPARED_ATLASES)('prepares the territories and the metadata of %s in %s', async (atlas, resolution) => {
    const prepared = await prepare(atlas, resolution)
    const features = [...prepared.territories.features]
      .sort((a, b) => String(a.properties?.id).localeCompare(String(b.properties?.id)))

    expect({
      territories: digest({ ...prepared.territories, features }),
      metadata: digest({ ...prepared.metadata, created: undefined }),
    }).toMatchSnapshot()
  })

  it('names the sources of the coasts that the atlas draws', async () => {
    expect((await prepare('fiji', '10m')).metadata.source).toBe('Natural Earth, OpenStreetMap, USGS')
    expect((await prepare('fiji', '50m')).metadata.source).toBe('Natural Earth, OpenStreetMap')
    expect((await prepare('france', '50m')).metadata.source).toBe('Natural Earth')
    expect((await prepare('malaysia', '10m')).metadata.source).toBe('Natural Earth')
  })

  it('writes a topology whose object territories holds the code of each territory', async () => {
    const topology = toTopology((await prepare('france', '10m')).territories)
    const territories = topology.objects.territories as GeometryCollection<{ code: string }>

    expect(feature(topology, territories).features.map(territory => territory.properties.code).sort()).toEqual(
      ['FR-BL', 'FR-GF', 'FR-GP', 'FR-MET', 'FR-MF', 'FR-MQ', 'FR-NC', 'FR-PF', 'FR-PF-2', 'FR-PM', 'FR-RE', 'FR-TF', 'FR-WF', 'FR-YT'],
    )
  })

  it('writes the points of an islet within 5 m, in an atlas that spans the globe', () => {
    const territoryOf = (code: string, ring: [number, number][]): TerritoryFeature => ({ type: 'Feature', id: code, properties: { id: code, code, name: code, iso: 'AAA' }, geometry: { type: 'Polygon', coordinates: [ring] } })
    // An islet 300 m wide, in an extent of 354° of longitude
    const islet: [number, number][] = [[174.6312, -21.7371], [174.6309, -21.7358], [174.6331, -21.7349], [174.6338, -21.7362], [174.6312, -21.7371]]
    const mainland: [number, number][] = [[-179, -60], [-179, 70], [-100, 70], [-100, -60], [-179, -60]]
    const topology = toTopology({ type: 'FeatureCollection', features: [territoryOf('AA', mainland), territoryOf('AA-I', islet)] })
    const [, written] = feature(topology, topology.objects.territories as GeometryCollection<{ code: string }>).features
    const [ring] = (written!.geometry as GeoJSON.Polygon).coordinates

    expect(ring).toHaveLength(islet.length)
    for (const [index, point] of ring!.entries()) {
      expect(geoDistance(point as [number, number], islet[index]!) * EARTH_RADIUS_M).toBeLessThan(5)
    }
  })

  it('gives the world at 50m one territory WD-036, which holds Australia', async () => {
    const topology = toTopology((await prepare('world', '50m')).territories)
    const australia = feature(topology, topology.objects.territories as GeometryCollection<{ code: string }>).features.filter(territory => territory.properties?.code === 'WD-036')

    expect(australia).toHaveLength(1)
    expect(geoContains(australia[0]!, [134, -25])).toBe(true)
  })

  it('writes the countries of the maps of the United Nations beside those of the world at 50m, which stay the same', async () => {
    const { territories, unMaps } = await prepare('world', '50m')
    const geometriesOf = (topology: ReturnType<typeof toTopology>) => feature(topology, topology.objects.territories as GeometryCollection).features

    expect(Object.keys(toTopology(territories, unMaps).objects)).toEqual(['territories', 'unMaps'])
    expect(geometriesOf(toTopology(territories, unMaps))).toEqual(geometriesOf(toTopology(territories)))
    expect((await prepare('world', '110m')).unMaps).toBeUndefined()
    expect((await prepare('europe', '50m')).unMaps).toBeUndefined()
  })
})
