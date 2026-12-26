import type { CompositeProjectionConfig } from '@atlas-composer/specification'
import type { TerritoryContours } from '@/core/examples'
import type { Extent } from '@/core/frames'
import type { MapMeasures, MeasuredFrame, TerritoryMeasure, TerritoryOutline } from '@/core/measures'
import { geoArea, geoAzimuthalEqualArea, geoCentroid, geoPath } from 'd3-geo'
import { assignContoursToFrames, groupSharedFrames } from '@/core/frames'
import { drawnDensity, EARTH_RADIUS_KM, mainTerritoryCode, presenceOf } from '@/core/measures'
import { presetFrames, unclippedPresetProjections } from '@/services/rendering/preset-frames'

type Point = [number, number]
type Contour = TerritoryContours['features'][number]

function polygonsOf(geometry: GeoJSON.Geometry): GeoJSON.Polygon[] {
  if (geometry.type === 'Polygon') {
    return [geometry]
  }
  return geometry.type === 'MultiPolygon'
    ? geometry.coordinates.map(coordinates => ({ type: 'Polygon', coordinates }))
    : []
}

function contains([[x0, y0], [x1, y1]]: Extent, [[left, top], [right, bottom]]: Extent): boolean {
  return left >= x0 && top >= y0 && right <= x1 && bottom <= y1
}

// What a map does to each territory of its atlas, with the projections of the published loader
export function measureTerritories(config: CompositeProjectionConfig, contours: TerritoryContours): MapMeasures {
  const frames = presetFrames(config)
  const groups = groupSharedFrames(config, frames)
  const extents = new Map(groups.flatMap(({ codes, extent }) => codes.map(code => [code, extent] as const)))
  const unclipped = unclippedPresetProjections(config)
  const clipped = new Map(frames.flatMap(({ code, projection }) => {
    const extent = extents.get(code)
    if (!extent) {
      return []
    }
    projection.clipExtent?.(extent)
    return [[code, geoPath(projection)] as const]
  }))
  const assigned = assignContoursToFrames(contours.features, config)
  const frameOf = new Map(assigned.map(({ feature, frameCode }) => [feature.properties.code, frameCode]))

  // The part of each polygon inside the frame, from 0 to 1
  function sharesIn(frameCode: string, contour: Contour): number[] {
    const whole = geoPath(unclipped.get(frameCode)!)
    const polygons = polygonsOf(contour.geometry)
    if (contains(extents.get(frameCode)!, whole.bounds(contour))) {
      return polygons.map(() => 1)
    }
    return polygons.map((polygon) => {
      const drawn = whole.area(polygon)
      return drawn > 0 ? Math.min(1, clipped.get(frameCode)!.area(polygon) / drawn) : 0
    })
  }

  function shareOf(contour: Contour, shares: readonly number[]): number {
    if (shares.every(share => share === 1)) {
      return shares.length > 0 ? 1 : 0
    }
    const areas = polygonsOf(contour.geometry).map(polygon => geoArea(polygon))
    const total = areas.reduce((sum, area) => sum + area, 0)
    return total > 0 ? areas.reduce((sum, area, index) => sum + area * shares[index]!, 0) / total : 0
  }

  function measuredFrame(frameCode: string, contour: Contour): MeasuredFrame | null {
    const projection = unclipped.get(frameCode)!
    const density = drawnDensity(contour, projection)
    if (density === null) {
      return null
    }
    const extent = extents.get(frameCode)!
    const placed = geoPath(projection).centroid(contour) as Point
    const [[x0, y0], [x1, y1]] = extent
    return {
      code: frameCode,
      pixelsPerKm: Math.sqrt(density) / EARTH_RADIUS_KM,
      anchor: contains(extent, [placed, placed]) ? placed : [(x0 + x1) / 2, (y0 + y1) / 2],
    }
  }

  const drafts: { measure: TerritoryMeasure, contour: Contour, area: number, shares: number[] }[] = []
  for (const contour of contours.features) {
    const { code } = contour.properties
    const area = geoArea(contour)
    const centroid = geoCentroid(contour) as Point
    const frameCode = frameOf.get(code)
    const isFramed = frameCode !== undefined && extents.has(frameCode)
    const shares = isFramed ? sharesIn(frameCode, contour) : polygonsOf(contour.geometry).map(() => 0)
    const frame = isFramed && presenceOf(shareOf(contour, shares)) !== 'missing' ? measuredFrame(frameCode, contour) : null

    const twin = drafts.find(({ area: other, measure }) => other === area && measure.centroid.every((value, index) => value === centroid[index]))
    if (twin) {
      twin.measure.codes.push(code)
      twin.measure.frames.push(...frame ? [frame] : [])
      twin.shares = twin.shares.map((share, index) => Math.max(share, shares[index]!))
      continue
    }
    drafts.push({ measure: { code, codes: [code], areaKm2: area * EARTH_RADIUS_KM ** 2, centroid, shownShare: 0, frames: frame ? [frame] : [] }, contour, area, shares })
  }

  return {
    ...config.canvasDimensions,
    referenceCode: mainTerritoryCode(assigned, groups),
    territories: drafts.map(({ measure, contour, shares }) => ({
      ...measure,
      shownShare: shareOf(contour, shares),
      frames: measure.frames.sort((a, b) => b.pixelsPerKm - a.pixelsPerKm),
    })),
    gathered: groups.flatMap(({ codes }) => {
      const members = assigned
        .filter(({ frameCode }) => codes.includes(frameCode))
        .map(({ feature, frameCode }) => ({ code: feature.properties.code, frameCode, path: clipped.get(frameCode)!(feature) ?? '' }))
        .filter(({ path }) => path !== '')
      return members.length > 1 ? members : []
    }),
  }
}

export function territoryOutline(contour: Contour): TerritoryOutline {
  const [longitude, latitude] = geoCentroid(contour)
  const path = geoPath(geoAzimuthalEqualArea().rotate([-longitude, -latitude]).scale(EARTH_RADIUS_KM).translate([0, 0]))
  const extent = path.bounds(contour)
  // A thousandth of its size, so that the smallest islands keep their shape
  const digits = Math.max(1, 3 - Math.floor(Math.log10(extent[1][0] - extent[0][0])))
  return { path: path.digits(digits)(contour) ?? '', extent }
}
