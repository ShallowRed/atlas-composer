# @atlas-composer/projection-core

> Low-level projection and stream utilities for composite maps.

This package contains pure, zero-dependency projection and stream primitives shared by `@atlas-composer/projection-loader` and the Atlas Composer app. Application code loads exported configurations through `@atlas-composer/projection-loader`.

## Exports

- `buildCompositeProjection` and `createStreamMultiplexer` combine d3 sub-projections into a composite projection and multiplex a geo stream across them.
- `placeCylindrical` and `CENTER_PLACED_CYLINDRICAL_IDS` convert `center` and `rotate` for `mercator` and `equirectangular` sub-projections so the cut falls on the opposite meridian.
- `calculateClipExtentFromPixelOffset`, `calculateClipExtentFromBounds`, `inExtent` and `applyRenderingParameters` compute and apply `clipExtent`, `clipAngle` and `precision`.
- `isPointInBounds`, `boundsFromArray`, `boundsToArray` and `invertWithBoundsValidation` test geographic bounding boxes (including antimeridian boxes where `minLon` exceeds `maxLon`) and invert composite projection points.

## Acknowledgments

This package is derived from [d3-geo](https://github.com/d3/d3-geo) by [Mike Bostock](https://github.com/mbostock) (ISC License), with inspiration from [d3-composite-projections](https://github.com/rveciana/d3-composite-projections) by [Roger Veciana](https://github.com/rveciana). See [NOTICES.md](./NOTICES.md) for details.

## License

MIT © [ShallowRed](https://github.com/ShallowRed)
