import type { CompositeProjectionConfig } from '@atlas-composer/specification'
import type { TerritoryContours } from '@/core/examples'
import { getPreset } from '@atlas-composer/preset-library'
import { feature } from 'topojson-client'
import { describe, expect, it } from 'vitest'
import { readAtlasContours } from '@/__tests__/test-utils'
import { exportTerritories } from '../geojson-export-service'

// A computed specifier keeps scripts/ out of the program of src/tsconfig.json, whose options differ from scripts/tsconfig.json
const PREPARE = '#scripts/geodata/prepare'
const { toTopology } = await import(PREPARE) as { toTopology: (territories: TerritoryContours) => TopoJSON.Topology }

// The outlines as the application reads them from src/public/data, which is not versioned
function siteOutlines(atlasId: string): GeoJSON.Feature[] {
  const topology = toTopology(readAtlasContours(atlasId, '10m'))
  return (feature(topology, topology.objects.territories!) as GeoJSON.FeatureCollection).features
}

const polygonsOf = (geometry: GeoJSON.Polygon | GeoJSON.MultiPolygon) => geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates

function signedArea(ring: GeoJSON.Position[]): number {
  return ring.reduce((area, [x, y], index) => {
    const [x0, y0] = ring[index - 1] ?? [x, y]
    return area + x0! * y! - x! * y0!
  }, 0)
}

function outline(code: string, [west, south]: [number, number], side = 0.2): GeoJSON.Feature {
  return {
    type: 'Feature',
    id: code,
    properties: { id: code, code, name: code, iso: '' },
    // Clockwise, as d3-geo reads an exterior ring
    geometry: { type: 'Polygon', coordinates: [[[west, south], [west, south + side], [west + side, south + side], [west + side, south], [west, south]]] },
  }
}

function zone(code: string, center: [number, number], scaleMultiplier: number, translateOffset: [number, number], halfSides: [number, number]): CompositeProjectionConfig['territories'][number] {
  return {
    code,
    name: code,
    projection: { id: 'natural-earth', family: 'PSEUDOCYLINDRICAL', parameters: { rotate: [0, 0, 0], center, scaleMultiplier } },
    layout: { translateOffset, pixelClipExtent: [-halfSides[0], -halfSides[1], ...halfSides] },
    bounds: [[-180, -90], [180, 90]],
  }
}

describe('exportTerritories', async () => {
  const portugal = (await getPreset('portugal-adjusted'))!

  it('writes the outlines of the main frame in their own coordinates, with the name of the composition file', () => {
    const { content, ...exported } = exportTerritories(portugal, [outline('PT-CONT', [-8, 39]), outline('PT-20', [-28, 38.5])])
    const file = JSON.parse(content)

    expect(exported).toEqual({ fileName: 'portugal-projection.geojson', coordinateSpace: 'main-frame' })
    // RFC 7946, section 7.1, keeps "coordinates", "geometries", "geometry" and "properties" for the other objects
    expect(Object.keys(file)).toEqual(['type', 'attribution', 'coordinateSpace', 'mainFrame', 'features'])
    expect(file.attribution).toContain('©\u00A0OpenStreetMap contributors')
    expect(file).toMatchObject({ type: 'FeatureCollection', coordinateSpace: 'main-frame', mainFrame: 'PT-CONT' })
    expect(file.features.map(({ properties }: GeoJSON.Feature) => [properties!.code, properties!.frame])).toEqual([['PT-CONT', 'PT-CONT'], ['PT-20', 'PT-20']])
    expect(file.features[0].geometry.coordinates[0]).toContainEqual([-8, 39.2])
    // The Azores are close to the mainland in the composition
    expect(file.features[1].geometry.coordinates[0][0][0]).toBeGreaterThan(-20)
  })

  // Without frames, an islet of the Tuamotu receives the lagoon that it fills, and d3-geo reads it as the rest of the globe. In Europe, the rounding flattens a ring
  it.each([['france-inhabited-adjusted', 13], ['europe-adjusted-west', 46], ['fiji-adjusted', 3]])('writes the detailed outlines of %s, each ring with an area', async (presetId, count) => {
    const config = (await getPreset(presetId))!
    const outlines = siteOutlines(config.metadata.atlasId)
    const territories = config.territories.map(({ layout: { translateOffset }, ...territory }) => ({ ...territory, layout: { translateOffset } }))
    const [framed, unframed] = [config, { ...config, territories } as CompositeProjectionConfig].map(composite => JSON.parse(exportTerritories(composite, outlines).content))

    expect(framed.features).toHaveLength(count)
    for (const { coordinateSpace, features } of [framed, unframed]) {
      expect(coordinateSpace).toBe('main-frame')
      const polygons = (features as GeoJSON.Feature<GeoJSON.Polygon | GeoJSON.MultiPolygon>[]).flatMap(({ geometry }) => polygonsOf(geometry))
      expect(polygons.every(polygon => polygon.every((ring, index) => Math.sign(signedArea(ring)) === (index === 0 ? 1 : -1)))).toBe(true)
      expect(Math.max(...polygons.flat(2).map(([, latitude]) => Math.abs(latitude!)))).toBeLessThan(80)
    }
  })

  it('writes the coordinates of the page for an inset beside a map of the world', () => {
    const world: CompositeProjectionConfig = {
      version: '1.2',
      metadata: { atlasId: 'world', atlasName: 'World' },
      referenceScale: 90,
      canvasDimensions: { width: 960, height: 500 },
      territories: [zone('ZZ-2', [-62, 15], 8, [400, 0], [50, 60]), zone('ZZ-1', [0, 0], 1, [-80, 0], [300, 170])],
    }
    const { content, coordinateSpace } = exportTerritories(world, [outline('WD-GP', [-61.6, 16])])
    const file = JSON.parse(content)

    expect(coordinateSpace).toBe('canvas')
    expect(Object.keys(file)).toEqual(['type', 'attribution', 'coordinateSpace', 'features'])
    expect(file.features.map(({ properties }: GeoJSON.Feature) => properties!.frame)).toEqual(['ZZ-2', 'ZZ-1'])
  })
})
