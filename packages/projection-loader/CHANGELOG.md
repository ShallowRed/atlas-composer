# @atlas-composer/projection-loader

## 4.2.0

### Minor Changes

- [#293](https://github.com/ShallowRed/atlas-composer/pull/293) [`bd40142`](https://github.com/ShallowRed/atlas-composer/commit/bd40142e59a2ac956ff2a7fe6771f0feeb2960cd) Thanks [@ShallowRed](https://github.com/ShallowRed)! - Add `getCompositionBorders()`, `getFrames()`, `projectAll(coordinates)` and `locatePixel(point)` to `CompositeProjectionLike`, make `options` optional in `ProjectionLoader.createSubProjections` (defaulting to `referenceScale` and the center of `canvasDimensions`), and export `CompositeFrame`, `ProjectedPoint`, `LocatedPixel` and `GeoBounds`. The size limit of the main bundle goes from 9 KB to 10 KB, because the new methods and drawing-order helpers add 0.86 KB gzipped (9.76 KB in all).

### Patch Changes

- [#293](https://github.com/ShallowRed/atlas-composer/pull/293) [`bd40142`](https://github.com/ShallowRed/atlas-composer/commit/bd40142e59a2ac956ff2a7fe6771f0feeb2960cd) Thanks [@ShallowRed](https://github.com/ShallowRed)! - `invertWithBoundsValidation` rejects non-finite coordinates, latitudes beyond 90 degrees and off-globe pixels whose forward projection diverges by more than 0.5 pixel (such as corners outside `orthographic`, `natural-earth`, `equal-earth`, `azimuthal-equal-area`, `conic-equal-area` or wrapped `mercator` copies).

## 4.1.1

### Patch Changes

- [#268](https://github.com/ShallowRed/atlas-composer/pull/268) [`0a609bc`](https://github.com/ShallowRed/atlas-composer/commit/0a609bcf4c91ce4992a7866c851555e535b80af2) Thanks [@ShallowRed](https://github.com/ShallowRed)! - `atlas-composer compose` writes a territory once more in each inset that shows a part of it: a zone whose bounds lie within those of another entry. The `frame` property tells the features apart. `@atlas-composer/specification` exports `isInsetOf`, `insetsShowing`, `containsBox` and `boxRects`. The README of the loader says how to place a point of an inset on the main map.

## 4.1.0

### Minor Changes

- [#258](https://github.com/ShallowRed/atlas-composer/pull/258) [`9c08335`](https://github.com/ShallowRed/atlas-composer/commit/9c083355d9cb3b379cb2e0077c6d08b78bba0ffc) Thanks [@ShallowRed](https://github.com/ShallowRed)! - Format 1.3 adds the optional field `editor.borders`, whose value `un-maps` asks the free world for the countries as the maps of the United Nations attach them. Loaders ignore it, and older versions reject a file that contains it. `atlas-composer compose` draws the countries by de facto control and says so on the standard error for such a file.

## 4.0.0

### Major Changes

- [#242](https://github.com/ShallowRed/atlas-composer/pull/242) [`eb60482`](https://github.com/ShallowRed/atlas-composer/commit/eb604822dc4f10baefc951ee502a71c0ed2449af) Thanks [@ShallowRed](https://github.com/ShallowRed)! - `load`, `loadFromJSON`, `createSubProjections`, `describeComposite` and `validateConfig` refuse a configuration whose canvas has a side longer than 10,000 pixels.

## 3.6.0

### Minor Changes

- [#214](https://github.com/ShallowRed/atlas-composer/pull/214) [`0cfd52d`](https://github.com/ShallowRed/atlas-composer/commit/0cfd52df947b5ea9cf52465c25b143f54adc6d18) Thanks [@ShallowRed](https://github.com/ShallowRed)! - The loader validates with `@atlas-composer/specification` 4.1.0 and accepts a format 1.2 file with an `editor` field, which it ignores, as `describeComposite` does. A loader older than 3.6.0 rejects a file that contains `editor`. The size limit of the main bundle goes from 8 KB to 9 KB, because the validator of the `editor` field adds 1.48 KB gzipped (8.78 KB in all).

## 3.5.1

### Patch Changes

- 1acbf52: `invertWithBoundsValidation` inverts a pixel of a frame that several sub-projections share in the one whose bounds contain its inverse, trying them from the last drawn to the first. In the `france-proportional` preset, where Saint-Martin and Saint-Barthélemy share a frame, `invert` returns the coordinates of a point of Saint-Martin. A pixel of a frame drawn over another frame is inverted in the topmost frame alone.

## 3.5.0

### Minor Changes

- a8073c0: Read the bounds of a territory whose `minLon` exceeds `maxLon` as crossing the antimeridian, as `geoBounds` of d3-geo writes them: `isPointInBounds` reads such bounds as holding the longitudes from `minLon` to 180 and from −180 to `maxLon`, so that the composite projection and its inverse place the points of such a territory on both sides of the antimeridian. The specification describes these bounds. projection-loader 3.5.0 is the first version that reads them; an earlier loader reads them as empty and returns `null` for the points of the territory.
- eb5a7a8: Place a `mercator` or an `equirectangular` of a composite by its `center: [λ, φ]` with its cut on the meridian λ + 180, opposite its center, when its `rotate` is missing or has all its values at zero, and it has no `clipAngle`: `placeCylindrical` of `@atlas-composer/projection-core` gives `rotate([-λ, 0, 0])` and `center([0, φ])`, and the loader applies them. Each point keeps its image on the side of the center, and a point beyond the cut moves by a turn of the world, so that a territory whose bounds cross the antimeridian is drawn in one piece. For these territories, the PROJ pipeline of `describeComposite` and of `atlas-composer describe` becomes `+proj=merc +lon_0=λ`.
  
  projection-loader draws a file exported before this version differently in two cases, both for a `mercator` or an `equirectangular` placed by its center. Without `pixelClipExtent`, with bounds that reach more than 180° from λ on one side, the frame drawn from the corners of the bounds is inverted and the territory is left out. With a `pixelClipExtent`, the part of a geometry beyond the meridian λ + 180 moves by a turn of the world. The Aleutian Islands of an export from atlas-composer, with their former bounds `[[-178.19, 51.37], [179.78, 63.73]]`, are such a case: to draw them in one piece, write their bounds across the antimeridian, `[[172.49, 51.37], [-159.36, 63.73]]`, in the file.

### Patch Changes

- f52f9f1: The inverse of a composite projection takes the pixel in the last sub-projection whose clip extent contains it, the one drawn at that pixel, and returns its inverse when the bounds of its territory contain it, or `null`. A sub-projection without clip extent contains every pixel. `inExtent(extent, point)` of `@atlas-composer/projection-core` tells whether a clip extent contains a pixel.

## 3.4.0

### Minor Changes

- 49f9750: `clipAngle` of `ProjectionLike` reads and sets `number | null`, as a d3 projection does, so that TypeScript 6 accepts a d3 projection as a `ProjectionLike`. An object written by hand that implements `ProjectionLike` declares the parameter of `clipAngle` as `number | null`.
- 49f9750: The `index` and `neutral` entries export `CompositeProjectionConfig`, and the `neutral` entry exports `NeutralComposite`: their declarations use these types.

## 3.3.0

### Minor Changes

- 594a293: `ProjectionLike` extends the `ProjectionLike` of `@atlas-composer/projection-core`, with the `fit` methods of d3: a projection factory returns a projection with `stream`, `scale` and `translate`, which the composite already called. A setter of a projection returns the `ProjectionLike` of `@atlas-composer/projection-core`, without the `fit` methods. `StreamLike` re-exports the type of `@atlas-composer/projection-core`.

## 3.2.0

### Minor Changes

- 61c0ec6: Add `describeComposite(config)`, exported by `@atlas-composer/projection-loader/neutral`, which describes each territory of a composite configuration by a PROJ pipeline, from longitudes and latitudes in degrees to the pixels of the canvas, and by the ring of its frame.
- 2ba4f8c: Add `ProjectionLoader.createSubProjections(config, { scale, translate })`, which validates a composite configuration and returns a `Map` from the code of each territory to its sub-projection, with its clipping.

## 3.1.0

### Minor Changes

- b74a0d3: `applyRenderingParameters` of `@atlas-composer/projection-core` applies `clipAngle`, `precision` and the clip extent of a sub-projection.

  A territory without `pixelClipExtent` is clipped at its `bounds`, in the loader as in the application. A territory with neither is not clipped. The format stays 1.1, so a file 1.1 without `pixelClipExtent` is drawn differently by this version of the loader and by the previous ones.

## 3.0.0

### Major Changes

- d47a8f2: `load` and `loadFromJSON` validate the configuration against the schema of `@atlas-composer/specification` 2.0, and throw a `ConfigValidationError` for every configuration that the schema refuses. Its `errors` property lists the `path`, `message` and `code` of each error. The assertion `validateConfig` of the loader 2 is removed: the package exports `validateConfig` of the specification, which returns `{ valid, errors, warnings }` without throwing, and the types `ValidationError` and `ValidationResult`.

  The loader applies the d3 parameters of the configuration as given. It reads neither `focusLongitude`, `focusLatitude` nor `family`, and it ignores `scale`, `distance` and `tilt`. A territory without `bounds` is loaded, and the composite projection returns `null` for its points.

  An alias of the projection catalog takes the factory registered under it, else the factory of its identifier: `albers` is built by `geoConicEqualArea`, and `natural-earth-1` is an alias of `natural-earth`. The keys of `d3ProjectionFactories` are the identifiers of the catalog: the key `albers` is removed, and the key `natural-earth-1` is renamed `natural-earth`. The `./helpers` entry keeps its exports `albers`, created by `geoAlbers`, and `naturalEarth1`. To build `albers` with `geoAlbers`, as the loader 2 did:

  ```typescript
  import { albers } from "@atlas-composer/projection-loader/helpers";

  loader.register("albers", albers);
  ```

## 2.1.1

### Patch Changes

- f030439: The type declarations include the types of `@atlas-composer/specification`, so a project that installs the loader alone compiles with `skipLibCheck: false`. `naturalEarth1` comes from `d3-geo`, and the `d3-geo-projection` peer dependency is removed. `load()` accepts every configuration version of major 1.

## 2.1.0

### Minor Changes

- `loader.load()` returns a `CompositeProjectionLike`: `scale()` and `translate()` set after loading recompute every territory projection, and `fitSize()` and `fitExtent()`, which Observable Plot calls, fit the projection to a new size.
- A territory without `pixelClipExtent` has no clip extent; 2.0 clipped a territory with bounds to a square that extends 10% of the scale on each side of its translate.
- A territory without `scaleMultiplier` takes the reference scale; 2.0 kept the default scale of its d3 projection.

## 2.0.1

### Patch Changes

- 8ee3030: Add third-party license attribution for d3-geo and d3-composite-projections

  - Add NOTICES.md files to both packages with proper ISC and BSD-3-Clause license attribution
  - Add JSDoc comments attributing stream multiplexer and composite builder to d3-geo
  - Include NOTICES.md in published npm package files
  - Update README files with acknowledgments section

## 2.0.0

### Major Changes

- 2a986b9: **BREAKING CHANGES:**

  - Removed all example files from `packages/projection-loader/examples/` (13 files removed)
  - Removed `name` and `names` properties from projection loader - i18n concerns are no longer handled
  - Removed deprecated type exports: `ExportedConfig`, `ProjectionParameters`, `Territory`, and `Layout` (use types from `@atlas-composer/specification` instead)
  - Removed global function exports (`registerProjection`, `loadCompositeProjection`, `clearProjections`, `getRegisteredProjections`, `isProjectionRegistered`, `unregisterProjection`, `registerProjections`, `loadFromJSON`) - use `ProjectionLoader` class instead

  **Features:**

  - Instance-based `ProjectionLoader` class with isolated projection registries
  - Cleaner API focused on projection loading and transformation

  **Changes:**

  - Replaced deprecated types with specifications from `@atlas-composer/specification`
  - Simplified interface by removing translation-related functionality
  - Renamed internal file from `standalone-projection-loader.ts` to `projection-loader.ts`
  - Updated documentation to describe current API without temporal language

  **Migration Guide:**

  1. **API changes**: Replace global function calls with `ProjectionLoader` instance:

     ```typescript
     // Before:
     import {
       registerProjection,
       loadCompositeProjection,
     } from "@atlas-composer/projection-loader";
     registerProjection("mercator", () => d3.geoMercator());
     const projection = loadCompositeProjection(config, options);

     // After:
     import { ProjectionLoader } from "@atlas-composer/projection-loader";
     const loader = new ProjectionLoader();
     loader.register("mercator", () => d3.geoMercator());
     const projection = loader.load(config, options);
     ```

  2. **Type imports**: Import configuration types from `@atlas-composer/specification`:

     - `ExportedConfig` → `CompositeProjectionConfig`
     - `Territory` → `TerritoryConfig`
     - `Layout` → `LayoutConfig`
     - Remove `ProjectionParameters` (no longer exported)

  3. **Removed properties**: The `name`/`names` properties are removed from loader output. Handle internationalization in your application code.

## 1.1.1

### Patch Changes

- Bundle projection-core inline for browser/Observable compatibility. Fixes import errors when using the package via CDN.

## 1.1.0

### Minor Changes

- Graduate to stable release with npm publishing support

### Patch Changes

- Updated dependencies
  - @atlas-composer/projection-core@1.0.1
  - @atlas-composer/specification@1.0.1
