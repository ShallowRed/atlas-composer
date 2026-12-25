# Architecture decisions

This document records structural decisions and their rationale. See [architecture.md](architecture.md#layers-and-boundaries) for the resulting code boundaries.

## Application state is in Pinia stores

State is stored in Pinia stores under `src/stores/`. Vue reactivity updates views directly from store state, and Pinia actions group business logic with devtools inspection.

## One concept per store

Each store owns one domain concept (`atlas` for the selected atlas and config, `projection` for reference scale and canvas, `view` for active territories and available projections). Cross-store actions (atlas initialization, import, preset loading) are in `src/stores/composition.ts`, and `pnpm check:dead-code` rejects import cycles.

## Domain IDs use branded types

`AtlasId`, `ProjectionId`, `PresetId` and `TerritoryCode` (`src/types/branded.ts`) are branded strings so TypeScript catches mismatched IDs at compile time with zero runtime cost.

## Use cases are store actions, and services import no store

State-reading or state-writing use cases are store actions (with `useUrlState` calling them from the UI layer to open and copy links). Actions pass plain values to services; a service may own internal state (for example `ProjectionParameterManager` owned by the parameters store). `eslint.config.js` enforces one-way dependencies, and services remain testable with plain arguments.

## Projection preferences belong in atlas configs

Each atlas declares its recommended projections in `projectionPreferences` inside `configs/atlases/<atlas>.json` (`configs/schemas/atlas.schema.json`). `eslint.config.js` blocks `src/core/projections/` from importing `src/core/atlases/`, and callers pass those recommendations via `ProjectionFilterContext`.

## Expected failures return Result with typed errors

Expected failures return `Result<T, E>` with a typed error ([architecture.md](architecture.md#layers-and-boundaries)). Function signatures declare failure modes, callers switch on error `code`, and `useErrorMessage` translates messages in the UI so `src/core/` and `src/services/` stay free of i18n imports.

## Positioning uses d3 parameters end to end

Presets, app state, exports and the loader store d3 `rotate`, `center` and `parallels` directly. Import and export share one model, d3 configs keep their exact meaning (e.g. Alaska using both `center` and `rotate` in `configs/presets/usa/usa-adjusted.json`), and the loader applies parameters without per-family logic. Family-specific rules stay in `src/core/positioning/`, and `eslint.config.js` rejects deprecated positioning fields elsewhere ([architecture.md](architecture.md#positioning-parameters)).

## The history keeps states, not commands

Undo and redo apply a whole `CompositionState` instead of the inverse of each action. Components write to several stores directly, so inverse commands would have to cover each of these writes, while a state reuses the path of the presets and of the saved composition. The states share the entries, the reference and the proposal, which the stores replace at each change, and the history keeps the last 100 steps.

## Registry preset IDs are the public IDs

Each preset `id` in `configs/atlas-registry.json` matches its filename `configs/presets/<atlas>/<id>.json` and its public ID in `@atlas-composer/preset-library`. `packages/preset-library/src/index.ts` builds the catalog from the registry, and `pnpm geodata:validate --all` verifies IDs and paths.

A preset keeps the IDs under which it was published in `formerIds`. Shared links, saved compositions, the functions of the package and the CLI open it by any of them, through `findPresetById` in the app and `getPresetMetadata` in the package. The import of a JSON file by its path takes the current ID only.

## The loader validates with the schema alone

`ProjectionLoader` runs `validateConfig` from `@atlas-composer/specification` and throws `ConfigValidationError` on schema failure. `src/__tests__/format-verdicts.spec.ts` checks that specification, app and loader agree on every fixture. Pre-1.1 app exports are upgraded on import by `readCompositeConfig` ([architecture.md](architecture.md#import-export-and-shared-links)) and rejected by the loader.
