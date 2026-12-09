# @atlas-composer/preset-library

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
