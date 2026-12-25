import type { GeoBounds } from '@atlas-composer/specification'
import type { GeoStream } from 'd3-geo'
import type { CompositionDemoInput, CompositionMark, Earthquake, TerritoryContours } from '@/core/examples'
import type { ProjectionFrame } from '@/core/frames'
import { inExtent } from '@atlas-composer/projection-core'
import { geoBounds, geoEquirectangular, geoPath } from 'd3-geo'
import { interpolate, territoryOf } from '@/core/examples'
import { ANTIMERIDIAN_LINE, assignContoursToFrames, clampExtent, groupSharedFrames, hasNonEmptyExtent, longitudeSpan, visibleLabels } from '@/core/frames'
import { parentCountryId } from '@/core/geometry'
import { presetFrames } from '@/services/rendering/preset-frames'

type Point = [number, number]

const RAW_MARGIN = 16
const MAX_PLACE_RADIUS = 14
const MIN_PLACE_RADIUS = 1
// An earthquake of magnitude 2.5, the least of the feed, gets the smallest radius
const MIN_EARTHQUAKE_RADIUS = 1.5
const EARTHQUAKE_RADIUS_PER_MAGNITUDE = 2.2

interface TerritoryShape {
  code: string
  path: string
}

export interface CompositionDemo {
  width: number
  height: number
  frames: ProjectionFrame[]
  framesPath: string
  antimeridianPath: string
  drawnContours: TerritoryContours['features']
  frameByContour: ReadonlyMap<string, string>
  marks: CompositionMark[]
  // The contours, each vertex between its raw position (0) and its place through the sub-projection of its territory (1)
  territoriesAt: (progress: number) => TerritoryShape[]
}

// The demo places the territories through the sub-projections of the published loader, as the composite of the preset draws them
export function renderCompositionDemo({ config, territories, places }: CompositionDemoInput, earthquakes: Earthquake[]): CompositionDemo {
  const { width, height } = config.canvasDimensions
  const frames = presetFrames(config)
    .map(frame => ({ ...frame, extent: clampExtent(frame.extent, config.canvasDimensions) }))
    .filter(({ extent }) => hasNonEmptyExtent(extent))
  const frameIndex = new Map(frames.map(({ code }, index) => [code, index]))

  const assigned = assignContoursToFrames(territories.features, config)
    .filter(({ frameCode }) => frameIndex.has(frameCode))
  const drawnContours = assigned.map(({ feature }) => feature)
  const frameByContour = new Map(assigned.map(({ feature, frameCode }) => [feature.properties.code, frameCode]))

  const boxes: GeoBounds[] = config.territories.flatMap(({ code, bounds }) => (frameIndex.has(code) && bounds ? [bounds] : []))
  const { center } = longitudeSpan(boxes.length > 0 ? boxes : drawnContours.map(feature => geoBounds(feature) as GeoBounds))
  const raw = geoEquirectangular()
    .rotate([-center, 0])
    .fitExtent([[RAW_MARGIN, RAW_MARGIN], [width - RAW_MARGIN, height - RAW_MARGIN]], { type: 'FeatureCollection', features: drawnContours })

  function markAt(point: Point, iso?: string): Omit<CompositionMark, 'kind' | 'label' | 'radius' | 'value'> & { frame: number, x: number, y: number } | null {
    const located = territoryOf(config, drawnContours, point, frameByContour)
    // A place in a zone but outside its contours, such as Nicosia in the buffer zone of the United Nations, takes the territory of its country
    const territory = drawnContours.find(({ properties }) => properties.iso === iso && frameByContour.get(properties.code) === located)?.properties.code ?? located
    const frameCode = territory === null ? undefined : (frameByContour.get(territory) ?? territory)
    const index = frameCode === undefined ? undefined : frameIndex.get(frameCode)
    if (territory === null || index === undefined) {
      return null
    }
    const { projection, extent } = frames[index]!
    const composite = projection(point)
    const rawPosition = raw(point)
    if (!composite || !rawPosition || !inExtent(extent, composite)) {
      return null
    }
    return { territory, raw: rawPosition, composite, frame: index, x: composite[0], y: composite[1] }
  }

  // The places of Réunion have the code of France: a place belongs to a drawn territory or to the country that contains it
  const parentIds = new Set(drawnContours.map(({ properties }) => parentCountryId(properties.id)))
  const parents = territories.features.filter(({ properties }) => parentIds.has(properties.id.padStart(3, '0')))
  const isoCodes = new Set([...drawnContours, ...parents].map(({ properties }) => properties.iso))
  const placed = places
    .filter(place => isoCodes.has(place[5]))
    .flatMap(([longitude, latitude, population, name, , iso]) => {
      const mark = markAt([longitude, latitude], iso)
      return mark ? [{ ...mark, kind: 'place' as const, label: name, value: population }] : []
    })
  const maxPopulation = Math.max(1, ...placed.map(({ value }) => value))
  const candidates = [
    ...placed.map(mark => ({ ...mark, radius: Math.max(MIN_PLACE_RADIUS, Math.sqrt(mark.value / maxPopulation) * MAX_PLACE_RADIUS) })),
    ...earthquakes.flatMap(({ longitude, latitude, magnitude, label }) => {
      const mark = markAt([longitude, latitude])
      return mark ? [{ ...mark, kind: 'earthquake' as const, label, value: magnitude, radius: Math.max(MIN_EARTHQUAKE_RADIUS, (magnitude - 2) * EARTHQUAKE_RADIUS_PER_MAGNITUDE) }] : []
    }),
  ]
  const marks = visibleLabels(candidates, frames).map(({ frame: _frame, x: _x, y: _y, ...mark }) => mark)

  const uniqueFrames = groupSharedFrames(config, frames)

  const framesPath = uniqueFrames.map(({ extent: [[x0, y0], [x1, y1]] }) => `M${x0},${y0}H${x1}V${y1}H${x0}Z`).join('')
  const antimeridianPath = uniqueFrames
    .map(({ projection }) => geoPath(projection)(ANTIMERIDIAN_LINE) ?? '')
    .filter(Boolean)
    .join('')

  function territoriesAt(progress: number): TerritoryShape[] {
    return drawnContours.map((feature) => {
      const frameCode = frameByContour.get(feature.properties.code)!
      const sub = frames[frameIndex.get(frameCode)!]!.projection
      const stream = (output: GeoStream): GeoStream => ({
        point(longitude, latitude) {
          const from = raw([longitude, latitude])
          const to = sub([longitude, latitude])
          if (from && to) {
            output.point(...interpolate(from, to, progress), 0)
          }
        },
        lineStart: () => output.lineStart(),
        lineEnd: () => output.lineEnd(),
        polygonStart: () => output.polygonStart(),
        polygonEnd: () => output.polygonEnd(),
        sphere: () => output.sphere?.(),
      })
      return { code: feature.properties.code, path: geoPath({ stream })(feature) ?? '' }
    })
  }

  return { width, height, frames, framesPath, antimeridianPath, drawnContours, frameByContour, marks, territoriesAt }
}
