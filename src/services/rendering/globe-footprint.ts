import type { CompositeProjectionConfig, GeoBounds } from '@atlas-composer/specification'
import type { GlobeFootprintBox, GlobeFootprintScene } from '@/core/frames'
import { geoGraticule10, geoMercator, geoNaturalEarth1, geoPath } from 'd3-geo'
import { ANTIMERIDIAN_LINE, clampExtent, hasNonEmptyExtent, longitudeSpan } from '@/core/frames'
import { boxOutline, coversWorld } from '@/core/zones'
import { presetFrames } from '@/services/rendering/preset-frames'

const WIDTH = 960
const HEIGHT = 500
const GLOBAL_MARGIN = 16
const REGIONAL_MARGIN = 56
const GLOBAL_LON_THRESHOLD = 90
const GLOBAL_LAT_THRESHOLD = 60

interface GroupedBounds {
  codes: string[]
  bounds: GeoBounds
}

function boundsKey([[west, south], [east, north]]: GeoBounds): string {
  return `${Math.round(west * 10)},${Math.round(south * 10)},${Math.round(east * 10)},${Math.round(north * 10)}`
}

export function renderGlobeFootprint(
  config: CompositeProjectionConfig,
  worldCountries: GeoJSON.FeatureCollection,
  labels: ReadonlyMap<string, string>,
): GlobeFootprintScene {
  const activeCodes = new Set(
    presetFrames(config)
      .filter(({ extent }) => hasNonEmptyExtent(clampExtent(extent, config.canvasDimensions)))
      .map(({ code }) => code),
  )

  const grouped = new Map<string, GroupedBounds>()
  for (const territory of config.territories) {
    if (!activeCodes.has(territory.code) || !territory.bounds || coversWorld(territory.bounds)) {
      continue
    }
    const key = boundsKey(territory.bounds)
    const existing = grouped.get(key)
    if (existing) {
      existing.codes.push(territory.code)
    }
    else {
      grouped.set(key, { codes: [territory.code], bounds: territory.bounds })
    }
  }

  const entries = [...grouped.values()]
  const boxesBounds = entries.map(({ bounds }) => bounds)
  const { center, span } = longitudeSpan(boxesBounds)
  const latitudes = boxesBounds.flatMap(([[, south], [, north]]) => [south, north])
  const latSpan = latitudes.length > 0 ? Math.max(...latitudes) - Math.min(...latitudes) : 0
  const isGlobal = entries.length === 0 || span > GLOBAL_LON_THRESHOLD || latSpan > GLOBAL_LAT_THRESHOLD

  const outlines = entries.map(entry => ({
    ...entry,
    outline: boxOutline(entry.bounds),
  }))

  const projection = isGlobal
    ? geoNaturalEarth1().fitExtent(
        [[GLOBAL_MARGIN, GLOBAL_MARGIN], [WIDTH - GLOBAL_MARGIN, HEIGHT - GLOBAL_MARGIN]],
        { type: 'Sphere' },
      )
    : geoMercator()
        .rotate([-center, 0])
        .fitExtent(
          [[REGIONAL_MARGIN, REGIONAL_MARGIN], [WIDTH - REGIONAL_MARGIN, HEIGHT - REGIONAL_MARGIN]],
          {
            type: 'FeatureCollection',
            features: outlines.map(({ outline }) => ({ type: 'Feature' as const, geometry: outline, properties: {} })),
          },
        )
        .clipExtent([[0, 0], [WIDTH, HEIGHT]])

  const path = geoPath(projection)
  const spherePath = isGlobal ? (path({ type: 'Sphere' }) ?? '') : ''
  const graticulePath = path(geoGraticule10()) ?? ''
  const worldPath = path(worldCountries) ?? ''
  const antimeridianPath = isGlobal ? '' : (path(ANTIMERIDIAN_LINE) ?? '')

  const boxes: GlobeFootprintBox[] = outlines.flatMap(({ codes, outline }) => {
    const outlinePath = path(outline)
    if (!outlinePath) {
      return []
    }
    const [[bx0, by0], [bx1]] = path.bounds(outline)
    const labelX = Math.max(8, Math.min(WIDTH - 8, (bx0 + bx1) / 2))
    const labelY = Math.max(14, Math.min(HEIGHT - 8, by0 - 6))
    const uniqueLabels = [...new Set(codes.map(code => labels.get(code) ?? code))]
    return [{
      codes,
      path: outlinePath,
      label: uniqueLabels.join(' / '),
      labelX,
      labelY,
    }]
  })

  return {
    width: WIDTH,
    height: HEIGHT,
    isGlobal,
    spherePath,
    graticulePath,
    worldPath,
    antimeridianPath,
    boxes,
  }
}
