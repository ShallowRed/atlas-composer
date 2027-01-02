import type { GeoBounds, SubProjectionEntry } from '@atlas-composer/projection-core'
import type { CompositeProjectionConfig, ProjectionParameters } from '@atlas-composer/specification'
import type { GeoConicProjection } from 'd3-geo'

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { applyRenderingParameters, boundsToArray, buildCompositeProjection, calculateClipExtentFromBounds, CENTER_PLACED_CYLINDRICAL_IDS, invertWithBoundsValidation } from '@atlas-composer/projection-core'
import { DEFAULT_SCALE_MULTIPLIER, PROJECTION_CATALOG } from '@atlas-composer/specification'
import { geoConicConformal, geoConicEqualArea, geoEquirectangular, geoMercator, geoPath } from 'd3-geo'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { ConfigValidationError, ProjectionLoader, validateConfig } from '../src'
import { d3ProjectionFactories } from '../src/d3-projection-helpers'
import { presetOf } from './presets'

function readFormatFixture(name: string): CompositeProjectionConfig {
  return JSON.parse(readFileSync(resolve(import.meta.dirname, `../../specification/__tests__/fixtures/valid/${name}.json`), 'utf8'))
}

describe('projection-loader', () => {
  const loader = new ProjectionLoader()

  beforeAll(() => {
    loader.registerAll(d3ProjectionFactories)
  })

  const mockConfig: CompositeProjectionConfig = {
    version: '1.0',
    metadata: {
      atlasId: 'france',
      atlasName: 'France',
      exportDate: '2025-10-16T16:00:00.000Z',
      createdWith: 'atlas-composer',
    },
    referenceScale: 2700,
    canvasDimensions: {
      width: 960,
      height: 500,
    },
    territories: [
      {
        code: 'FR-MET',
        name: 'France Métropolitaine',
        projection: {
          id: 'conic-conformal',
          family: 'CONIC',
          parameters: {
            rotate: [-3, -46.2, 0],
            parallels: [0, 60],
            scaleMultiplier: 1,
          },
        },
        layout: {
          translateOffset: [0, 0],
          pixelClipExtent: [-280, -250, 270, 250],
        },
        bounds: [
          [-6.5, 41],
          [10, 51.5],
        ],
      },
      {
        code: 'FR-GP',
        name: 'Guadeloupe',
        projection: {
          id: 'mercator',
          family: 'CYLINDRICAL',
          parameters: {
            center: [-61.46, 16.14],
            scaleMultiplier: 1.4,
          },
        },
        layout: {
          translateOffset: [-324, -38],
          pixelClipExtent: [-54, -48, 55, 38],
        },
        bounds: [
          [-61.81, 15.83],
          [-61, 16.52],
        ],
      },
    ],
  }

  describe('validateConfig', () => {
    it('should accept a correct configuration', () => {
      expect(validateConfig(mockConfig)).toEqual({ valid: true, errors: [], warnings: [] })
    })

    it('should report a missing field', () => {
      const { valid, errors } = validateConfig({ ...mockConfig, metadata: undefined })

      expect(valid).toBe(false)
      expect(errors).toEqual([expect.objectContaining({ path: 'metadata', code: 'MISSING_FIELD' })])
    })

    it('should report a value outside the format', () => {
      const { valid, errors } = validateConfig({ ...mockConfig, territories: [] })

      expect(valid).toBe(false)
      expect(errors).toEqual([expect.objectContaining({ path: 'territories', code: 'INVALID_VALUE' })])
    })
  })

  describe('load', () => {
    it('should create a projection from valid configuration', () => {
      const projection = loader.load(mockConfig, {
        width: 800,
        height: 600,
      })

      expect(projection).toBeDefined()
      expect(typeof projection).toBe('function')
      expect(projection.scale).toBeDefined()
      expect(projection.translate).toBeDefined()
    })

    it('should accept any version of major 1', () => {
      expect(() => loader.load({ ...mockConfig, version: '1.1' }, { width: 800, height: 600 })).not.toThrow()
    })

    it('should give for a configuration with the state of the editor the points of the same configuration without it', () => {
      const { editor } = readFormatFixture('editor')
      const size = { width: 800, height: 600 }
      const withEditor = loader.load({ ...mockConfig, version: '1.2', editor }, size)
      const without = loader.load(mockConfig, size)

      for (const point of [[2, 46], [-61.5, 16.2], [-53, 4]] as [number, number][]) {
        expect(withEditor(point)).toEqual(without(point))
        expect(withEditor.invert!(without(point) ?? [0, 0])).toEqual(without.invert!(without(point) ?? [0, 0]))
      }
    })

    it('should throw a ConfigValidationError for a configuration the format refuses', () => {
      const invalid = { ...mockConfig, version: '2.0' }

      expect(() => loader.load(invalid, { width: 800, height: 600 })).toThrow(ConfigValidationError)
      expect(() => loader.load(invalid, { width: 800, height: 600 })).toThrow('version: must match pattern')
    })

    it('should load a territory without bounds, whose points the composite does not project', () => {
      const projection = loader.load(readFormatFixture('without-bounds'), { width: 960, height: 500 })

      expect(projection([-61.46, 16.14])).toBeNull()
    })

    it('should prefer the factory registered under an alias', () => {
      const aliasLoader = new ProjectionLoader()
      const identifierFactory = vi.fn(() => geoConicEqualArea())
      const aliasFactory = vi.fn(() => geoConicEqualArea())
      aliasLoader.register('conic-equal-area', identifierFactory)
      aliasLoader.register('albers', aliasFactory)
      const territory = mockConfig.territories[0]

      aliasLoader.load(
        { ...mockConfig, territories: [{ ...territory, projection: { ...territory.projection, id: 'albers' } }] },
        { width: 960, height: 500 },
      )

      expect(aliasFactory).toHaveBeenCalled()
      expect(identifierFactory).not.toHaveBeenCalled()
    })

    it('should reject unregistered projection IDs', () => {
      const invalid = {
        ...mockConfig,
        territories: [
          {
            ...mockConfig.territories[0]!,
            projection: {
              ...mockConfig.territories[0]!.projection,
              id: 'unknown-projection',
            },
          },
        ],
      }
      expect(() =>
        loader.load(invalid, { width: 800, height: 600 }),
      ).toThrow('is not registered')
    })

    it('should handle debug mode', () => {
      const projection = loader.load(mockConfig, {
        width: 800,
        height: 600,
        debug: true,
      })

      expect(projection).toBeDefined()
    })
  })

  describe('loadFromJSON', () => {
    it('should load projection from JSON string', () => {
      const jsonString = JSON.stringify(mockConfig)
      const projection = loader.loadFromJSON(jsonString, {
        width: 800,
        height: 600,
      })

      expect(projection).toBeDefined()
    })

    it('should reject invalid JSON', () => {
      expect(() =>
        loader.loadFromJSON('not valid json', { width: 800, height: 600 }),
      ).toThrow('Invalid JSON')
    })

    it('should throw a ConfigValidationError for a configuration the format refuses', () => {
      const invalid = JSON.stringify({ version: '1.0' })
      expect(() => loader.loadFromJSON(invalid, { width: 800, height: 600 })).toThrow(ConfigValidationError)
    })

    it('should list the errors of the format in the ConfigValidationError', () => {
      const invalid = JSON.stringify({ ...mockConfig, referenceScale: undefined })

      expect(() => loader.loadFromJSON(invalid, { width: 800, height: 600 })).toThrow(expect.objectContaining({
        name: 'ConfigValidationError',
        message: expect.stringContaining('- referenceScale: must have required property \'referenceScale\''),
        errors: [expect.objectContaining({ path: 'referenceScale', code: 'MISSING_FIELD' })],
      }))
    })
  })

  describe('getRegistered', () => {
    it('should return array of registered projection IDs', () => {
      const projections = loader.getRegistered()

      expect(Array.isArray(projections)).toBe(true)
      expect(projections.length).toBeGreaterThan(0)
    })

    it('should include common projections', () => {
      const projections = loader.getRegistered()

      expect(projections).toContain('mercator')
      expect(projections).toContain('conic-conformal')
      expect(projections).toContain('azimuthal-equal-area')
    })
  })

  describe('projection functionality', () => {
    it('should project points correctly', () => {
      const projection = loader.load(mockConfig, {
        width: 800,
        height: 600,
      })

      // Project a point in France (Paris)
      const result = projection([2.35, 48.85])

      expect(result).toBeDefined()
      expect(Array.isArray(result)).toBe(true)
      expect(result).toHaveLength(2)
      expect(typeof result![0]).toBe('number')
      expect(typeof result![1]).toBe('number')
    })

    it('should have scale and translate methods', () => {
      const projection = loader.load(mockConfig, {
        width: 800,
        height: 600,
      })

      expect(projection.scale).toBeDefined()
      expect(typeof projection.scale).toBe('function')
      expect(projection.translate).toBeDefined()
      expect(typeof projection.translate).toBe('function')
    })

    it('should have stream method for geometry', () => {
      const projection = loader.load(mockConfig, {
        width: 800,
        height: 600,
      })

      expect(projection.stream).toBeDefined()
      expect(typeof projection.stream).toBe('function')

      const mockStream = {
        point: () => {},
        lineStart: () => {},
        lineEnd: () => {},
        polygonStart: () => {},
        polygonEnd: () => {},
        sphere: () => {},
      }

      if (projection.stream) {
        const stream = projection.stream(mockStream)
        expect(stream).toBeDefined()
      }
    })
  })

  describe('dynamic scale and translate', () => {
    const paris: [number, number] = [2.35, 48.85]

    it('should scale the canvas dimensions to fit the requested size', () => {
      const projection = loader.load(mockConfig, { width: 800, height: 600 })

      expect(projection.scale()).toBeCloseTo(2700 * 800 / 960)
      expect(projection.translate()).toEqual([400, 300])
    })

    it('should scale every territory around the translate', () => {
      const projection = loader.load(mockConfig, { width: 800, height: 600 })
      const [x, y] = projection(paris)!

      projection.scale(projection.scale() * 2)
      const [x2, y2] = projection(paris)!

      expect(x2 - 400).toBeCloseTo((x - 400) * 2)
      expect(y2 - 300).toBeCloseTo((y - 300) * 2)
    })

    it('should move every territory with the translate', () => {
      const projection = loader.load(mockConfig, { width: 800, height: 600 })
      const [x, y] = projection(paris)!

      projection.translate([450, 320])
      const [x2, y2] = projection(paris)!

      expect(x2).toBeCloseTo(x + 50)
      expect(y2).toBeCloseTo(y + 20)
    })

    it('should invert a point after a scale change', () => {
      const projection = loader.load(mockConfig, { width: 800, height: 600 })
      projection.scale(5000)

      const [lon, lat] = projection.invert(projection(paris)!)!

      expect(lon).toBeCloseTo(paris[0])
      expect(lat).toBeCloseTo(paris[1])
    })

    it('should fit a size as a load with that size', () => {
      const fitted = loader.load(mockConfig, { width: 800, height: 600 }).fitSize([1200, 400], {})
      const loaded = loader.load(mockConfig, { width: 1200, height: 400 })

      expect(fitted.scale()).toBeCloseTo(loaded.scale())
      expect(fitted(paris)).toEqual(loaded(paris))
    })

    it('should fit an extent by centering the fitted size in it', () => {
      const projection = loader.load(mockConfig, { width: 800, height: 600 })
        .fitExtent([[20, 20], [780, 580]], {})

      expect(projection.scale()).toBeCloseTo(2700 * 760 / 960)
      expect(projection.translate()).toEqual([400, 300])
    })
  })

  describe('d3 parameters', () => {
    function loadTerritory(
      parameters: ProjectionParameters,
      overrides: Partial<CompositeProjectionConfig['territories'][number]> = {},
    ): GeoConicProjection {
      const created: GeoConicProjection[] = []
      const spyLoader = new ProjectionLoader()
      spyLoader.register('conic-conformal', () => {
        const projection = geoConicConformal()
        vi.spyOn(projection, 'clipAngle')
        created.push(projection)
        return projection
      })
      const territory = mockConfig.territories[0]!
      spyLoader.load(
        { ...mockConfig, territories: [{ ...territory, projection: { ...territory.projection, parameters }, ...overrides }] },
        { width: 960, height: 500 },
      )
      return created.at(-1)!
    }

    it('should apply the parameters of the configuration as given', () => {
      const projection = loadTerritory({ center: [1, 2], rotate: [-3, -46.2], parallels: [44, 49] })

      expect(projection.center()).toEqual([1, 2])
      expect(projection.rotate()).toEqual([expect.closeTo(-3), expect.closeTo(-46.2), 0])
      expect(projection.parallels()).toEqual([44, 49])
    })

    describe('clipping', () => {
      const layout = { translateOffset: [0, 0] as [number, number] }

      it('should clip around the translate of the territory with pixelClipExtent', () => {
        const projection = loadTerritory({}, { layout: { ...layout, pixelClipExtent: [-100, -50, 100, 50] } })
        const [[x0, y0], [x1, y1]] = projection.clipExtent()!

        expect([x0, y0, x1, y1]).toEqual([
          expect.closeTo(380),
          expect.closeTo(200),
          expect.closeTo(580),
          expect.closeTo(300),
        ])
      })

      it('should clip at the bounds of a territory without pixelClipExtent', () => {
        const projection = loadTerritory({ rotate: [-3, -46.2], parallels: [44, 49] }, { layout, bounds: [[-5, 42], [8, 51]] })
        const [topLeft, bottomRight] = projection.clipExtent()!

        expect(topLeft[0]).toBeCloseTo(projection([-5, 51])![0], 3)
        expect(bottomRight[1]).toBeCloseTo(projection([8, 42])![1], 3)
      })

      it('should leave a territory with neither pixelClipExtent nor bounds without clip extent', () => {
        const projection = loadTerritory({}, { layout, bounds: undefined })

        expect(projection.clipExtent()).toBeNull()
      })
    })

    it('should apply a zero clip angle', () => {
      const projection = loadTerritory({ clipAngle: 0 })

      expect(projection.clipAngle).toHaveBeenCalledWith(0)
    })

    it('should apply the precision of the configuration', () => {
      const projection = loadTerritory({ precision: 0.1 })

      expect(projection.precision()).toBe(0.1)
    })

    it('should give a territory without scaleMultiplier the reference scale', () => {
      const projection = loadTerritory({})

      expect(projection.scale()).toBe(mockConfig.referenceScale * DEFAULT_SCALE_MULTIPLIER)
    })

    it('should keep the factory values of the parameters the configuration omits', () => {
      const projection = loadTerritory({})
      const factory = geoConicConformal()

      expect(projection.center()).toEqual(factory.center())
      expect(projection.rotate()).toEqual(factory.rotate())
      expect(projection.parallels()).toEqual(factory.parallels())
    })
  })

  describe('createSubProjections', () => {
    const options = { scale: mockConfig.referenceScale, translate: [480, 250] as [number, number] }

    it('should return the sub-projection of each territory by code', () => {
      const subProjections = loader.createSubProjections(mockConfig, options)

      expect([...subProjections.keys()]).toEqual(['FR-MET', 'FR-GP'])
    })

    it('should project a point as the composite projection at the same scale and translate', () => {
      const subProjections = loader.createSubProjections(mockConfig, options)
      const composite = loader.load(mockConfig, { width: 960, height: 500 })
      const pointeAPitre: [number, number] = [-61.53, 16.24]

      expect(composite.scale()).toBe(options.scale)
      expect(subProjections.get('FR-GP')!(pointeAPitre)).toEqual(composite(pointeAPitre))
    })

    it('should clip each sub-projection around the translate of its territory', () => {
      const subProjections = loader.createSubProjections(mockConfig, options)

      const [[x0, y0], [x1, y1]] = subProjections.get('FR-GP')!.clipExtent!()!

      expect([x0, y0, x1, y1].map(Math.round)).toEqual([480 - 324 - 54, 250 - 38 - 48, 480 - 324 + 55, 250 - 38 + 38])
    })

    it('should refuse an invalid configuration', () => {
      expect(() => loader.createSubProjections({ ...mockConfig, territories: [] }, options)).toThrow(ConfigValidationError)
    })
  })

  describe('pixelClipExtent support', () => {
    it('should handle pixelClipExtent format', () => {
      const configWithPixelClipExtent: CompositeProjectionConfig = {
        version: '1.0',
        metadata: {
          atlasId: 'test',
          atlasName: 'Test',
        },
        referenceScale: 2700,
        canvasDimensions: { width: 800, height: 600 },
        territories: [
          {
            code: 'XX',
            name: 'Test Territory',
            projection: {
              id: 'mercator',
              family: 'CYLINDRICAL',
              parameters: {
                center: [0, 0] as [number, number],
                scaleMultiplier: 1,
              },
            },
            layout: {
              translateOffset: [0, 0] as [number, number],
              pixelClipExtent: [-100, -100, 100, 100] as [number, number, number, number],
            },
            bounds: [
              [-10, -10],
              [10, 10],
            ] as [[number, number], [number, number]],
          },
        ],
      }

      const projection = loader.load(configWithPixelClipExtent, {
        width: 800,
        height: 600,
      })

      expect(projection).toBeDefined()
      expect(typeof projection).toBe('function')
    })

    it('should load a territory without pixelClipExtent', () => {
      const configWithoutClipExtent: CompositeProjectionConfig = {
        version: '1.0',
        metadata: {
          atlasId: 'test',
          atlasName: 'Test',
        },
        referenceScale: 2700,
        canvasDimensions: { width: 800, height: 600 },
        territories: [
          {
            code: 'XX',
            name: 'Test Territory',
            projection: {
              id: 'mercator',
              family: 'CYLINDRICAL',
              parameters: {
                center: [0, 0] as [number, number],
                scaleMultiplier: 1,
              },
            },
            layout: {
              translateOffset: [0, 0] as [number, number],
            },
            bounds: [
              [-10, -10],
              [10, 10],
            ] as [[number, number], [number, number]],
          },
        ],
      }

      const projection = loader.load(configWithoutClipExtent, {
        width: 800,
        height: 600,
      })

      expect(projection).toBeDefined()
    })
  })

  describe('inversion with bounds validation', () => {
    it('should validate inverted coordinates against territory bounds', () => {
      const projection = loader.load(mockConfig, {
        width: 800,
        height: 600,
      })

      // Test with coordinates that should invert to France
      const parisCoords = projection([2.35, 48.85]) // Paris
      if (parisCoords && (projection as any).invert) {
        const inverted = (projection as any).invert(parisCoords)
        expect(inverted).toBeDefined()
        expect(Array.isArray(inverted)).toBe(true)
        if (inverted) {
          // Should be close to original coordinates
          expect(Math.abs(inverted[0] - 2.35)).toBeLessThan(0.1)
          expect(Math.abs(inverted[1] - 48.85)).toBeLessThan(0.1)
        }
      }
    })

    it('should return null for coordinates that cannot be inverted', () => {
      const projection = loader.load(mockConfig, {
        width: 800,
        height: 600,
      })

      if ((projection as any).invert) {
        // Coordinates far outside any territory
        const result = (projection as any).invert([10000, 10000])
        expect(result).toBeNull()
      }
    })

    it('should handle inversion with debug mode', () => {
      const projection = loader.load(mockConfig, {
        width: 800,
        height: 600,
        debug: true,
      })

      const coords = projection([2.35, 48.85])
      if (coords && (projection as any).invert) {
        // Should not throw and should log debug info
        const inverted = (projection as any).invert(coords)
        expect(inverted).toBeDefined()
      }
    })

    it('inverts Naha in the frame of the Ryukyu Islands, inside the frame of the mainland', () => {
      const projection = loader.load(presetOf('japan-adjusted'), { width: 960, height: 500 })
      const naha: [number, number] = [127.68, 26.21]

      const [lon, lat] = projection.invert!(projection(naha)!)!

      expect(lon).toBeCloseTo(naha[0], 6)
      expect(lat).toBeCloseTo(naha[1], 6)
    })

    it('returns null for a pixel of the frame of Hokkaido whose inverse leaves its bounds, over the frame of the mainland', () => {
      const config = presetOf('japan-adjusted')
      const mainland = { ...config, territories: config.territories.filter(({ code }) => code === 'JP-MAIN') }

      expect(loader.load(mainland, { width: 960, height: 500 }).invert!([385, 50])).not.toBeNull()
      expect(loader.load(config, { width: 960, height: 500 }).invert!([385, 50])).toBeNull()
    })

    it('inverts a point of Saint-Martin and a point of Saint-Barthélemy, which share a frame', () => {
      const projection = loader.load(presetOf('france-inhabited-equal'), { width: 960, height: 500 })
      const marigot: [number, number] = [-63.09, 18.07]
      const gustavia: [number, number] = [-62.85, 17.9]

      for (const point of [marigot, gustavia]) {
        const [lon, lat] = projection.invert!(projection(point)!)!
        expect(lon).toBeCloseTo(point[0], 6)
        expect(lat).toBeCloseTo(point[1], 6)
      }
    })
  })

  describe('bounds across the antimeridian', () => {
    // Fiji, whose box crosses the antimeridian, and Tonga, east of it, in two frames side by side
    const FIJI: GeoBounds = { minLon: 174.5, minLat: -21.8, maxLon: -178.2, maxLat: -12.4 }
    const TONGA: GeoBounds = { minLon: -176.3, minLat: -22.4, maxLon: -173.7, maxLat: -15.5 }
    const SCALE = 1000

    function entryOf(id: string, rotate: [number, number, number], bounds: GeoBounds, translate: [number, number]): SubProjectionEntry {
      const projection = geoMercator().rotate(rotate).scale(SCALE).translate(translate)
      applyRenderingParameters(projection, { bounds }, translate)
      return { id, projection, bounds }
    }

    const entries = [entryOf('FJ', [-178, 0, 0], FIJI, [300, 0]), entryOf('TO', [175, 0, 0], TONGA, [700, 0])]
    const composite = buildCompositeProjection({ entries })

    it.each([
      ['FJ', [179.9, -16.5]],
      ['FJ', [-179.9, -16.5]],
      ['TO', [-175, -21]],
    ] as const)('projects a point of %s by its sub-projection and inverts it back', (code, point) => {
      const result = invertWithBoundsValidation(composite([...point])!, entries)

      expect(result?.territoryId).toBe(code)
      expect(result!.coordinates[0]).toBeCloseTo(point[0], 6)
      expect(result!.coordinates[1]).toBeCloseTo(point[1], 6)
    })

    it('draws a frame from the corners of a box across the antimeridian that holds the image of the box', () => {
      const { projection } = entryOf('FJ', [-178, 0, 0], FIJI, [300, 0])
      const [[x0, y0], [x1, y1]] = calculateClipExtentFromBounds(projection, FIJI)!
      const wrap = (lon: number) => (lon > 180 ? lon - 360 : lon)
      const eastEdge = FIJI.maxLon + 360

      expect(x0).toBeLessThan(x1)
      expect(y0).toBeLessThan(y1)
      // The fraction 0.9 of the longitudes falls west of the antimeridian, at -179.93
      for (const fx of [0.25, 0.5, 0.75, 0.9]) {
        for (const fy of [0.25, 0.5, 0.75]) {
          const [x, y] = projection([wrap(FIJI.minLon + fx * (eastEdge - FIJI.minLon)), FIJI.minLat + fy * (FIJI.maxLat - FIJI.minLat)])!
          expect(x).toBeGreaterThan(x0)
          expect(x).toBeLessThan(x1)
          expect(y).toBeGreaterThan(y0)
          expect(y).toBeLessThan(y1)
        }
      }
    })

    it('inverts a point across the antimeridian through a loaded configuration', () => {
      const territory = (code: string, rotate: [number, number, number], bounds: GeoBounds, x: number) => ({
        code,
        name: code,
        projection: { id: 'mercator', family: 'CYLINDRICAL' as const, parameters: { rotate, scaleMultiplier: 1 } },
        layout: { translateOffset: [x, 0] as [number, number] },
        bounds: boundsToArray(bounds),
      })
      const config: CompositeProjectionConfig = {
        ...mockConfig,
        version: '1.1',
        referenceScale: SCALE,
        territories: [territory('FJ', [-178, 0, 0], FIJI, -180), territory('TO', [175, 0, 0], TONGA, 220)],
      }
      const projection = loader.load(config, { width: 960, height: 500 })

      for (const point of [[179.9, -16.5], [-179.9, -16.5], [-175, -21]] as [number, number][]) {
        const [lon, lat] = projection.invert!(projection(point)!)!
        expect(lon).toBeCloseTo(point[0], 6)
        expect(lat).toBeCloseTo(point[1], 6)
      }
    })
  })

  describe('cylindrical projections placed by their center', () => {
    it.each(CENTER_PLACED_CYLINDRICAL_IDS)('names %s, a cylindrical projection of the catalog', (projectionId) => {
      expect(PROJECTION_CATALOG[projectionId as keyof typeof PROJECTION_CATALOG]?.family).toBe('CYLINDRICAL')
    })

    // The Aleutian Islands, whose box crosses the antimeridian, placed by the center of a mercator or an equirectangular
    const ALEUTIANS: [[number, number], [number, number]] = [[172.49, 51.37], [-159.36, 63.73]]
    const SCALE = 1000

    function configOf(projectionId: string): CompositeProjectionConfig {
      return {
        ...mockConfig,
        version: '1.1',
        referenceScale: SCALE,
        territories: [{
          code: 'US-ALEU',
          name: 'Aleutian Islands',
          projection: { id: projectionId, family: 'CYLINDRICAL', parameters: { center: [-175, 52], scaleMultiplier: 1 } },
          layout: { translateOffset: [0, 0] },
          bounds: ALEUTIANS,
        }],
      }
    }

    it.each([
      ['mercator', geoMercator],
      ['equirectangular', geoEquirectangular],
    ] as const)('draws a %s with the image of its center alone, moved by a turn of the world across the old cut', (projectionId, factory) => {
      const projection = loader.load(configOf(projectionId), { width: 960, height: 500 })
      const alone = factory().center([-175, 52]).scale(SCALE).translate([480, 250])
      const sameSide = projection([-170, 55])!
      const across = projection([179.5, 52])!

      expect(sameSide[0]).toBeCloseTo(alone([-170, 55])![0], 6)
      expect(sameSide[1]).toBeCloseTo(alone([-170, 55])![1], 6)
      expect(across[0]).toBeCloseTo(alone([179.5, 52])![0] - 2 * Math.PI * SCALE, 6)
      expect(across[1]).toBeCloseTo(alone([179.5, 52])![1], 6)
    })

    it('draws Attu, at 173° E, inside the frame of the box of the Aleutian Islands', () => {
      const projection = loader.createSubProjections(configOf('mercator'), { scale: SCALE, translate: [480, 250] }).get('US-ALEU')!
      const [[x0, y0], [x1, y1]] = projection.clipExtent!()!
      const [x, y] = projection([173.2, 52.9])!

      expect(x0).toBeLessThan(x)
      expect(x).toBeLessThan(x1)
      expect(y0).toBeLessThan(y)
      expect(y).toBeLessThan(y1)
    })
  })

  describe('createSubProjections default options', () => {
    it('defaults to referenceScale and the center of canvasDimensions when options are omitted', () => {
      const config = presetOf('france-departments-equal')
      const { width, height } = config.canvasDimensions
      const implicit = loader.createSubProjections(config)
      const explicit = loader.createSubProjections(config, { scale: config.referenceScale, translate: [width / 2, height / 2] })
      const paris: [number, number] = [2.35, 48.86]

      expect([...implicit.keys()]).toEqual([...explicit.keys()])
      const implicitMet = implicit.get('FR-MET')
      const explicitMet = explicit.get('FR-MET')
      expect(implicitMet).toBeDefined()
      expect(explicitMet).toBeDefined()
      if (implicitMet && explicitMet) {
        const a = implicitMet(paris)
        const b = explicitMet(paris)
        expect(a).not.toBeNull()
        expect(b).not.toBeNull()
        if (a && b) {
          expect(Math.abs(a[0] - b[0])).toBeLessThan(1e-6)
          expect(Math.abs(a[1] - b[1])).toBeLessThan(1e-6)
        }
        expect(implicitMet.clipExtent?.()).toEqual(explicitMet.clipExtent?.())
      }
    })
  })

  describe('getFrames and getCompositionBorders', () => {
    const franceWithInset: CompositeProjectionConfig = {
      ...presetOf('france-departments-equal'),
      version: '1.3',
      canvasDimensions: { width: 1060, height: 500 },
      territories: [
        {
          code: 'ZZ-1',
          name: 'Île-de-France',
          projection: {
            id: 'conic-conformal',
            family: 'CONIC',
            parameters: { rotate: [-2.5, 0, 0], center: [0, 48.7], parallels: [48.2, 49.2], scaleMultiplier: 3.5 },
          },
          layout: {
            translateOffset: [455, -140],
            pixelClipExtent: [-70, -70, 70, 70],
          },
          bounds: [[1.45, 48.12], [3.56, 49.24]],
        },
        ...presetOf('france-departments-equal').territories,
      ],
    }

    const freeWorldWithNestedInsets: CompositeProjectionConfig = {
      version: '1.3',
      metadata: { atlasId: 'world', atlasName: 'World' },
      referenceScale: 150,
      canvasDimensions: { width: 960, height: 500 },
      territories: [
        {
          code: 'ZZ-3',
          name: 'Guadeloupe',
          projection: { id: 'mercator', family: 'CYLINDRICAL', parameters: { center: [-61.46, 16.14], scaleMultiplier: 20 } },
          layout: { translateOffset: [-340, 150], pixelClipExtent: [-60, -60, 60, 60] },
          bounds: [[-62, 15.8], [-60.8, 16.6]],
        },
        {
          code: 'ZZ-2',
          name: 'Caribbean',
          projection: { id: 'mercator', family: 'CYLINDRICAL', parameters: { center: [-74, 18], scaleMultiplier: 4 } },
          layout: { translateOffset: [-200, 150], pixelClipExtent: [-80, -60, 80, 60] },
          bounds: [[-90, 7], [-58, 28]],
        },
        {
          code: 'ZZ-1',
          name: 'World',
          projection: { id: 'equal-earth', family: 'PSEUDOCYLINDRICAL', parameters: { scaleMultiplier: 1 } },
          layout: { translateOffset: [0, -30], pixelClipExtent: [-460, -200, 460, 200] },
          bounds: [[-180, -90], [180, 90]],
        },
      ],
    }

    function parseBorderRects(path: string): Array<[number, number, number, number]> {
      return [...path.matchAll(/M(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)H(-?\d+(?:\.\d+)?)V(-?\d+(?:\.\d+)?)H\1Z/g)]
        .map(match => [Number(match[1]), Number(match[2]), Number(match[3]), Number(match[4])])
    }

    it('returns clamped non-empty frames with bounds and sub-projections', () => {
      const config = presetOf('portugal-adjusted')
      const { width, height } = config.canvasDimensions
      const projection = loader.load(config, { width, height })
      const frames = projection.getFrames()

      expect(frames.map(({ code }) => code)).toEqual(['PT-CONT', 'PT-30', 'PT-20'])
      const mainland = frames[0]
      expect(mainland).toBeDefined()
      if (mainland) {
        expect(mainland.extent[0][0]).toBeCloseTo(431.7, 3)
        expect(mainland.extent[0][1]).toBe(0)
        expect(mainland.extent[1][0]).toBe(width)
        expect(mainland.extent[1][1]).toBe(height)
        expect(mainland.bounds).toEqual(config.territories[0]?.bounds)
      }
    })

    it('drops zero-area and off-canvas frames from getFrames and getCompositionBorders', () => {
      const base = presetOf('france-departments-equal')
      const withEmpty: CompositeProjectionConfig = {
        ...base,
        territories: [
          ...base.territories,
          {
            ...base.territories[1],
            code: 'FR-TF',
            name: 'TAAF',
            layout: { translateOffset: [0, 0], pixelClipExtent: [0, -250, 0, -250] },
          },
          {
            ...base.territories[1],
            code: 'FR-OFF',
            name: 'Off canvas',
            layout: { translateOffset: [2000, 0], pixelClipExtent: [-40, -40, 40, 40] },
          },
        ],
      }

      const projection = loader.load(withEmpty, base.canvasDimensions)
      const codes = projection.getFrames().map(({ code }) => code)

      expect(codes).not.toContain('FR-TF')
      expect(codes).not.toContain('FR-OFF')
      expect(parseBorderRects(projection.getCompositionBorders())).toHaveLength(6)
    })

    it('returns the full canvas extent for an unframed territory', () => {
      const base = mockConfig.territories[0]
      const unframed: CompositeProjectionConfig = {
        ...mockConfig,
        territories: [{ ...base, layout: { translateOffset: [0, 0] }, bounds: undefined }],
      }
      const projection = loader.load(unframed, { width: 960, height: 500 })

      expect(projection.getFrames()).toHaveLength(1)
      expect(projection.getFrames()[0]?.extent).toEqual([[0, 0], [960, 500]])
      expect(projection.getCompositionBorders()).toBe('M0,0H960V500H0Z')
    })

    it('orders frames back-to-front for presets, zoomed insets and free-world nested zones', () => {
      const japan = loader.load(presetOf('japan-adjusted'), { width: 960, height: 500 })
      expect(japan.getFrames().map(({ code }) => code)).toEqual(['JP-MAIN', 'JP-01', 'JP-RYU'])

      const france = loader.load(franceWithInset, franceWithInset.canvasDimensions)
      const franceCodes = france.getFrames().map(({ code }) => code)
      expect(franceCodes.at(-1)).toBe('ZZ-1')
      expect(franceCodes.indexOf('FR-MET')).toBeLessThan(franceCodes.indexOf('ZZ-1'))

      const world = loader.load(freeWorldWithNestedInsets, freeWorldWithNestedInsets.canvasDimensions)
      expect(world.getFrames().map(({ code }) => code)).toEqual(['ZZ-1', 'ZZ-2', 'ZZ-3'])
    })

    it('deduplicates shared frames in getCompositionBorders while keeping every territory in getFrames', () => {
      const franceInhabited = presetOf('france-inhabited-equal')
      const franceProj = loader.load(franceInhabited, franceInhabited.canvasDimensions)
      expect(franceProj.getFrames()).toHaveLength(13)
      expect(parseBorderRects(franceProj.getCompositionBorders())).toHaveLength(12)

      const swio = presetOf('south-west-indian-ocean-adjusted')
      const swioProj = loader.load(swio, swio.canvasDimensions)
      expect(swioProj.getFrames()).toHaveLength(6)
      expect(parseBorderRects(swioProj.getCompositionBorders())).toHaveLength(4)
    })

    it('clamps out-of-canvas frames in getCompositionBorders while Sphere traces raw clip extents', () => {
      const config = presetOf('portugal-adjusted')
      const { width, height } = config.canvasDimensions
      const projection = loader.load(config, { width, height })
      const borderRects = parseBorderRects(projection.getCompositionBorders())

      expect(borderRects).toHaveLength(3)
      for (const [x0, y0, x1, y1] of borderRects) {
        expect(x0).toBeGreaterThanOrEqual(0)
        expect(y0).toBeGreaterThanOrEqual(0)
        expect(x1).toBeLessThanOrEqual(width)
        expect(y1).toBeLessThanOrEqual(height)
      }

      const spherePath = geoPath(projection)({ type: 'Sphere' })
      expect(spherePath).toBeTruthy()
      expect(spherePath).toContain('-228')
    })

    it('updates getFrames and getCompositionBorders after scale, translate, fitSize and fitExtent', () => {
      const config = presetOf('france-departments-equal')
      const projection = loader.load(config, { width: 760, height: 500 })

      projection.fitSize([380, 250], {})
      const fittedDirect = loader.load(config, { width: 380, height: 250 })
      expect(projection.getCompositionBorders()).toBe(fittedDirect.getCompositionBorders())
      for (const [index, frame] of projection.getFrames().entries()) {
        const ref = fittedDirect.getFrames()[index]
        expect(ref).toBeDefined()
        if (ref) {
          expect(Math.abs(frame.extent[0][0] - ref.extent[0][0])).toBeLessThan(1e-6)
          expect(Math.abs(frame.extent[0][1] - ref.extent[0][1])).toBeLessThan(1e-6)
          expect(Math.abs(frame.extent[1][0] - ref.extent[1][0])).toBeLessThan(1e-6)
          expect(Math.abs(frame.extent[1][1] - ref.extent[1][1])).toBeLessThan(1e-6)
        }
      }

      projection.fitExtent([[20, 10], [400, 260]], {})
      const rects = parseBorderRects(projection.getCompositionBorders())
      for (const [x0, y0, x1, y1] of rects) {
        expect(x0).toBeGreaterThanOrEqual(20)
        expect(y0).toBeGreaterThanOrEqual(10)
        expect(x1).toBeLessThanOrEqual(400)
        expect(y1).toBeLessThanOrEqual(260)
      }

      const beforeTranslate = projection.getFrames()[0]?.extent
      projection.translate([projection.translate()[0] + 30, projection.translate()[1] - 15])
      const afterTranslate = projection.getFrames()[0]?.extent
      expect(beforeTranslate).toBeDefined()
      expect(afterTranslate).toBeDefined()
      if (beforeTranslate && afterTranslate) {
        expect(afterTranslate[0][0] - beforeTranslate[0][0]).toBeCloseTo(30, 6)
        expect(afterTranslate[0][1] - beforeTranslate[0][1]).toBeCloseTo(-15, 6)
      }
    })
  })

  describe('projectAll and locatePixel', () => {
    const paris: [number, number] = [2.35, 48.86]
    const marseille: [number, number] = [5.37, 43.3]

    const franceWithInset: CompositeProjectionConfig = {
      ...presetOf('france-departments-equal'),
      version: '1.3',
      canvasDimensions: { width: 1060, height: 500 },
      territories: [
        {
          code: 'ZZ-1',
          name: 'Île-de-France',
          projection: {
            id: 'conic-conformal',
            family: 'CONIC',
            parameters: { rotate: [-2.5, 0, 0], center: [0, 48.7], parallels: [48.2, 49.2], scaleMultiplier: 3.5 },
          },
          layout: {
            translateOffset: [455, -140],
            pixelClipExtent: [-70, -70, 70, 70],
          },
          bounds: [[1.45, 48.12], [3.56, 49.24]],
        },
        ...presetOf('france-departments-equal').territories,
      ],
    }

    it('projects a zoomed-inset point into both the inset and the host territory in routing order', () => {
      const projection = loader.load(franceWithInset, franceWithInset.canvasDimensions)
      const subs = loader.createSubProjections(franceWithInset)
      const parisHits = projection.projectAll(paris)
      const primaryParis = projection(paris)

      expect(parisHits.map(({ code }) => code)).toEqual(['ZZ-1', 'FR-MET'])
      expect(primaryParis).not.toBeNull()
      if (primaryParis) {
        expect(Math.abs(parisHits[0].point[0] - primaryParis[0])).toBeLessThan(1e-6)
        expect(Math.abs(parisHits[0].point[1] - primaryParis[1])).toBeLessThan(1e-6)
      }
      const mainParis = subs.get('FR-MET')?.(paris)
      expect(mainParis).not.toBeNull()
      if (mainParis) {
        expect(Math.abs(parisHits[1].point[0] - mainParis[0])).toBeLessThan(1e-6)
        expect(Math.abs(parisHits[1].point[1] - mainParis[1])).toBeLessThan(1e-6)
      }

      const marseilleHits = projection.projectAll(marseille)
      expect(marseilleHits.map(({ code }) => code)).toEqual(['FR-MET'])
      expect(projection.projectAll([0, 0])).toEqual([])
    })

    it('does not leak a captured point when a later entry matches bounds but clips the point out', () => {
      const config: CompositeProjectionConfig = {
        ...mockConfig,
        territories: [
          mockConfig.territories[0],
          {
            ...mockConfig.territories[0],
            code: 'FR-CLIPPED',
            layout: { translateOffset: [0, 0], pixelClipExtent: [-10, -10, 10, 10] },
          },
        ],
      }
      const projection = loader.load(config, config.canvasDimensions)
      const lille: [number, number] = [3.06, 50.63]

      const hits = projection.projectAll(lille)
      expect(hits.map(({ code }) => code)).toEqual(['FR-MET'])
    })

    it('handles antimeridian presets in projectAll and locatePixel within 1e-6', () => {
      const fiji = presetOf('fiji-adjusted')
      const projection = loader.load(fiji, fiji.canvasDimensions)

      for (const point of [[179.9, -16.5], [-179.9, -16.5]] as [number, number][]) {
        const hits = projection.projectAll(point)
        expect(hits).toHaveLength(1)
        expect(hits[0]?.code).toBe('FJ-MAIN')
        const located = projection.locatePixel(hits[0].point)
        expect(located?.code).toBe('FJ-MAIN')
        expect(Math.abs((located?.coordinates[0] ?? 0) - point[0])).toBeLessThan(1e-6)
        expect(Math.abs((located?.coordinates[1] ?? 0) - point[1])).toBeLessThan(1e-6)
      }
    })

    it('locates pixels consistently with invert across overlapping and shared frames', () => {
      const japan = loader.load(presetOf('japan-adjusted'), { width: 960, height: 500 })
      const naha: [number, number] = [127.68, 26.21]
      const nahaPixel = japan(naha)
      expect(nahaPixel).not.toBeNull()
      if (nahaPixel) {
        const located = japan.locatePixel(nahaPixel)
        expect(located?.code).toBe('JP-RYU')
        expect(located?.coordinates).toEqual(japan.invert(nahaPixel))
        expect(Math.abs((located?.coordinates[0] ?? 0) - naha[0])).toBeLessThan(1e-6)
        expect(Math.abs((located?.coordinates[1] ?? 0) - naha[1])).toBeLessThan(1e-6)
      }
      expect(japan.locatePixel([385, 50])).toBeNull()

      const franceInhabited = loader.load(presetOf('france-inhabited-equal'), { width: 960, height: 500 })
      for (const [code, coords] of [['FR-MF', [-63.09, 18.07]], ['FR-BL', [-62.85, 17.9]]] as const) {
        const px = franceInhabited([...coords])
        expect(px).not.toBeNull()
        if (px) {
          const located = franceInhabited.locatePixel(px)
          expect(located?.code).toBe(code)
          expect(located?.coordinates).toEqual(franceInhabited.invert(px))
        }
      }
    })

    it('returns null from locatePixel and invert on off-globe corners of orthographic and natural-earth frames', () => {
      const worldConfig = (projectionId: string): CompositeProjectionConfig => ({
        ...mockConfig,
        referenceScale: 150,
        territories: [{
          code: 'ZZ-1',
          name: 'World',
          projection: { id: projectionId, family: 'AZIMUTHAL', parameters: { scaleMultiplier: 1 } },
          layout: { translateOffset: [0, 0], pixelClipExtent: [-480, -250, 480, 250] },
          bounds: [[-180, -90], [180, 90]],
        }],
      })

      for (const id of ['orthographic', 'natural-earth', 'equal-earth']) {
        const projection = loader.load(worldConfig(id), { width: 960, height: 500 })
        expect(projection.locatePixel([10, 10])).toBeNull()
        expect(projection.invert([10, 10])).toBeNull()
        const center = projection.locatePixel([480, 250])
        expect(center?.code).toBe('ZZ-1')
        expect(center?.coordinates[0]).toBeCloseTo(0, 6)
        expect(center?.coordinates[1]).toBeCloseTo(0, 6)
      }
    })

    it('updates projectAll and locatePixel after dynamic scale and translate', () => {
      const projection = loader.load(franceWithInset, franceWithInset.canvasDimensions)
      projection.fitSize([530, 250], {})

      const hits = projection.projectAll(paris)
      expect(hits.map(({ code }) => code)).toEqual(['ZZ-1', 'FR-MET'])
      for (const hit of hits) {
        const located = projection.locatePixel(hit.point)
        expect(located?.code).toBe(hit.code)
        expect(Math.abs((located?.coordinates[0] ?? 0) - paris[0])).toBeLessThan(1e-6)
        expect(Math.abs((located?.coordinates[1] ?? 0) - paris[1])).toBeLessThan(1e-6)
      }
    })
  })
})
