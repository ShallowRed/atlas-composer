import type { CompositeProjectionConfig } from '@atlas-composer/specification'
import type { GeoStreamWrapper } from 'd3-geo'
import type { Extent, ProjectionFrame } from '@/core/frames'
import { ProjectionLoader } from '@atlas-composer/projection-loader'
import { d3ProjectionFactories } from '@atlas-composer/projection-loader/helpers'
import { clampExtent, hasNonEmptyExtent } from '@/core/frames'

// The published loader with the d3 projections, as a reuser of a preset builds it
export function projectionLoader(): ProjectionLoader {
  const loader = new ProjectionLoader()
  loader.registerAll(d3ProjectionFactories)
  return loader
}

// The sub-projections of a preset through the published loader, each with the rectangle of the canvas that it draws
export function presetFrames(config: CompositeProjectionConfig): ProjectionFrame[] {
  const { width, height } = config.canvasDimensions
  const subProjections = projectionLoader().createSubProjections(config, { scale: config.referenceScale, translate: [width / 2, height / 2] })
  return [...subProjections].map(([code, projection]) => ({
    code,
    projection,
    extent: (projection.clipExtent?.() ?? [[0, 0], [width, height]]) as Extent,
  }))
}

// Fresh unclipped sub-projections for frames whose clamped canvas rectangle is non-empty
export function unclippedPresetProjections(config: CompositeProjectionConfig): Map<string, GeoStreamWrapper> {
  const { width, height } = config.canvasDimensions
  const subProjections = projectionLoader().createSubProjections(config, { scale: config.referenceScale, translate: [width / 2, height / 2] })
  const unclipped = new Map<string, GeoStreamWrapper>()

  for (const [code, projection] of subProjections) {
    const extent = (projection.clipExtent?.() ?? [[0, 0], [width, height]]) as Extent
    if (!hasNonEmptyExtent(clampExtent(extent, config.canvasDimensions))) {
      continue
    }
    projection.clipExtent?.(null)
    unclipped.set(code, projection)
  }

  return unclipped
}
