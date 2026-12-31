import type { GeoBounds } from '@atlas-composer/specification'
import type { GeoStream } from 'd3-geo'
import type { CompositionDemoInput, CompositionMark, Earthquake, TerritoryContours } from '@/core/examples'
import type { Extent, ProjectionFrame } from '@/core/frames'
import { inExtent } from '@atlas-composer/projection-core'
import { geoBounds, geoEquirectangular, geoPath, geoStream } from 'd3-geo'
import { interpolate, territoryOf } from '@/core/examples'
import { ANTIMERIDIAN_LINE, clampExtent, contoursByFrame, groupSharedFrames, hasNonEmptyExtent, longitudeSpan, visibleLabels } from '@/core/frames'
import { parentCountryId } from '@/core/geometry'
import { drawingOrder } from '@/core/zones'
import { presetFrames } from '@/services/rendering/preset-frames'
import { createTerritoryCode } from '@/types/branded'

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

interface InterpolatedRing {
  points: Array<[Point, Point]>
  closed: boolean
}

export interface CompositionDemo {
  width: number
  height: number
  frames: ProjectionFrame[]
  framesPath: string
  antimeridianPath: string
  drawnContours: TerritoryContours['features']
  frameByContour: ReadonlyMap<string, readonly string[]>
  marks: CompositionMark[]
  // The contours, each vertex between its raw position (0) and its place through the sub-projection of its territory (1)
  territoriesAt: (progress: number) => TerritoryShape[]
}

function frameArea([[x0, y0], [x1, y1]]: Extent): number {
  return (x1 - x0) * (y1 - y0)
}

// The demo places the territories through the sub-projections of the published loader, as the composite of the preset draws them
export function renderCompositionDemo({ config, territories, places }: CompositionDemoInput, earthquakes: Earthquake[]): CompositionDemo {
  const { width, height } = config.canvasDimensions
  const entryByCode = new Map(config.territories.map(territory => [territory.code, territory]))
  const clampedFrames = presetFrames(config)
    .map((frame) => {
      const extent = clampExtent(frame.extent, config.canvasDimensions)
      frame.projection.clipExtent?.(extent)
      return { ...frame, extent }
    })
    .filter(({ extent }) => hasNonEmptyExtent(extent))
  const frames = drawingOrder(clampedFrames, ({ code }) => ({ code: createTerritoryCode(code), bounds: entryByCode.get(code)?.bounds }))
    .sort((a, b) => frameArea(b.extent) - frameArea(a.extent))
  const frameIndex = new Map(frames.map(({ code }, index) => [code, index]))

  const framesPerContour = new Map<string, string[]>()
  for (const [frameCode, features] of contoursByFrame(territories.features, config)) {
    if (!frameIndex.has(frameCode)) {
      continue
    }
    for (const { properties } of features) {
      const existing = framesPerContour.get(properties.code)
      if (existing) {
        existing.push(frameCode)
      }
      else {
        framesPerContour.set(properties.code, [frameCode])
      }
    }
  }
  const frameByContour = new Map<string, readonly string[]>(
    [...framesPerContour].map(([code, frameCodes]) => [
      code,
      [...frameCodes].sort((a, b) => (frameIndex.get(b) ?? 0) - (frameIndex.get(a) ?? 0)),
    ]),
  )
  const drawnContours = territories.features.filter(({ properties }) => frameByContour.has(properties.code))

  const boxes: GeoBounds[] = config.territories.flatMap(({ code, bounds }) => (frameIndex.has(code) && bounds ? [bounds] : []))
  const { center } = longitudeSpan(boxes.length > 0 ? boxes : drawnContours.map(feature => geoBounds(feature) as GeoBounds))
  const raw = geoEquirectangular()
    .rotate([-center, 0])
    .fitExtent([[RAW_MARGIN, RAW_MARGIN], [width - RAW_MARGIN, height - RAW_MARGIN]], { type: 'FeatureCollection', features: drawnContours })

  function markAt(point: Point, iso?: string): Omit<CompositionMark, 'kind' | 'label' | 'radius' | 'value'> & { frame: number, x: number, y: number } | null {
    const located = territoryOf(config, drawnContours, point, frameByContour)
    if (located === null) {
      return null
    }
    // A place in a zone but outside its contours, such as Nicosia in the buffer zone of the United Nations, takes the territory of its country
    const territory = drawnContours.find(({ properties }) => properties.iso === iso && (frameByContour.get(properties.code)?.includes(located) ?? false))?.properties.code ?? located
    const candidateFrames = frameByContour.get(territory) ?? (frameIndex.has(territory) ? [territory] : [])
    const rawPosition = raw(point)
    if (!rawPosition) {
      return null
    }
    for (const frameCode of candidateFrames) {
      const index = frameIndex.get(frameCode)
      const frame = index === undefined ? undefined : frames[index]
      if (index === undefined || !frame) {
        continue
      }
      const composite = frame.projection(point)
      if (composite && inExtent(frame.extent, composite)) {
        return { territory, raw: rawPosition, composite, frame: index, x: composite[0], y: composite[1] }
      }
    }
    return null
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

  const pathByFrame = frames.map(({ projection }) => geoPath(projection))
  let cachedRings: Array<{ code: string, rings: InterpolatedRing[] }> | null = null

  function ringsForContours(): Array<{ code: string, rings: InterpolatedRing[] }> {
    if (cachedRings) {
      return cachedRings
    }
    cachedRings = drawnContours.map((feature) => {
      const rings: InterpolatedRing[] = []
      for (const frameCode of frameByContour.get(feature.properties.code) ?? []) {
        const index = frameIndex.get(frameCode)
        const frame = index === undefined ? undefined : frames[index]
        if (!frame) {
          continue
        }
        const sub = frame.projection
        let current: Array<[Point, Point]> | null = null
        let inPolygon = false
        const sink: GeoStream = {
          point(x, y) {
            const geographic = sub.invert?.([x, y])
            const from = geographic && Number.isFinite(geographic[0]) && Number.isFinite(geographic[1]) ? raw(geographic) : null
            if (from && current) {
              current.push([from, [x, y]])
            }
          },
          lineStart() {
            current = []
          },
          lineEnd() {
            if (current && current.length > 0) {
              rings.push({ points: current, closed: inPolygon })
            }
            current = null
          },
          polygonStart() {
            inPolygon = true
          },
          polygonEnd() {
            inPolygon = false
          },
        }
        geoStream(feature, sub.stream(sink))
      }
      return { code: feature.properties.code, rings }
    })
    return cachedRings
  }

  function territoriesAt(progress: number): TerritoryShape[] {
    if (progress === 1) {
      return drawnContours.map((feature) => {
        const path = (frameByContour.get(feature.properties.code) ?? [])
          .map((frameCode) => {
            const index = frameIndex.get(frameCode)
            const pathGenerator = index === undefined ? undefined : pathByFrame[index]
            return pathGenerator ? (pathGenerator(feature) ?? '') : ''
          })
          .join('')
        return { code: feature.properties.code, path }
      })
    }
    return ringsForContours().map(({ code, rings }) => {
      const path = rings.map(({ points, closed }) => {
        const commands = points.map(([from, to], index) => {
          const [x, y] = interpolate(from, to, progress)
          return `${index === 0 ? 'M' : 'L'}${x},${y}`
        })
        return `${commands.join('')}${closed ? 'Z' : ''}`
      }).join('')
      return { code, path }
    })
  }

  return { width, height, frames, framesPath, antimeridianPath, drawnContours, frameByContour, marks, territoriesAt }
}
