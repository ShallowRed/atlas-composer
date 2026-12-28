# Contributing

## Adding an atlas

Atlases are declared in `configs/atlas-registry.json` and configured in `configs/atlases/<atlas>.json` (schemas in `configs/schemas/`; after editing either schema, run `pnpm generate:types`). `world` uses `territories: "*"` without presets for the free world.

1. Find Natural Earth IDs and 50m polygon indices with `pnpm geodata:lookup` and `pnpm geodata:analyze`.
2. Create `configs/atlases/<atlas>.json` using an existing country config (e.g. `configs/atlases/portugal.json`) as a starting point.
3. Add the atlas entry to `configs/atlas-registry.json` along with its presets in `configs/presets/<atlas>/<id>.json` (IDs from the [naming rule](#naming-a-preset), one `isDefault`).
4. Run `pnpm geodata:prepare <atlas>` and add the atlas flag in `src/utils/atlas-icons.ts`.
5. Run `pnpm check` and update the test references and fixtures it flags ([development.md](development.md#tests-and-references)).
6. Add a changeset for `@atlas-composer/preset-library` ([development.md](development.md#publishing-packages)) and check the atlas in `pnpm dev`.

## Creating a preset

Presets are `composite-custom` JSON files in `configs/presets/<atlas>/<id>.json` following `packages/specification/schemas/` ([packages/specification/README.md](../packages/specification/README.md)).

1. Adjust the layout in the editor and export JSON from the Export step.
2. Remove its `editor` field and save it to `configs/presets/<atlas>/<id>.json`, with an ID from the [naming rule](#naming-a-preset).
3. Declare it in `configs/atlas-registry.json` with one revision, dated from the day of its publication, and record the fingerprint of its drawing: `UPDATE_PRESET_REVISIONS=1 pnpm test packages/preset-library/__tests__/revisions.spec.ts`. Add its ID to `packages/preset-library/__tests__/fixtures/published-ids.json`.
4. Run `pnpm check`; if it is the default preset, regenerate the rendering reference ([development.md](development.md#tests-and-references)).
5. Add a changeset for `@atlas-composer/preset-library`: minor for a new preset.

### Naming a preset

The ID of a preset is `<atlas>-<territories>-<scale>`:

- `<territories>` names the rule that chose the territories, when the atlas has others: `inhabited` for the territories with a permanent population, `departments` for the departments of France, `claimed` for the territories that several governments claim, with those of another preset or atlas. The description or a note names a territory left out without a rule.
- `<scale>` is `equal` when the scale of each territory is between 0.9 and 1.1 times that of the largest territory of the largest frame, and `adjusted` otherwise. `src/core/frames/__tests__/frames.spec.ts` measures it on the coasts.
- Two presets with the same territories and the same scale end with the place of their insets, as in `europe-adjusted-west`.

The ID holds no status, origin, count or version.

The `description` says what the map shows, in 160 characters at most, and the site writes it under the map. The `notes` complete it on the page of the atlas (`/atlas/<atlas>`), one subject per note, such as the statuses of the territories.

### Revising a preset

A change of the drawing (`referenceScale`, `canvasDimensions`, or `territories` apart from their names and the bounds of named territories) adds a revision to the registry, with its date and its reason in English and French. The bounds of a zone such as `ZZ-1` choose the countries drawn, so they belong to the drawing. Record its fingerprint with the command above, which leaves the others as they are. Until the revision is published, delete its fingerprint before recording another drawing.

The changeset names the preset and the number of the revision. Its level is minor for a revision, patch for a correction that leaves the drawing as it is, and major for an ID that is removed or renamed. A renamed preset keeps its former ID in `formerIds`.

## Converting a d3-composite-projections layout

In `d3-composite-projections`, `k` is the main scale and `[x, y]` is the composite translation. Map each sub-projection call as follows:

- `k` -> `referenceScale` (e.g. `2700` for `d3-composite-projections/conicConformalFrance.js`, `1070` for `albersUsa`).
- Projection constructors -> `projection.id` and `projection.family` from `PROJECTION_CATALOG` in `@atlas-composer/specification`. For `albers()` (`conic-equal-area`), write d3's constructor defaults explicitly: `rotate: [96, 0]`, `center: [-0.6, 38.7]` and `parallels: [29.5, 45.5]`.
- `.center`, `.rotate` and `.parallels` keep their values in `projection.parameters`.
- `.scale(_ * m)` -> `projection.parameters.scaleMultiplier: m` (territory scale is `referenceScale * scaleMultiplier`).
- `.translate([x + a * k, y + b * k])` -> `layout.translateOffset: [a * k, b * k]`.
- `.clipExtent([[x + c1 * k + eps, y + d1 * k + eps], [x + c2 * k - eps, y + d2 * k - eps]])` -> `layout.pixelClipExtent: [(c1 - a) * k, (d1 - b) * k, (c2 - a) * k, (d2 - b) * k]`. `@atlas-composer/projection-core` adds `pixelClipExtent` to the territory translation and applies the epsilon.

```typescript
// d3-composite-projections (conicConformalFrance, k = 2700)
guyane
  .scale(_ * 0.6)
  .translate([x - 0.12 * k, y + 0.0575 * k])
  .clipExtent([
    [x - 0.14 * k + epsilon, y + 0.029 * k + epsilon],
    [x - 0.0996 * k - epsilon, y + 0.0864 * k - epsilon],
  ])

// Preset values at referenceScale 2700:
// scaleMultiplier: 0.6
// translateOffset: [-324, 155.25]
// pixelClipExtent: [-54, -76.95, 55.08, 78.03]
```

## Adding a projection

1. Add a `ProjectionDefinition` under `src/core/projections/definitions/` and include it in `ALL_PROJECTIONS`.
2. Add its `name` and `description` keys to `src/i18n/locales/en.json` and `src/i18n/locales/fr.json`.
3. If `supportsComposite` is true, declare the projection in `@atlas-composer/specification` (`PROJECTION_CATALOG`) and `@atlas-composer/projection-loader` (d3 factory and PROJ operation), and add changesets for both packages.
4. Optionally list its ID in an atlas's `projectionPreferences.recommended`.
5. Run `pnpm check` and update any projection tests it flags.

## Geographic data scripts

`geodata:*` scripts in `package.json` read `world-atlas` 2.0.2 through `buildTerritories` in `@atlas-composer/preset-library`. Pass `--help` to any script for its flags.

`pnpm geodata:prepare <atlas>` writes the gitignored TopoJSON (on a grid of 1e7 steps across the extent of the atlas, 4 m at most) and metadata files declared in `dataSources` under `src/public/data/`. Resolution precedence: `--resolution`, then `NE_RESOLUTION`, then the filename suffix in `dataSources`.

Territory `extraction` rules (`configs/schemas/atlas.schema.json`):

- `extractFrom` targets the Natural Earth `id` of the parent country. With `polygonIndices`, it extracts those 0-based polygons from the 50m topology; without `polygonIndices`, it extracts remaining polygons whose first ring fits inside `bounds` (0.1° tolerance, supporting antimeridian boxes where `minLon > maxLon`). A polygon that fits the `bounds` of several territories goes to the first one in the list. Unmatched polygons stay in the parent, or are left out when the parent is not a territory of the atlas: an atlas can take islands from a country that it does not show, which the editor then draws as a neighbor, without the islands that the map draws.
- `cutFrom` runs after extraction and gives the territory areas of countries of the atlas, each separated by a `line` at the `resolutions` whose borders the line fits, on the side that holds the place `inside`. A territory whose `id` is also a country of Natural Earth adds these areas to it. At the other resolutions, the countries keep the areas.
- `duplicateFrom` runs after these rules and copies a built territory's geometry by `id` or `code`.
- `pnpm geodata:lookup` and `pnpm geodata:analyze` default to 50m so reported indices match `polygonIndices`.

Set `claimed: true` on a territory that several governments claim: the maps of the app draw it in the color `--color-claimed` of `src/styles.css`. `africa-claimed` sets it on the areas that several governments claim and that the maps of the United Nations draw or attach otherwise than Natural Earth. It repeats the countries and the preset of `africa`, and the lines of `configs/un-borders.json`: `src/core/atlases/__tests__/atlas-files.spec.ts` checks that they agree. Kosovo and Northern Cyprus, on whose status positions differ, keep the color of the other territories: the notes of each preset that draws them hold the note of the European Union on the name of Kosovo, and say that Northern Cyprus is the part of the Republic of Cyprus outside the effective control of its Government. The note under the map of the zones (`zones.borders.notes`) says how each rule of the borders of the world draws the disputed areas.

`configs/explanations/<atlas>.json` holds the statements on the status of the territories that the page of the atlas shows, such as who administers and who claims an island. Each one has a text of 200 characters at most in English and French, and the sources that state it, with the day on which each was read. A claim names the state that makes it (`claimed by`). `place` names a place that the atlas has no territory for.

See [packages/preset-library/README.md](../packages/preset-library/README.md#atlases) for how `buildTerritories` maps 10m and 110m polygons onto 50m rules.

`configs/coastlines.json` holds the coasts of the territories made of islands smaller than 20,000 km² together, which replace the polygons of Natural Earth at 10m: Natural Earth draws some small islands several kilometers away from their place. The coasts of `BR-SPP`, `FJ-CR` and `JP-DOK` do so at every resolution (`atEveryResolution`). `pnpm geodata:coastlines` writes the file from [USGS Global Islands](https://doi.org/10.5066/P91ZCSGM), OpenStreetMap (`BR-SPP`, `FJ-CR`, `JP-DOK`) and Natural Earth (the islands that the USGS lacks or draws incompletely). `FR-MF`, `TK` and `CL-JF` stay with Natural Earth: the first has a land border, and the service holds the main islands of the two others under another license than the coasts of the USGS. The script calls the services of the USGS and of OpenStreetMap, so run it by hand and commit the file:

- Add a territory to `TERRITORIES` in `scripts/dev/fetch-coastlines.ts` with its Natural Earth country and the zone that holds its islands, then run `pnpm geodata:coastlines <code>`. Without a code, the script writes every territory.
- Check that the log gives the territory its islands and leaves those of a neighbor to the neighbor, then run `pnpm test`, which names the bounds and the frames that the new coast exceeds.

`src/public/france-departments.json` holds the boundaries between the departments of the Hexagon and Corsica, which the site draws in the atlas of France. `pnpm geodata:departments` writes it from ADMIN EXPRESS COG CARTO PE 2026 of the IGN (Licence Ouverte 2.0), and continues to the coast of Natural Earth the boundaries that end before it. The script reads the network, so run it by hand and commit the file:

- For another year, change the name of the layer in the script and the attribution in `src/core/view/attribution.ts`.
- After a change of `world-atlas` or of the coast of `FR-MET`, `scripts/__tests__/departments.spec.ts` fails when a boundary ends before the coast: run the script again.

The topology of the `world` atlas at 50m holds the countries twice, with shared arcs: `territories` follows de facto control, as Natural Earth draws it, and `unMaps` follows the maps of the United Nations. `ATTACHMENTS` in `scripts/geodata/un-borders.ts` says which country each disputed area joins in `unMaps`, or that it stays apart, and `configs/un-borders.json` holds the lines of Natural Earth 5.1.2 that cut the areas that `world-atlas` does not draw apart. `pnpm geodata:un-borders` writes this file from the network: run it by hand and commit the file. After a change of the table or of a line, run `pnpm geodata:prepare world`.

`pnpm geodata:validate <atlas>` checks configs, presets and any files present in `src/public/data/` (missing generated files warn so `pnpm check` works on a fresh clone). `--all` also validates the registry schema, `configs/coastlines.json`, `configs/un-borders.json` and `configs/explanations/`, and checks that every file in `configs/presets/` is registered once.
