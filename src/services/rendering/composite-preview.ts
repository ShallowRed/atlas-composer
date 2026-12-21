import type { CompositeProjectionConfig } from '@atlas-composer/specification'
import type { CompositePreviewFrame, CompositePreviewScene } from '@/core/frames'
import { geoPath } from 'd3-geo'
import { ANTIMERIDIAN_LINE, assignContoursToFrames, groupSharedFrames } from '@/core/frames'
import { parameterRegistry } from '@/core/parameters'
import { GraticuleService } from '@/services/rendering/graticule-service'
import { presetFrames } from '@/services/rendering/preset-frames'

type ContourFeature = GeoJSON.Feature<GeoJSON.Geometry, { code: string }>

export function renderCompositePreview(
  config: CompositeProjectionConfig,
  territories: GeoJSON.FeatureCollection<GeoJSON.Geometry, { code: string }>,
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

  const frames: CompositePreviewFrame[] = groups.map((group) => {
    const [[x0, y0], [x1, y1]] = group.extent
    const primary = group.territories[0]!
    const scaleMultiplier = primary.projection.parameters.scaleMultiplier ?? defaultScaleMultiplier
    const level = GraticuleService.calculateLevel(config.referenceScale * scaleMultiplier)

    let graticuleGeometry = graticuleByLevel.get(level.level)
    if (!graticuleGeometry) {
      graticuleGeometry = GraticuleService.generateGeometry(level)
      graticuleByLevel.set(level.level, graticuleGeometry)
    }

    const path = geoPath(group.projection)
    const graticulePath = path(graticuleGeometry) ?? ''
    const contoursPath = group.codes
      .flatMap(code => featuresByFrame.get(code) ?? [])
      .map(feature => path(feature))
      .filter((d): d is string => Boolean(d))
      .join('')
    const antimeridianPath = path(ANTIMERIDIAN_LINE) ?? ''

    const title = group.codes.map(code => labels.get(code) ?? code).join(' / ')
    const projectionName = projectionLabels.get(primary.projection.id) ?? primary.projection.id
    const subtitle = `${projectionName} · ×${Number(scaleMultiplier.toFixed(2))}`

    return {
      codes: group.codes,
      x: x0,
      y: y0,
      width: x1 - x0,
      height: y1 - y0,
      graticulePath,
      contoursPath,
      antimeridianPath,
      title,
      subtitle,
    }
  })

  return { width, height, frames }
}
