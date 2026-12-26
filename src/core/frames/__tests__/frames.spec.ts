import type { CompositeProjectionConfig, GeoBounds } from '@atlas-composer/specification'
import type { GeoProjection } from 'd3-geo'
import type { FrameGroup, LongitudeSpan, ProjectionFrame } from '@/core/frames'
import { geoArea, geoConicConformal, geoNaturalEarth1, geoOrthographic, geoPath } from 'd3-geo'
import { describe, expect, it, vi } from 'vitest'
import { distance } from '@/__tests__/composite-utils'
import { readAtlasContours, readCompositeSources, withEmptyFrame } from '@/__tests__/test-utils'
import { computeScaleRatios } from '@/core/examples'
import {
  ANTIMERIDIAN_LINE,
  assignContoursToFrames,
  clampExtent,
  contoursByFrame,
  extentKey,
  frameMapping,
  groupSharedFrames,
  hasNonEmptyExtent,
  invertOnGlobe,
  longitudeSpan,
  pixelExtent,
  provisionalPlacements,
  visibleLabels,
  withClipExtent,
  withPrecision,
} from '@/core/frames'
import { isZoneCode } from '@/core/zones'
import { presetFrames, projectionLoader, unclippedPresetProjections } from '@/services/rendering/preset-frames'

describe('invertOnGlobe', () => {
  const world = geoNaturalEarth1().fitSize([960, 500], { type: 'Sphere' })

  it('inverts a pixel of the globe and refuses a corner outside it', () => {
    expect(invertOnGlobe(world, [480, 250])).not.toBeNull()
    expect(invertOnGlobe(world, [2, 2])).toBeNull()
  })

  it('refuses a pixel above the globe whose inverse lies beyond a pole', () => {
    const naturalEarth = geoNaturalEarth1().scale(150).translate([480, 250])
    expect(naturalEarth.invert!([480, 7.5])![1]).toBeLessThan(-90)
    expect(invertOnGlobe(naturalEarth, [480, 7.5])).toBeNull()
    expect(invertOnGlobe(naturalEarth, [480, 250])).not.toBeNull()
  })
})

describe('pixelExtent', () => {
  const canvas = { width: 960, height: 500 }

  it('gives the whole pixels that an extent touches', () => {
    expect(pixelExtent([[10.3, 20.2], [30.4, 40.6]], canvas, 1)).toEqual([[10, 20], [31, 41]])
    expect(pixelExtent([[10.3, 20.2], [30.4, 40.6]], canvas, 2)).toEqual([[20, 40], [61, 82]])
  })

  // 1.100000023841858 and 1.3333333730697632: the pixel ratios of a browser zoom of 110 % and of 133 %
  it.each([0.5, 1, 1.100000023841858, 1.3333333730697632, 1.5, 2, 3])('stays within the image of the canvas at the pixel ratio %s', (pixelRatio) => {
    expect(pixelExtent([[-20, -20], [2000, 2000]], canvas, pixelRatio))
      .toEqual([[0, 0], [Math.round(canvas.width * pixelRatio), Math.round(canvas.height * pixelRatio)]])
  })
})

describe('withClipExtent', () => {
  const OWN: ProjectionFrame['extent'] = [[100.5, 50.5], [500.5, 450.5]]
  const PIXELS: ProjectionFrame['extent'] = [[100, 50], [501, 451]]

  it('draws with the given clip, then gives the projection its own clip back', () => {
    const { projection } = conicFrame('FR', conic => conic.clipExtent(OWN))
    const clips: unknown[] = []
    withClipExtent({ projection, extent: PIXELS }, () => {
      clips.push(projection.clipExtent!())
    })
    expect(clips).toEqual([PIXELS])
    expect(projection.clipExtent!()).toEqual(OWN)
  })

  it('gives the clip back after a drawing that throws', () => {
    const { projection } = conicFrame('FR', conic => conic.clipExtent(OWN))
    expect(() => withClipExtent({ projection, extent: PIXELS }, () => {
      throw new Error('drawing')
    })).toThrow('drawing')
    expect(projection.clipExtent!()).toEqual(OWN)
  })

  it('leaves a projection without a clip as it is', () => {
    const { projection } = conicFrame('*')
    const draw = vi.fn(() => undefined)
    withClipExtent({ projection, extent: PIXELS }, draw)
    expect(draw).toHaveBeenCalledOnce()
    expect(projection.clipExtent!()).toBeNull()
  })
})

describe('withPrecision', () => {
  const OWN = Math.SQRT1_2

  it('draws with the given precision, then gives the projection its own back', () => {
    const { projection } = conicFrame('FR')
    const precisions: unknown[] = []
    withPrecision({ projection }, 0.1, () => {
      precisions.push(projection.precision!())
    })
    expect(precisions[0]).toBeCloseTo(0.1)
    expect(projection.precision!()).toBeCloseTo(OWN)
  })

  it('gives the precision back after a drawing that throws', () => {
    const { projection } = conicFrame('FR')
    expect(() => withPrecision({ projection }, 0.1, () => {
      throw new Error('drawing')
    })).toThrow('drawing')
    expect(projection.precision!()).toBeCloseTo(OWN)
  })

  it('keeps a finer precision', () => {
    const { projection } = conicFrame('FR', conic => conic.precision(0.05))
    withPrecision({ projection }, 0.1, () => {
      expect(projection.precision!()).toBeCloseTo(0.05)
    })
  })
})

function conicFrame(code: string, change: (projection: ReturnType<typeof geoConicConformal>) => void = () => {}): ProjectionFrame {
  const projection = geoConicConformal().rotate([-3, -46.5]).parallels([44, 49]).scale(2600).translate([300, 250])
  change(projection)
  return { code, projection, extent: [[100, 50], [500, 450]] }
}

describe('frameMapping', () => {
  it('gives a translation of scale 1 for a frame that only moved', () => {
    const mapping = frameMapping(conicFrame('FR'), conicFrame('FR', projection => projection.translate([340, 230])))
    expect(mapping?.k).toBeCloseTo(1, 6)
    expect(mapping?.t[0]).toBeCloseTo(40, 3)
    expect(mapping?.t[1]).toBeCloseTo(-20, 3)
  })

  it('gives a scaling around the translation of the projection for a frame whose scale changed', () => {
    const mapping = frameMapping(conicFrame('FR'), conicFrame('FR', projection => projection.scale(3900)))
    expect(mapping?.k).toBeCloseTo(1.5, 6)
    expect(mapping?.t[0]).toBeCloseTo(300 - 1.5 * 300, 3)
    expect(mapping?.t[1]).toBeCloseTo(250 - 1.5 * 250, 3)
  })

  // d3 draws the center of a projection at its translation: another center moves the map without changing its shape
  it('gives a translation for another center', () => {
    const mapping = frameMapping(conicFrame('FR'), conicFrame('FR', projection => projection.center([0, 2])))
    expect(mapping?.k).toBeCloseTo(1, 6)
    expect(Math.hypot(...mapping!.t)).toBeGreaterThan(1)
  })

  it.each([
    ['a rotation', (projection: ReturnType<typeof geoConicConformal>) => projection.rotate([-10, -46.5])],
    ['another clip angle', (projection: ReturnType<typeof geoConicConformal>) => projection.clipAngle(60)],
  ])('gives no mapping for %s', (_, change) => {
    expect(frameMapping(conicFrame('FR'), conicFrame('FR', change))).toBeNull()
  })

  it('gives no mapping for other parallels on a frame large enough to show the difference', () => {
    const europe = (parallels: [number, number]): ProjectionFrame => ({ code: 'EU', projection: geoConicConformal().rotate([-10, -50]).parallels(parallels).scale(700).translate([300, 250]), extent: [[0, 0], [600, 500]] })
    expect(frameMapping(europe([40, 60]), europe([30, 70]))).toBeNull()
  })

  it('gives no mapping for another projection', () => {
    const other: ProjectionFrame = { code: 'FR', projection: geoOrthographic().rotate([-3, -46.5]).scale(2600).translate([300, 250]), extent: [[100, 50], [500, 450]] }
    expect(frameMapping(conicFrame('FR'), other)).toBeNull()
  })

  it('finds the mapping of a frame whose corners are off the globe', () => {
    const globe = (translate: [number, number]): ProjectionFrame => ({ code: '*', projection: geoOrthographic().scale(240).translate(translate), extent: [[0, 0], [600, 500]] })
    const mapping = frameMapping(globe([300, 250]), globe([310, 250]))
    expect(mapping?.k).toBeCloseTo(1, 6)
    expect(mapping?.t[0]).toBeCloseTo(10, 3)
  })
})

describe('provisionalPlacements', () => {
  it('pairs the frames by code, and places the part of the previous image that each current frame shows', () => {
    const moved = conicFrame('FR', projection => projection.translate([340, 230]))
    moved.extent = [[140, 30], [540, 430]]
    const placements = provisionalPlacements([conicFrame('FR'), conicFrame('RE')], [moved, conicFrame('GP')])
    expect(placements).toHaveLength(1)
    const [placement] = placements
    expect(placement!.code).toBe('FR')
    placement!.to.flat().forEach((value, index) => expect(value).toBeCloseTo([140, 30, 540, 430][index]!, 3))
    placement!.from.flat().forEach((value, index) => expect(value).toBeCloseTo([100, 50, 500, 450][index]!, 3))
  })
})

describe('clamped shared frames, contour assignment and longitude span', () => {
  const presetConfig = (presetId: string): CompositeProjectionConfig =>
    readCompositeSources().find(source => source.presetId === presetId)!.config

  it('clamps out-of-canvas extents and rejects empty frames', () => {
    expect(clampExtent([[431.7, -228], [1364.1, 532.7]], { width: 960, height: 500 }))
      .toEqual([[431.7, 0], [960, 500]])
    expect(hasNonEmptyExtent([[0, 0], [100, 50]])).toBe(true)
    expect(hasNonEmptyExtent([[480, 250], [480, 250]])).toBe(false)
    expect(hasNonEmptyExtent([[480.000001, 250.000001], [479.999999, 249.999999]])).toBe(false)
    expect(extentKey([[10.4, 20.6], [100.2, 200.8]])).toBe('10,21,100,201')
  })

  const partlyShownByPreset: Record<string, string[]> = {
    'france-inhabited-adjusted': ['FR-PF'],
    'france-inhabited-equal': ['FR-PF', 'FR-PF-2'],
    'japan-adjusted': ['JP-RYU'],
  }

  // The composite projects a point with the first entry whose bounds contain it: these territories overlap an earlier entry
  const pointsPlacedByEarlierEntry: Record<string, Record<string, number>> = {
    'europe-adjusted-east': { MT: 239 },
    'europe-adjusted-west': { MT: 239 },
    'france-inhabited-adjusted': { 'FR-PF-2': 1460 },
    'japan-adjusted': { 'JP-01': 34 },
  }

  it.each(readCompositeSources().filter(({ presetId }) => presetId))('frames the territories of $presetId without cutting any island, and places each point of their coasts on the coast', ({ presetId, atlasId, config }) => {
    const { width, height } = config.canvasDimensions
    const composite = projectionLoader().load(config, { width, height })
    const extents = new Map(presetFrames(config).map(({ code, extent }) => [code, extent]))
    const contours = readAtlasContours(atlasId, '10m')
    const cut: string[] = []
    const unplaced = new Set<string>()
    const misplaced: Record<string, number> = {}
    const partlyShown = new Set<string>()

    for (const [code, projection] of unclippedPresetProjections(config)) {
      const [[x0, y0], [x1, y1]] = extents.get(code)!
      const territory = contours.features.find(({ properties }) => properties.code === code)
      if (!territory) {
        expect(isZoneCode(code)).toBe(true)
        continue
      }
      const geometry = territory.geometry as GeoJSON.Polygon | GeoJSON.MultiPolygon
      for (const coordinates of geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates) {
        const [[left, top], [right, bottom]] = geoPath(projection).bounds({ type: 'Polygon', coordinates })
        const isInside = left >= x0 && top >= y0 && right <= x1 && bottom <= y1
        const isOutside = right <= x0 || bottom <= y0 || left >= x1 || top >= y1
        if (!isInside && !isOutside) {
          cut.push(code)
        }
        if (isOutside) {
          partlyShown.add(code)
        }
        if (!isInside) {
          continue
        }
        for (const point of coordinates.flat() as [number, number][]) {
          const placed = composite(point)
          const drawn = (projection as GeoProjection)(point)!
          if (placed === null) {
            unplaced.add(code)
          }
          else if (distance(placed, drawn) > 1e-6) {
            misplaced[code] = (misplaced[code] ?? 0) + 1
          }
        }
      }
    }

    expect(cut).toEqual([])
    expect([...unplaced]).toEqual([])
    expect(misplaced).toEqual(pointsPlacedByEarlierEntry[presetId!] ?? {})
    expect([...partlyShown]).toEqual(partlyShownByPreset[presetId!] ?? [])
  })

  // The scale of a territory is the square root of its ratio, relative to the largest territory of the largest frame
  it.each(readCompositeSources().filter(({ presetId }) => presetId))('draws $presetId at the scale that its identifier tells', ({ presetId, atlasId, config }) => {
    const contours = readAtlasContours(atlasId, '10m')
    const assigned = assignContoursToFrames(contours.features, config)
    const frameProjections = unclippedPresetProjections(config)
    const projections = new Map(assigned.map(({ feature, frameCode }) => [feature.properties.code, frameProjections.get(frameCode)!]))
    const [largestFrame] = groupSharedFrames(config, presetFrames(config))
    const [main] = assigned
      .filter(({ frameCode }) => largestFrame!.codes.includes(frameCode))
      .sort((a, b) => geoArea(b.feature) - geoArea(a.feature))
    const scales = computeScaleRatios(projections, contours, main!.feature.properties.code).map(({ ratio }) => Math.sqrt(ratio))

    expect(scales).toHaveLength(assigned.length)
    expect(presetId).toMatch(scales.every(scale => scale >= 0.9 && scale <= 1.1) ? /-equal(?:-|$)/ : /-adjusted(?:-|$)/)
  })

  it.each([['fiji-adjusted', 'fiji', 'FJ-CR'], ['brazil-adjusted', 'brazil', 'BR-SPP']])('draws at least 8 px wide in %s, on the atlas %s, the territory %s', (presetId, atlasId, code) => {
    const territory = readAtlasContours(atlasId, '10m').features.find(({ properties }) => properties.code === code)!
    const [[left], [right]] = geoPath(unclippedPresetProjections(presetConfig(presetId)).get(code)!).bounds(territory)

    expect(right - left).toBeGreaterThanOrEqual(8)
  })

  it('draws the inhabited islands of the two maps of Japan with the same sub-projections', () => {
    const parametersOf = (presetId: string) => new Map(presetConfig(presetId).territories.map(({ code, projection }) => [code, projection]))
    const claimed = parametersOf('japan-claimed-adjusted')

    expect(presetConfig('japan-claimed-adjusted').referenceScale).toBe(presetConfig('japan-inhabited-equal').referenceScale)
    for (const [code, projection] of parametersOf('japan-inhabited-equal')) {
      expect(claimed.get(code), code).toEqual(projection)
    }
  })

  it('merges shared frames, excludes an empty frame, clamps Portugal and sorts by descending area', () => {
    const france = withEmptyFrame(presetConfig('france-inhabited-equal'))
    const franceGroups: FrameGroup[] = groupSharedFrames(france, presetFrames(france))

    expect(franceGroups.flatMap(group => group.codes)).not.toContain('FR-TF')
    const shared = franceGroups.find(group => group.codes.includes('FR-MF'))
    expect(shared?.codes).toEqual(['FR-MF', 'FR-BL'])
    expect(franceGroups[0]?.codes).toEqual(['FR-MET'])
    const groupAreas = franceGroups.map(({ extent: [[x0, y0], [x1, y1]] }) => (x1 - x0) * (y1 - y0))
    for (let index = 1; index < groupAreas.length; index++) {
      expect(groupAreas[index]!).toBeLessThanOrEqual(groupAreas[index - 1]!)
    }

    const swio = presetConfig('south-west-indian-ocean-adjusted')
    const swioGroups = groupSharedFrames(swio, presetFrames(swio))
    expect(swioGroups[0]?.codes).toEqual(['MG'])
    expect(swioGroups.find(group => group.codes.includes('KM'))?.codes).toEqual(['KM', 'FR-YT'])
    expect(swioGroups.find(group => group.codes.includes('MU'))?.codes).toEqual(['MU', 'FR-RE'])

    const portugal = presetConfig('portugal-adjusted')
    const portugalGroups = groupSharedFrames(portugal, presetFrames(portugal))
    for (const { extent: [[x0, y0], [x1, y1]] } of portugalGroups) {
      expect(x0).toBeGreaterThanOrEqual(0)
      expect(y0).toBeGreaterThanOrEqual(0)
      expect(x1).toBeLessThanOrEqual(portugal.canvasDimensions.width)
      expect(y1).toBeLessThanOrEqual(portugal.canvasDimensions.height)
    }
  })

  it('assigns 38 continental territories to ZZ-1 and 9 named insets on europe-adjusted-west, excluding the 9 outside ZZ-1', () => {
    const europe = presetConfig('europe-adjusted-west')
    const contours = readAtlasContours('europe')
    const assigned = assignContoursToFrames(contours.features, europe)

    expect(assigned).toHaveLength(47)
    const inZone = assigned.filter(({ frameCode }) => frameCode === 'ZZ-1')
    expect(inZone).toHaveLength(38)
    const codes = new Set(assigned.map(({ feature }) => feature.properties.code))
    for (const excluded of ['FR-MF', 'FR-PM', 'FR-WF', 'FR-PF', 'FR-NC', 'NL-BQ1', 'NL-BQ2', 'NL-BQ3', 'NO-21']) {
      expect(codes.has(excluded)).toBe(false)
    }
    expect(codes.has('MT')).toBe(true)
    expect(codes.has('FR')).toBe(true)
  })

  it('gives a contour to every zone that it meets, across the antimeridian, and to the insets of its own frame', () => {
    const square = (code: string, west: number, south: number) => ({
      type: 'Feature' as const,
      properties: { code },
      geometry: { type: 'Polygon' as const, coordinates: [[[west, south], [west, south + 1], [west + 1, south + 1], [west + 1, south], [west, south]]] },
    })
    const base = presetConfig('fiji-adjusted')
    const entry = (code: string, bounds: GeoBounds) => ({ ...base.territories[0]!, code, bounds })
    const territories: CompositeProjectionConfig['territories'] = [
      entry('ZZ-1', [[130, -30], [-120, 20]]),
      entry('ZZ-2', [[-150, -18], [-148, -16]]),
      entry('FR', [[-5, 41], [10, 51]]),
      entry('ZZ-3', [[1, 48], [4, 50]]),
    ]
    const frames = contoursByFrame([square('PG', 145, -6), square('PF', -149.5, -17.5), square('FR', 2, 48.5), square('BR', -50, -10)], { ...base, territories })

    expect([...frames].map(([code, contours]) => [code, contours.map(({ properties }) => properties.code)]))
      .toEqual([['ZZ-1', ['PG', 'PF']], ['ZZ-2', ['PF']], ['FR', ['FR']], ['ZZ-3', ['FR']]])
  })

  it('keeps labels of shared frames visible while still hiding labels covered by a distinct inset', () => {
    const frames = [
      { extent: [[0, 0], [500, 500]] as [[number, number], [number, number]] },
      { extent: [[10, 10], [120, 120]] as [[number, number], [number, number]] },
      { extent: [[10, 10], [120, 120]] as [[number, number], [number, number]] },
    ]
    const labels = [
      { frame: 0, x: 50, y: 50, id: 'covered-by-inset' },
      { frame: 0, x: 300, y: 300, id: 'main-free' },
      { frame: 1, x: 50, y: 50, id: 'shared-first' },
      { frame: 2, x: 60, y: 60, id: 'shared-second' },
    ]

    expect(visibleLabels(labels, frames).map(({ id }) => id))
      .toEqual(['main-free', 'shared-first', 'shared-second'])
  })

  it('computes minimal circular longitude span across the antimeridian and provides ANTIMERIDIAN_LINE', () => {
    const boxesOf = (presetId: string): GeoBounds[] =>
      presetConfig(presetId).territories.flatMap(territory => territory.bounds ? [territory.bounds] : [])

    const fiji: LongitudeSpan = longitudeSpan(boxesOf('fiji-adjusted'))
    expect(fiji.span).toBeLessThan(10)
    expect(fiji.center).toBeCloseTo(178.15, 1)

    const nz: LongitudeSpan = longitudeSpan(boxesOf('new-zealand-adjusted'))
    expect(nz.span).toBeLessThan(20)
    expect(nz.center).toBeCloseTo(175.15, 1)

    // Crosses 0° prime meridian and centers west of Greenwich (negative longitude)
    const spain: LongitudeSpan = longitudeSpan(boxesOf('spain-equal'))
    expect(spain.span).toBeCloseTo(22.6, 1)
    expect(spain.center).toBeCloseTo(-6.9, 1)

    expect(longitudeSpan([])).toEqual({ center: 0, span: 0 })
    expect(longitudeSpan([[[-180, -90], [180, 90]]])).toEqual({ center: 0, span: 360 })

    expect(ANTIMERIDIAN_LINE.type).toBe('LineString')
    expect(ANTIMERIDIAN_LINE.coordinates[0]).toEqual([180, -80])
    expect(ANTIMERIDIAN_LINE.coordinates[ANTIMERIDIAN_LINE.coordinates.length - 1]).toEqual([180, 80])
  })
})
