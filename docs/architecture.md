# Architecture

Atlas Composer combines a Vue 3, Pinia and d3 editor with five npm packages in `packages/`. See [adrs.md](adrs.md) for the rationale behind structural decisions.

## Framing

The maintainer set this framing on 2026-11-27, and its rule on aberrant files on 2026-12-23, as a working hypothesis, to revisit when one of the triggers below appears or at the next architecture audit (including the split into four parts).

The critical characteristics are geometric accuracy, format compatibility, dependency safety, module boundaries, maintainability and rendering speed. A bilingual interface is maintained; accessibility is a target; loader bundle weight is secondary; privacy is not critical.

Format compatibility has two stages. While adoption is low, breaking changes are allowed and announced in the changelog. Each file carries its format `version` (`1.x` in `packages/specification/schemas/composite-projection.schema.json`), separate from `@atlas-composer/specification`'s npm version: a change that makes the new schema reject a valid file, or changes the meaning of an accepted file, bumps both major versions; an optional addition bumps both minor versions. A file is aberrant when it holds a coordinate that designates no place on the globe, such as bounds beyond 180° of longitude, or a size that no real composition reaches, such as more than 1000 territories. Rejecting it is a fix: it bumps the npm major version alone, and the changelog names what is rejected. The files of `packages/specification/__tests__/fixtures/valid` are the reference for this distinction: a change that rejects one of them bumps both major versions. Production use, downstream dependence on the format or recurring compatibility work moves the project to a stable stage with a deprecation window.

Priorities by part:

- Site, editor and examples: geometric accuracy, rendering speed and maintainability. Editor projections match the loader within 1e-6 pixel (`src/__tests__/roundtrip-loader.spec.ts`); drawing may approximate (pixel simplification, cached relief images) without affecting exported files. Rendering speed is judged at acceptance and measured if slowness appears. Shared links and exports may break across format changes while adoption stays low.
- Format (`@atlas-composer/specification`): compatibility, accuracy (one unambiguous meaning per parameter) and interoperability (neutral PROJ output from `describeComposite`).
- Runtime libraries (`@atlas-composer/projection-core`, `@atlas-composer/projection-loader`): accuracy, compatibility and dependency safety. They have no production dependencies beyond `d3-geo` as a loader peer dependency; adding one requires maintainer approval. `size-limit` stays an error in `pnpm check`; raising the limit for a justified feature is allowed and documented in its changeset.
- Data and CLI (`@atlas-composer/preset-library`, `@atlas-composer/cli`): accuracy (verified by `.github/workflows/gis.yml`), compatibility of public preset IDs and CLI options, and CLI dependency safety.

The app is layered by technical role ([Layers and boundaries](#layers-and-boundaries)); a feature touching every layer is the signal to revisit that split at the next audit. The loader is a microkernel: its core validates configs and composes sub-projections while callers register projection factories. Data preparation is a pipeline from `configs/atlases/`, `configs/coastlines.json`, `configs/un-borders.json` and `world-atlas` to site topologies and CLI GeoJSON; defects are fixed in the step that produces them. `src/public/france-departments.json`, which `scripts/dev/fetch-departments.ts` writes, goes to the site as it is.

## Layers and boundaries

`eslint.config.js` enforces one-way dependencies from UI down to domain:

- `src/core/`: framework-free domain logic without I/O (registries, projections, positioning, preset conversion, zones, geometry, basemap math). No Vue, vue-i18n, Pinia, stores, services, `fetch`, `localStorage` or `sessionStorage`.
- `src/services/`: I/O and rendering (configs, geodata, d3 rendering, files). `src/services/export/geojson-export-service.ts` is the only file that imports `@atlas-composer/cli`; `src/stores/geoData.ts` loads it at the first export. No Pinia, stores, `src/i18n/`, vue-i18n or UI imports; actions pass the locale as an argument. `JsonFileLoader` reads the site's JSON files, `src/services/atlas/explanations-loader.ts` reads the statements of `configs/explanations/`, `src/services/rendering/elevation-tiles.ts` reads the altitudes of the relief without a canvas, `src/services/storage/` reads and writes the saved composition and the refusal to be counted in the browser storage, and `src/services/telemetry/` sends the audience events and the error reports.
- `src/stores/`: Pinia state and use cases (one concept per store), reading locale from `src/i18n/`. Cross-store actions are in `src/stores/composition.ts`, which imports the other stores; cycles fail `pnpm check:dead-code`. `src/stores/saved-composition.ts` reads the `geoData` and `ui` stores to write the saved composition; `src/stores/composition.ts` imports it, and the reverse import would form a cycle. `src/stores/departments.ts` holds the setting of the departments and reads their boundaries when it is first switched on. `src/stores/history.ts` holds the steps of undo and redo under the same constraint. `src/stores/telemetry.ts` is the only way to the audience measurement and to the error reports for the other layers, and imports no store. `exportConfiguration` in `src/stores/geoData.ts` reads the stores whose state makes up the composition file, and `exportGeoJson` composes the outlines from this file.
- `src/composables/`: UI logic; may call `src/services/rendering/` only.
- `src/components/` and `src/views/`: DOM rendering; no service imports.

Tests under `__tests__/` combine layers freely. Store actions pass values and state providers to rendering services.

Expected failures (files, network, imports) return `Result<T, E>` (`src/core/types/result.ts`) with typed errors (`src/core/types/errors.ts`), translated in the UI by `useErrorMessage`. Programming errors throw `Error`. A `catch` converts browser or library exceptions, ignores unreadable URL params or bounds a use case. `eslint.config.js` rejects `success` and `isValid` fields.

The editor has four steps: Atlas, Zones, Composition and Export. Built-in atlases open on their default preset; `world` has no preset and opens the free world, where compositions come from zones traced on a plate carrée map, and where the person chooses the borders of the countries: de facto control, or the maps of the United Nations. `src/stores/borders.ts` holds this rule, `setBorderRule` of the composition store changes it, and the other atlases keep de facto control. Rendering draws active territories, and the territories without entry of an atlas that has a zone, through every entry's sub-projection over clipped neighbor countries, keeps the path of each territory in its own entry and draws any other repeated path once, and draws shared borders once from the TopoJSON mesh without Natural Earth antimeridian seams.

## Interface

The app uses daisyUI 5 components first, then Tailwind utilities with daisyUI color tokens. `src/styles.css` loads the `light` theme, which defines `--border`, `--depth`, `--radius-box` and `--radius-field`. Borders, radii and shadows come from daisyUI components or theme utilities (`border-(length:--border)`, `rounded-box`, `rounded-field`), because fixed utilities (`border`, `border-2`, `rounded-lg`, `shadow-md`) ignore the theme.

- Page background is `bg-base-200`, and page blocks are `card card-border bg-base-100` (border colors set in `src/styles.css`). Header and footer are `bg-base-100` with a bottom or top border. In the editor, map and panel share one surface under the step tabs.
- Inside a surface, blocks have no border or shadow except drop zones (`card card-dash`): field groups use `fieldset` with `fieldset-legend`, rows use `list` with `list-row`, and asides use `bg-base-200 rounded-box`. Overlays use `modal-box`, or `dropdown-content` with `shadow-sm`.
- Editor steps use `tabs tabs-lift`; compact choices inside a surface use `tabs tabs-box tabs-sm`. Active navigation or list items are `menu` items with `aria-current` (styled in `src/styles.css`): a light primary fill in a list, primary text alone in a `nav`. Tiles that present a choice have an inner ring, `inset-ring-primary` on the chosen one.
- A page with several sections uses `SidebarLayout`: its navigation on the left, with the section being read in `text-primary`, and below `lg` behind a button that names this section. `ExampleFigure` puts every setting of a map on its right, and below it under `xl`. A choice and what it changes stay on the screen together: the page of an atlas has one map with three views, the choice of the view on its edge and the name of the chosen territory beside this territory. Its texts stand below, for reading only. A choice among a few options with long names uses `ChoiceList`, a group of `radio`.
- On/off settings use `toggle`, multi-select inputs use `checkbox`, default actions use `btn`, primary screen or dialog actions use `btn-primary`, stateful buttons use `btn` with `aria-pressed`, and cancellations or row actions use `btn-ghost`.
- An icon goes with an export, a download, a copy or a share, with the arrow of a link or of a next step, with a tile that presents a choice or a feature, and with a state. A button that holds an icon alone has an accessible name. Field labels, window titles, resets and named entries of the header have no icon.
- A title stays close to its text: `gap-1` between the title of a card and its description, `gap-2` between that title and a list or controls, `gap-3` under the title of a page, and the `description` prop of `PanelSection` in the editor panel.
- State colors (`info`, `success`, `warning`, `error`) go on a background or an icon. Text on a light background keeps `text-base-content`, because these colors have a contrast below 3 there.

### Pages and addresses

`src/router/page-paths.ts` holds the address of each page of the site, with one per atlas of the registry that has a preset. The router and `pageFilesPlugin` (`scripts/vite-plugins.ts`) read this list: GitHub Pages serves an address only when the build has written its HTML file.

## Workspace packages

The app depends at runtime on `@atlas-composer/specification` (schema, types, `validateConfig`), `@atlas-composer/projection-core` (sub-projection composition) and `@atlas-composer/projection-loader` (examples page and GeoJSON export; its bundle includes the first two). It loads `@atlas-composer/cli/compose` at a GeoJSON export. `@atlas-composer/preset-library` publishes a catalog built from `configs/atlas-registry.json`, the atlas configs and schema, the presets, the coasts of the islands and `buildTerritories`. `@atlas-composer/cli` writes GeoJSON and PROJ pipelines from them.

Workspace imports resolve through each package's `exports` field (`dist/`). Run `pnpm build:packages` after editing a package.

## Domain invariants

### Positioning parameters

Presets, app state, exports and the loader store d3 parameters (`rotate`, `center`, `parallels`) directly. Because `center` and `rotate` jointly define one position, updating either key replaces both together.

Center-placed cylindrical projections go through `placeCylindrical` in `@atlas-composer/projection-core`, matching the loader. Conic and transverse Mercator projections placed without a roll or by an automatic proposal sit on an upright globe (longitude in `rotate`, latitude in `center`): the longitude is the central meridian of a transverse Mercator, and the standard parallels of a conic are derived around the target latitude.

### Entry order and drawing order

A composition is an ordered list of atlas territories and traced zones. In an exported file, entry order determines which territory matches a coordinate first: nested zones precede containing zones, and the free world's main map follows its insets so insets take priority over whole-world bounds.

In `@atlas-composer/projection-loader`, `invert` picks the last frame covering a pixel. The editor paints frames from back to front: main world map first, then containing zones before inner zones, then territories, then the zones traced on a territory, so that an inset stays above the map that it enlarges.

`isInsetOf` in `packages/specification/src/zone.ts` tells which maps a zone enlarges: the active entries whose bounds contain it. The drawing order, the dotted outline of an inset on these maps, the level of detail of the territories in an inset, the maps of the Atlas page and the GeoJSON export follow it. Outside the free world, `addZone` places an inset against the right edge of the canvas, and `widenCanvas` in `src/core/presets/composition-state.ts` makes room on the right when frames take both halves of this edge. An inset goes over a main map that the right edge of the canvas cuts, as in Portugal.

`useInsetTracing` handles the rectangle that a person traces on the map, and `boxUnderRect` in `src/services/rendering/inset-tracing.ts` turns it into bounds through the projection of the highest frame under its center.

### Undo and redo

A step of the history is a `CompositionState`, read from the stores by `src/stores/history.ts` and applied by `applyCompositionState`, as for a preset, a file or the saved composition. State added to the composition file must enter both: `src/stores/__tests__/composition-file-actions.spec.ts` checks that undo and redo give back the exact file around each action that changes it.

`useCompositionHistory` records a step 400 ms after the last change, and before each press of the pointer; a whole drag is one step. The history belongs to the open composition: each opening of an atlas or of the free world starts another one, and the browser storage does not keep it.

### Audience measurement

The published site posts its page views and the actions of the `AudienceAction` catalogue (`src/core/telemetry/audience.ts`) to the author's Umami server, without cookie or script. It sends the declared path of the route, the `utm_source` and `utm_campaign` labels, the origin of the previous site, the language of the browser, identifiers of the registry and listed values: the address of a shared link, a zone name or a file name never enters an event. `src/core/telemetry/endpoints.ts` holds the server, the website identifier and the hosts whose visits count, and `scripts/vite-plugins.ts` reads the server for the Content Security Policy. A new measured value also enters the list of `src/views/PrivacyView.vue`, where a visitor can refuse to be counted.

### Error reports

The published site sends its unexpected errors to the author's GlitchTip server: an exception that no code handles, and one that a `catch` turns into a generic message (`reportError` of `src/stores/telemetry.ts`). A failure that has its own code, such as an unreachable file, is told to the person and stays in the browser. `src/services/telemetry/error-reporting.ts` leaves out the errors of the browser, of its extensions and of the network, sends at most ten different errors per load of the page, and loads `error-client.ts` with the library at the first one. `keptErrorEvent` (`src/core/telemetry/error-event.ts`) rebuilds each report from a list of fields: type, message and stack of the exception, declared path of the route, browser and commit of the site; a new field also enters the list of `src/views/PrivacyView.vue`. A message goes to the server, so it holds identifiers and never a text that the person wrote.

### Import, export and shared links

A shared link holds the whole composition: the atlas in the query, and in the fragment (`#composition=`) the file of `exportConfiguration`, compressed by `src/core/view/packed-composition.ts`. The browser does not send a fragment to the server, and the zlib checksum refuses a link that was cut or changed on its way: the editor then opens the default map of the atlas and shows a message that stays. `startMapView` reads the file as it reads a saved composition, and `compositionStateFromConfig` leaves out a proposal when one of its codes is no entry of the file, or is neither a territory of the atlas nor a zone with bounds. `parseSharedLink` also reads the links copied before this format, whose query encodes a preset, the inputs of a proposal and the scale and translation of each territory; without preset, they open the default preset of the atlas.

The editor keeps its last composition in the browser storage for 30 days, as a composition file, and opens it when the address holds no link. It warns before an action replaces traced zones in the tab, and before leaving with changes that the storage does not hold. It never writes a file that it would refuse to reopen. An opened link takes precedence over the saved composition and leaves the address after its opening; the first change then replaces the saved composition. After a failed opening, the settings are disabled and the error message has a button that opens the address again. In both cases, the editor asks before it replaces a saved composition with traced zones. It offers to download a saved composition that it cannot read, and leaves it in the storage until the person closes that window.

The `editor` field of a composition file holds the state of the editor beside `territories`: the unchecked territories, the box traced for the main map of the free world, the proposal, the state that the editor's Reset all returns to (`editor.reference`), the zones that come from a preset's layout (`editor.layoutZones`), the preset (`editor.presetId`) and the borders of the free world (`editor.borders`, absent for de facto control). `exportConfiguration` writes all of them; the export dialog applies `exportedFile`, which leaves out `reference`, `layoutZones` and `presetId`. An import reopens the unchecked territories, the traced box and the borders, ignores the proposal and these three, and Reset all returns to the active territories and the canvas of the file.

The GeoJSON export holds the outlines of the checked territories, each at the place of its frame and once more in each inset that shows a part of it, through `composeTerritories` of `@atlas-composer/cli`. The largest frame keeps its longitudes and latitudes, and the other frames get those of their place around it. A frame beside a map of the whole world has no such place: the file then has the coordinates of the page. `coordinateSpace` at the root of the file tells which, and the editor shows a message in the second case. `attribution` cites the sources of the outlines. `src/core/view/attribution.ts` holds this text, and composes the attribution of a map from its basemap and its outlines: the line under the map follows the display settings.

On import, `readCompositeConfig` upgrades deprecated pre-1.1 fields (`focusLongitude`, `focusLatitude`, `rotateGamma`, `projectionId`, `zoomLevel`, missing `referenceScale` or `canvasDimensions`) in `territories`, `editor.uncheckedTerritories` and `editor.reference.territories` before calling `validateConfig`, and gives an unknown arrangement or scale mode of `editor.proposal` its first option. `@atlas-composer/projection-loader` validates against the schema alone. Export outputs JSON, or the map in SVG at canvas size or in PNG at twice this size, with a transparent background. With a basemap or outlines, the image is higher: `ImageExportService` writes the attribution of those drawn on the map on a white band under it.
