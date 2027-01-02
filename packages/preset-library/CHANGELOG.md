# @atlas-composer/preset-library

## 4.6.2

### Patch Changes

- [#292](https://github.com/ShallowRed/atlas-composer/pull/292) [`cf83a41`](https://github.com/ShallowRed/atlas-composer/commit/cf83a41aee1d549d9ebdb835e6d3c8b641190c73) Thanks [@ShallowRed](https://github.com/ShallowRed)! - Repair invalid 10m coast geometries in `coastlines.json` (`FJ-MAIN`, `FR-PF`, `FR-RE`, `FR-TF`, `FR-YT`, `KI-G`, `KI-P`, `MU`, `TO` and `US-PR`), removing duplicate lake and lagoon polygons, resolving inter-polygon crossings, untangling self-crossing Natural Earth fallback rings and aligning antimeridian cuts. Strip collapsed flat holes and zero-area 180° fold-backs in `buildTerritories`.

## 4.6.1

### Patch Changes

- [#290](https://github.com/ShallowRed/atlas-composer/pull/290) [`fe25417`](https://github.com/ShallowRed/atlas-composer/commit/fe25417a46817afd6e74b96a61154a5828e0357d) Thanks [@ShallowRed](https://github.com/ShallowRed)! - Name the territory `FR-MET` "Hexagone et Corse" in the presets of France, and the preset `france-departments-equal` "Departments, one scale". Remove the counts of territories, insets and scales from the descriptions and the notes.

## 4.6.0

### Minor Changes

- [#279](https://github.com/ShallowRed/atlas-composer/pull/279) [`66860ec`](https://github.com/ShallowRed/atlas-composer/commit/66860ec77fbfe867abbb47fa1c9f459aa473af5f) Thanks [@ShallowRed](https://github.com/ShallowRed)! - Add the `kiribati` atlas: the Gilbert Islands (`KI-G`), Banaba (`KI-BA`), the Phoenix Islands (`KI-P`), the northern Line Islands (`KI-LN`) and the central and southern Line Islands (`KI-LS`), with its preset `kiribati-adjusted`. The coastlines file holds their coasts.

- [#283](https://github.com/ShallowRed/atlas-composer/pull/283) [`26c137a`](https://github.com/ShallowRed/atlas-composer/commit/26c137a63466fb9996cabc29cb59eafa7cc5c5c6) Thanks [@ShallowRed](https://github.com/ShallowRed)! - Add the `pacific` atlas: the 22 island countries and territories that are members of the Pacific Community, with its preset `pacific-adjusted`, a map of the ocean and 17 insets. The coastlines file holds the coasts of 10 more territories.

## 4.5.0

### Minor Changes

- [#269](https://github.com/ShallowRed/atlas-composer/pull/269) [`070436a`](https://github.com/ShallowRed/atlas-composer/commit/070436aaa0e902c4edd72cb385718ae1892aab76) Thanks [@ShallowRed](https://github.com/ShallowRed)! - Add the `africa` atlas: the 54 member states of the United Nations in Africa, Western Sahara (`EH`) and Somaliland (`SO-SL`), drawn with the borders of Natural Earth, with its preset `africa-adjusted`, whose five insets show Cabo Verde, São Tomé and Príncipe, Seychelles, the Comoros and Mauritius at 5 times the scale of the continent. São Tomé and Príncipe (`ST`) has the coast of the USGS in the coastlines file.

- [#269](https://github.com/ShallowRed/atlas-composer/pull/269) [`070436a`](https://github.com/ShallowRed/atlas-composer/commit/070436aaa0e902c4edd72cb385718ae1892aab76) Thanks [@ShallowRed](https://github.com/ShallowRed)! - Add the `africa-claimed` atlas: the countries of `africa`, and five areas that several governments claim, each with `claimed` set to `true`: Western Sahara as the maps of the United Nations draw it (`EH`), Somaliland (`SO-SL`), the Halaib Triangle (`XD-HAL`), Abyei (`XD-ABY`) and the Ilemi Triangle (`XD-ILE`). Its preset `africa-claimed-adjusted` has the layout of `africa-adjusted`. At `110m`, the countries keep the areas that a line separates.

- [#269](https://github.com/ShallowRed/atlas-composer/pull/269) [`070436a`](https://github.com/ShallowRed/atlas-composer/commit/070436aaa0e902c4edd72cb385718ae1892aab76) Thanks [@ShallowRed](https://github.com/ShallowRed)! - `buildTerritories` gives a territory the areas that a line separates from countries of the atlas, with the optional `extraction.cutFrom` of the atlas configurations. `TerritoryBuildError` names in `issues.failedCuts` the territories whose line does not cut its country.

- [#262](https://github.com/ShallowRed/atlas-composer/pull/262) [`45565c4`](https://github.com/ShallowRed/atlas-composer/commit/45565c418339b8f2678bfa2171fca9a1278994c6) Thanks [@ShallowRed](https://github.com/ShallowRed)! - Add the `equatorial-guinea` atlas: the mainland (`GQ-MAIN`), Bioko (`GQ-BI`) and Annobón (`GQ-AN`, which Natural Earth draws at 10m only), with its presets `equatorial-guinea-adjusted`, in the layout of `geoMercatorEquatorialGuinea` from d3-composite-projections, and `equatorial-guinea-equal`, at one scale. Bioko (`GQ-BI`) and Annobón (`GQ-AN`) have the coast of the USGS in the coastlines file.

## 4.4.1

### Patch Changes

- [#266](https://github.com/ShallowRed/atlas-composer/pull/266) [`b22194c`](https://github.com/ShallowRed/atlas-composer/commit/b22194cca85bb805025500ac3c0b875b114d8fe0) Thanks [@ShallowRed](https://github.com/ShallowRed)! - At `110m`, `buildTerritories` leaves out the territories that Natural Earth does not draw, such as Malta or Réunion, and lists them in `emptyTerritories`. It threw an error for the atlases that hold such territories, and `atlas-composer territories <atlas> --resolution 110m` failed.

- [#266](https://github.com/ShallowRed/atlas-composer/pull/266) [`b22194c`](https://github.com/ShallowRed/atlas-composer/commit/b22194cca85bb805025500ac3c0b875b114d8fe0) Thanks [@ShallowRed](https://github.com/ShallowRed)! - In the atlas `europe`, the collection of the 27 members of the European Union has the id `continental-eu`: it shared `continental-europe` with the collection of the countries of the continent.

- [#266](https://github.com/ShallowRed/atlas-composer/pull/266) [`b22194c`](https://github.com/ShallowRed/atlas-composer/commit/b22194cca85bb805025500ac3c0b875b114d8fe0) Thanks [@ShallowRed](https://github.com/ShallowRed)! - `hasArea` and the orientation of the rings measure a ring from its first point: aligned points far from the origin have no area, and a ring that spans more than 180° of longitude always has one. The territories of every atlas keep the same geometry.

- [#265](https://github.com/ShallowRed/atlas-composer/pull/265) [`412e9e7`](https://github.com/ShallowRed/atlas-composer/commit/412e9e7f31a35fcb91487338e0406b27f8da4e83) Thanks [@ShallowRed](https://github.com/ShallowRed)! - The French descriptions and notes of the atlas registry have no-break spaces before double punctuation. The catalog, which holds the English texts, is unchanged.

## 4.4.0

### Minor Changes

- [#255](https://github.com/ShallowRed/atlas-composer/pull/255) [`41353e3`](https://github.com/ShallowRed/atlas-composer/commit/41353e336986a2c22ab37ae37e1c1acb61e3045a) Thanks [@ShallowRed](https://github.com/ShallowRed)! - Each preset of the catalog has `notes`: sentences that complete its description, such as the note of the European Union on Kosovo. `description` says what the map shows, in 160 characters at most; the presets `japan-inhabited-equal`, `japan-claimed-adjusted`, `usa-adjusted`, `europe-adjusted-west` and `europe-adjusted-east` have the rest of their former description in `notes`.

- [#256](https://github.com/ShallowRed/atlas-composer/pull/256) [`d77ef5f`](https://github.com/ShallowRed/atlas-composer/commit/d77ef5ffe66a172dddc143ed9882f3b1e0418ca0) Thanks [@ShallowRed](https://github.com/ShallowRed)! - The atlas `world` draws the areas of `world-atlas` that have no ID, with their name as `id` and `WD-<name>` as code: Kosovo, Somaliland, Northern Cyprus, the Siachen Glacier and the Indian Ocean Territories at 50m. The atlas `europe` gains Northern Cyprus (`CY-N`), which its two presets draw in the frame of the continent and which their notes name. A source of features by code needs a feature with the code `CY-N` for this atlas.

## 4.3.0

### Minor Changes

- [#252](https://github.com/ShallowRed/atlas-composer/pull/252) [`387c468`](https://github.com/ShallowRed/atlas-composer/commit/387c468e3d66c329c5e78822a51074f39af40b48) Thanks [@ShallowRed](https://github.com/ShallowRed)! - Revision 2 of `europe-adjusted-west`, on a canvas of 605 × 500 pixels, and of `europe-adjusted-east`, on a canvas of 655 × 500 pixels. The frame of the continent fills the canvas; it ends to the east of Cyprus in the first and to the east of the insets in the second. In the first, the column of insets has the same margin on the left and at the top.

- [#254](https://github.com/ShallowRed/atlas-composer/pull/254) [`7674c2b`](https://github.com/ShallowRed/atlas-composer/commit/7674c2b27414a2d5177252357d5233c1b1e0c976) Thanks [@ShallowRed](https://github.com/ShallowRed)! - Adds Kosovo (`XK`) to the atlas `europe`, whose two presets draw it in the frame of the continent. Their descriptions hold the note of the European Union on this name. The `id` of a territory can be the name of an area that `world-atlas` draws without an ID. A source of features by code needs a feature with the code `XK` for this atlas.

## 4.2.0

### Minor Changes

- [#246](https://github.com/ShallowRed/atlas-composer/pull/246) [`7d8f591`](https://github.com/ShallowRed/atlas-composer/commit/7d8f591d9bee71125a902a20d13ad2a51a40c782) Thanks [@ShallowRed](https://github.com/ShallowRed)! - An atlas marks the territories that several states claim with `claimed`, and `buildTerritories` copies this field in the properties of their feature.

- [#246](https://github.com/ShallowRed/atlas-composer/pull/246) [`7d8f591`](https://github.com/ShallowRed/atlas-composer/commit/7d8f591d9bee71125a902a20d13ad2a51a40c782) Thanks [@ShallowRed](https://github.com/ShallowRed)! - Adds the preset `japan-claimed-adjusted`, which places three groups of islands claimed by several states on the layout of `japan-inhabited-equal`: the Southern Kurils (`JP-KUR`), extracted from Russia, Dokdo (`JP-DOK`), extracted from South Korea, and the Senkaku islands (`JP-SEN`). Dokdo takes its coast from OpenStreetMap, the two other groups from the USGS. Natural Earth draws the Senkaku islands at 10m only: compose this preset with `--resolution 10m` in the CLI, or with the 10m data and `@atlas-composer/preset-library/coastlines` in the library.

- [#248](https://github.com/ShallowRed/atlas-composer/pull/248) [`429a280`](https://github.com/ShallowRed/atlas-composer/commit/429a2801a50849efe96710cf3c99eeef9487bb88) Thanks [@ShallowRed](https://github.com/ShallowRed)! - `getDefaultPreset('japan')` returns `japan-inhabited-equal`, where Hokkaido is at its place. `japan-adjusted` keeps its id and its layout.

- [#246](https://github.com/ShallowRed/atlas-composer/pull/246) [`7d8f591`](https://github.com/ShallowRed/atlas-composer/commit/7d8f591d9bee71125a902a20d13ad2a51a40c782) Thanks [@ShallowRed](https://github.com/ShallowRed)! - Adds the preset `japan-inhabited-equal`: the inhabited islands that Japan administers, at one scale, with Hokkaido at its place. In the `japan` atlas, `JP-RYU` holds the islands from Tokara to Yonaguni and Minamidaito, `JP-OGA` the islands from Mukojima to Hahajima, both with the coast of the USGS, and the Senkaku islands have their own territory, `JP-SEN`. In `japan-adjusted`, the frame of `JP-RYU` shows Yonaguni, Hateruma and two islets of the Tokara Islands, and leaves out the Senkaku islands, which are smaller than a pixel.

- [#246](https://github.com/ShallowRed/atlas-composer/pull/246) [`7d8f591`](https://github.com/ShallowRed/atlas-composer/commit/7d8f591d9bee71125a902a20d13ad2a51a40c782) Thanks [@ShallowRed](https://github.com/ShallowRed)! - `buildTerritories` extracts a territory from a country that is not a territory of the atlas: `extractFrom` takes the Natural Earth id of the country, and the other polygons of that country stay out of the collection.

## 4.1.0

### Minor Changes

- [#237](https://github.com/ShallowRed/atlas-composer/pull/237) [`803de36`](https://github.com/ShallowRed/atlas-composer/commit/803de36b3cd646e1896185aa2487a64e492d5bf3) Thanks [@ShallowRed](https://github.com/ShallowRed)! - `hasArea` tells whether the exterior ring of a polygon has an area, which a ring of aligned points of Natural Earth lacks.

## 4.0.0

### Major Changes

- [#234](https://github.com/ShallowRed/atlas-composer/pull/234) [`0f19665`](https://github.com/ShallowRed/atlas-composer/commit/0f19665eedbe759c975ede69ee81ea8721cde300) Thanks [@ShallowRed](https://github.com/ShallowRed)! - The ID of a preset names its territories, when the atlas has others, and its scale: `equal` when the scale of every territory is within 10% of that of the main one, `adjusted` otherwise.
  
  - `france-pseudo-d3cp` is `france-inhabited-adjusted`, `france-proportional` is `france-inhabited-equal` and `france-standard` is `france-departments-equal`.
  - `europe-standard` is `europe-adjusted-west` and `europe-pseudo-d3cp` is `europe-adjusted-east`. `usa-pseudo-d3cp` is `usa-adjusted`.
  - `ecuador-standard`, `norway-standard` and `spain-standard` end with `-equal`.
  - `brazil-standard`, `chile-standard`, `fiji-standard`, `japan-standard`, `macaronesia-standard`, `malaysia-standard`, `new-zealand-standard`, `portugal-standard`, `south-africa-standard` and `south-west-indian-ocean-standard` end with `-adjusted`.
  
  `getPreset`, `getPresetMetadata`, `getPresetPath` and the CLI still take the former IDs. `catalog.presets` is keyed by the current IDs, and the import of a JSON file takes the current path: `@atlas-composer/preset-library/france/france-departments-equal`.
  
  Each entry of the catalog has `revision` and `revisedOn`, the number and the date of the latest change of its drawing.

### Minor Changes

- [#223](https://github.com/ShallowRed/atlas-composer/pull/223) [`a7fbd41`](https://github.com/ShallowRed/atlas-composer/commit/a7fbd4156bc95b718d5e35a66717e032d6b21cab) Thanks [@ShallowRed](https://github.com/ShallowRed)! - In `france-inhabited-adjusted`, the frame of `FR-WF` shows Wallis and Futuna: its scale multiplier is 0.9 and its center is midway between the two islands. At 2.7, the frame showed Futuna alone.

- [#221](https://github.com/ShallowRed/atlas-composer/pull/221) [`08a6f58`](https://github.com/ShallowRed/atlas-composer/commit/08a6f58710ba12096b96bdf2fccc363a5b0bba36) Thanks [@ShallowRed](https://github.com/ShallowRed)! - In `france-inhabited-equal`, the frames show New Caledonia, French Guiana and Wallis and Futuna whole. At the scale of the preset, French Polynesia is taller than the canvas: `FR-PF` frames the Society Islands from Maupiti to Tahiti, and `FR-PF-2` the Marquesas, each with bounds that cover the islands of its frame. The insets fill the canvas on both sides of `FR-MET`.

- [#224](https://github.com/ShallowRed/atlas-composer/pull/224) [`bd5acfb`](https://github.com/ShallowRed/atlas-composer/commit/bd5acfb23ee1a349772e262d5d5a5678938a283f) Thanks [@ShallowRed](https://github.com/ShallowRed)! - `france-inhabited-equal` draws Saint-Pierre-et-Miquelon at the scale of metropolitan France, with an upright conformal conic: with the Mercator projection, `FR-PM` was 1.47 times larger. The preset holds the inhabited territories: `FR-TF`, whose frame was empty, leaves it.

- [#231](https://github.com/ShallowRed/atlas-composer/pull/231) [`ec91c4e`](https://github.com/ShallowRed/atlas-composer/commit/ec91c4ed89c1a8ed49b7cb4c43ffb4e3bf529ee6) Thanks [@ShallowRed](https://github.com/ShallowRed)! - The bounds of the territories cover the new coasts of their islands, in the atlases and in the presets, and the centers of `FJ-CR` and `BR-SPP` are on their islands. In `fiji-adjusted`, the frame of `FJ-MAIN` is 15 pixels wider, to show the Mamanuca Islands and Viwa.

- [#231](https://github.com/ShallowRed/atlas-composer/pull/231) [`ec91c4e`](https://github.com/ShallowRed/atlas-composer/commit/ec91c4ed89c1a8ed49b7cb4c43ffb4e3bf529ee6) Thanks [@ShallowRed](https://github.com/ShallowRed)! - At 10m, 41 territories made of islands take their coasts from USGS Global Islands and OpenStreetMap: Natural Earth draws some of these islands several kilometers away from their place, such as Trindade, Ceva-i-Ra and Saint Peter and Saint Paul. `@atlas-composer/preset-library/coastlines` holds these coasts, and `createNaturalEarthSource` takes them as its fourth argument. The command `atlas-composer` reads them with `--resolution 10m`, and draws Ceva-i-Ra and Saint Peter and Saint Paul with them at every resolution. Without this argument, `buildTerritories` gives the same territories.

- [#231](https://github.com/ShallowRed/atlas-composer/pull/231) [`ec91c4e`](https://github.com/ShallowRed/atlas-composer/commit/ec91c4ed89c1a8ed49b7cb4c43ffb4e3bf529ee6) Thanks [@ShallowRed](https://github.com/ShallowRed)! - `fiji-adjusted` draws Ceva-i-Ra with the scale multiplier 100, and `brazil-adjusted` draws Saint Peter and Saint Paul with the scale multiplier 700: at 4 and 40, the coasts of these islets measure less than one pixel. Compose these two presets with the coasts of `@atlas-composer/preset-library/coastlines`: without them, Natural Earth draws the islets outside of their frames. A composition saved with the former multipliers keeps them.

- [#225](https://github.com/ShallowRed/atlas-composer/pull/225) [`e413eab`](https://github.com/ShallowRed/atlas-composer/commit/e413eabb199af7a06bc467920191217f2bd4f75a) Thanks [@ShallowRed](https://github.com/ShallowRed)! - In `south-africa-adjusted`, the frame of `ZA-PE` shows Marion Island and Prince Edward Island. Its center is midway between the two islands and its height goes from 50 to 80 pixels.

- [#224](https://github.com/ShallowRed/atlas-composer/pull/224) [`bd5acfb`](https://github.com/ShallowRed/atlas-composer/commit/bd5acfb23ee1a349772e262d5d5a5678938a283f) Thanks [@ShallowRed](https://github.com/ShallowRed)! - `france-inhabited-adjusted` shows Saint-Martin: `FR-MF` takes the west half of the frame of Saint-Barthélemy, and `FR-BL` the east half. The two islands have the scale multiplier 5, which `FR-BL` had.

### Patch Changes

- [#225](https://github.com/ShallowRed/atlas-composer/pull/225) [`e413eab`](https://github.com/ShallowRed/atlas-composer/commit/e413eabb199af7a06bc467920191217f2bd4f75a) Thanks [@ShallowRed](https://github.com/ShallowRed)! - The bounds of each territory cover its coasts at 10m, in the atlases and in the presets. In the presets, the composite projects each point of the coasts that the frames show, among them Porto Santo in Madeira, the Florida Keys, the coasts of Guam and American Samoa, and the north of Svalbard. In the `europe` atlas, the bounds of `GB` cover Northern Ireland, the Hebrides and Shetland. At 10m, `buildTerritories` gives the Isles of Scilly to `GB` in the `europe` atlas and Amatignak to `US-ALEU` in the `usa` atlas. The entry `FR` of the `south-west-indian-ocean` atlas keeps the bounds of metropolitan France.

- [#223](https://github.com/ShallowRed/atlas-composer/pull/223) [`a7fbd41`](https://github.com/ShallowRed/atlas-composer/commit/a7fbd4156bc95b718d5e35a66717e032d6b21cab) Thanks [@ShallowRed](https://github.com/ShallowRed)! - In the three presets of France, the bounds of each territory cover the coasts that its frame shows, so that the composite projects each point of them: the west of French Guiana, La Désirade, the east of Martinique and of Maré, the south of Saint-Martin, and the north of metropolitan France in `france-departments-equal`. The bounds of the atlas `france` cover the same coasts.

## 3.0.0

### Major Changes

- a972f84: Remove the presets of type `split`, `built-in-composite` and `unified` and their import paths, such as `@atlas-composer/preset-library/france/france-split`, `@atlas-composer/preset-library/france/france-builtin-d3cp` and `@atlas-composer/preset-library/france/france-unified`. `PresetType` and `listTypes()` keep the `composite-custom` type only, and the atlas `world` has no preset. The atlas files and `atlas.schema.json` lose the `projectionPreferences.defaultCompositeProjection` field; `usa.json` and `world.json` lose their `modes` field, `france.json` loses its `incremental` territory collection, and `world.json` recommends `natural-earth` only. Remove `isViewModeType`, `listViewModePresets`, `listCompositePresets` and the `includeViewModes` option of `listPresets`, which returns every preset.

### Minor Changes

- d34e970: Add two composite presets of the `europe` atlas, with one zone for continental Europe and insets for the Azores, Madeira, the Canary Islands, Malta, Guadeloupe, Martinique, French Guiana, Mayotte and Réunion. `europe-standard` lays the insets in a column over the Atlantic, and `europe-pseudo-d3cp` at their places in `conicConformalEurope` of d3-composite-projections. `europe-standard` is the default preset of the atlas, and `usa-pseudo-d3cp` is the default preset of the `usa` atlas.

## 2.10.0

### Minor Changes

- 490743f: In `france-pseudo-d3cp`, `france-standard`, `france-proportional`, `japan-standard`, `portugal-standard` and `spain-standard`, each conic is on an upright globe, with standard parallels at one sixth and five sixths of the latitudes of its territory. The scale varies by 0.4 % inside metropolitan France. The frames keep their place and their size. At the reference scale, the outlines move by up to 11 pixels in metropolitan France, 14 in mainland Spain, 23 in the main islands of Japan and 5 in mainland Portugal. The Canary Islands have the north at the top and are 10 % smaller, at the scale of mainland Spain: their outlines move by up to 26 pixels. The territories of Japan are 3 to 5 % smaller.

### Patch Changes

- 68f678c: In the `split` presets, each conic has the central meridian of its territory, and its standard parallels are at one sixth and five sixths of the latitudes of the territory. `rotate` holds the longitude alone and `center` the latitude, so that the standard parallels are those of the globe. In the `usa-split` preset, Alaska, Hawaii and Puerto Rico have the north at the top.

## 2.9.0

### Minor Changes

- a5450b3: Add the `fiji` atlas: the main islands, whose bounds cross the antimeridian, `[[177.1, -20.8], [-178.2, -16]]`, with Viti Levu, Vanua Levu, Taveuni and the Lau Islands, then Rotuma and Ceva-i-Ra, each in a mercator placed by its center, with its presets `fiji-standard`, `fiji-split` and `fiji-unified`.

## 2.8.0

### Minor Changes

- 5cf46d5: Give the Aleutian Islands of the `usa` atlas their bounds across the antimeridian, `[[172.49, 51.37], [-159.36, 63.73]]`. At 10m, the territory `US-ALEU` takes one more polygon, the island whose centroid is at [−178.96, 51.36], which `atlas-composer territories usa --resolution 10m` writes from this version on. projection-loader 3.4.x or older, reading a composite exported with `US-ALEU` from this version on, returns `null` for its points, draws it cut at the antimeridian when it has a `pixelClipExtent`, and leaves it out without one.
- 294a247: Fit a polygon in the bounds of a territory whose `minLon` exceeds `maxLon` as bounds that cross the antimeridian: `buildTerritories` gives a territory without `polygonIndices` each polygon whose outer ring has every vertex in its bounds, within 0.1 degree, by the rule of `isPointInBounds` of `@atlas-composer/projection-core`. The atlas schema describes these bounds. The atlases of the library keep their territories.
- 07ece2c: `buildTerritories` gives a polygon of another resolution than 50m without counterpart at 50m to the first territory without `polygonIndices` whose bounds contain it. At 50m and 110m, it leaves out of the collection a territory without `polygonIndices` that has no polygon, and lists its code in `emptyTerritories`, so that an atlas can hold islands that Natural Earth draws at 10m only.
- c47a1a5: Add the presets of the Brazil atlas: `brazil-standard`, a `composite-custom` preset in the Albers equal-area conic projection with Saint Peter and Saint Paul Archipelago, Fernando de Noronha, and Trindade and Martim Vaz in insets, and the view presets `brazil-split` and `brazil-unified`.
- 62c45dd: The `europe` atlas has the territories Bonaire `NL-BQ1`, Saba `NL-BQ2` and Sint Eustatius `NL-BQ3`, which `buildTerritories` extracts from the Netherlands, in the collection `europe-overseas`, and the territories Svalbard `NO-21` and Jan Mayen `NO-22`, which `buildTerritories` extracts from Norway, in the collection `continental-europe` of the geographic region. The territory `NL` holds the European part of the Netherlands, and the territory `NO` the mainland of Norway.
- a9deaba: Add the Macaronesia atlas, with the Azores, Madeira, the Canary Islands and Cabo Verde, and its presets: `macaronesia-standard`, a `composite-custom` preset in the conformal conic projection with one frame per archipelago, and the view presets `macaronesia-split` and `macaronesia-unified`.
- 3226e0c: Add the South-West Indian Ocean atlas, with Madagascar, the Comoros, Mauritius, Seychelles, Réunion and Mayotte, and its presets: `south-west-indian-ocean-standard`, a `composite-custom` preset in the Mercator projection with one frame for Madagascar, one for the Comoros and Mayotte, one for Réunion and Mauritius and one for Seychelles, and the view presets `south-west-indian-ocean-split` and `south-west-indian-ocean-unified`.

### Patch Changes

- 6b4294c: The bounds of Réunion in the atlases `france` and `europe` and in the presets `france-standard`, `france-proportional` and `france-pseudo-d3cp` cover the whole island with a margin on each side, its east and north tips included.

## 2.7.0

### Minor Changes

- ce1f454: The atlases `portugal` and `europe` name the Azores `PT-20` and Madeira `PT-30`, as ISO 3166-2 does, and the presets of Portugal follow. A composite exported before this version names Madeira `PT-20` and the Azores `PT-30`: swap the two codes in the file to import it. A shared link of the app created before this version applies the scale and the offset of Madeira to the Azores.

## 2.6.0

### Minor Changes

- aa6c9de: The `dataSources` of each atlas name the files of the Atlas Composer app at 10m, such as `france-territories-10m.json`, and `world-territories-50m.json` for the world atlas. These files are topologies whose object `territories` holds the geometry of each territory, and the schema of the atlases describes them so.
- a6e806a: `buildTerritories` builds an atlas with extraction rules at another resolution than 50m, such as 10m, when `createNaturalEarthSource` receives the features of the 50m topology in its third argument. Each polygon goes to the territory of the 50m polygon that contains it or is nearest, and `leftOutPolygons` lists the polygons that Natural Earth draws at this resolution only, far from their territory.

## 2.5.1

### Patch Changes

- 0fe5ba2: `getPresetMetadata` returns `undefined` for an id that names a member of `Object.prototype`, such as `constructor`.

## 2.5.0

### Minor Changes

- feaa076: The `france`, `usa`, `portugal` and `europe` atlases name each territory in English and in French, as the other atlases do. The English names of the `france` and `portugal` atlases change, for example `Metropolitan France` for `FR-MET` and `Mainland Portugal` for `PT-CONT`.

## 2.4.0

### Minor Changes

- f234c61: Add the presets of the New Zealand atlas: `new-zealand-standard`, a `composite-custom` preset in the transverse Mercator projection with the Chatham Islands in an inset, and the view presets `new-zealand-split` and `new-zealand-unified`.
- 4ab0197: Add the presets of the Norway atlas: `norway-standard`, a `composite-custom` preset in the transverse Mercator projection with Svalbard in an inset, and the view presets `norway-split` and `norway-unified`.
- a84803d: Add the presets of the South Africa atlas: `south-africa-standard`, a `composite-custom` preset in the Albers equal-area conic projection with the Prince Edward Islands in an inset, and the view presets `south-africa-split` and `south-africa-unified`.

### Patch Changes

- e68fcc9: The `japan-standard` preset leaves out the center of its conic territories, which keep the center of the d3 factory.

## 2.3.0

### Minor Changes

- eeac409: Add the presets of the Chile atlas: `chile-standard`, a `composite-custom` preset that reproduces the mainland, Juan Fernández and Easter Island frames of `geoTransverseMercatorChile` of d3-composite-projections, and the view presets `chile-builtin`, `chile-split` and `chile-unified`.
- 2280a18: Add the presets of the Ecuador atlas: `ecuador-standard`, a `composite-custom` preset that reproduces `geoMercatorEcuador` of d3-composite-projections, and the view presets `ecuador-builtin`, `ecuador-split` and `ecuador-unified`.
- e31705f: Add the presets of the Japan atlas: `japan-standard`, a `composite-custom` preset that reproduces `geoConicEquidistantJapan` of d3-composite-projections, and the view presets `japan-builtin`, `japan-split` and `japan-unified`.
- 32f6237: Add the presets of the Malaysia atlas: `malaysia-standard`, a `composite-custom` preset that reproduces `geoMercatorMalaysia` of d3-composite-projections, and the view presets `malaysia-builtin`, `malaysia-split` and `malaysia-unified`.

## 2.2.1

### Patch Changes

- dc853fb: Give Saint-Barthélemy the projection center of Saint-Martin in `france-proportional`, where the two territories share one frame, so that the two islands keep their relative places in this frame.

## 2.2.0

### Minor Changes

- a1f4979: Publish the configuration of each atlas at `@atlas-composer/preset-library/atlases/<atlas>`, with its schema at `@atlas-composer/preset-library/schemas/atlas.schema`, and add `catalog.atlases`, the name, group and path of each atlas.
- b07cdd2: Add `buildTerritories`, which builds one feature per territory of an atlas from a Natural Earth topology of `world-atlas` 2.0.2, through the extraction rules of the atlas, or from features of the user that carry the code of a territory. `createNaturalEarthSource` builds the first kind of source, `TerritoryBuildError` names the codes, indices and resolutions that the build refuses, and `rewindToRfc7946` orients a planar geometry as RFC 7946 asks.
- c034b79: Add the presets of the Spain atlas: `spain-standard`, a `composite-custom` preset that reproduces `geoConicConformalSpain` of d3-composite-projections, and the view presets `spain-builtin`, `spain-split` and `spain-unified`.

## 2.1.0

### Minor Changes

- ee68212: Remove the `atlasMetadata` field from the composite presets. The Atlas Composer application reads the projection preferences of an atlas from its configuration.

## 2.0.0

### Major Changes

- 0940f1c: The package takes its presets and its catalog from the registry of the Atlas Composer app, [`configs/atlas-registry.json`](https://github.com/ShallowRed/atlas-composer/blob/main/configs/atlas-registry.json), and each preset file is named after the preset identifier. The public path of a preset is `@atlas-composer/preset-library/<atlas>/<identifier>`. Eleven paths change:

  - `@atlas-composer/preset-library/france/france-customcomposite-pseudod3cp` → `@atlas-composer/preset-library/france/france-pseudo-d3cp`
  - `@atlas-composer/preset-library/france/france-customcomposite-proportionnald3cp` → `@atlas-composer/preset-library/france/france-proportional`
  - `@atlas-composer/preset-library/france/france-customcomposite-nsp` → `@atlas-composer/preset-library/france/france-standard`
  - `@atlas-composer/preset-library/france/france-builtincomposite-d3cp` → `@atlas-composer/preset-library/france/france-builtin-d3cp`
  - `@atlas-composer/preset-library/portugal/portugal-default` → `@atlas-composer/preset-library/portugal/portugal-standard`
  - `@atlas-composer/preset-library/portugal/portugal-built-in-composite` → `@atlas-composer/preset-library/portugal/portugal-builtin`
  - `@atlas-composer/preset-library/usa/usa-builtincomposite-d3cp` → `@atlas-composer/preset-library/usa/usa-builtin-d3cp`
  - `@atlas-composer/preset-library/usa/usa-builtincomposite-d3cpterritories` → `@atlas-composer/preset-library/usa/usa-builtin-territories`
  - `@atlas-composer/preset-library/usa/usa-builtincomposite-albersusa` → `@atlas-composer/preset-library/usa/usa-albers`
  - `@atlas-composer/preset-library/usa/usa-customcompsite-pseudod3cp` → `@atlas-composer/preset-library/usa/usa-pseudo-d3cp`
  - `@atlas-composer/preset-library/europe/europe-builtincomposite-d3cp` → `@atlas-composer/preset-library/europe/europe-builtin`

  The preset files are in `dist/<atlas>/<identifier>.json` of the package, and `getPresetPath(id)` returns their path relative to `dist/`, for example `france/france-standard.json`. The `id` field of each `unified`, `split` and `built-in-composite` preset file is the preset identifier, for example `france-split` and `usa-albers`.

  The content of the presets follows the presets of the Atlas Composer app. The `unified` and `split` presets give the position of each projection by its d3 parameters, such as `rotate`. The `$schema` of each `composite-custom` preset is `../../schemas/preset.schema.json`. In `france-standard`, FR-MET has `rotate` `[-3, -46.2, 0]` and `parallels` `[0, 60]`. In `usa-pseudo-d3cp`, US-CONT has `center` `[-0.6, 38.7]`.

  The `name` and `description` of each catalog entry are the English name and description of the registry, for example `NSP composite` for `france-standard`. The tags are reduced to `default`, which marks the default preset of each atlas in the registry; the tags `albers`, `conic-conformal`, `d3-builtin`, `d3-composite-projections`, `d3cp-style`, `natural-earth`, `proportional`, `split-view`, `territories` and `world-view` are removed. The `default` tag marks `france-pseudo-d3cp` for France and `usa-builtin-d3cp` for the USA, and `getDefaultPreset('france')` returns `france-pseudo-d3cp`.

  `PresetRegion` is `string`. `getAllPresets()`, `listPresets()`, `catalog.presets` and `listRegions()` follow the order of the registry: `listPresets({ atlasId: 'france' })[0]` is `france-pseudo-d3cp`. `catalog.lastUpdated` is removed, and `catalog.version` is the version of the package.

## 1.0.1

### Patch Changes

- Add npm publishing infrastructure and configuration
- Updated dependencies
  - @atlas-composer/specification@1.0.1
