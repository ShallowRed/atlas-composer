// @vitest-environment node
import type { AreaGeometry, Position } from '@atlas-composer/preset-library'
import type { CompositeProjectionConfig, TerritoryConfig } from '@atlas-composer/specification'
import type { InputFeatureCollection, ProjectableGeometry, ProjectedFeatures } from '../src'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { getPreset } from '@atlas-composer/preset-library'
import { ConfigValidationError, ProjectionLoader } from '@atlas-composer/projection-loader'
import { registerAllD3Projections } from '@atlas-composer/projection-loader/helpers'
import { feature as topoFeature } from 'topojson-client'
import { afterAll, describe, expect, it } from 'vitest'
import { composeTerritories, naturalEarthSource, projectFeatures } from '../src'
import { projectFeatures as browserProjectFeatures } from '../src/compose'
import { failureOf, run } from './cli'
import { expectRfc7946, ringsOf, visibleRectangle } from './geometry'

const RADIANS = Math.PI / 180
const TOLERANCE = 1e-6
const SIDE_TOLERANCE = 0.1

const loader = new ProjectionLoader()
registerAllD3Projections(factories => loader.registerAll(factories))

const directory = mkdtempSync(join(tmpdir(), 'atlas-composer-project-'))
afterAll(() => rmSync(directory, { recursive: true, force: true }))

function positionsOf(geometry: ProjectableGeometry): Position[] {
  switch (geometry.type) {
    case 'Point':
      return [geometry.coordinates]
    case 'MultiPoint':
    case 'LineString':
      return geometry.coordinates
    case 'MultiLineString':
      return geometry.coordinates.flat()
    case 'Polygon':
      return geometry.coordinates.flat()
    case 'MultiPolygon':
      return geometry.coordinates.flat(2)
  }
}

function segmentsOf(geometry: ProjectableGeometry): Position[][] {
  switch (geometry.type) {
    case 'Point':
    case 'MultiPoint':
      return []
    case 'LineString':
      return [geometry.coordinates]
    case 'MultiLineString':
      return geometry.coordinates
    case 'Polygon':
      return geometry.coordinates
    case 'MultiPolygon':
      return geometry.coordinates.flat()
  }
}

function canvasToPixels(
  [longitude = 0, latitude = 0]: Position,
  { width, height }: CompositeProjectionConfig['canvasDimensions'],
): [number, number] {
  const k = 2 * Math.PI / Math.max(width, height)
  return [
    longitude * RADIANS / k + width / 2,
    height / 2 - Math.log(Math.tan(Math.PI / 4 + latitude * RADIANS / 2)) / k,
  ]
}

function expectCanvasInFrames(config: CompositeProjectionConfig, result: ProjectedFeatures) {
  const { referenceScale, canvasDimensions: { width, height } } = config
  const subProjections = loader.createSubProjections(config, { scale: referenceScale, translate: [width / 2, height / 2] })

  for (const item of result.collection.features) {
    expect(Object.keys(item).sort()).toEqual(['geometry', 'properties', 'type'])
    const frameProjection = subProjections.get(item.properties.frame)
    expect(frameProjection).toBeDefined()
    const frame = visibleRectangle(frameProjection!, config.canvasDimensions)
    for (const position of positionsOf(item.geometry)) {
      const [x, y] = canvasToPixels(position, config.canvasDimensions)
      expect(x).toBeGreaterThanOrEqual(frame[0] - TOLERANCE)
      expect(y).toBeGreaterThanOrEqual(frame[1] - TOLERANCE)
      expect(x).toBeLessThanOrEqual(frame[2] + TOLERANCE)
      expect(y).toBeLessThanOrEqual(frame[3] + TOLERANCE)
    }
    if (item.geometry.type === 'Polygon' || item.geometry.type === 'MultiPolygon') {
      expectRfc7946(item.geometry, 85.06)
    }
  }
}

function expectMainFrameInFrames(config: CompositeProjectionConfig, result: ProjectedFeatures) {
  const { referenceScale, canvasDimensions: { width, height } } = config
  const subProjections = loader.createSubProjections(config, { scale: referenceScale, translate: [width / 2, height / 2] })
  const mainProjection = subProjections.get(result.mainFrame!)!

  for (const item of result.collection.features) {
    const [left, top, right, bottom] = visibleRectangle(subProjections.get(item.properties.frame)!, config.canvasDimensions)
    for (const position of positionsOf(item.geometry)) {
      const [longitude = 0, latitude = 0] = position
      expect(Math.abs(longitude)).toBeLessThanOrEqual(180)
      expect(Math.abs(latitude)).toBeLessThanOrEqual(90)
      expect(longitude).toBe(Math.round(longitude * 1e6) / 1e6)
      expect(latitude).toBe(Math.round(latitude * 1e6) / 1e6)
      const [x, y] = mainProjection([longitude, latitude])!
      expect(x).toBeGreaterThanOrEqual(left - SIDE_TOLERANCE)
      expect(y).toBeGreaterThanOrEqual(top - SIDE_TOLERANCE)
      expect(x).toBeLessThanOrEqual(right + SIDE_TOLERANCE)
      expect(y).toBeLessThanOrEqual(bottom + SIDE_TOLERANCE)
    }
    for (const segment of segmentsOf(item.geometry)) {
      for (let index = 1; index < segment.length; index++) {
        const previous = segment[index - 1]!
        const current = segment[index]!
        expect(Math.abs(current[0]! - previous[0]!)).toBeLessThanOrEqual(180)
      }
    }
    if (item.geometry.type === 'Polygon' || item.geometry.type === 'MultiPolygon') {
      expectRfc7946(item.geometry, 89)
    }
  }
}

function readTopoCollection(path: string, objectName: string): InputFeatureCollection {
  const topology = JSON.parse(readFileSync(path, 'utf8'))
  return topoFeature(topology, topology.objects[objectName]) as unknown as InputFeatureCollection
}

describe('projectFeatures', () => {
  it('exports the same function from the browser entrypoint', () => {
    expect(browserProjectFeatures).toBe(projectFeatures)
  })

  it('projects all six GeoJSON geometry types in canvas and main-frame spaces', async () => {
    const config = (await getPreset('france-departments-equal'))!
    // Counterclockwise (RFC 7946) exterior ring with clockwise hole
    const parisBox = [[2.1, 48.7], [2.6, 48.7], [2.6, 49.0], [2.1, 49.0], [2.1, 48.7]]
    const parisHole = [[2.25, 48.8], [2.25, 48.9], [2.45, 48.9], [2.45, 48.8], [2.25, 48.8]]
    // Clockwise (d3-geo) exterior ring in Guadeloupe
    const guadeloupeBox = [[-61.7, 16.0], [-61.7, 16.4], [-61.2, 16.4], [-61.2, 16.0], [-61.7, 16.0]]

    const input: InputFeatureCollection = {
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', properties: { kind: 'point-3d', name: 'Paris' }, geometry: { type: 'Point', coordinates: [2.3522, 48.8566, 35.4] } },
        { type: 'Feature', properties: { kind: 'multipoint' }, geometry: { type: 'MultiPoint', coordinates: [[2.35, 48.86], [-61.53, 16.24], [139.69, 35.69]] } },
        { type: 'Feature', properties: { kind: 'line' }, geometry: { type: 'LineString', coordinates: [[-10, 46], [15, 46]] } },
        { type: 'Feature', properties: { kind: 'inset-line' }, geometry: { type: 'LineString', coordinates: [[-61.75, 16.2], [-61.1, 16.2]] } },
        { type: 'Feature', properties: { kind: 'multiline' }, geometry: { type: 'MultiLineString', coordinates: [[[2.0, 48.5], [3.0, 49.0]], [[-61.6, 16.1], [-61.3, 16.3]], [[139.0, 35.0], [140.0, 36.0]]] } },
        { type: 'Feature', properties: { kind: 'polygon-hole' }, geometry: { type: 'Polygon', coordinates: [parisBox, parisHole] } },
        { type: 'Feature', properties: { kind: 'multipolygon' }, geometry: { type: 'MultiPolygon', coordinates: [[parisBox], [guadeloupeBox]] } },
        { type: 'Feature', properties: { kind: 'outside' }, geometry: { type: 'Point', coordinates: [139.69, 35.69] } },
        { type: 'Feature', properties: { kind: 'null-geom' }, geometry: null },
      ],
    }

    for (const coordinateSpace of ['canvas', 'main-frame'] as const) {
      const result = projectFeatures(loader, config, input, { coordinateSpace })
      expect(result.coordinateSpace).toBe(coordinateSpace)
      expect(result.omittedCount).toBe(2)
      expect(result.canvasDimensions).toEqual(config.canvasDimensions)
      expect(result.referenceScale).toBe(config.referenceScale)
      if (coordinateSpace === 'main-frame') {
        expect(result.mainFrame).toBe('FR-MET')
        expectMainFrameInFrames(config, result)
      }
      else {
        expect(result.mainFrame).toBeUndefined()
        expectCanvasInFrames(config, result)
      }

      const byKind = (kind: string) => result.collection.features.filter(item => item.properties.kind === kind)
      expect(byKind('point-3d')).toHaveLength(1)
      expect(byKind('point-3d')[0]!.geometry).toMatchObject({ type: 'Point' })
      expect((byKind('point-3d')[0]!.geometry as { coordinates: Position }).coordinates).toHaveLength(2)

      expect(byKind('multipoint').map(item => item.properties.frame)).toEqual(['FR-MET', 'FR-GP'])
      expect(byKind('line')).toHaveLength(1)
      expect(byKind('line')[0]!.properties.frame).toBe('FR-MET')
      expect(byKind('inset-line')).toHaveLength(1)
      expect(byKind('inset-line')[0]!.properties.frame).toBe('FR-GP')
      expect(byKind('multiline').map(item => item.properties.frame)).toEqual(['FR-MET', 'FR-GP'])

      const holeFeature = byKind('polygon-hole')[0]!
      expect(ringsOf(holeFeature.geometry as AreaGeometry)[0]).toHaveLength(2)

      expect(byKind('multipolygon').map(item => item.properties.frame)).toEqual(['FR-MET', 'FR-GP'])
    }

    // Verify straight line in Mercator inset densifies when inverted into conic main-frame
    const mainResult = projectFeatures(loader, config, input, { coordinateSpace: 'main-frame' })
    const insetLine = mainResult.collection.features.find(item => item.properties.kind === 'inset-line')!
    expect(insetLine.geometry.type).toBe('LineString')
    const lineCoords = (insetLine.geometry as { coordinates: Position[] }).coordinates
    expect(lineCoords.length).toBeGreaterThan(2)

    const { referenceScale, canvasDimensions: { width, height } } = config
    const subProjections = loader.createSubProjections(config, { scale: referenceScale, translate: [width / 2, height / 2] })
    const metProjection = subProjections.get('FR-MET')!
    const gpProjection = subProjections.get('FR-GP')!
    const expectedY = gpProjection([-61.4, 16.2])![1]
    for (let index = 1; index < lineCoords.length; index++) {
      const midLon = (lineCoords[index - 1]![0]! + lineCoords[index]![0]!) / 2
      const midLat = (lineCoords[index - 1]![1]! + lineCoords[index]![1]!) / 2
      const [, y] = metProjection([midLon, midLat])!
      expect(Math.abs(y - expectedY)).toBeLessThan(SIDE_TOLERANCE)
    }
  })

  it('aligns pixel-for-pixel with composeTerritories in both canvas and main-frame spaces', async () => {
    const config = (await getPreset('portugal-adjusted'))!
    const { buildTerritories } = await import('@atlas-composer/preset-library')
    const { createRequire } = await import('node:module')
    const require = createRequire(import.meta.url)
    const atlas = require('@atlas-composer/preset-library/atlases/portugal')
    const { collection: territories } = buildTerritories(atlas, naturalEarthSource('50m'))

    // Pick one interior vertex from mainland, Madeira, and Azores
    const samplePoints: InputFeatureCollection = {
      type: 'FeatureCollection',
      features: territories.features.map((territory) => {
        const vertex = ringsOf(territory.geometry)[0]![0]![0]!
        return {
          type: 'Feature',
          properties: { territoryCode: territory.properties.code },
          geometry: { type: 'Point', coordinates: vertex },
        }
      }),
    }

    for (const coordinateSpace of ['canvas', 'main-frame'] as const) {
      const composed = composeTerritories(loader, config, territories, { coordinateSpace })
      const projected = projectFeatures(loader, config, samplePoints, { coordinateSpace })

      expect(projected.coordinateSpace).toBe(composed.coordinateSpace)
      expect(projected.mainFrame).toBe(composed.mainFrame)
      expect(projected.collection.features).toHaveLength(territories.features.length)

      for (const pointFeature of projected.collection.features) {
        const matchingTerritory = composed.collection.features.find(
          item => item.properties.code === pointFeature.properties.territoryCode,
        )!
        expect(pointFeature.properties.frame).toBe(matchingTerritory.properties.frame)
        const [px, py] = (pointFeature.geometry as { coordinates: Position }).coordinates
        const nearest = ringsOf(matchingTerritory.geometry).flat(2).reduce((best, [vx = 0, vy = 0]) =>
          Math.min(best, Math.hypot(vx - px!, vy - py!)), Infinity)
        expect(nearest).toBeLessThan(TOLERANCE)
      }
    }
  })

  it('projects real sub-territory polygons without atlas territory codes', async () => {
    const franceConfig = (await getPreset('france-departments-equal'))!
    const franceDepts = readTopoCollection('src/public/examples/france-departements.json', 'entities')

    for (const coordinateSpace of ['canvas', 'main-frame'] as const) {
      const result = projectFeatures(loader, franceConfig, franceDepts, { coordinateSpace })
      expect(result.collection.features).toHaveLength(franceDepts.features.length)
      expect(result.omittedCount).toBe(0)
      if (coordinateSpace === 'canvas') {
        expectCanvasInFrames(franceConfig, result)
      }
      else {
        expect(result.mainFrame).toBe('FR-MET')
        expectMainFrameInFrames(franceConfig, result)
      }

      const paris = result.collection.features.find(item => item.properties.code === '75')!
      expect(paris.properties).toMatchObject({ code: '75', name: 'Paris', frame: 'FR-MET' })
      const reunion = result.collection.features.find(item => item.properties.code === '974')!
      expect(reunion.properties.frame).toBe('FR-RE')
    }

    const portugalConfig = (await getPreset('portugal-adjusted'))!
    const portugalNuts3 = readTopoCollection('src/public/examples/portugal-nuts3.json', 'entities')
    const ptResult = projectFeatures(loader, portugalConfig, portugalNuts3, { coordinateSpace: 'main-frame' })
    expect(ptResult.collection.features).toHaveLength(portugalNuts3.features.length)
    expect(ptResult.omittedCount).toBe(0)
    expectMainFrameInFrames(portugalConfig, ptResult)
  })

  it('handles shared frames without duplication and assigns matching member frame codes', async () => {
    // FR-MF and FR-BL share one physical frame in france-inhabited-equal
    const franceConfig = (await getPreset('france-inhabited-equal'))!
    const caribbean: InputFeatureCollection = {
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', properties: { name: 'Marigot' }, geometry: { type: 'Point', coordinates: [-63.08, 18.07] } },
        { type: 'Feature', properties: { name: 'Gustavia' }, geometry: { type: 'Point', coordinates: [-62.85, 17.90] } },
        { type: 'Feature', properties: { name: 'Ferry' }, geometry: { type: 'LineString', coordinates: [[-63.08, 18.07], [-62.85, 17.90]] } },
      ],
    }
    const caribbeanResult = projectFeatures(loader, franceConfig, caribbean)
    expect(caribbeanResult.collection.features.map(item => [item.properties.name, item.properties.frame])).toEqual([
      ['Marigot', 'FR-MF'],
      ['Gustavia', 'FR-BL'],
      ['Ferry', 'FR-MF'],
    ])
    expectCanvasInFrames(franceConfig, caribbeanResult)

    // JP-MAIN and JP-01 share one physical frame in japan-inhabited-equal
    const japanEqual = (await getPreset('japan-inhabited-equal'))!
    const japanData: InputFeatureCollection = {
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', properties: { name: 'Tokyo' }, geometry: { type: 'Point', coordinates: [139.69, 35.69] } },
        { type: 'Feature', properties: { name: 'Sapporo' }, geometry: { type: 'Point', coordinates: [141.35, 43.06] } },
        { type: 'Feature', properties: { name: 'Shinkansen' }, geometry: { type: 'LineString', coordinates: [[139.69, 35.69], [141.35, 43.06]] } },
      ],
    }
    const japanResult = projectFeatures(loader, japanEqual, japanData, { coordinateSpace: 'main-frame' })
    expect(japanResult.collection.features.map(item => [item.properties.name, item.properties.frame])).toEqual([
      ['Tokyo', 'JP-MAIN'],
      ['Sapporo', 'JP-01'],
      ['Shinkansen', 'JP-MAIN'],
    ])
    expectMainFrameInFrames(japanEqual, japanResult)
  })

  it('handles overlapping frames and zoomed insets consistently with compose', async () => {
    // Japan adjusted: Hokkaido (JP-01) overlaps JP-MAIN on canvas, Korea stays excluded
    const japanAdjusted = (await getPreset('japan-adjusted'))!
    const japanCities: InputFeatureCollection = {
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', properties: { name: 'Tokyo' }, geometry: { type: 'Point', coordinates: [139.69, 35.69] } },
        { type: 'Feature', properties: { name: 'Hakodate' }, geometry: { type: 'Point', coordinates: [140.73, 41.77] } },
        { type: 'Feature', properties: { name: 'Sapporo' }, geometry: { type: 'Point', coordinates: [141.35, 43.06] } },
        { type: 'Feature', properties: { name: 'Naha' }, geometry: { type: 'Point', coordinates: [127.68, 26.21] } },
        { type: 'Feature', properties: { name: 'Seoul' }, geometry: { type: 'Point', coordinates: [126.98, 37.57] } },
      ],
    }
    const japanResult = projectFeatures(loader, japanAdjusted, japanCities)
    expect(japanResult.collection.features.map(item => [item.properties.name, item.properties.frame])).toEqual([
      ['Tokyo', 'JP-MAIN'],
      ['Hakodate', 'JP-01'],
      ['Sapporo', 'JP-01'],
      ['Naha', 'JP-RYU'],
    ])
    expect(japanResult.omittedCount).toBe(1)

    // Zoomed inset over Paris added to france-departments-equal
    const baseFrance = (await getPreset('france-departments-equal'))!
    const met = baseFrance.territories.find(entry => entry.code === 'FR-MET')!
    const parisInset: TerritoryConfig = {
      ...met,
      code: 'ZZ-1',
      name: 'Paris',
      bounds: [[1.4, 48.1], [3.5, 49.2]],
      projection: {
        ...met.projection,
        parameters: { ...met.projection.parameters, center: [0, 48.85], rotate: [-2.35, 0, 0], scaleMultiplier: 4 },
      },
      layout: { translateOffset: [360, 120], pixelClipExtent: [-80, -80, 80, 80] },
    }
    const franceWithInset: CompositeProjectionConfig = {
      ...baseFrance,
      territories: [parisInset, ...baseFrance.territories],
    }

    const data: InputFeatureCollection = {
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', properties: { name: 'Paris' }, geometry: { type: 'Point', coordinates: [2.35, 48.86] } },
        { type: 'Feature', properties: { name: 'Marseille' }, geometry: { type: 'Point', coordinates: [5.37, 43.30] } },
        { type: 'Feature', properties: { name: 'Paris-Lyon' }, geometry: { type: 'LineString', coordinates: [[2.35, 48.86], [4.83, 45.76]] } },
      ],
    }
    for (const coordinateSpace of ['canvas', 'main-frame'] as const) {
      const result = projectFeatures(loader, franceWithInset, data, { coordinateSpace })
      const framesOfName = (name: string) => result.collection.features.filter(item => item.properties.name === name).map(item => item.properties.frame)
      expect(framesOfName('Paris')).toEqual(['ZZ-1', 'FR-MET'])
      expect(framesOfName('Marseille')).toEqual(['FR-MET'])
      expect(framesOfName('Paris-Lyon')).toEqual(['ZZ-1', 'FR-MET'])
      if (coordinateSpace === 'canvas') {
        expectCanvasInFrames(franceWithInset, result)
      }
      else {
        expectMainFrameInFrames(franceWithInset, result)
      }
    }
  })

  it('projects antimeridian-crossing points, lines and polygons across Fiji, New Zealand and Pacific presets', async () => {
    // Fiji: antimeridian meridian line, crossing line, unsplit RFC 7946 polygon and split RFC 7946 polygon
    const fijiConfig = (await getPreset('fiji-adjusted'))!
    const fijiTerritories = JSON.parse(run(['territories', 'fiji'])) as InputFeatureCollection
    const fijiMainInput = fijiTerritories.features.find(item => item.properties?.code === 'FJ-MAIN')!

    const fijiData: InputFeatureCollection = {
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', properties: { kind: 'antimeridian-east' }, geometry: { type: 'Point', coordinates: [180, -18] } },
        { type: 'Feature', properties: { kind: 'antimeridian-west' }, geometry: { type: 'Point', coordinates: [-180, -18] } },
        { type: 'Feature', properties: { kind: 'meridian-line' }, geometry: { type: 'LineString', coordinates: [[180, -25], [180, -10]] } },
        { type: 'Feature', properties: { kind: 'crossing-line' }, geometry: { type: 'LineString', coordinates: [[178, -18], [-179, -18]] } },
        { type: 'Feature', properties: { kind: 'split-line' }, geometry: { type: 'MultiLineString', coordinates: [[[178, -17], [180, -17]], [[-180, -17], [-179, -17]]] } },
        { type: 'Feature', properties: { kind: 'unsplit-poly' }, geometry: { type: 'Polygon', coordinates: [[[179.5, -17], [-179.5, -17], [-179.5, -16], [179.5, -16], [179.5, -17]]] } },
        { type: 'Feature', properties: { kind: 'split-fiji' }, geometry: fijiMainInput.geometry },
      ],
    }

    const fijiCanvas = projectFeatures(loader, fijiConfig, fijiData, { coordinateSpace: 'canvas' })
    expect(fijiCanvas.omittedCount).toBe(0)
    expectCanvasInFrames(fijiConfig, fijiCanvas)

    // Both +180 and -180 project to the exact same canvas coordinate
    const eastPoint = fijiCanvas.collection.features.find(item => item.properties.kind === 'antimeridian-east')!.geometry as { coordinates: Position }
    const westPoint = fijiCanvas.collection.features.find(item => item.properties.kind === 'antimeridian-west')!.geometry as { coordinates: Position }
    expect(Math.hypot(eastPoint.coordinates[0]! - westPoint.coordinates[0]!, eastPoint.coordinates[1]! - westPoint.coordinates[1]!)).toBeLessThan(TOLERANCE)

    // Split RFC 7946 Fiji islands rejoin seamlessly across the antimeridian in canvas space
    const splitFiji = fijiCanvas.collection.features.find(item => item.properties.kind === 'split-fiji')!
    const polygonOfVertex = new Map<string, number>()
    ringsOf(splitFiji.geometry as AreaGeometry).forEach((polygon, index) => {
      for (const [longitude = 0, latitude = 0] of polygon.flat()) {
        const key = `${longitude.toFixed(9)} ${latitude.toFixed(9)}`
        expect(polygonOfVertex.get(key) ?? index).toBe(index)
        polygonOfVertex.set(key, index)
      }
    })

    const fijiMain = projectFeatures(loader, fijiConfig, fijiData, { coordinateSpace: 'main-frame' })
    expect(fijiMain.coordinateSpace).toBe('main-frame')
    expect(fijiMain.omittedCount).toBe(0)
    expectMainFrameInFrames(fijiConfig, fijiMain)
    expect(fijiMain.collection.features.find(item => item.properties.kind === 'crossing-line')!.geometry.type).toBe('MultiLineString')
    expect(fijiMain.collection.features.find(item => item.properties.kind === 'unsplit-poly')!.geometry.type).toBe('MultiPolygon')

    // New Zealand: Wellington (NZ-MAIN) and Waitangi on Chatham Islands (NZ-CIT, west of 180)
    const nzConfig = (await getPreset('new-zealand-adjusted'))!
    const nzData: InputFeatureCollection = {
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', properties: { name: 'Wellington' }, geometry: { type: 'Point', coordinates: [174.7762, -41.2865] } },
        { type: 'Feature', properties: { name: 'Waitangi' }, geometry: { type: 'Point', coordinates: [-176.5597, -43.9535] } },
      ],
    }
    for (const coordinateSpace of ['canvas', 'main-frame'] as const) {
      const nzResult = projectFeatures(loader, nzConfig, nzData, { coordinateSpace })
      expect(nzResult.collection.features.map(item => [item.properties.name, item.properties.frame])).toEqual([
        ['Wellington', 'NZ-MAIN'],
        ['Waitangi', 'NZ-CIT'],
      ])
      if (coordinateSpace === 'canvas') {
        expectCanvasInFrames(nzConfig, nzResult)
      }
      else {
        expectMainFrameInFrames(nzConfig, nzResult)
      }
    }

    // Pacific: zoomed insets + antimeridian-crossing Pacific overview with global cities
    const pacificConfig = (await getPreset('pacific-adjusted'))!
    const places = JSON.parse(readFileSync('src/public/examples/world-places.json', 'utf8')) as Array<[number, number, number, string, number, string]>
    const placesCollection: InputFeatureCollection = {
      type: 'FeatureCollection',
      features: places.map(([longitude, latitude, population, name, capital, iso]) => ({
        type: 'Feature',
        properties: { name, population, capital, iso },
        geometry: { type: 'Point', coordinates: [longitude, latitude] },
      })),
    }
    for (const coordinateSpace of ['canvas', 'main-frame'] as const) {
      const pacificResult = projectFeatures(loader, pacificConfig, placesCollection, { coordinateSpace })
      expect(pacificResult.coordinateSpace).toBe(coordinateSpace)
      const papeeteFrames = pacificResult.collection.features
        .filter(item => item.properties.name === 'Papeete')
        .map(item => item.properties.frame)
      expect(papeeteFrames).toEqual(['ZZ-17', 'ZZ-1'])
      if (coordinateSpace === 'canvas') {
        expectCanvasInFrames(pacificConfig, pacificResult)
      }
      else {
        expectMainFrameInFrames(pacificConfig, pacificResult)
      }
    }
  })

  it('falls back to canvas when main-frame cannot invert a projected inset', () => {
    const worldWithInset: CompositeProjectionConfig = {
      version: '1.2',
      metadata: { atlasId: 'world', atlasName: 'World' },
      referenceScale: 90,
      canvasDimensions: { width: 960, height: 500 },
      territories: [
        {
          code: 'ZZ-2',
          name: 'Lesser Antilles',
          projection: { id: 'mercator', family: 'CYLINDRICAL', parameters: { rotate: [0, 0, 0], center: [-62, 15], scaleMultiplier: 8 } },
          layout: { translateOffset: [400, -60], pixelClipExtent: [-50, -60, 50, 60] },
          bounds: [[-66, 10], [-58, 20]],
        },
        {
          code: 'ZZ-1',
          name: 'World',
          projection: { id: 'natural-earth', family: 'PSEUDOCYLINDRICAL', parameters: { rotate: [0, 0, 0], center: [0, 0], scaleMultiplier: 1 } },
          layout: { translateOffset: [-80, -60], pixelClipExtent: [-300, -170, 300, 170] },
          bounds: [[-180, -90], [180, 90]],
        },
      ],
    }

    const input: InputFeatureCollection = {
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', properties: { name: 'Roseau' }, geometry: { type: 'Point', coordinates: [-61.39, 15.30] } },
      ],
    }
    const fallback = projectFeatures(loader, worldWithInset, input, { coordinateSpace: 'main-frame' })
    const canvas = projectFeatures(loader, worldWithInset, input, { coordinateSpace: 'canvas' })
    expect(fallback.coordinateSpace).toBe('canvas')
    expect(fallback.mainFrame).toBeUndefined()
    expect(fallback.collection).toEqual(canvas.collection)
  })

  it('skips zero-area frames and supports entries without bounds', async () => {
    const base = (await getPreset('portugal-adjusted'))!
    const modified: CompositeProjectionConfig = {
      ...base,
      territories: base.territories.map((territory, index) => {
        if (index === 0) {
          const { bounds: _removed, ...unbounded } = territory
          return unbounded
        }
        if (index === 1) {
          return { ...territory, layout: { ...territory.layout, pixelClipExtent: [0, -250, 0, -250] } }
        }
        return territory
      }),
    }

    const input: InputFeatureCollection = {
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', properties: { name: 'Lisbon' }, geometry: { type: 'Point', coordinates: [-9.14, 38.72] } },
        { type: 'Feature', properties: { name: 'Funchal' }, geometry: { type: 'Point', coordinates: [-16.91, 32.65] } },
      ],
    }
    const result = projectFeatures(loader, modified, input)
    expect(result.collection.features.map(item => [item.properties.name, item.properties.frame])).toEqual([
      ['Lisbon', 'PT-CONT'],
    ])
    expect(result.omittedCount).toBe(1)
  })

  it('preserves user feature properties without mutating inputs or clobbering an existing frame property', async () => {
    const config = (await getPreset('portugal-adjusted'))!
    const originalProps = { name: 'Bridge', count: 42, nested: { ok: true }, frame: 'steel' }
    const input: InputFeatureCollection = {
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', id: 'string-id', properties: originalProps, geometry: { type: 'Point', coordinates: [-9.14, 38.72] } },
        { type: 'Feature', properties: null, geometry: { type: 'Point', coordinates: [-8.61, 41.15] } },
      ],
    }

    const result = projectFeatures(loader, config, input)
    expect(result.collection.features).toHaveLength(2)
    expect(result.collection.features[0]!.properties).toEqual({ name: 'Bridge', count: 42, nested: { ok: true }, frame: 'steel' })
    expect(result.collection.features[0]!.properties).not.toBe(originalProps)
    expect('id' in result.collection.features[0]!).toBe(false)
    expect(result.collection.features[1]!.properties).toEqual({ frame: 'PT-CONT' })
    expect(originalProps).toEqual({ name: 'Bridge', count: 42, nested: { ok: true }, frame: 'steel' })
  })

  it('accepts an empty FeatureCollection', async () => {
    const config = (await getPreset('portugal-adjusted'))!
    const result = projectFeatures(loader, config, { type: 'FeatureCollection', features: [] })
    expect(result).toEqual({
      collection: { type: 'FeatureCollection', features: [] },
      coordinateSpace: 'canvas',
      canvasDimensions: config.canvasDimensions,
      referenceScale: config.referenceScale,
      omittedCount: 0,
    })
  })

  it('throws explicit errors for invalid GeoJSON inputs and invalid configs', async () => {
    const config = (await getPreset('portugal-adjusted'))!

    expect(() => projectFeatures(loader, { ...config, territories: [] }, { type: 'FeatureCollection', features: [] })).toThrow(ConfigValidationError)
    expect(() => projectFeatures(loader, config, null as unknown as InputFeatureCollection)).toThrow('FeatureCollection')
    expect(() => projectFeatures(loader, config, { type: 'Feature', features: [] })).toThrow('FeatureCollection')
    expect(() => projectFeatures(loader, config, { type: 'FeatureCollection', features: 'bad' as unknown as [] })).toThrow('features array')
    expect(() => projectFeatures(loader, config, {
      type: 'FeatureCollection',
      features: [{ type: 'NotAFeature', properties: {}, geometry: null }],
    })).toThrow('index 0')
    expect(() => projectFeatures(loader, config, {
      type: 'FeatureCollection',
      features: [{ type: 'Feature', properties: [] as unknown as Record<string, unknown>, geometry: null }],
    })).toThrow('invalid properties')
    expect(() => projectFeatures(loader, config, {
      type: 'FeatureCollection',
      features: [{ type: 'Feature', properties: {}, geometry: { type: 'GeometryCollection', geometries: [] } }],
    })).toThrow('unsupported geometry type "GeometryCollection"')
    expect(() => projectFeatures(loader, config, {
      type: 'FeatureCollection',
      features: [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [Number.NaN, 48] } }],
    })).toThrow('invalid longitude')
    expect(() => projectFeatures(loader, config, {
      type: 'FeatureCollection',
      features: [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [35.69, 139.69] } }],
    })).toThrow('invalid latitude')
    expect(() => projectFeatures(loader, config, {
      type: 'FeatureCollection',
      features: [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [181, 0] } }],
    })).toThrow('invalid longitude')
    expect(() => projectFeatures(loader, config, {
      type: 'FeatureCollection',
      features: [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [[2, 48]] } }],
    })).toThrow('fewer than 2 positions')
    expect(() => projectFeatures(loader, config, {
      type: 'FeatureCollection',
      features: [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[[2, 48], [3, 48], [3, 49]]] } }],
    })).toThrow('fewer than 4 positions')
    expect(() => projectFeatures(loader, config, {
      type: 'FeatureCollection',
      features: [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[[2, 48], [3, 48], [3, 49], [2, 49]]] } }],
    })).toThrow('unclosed polygon ring')
  })
})

describe('atlas-composer project CLI', () => {
  it('projects user GeoJSON in canvas and main-frame spaces and writes sidecar metadata', async () => {
    const dataPath = join(directory, 'cities.geojson')
    const outCanvas = join(directory, 'cities-canvas.geojson')
    const outMain = join(directory, 'cities-main.geojson')

    writeFileSync(dataPath, JSON.stringify({
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', properties: { city: 'Paris', pop: 2100000 }, geometry: { type: 'Point', coordinates: [2.3522, 48.8566] } },
        { type: 'Feature', properties: { city: 'Fort-de-France', pop: 76000 }, geometry: { type: 'Point', coordinates: [-61.0588, 14.6161] } },
        { type: 'Feature', properties: { city: 'Tokyo', pop: 14000000 }, geometry: { type: 'Point', coordinates: [139.6917, 35.6895] } },
      ],
    }))

    run(['project', 'france-departments-equal', '--data', dataPath, '--out', outCanvas])
    const canvasGeo = JSON.parse(readFileSync(outCanvas, 'utf8')) as ProjectedFeatures['collection']
    const canvasMeta = JSON.parse(readFileSync(`${outCanvas}.json`, 'utf8')) as Omit<ProjectedFeatures, 'collection'>
    expect(canvasMeta.coordinateSpace).toBe('canvas')
    expect(canvasMeta.omittedCount).toBe(1)
    expect(canvasGeo.features.map(item => [item.properties.city, item.properties.frame])).toEqual([
      ['Paris', 'FR-MET'],
      ['Fort-de-France', 'FR-MQ'],
    ])

    run(['project', 'france-departments-equal', '--data', dataPath, '--out', outMain, '--coordinates', 'main-frame'])
    const mainGeo = JSON.parse(readFileSync(outMain, 'utf8')) as ProjectedFeatures['collection']
    const mainMeta = JSON.parse(readFileSync(`${outMain}.json`, 'utf8')) as Omit<ProjectedFeatures, 'collection'>
    expect(mainMeta.coordinateSpace).toBe('main-frame')
    expect(mainMeta.mainFrame).toBe('FR-MET')
    expect(mainMeta.omittedCount).toBe(1)
    const paris = mainGeo.features.find(item => item.properties.city === 'Paris')!
    expect((paris.geometry as { coordinates: Position }).coordinates).toEqual([2.3522, 48.8566])
  })

  it('projects against an exported configuration JSON file', async () => {
    const config = (await getPreset('portugal-adjusted'))!
    const configPath = join(directory, 'portugal.json')
    const dataPath = join(directory, 'pt-points.geojson')
    const outPath = join(directory, 'pt-out.geojson')
    writeFileSync(configPath, JSON.stringify(config))
    writeFileSync(dataPath, JSON.stringify({
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', properties: { city: 'Lisbon' }, geometry: { type: 'Point', coordinates: [-9.14, 38.72] } },
      ],
    }))

    run(['project', configPath, '--data', dataPath, '--out', outPath])
    const geo = JSON.parse(readFileSync(outPath, 'utf8')) as ProjectedFeatures['collection']
    expect(geo.features).toHaveLength(1)
    expect(geo.features[0]!.properties).toEqual({ city: 'Lisbon', frame: 'PT-CONT' })
  })

  it('exits with code 1 on missing options, invalid coordinates, or invalid GeoJSON', () => {
    const dataPath = join(directory, 'bad.geojson')
    const outPath = join(directory, 'bad-out.geojson')
    writeFileSync(dataPath, JSON.stringify({ type: 'Point', coordinates: [2, 48] }))

    expect(failureOf(['project', 'portugal-adjusted', '--out', outPath])).toContain('--data')
    expect(failureOf(['project', 'portugal-adjusted', '--data', dataPath])).toContain('--out')
    expect(failureOf(['project', 'portugal-adjusted', '--data', dataPath, '--out', outPath, '--coordinates', 'wgs84'])).toContain('Unknown coordinate space')
    expect(failureOf(['project', 'atlantis', '--data', dataPath, '--out', outPath])).toContain('Unknown preset "atlantis"')
    expect(failureOf(['project', 'portugal-adjusted', '--data', dataPath, '--out', outPath])).toContain('FeatureCollection')
  })
})
