import type { GeoProjection } from 'd3-geo'
import type { PositioningParameters } from './types'

import { placeCylindrical } from '@atlas-composer/projection-core'
import { isConicProjection } from '@/types/d3-geo-extended'

import { getDerivedParallels } from './rules'

// The id of the projection tells whether placeCylindrical moves the cut of a cylindrical projection opposite its center
export function applyPositioning(projection: GeoProjection, positioning: PositioningParameters, projectionId: string): void {
  const { center, rotate } = placeCylindrical(projectionId, positioning)
  projection.center(center ?? [0, 0])
  projection.rotate(rotate ?? [0, 0, 0])

  if (isConicProjection(projection)) {
    const parallels = positioning.parallels ?? getDerivedParallels(positioning)
    if (parallels)
      projection.parallels(parallels)
  }
}
