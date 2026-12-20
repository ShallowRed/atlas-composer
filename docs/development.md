# Development

[AGENTS.md](../AGENTS.md) describes the toolchain, `pnpm check` and code boundaries.

## Tests and references

Unit tests are in `__tests__/` folders beside their modules, and `pnpm test` runs without `pnpm geodata:prepare`. Run a single spec with:

```bash
pnpm exec vitest run src/__tests__/format-verdicts.spec.ts
```

To regenerate the default layout rendering references in `src/__tests__/fixtures/view-rendering.json`:

```bash
UPDATE_VIEW_RENDERING=1 pnpm exec vitest run src/__tests__/view-rendering.spec.ts
```

The command starts from an empty reference, so it writes the cases of that run only. After adding an atlas, keep the new atlas keys and restore the others.

After an intentional change to geodata preparation, update the snapshots of `scripts/__tests__/prepare-geodata.spec.ts` with `pnpm exec vitest run scripts -u`.

`src/__tests__/documentation.spec.ts` checks relative links, repository paths, code identifiers and `pnpm` scripts in `AGENTS.md`, `README.md` and `docs/*.md`.

## GIS and PROJ checks

`.github/workflows/gis.yml` checks `@atlas-composer/cli` GeoJSON outputs (world territories and every composite preset at 50m) with `scripts/check-gis.sh` (`ogrinfo` / GEOS validity and `tippecanoe` warnings). To run it locally with `gdal-bin` and `tippecanoe` installed:

```bash
node packages/cli/dist/cli.js territories world > world.geojson
scripts/check-gis.sh world.geojson
```

The same workflow installs `proj-bin` and runs `packages/projection-loader/__tests__/neutral.spec.ts` with `REQUIRE_GIS_TOOLS=1`, comparing each `describeComposite` PROJ pipeline through `cct` against d3 (1e-6 pixel tolerance). Without `REQUIRE_GIS_TOOLS=1`, `pnpm test` skips the `cct` comparison when `cct` is absent.

## Publishing packages

Packages in `packages/` are published to npm with [changesets](https://github.com/changesets/changesets). For any pull request that modifies a published package, run `pnpm changeset` and commit the generated file in `.changeset/`. `.changeset/config.json` ignores the private root package `atlas-composer`.

Because packages can bundle `@atlas-composer/projection-core` as a devDependency into their `dist`, a change to `projection-core` needs a changeset for `projection-core` and for every package whose `dist` bundles the changed code.

On push to `main`, `.github/workflows/release.yml` runs `check.yml`, then opens or updates the `chore: release packages` pull request (via `pnpm run version`). Merge it by rebase or squash so its title remains at the head of `main`: the `build` job then builds the `dist` folder of each package and `publish` waits for approval in the GitHub `npm` environment before running `pnpm run release` with npm OIDC trusted publishing (`id-token: write`).

## Deployment

`.github/workflows/deploy.yml` deploys the site to GitHub Pages on push to `main`. After `check.yml`, it builds the packages, prepares geodata for every atlas in `configs/atlas-registry.json`, builds the site, runs `pnpm basemaps:render` and publishes `dist`.

`pnpm basemaps:render` serves `dist` and pre-renders WebP relief images for the initial view of each atlas that has a preset, omitting views that fail so caching never blocks deployment. Locally, `pnpm build` followed by `pnpm basemaps:render` writes build `dev`, served by `pnpm preview`.

`pnpm build` injects a Content Security Policy `<meta>` tag through `scripts/vite-plugins.ts`, hashing inline scripts and allowing in `connect-src` the tile URL prefixes of raster basemaps and the origins of vector basemaps and other declared feeds. To fetch from a new external host, declare its URL in an import-free module of `src/core/`, add it to `scripts/vite-plugins.ts`, and verify with `pnpm preview`.

## Debug logs

`src/utils/logger.ts` declares namespaced [debug](https://www.npmjs.com/package/debug) loggers (`ac:*`):

```typescript
import { logger } from '@/utils/logger'

const debug = logger.parameters.manager

debug('Skipping territory %s', territoryCode)
```

`pnpm dev:debug` starts Vite with `VITE_DEBUG=ac:*`, and the `dev:debug:*` scripts in `package.json` narrow the namespace. `src/main.ts` copies `VITE_DEBUG` into `localStorage.debug`; reload the page once so `debug` picks it up, and enable Chrome's Verbose console level. To change or clear the filter in the browser console and reload:

```javascript
localStorage.debug = 'ac:*,-ac:data:*'
localStorage.removeItem('debug')
```
