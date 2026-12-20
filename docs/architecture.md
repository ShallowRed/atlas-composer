# Architecture

Atlas Composer combines a Vue application (Pinia stores and d3 rendering) with five npm packages in `packages/`. [adrs.md](adrs.md) records the decisions behind this structure.

## Framing

The maintainer set this framing on 2026-11-27, as a working hypothesis to revise when one of its signs appears or at the next architecture audit, including the split into four parts.

The project holds seven architecture characteristics: geometric accuracy, compatibility of the formats, safety of the dependencies, boundaries between modules, maintainability and rendering speed, which are critical, and a bilingual interface, which is kept. Accessibility is a horizon, the weight of the loader is secondary, and privacy is not critical.

The compatibility of the formats goes in two stages. While few projects reuse the packages, a breaking change is allowed and announced in the changelog. Each file carries the version of its format (`version`, `1.x` in `packages/specification/schemas/composite-projection.schema.json`), distinct from the npm version of `@atlas-composer/specification`: a change that makes the new schema refuse a valid file, or the old schema accept a file whose meaning changes, moves both to their next major version; an optional addition moves both to their next minor version. A use in production, a project that depends on the format or time spent on compatibility questions moves the project to the stable stage, with a deprecation period.

Each part has its own three priorities:

- The site, the editor and the examples: geometric accuracy, rendering speed and maintainability. The editor shows what the loader draws, which `src/__tests__/roundtrip-loader.spec.ts` checks to 1e-6 pixel; the accuracy concerns the projection, and the drawing may approximate (simplification to the pixel, reused relief image) without any approximation reaching an exported file. The rendering speed has no measure and is judged at acceptance; a slowness noticed there adds one. A shared link or an exported file may stop opening after a change of the format, while few projects use them.
- The format, `@atlas-composer/specification`: compatibility, accuracy (each parameter has a single meaning) and interoperability, since the neutral description of `describeComposite` targets PROJ.
- The libraries that applications load, `@atlas-composer/projection-core` and `@atlas-composer/projection-loader`: accuracy, compatibility and safety of the dependencies. They have no production dependency besides `d3-geo` as a peer of the loader, and adding one is the maintainer's decision. `size-limit` stays an error in `pnpm check`; raising the limit for a justified feature is allowed and written in the changeset.
- The data and the tool, `@atlas-composer/preset-library` and `@atlas-composer/cli`: accuracy, checked by `.github/workflows/gis.yml`, compatibility of the public preset ids and of the options of the CLI, and safety of the dependencies of the CLI.

The application is layered by technical role, as [Layers and rendering flow](#layers-and-rendering-flow) describes. A feature that touches every layer is the sign to revisit this first level, measured at the next audit. The loader is a microkernel: its core validates a file against the schema and composes the sub-projections, and the application that reuses it registers the projection factories. The preparation of the data is a pipeline from `configs/atlases/` and `world-atlas` to the topologies of the site and the geometries of the CLI, and a defect is fixed in the step that produces it.

## Layers and rendering flow

[AGENTS.md](../AGENTS.md) defines the boundaries of `src/core/`, `src/services/`, `src/stores/`, `src/composables/`, `src/components/` and `src/views/`, enforced by `eslint.config.js`, along with the `Result` error convention.

Each Pinia store in `src/stores/` holds one concept, and `src/stores/composition.ts` orchestrates actions that update several stores together. Because services import no store, store actions pass values and state providers to rendering services at call or creation time.

The editor follows four steps: Atlas, Zones, Composition and Export. An atlas opens on its default preset; the `world` atlas has no preset and opens the free world, where compositions come from zones traced on a plate carrée map. Rendering draws all active territories through every entry's sub-projection, matching `@atlas-composer/projection-loader`, over neighbor countries clipped to each frame. Geometries are simplified to pixel scale during rendering without altering exported files, and shared borders are drawn once from the TopoJSON mesh without Natural Earth antimeridian seams.

## Application and packages

The application depends on three workspace packages at runtime: `@atlas-composer/specification` provides the format schema, types and `validateConfig`; `@atlas-composer/projection-core` composes d3 sub-projections; and the examples page draws presets with `@atlas-composer/projection-loader`, whose bundle includes the first two packages. `@atlas-composer/preset-library` publishes a catalog built from `configs/atlas-registry.json`, along with the atlas configurations, their schema, the presets and `buildTerritories`. `@atlas-composer/cli` writes GeoJSON and PROJ pipelines from them.

The application and its tests resolve workspace packages through the `exports` field of each `package.json`, which points to `dist/`. After editing a package, run `pnpm build:packages` so the application picks up the change.

## Domain invariants

### Positioning parameters

Presets, application state, exported files and the loader all store d3 parameters (`rotate`, `center`, `parallels`) directly. Because `center` and `rotate` jointly define one position, updating either key replaces both together.

Cylindrical projections placed by `center` go through `placeCylindrical` of `@atlas-composer/projection-core`, matching the loader. Conic projections placed without a roll or by an automatic proposal sit on an upright globe (longitude in `rotate`, latitude in `center`) with standard parallels derived around the target latitude.

### Entry order and drawing order

A composition is an ordered list of atlas territories and traced zones. In an exported file, entry order determines which territory claims a coordinate first: nested zones precede the zones that contain them, and the free world's main map follows its insets so insets take priority over whole-world bounds.

In `@atlas-composer/projection-loader`, `invert` assigns a pixel to the last frame that contains it. The editor paints frames from back to front (main world map first, then containing zones before inner zones, then territories) so smaller insets render on top.

### Import, export and shared links

Shared URLs record the atlas, proposal inputs when active, and per-territory scale and translation overrides. Compositions with traced zones cannot be replayed from a URL alone, so the editor warns before replacing them.

On import, `readCompositeConfig` rewrites deprecated pre-1.1 export fields (`focusLongitude`, `focusLatitude`, `rotateGamma`, `projectionId`, `zoomLevel`, missing `referenceScale` or `canvasDimensions`) before calling `validateConfig`. `@atlas-composer/projection-loader` validates against the schema alone. Export writes either a JSON configuration or an image of the composed map (SVG at canvas size, or 2x PNG with a transparent background).
