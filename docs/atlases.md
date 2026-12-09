# Atlases

An atlas is a set of territories with its presets. `configs/atlas-registry.json` lists the atlases, and each atlas has a configuration in `configs/atlases/`. `configs/schemas/` gives the form of both files.

## Registry

`src/core/atlases/registry.ts` imports the registry when the application is built, so the list of atlases, their presets and their behavior are available at startup. The registry also holds the groups of the window of the atlases, which `AtlasPicker` shows.

An entry points to its configuration by `configPath`, relative to `configs/`. `loadAtlasConfiguration` in `src/services/atlas/atlas-config-loader.ts` reads this file the first time the atlas is used and keeps the result in memory by atlas id.

The default atlas is the entry with `isDefault`, or else the first entry. An atlas opens on its preset with `isDefault`, or else on its first preset (`getDefaultPreset`). The atlas `world` has no preset: it opens the free world, an empty composition where zones traced on the world become the entries (`isFreeWorld` of `src/core/atlases/utils.ts`). `getAvailableAtlasesGrouped` leaves it out of the list of the atlases, and the start selector of the editor, the gallery and the about page open it by their free world entry. [presets.md](presets.md) describes the presets.

## Configuration of an atlas

A configuration names the territories, their bounds and centers, the files of `src/public/data/` that the application loads (`dataSources`), the projection preferences and the territory collections. [scripts.md](scripts.md) describes the `extraction` field of a territory.

`territories` is a list or `*`. In a list, `id` is a Natural Earth id, or a compound id such as `620-20` for a territory that an extraction rule produces. `code` names the territory in the presets, the collections and the application. With `*`, the application loads every feature of the file named by `dataSources`, and the atlas has no `compositeTerritories`. `configs/atlases/world.json` is this case.

`loadAtlasConfig` in `src/core/atlases/loader.ts` converts the JSON file to the `AtlasConfig` type of the application.

`@atlas-composer/preset-library` publishes each configuration at `@atlas-composer/preset-library/atlases/<atlas>`, with its schema at `@atlas-composer/preset-library/schemas/atlas.schema`, and builds its territories with `buildTerritories`, which the preparation of the data calls too ([scripts.md](scripts.md)).

## Projection preferences

`projectionPreferences.recommended` lists definition ids of `src/core/projections/definitions/`, the projections that the projection menus mark as recommended. [projections.md](projections.md) describes the definitions and the recommendations.

## Territory collections

`territoryCollections` holds named sets. `configs/schemas/atlas.schema.json` gives their form.

`behavior.collectionSets` in the registry entry tells each part of the interface which set to use, by the name of the set:

- `territoryManager` gives the default grouping of `TerritorySetManager`. It names a `mutually-exclusive` set.

The grouping control offers every `mutually-exclusive` set of the atlas when there are several. The application reads a set of another `selectionType` too, and logs a message (`useCollectionSet`). When the atlas has collections and the entry names no set for the grouping, the view shows its territories in one group. An atlas without `territoryCollections` has no list in `TerritorySetManager`.

## Territories of a custom composite

`activeTerritoryCodes` of `src/stores/view.ts` holds the territories that the custom composite draws. `applyCompositionState` in `src/stores/composition.ts` fills it with the territories of the preset each time an atlas or a composite preset loads. `CompositeProjection` reads these codes at each build, and builds a sub-projection for each active territory whose parameters have a `projectionId`: the frames of the basemap, the borders, the graticule, the drag zones and the export read these sub-projections. Without an active territory, the map draws no territory, no frame, no border and no graticule, and the limits keep the rectangle of the canvas.

`TerritorySetManager` lists the territories of the geographic data, adds one with the `addTerritoryToComposite` action of the composition store and removes one with its `removeTerritoryFromComposite` action. A territory added without a `projectionId` receives `defaultTerritoryParameters` of `src/core/territories/territory-reset-service.ts`: the fallback projection, centered on the `center` of the territory in the atlas configuration, with the default layout. Its reset gives these parameters again. `filteredTerritories` of `src/stores/geoData.ts` keeps the territories of the active codes. `resetTransforms` of the composition store restores the territories of the preset.

## Translated names

`name`, `description`, `shortName`, `region` and each `label` accept a string or an object keyed by language, with `en` required. `resolveI18nValue` in `src/core/atlases/i18n-utils.ts` returns the value of the requested locale, then `en`, then the first key.

`loadAtlasConfiguration` keeps the territory names as written in the file, and the interface resolves them in the current locale; an exported preset holds the `en` value. `getAvailableAtlasesGrouped` passes no locale, and `useAtlasGroups` resolves the names of the atlases and of their groups in the current locale for the window of the atlases and the gallery.

## Controls

`src/views/MapView.vue` shows the map of the custom composite, with the toggles of the composition borders, the map limits and the graticule under it, and `EditorPanel`, the panel of the current step: `TerritorySetManager` at the step Zones, `GlobalProjectionControls` and `TerritoriesControl` at the step Composition. `AtlasStep`, at the step Atlas, holds `PresetSelector`. In the free world, `isFreeWorldMode` of `useViewState` hides `TerritorySetManager` and `PresetSelector`, which read the territories and the presets of an atlas.

## Adding an atlas

1. Find the Natural Earth ids and the polygon indices of the territories with `pnpm geodata:lookup` and `pnpm geodata:analyze`, as [scripts.md](scripts.md) describes.
2. Copy `configs/atlases/portugal.json` to `configs/atlases/<atlas>.json`, then replace its `id`, names, `dataSources`, `metadata`, `territories` and `territoryCollections`. Set `projectionPreferences` to the projections of the new atlas, and remove `projectionPreferences` when the atlas has neither a composite definition nor a recommended projection. [projections.md](projections.md) describes how to add one.
3. Add an entry to `configs/atlas-registry.json` with the same `id`, a `group`, a `sortOrder`, the `configPath` of the new file and the `behavior.collectionSets` of the new sets.
4. Create the presets in `configs/presets/<atlas>/<id>.json`, each with an id that starts with the atlas id, and declare them in the registry entry. The atlas needs exactly one preset with `isDefault`. [presets.md](presets.md) describes how to create a preset.
5. Run `pnpm geodata:prepare <atlas>`. The script reads the Natural Earth resolution at the end of the file names of `dataSources`, such as 50m in `world-territories-50m.json`, and the `Prepare geodata` step of `.github/workflows/deploy.yml` runs it on each atlas of the registry.
6. Add the flag of the atlas to `ATLAS_FLAGS` in `src/utils/atlas-icons.ts`.
7. Run `pnpm geodata:validate <atlas>`.
8. Regenerate the rendering reference of the new atlas, as [development.md](development.md) describes. `src/__tests__/view-rendering.spec.ts` fails on an atlas without reference.
9. Add a changeset for `@atlas-composer/preset-library`, whose catalog reads the registry, as [development.md](development.md) describes.
10. Open the new atlas with `pnpm dev`, then run `pnpm check`.
