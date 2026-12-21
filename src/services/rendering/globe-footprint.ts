import type { CompositeProjectionConfig, GeoBounds } from '@atlas-composer/specification'
import type { GlobeFootprintBox, GlobeFootprintScene } from '@/core/frames'
import type { CanvasRect } from '@/core/positioning'
import { geoGraticule10, geoMercator, geoNaturalEarth1, geoPath } from 'd3-geo'
import { ANTIMERIDIAN_LINE, clampExtent, hasNonEmptyExtent, longitudeSpan } from '@/core/frames'
import { rectsOverlap } from '@/core/positioning'
import { boxOutline, coversWorld } from '@/core/zones'
import { presetFrames } from '@/services/rendering/preset-frames'

type LabelAnchor = GlobeFootprintBox['labelAnchor']

const WIDTH = 960
const HEIGHT = 500
const GLOBAL_MARGIN = 16
const REGIONAL_MARGIN = 56
const GLOBAL_LON_THRESHOLD = 90
const GLOBAL_LAT_THRESHOLD = 60
const CHAR_WIDTH = 5.4
const LABEL_HEIGHT = 12
const EDGE_MARGIN = 8

interface GroupedBounds {
  codes: string[]
  bounds: GeoBounds
}

function boundsKey([[west, south], [east, north]]: GeoBounds): string {
  return `${Math.round(west * 10)},${Math.round(south * 10)},${Math.round(east * 10)},${Math.round(north * 10)}`
}

// Drops a merged label when another shorter label in the same box is already its prefix
function compactGroupLabel(rawLabels: readonly string[]): string {
  const unique = [...new Set(rawLabels)]
  const filtered = unique.filter(name => !unique.some(other => other !== name && name.startsWith(`${other} (`)))
  return filtered.join(' / ')
}

function labelRect(x: number, y: number, anchor: LabelAnchor, textWidth: number): CanvasRect {
  const left = anchor === 'start' ? x : anchor === 'end' ? x - textWidth : x - textWidth / 2
  return { left: left - 2, top: y - LABEL_HEIGHT, right: left + textWidth + 2, bottom: y + 2 }
}

function insideCanvas({ left, top, right, bottom }: CanvasRect): boolean {
  return left >= EDGE_MARGIN / 2 && right <= WIDTH - EDGE_MARGIN / 2 && top >= 2 && bottom <= HEIGHT - 2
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

  const rawBoxes = outlines.flatMap(({ codes, outline }) => {
    const outlinePath = path(outline)
    if (!outlinePath) {
      return []
    }
    const [[bx0, by0], [bx1, by1]] = path.bounds(outline)
    const area = Math.max(0, (bx1 - bx0) * (by1 - by0))
    const label = compactGroupLabel(codes.map(code => labels.get(code) ?? code))
    return [{ codes, outlinePath, bx0, by0, bx1, by1, area, label }]
  })

  // Largest footprints claim label positions first so dense small-island clusters avoid overlapping text
  const placedRects: CanvasRect[] = []
  const placedByCodes = new Map<string, { labelX: number, labelY: number, labelAnchor: LabelAnchor, showLabel: boolean }>()

  for (const item of [...rawBoxes].sort((a, b) => b.area - a.area)) {
    const textWidth = item.label.length * CHAR_WIDTH
    const midX = (item.bx0 + item.bx1) / 2
    const defaultAnchor: LabelAnchor = midX - textWidth / 2 < EDGE_MARGIN
      ? 'start'
      : midX + textWidth / 2 > WIDTH - EDGE_MARGIN
        ? 'end'
        : 'middle'
    const anchoredX = defaultAnchor === 'start'
      ? Math.max(EDGE_MARGIN, item.bx0)
      : defaultAnchor === 'end'
        ? Math.min(WIDTH - EDGE_MARGIN, item.bx1)
        : midX

    const candidates: Array<{ labelX: number, labelY: number, labelAnchor: LabelAnchor }> = [
      { labelX: anchoredX, labelY: item.by0 - 6, labelAnchor: defaultAnchor },
      { labelX: anchoredX, labelY: item.by1 + 13, labelAnchor: defaultAnchor },
      { labelX: item.bx1 + 6, labelY: (item.by0 + item.by1) / 2 + 4, labelAnchor: 'start' },
      { labelX: item.bx0 - 6, labelY: (item.by0 + item.by1) / 2 + 4, labelAnchor: 'end' },
    ]

    const chosen = candidates.find((candidate) => {
      const rect = labelRect(candidate.labelX, candidate.labelY, candidate.labelAnchor, textWidth)
      return insideCanvas(rect) && !placedRects.some(other => rectsOverlap(rect, other))
    })

    const key = item.codes.join(',')
    if (chosen) {
      placedRects.push(labelRect(chosen.labelX, chosen.labelY, chosen.labelAnchor, textWidth))
      placedByCodes.set(key, { ...chosen, showLabel: true })
    }
    else {
      placedByCodes.set(key, {
        labelX: anchoredX,
        labelY: Math.max(14, Math.min(HEIGHT - 8, item.by0 - 6)),
        labelAnchor: defaultAnchor,
        showLabel: false,
      })
    }
  }

  const boxes: GlobeFootprintBox[] = rawBoxes.map((item) => {
    const placement = placedByCodes.get(item.codes.join(','))!
    return {
      codes: item.codes,
      path: item.outlinePath,
      label: item.label,
      ...placement,
    }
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
