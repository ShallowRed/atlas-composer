# Projections

Each projection of Atlas Composer is a definition in `src/core/projections/definitions/`. `projectionRegistry`, in `src/core/projections/registry.ts`, registers the definitions of `ALL_PROJECTIONS` when the module loads. [atlases.md](atlases.md) describes the projection preferences of an atlas, and [d3-to-atlas-parameter-mapping.md](d3-to-atlas-parameter-mapping.md) gives the conversion of the parameters of `d3-composite-projections`.

## Definitions

`ProjectionDefinition`, in `src/core/projections/types.ts`, describes one projection. The presets and the atlas configurations name a projection by its `id`. `projectionRegistry.get` also resolves each entry of `aliases`, and ignores the case of the name. `name` and `description` are translation keys of `src/i18n/locales/en.json` and `src/i18n/locales/fr.json`.

`create` returns a new d3 projection. `ProjectionFactory.create`, in `src/core/projections/factory.ts`, calls it and applies `defaultParameters`, which the given parameters override.

`supportsComposite`, in `capabilities`, tells whether the menu of a territory offers the projection: `ProjectionUIService` passes it to `projectionRegistry.filter` in `requiredCapabilities`. The registry also holds the projections of `PROJECTION_CATALOG` that the menu does not offer, such as `natural-earth` and `orthographic`, so that a file that names one of them imports.

## Families and categories

`family` describes the geometry of the projection. Its values come from `@atlas-composer/specification`, and a composite preset writes the family of each territory. The positioning parameter and the constraints of the parameter registry depend on the family, as the next sections describe.

`category` groups the projections in the menus: `ProjectionUIService.getProjectionGroups` makes one group per category. The category `WORLD` holds `natural-earth` and `equal-earth`, of the family `PSEUDOCYLINDRICAL`.

## Recommendations

`projectionRegistry.recommend` filters the definitions like `filter`, computes a score for each one and returns them by decreasing score.

- Each definition starts at 50.
- A definition listed in `ProjectionFilterContext.recommended` gains 40.

The level follows from the score: `excellent` from 80, `good` from 60, and `usable` below. `projectionRecommendations` of `src/stores/view.ts` passes the `recommended` list of the atlas to `ProjectionUIService.getProjectionRecommendations`. In the application, a projection is therefore `excellent` when the atlas recommends it and `usable` in the other cases. `useProjectionRecommendations` gives the badge and the color of each level in `ProjectionDropdown`.

## Positioning with center and rotate

The presets and the stores hold the d3 values: `center` is `[longitude, latitude]` and `rotate` is `[λ, φ, γ]`. `src/core/positioning/` holds the rules that use them to position the territories of a custom composite.

`getPositionParameter` gives the parameter that a control edits: `center` for the `CYLINDRICAL` family, and `rotate` for the other families. A conic that turns the globe by its longitude alone also shows its `center`, which holds the latitude of its target point, and a change of its roll moves this center so that the map turns around the same point.

A territory whose file or preset leaves out `center` keeps the center of its d3 factory, as in the loader: `extractTerritoryParameters` writes this center when it reads the file, `[0, 13.9389]` for `conic-equidistant` and `[0, 33.6442]` for `conic-equal-area`. `applyPositioning` passes `center` and `rotate` to d3, with zeros for a missing value, through `placeCylindrical` of `@atlas-composer/projection-core`, as the loader does: a `mercator` or an `equirectangular` placed by its center, with a missing `rotate` or a `rotate` whose values are all zero, and without `clipAngle`, turns by minus the longitude of its center and has its cut on the opposite meridian. `CompositeProjection` keeps the `center` and `rotate` of the parameters for the export, so the file holds the values of the store.

On a conic projection, `applyPositioning` sets `parallels`. Without a value, `getDerivedParallels` gives the latitude of the target point plus and minus 2 degrees. At a target latitude of 0, the projection keeps its parallels.

When a territory changes family, `changeTerritoryProjection` of `src/stores/parameters.ts` calls `placeTerritory`, which writes the same target point in the parameter of the new family. A conic without a roll gets the longitude of this point in `rotate` and its latitude in `center`, so that its parallels are those of the globe; the proposal of a composition places its conics in the same way. [architecture.md](architecture.md) describes the parameters of a territory.

## Clip extent and fit

The `pixelClipExtent` of a territory is `[x1, y1, x2, y2]`, in pixels relative to the translation of the territory. `CompositeProjection.build`, in `src/services/projection/composite-projection.ts`, reads the parameters of each territory from `ProjectionParameterProvider`, and `applyRenderingParameters` of `@atlas-composer/projection-core` turns `pixelClipExtent` into the d3 `clipExtent`. The rectangle depends on the translation alone: a change of `rotate`, `center` or `scaleMultiplier` moves the map inside a fixed rectangle. A territory without `pixelClipExtent` is clipped to the projected corners of its `bounds`.

`useClipExtentEditor` draws the corners of the selected territory, and a drag moves a corner by steps of 5 pixels. `ProjectionLoader` divides the values by `referenceScale`, so the clipping follows the size requested from the loader.

The territories of a custom composite are positioned by their scale and their translation, as [presets.md](presets.md) describes.

## Parameter registry

`parameterRegistry`, in `src/core/parameters/parameter-registry.ts`, holds the description of each parameter, and `src/core/parameters/parameter-definitions.ts` registers these descriptions. `familyConstraints` gives, for one family, the relevance of the parameter, its bounds, its step and an optional validation function. `getDefaultValue` reads the value that a control shows when the parameter is missing. `getConstraintsForFamily` treats a parameter without an entry for the family as irrelevant.

The relevance of `center` and `rotate` comes from `usesPositionParameter`, so `center` is relevant for the `CYLINDRICAL` family, and `rotate` for the `CYLINDRICAL`, `PSEUDOCYLINDRICAL`, `CONIC` and `AZIMUTHAL` families. The fields of the panel bound the `center` of a conic, which `validateParameters` leaves out.

`validateParameters` checks the relevant parameters of a family and returns a list of `ParameterIssue`. `requiresPreset` applies to the presets, as [presets.md](presets.md) describes, and `extractTerritoryParameters` keeps the exportable parameters of a territory.

## Adding a projection

1. Add a `ProjectionDefinition` to a file of `src/core/projections/definitions/` whose array is part of `ALL_PROJECTIONS`.
2. Add the keys of `name` and `description` to `src/i18n/locales/en.json` and `src/i18n/locales/fr.json`.
3. When the definition has `supportsComposite`, a composite preset can use it and the export writes it. Add its id and its family to `PROJECTION_CATALOG` in `packages/specification/src/catalog.ts`, and its factory under the same id to `d3ProjectionFactories` in `packages/projection-loader/src/d3-projection-helpers.ts`. `src/__tests__/projection-catalog.spec.ts` compares the definitions, the catalog and the factories. Add a changeset for `@atlas-composer/specification` and `@atlas-composer/projection-loader`, as [development.md](development.md) describes.
4. To recommend the projection for an atlas, add its id to `projectionPreferences.recommended` in the configuration of the atlas.
5. Run `pnpm check`.
