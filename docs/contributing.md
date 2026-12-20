# Contributing

## Adding an atlas

`configs/atlas-registry.json` lists the atlases and their presets, and each atlas has a configuration in `configs/atlases/<atlas>.json` (`configs/schemas/` defines both schemas; localized fields accept a plain string or a language map with `en` required). The `world` atlas sets `territories` to `"*"` without presets and opens the free world in the editor.

1. Look up Natural Earth feature ids and 50m polygon indices with `pnpm geodata:lookup` and `pnpm geodata:analyze`.
2. Create `configs/atlases/<atlas>.json` (copying an existing country configuration such as `configs/atlases/portugal.json`) with its `id`, localized names, `dataSources`, `metadata`, `territories`, `territoryCollections` and optional `projectionPreferences.recommended`.
3. Add the atlas entry to `configs/atlas-registry.json`, with its `behavior.collectionSets` (`territoryManager` references a `mutually-exclusive` collection set when the atlas defines collections) and its presets in `configs/presets/<atlas>/<id>.json` (ids prefixed with the atlas id, one `isDefault`).
4. Run `pnpm geodata:prepare <atlas>` and add the atlas flag in `src/utils/atlas-icons.ts`.
5. Run `pnpm check` and update the test references and fixtures it flags ([development.md](development.md#tests-and-references) explains how to regenerate rendering references).
6. Add a changeset for `@atlas-composer/preset-library` ([development.md](development.md#publishing-packages)) and inspect the atlas in `pnpm dev`.

## Creating a preset

Each preset is a JSON file in `configs/presets/<atlas>/<id>.json` with registry type `composite-custom`. `packages/specification/schemas/` defines the format and [packages/specification/README.md](../packages/specification/README.md) documents the semantics of its fields.

1. In the editor, choose the atlas and adjust the territories.
2. Download the JSON configuration from the Export step and save it to `configs/presets/<atlas>/<id>.json` with an id starting with the atlas id.
3. Declare the preset in the atlas entry of `configs/atlas-registry.json`.
4. Run `pnpm check` (when the preset is the atlas's default, regenerate the rendering reference as described in [development.md](development.md#tests-and-references)).
5. Add a changeset for `@atlas-composer/preset-library`.

## Converting a layout from d3-composite-projections

`d3-composite-projections` writes each composite as a JavaScript function with main scale `k` and composite translation `[x, y]`. Convert its sub-projection calls to a preset as follows:

- `k` becomes `referenceScale` (for example `2700` for `d3-composite-projections/conicConformalFrance.js` and `1070` for `albersUsa`).
- Projection constructors map to `projection.id` and `projection.family` in `PROJECTION_CATALOG` of `@atlas-composer/specification`. For `albers()` (`conic-equal-area`), write the defaults d3 sets in its constructor explicitly: `rotate: [96, 0]`, `center: [-0.6, 38.7]` and `parallels: [29.5, 45.5]`.
- `.center([lon, lat])`, `.rotate([λ, φ, γ?])` and `.parallels([p1, p2])` keep their values in `projection.parameters`.
- `.scale(_ * m)` becomes `projection.parameters.scaleMultiplier: m` (territory scale is `referenceScale * scaleMultiplier`).
- `.translate([x + a * k, y + b * k])` becomes `layout.translateOffset: [a * k, b * k]`.
- `.clipExtent([[x + c1 * k + eps, y + d1 * k + eps], [x + c2 * k - eps, y + d2 * k - eps]])` becomes `layout.pixelClipExtent: [(c1 - a) * k, (d1 - b) * k, (c2 - a) * k, (d2 - b) * k]`, because `@atlas-composer/projection-core` adds `pixelClipExtent` to the territory's translation and applies the epsilon.

```typescript
// d3-composite-projections (conicConformalFrance, k = 2700)
guyane
  .scale(_ * 0.6)
  .translate([x - 0.12 * k, y + 0.0575 * k])
  .clipExtent([
    [x - 0.14 * k + epsilon, y + 0.029 * k + epsilon],
    [x - 0.0996 * k - epsilon, y + 0.0864 * k - epsilon],
  ])

// Preset values at referenceScale 2700
// scaleMultiplier: 0.6
// translateOffset: [-0.12 * 2700, 0.0575 * 2700] => [-324, 155.25]
// pixelClipExtent: [(-0.14 + 0.12) * 2700, (0.029 - 0.0575) * 2700, (-0.0996 + 0.12) * 2700, (0.0864 - 0.0575) * 2700]
//               => [-54, -76.95, 55.08, 78.03]
```

## Adding a projection

1. Add a `ProjectionDefinition` under `src/core/projections/definitions/` and include it in `ALL_PROJECTIONS`.
2. Add its `name` and `description` keys to `src/i18n/locales/en.json` and `src/i18n/locales/fr.json`.
3. When `supportsComposite` is true, declare the projection in `@atlas-composer/specification` (`PROJECTION_CATALOG`) and `@atlas-composer/projection-loader` (its d3 factory and PROJ operation), then add changesets for both packages.
4. Optionally add its id to `projectionPreferences.recommended` in an atlas configuration.
5. Run `pnpm check` and update any projection tests it flags.

## Geographic data scripts

The `geodata:*` scripts in `package.json` prepare and validate atlas data from `world-atlas` 2.0.2 using `buildTerritories` of `@atlas-composer/preset-library`. Each script prints its arguments with `--help`.

`pnpm geodata:prepare <atlas>` writes the two gitignored files declared in `dataSources` under `src/public/data/` (a TopoJSON quantized at 1e5 and its metadata). Resolution comes from `--resolution`, then `NE_RESOLUTION`, then the resolution suffix in `dataSources`.

A territory's `extraction` block (`configs/schemas/atlas.schema.json`) cuts or duplicates geometries from Natural Earth:

- `extractFrom` names the parent territory's `id`. With `polygonIndices`, it takes those 0-based polygons from the 50m topology; without `polygonIndices`, it takes remaining polygons whose first ring fits inside `bounds` (0.1 degree tolerance, supporting boxes across the antimeridian where `minLon` exceeds `maxLon`). The parent keeps remaining polygons.
- `duplicateFrom` runs after extraction and copies a built territory's geometry by `id` or `code`.
- `pnpm geodata:lookup` and `pnpm geodata:analyze` inspect the 50m topology by default so their indices match `polygonIndices`.

[packages/preset-library/README.md](../packages/preset-library/README.md) documents how `buildTerritories` maps 10m and 110m polygons onto 50m extraction rules, handles 10m-only islands and orients rings for d3-geo.

`pnpm geodata:validate <atlas>` validates one atlas configuration, its presets and any generated files present in `src/public/data/` (missing generated files warn so `pnpm check` passes on a fresh clone). `pnpm geodata:validate --all` also validates the registry schema and checks that every JSON file in `configs/presets/` is declared once.
