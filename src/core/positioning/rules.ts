import type { D3Center, Positioning, PositionParameter } from './types'
import type { ProjectionDefinition, ProjectionFamilyType } from '@/core/projections/types'

import { geoRotation } from 'd3-geo'

// The families whose parameters place a territory on the globe, by the parameter that holds the place. A file written for d3 gives a
// cylindrical projection both center and rotate, and the loader applies both (placeCylindrical of @atlas-composer/projection-core)
const POSITION_PARAMETER_FAMILIES: Record<PositionParameter, readonly ProjectionFamilyType[]> = {
  center: ['CYLINDRICAL'],
  rotate: ['CYLINDRICAL', 'PSEUDOCYLINDRICAL', 'CONIC', 'AZIMUTHAL'],
}

// The parameter that the controls of a territory edit to place it
export function getPositionParameter(family: ProjectionFamilyType): PositionParameter {
  return family === 'CYLINDRICAL' ? 'center' : 'rotate'
}

// The projections that the editor places on an upright globe, with the longitude of the target point in rotate and its latitude in center:
// this longitude is the central meridian of a transverse mercator, and the parallels of a conic are those of the globe
export function isPlacedUpright({ id, family }: Pick<ProjectionDefinition, 'id' | 'family'>): boolean {
  return family === 'CONIC' || id === 'transverse-mercator'
}

export function usesPositionParameter(
  family: ProjectionFamilyType,
  parameter: PositionParameter,
): boolean {
  return POSITION_PARAMETER_FAMILIES[parameter].includes(family)
}

// The center of a conic that turns the globe by its longitude alone holds the latitude of its target point
export function holdsLatitudeInCenter({ rotate }: Positioning, family: ProjectionFamilyType): boolean {
  return family === 'CONIC' && (rotate?.[1] ?? 0) === 0 && (rotate?.[2] ?? 0) === 0
}

export function getTargetCoordinates(positioning: Positioning): D3Center {
  const rotate = positioning.rotate ?? [0, 0, 0]
  const center = positioning.center ?? [0, 0]
  const [longitude, latitude] = geoRotation(rotate).invert(center)
  return [longitude, latitude]
}

export function getDerivedParallels(positioning: Positioning): [number, number] | undefined {
  const latitude = getTargetCoordinates(positioning)[1]
  if (latitude === 0)
    return undefined
  return [latitude - 2, latitude + 2]
}
