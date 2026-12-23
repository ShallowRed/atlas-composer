# Development

## Toolchain and checks

Node is pinned in `.node-version` (used by mise and CI) and pnpm in `package.json` (`packageManager`, via corepack).

`pnpm-workspace.yaml` sets `trustPolicy: no-downgrade`: installs fail with `ERR_PNPM_TRUST_DOWNGRADE` when a package version has weaker publication provenance than a prior release. Compare releases before adding an exception to `trustPolicyExclude`.

`.github/workflows/check.yml` runs `pnpm check` (defined in `package.json`, including `knip.jsonc` for dead code and import cycles) and `pnpm audit --prod --audit-level=moderate`. Deploy and release workflows call `check.yml` first, so moderate or higher production advisories block both.

## Tests and references

`pnpm test` stubs geographic data loading, so it runs without `pnpm geodata:prepare`.

To regenerate layout rendering references in `src/__tests__/fixtures/view-rendering.json`:

```bash
UPDATE_VIEW_RENDERING=1 pnpm exec vitest run src/__tests__/view-rendering.spec.ts
```

This starts from an empty reference file and writes only the cases from that run. After adding an atlas, keep the new atlas keys and restore the others.

After an intentional change to geodata preparation, update snapshots with `pnpm exec vitest run scripts -u`.

## GIS and PROJ checks

`.github/workflows/gis.yml` validates `@atlas-composer/cli` GeoJSON outputs (world territories and every composite preset at 50m) using `scripts/check-gis.sh` (`ogrinfo` / GEOS validity and `tippecanoe` warnings). Locally, with `gdal-bin` and `tippecanoe` installed:

```bash
node packages/cli/dist/cli.js territories world > world.geojson
scripts/check-gis.sh world.geojson
```

The workflow also installs `proj-bin` and runs `packages/projection-loader/__tests__/neutral.spec.ts` with `REQUIRE_GIS_TOOLS=1`, checking each `describeComposite` PROJ pipeline via `cct` against d3 (1e-6 pixel tolerance; skipped locally when `cct` is absent).

## Commit authors

Commits carry the person who runs a coding agent, never Claude as author, committer or co-author:

- `.claude/settings.json` turns off the lines that Claude Code adds to commits and pull requests. The GitHub access of cloud sessions still ends the description of a pull request with a footer, which only an edit on GitHub removes. In a cloud session, where Git is configured as Claude, its startup hook sets the name and the `noreply` address of the GitHub account that runs the session, and enables `.githooks/pre-push`.
- `.githooks/pre-push` refuses to push a commit that names Claude. `git config core.hooksPath .githooks` enables it in a local clone.
- `.github/workflows/authorship.yml` checks the commits of each pull request.

The last two run `scripts/check-authorship.sh`, which recognizes Claude by its addresses.

## Publishing packages

Packages in `packages/` are published with [changesets](https://github.com/changesets/changesets). Run `pnpm changeset` for any PR modifying a published package and commit the generated file in `.changeset/`.

Packages can bundle `@atlas-composer/projection-core` and the functions of `@atlas-composer/specification`, such as `validateConfig` and `isZoneCode` (devDependencies), into `dist/`. A change to either requires a changeset for the changed package and for every package that bundles its code. A package that bundles only the types of `@atlas-composer/specification` takes the change at its next release.

On push to `main`, `.github/workflows/release.yml` runs `check.yml` and opens or updates the `chore: release packages` PR (`pnpm run version`). Merge it by rebase or squash so that title stays at `main`'s head: `build` then builds packages and `publish` requires approval in the GitHub `npm` environment before running `pnpm run release` with npm OIDC trusted publishing (`id-token: write`).

## Deployment

`.github/workflows/deploy.yml` builds and deploys `dist` to GitHub Pages on push to `main` after `check.yml`.

The build writes one HTML file per page of the application (`src/router/page-paths.ts`), and a second one in the folder of the same name when there is one, which GitHub Pages serves with the status 200, and `404.html` for the other addresses.

`pnpm basemaps:render` serves `dist` and pre-renders WebP relief images for the initial view of each atlas with a preset (failures warn and never block deployment). Locally, `pnpm build` then `pnpm basemaps:render` writes the `dev` cache for `pnpm preview`.

`pnpm build` injects a Content Security Policy `<meta>` tag via `scripts/vite-plugins.ts`, hashing inline scripts and allowing the addresses of each basemap source (`sourceAddresses` in `src/core/basemap/sources.ts`) and the other declared feeds in `connect-src`. Declare any new external host in an import-free `src/core/` module, add it to `scripts/vite-plugins.ts` and verify with `pnpm preview`.

## Debug logs

`src/utils/logger.ts` defines namespaced [debug](https://www.npmjs.com/package/debug) loggers (`ac:*`). `pnpm dev:debug` and the `dev:debug:*` scripts in `package.json` pass `VITE_DEBUG`, which `src/main.ts` copies into `localStorage.debug`. Reload once for `debug` to read the change, enable Chrome's Verbose console level, and adjust or clear it via `localStorage.debug` / `localStorage.removeItem('debug')`.
