---
'@atlas-composer/projection-loader': minor
---

Add `getCompositionBorders()`, `getFrames()`, `projectAll(coordinates)` and `locatePixel(point)` to `CompositeProjectionLike`, make `options` optional in `ProjectionLoader.createSubProjections` (defaulting to `referenceScale` and the center of `canvasDimensions`), and export `CompositeFrame`, `ProjectedPoint`, `LocatedPixel` and `GeoBounds`. The size limit of the main bundle goes from 9 KB to 10 KB, because the new methods and drawing-order helpers add 0.86 KB gzipped (9.76 KB in all).
