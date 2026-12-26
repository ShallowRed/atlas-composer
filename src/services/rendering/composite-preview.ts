import type { CompositeProjectionConfig } from '@atlas-composer/specification'
import type { CompositePreviewFrame, CompositePreviewScene, Extent } from '@/core/frames'
import type { CanvasRect } from '@/core/positioning'
import { geoPath } from 'd3-geo'
import { ANTIMERIDIAN_LINE, assignContoursToFrames, groupSharedFrames } from '@/core/frames'
import { parameterRegistry } from '@/core/parameters'
import { rectFromCorners, rectsOverlap } from '@/core/positioning'
import { GraticuleService } from '@/services/rendering/graticule-service'
import { presetFrames } from '@/services/rendering/preset-frames'

type ContourFeature = GeoJSON.Feature<GeoJSON.Geometry, { code: string, claimed?: boolean }>

const LABEL_INSET_X = 6
const LABEL_TOP_OFFSET = 13
const LABEL_BOTTOM_OFFSET = 18
const LABEL_PROBE_WIDTH = 150
const LABEL_PROBE_HEIGHT = 28

// Places the frame label in the first corner not covered by a later inset frame
function placeFrameLabel([[x0, y0], [x1, y1]]: Extent, overlays: readonly CanvasRect[]): { labelX: number, labelY: number, labelAnchor: 'start' | 'end' } {
  const probeW = Math.min(LABEL_PROBE_WIDTH, Math.max(24, x1 - x0 - LABEL_INSET_X))
  const probeH = Math.min(LABEL_PROBE_HEIGHT, Math.max(16, y1 - y0))
  const candidates: Array<{ labelX: number, labelY: number, labelAnchor: 'start' | 'end', box: CanvasRect }> = [
    { labelX: x0 + LABEL_INSET_X, labelY: y0 + LABEL_TOP_OFFSET, labelAnchor: 'start', box: { left: x0, top: y0, right: x0 + probeW, bottom: y0 + probeH } },
    { labelX: x1 - LABEL_INSET_X, labelY: y0 + LABEL_TOP_OFFSET, labelAnchor: 'end', box: { left: x1 - probeW, top: y0, right: x1, bottom: y0 + probeH } },
    { labelX: x1 - LABEL_INSET_X, labelY: y1 - LABEL_BOTTOM_OFFSET, labelAnchor: 'end', box: { left: x1 - probeW, top: y1 - probeH, right: x1, bottom: y1 } },
    { labelX: x0 + LABEL_INSET_X, labelY: y1 - LABEL_BOTTOM_OFFSET, labelAnchor: 'start', box: { left: x0, top: y1 - probeH, right: x0 + probeW, bottom: y1 } },
  ]
  const clear = candidates.find(({ box }) => !overlays.some(overlay => rectsOverlap(box, overlay))) ?? candidates[0]!
  return { labelX: clear.labelX, labelY: clear.labelY, labelAnchor: clear.labelAnchor }
}

export function renderCompositePreview(
  config: CompositeProjectionConfig,
  territories: GeoJSON.FeatureCollection<GeoJSON.Geometry, ContourFeature['properties']>,
  labels: ReadonlyMap<string, string>,
  projectionLabels: ReadonlyMap<string, string>,
): CompositePreviewScene {
  const { width, height } = config.canvasDimensions
  const groups = groupSharedFrames(config, presetFrames(config))

  const featuresByFrame = new Map<string, ContourFeature[]>()
  for (const { feature, frameCode } of assignContoursToFrames(territories.features, config)) {
    const bucket = featuresByFrame.get(frameCode)
    if (bucket) {
      bucket.push(feature)
    }
    else {
      featuresByFrame.set(frameCode, [feature])
    }
  }

  const defaultScaleMultiplier = parameterRegistry.getDefaultValue('scaleMultiplier')
  const graticuleByLevel = new Map<number, GeoJSON.MultiLineString>()

  const frames: CompositePreviewFrame[] = groups.map((group, index) => {
    const [[x0, y0], [x1, y1]] = group.extent
    const primary = group.territories[0]!
    const scaleMultiplier = primary.projection.parameters.scaleMultiplier ?? defaultScaleMultiplier
    const level = GraticuleService.calculateLevel(config.referenceScale * scaleMultiplier)

    let graticuleGeometry = graticuleByLevel.get(level.level)
    if (!graticuleGeometry) {
      graticuleGeometry = GraticuleService.generateGeometry(level)
      graticuleByLevel.set(level.level, graticuleGeometry)
    }

    // A preset can place the edge of a frame outside the canvas, and the svg of a map shows its overflow
    group.projection.clipExtent?.(group.extent)
    const path = geoPath(group.projection)
    const graticulePath = path(graticuleGeometry) ?? ''
    const contours = group.codes.flatMap(code => featuresByFrame.get(code) ?? [])
    const pathOf = (features: readonly ContourFeature[]) => features.map(feature => path(feature) ?? '').join('')
    const contoursPath = pathOf(contours.filter(({ properties }) => !properties.claimed))
    const claimedPath = pathOf(contours.filter(({ properties }) => properties.claimed))
    const antimeridianPath = path(ANTIMERIDIAN_LINE) ?? ''

    const title = group.codes.map(code => labels.get(code) ?? code).join(' / ')
    const projectionName = projectionLabels.get(primary.projection.id) ?? primary.projection.id
    const subtitle = `${projectionName} · ×${Number(scaleMultiplier.toFixed(2))}`
    const laterRects = groups.slice(index + 1).map(later => rectFromCorners(later.extent))
    const { labelX, labelY, labelAnchor } = placeFrameLabel(group.extent, laterRects)

    return {
      codes: group.codes,
      x: x0,
      y: y0,
      width: x1 - x0,
      height: y1 - y0,
      graticulePath,
      contoursPath,
      claimedPath,
      antimeridianPath,
      title,
      subtitle,
      labelX,
      labelY,
      labelAnchor,
    }
  })

  return { width, height, frames }
}
