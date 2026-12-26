import type { ProposedTerritory } from '../proposal'
import { geoConicConformal } from 'd3-geo'
import { describe, expect, it } from 'vitest'
import { parallelsForBand } from '@/core/parameters'
import { applyPositioning, rectFromFrame, subProjectionAnchor } from '@/core/positioning'
import { territoryRect } from '@/core/positioning/fit'
import { PROPOSED_PROJECTION_IDS } from '@/core/projections/defaults'
import { projectionRegistry } from '@/core/projections/registry'
import { proposedZone } from '@/core/zones'
import { createTerritoryCode } from '@/types/branded'
import { arrangeZones, freeCell, insetCell, proposeAddition, proposeComposition, suggestProjection } from '../proposal'

const canvas = { width: 960, height: 500 }

// A clockwise ring of d3, west, north, east, then south
function box(west: number, south: number, east: number, north: number): GeoJSON.Polygon {
  return { type: 'Polygon', coordinates: [[[west, south], [west, north], [east, north], [east, south], [west, south]]] }
}

function territory(code: string, west: number, south: number, east: number, north: number): ProposedTerritory {
  return {
    code: createTerritoryCode(code),
    name: code,
    bounds: [[west, south], [east, north]],
    geometry: box(west, south, east, north),
    center: [(west + east) / 2, (south + north) / 2],
    band: [south, north],
  }
}

const MAIN = territory('MAIN', -5, 42, 12, 51)
const ISLAND = territory('ISLAND', -61.8, 15.8, -61, 16.5)
const SOUTH = territory('SOUTH', 55.2, -21.4, 55.9, -20.8)
// An order of the catalogue that differs from the order by area
const CATALOGUE = [SOUTH.code, MAIN.code, ISLAND.code]

describe('insetCell', () => {
  const TOP = { left: 710, top: 0, right: 952, bottom: 242 }
  const BOTTOM = { left: 710, top: 250, right: 952, bottom: 492 }

  it('takes the top of the right edge, then its bottom, then a cell that clears the frames on a wider canvas', () => {
    expect(insetCell([], canvas)).toEqual({ cell: TOP, addedWidth: 0 })
    expect(insetCell([TOP], canvas)).toEqual({ cell: BOTTOM, addedWidth: 0 })
    expect(insetCell([TOP, BOTTOM], canvas)).toEqual({ cell: { left: 960, top: 0, right: 1202, bottom: 242 }, addedWidth: 250 })
    expect(insetCell([{ left: 100, top: 0, right: 859.5, bottom: 500 }], canvas)).toEqual({ cell: { left: 868, top: 0, right: 1110, bottom: 242 }, addedWidth: 158 })
  })

  it('adds an even width to a canvas of any height', () => {
    expect(insetCell([{ left: 0, top: 0, right: 960, bottom: 505 }], { width: 960, height: 505 }).addedWidth).toBe(262)
  })

  it('goes over a map cut by the right edge, and clears a frame that goes a few pixels beyond it', () => {
    const cut = { left: 200, top: -20, right: 1364, bottom: 520 }

    expect(insetCell([cut], canvas)).toEqual({ cell: TOP, addedWidth: 0 })
    expect(insetCell([cut, TOP], canvas)).toEqual({ cell: BOTTOM, addedWidth: 0 })
    expect(insetCell([cut, TOP, BOTTOM], canvas)).toEqual({ cell: { left: 960, top: 0, right: 1202, bottom: 242 }, addedWidth: 250 })
    expect(insetCell([{ left: -7, top: 0, right: 967, bottom: 500 }], canvas)).toEqual({ cell: { left: 976, top: 0, right: 1218, bottom: 242 }, addedWidth: 266 })
  })

  it('stays in the canvas that cannot widen', () => {
    const full = { left: 0, top: 0, right: 3900, bottom: 500 }

    expect(insetCell([full], { width: 3900, height: 500 })).toEqual({ cell: { left: 3650, top: 0, right: 3892, bottom: 242 }, addedWidth: 0 })
  })
})

describe('suggestProjection', () => {
  it.each([
    ['polar beyond 60° of mean latitude', box(-46, 60.5, -44, 61.5), 'polar'],
    ['not polar at 60° of mean latitude', box(-46, 59.4, -44, 60.4), 'midLatitude'],
    ['north-south from 8° of latitude 1.6 times the east-west extent', box(-71, 36, -69.5, 44), 'northSouth'],
    ['not north-south under 8° of latitude', box(-71, 36, -70, 43.9), 'midLatitude'],
    ['north-south at 1.65 times the east-west extent', box(-71, 36, -62.9, 46), 'northSouth'],
    ['not north-south at 1.55 times the east-west extent', box(-71, 36, -62.4, 46), 'midLatitude'],
    ['equatorial under 25° of mean latitude', box(-62, 23, -60, 26.9), 'equatorial'],
    ['a conic from 25° of mean latitude', box(-62, 24, -60, 26.1), 'midLatitude'],
    ['east-west when wider than high', box(-10, 40, 10, 45), 'eastWest'],
  ])('is %s', (_, geometry, reason) => {
    expect(suggestProjection(geometry)).toEqual({ projectionId: PROPOSED_PROJECTION_IDS[reason as keyof typeof PROPOSED_PROJECTION_IDS], reason })
  })

  it('reads the east-west extent of a geometry across the antimeridian', () => {
    expect(suggestProjection(box(175, 50, -175, 54)).reason).toBe('eastWest')
  })

  it.each(Object.entries(PROPOSED_PROJECTION_IDS))('gives %s a projection of the registry', (_, projectionId) => {
    expect(projectionRegistry.get(projectionId)).toBeDefined()
  })
})

describe('proposeComposition', () => {
  const options = { arrangement: 'insets-right', scaleMode: 'readable', canvas } as const

  it('gives a conic the parallels of the band of its territory', () => {
    const { state } = proposeComposition([MAIN], options, CATALOGUE)

    expect(state.territoryParameters[MAIN.code]).toMatchObject({ projectionId: 'conic-conformal', parallels: parallelsForBand(MAIN.band) })
  })

  it('gives the same state whatever the order of the checked territories', () => {
    expect(proposeComposition([SOUTH, MAIN, ISLAND], options, CATALOGUE)).toEqual(proposeComposition([ISLAND, SOUTH, MAIN], options, CATALOGUE))
  })

  it('puts the territory of largest area first, then the others by area', () => {
    expect(proposeComposition([ISLAND, SOUTH, MAIN], options, CATALOGUE).state.activeTerritories).toEqual([MAIN.code, ISLAND.code, SOUTH.code])
  })

  it('writes an entry by territory, with its name and its bounds, in the order of the catalogue whatever the order of the territories', () => {
    const entries = [SOUTH, MAIN, ISLAND].map(({ code, name, bounds }) => ({ code, name, bounds }))

    expect(proposeComposition([ISLAND, SOUTH, MAIN], options, CATALOGUE).state.entries).toEqual(entries)
    expect(proposeComposition([MAIN, ISLAND, SOUTH], options, CATALOGUE).state.entries).toEqual(entries)
  })

  it('gives each reason of projection', () => {
    expect(proposeComposition([ISLAND, MAIN], options, CATALOGUE).reasons).toEqual({ [MAIN.code]: 'eastWest', [ISLAND.code]: 'equatorial' })
  })

  it('keeps the main territory at the reference scale and fits each other one to its cell in the readable scale', () => {
    const { territoryParameters } = proposeComposition([MAIN, ISLAND, SOUTH], options, CATALOGUE).state

    expect(territoryParameters[MAIN.code]!.scaleMultiplier).toBe(1)
    expect(territoryParameters[ISLAND.code]!.scaleMultiplier).toBeGreaterThan(1)
  })

  it('gives every territory the same scale in the uniform scale', () => {
    const { territoryParameters } = proposeComposition([MAIN, ISLAND, SOUTH], { ...options, scaleMode: 'uniform' }, CATALOGUE).state

    expect(Object.values(territoryParameters).map(({ scaleMultiplier }) => scaleMultiplier)).toEqual([1, 1, 1])
  })
})

describe('scale of a territory proposed in a conformal conic', () => {
  it('stays within one percent of the scale of the projection, from the south to the north of the territory', () => {
    const { projectionId, rotate, center, parallels } = proposeComposition([MAIN], { arrangement: 'insets-right', scaleMode: 'readable', canvas }, CATALOGUE).state.territoryParameters[MAIN.code]!
    expect(projectionId).toBe('conic-conformal')
    const projection = geoConicConformal().scale(1).translate([0, 0])
    applyPositioning(projection, { rotate, center, parallels }, projectionId!)

    for (const latitude of [42, 46.5, 51]) {
      const [[x0, y0], [x1, y1]] = [projection([3.5, latitude])!, projection([3.6, latitude])!]
      const onGlobe = 0.1 * Math.PI / 180 * Math.cos(latitude * Math.PI / 180)
      expect(Math.abs(Math.hypot(x1 - x0, y1 - y0) / onGlobe - 1)).toBeLessThan(0.01)
    }
  })
})

describe('proposeComposition with traced zones', () => {
  const options = { arrangement: 'insets-right', scaleMode: 'readable', canvas } as const
  const ALPS = proposedZone({ code: createTerritoryCode('ZZ-1'), name: 'Zone 1', bounds: [[5, 43.5], [16, 48.5]] })
  const ICELAND = proposedZone({ code: createTerritoryCode('ZZ-2'), name: 'Zone 2', bounds: [[-25, 63], [-13, 67]] })

  it('writes the zones first, from the smallest, whatever the order received, then the territories in the order of the catalogue', () => {
    for (const territories of [[MAIN, ICELAND, SOUTH, ALPS, ISLAND], [ALPS, ISLAND, MAIN, ICELAND, SOUTH]]) {
      const { entries } = proposeComposition(territories, options, CATALOGUE).state

      expect(entries.map(({ code }) => code)).toEqual(['ZZ-2', 'ZZ-1', SOUTH.code, MAIN.code, ISLAND.code])
    }
  })

  it('writes the smaller of two zones that share places first', () => {
    const savoy = proposedZone({ code: createTerritoryCode('ZZ-3'), name: 'Zone 3', bounds: [[4, 45], [7, 46.5]] })

    expect(proposeComposition([ALPS, savoy], options, CATALOGUE).state.entries.map(({ code }) => code)).toEqual(['ZZ-3', 'ZZ-1'])
  })

  it('frames a zone on its projected box and a territory on its cell', () => {
    const { state } = proposeComposition([MAIN, ALPS], options, CATALOGUE)
    const { referenceScale, dimensions } = state.canvas!
    const parameters = state.territoryParameters[ALPS.code]!
    const framed = rectFromFrame(parameters.pixelClipExtent!, subProjectionAnchor(dimensions, parameters.translateOffset!))
    const shape = territoryRect(ALPS.geometry, { ...parameters, pixelClipExtent: undefined }, { canvas: dimensions, referenceScale })

    expect([shape.left - framed.left, shape.top - framed.top, framed.right - shape.right, framed.bottom - shape.bottom].every(gap => gap >= -1e-9 && gap < 0.1 + 1e-9)).toBe(true)
  })

  it.each([-176, -120, -71, 95, 142.5, 176])('places a zone taller than wide centered at %d° as at 0°, the globe turned to its longitude', (longitude) => {
    const placedAt = (center: number) => {
      const zone = proposedZone({ code: createTerritoryCode('ZZ-3'), name: 'Zone 3', bounds: [[center - 3.5, 30], [center + 3.5, 46]] })
      return proposeComposition([zone], options, CATALOGUE).state.territoryParameters[zone.code]!
    }

    expect(placedAt(longitude)).toEqual({ ...placedAt(0), projectionId: 'transverse-mercator', rotate: [-longitude, 0, 0] })
  })

  it('leaves the strip of the insets free for a zone alone, and gives the whole canvas to a territory alone', () => {
    const zoneAlone = proposeComposition([ALPS], options, CATALOGUE).state.territoryParameters[ALPS.code]!
    const territoryAlone = proposeComposition([MAIN], options, CATALOGUE).state.territoryParameters[MAIN.code]!
    const { main } = arrangeZones(1, canvas, 'insets-right')
    const rightOf = (parameters: typeof zoneAlone) => rectFromFrame(parameters.pixelClipExtent!, subProjectionAnchor(canvas, parameters.translateOffset!)).right

    expect(rightOf(zoneAlone)).toBeLessThanOrEqual(main.right)
    expect(rightOf(territoryAlone)).toBeGreaterThan(main.right)
  })

  it('gives the main area to the main map, smaller than another zone or alone, and the strip of the insets to the others', () => {
    const mainMap = proposedZone({ code: createTerritoryCode('ZZ-2'), name: 'Zone 2', bounds: [[-25, 63], [-13, 67]] }, true)
    const frameOf = ({ state }: ReturnType<typeof proposeComposition>) => {
      const { pixelClipExtent, translateOffset } = state.territoryParameters[mainMap.code]!
      return rectFromFrame(pixelClipExtent!, subProjectionAnchor(canvas, translateOffset!))
    }
    const { main } = arrangeZones(1, canvas, 'insets-right')

    for (const territories of [[ALPS, mainMap], [mainMap]]) {
      const frame = frameOf(proposeComposition(territories, options, CATALOGUE))
      expect([frame.left - main.left, frame.top - main.top, main.right - frame.right, main.bottom - frame.bottom].every(gap => gap >= 0 && gap <= 1)).toBe(true)
    }
  })

  it('frames a zone added after a proposal on its projected box', () => {
    const cell = { left: 800, top: 0, right: 950, bottom: 150 }
    const { parameters } = proposeAddition(ALPS, cell, { canvas, referenceScale: 2000 })
    const framed = rectFromFrame(parameters.pixelClipExtent!, subProjectionAnchor(canvas, parameters.translateOffset!))
    const shape = territoryRect(ALPS.geometry, { ...parameters, pixelClipExtent: undefined }, { canvas, referenceScale: 2000 })

    expect([shape.left - framed.left, shape.top - framed.top, framed.right - shape.right, framed.bottom - shape.bottom].every(gap => gap >= -1e-9 && gap < 0.1 + 1e-9)).toBe(true)
    expect(framed.left).toBeGreaterThanOrEqual(cell.left)
  })
})

describe('arrangeZones', () => {
  it('puts the insets in a column along the right edge', () => {
    const { main, insets } = arrangeZones(3, canvas, 'insets-right')

    expect(insets.every(zone => zone.left > main.right && zone.right <= canvas.width)).toBe(true)
  })

  it('puts the insets in a row along the bottom edge', () => {
    const { main, insets } = arrangeZones(3, canvas, 'insets-bottom')

    expect(insets.every(zone => zone.top > main.bottom && zone.bottom <= canvas.height)).toBe(true)
  })

  it.each(['insets-right', 'insets-bottom'] as const)('adds lines of insets when the cells of two lines are too small, %s', (arrangement) => {
    const { insets } = arrangeZones(53, canvas, arrangement)

    expect(Math.min(...insets.map(zone => Math.min(zone.right - zone.left, zone.bottom - zone.top)))).toBeGreaterThanOrEqual(32)
    expect(insets.every(zone => zone.left >= 0 && zone.top >= 0 && zone.right <= canvas.width && zone.bottom <= canvas.height)).toBe(true)
  })

  it('leaves half of a small canvas to the main map', () => {
    const { main } = arrangeZones(53, { width: 400, height: 200 }, 'insets-right')

    expect(main.right).toBeGreaterThanOrEqual(400 / 2 - 8)
  })

  it('gives the whole canvas to a single territory', () => {
    expect(arrangeZones(0, canvas, 'insets-right')).toEqual({ main: { left: 0, top: 0, right: 960, bottom: 500 }, insets: [] })
  })
})

describe('freeCell', () => {
  const right = { arrangement: 'insets-right', canvas } as const

  it('takes the top cell of the right column on an empty canvas, on the grid of the insets of the proposal', () => {
    expect(freeCell([], 3, right)).toEqual(arrangeZones(2, canvas, 'insets-right').insets[0])
  })

  it('goes down the right column, then to the column on its left', () => {
    expect(freeCell([{ left: 810, top: 100, right: 960, bottom: 240 }], 3, right).top).toBe(250)
    expect(freeCell([{ left: 810, top: 0, right: 960, bottom: 500 }], 3, right)).toEqual({ left: 660, top: 100, right: 802, bottom: 242 })
  })

  it('goes along the bottom row from the left, then to the row above it', () => {
    const bottom = { arrangement: 'insets-bottom', canvas } as const

    expect(freeCell([], 3, bottom)).toEqual({ left: 34, top: 350, right: 176, bottom: 492 })
    expect(freeCell([{ left: 0, top: 350, right: 960, bottom: 500 }], 3, bottom).top).toBe(200)
  })

  it('takes the first cell when every cell is occupied', () => {
    expect(freeCell([{ left: 0, top: 0, right: 960, bottom: 500 }], 3, right)).toEqual(freeCell([], 3, right))
  })
})
