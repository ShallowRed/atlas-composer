// @vitest-environment node
import type { TerritoryFeature } from '@atlas-composer/preset-library'
import type { CompositeProjectionConfig } from '@atlas-composer/specification'
import type { ComposedTerritories } from '../src'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { getPreset, listPresets } from '@atlas-composer/preset-library'
import { ProjectionLoader } from '@atlas-composer/projection-loader'
import { registerAllD3Projections } from '@atlas-composer/projection-loader/helpers'
import { afterAll, describe, expect, it } from 'vitest'
import { composeTerritories } from '../src'
import { failureOf, run, warningsOf } from './cli'
import { expectRfc7946, ringsOf, vertexCount, visibleRectangle } from './geometry'

const RADIANS = Math.PI / 180
const TOLERANCE = 1e-6

const loader = new ProjectionLoader()
registerAllD3Projections(factories => loader.registerAll(factories))

async function readPreset(presetId: string): Promise<CompositeProjectionConfig> {
  return (await getPreset(presetId))!
}

const directory = mkdtempSync(join(tmpdir(), 'atlas-composer-cli-'))
afterAll(() => rmSync(directory, { recursive: true, force: true }))

function runCompose(target: string, name: string, options: string[] = []) {
  const out = join(directory, `${name}.geojson`)
  run(['compose', target, '--out', out, ...options])
  return {
    collection: JSON.parse(readFileSync(out, 'utf8')) as ComposedTerritories['collection'],
    composition: JSON.parse(readFileSync(`${out}.json`, 'utf8')) as Omit<ComposedTerritories, 'collection'>,
  }
}

/** Each vertex of the collection, converted back to the pixels of the composition, stays in its frame */
function expectVerticesInFrames(config: CompositeProjectionConfig, collection: ComposedTerritories['collection']) {
  const { referenceScale, canvasDimensions: { width, height } } = config
  const subProjections = loader.createSubProjections(config, { scale: referenceScale, translate: [width / 2, height / 2] })
  const k = 2 * Math.PI / Math.max(width, height)

  for (const feature of collection.features) {
    const frame = visibleRectangle(subProjections.get(feature.properties.frame)!, config.canvasDimensions)
    for (const [longitude, latitude] of ringsOf(feature.geometry).flat().flat()) {
      const x = longitude! * RADIANS / k + width / 2
      const y = height / 2 - Math.log(Math.tan(Math.PI / 4 + latitude! * RADIANS / 2)) / k
      expect(x).toBeGreaterThanOrEqual(frame[0] - TOLERANCE)
      expect(y).toBeGreaterThanOrEqual(frame[1] - TOLERANCE)
      expect(x).toBeLessThanOrEqual(frame[2] + TOLERANCE)
      expect(y).toBeLessThanOrEqual(frame[3] + TOLERANCE)
    }
  }
}

function expectFeatures(collection: ComposedTerritories['collection']) {
  for (const feature of collection.features) {
    expect(Object.keys(feature).sort()).toEqual(['geometry', 'properties', 'type'])
    // The highest latitude of Web Mercator
    expectRfc7946(feature.geometry, 85.06)
  }
}

describe('atlas-composer compose', () => {
  const presets = listPresets().map(preset => preset.id)

  it.each(presets)('should keep each territory of %s in its frame and in the canvas', async (presetId) => {
    const config = await readPreset(presetId)
    const { collection, composition } = runCompose(presetId, presetId)

    expect(collection.features.length).toBeGreaterThan(0)
    expect(composition.canvasDimensions).toEqual(config.canvasDimensions)
    expect(composition.referenceScale).toBe(config.referenceScale)
    expectVerticesInFrames(config, collection)
    expectFeatures(collection)
  })

  it('should compose at the resolution of --resolution, each territory in its frame', async () => {
    const config = await readPreset('france-departments-equal')
    const at50m = runCompose('france-departments-equal', 'france-50m').collection
    const at10m = runCompose('france-departments-equal', 'france-10m', ['--resolution', '10m']).collection

    expect(at10m.features.map(feature => feature.properties.code)).toEqual(at50m.features.map(feature => feature.properties.code))
    expect(vertexCount(at10m)).toBeGreaterThan(2 * vertexCount(at50m))
    expectVerticesInFrames(config, at10m)
    expectFeatures(at10m)
  })

  it.each(['50m', '10m'])('should join the islands of Fiji that Natural Earth cuts at the antimeridian, at %s', (resolution) => {
    const { collection } = runCompose('fiji-adjusted', `fiji-${resolution}`, ['--resolution', resolution])
    const mainIslands = collection.features.find(feature => feature.properties.code === 'FJ-MAIN')!

    // Two polygons with a vertex in common touch along the cut, which GEOS refuses
    const polygonOfVertex = new Map<string, number>()
    ringsOf(mainIslands.geometry).forEach((polygon, index) => {
      for (const [longitude, latitude] of polygon.flat()) {
        const vertex = `${longitude!.toFixed(9)} ${latitude!.toFixed(9)}`
        expect(polygonOfVertex.get(vertex) ?? index).toBe(index)
        polygonOfVertex.set(vertex, index)
      }
    })
  })

  it.each([['fiji-adjusted', '50m'], ['fiji-adjusted', '10m'], ['brazil-adjusted', '50m'], ['brazil-adjusted', '10m']])('should draw the islets that %s enlarges, at %s', (preset, resolution) => {
    const { collection, composition } = runCompose(preset, `islets-${preset}-${resolution}`, ['--resolution', resolution])

    expect(composition.emptyCodes).toEqual([])
    expect(collection.features.map(feature => feature.properties.code)).toContain(preset === 'fiji-adjusted' ? 'FJ-CR' : 'BR-SPP')
  })

  it('should name the territories that the preset leaves out and those that their frame clips entirely', async () => {
    expect(runCompose('usa-adjusted', 'usa').composition.skippedCodes).toEqual(['US-ALEU', 'US-VI', 'US-MP'])

    const config = structuredClone(await readPreset('portugal-adjusted'))
    const { code, layout } = config.territories[1]!
    layout.pixelClipExtent = [0, -250, 0, -250]
    const file = join(directory, 'empty-frame.json')
    writeFileSync(file, JSON.stringify(config))

    const { collection, composition } = runCompose(file, 'empty-frame')
    expect(composition.emptyCodes).toEqual([code])
    expect(collection.features.map(feature => feature.properties.code)).not.toContain(code)
  })

  it.each([
    ['japan-inhabited-equal', ['JP-01', 'JP-MAIN', 'JP-OGA', 'JP-RYU'], ['JP-SEN', 'JP-KUR', 'JP-DOK']],
    ['japan-claimed-adjusted', ['JP-01', 'JP-DOK', 'JP-KUR', 'JP-MAIN', 'JP-OGA', 'JP-RYU', 'JP-SEN'], []],
  ])('should compose in %s the islands claimed around Japan that it places', (presetId, drawn, skipped) => {
    const { collection, composition } = runCompose(presetId, `${presetId}-10m`, ['--resolution', '10m'])

    expect(collection.features.map(feature => feature.properties.code).sort()).toEqual(drawn)
    expect(composition.skippedCodes).toEqual(skipped)
  })

  it('should name the territories without polygon at 50m only when the composition places them', () => {
    const out = join(directory, 'japan-50m.geojson')

    expect(warningsOf(['compose', 'japan-inhabited-equal', '--out', out])).toBe('')
    expect(warningsOf(['compose', 'japan-claimed-adjusted', '--out', out])).toBe('Left out, without polygon at 50m, drawn at 10m: JP-SEN\n')
  })

  it('should name a territory without polygon at 50m that a zone covers, unless the person unchecked it', async () => {
    const config = await readPreset('japan-claimed-adjusted')
    const senkaku = config.territories.find(({ code }) => code === 'JP-SEN')!
    const others = config.territories.filter(entry => entry !== senkaku)
    const withZone = { ...config, territories: [...others, { ...senkaku, code: 'ZZ-1', name: 'Zone 1' }] }
    const warningsFor = (composition: CompositeProjectionConfig) => {
      const file = join(directory, 'zone.json')
      writeFileSync(file, JSON.stringify(composition))
      return warningsOf(['compose', file, '--out', join(directory, 'zone.geojson')])
    }

    expect(warningsFor(withZone)).toBe('Left out, without polygon at 50m, drawn at 10m: JP-SEN\n')
    expect(warningsFor({ ...withZone, editor: { uncheckedTerritories: [senkaku] } })).toBe('')
  })

  it('should say that it draws the countries by de facto control for a file that asks for the maps of the United Nations', async () => {
    const file = join(directory, 'borders.json')
    writeFileSync(file, JSON.stringify({ ...await readPreset('portugal-adjusted'), editor: { borders: 'un-maps' } }))

    expect(warningsOf(['compose', file, '--out', join(directory, 'borders.geojson')])).toBe('Countries drawn by de facto control: compose does not read editor.borders\n')
  })

  it('should clip to the canvas the territories of a file without pixelClipExtent', async () => {
    const config = await readPreset('portugal-adjusted')
    const withoutFrames = {
      ...config,
      territories: config.territories.map(({ layout: { pixelClipExtent, ...layout }, ...territory }) => ({ ...territory, layout })),
    } as CompositeProjectionConfig
    const file = join(directory, 'without-frames.json')
    writeFileSync(file, JSON.stringify(withoutFrames))

    const { collection } = runCompose(file, 'without-frames')
    expect(collection.features.map(feature => feature.properties.code)).toEqual(['PT-CONT', 'PT-30', 'PT-20'])
    expectVerticesInFrames(withoutFrames, collection)
    expectFeatures(collection)
  })

  it('should exit with the code 1 for a target that it cannot compose', async () => {
    const out = join(directory, 'refused.geojson')

    expect(failureOf(['compose', 'atlantis', '--out', out])).toContain('Unknown preset "atlantis"')
    expect(failureOf(['compose', 'france-departments-equal'])).toContain('--out')

    const config = await readPreset('portugal-adjusted')
    const unknownAtlas = join(directory, 'unknown-atlas.json')
    writeFileSync(unknownAtlas, JSON.stringify({ ...config, metadata: { ...config.metadata, atlasId: 'atlantis' } }))
    expect(failureOf(['compose', unknownAtlas, '--out', out])).toContain('Unknown atlas "atlantis"')

    const refused = join(directory, 'refused.json')
    writeFileSync(refused, JSON.stringify({ ...config, territories: [] }))
    expect(failureOf(['compose', refused, '--out', out])).toContain('Invalid composite projection configuration')
    expect(failureOf(['compose', 'portugal-adjusted', '--out', out, '--coordinates', 'invalid'])).toContain('Unknown coordinate space')
  })

  it('should compose in main-frame coordinates when --coordinates main-frame is passed', async () => {
    const { collection, composition } = runCompose('portugal-adjusted', 'portugal-main', ['--coordinates', 'main-frame'])

    expect(composition.coordinateSpace).toBe('main-frame')
    expect(composition.mainFrame).toBe('PT-CONT')
    expect(collection.features.map(feature => feature.properties.code)).toEqual(['PT-CONT', 'PT-30', 'PT-20'])
  })
})

describe('the territories that each frame shows', () => {
  it('should show in a zone the territories without an entry, and the others in their own frame', () => {
    const { collection, composition } = runCompose('europe-adjusted-west', 'europe')
    const frames = new Map(collection.features.map(({ properties }) => [properties.code, properties.frame]))

    expect(collection.features).toHaveLength(47)
    expect([frames.get('IT'), frames.get('PT-20')]).toEqual(['ZZ-1', 'PT-20'])
    expect(composition.skippedCodes).toEqual([])
    // No zone shows these ones
    expect(composition.emptyCodes).toContain('FR-PF')
  })

  it('should leave out of the zones a territory that the person unchecked', async () => {
    const config = await readPreset('europe-adjusted-west')
    const { code, ...island } = config.territories.find(({ code }) => code === 'PT-20')!
    const unchecked = {
      ...config,
      territories: config.territories.filter(territory => territory.code !== code),
      editor: { uncheckedTerritories: [{ code, ...island }, { ...island, code: 'IT', name: 'Italy' }] },
    }
    const file = join(directory, 'unchecked.json')
    writeFileSync(file, JSON.stringify(unchecked))

    const { collection, composition } = runCompose(file, 'unchecked')
    expect(composition.skippedCodes.toSorted()).toEqual(['IT', 'PT-20'])
    expect(collection.features).toHaveLength(45)
  })

  it('should show an inset beside the frames of the territories that it enlarges, whose geometries stay the same', async () => {
    const config = await readPreset('japan-adjusted')
    const main = config.territories.find(({ code }) => code === 'JP-MAIN')!
    // The Tsugaru Strait: the inset enlarges the map of the main islands, and shows the south of Hokkaido, which has its own entry
    const inset = {
      ...main,
      code: 'ZZ-1',
      name: 'Tsugaru Strait',
      bounds: [[140, 40.8], [141.6, 41.6]],
      projection: { ...main.projection, parameters: { ...main.projection.parameters, center: [0, 41.2], rotate: [-140.8, 0, 0], scaleMultiplier: 6 } },
      layout: { translateOffset: [-360, -140], pixelClipExtent: [-110, -90, 110, 90] },
    }
    const file = join(directory, 'inset.json')
    writeFileSync(file, JSON.stringify({ ...config, territories: [inset, ...config.territories] }))

    const before = runCompose('japan-adjusted', 'without-inset').collection.features
    const { features } = runCompose(file, 'with-inset').collection
    expect(features.filter(({ properties }) => properties.frame !== 'ZZ-1')).toEqual(before)
    expect(features.filter(({ properties }) => properties.frame === 'ZZ-1').map(({ properties }) => properties.code).toSorted()).toEqual(['JP-01', 'JP-MAIN'])
  })
})

describe('composeTerritories', async () => {
  const config = await readPreset('portugal-adjusted')

  function territory(code: string, coordinates: number[][][]): TerritoryFeature {
    return { type: 'Feature', id: code, properties: { id: code, code, name: code, iso: 'PRT' }, geometry: { type: 'Polygon', coordinates } }
  }
  // Clockwise in longitude and latitude, as d3-geo reads an exterior ring
  const square = (west: number, south: number, east: number, north: number) =>
    [[west, south], [west, north], [east, north], [east, south], [west, south]]

  it('should cut a territory at its frame', () => {
    // Mainland Portugal extended to the west, past the frame of PT-CONT
    const wide = territory('PT-CONT', [square(-30, 38, -7, 41)])
    const { collection } = composeTerritories(loader, config, { features: [wide] })

    const subProjection = loader.createSubProjections(config, {
      scale: config.referenceScale,
      translate: [config.canvasDimensions.width / 2, config.canvasDimensions.height / 2],
    }).get('PT-CONT')!
    expect(subProjection([-30, 39.5])![0]).toBeLessThan(subProjection.clipExtent!()![0][0])

    expect(collection.features).toHaveLength(1)
    expectVerticesInFrames(config, collection)
    expectFeatures(collection)
  })

  it('should keep the hole of a territory', () => {
    const ring = square(-8.5, 39, -7.5, 40)
    const hole = [...square(-8.2, 39.3, -7.8, 39.7)].reverse()
    const { collection } = composeTerritories(loader, config, { features: [territory('PT-CONT', [ring, hole])] })

    const [polygon] = ringsOf(collection.features[0]!.geometry)
    expect(polygon).toHaveLength(2)
    expectFeatures(collection)
  })

  it('should remove flat rings and oversized stray holes in canvas coordinates', () => {
    const line = [[-8, 39.5], [-8, 39.6], [-8, 39.7], [-8, 39.5]]
    expect(composeTerritories(loader, config, { features: [territory('PT-CONT', [line])] })).toMatchObject({
      collection: { features: [] },
      emptyCodes: ['PT-CONT'],
    })

    const atoll = square(-8.5, 39, -7.5, 40)
    const islet = square(-8.3, 39.2, -8.2, 39.3)
    const lagoon = [[-8.29, 39.21], [-8.15, 39.15], [-8.15, 39.35], [-8.35, 39.35], [-8.29, 39.21]]
    const multi: TerritoryFeature = {
      type: 'Feature',
      id: 'PT-CONT',
      properties: { id: 'PT-CONT', code: 'PT-CONT', name: 'Portugal', iso: 'PRT' },
      geometry: { type: 'MultiPolygon', coordinates: [[islet], [atoll, lagoon]] },
    }
    const { collection } = composeTerritories(loader, config, { features: [multi] })
    expect(ringsOf(collection.features[0]!.geometry).map(polygon => polygon.length)).toEqual([1, 1])
    expectFeatures(collection)
  })
})
