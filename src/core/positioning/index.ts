export { applyPositioning } from './applicator'

export {
  completeRotate,
  convertPositioning,
  placeTerritory,
  replaceDeprecatedPositioning,
} from './converters'

export { getDisplayedCenter, getDisplayedRotate, updatePositioningAxis } from './editing'

export { cornerHitSize, edgesBeyond, frameFromRect, frameHandles, framesOfTerritories, moveOffset, nearestTerritory, rectFromCorners, rectFromFrame, rectsOverlap, resizeFrame, visiblePart } from './frame'
export type { CanvasRect, CanvasSize, CompositionBorder, EdgesBeyond, FrameExtent, FrameHandle, FrameOfTerritories, HandleIndex, TerritoryShape } from './frame'

export { subProjectionAnchor, subProjectionScale } from './placement'

export {
  getDerivedParallels,
  getPositionParameter,
  getTargetCoordinates,
  holdsLatitudeInCenter,
  isPlacedUpright,
  usesPositionParameter,
} from './rules'

export type {
  DeprecatedPositioning,
  Positioning,
  PositionParameter,
} from './types'
