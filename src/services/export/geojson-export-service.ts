import type { CompositeProjectionConfig } from '@atlas-composer/specification'
import type { GeoJsonExport } from '@/types/geojson-export'
import { composeTerritories } from '@atlas-composer/cli/compose'
import { OUTLINE_ATTRIBUTION } from '@/core/view'
import { projectionLoader } from '@/services/rendering/preset-frames'
import { exportFileName } from '@/utils/download'

type TerritoryFeatures = Parameters<typeof composeTerritories>[2]['features']

// RFC 7946 lets the root of a file hold other members (section 6.1): this one tells its sources and what its coordinates are
export function exportTerritories(config: CompositeProjectionConfig, features: readonly GeoJSON.Feature[]): GeoJsonExport {
  const { collection: { type, features: placed }, coordinateSpace, mainFrame } = composeTerritories(
    projectionLoader(),
    config,
    { features: features as TerritoryFeatures },
    { coordinateSpace: 'main-frame' },
  )
  return {
    content: JSON.stringify({ type, attribution: OUTLINE_ATTRIBUTION, coordinateSpace, mainFrame, features: placed }),
    fileName: exportFileName(config.metadata.atlasId, 'geojson'),
    coordinateSpace,
  }
}
