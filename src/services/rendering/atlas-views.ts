import type { CompositeProjectionConfig } from '@atlas-composer/specification'
import type { AtlasFrame, DrawnTerritory } from '@/core/atlas-views'
import type { TerritoryContours } from '@/core/examples'
import type { MapMeasures } from '@/core/measures'
import type { CanvasRect, CanvasSize } from '@/core/positioning'
import { geoAzimuthalEqualArea, geoCentroid, geoContains, geoDistance, geoEqualEarth, geoPath } from 'd3-geo'
import { hullOf, isNarrow, unionOf } from '@/core/atlas-views'
import { contoursByFrame, groupSharedFrames, longitudeSpan } from '@/core/frames'
import { EARTH_RADIUS_KM } from '@/core/measures'
import { rectFromCorners } from '@/core/positioning'
import { presetFrames } from '@/services/rendering/preset-frames'
import { partOf } from '@/services/rendering/territory-measures'

type Point = [number, number]
type Contour = TerritoryContours['features'][number] & { properties: { claimed?: boolean } }

// Beyond, a frame shows a zone, such as the countries of a continent
const CROWD = 3
// Two frames of a territory at close scales each show a part of it; at a larger scale, the first enlarges the second
const ENLARGEMENT = 1.5
const ARCHIPELAGO_SHARE = 0.1
const ARCHIPELAGO_WIDTH = 8

function groundOf(path: string): string {
  const islands = path.split('M').slice(1).map(island => island.split(/[LZ]/, 1)[0]!.split(',').map(Number) as Point)
  return `M${hullOf(islands).map(point => point.join(',')).join('L')}Z`
}

// The frames of a map, largest first, each with the outlines that it shows
export function atlasFrames(config: CompositeProjectionConfig, contours: TerritoryContours, { territories, referenceCode }: MapMeasures): AtlasFrame[] {
  const presets = presetFrames(config)
  const projections = new Map(presets.map(({ code, projection }) => [code, projection]))
  const contoursIn = contoursByFrame<Contour>(contours.features, config)
  const unit = territories.find(({ code }) => code === referenceCode)?.frames[0]?.pixelsPerKm ?? 1
  const groups = groupSharedFrames(config, presets)

  return groups.flatMap(({ codes, extent }): AtlasFrame[] => {
    const shown = codes.flatMap(frameCode => (contoursIn.get(frameCode) ?? []).flatMap((contour) => {
      const measure = territories.find(territory => territory.codes.includes(contour.properties.code))!
      const frame = measure.frames.find(({ code }) => code === frameCode)
      const projection = projections.get(frameCode)!
      projection.clipExtent?.(extent)
      const path = geoPath(projection).digits(2)
      const d = frame && path(contour)
      if (!d) {
        return []
      }
      const rect = rectFromCorners(path.bounds(contour))
      const drawn: DrawnTerritory = {
        code: measure.code,
        path: d,
        rect,
        claimed: contour.properties.claimed ?? false,
        anchor: geoContains(contour, measure.centroid) ? projection(measure.centroid) : null,
        fill: measure.areaKm2 * frame.pixelsPerKm ** 2 / ((rect.right - rect.left) * (rect.bottom - rect.top)),
      }
      return [{ measure, frame, drawn, contour }]
    }))
    if (shown.length === 0) {
      return []
    }

    const lead = shown.reduce((a, b) => b.measure.areaKm2 > a.measure.areaKm2 ? b : a)
    const place = geoCentroid(partOf(lead.contour, lead.frame.part)) as Point
    const whole = lead.measure.frames.at(-1)!
    const enlarged = groups.find(group => group.codes.includes(whole.code))!
    const isCrowded = shown.length > CROWD
    const content = unionOf(shown.map(({ drawn }) => drawn.rect))
    const isArchipelago = shown.length === 1 && !lead.frame.part
      && content.right - content.left > ARCHIPELAGO_WIDTH
      && lead.drawn.fill < ARCHIPELAGO_SHARE
    return [{
      key: codes.join(','),
      rect: rectFromCorners(extent),
      territories: shown.map(({ drawn }) => drawn),
      content,
      leadCode: lead.measure.code,
      scale: lead.frame.pixelsPerKm / unit,
      pixelsPerKm: lead.frame.pixelsPerKm,
      center: projections.get(lead.frame.code)!(place)!,
      place,
      isMain: shown.some(({ measure }) => measure.code === referenceCode),
      isCrowded,
      enlarges: lead.frame.pixelsPerKm > whole.pixelsPerKm * ENLARGEMENT
        ? { key: enlarged.codes.join(','), center: projections.get(whole.code)!(place)! }
        : null,
      ground: isArchipelago ? groundOf(lead.drawn.path) : null,
    }]
  })
}

// Within this distance of their center, in radians, the territories fit on a map centered on them, which keeps their shapes
const REGION_RADIUS = Math.PI / 6

// The territories at their places, on an equal-area map of the world
export interface TrueMap {
  pixelsPerKm: number
  project: (place: Point) => Point
  sea: string
  territories: { code: string, path: string, rect: CanvasRect | null, claimed: boolean }[]
  wayBetween: (from: Point, to: Point) => string
  pathOf: (features: GeoJSON.FeatureCollection) => string
}

export function trueMap(contours: TerritoryContours, { territories }: MapMeasures, stage: CanvasSize): TrueMap {
  const centroids: GeoJSON.MultiPoint = { type: 'MultiPoint', coordinates: territories.map(({ centroid }) => centroid) }
  const middle = geoCentroid(centroids)
  const isRegion = territories.every(({ centroid }) => geoDistance(centroid, middle) < REGION_RADIUS)
  const { center } = longitudeSpan(territories.map(({ centroid }) => [centroid, centroid]))
  const [marginX, marginY] = isNarrow(stage) ? [34, 34] : [90, 55]
  const projection = (isRegion ? geoAzimuthalEqualArea().rotate([-middle[0], -middle[1]]) : geoEqualEarth().rotate([-center, 0]))
    .fitExtent([[marginX, marginY], [stage.width - marginX, stage.height - marginY]], isRegion ? contours : centroids)
  const globe = geoEqualEarth().rotate([-center, 0]).fitExtent([[8, 8], [stage.width - 8, stage.height - 8]], { type: 'Sphere' })
  if (!isRegion && projection.scale() < globe.scale()) {
    projection.scale(globe.scale()).translate(globe.translate())
  }
  projection.clipExtent([[-1, -1], [stage.width + 1, stage.height + 1]]).precision(0.3)

  const path = geoPath(projection).digits(1)
  const outlines = new Map((contours.features as Contour[]).map(feature => [feature.properties.code, feature]))
  return {
    pixelsPerKm: projection.scale() / EARTH_RADIUS_KM,
    project: place => projection(place)!,
    sea: path({ type: 'Sphere' }) ?? '',
    territories: territories.map(({ code }) => {
      const outline = outlines.get(code)!
      const d = path(outline) ?? ''
      return { code, path: d, rect: d ? rectFromCorners(path.bounds(outline)) : null, claimed: outline.properties.claimed ?? false }
    }),
    wayBetween: (from, to) => path({ type: 'LineString', coordinates: [from, to] }) ?? '',
    pathOf: features => path(features) ?? '',
  }
}
