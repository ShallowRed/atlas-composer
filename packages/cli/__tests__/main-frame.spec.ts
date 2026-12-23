// @vitest-environment node
import type { AreaGeometry, TerritoryFeature } from '@atlas-composer/preset-library'
import type { CompositeProjectionConfig, TerritoryConfig } from '@atlas-composer/specification'
import type { ComposedTerritories } from '../src'
import { createRequire } from 'node:module'
import { buildTerritories, getPreset, listPresets } from '@atlas-composer/preset-library'
import { ProjectionLoader } from '@atlas-composer/projection-loader'
import { registerAllD3Projections } from '@atlas-composer/projection-loader/helpers'
import { feature } from 'topojson-client'
import { describe, expect, it } from 'vitest'
import { composeTerritories, naturalEarthSource } from '../src'
import { expectRfc7946, ringsOf, visibleRectangle } from './geometry'

const require = createRequire(import.meta.url)

// In degrees: half a unit of the sixth decimal, with the noise of a projection and of its inverse
const ROUNDING = 6e-7
// In pixels: a side of a frame bends between two of its points
const SIDE_TOLERANCE = 0.1

const loader = new ProjectionLoader()
registerAllD3Projections(factories => loader.registerAll(factories))

const sources = { '50m': naturalEarthSource('50m'), '10m': naturalEarthSource('10m') }

function compose(config: CompositeProjectionConfig, features: TerritoryFeature[]): ComposedTerritories {
  return composeTerritories(loader, config, { features }, { coordinateSpace: 'main-frame' })
}

function presetTerritories(config: CompositeProjectionConfig, resolution: keyof typeof sources = '50m'): TerritoryFeature[] {
  return buildTerritories(require(`@atlas-composer/preset-library/atlases/${config.metadata.atlasId}`), sources[resolution]).collection.features
}

function withoutFrames(config: CompositeProjectionConfig): CompositeProjectionConfig {
  const territories = config.territories.map(({ layout: { pixelClipExtent, ...layout }, ...territory }) => ({ ...territory, layout }))
  return { ...config, territories } as CompositeProjectionConfig
}

function framesOf(config: CompositeProjectionConfig) {
  const { referenceScale, canvasDimensions: { width, height } } = config
  const projections = loader.createSubProjections(config, { scale: referenceScale, translate: [width / 2, height / 2] })
  return { projections, rectangle: (code: string) => visibleRectangle(projections.get(code)!, config.canvasDimensions) }
}

/** The projection of the main frame draws each point of the file, and the middle of each segment along a side of a frame, in the frame of its feature */
function expectDrawnInFrames(config: CompositeProjectionConfig, { collection, mainFrame }: ComposedTerritories) {
  const { projections, rectangle } = framesOf(config)
  const project = projections.get(mainFrame!)!
  let furthest = 0
  for (const { geometry, properties } of collection.features) {
    const [left, top, right, bottom] = rectangle(properties.frame)
    const outside = ([x, y]: [number, number]) => Math.max(left - x, top - y, x - right, y - bottom)
    const isAlong = (a: [number, number], b: [number, number]) =>
      [[left, 0], [right, 0], [top, 1], [bottom, 1]].some(([side, axis]) => [a, b].every(point => Math.abs(point[axis!]! - side!) < 0.01))
    for (const ring of ringsOf(geometry).flat()) {
      ring.forEach(([longitude, latitude], index) => {
        const point = project([longitude!, latitude!])!
        furthest = Math.max(furthest, outside(point))
        const [previousLongitude, previousLatitude] = ring[index - 1] ?? [180, 0]
        if (Math.abs(longitude!) !== 180 && Math.abs(previousLongitude!) !== 180 && isAlong(point, project([previousLongitude!, previousLatitude!])!)) {
          furthest = Math.max(furthest, outside(project([(longitude! + previousLongitude!) / 2, (latitude! + previousLatitude!) / 2])!))
        }
      })
    }
  }
  expect(furthest).toBeLessThan(SIDE_TOLERANCE)
}

/** The rings as RFC 7946 describes them, each with an area. A ring that d3-geo reads as the whole sphere goes through a pole */
function expectRings({ collection }: ComposedTerritories, codeOfPole?: string) {
  for (const { geometry, properties } of collection.features) {
    expectRfc7946(geometry, properties.code === codeOfPole ? 90 : 89)
    for (const ring of ringsOf(geometry).flat()) {
      expect(new Set(ring.map(String)).size).toBeGreaterThan(2)
      expect(ring.some(([longitude], position) => position > 0 && Math.abs(longitude! - ring[position - 1]![0]!) > 180)).toBe(false)
      expect(ring.flat().every(value => value === Math.round(value * 1e6) / 1e6)).toBe(true)
    }
  }
}

/** The vertices of a geometry that another one lacks */
function missingVertices(expected: AreaGeometry, geometry: AreaGeometry): number[][] {
  const cell = (longitude: number, latitude: number) => `${Math.round(longitude * 1e4)} ${Math.round(latitude * 1e4)}`
  const cells = new Map<string, number[][]>()
  for (const [longitude, latitude] of ringsOf(geometry).flat(2)) {
    const key = cell(longitude!, latitude!)
    cells.set(key, [...cells.get(key) ?? [], [longitude!, latitude!]])
  }
  const steps = [-1e-4, 0, 1e-4]
  return ringsOf(expected).flat(2).filter(([longitude, latitude]) => !steps.some(dx => steps.some(dy =>
    cells.get(cell(longitude! + dx, latitude! + dy))?.some(([x, y]) => Math.abs(x! - longitude!) < ROUNDING && Math.abs(y! - latitude!) < ROUNDING))))
}

describe('the coordinates of the main frame', () => {
  const presets = listPresets().map(({ id }) => id)

  it.each(presets)('should keep the coordinates of the main frame of %s, with the insets around it', async (presetId) => {
    const config = (await getPreset(presetId))!
    const territories = presetTerritories(config)

    for (const composite of [config, withoutFrames(config)]) {
      const composed = compose(composite, territories)
      expect(composed.coordinateSpace).toBe('main-frame')
      expectDrawnInFrames(composite, composed)
      expectRings(composed)
    }

    const { collection, mainFrame } = compose(config, territories)
    const { projections, rectangle } = framesOf(config)
    const [left, top, right, bottom] = rectangle(mainFrame!)
    const isInFrame = (position: number[]) => {
      const [x, y] = projections.get(mainFrame!)!(position as [number, number])!
      return x > left && x < right && y > top && y < bottom
    }
    const whole = collection.features.filter(({ properties }) => properties.frame === mainFrame).flatMap(({ geometry, properties }) => {
      const territory = territories.find(({ properties: { code } }) => code === properties.code)!
      return ringsOf(territory.geometry).flat(2).every(isInFrame) ? [{ geometry, territory }] : []
    })
    expect(whole.length).toBeGreaterThan(0)
    for (const { geometry, territory } of whole) {
      expect(missingVertices(territory.geometry, geometry).filter(([longitude]) => Math.abs(longitude!) < 179.99)).toEqual([])
    }
  })

  // The Vatican leaves a hole without area in Italy
  it.each(['france-inhabited-adjusted', 'europe-adjusted-west', 'fiji-adjusted'])('should draw the detailed outlines of %s in their frames', async (presetId) => {
    const config = (await getPreset(presetId))!
    const territories = presetTerritories(config, '10m')

    for (const composite of [config, withoutFrames(config)]) {
      const composed = compose(composite, territories)
      expect(composed.coordinateSpace).toBe('main-frame')
      expectDrawnInFrames(composite, composed)
      expectRings(composed)
    }
  })

  it('should take the first of the frames of the same area as the main frame', async () => {
    const config = (await getPreset('portugal-adjusted'))!
    const { mainFrame, collection } = compose(withoutFrames(config), presetTerritories(config))

    expect(mainFrame).toBe('PT-CONT')
    expect(collection.features.map(({ properties }) => properties.frame)).toEqual(['PT-CONT', 'PT-30', 'PT-20'])
  })

  it('should take the first of the frames whose areas differ by less than a square pixel', async () => {
    const config = (await getPreset('portugal-adjusted'))!
    const territories = config.territories.map((territory, index) => ({
      ...territory,
      layout: { ...territory.layout, pixelClipExtent: [-50, -50, index === 0 ? 50 : 50.005, 50] },
    }))

    expect(compose({ ...config, territories } as CompositeProjectionConfig, presetTerritories(config)).mainFrame).toBe(config.territories[0]!.code)
  })

  it('should not move the others when a territory has no geometry', async () => {
    const config = (await getPreset('france-inhabited-adjusted'))!
    const territories = presetTerritories(config)
    const { collection: { features } } = compose(config, territories)
    const { collection } = compose(config, territories.filter(({ properties }) => properties.code !== 'FR-MET'))

    expect(collection.features).toEqual(features.filter(({ properties }) => properties.code !== 'FR-MET'))
  })
})

describe('the rings that d3-geo reads as the whole sphere', async () => {
  const config = (await getPreset('portugal-adjusted'))!
  const square = (west: number, south: number, side: number) =>
    [[west, south], [west, south + side], [west + side, south + side], [west + side, south], [west, south]]
  const composeGeometry = (geometry: AreaGeometry) => compose(config, [{
    type: 'Feature',
    id: 'PT-CONT',
    properties: { id: 'PT-CONT', code: 'PT-CONT', name: 'Portugal', iso: 'PRT' },
    geometry,
  }])
  const composeRings = (coordinates: number[][][]) => composeGeometry({ type: 'Polygon', coordinates })
  const line = [[-8, 39.5], [-8, 39.6], [-8, 39.7], [-8, 39.5]]

  it('should remove a hole without area, and keep the others', () => {
    const composed = composeRings([square(-8.5, 39, 1), square(-8.2, 39.3, 0.1).reverse(), line])

    expect(ringsOf(composed.collection.features[0]!.geometry)[0]).toHaveLength(2)
    expectRings(composed)
  })

  it('should remove a hole that fills its exterior ring', () => {
    const composed = composeRings([square(-8.5, 39, 1), square(-8.5, 39, 1).reverse()])

    expect(ringsOf(composed.collection.features[0]!.geometry)).toHaveLength(1)
    expectRings(composed)
  })

  it('should remove a lagoon that goes to the islet inside it', () => {
    const atoll = square(-8.5, 39, 1)
    const islet = square(-8.3, 39.2, 0.1)
    // Counterclockwise, from a vertex within the islet
    const lagoon = [[-8.29, 39.21], [-8.15, 39.15], [-8.15, 39.35], [-8.35, 39.35], [-8.29, 39.21]]
    const composed = composeGeometry({ type: 'MultiPolygon', coordinates: [[islet], [atoll, lagoon]] })

    expect(ringsOf(composed.collection.features[0]!.geometry).map(polygon => polygon.length)).toEqual([1, 1])
    expectRings(composed)
  })

  it('should remove an islet that the rounding flattens', () => {
    const islet = [[-8, 38], [-8, 38.01], [-7.9999996, 38.005], [-8, 38]]
    const composed = composeGeometry({ type: 'MultiPolygon', coordinates: [[square(-8.5, 39, 1)], [islet]] })

    expect(ringsOf(composed.collection.features[0]!.geometry)).toHaveLength(1)
    expectRings(composed)
  })

  it('should turn back an islet that the rounding turns over', () => {
    // Clockwise, with its third vertex on the other side of the first two once rounded
    const islet = [[-8, 38.0000016], [-7.995, 38.0000013], [-7.99, 38.0000006], [-8, 38.0000016]]
    const composed = composeGeometry({ type: 'MultiPolygon', coordinates: [[square(-8.5, 39, 1)], [islet]] })

    expect(ringsOf(composed.collection.features[0]!.geometry)).toHaveLength(2)
    expectRings(composed)
  })

  it('should list as empty a territory without area', () => {
    expect(composeRings([line])).toMatchObject({ collection: { features: [] }, emptyCodes: ['PT-CONT'], skippedCodes: [] })
  })
})

describe('a map of the whole world', () => {
  const world = require('world-atlas/countries-50m.json')
  const countries = (feature(world, world.objects.countries) as unknown as { features: { id?: string, properties: { name: string }, geometry: AreaGeometry }[] })
    .features
    .map(({ id = '', properties: { name }, geometry }): TerritoryFeature =>
      ({ type: 'Feature', id, properties: { id, code: name, name, iso: id }, geometry }))

  type Family = TerritoryConfig['projection']['family']
  const PROJECTIONS: [string, Family][] = [
    ['natural-earth', 'PSEUDOCYLINDRICAL'],
    ['equal-earth', 'PSEUDOCYLINDRICAL'],
    ['equirectangular', 'CYLINDRICAL'],
    ['mercator', 'CYLINDRICAL'],
    ['conic-equal-area', 'CONIC'],
    ['conic-equidistant', 'CONIC'],
    ['orthographic', 'AZIMUTHAL'],
  ]

  function worldMap(id: string, family: Family, insetOffset?: [number, number]): CompositeProjectionConfig {
    const main: TerritoryConfig = {
      code: 'ZZ-1',
      name: 'World',
      projection: { id, family, parameters: { rotate: [0, 0, 0], center: [0, 0], scaleMultiplier: 1, ...(family === 'CONIC' && { parallels: [20, 50] }) } },
      layout: { translateOffset: [-80, -60], pixelClipExtent: [-300, -170, 300, 170] },
      bounds: [[-180, -90], [180, 90]],
    }
    const inset: TerritoryConfig | undefined = insetOffset && {
      code: 'ZZ-2',
      name: 'Lesser Antilles',
      projection: { id: 'mercator', family: 'CYLINDRICAL', parameters: { rotate: [0, 0, 0], center: [-62, 15], scaleMultiplier: 8 } },
      layout: { translateOffset: insetOffset, pixelClipExtent: [-50, -60, 50, 60] },
      bounds: [[-66, 10], [-58, 20]],
    }
    return {
      version: '1.2',
      metadata: { atlasId: 'world', atlasName: 'World' },
      referenceScale: 90,
      canvasDimensions: { width: 960, height: 500 },
      territories: inset ? [inset, main] : [main],
    }
  }

  it.each(PROJECTIONS)('should keep its coordinates alone in %s', (id, family) => {
    const config = worldMap(id, family)
    const composed = compose(config, countries)

    expect(composed).toMatchObject({ coordinateSpace: 'main-frame', mainFrame: 'ZZ-1' })
    expectDrawnInFrames(config, composed)
    expectRings(composed, 'Antarctica')
  })

  it.each(PROJECTIONS)('should use the coordinates of the canvas in %s when an inset has no place beside it', (id, family) => {
    const [right, below] = [[400, -60], [-80, 185]].map(offset => worldMap(id, family, offset as [number, number]))
    const toRight = compose(right!, countries)
    const framesOfDominica = ({ collection }: ComposedTerritories) =>
      collection.features.filter(({ properties }) => properties.code === 'Dominica').map(({ properties }) => properties.frame)

    expect(framesOfDominica(toRight)).toEqual(['ZZ-2', 'ZZ-1'])
    expect(toRight).toMatchObject({ coordinateSpace: 'canvas' })
    expect(toRight).not.toHaveProperty('mainFrame')
    expect(toRight.collection).toEqual(composeTerritories(loader, right!, { features: countries }).collection)

    // Web Mercator goes on below its map, up to the pole
    const toBottom = compose(below!, countries)
    expect(toBottom.coordinateSpace).toBe(id === 'mercator' ? 'main-frame' : 'canvas')
    if (id === 'mercator') {
      expectDrawnInFrames(below!, toBottom)
      expectRings(toBottom, 'Antarctica')
    }
  })
})
