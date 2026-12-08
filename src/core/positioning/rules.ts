import type { D3Center, D3Rotate, Positioning, PositioningView, PositionParameter } from './types'
import type { ProjectionFamilyType } from '@/core/projections/types'

import { geoRotation } from 'd3-geo'

const PANNING_FAMILIES: ReadonlySet<ProjectionFamilyType> = new Set<ProjectionFamilyType>([
  'CYLINDRICAL',
  'PSEUDOCYLINDRICAL',
  'AZIMUTHAL',
  'POLYHEDRAL',
])

const VIEWS: PositioningView[] = ['composite', 'global']

export function getPositionParameter(
  family: ProjectionFamilyType,
  view: PositioningView,
): PositionParameter {
  if (view === 'composite' && family === 'CYLINDRICAL')
    return 'center'
  return 'rotate'
}

export function usesPositionParameter(
  family: ProjectionFamilyType,
  parameter: PositionParameter,
): boolean {
  return VIEWS.some(view => getPositionParameter(family, view) === parameter)
}

// The center of a conic that turns the globe by its longitude alone holds the latitude of its target point
export function holdsLatitudeInCenter({ rotate }: Positioning, family: ProjectionFamilyType): boolean {
  return family === 'CONIC' && (rotate?.[1] ?? 0) === 0 && (rotate?.[2] ?? 0) === 0
}

// applyPositioning leaves the target latitude out of the rotation of a conic in the global view
export function rotatesLatitude(family: ProjectionFamilyType, view: PositioningView): boolean {
  return view === 'composite' || family !== 'CONIC'
}

export function supportsPanning(family: ProjectionFamilyType): boolean {
  return PANNING_FAMILIES.has(family)
}

export function getTargetCoordinates(positioning: Positioning): D3Center {
  const rotate = positioning.rotate ?? [0, 0, 0]
  const center = positioning.center ?? [0, 0]
  const [longitude, latitude] = geoRotation(rotate).invert(center)
  return [longitude, latitude]
}

export function getTargetRotate(positioning: Positioning): D3Rotate {
  const [longitude, latitude] = getTargetCoordinates(positioning)
  return [-longitude, -latitude, positioning.rotate?.[2] ?? 0]
}

export function getDerivedParallels(positioning: Positioning): [number, number] | undefined {
  const latitude = getTargetCoordinates(positioning)[1]
  if (latitude === 0)
    return undefined
  return [latitude - 2, latitude + 2]
}
