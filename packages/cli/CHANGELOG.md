# @atlas-composer/cli

## 0.6.1

### Patch Changes

- [#290](https://github.com/ShallowRed/atlas-composer/pull/290) [`fe25417`](https://github.com/ShallowRed/atlas-composer/commit/fe25417a46817afd6e74b96a61154a5828e0357d) Thanks [@ShallowRed](https://github.com/ShallowRed)! - Describe in the README that `compose` puts each territory in its frame of the canvas.
- Updated dependencies [[`fe25417`](https://github.com/ShallowRed/atlas-composer/commit/fe25417a46817afd6e74b96a61154a5828e0357d)]:
  - @atlas-composer/preset-library@4.6.1

## 0.6.0

### Minor Changes

- [#268](https://github.com/ShallowRed/atlas-composer/pull/268) [`0a609bc`](https://github.com/ShallowRed/atlas-composer/commit/0a609bcf4c91ce4992a7866c851555e535b80af2) Thanks [@ShallowRed](https://github.com/ShallowRed)! - `atlas-composer compose` writes a territory once more in each inset that shows a part of it: a zone whose bounds lie within those of another entry. The `frame` property tells the features apart. `@atlas-composer/specification` exports `isInsetOf`, `insetsShowing`, `containsBox` and `boxRects`. The README of the loader says how to place a point of an inset on the main map.

### Patch Changes

- Updated dependencies [[`070436a`](https://github.com/ShallowRed/atlas-composer/commit/070436aaa0e902c4edd72cb385718ae1892aab76), [`070436a`](https://github.com/ShallowRed/atlas-composer/commit/070436aaa0e902c4edd72cb385718ae1892aab76), [`070436a`](https://github.com/ShallowRed/atlas-composer/commit/070436aaa0e902c4edd72cb385718ae1892aab76), [`45565c4`](https://github.com/ShallowRed/atlas-composer/commit/45565c418339b8f2678bfa2171fca9a1278994c6), [`0a609bc`](https://github.com/ShallowRed/atlas-composer/commit/0a609bcf4c91ce4992a7866c851555e535b80af2)]:
  - @atlas-composer/preset-library@4.5.0
  - @atlas-composer/projection-loader@4.1.1

## 0.5.5

### Patch Changes

- [#266](https://github.com/ShallowRed/atlas-composer/pull/266) [`b22194c`](https://github.com/ShallowRed/atlas-composer/commit/b22194cca85bb805025500ac3c0b875b114d8fe0) Thanks [@ShallowRed](https://github.com/ShallowRed)! - At `110m`, `buildTerritories` leaves out the territories that Natural Earth does not draw, such as Malta or Réunion, and lists them in `emptyTerritories`. It threw an error for the atlases that hold such territories, and `atlas-composer territories <atlas> --resolution 110m` failed.
- Updated dependencies [[`b22194c`](https://github.com/ShallowRed/atlas-composer/commit/b22194cca85bb805025500ac3c0b875b114d8fe0), [`b22194c`](https://github.com/ShallowRed/atlas-composer/commit/b22194cca85bb805025500ac3c0b875b114d8fe0), [`b22194c`](https://github.com/ShallowRed/atlas-composer/commit/b22194cca85bb805025500ac3c0b875b114d8fe0), [`412e9e7`](https://github.com/ShallowRed/atlas-composer/commit/412e9e7f31a35fcb91487338e0406b27f8da4e83)]:
  - @atlas-composer/preset-library@4.4.1

## 0.5.4

### Patch Changes

- [#258](https://github.com/ShallowRed/atlas-composer/pull/258) [`9c08335`](https://github.com/ShallowRed/atlas-composer/commit/9c083355d9cb3b379cb2e0077c6d08b78bba0ffc) Thanks [@ShallowRed](https://github.com/ShallowRed)! - Format 1.3 adds the optional field `editor.borders`, whose value `un-maps` asks the free world for the countries as the maps of the United Nations attach them. Loaders ignore it, and older versions reject a file that contains it. `atlas-composer compose` draws the countries by de facto control and says so on the standard error for such a file.
- Updated dependencies [[`9c08335`](https://github.com/ShallowRed/atlas-composer/commit/9c083355d9cb3b379cb2e0077c6d08b78bba0ffc)]:
  - @atlas-composer/projection-loader@4.1.0

## 0.5.3

### Patch Changes

- [#256](https://github.com/ShallowRed/atlas-composer/pull/256) [`d77ef5f`](https://github.com/ShallowRed/atlas-composer/commit/d77ef5ffe66a172dddc143ed9882f3b1e0418ca0) Thanks [@ShallowRed](https://github.com/ShallowRed)! - The atlas `world` draws the areas of `world-atlas` that have no ID, with their name as `id` and `WD-<name>` as code: Kosovo, Somaliland, Northern Cyprus, the Siachen Glacier and the Indian Ocean Territories at 50m. The atlas `europe` gains Northern Cyprus (`CY-N`), which its two presets draw in the frame of the continent and which their notes name. A source of features by code needs a feature with the code `CY-N` for this atlas.
- Updated dependencies [[`41353e3`](https://github.com/ShallowRed/atlas-composer/commit/41353e336986a2c22ab37ae37e1c1acb61e3045a), [`d77ef5f`](https://github.com/ShallowRed/atlas-composer/commit/d77ef5ffe66a172dddc143ed9882f3b1e0418ca0)]:
  - @atlas-composer/preset-library@4.4.0

## 0.5.2

### Patch Changes

- [#246](https://github.com/ShallowRed/atlas-composer/pull/246) [`7d8f591`](https://github.com/ShallowRed/atlas-composer/commit/7d8f591d9bee71125a902a20d13ad2a51a40c782) Thanks [@ShallowRed](https://github.com/ShallowRed)! - `compose` names on stderr the territories without polygon at the chosen resolution only when the composition places them.
- Updated dependencies [[`7d8f591`](https://github.com/ShallowRed/atlas-composer/commit/7d8f591d9bee71125a902a20d13ad2a51a40c782), [`7d8f591`](https://github.com/ShallowRed/atlas-composer/commit/7d8f591d9bee71125a902a20d13ad2a51a40c782), [`429a280`](https://github.com/ShallowRed/atlas-composer/commit/429a2801a50849efe96710cf3c99eeef9487bb88), [`7d8f591`](https://github.com/ShallowRed/atlas-composer/commit/7d8f591d9bee71125a902a20d13ad2a51a40c782), [`7d8f591`](https://github.com/ShallowRed/atlas-composer/commit/7d8f591d9bee71125a902a20d13ad2a51a40c782)]:
  - @atlas-composer/preset-library@4.2.0

## 0.5.1

### Patch Changes

- Updated dependencies [[`eb60482`](https://github.com/ShallowRed/atlas-composer/commit/eb604822dc4f10baefc951ee502a71c0ed2449af)]:
  - @atlas-composer/projection-loader@4.0.0

## 0.5.0

### Minor Changes

- [#237](https://github.com/ShallowRed/atlas-composer/pull/237) [`803de36`](https://github.com/ShallowRed/atlas-composer/commit/803de36b3cd646e1896185aa2487a64e492d5bf3) Thanks [@ShallowRed](https://github.com/ShallowRed)! - `composeTerritories` takes `{ coordinateSpace: 'main-frame' }`: the territories of the largest frame keep their own longitudes and latitudes, and the insets get those of their place around it, so that other data overlays the main frame. When an inset has no place there, as beside a map of the whole world, the collection has the coordinates of the canvas. The result holds `coordinateSpace` and `mainFrame`.
  
  `@atlas-composer/cli/compose` exports `composeTerritories` for a browser, without the command.
  
  `compose` draws in each zone the territories that have no frame of their own: `europe-adjusted-west` and `europe-adjusted-east` hold 45 territories, where they held 9. A territory that two zones cover is written once for each. The territories that an exported file lists in `editor.uncheckedTerritories` are left out. The territories that no zone shows are in `emptyCodes`, where they were in `skippedCodes`: nine for `europe-adjusted-west`. Each feature has the property `frame`, the code of the frame that shows it, and `<out>.json` holds `coordinateSpace`.

### Patch Changes

- Updated dependencies [[`803de36`](https://github.com/ShallowRed/atlas-composer/commit/803de36b3cd646e1896185aa2487a64e492d5bf3)]:
  - @atlas-composer/preset-library@4.1.0

## 0.4.0

### Minor Changes

- [#231](https://github.com/ShallowRed/atlas-composer/pull/231) [`ec91c4e`](https://github.com/ShallowRed/atlas-composer/commit/ec91c4ed89c1a8ed49b7cb4c43ffb4e3bf529ee6) Thanks [@ShallowRed](https://github.com/ShallowRed)! - At 10m, 41 territories made of islands take their coasts from USGS Global Islands and OpenStreetMap: Natural Earth draws some of these islands several kilometers away from their place, such as Trindade, Ceva-i-Ra and Saint Peter and Saint Paul. `@atlas-composer/preset-library/coastlines` holds these coasts, and `createNaturalEarthSource` takes them as its fourth argument. The command `atlas-composer` reads them with `--resolution 10m`, and draws Ceva-i-Ra and Saint Peter and Saint Paul with them at every resolution. Without this argument, `buildTerritories` gives the same territories.

### Patch Changes

- Updated dependencies [[`e413eab`](https://github.com/ShallowRed/atlas-composer/commit/e413eabb199af7a06bc467920191217f2bd4f75a), [`a7fbd41`](https://github.com/ShallowRed/atlas-composer/commit/a7fbd4156bc95b718d5e35a66717e032d6b21cab), [`a7fbd41`](https://github.com/ShallowRed/atlas-composer/commit/a7fbd4156bc95b718d5e35a66717e032d6b21cab), [`08a6f58`](https://github.com/ShallowRed/atlas-composer/commit/08a6f58710ba12096b96bdf2fccc363a5b0bba36), [`bd5acfb`](https://github.com/ShallowRed/atlas-composer/commit/bd5acfb23ee1a349772e262d5d5a5678938a283f), [`ec91c4e`](https://github.com/ShallowRed/atlas-composer/commit/ec91c4ed89c1a8ed49b7cb4c43ffb4e3bf529ee6), [`ec91c4e`](https://github.com/ShallowRed/atlas-composer/commit/ec91c4ed89c1a8ed49b7cb4c43ffb4e3bf529ee6), [`ec91c4e`](https://github.com/ShallowRed/atlas-composer/commit/ec91c4ed89c1a8ed49b7cb4c43ffb4e3bf529ee6), [`0f19665`](https://github.com/ShallowRed/atlas-composer/commit/0f19665eedbe759c975ede69ee81ea8721cde300), [`e413eab`](https://github.com/ShallowRed/atlas-composer/commit/e413eabb199af7a06bc467920191217f2bd4f75a), [`bd5acfb`](https://github.com/ShallowRed/atlas-composer/commit/bd5acfb23ee1a349772e262d5d5a5678938a283f)]:
  - @atlas-composer/preset-library@4.0.0

## 0.3.2

### Patch Changes

- b8123df: Take a vertex within 0.002 degree of the antimeridian as a vertex on it, the tolerance that the Atlas composer site uses to draw the borders. The geometries written from world-atlas at 10m, 50m and 110m are unchanged: none of their vertices lies between 0.001 and 0.002 degree from the antimeridian.
- 8b302d4: Remove the check of the type of a preset, `composite-custom` being the only preset type of `@atlas-composer/preset-library`.
- Updated dependencies [d34e970]
- Updated dependencies [a972f84]
  - @atlas-composer/preset-library@3.0.0

## 0.3.1

### Patch Changes

- 1ea2b51: `compose` joins the pieces of a territory that Natural Earth cuts at the antimeridian, through `geoStitch` of d3-geo-projection, before it places them in the composition: a territory placed by a projection that cuts elsewhere, such as the main islands of the `fiji` atlas, is written as polygons that GEOS reads as valid, with Vanua Levu and Taveuni in one piece each.
- Updated dependencies [a5450b3]
  - @atlas-composer/preset-library@2.9.0

## 0.3.0

### Minor Changes

- ccc88cf: `territories` and `compose` name on the standard error the territories without polygon at the chosen resolution, such as the islands of the Brazil atlas, which Natural Earth draws at 10m only.

### Patch Changes

- 5cf46d5: Give the Aleutian Islands of the `usa` atlas their bounds across the antimeridian, `[[172.49, 51.37], [-159.36, 63.73]]`. At 10m, the territory `US-ALEU` takes one more polygon, the island whose centroid is at [−178.96, 51.36], which `atlas-composer territories usa --resolution 10m` writes from this version on. projection-loader 3.4.x or older, reading a composite exported with `US-ALEU` from this version on, returns `null` for its points, draws it cut at the antimeridian when it has a `pixelClipExtent`, and leaves it out without one.
- eb5a7a8: Place a `mercator` or an `equirectangular` of a composite by its `center: [λ, φ]` with its cut on the meridian λ + 180, opposite its center, when its `rotate` is missing or has all its values at zero, and it has no `clipAngle`: `placeCylindrical` of `@atlas-composer/projection-core` gives `rotate([-λ, 0, 0])` and `center([0, φ])`, and the loader applies them. Each point keeps its image on the side of the center, and a point beyond the cut moves by a turn of the world, so that a territory whose bounds cross the antimeridian is drawn in one piece. For these territories, the PROJ pipeline of `describeComposite` and of `atlas-composer describe` becomes `+proj=merc +lon_0=λ`.
  
  projection-loader draws a file exported before this version differently in two cases, both for a `mercator` or an `equirectangular` placed by its center. Without `pixelClipExtent`, with bounds that reach more than 180° from λ on one side, the frame drawn from the corners of the bounds is inverted and the territory is left out. With a `pixelClipExtent`, the part of a geometry beyond the meridian λ + 180 moves by a turn of the world. The Aleutian Islands of an export from atlas-composer, with their former bounds `[[-178.19, 51.37], [179.78, 63.73]]`, are such a case: to draw them in one piece, write their bounds across the antimeridian, `[[172.49, 51.37], [-159.36, 63.73]]`, in the file.
- Updated dependencies [5cf46d5]
- Updated dependencies [a8073c0]
- Updated dependencies [294a247]
- Updated dependencies [07ece2c]
- Updated dependencies [c47a1a5]
- Updated dependencies [f52f9f1]
- Updated dependencies [eb5a7a8]
- Updated dependencies [62c45dd]
- Updated dependencies [a9deaba]
- Updated dependencies [6b4294c]
- Updated dependencies [3226e0c]
  - @atlas-composer/preset-library@2.8.0
  - @atlas-composer/projection-loader@3.5.0

## 0.2.0

### Minor Changes

- db67e18: `compose` reads Natural Earth at the resolution of `--resolution`, `50m` by default, and `territories` builds an atlas with extraction rules at `10m` and `110m` too: each polygon goes to the territory of the `50m` polygon that contains it or is nearest.

### Patch Changes

- Updated dependencies [aa6c9de]
- Updated dependencies [a6e806a]
  - @atlas-composer/preset-library@2.6.0

## 0.1.0

### Minor Changes

- 7878dae: Add the `atlas-composer` command: `territories <atlas>` writes the territories of an atlas as GeoJSON from Natural Earth or from a file of features, `compose <preset|file.json> --out <file>` writes the territories placed in a composite projection, in longitudes and latitudes to display in EPSG:3857, and `describe <preset|file.json>` writes the PROJ pipeline and the frame of each territory of a composite projection.

### Patch Changes

- Updated dependencies [a1f4979]
- Updated dependencies [b07cdd2]
- Updated dependencies [61c0ec6]
- Updated dependencies [c034b79]
- Updated dependencies [2ba4f8c]
  - @atlas-composer/preset-library@2.2.0
  - @atlas-composer/projection-loader@3.2.0
