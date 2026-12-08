import type { D3Rotate, Positioning, PositioningView, PositionParameter } from './types'

import { geoRotation } from 'd3-geo'
import { completeRotate } from './converters'
import { getTargetCoordinates, getTargetRotate } from './rules'

// A roll set back to 0 gives back the center that it moved, without the floating-point noise nor the sign of a zero
function withoutNoise(degrees: number): number {
  return Math.round(degrees * 1e9) / 1e9 + 0
}

// The global view turns the globe to the target point, whichever parameter holds it
export function getDisplayedRotate(positioning: Positioning, view: PositioningView): D3Rotate {
  return view === 'global' ? getTargetRotate(positioning) : completeRotate(positioning.rotate)
}

// The global view holds the positioning in rotate alone; the composite view keeps the other parameter, except for a roll, which moves the center
// so that the map turns around the same target point
export function updatePositioningAxis(
  positioning: Positioning,
  view: PositioningView,
  parameter: PositionParameter,
  axis: number,
  value: number,
): Positioning {
  if (view === 'global') {
    const rotate = getDisplayedRotate(positioning, view)
    rotate[axis] = value
    return { rotate, center: undefined }
  }

  const updated = parameter === 'rotate' ? getDisplayedRotate(positioning, view) : getDisplayedCenter(positioning)
  updated[axis] = value
  if (parameter === 'rotate' && axis === 2 && positioning.center?.some(coordinate => coordinate !== 0)) {
    const rotate = updated as D3Rotate
    const [longitude, latitude] = geoRotation(rotate)(getTargetCoordinates(positioning))
    return { rotate, center: value === 0 ? [withoutNoise(longitude), withoutNoise(latitude)] : [longitude, latitude] }
  }
  return { rotate: positioning.rotate, center: positioning.center, [parameter]: updated }
}

export function getDisplayedCenter(positioning: Positioning): [number, number] {
  const [longitude = 0, latitude = 0] = positioning.center ?? []
  return [longitude, latitude]
}
