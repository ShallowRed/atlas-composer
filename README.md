# Atlas Composer

> Interactive editor of composite map projections, with the libraries that draw its maps in other applications.

<p align="center">
  <img src="src/public/og-img.png" alt="Atlas Composer - Interactive composite map projection editor" width="800" />
</p>

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE) ![Vue.js](https://img.shields.io/badge/Vue.js-3-4FC08D?logo=vue.js&logoColor=white) ![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white) ![D3.js](https://img.shields.io/badge/D3.js-7-F9A03C?logo=d3.js&logoColor=white)

A composite map brings distant territories together on one map, each with its own projection, scale and position. France with its overseas territories is an example. Atlas Composer is an editor of such maps and a set of npm packages that draw them.

## Editor

The [Atlas Composer editor](https://shallowred.github.io/atlas-composer) runs in the browser. In the editor, a person can:

- start from an atlas, such as France with its overseas territories, or from the free world, where zones traced on the world become the insets of the composite;
- change the projections of the territories and their parameters and see the map update;
- move and resize the frames of the territories on the map;
- export a composite as JSON for `@atlas-composer/projection-loader`, or download the map as SVG or PNG.

## Running the editor locally

[AGENTS.md](AGENTS.md) describes the Node and pnpm versions. Build the workspace packages and prepare at least one atlas before starting the dev server:

```bash
pnpm install
pnpm build:packages
pnpm geodata:prepare france
pnpm dev
```

The server listens on http://localhost:5173. France is the default atlas. `pnpm geodata:prepare` prepares one atlas of `configs/atlas-registry.json` at a time ([docs/contributing.md](docs/contributing.md#geographic-data-scripts)).

## Packages

The packages in `packages/` are published on npm:

- [`@atlas-composer/projection-loader`](packages/projection-loader/) ([npm](https://www.npmjs.com/package/@atlas-composer/projection-loader)) reads an exported file and returns a d3 projection, or exports PROJ pipelines.
- [`@atlas-composer/preset-library`](packages/preset-library/) ([npm](https://www.npmjs.com/package/@atlas-composer/preset-library)) publishes the presets of the editor, such as `france-standard`, and a catalog that describes them.
- [`@atlas-composer/specification`](packages/specification/) ([npm](https://www.npmjs.com/package/@atlas-composer/specification)) defines the format of the exported file, with a JSON Schema, TypeScript types and a validation function.
- [`@atlas-composer/cli`](packages/cli/) ([npm](https://www.npmjs.com/package/@atlas-composer/cli)) writes the territories of an atlas as GeoJSON, places them in a composite projection, or outputs PROJ pipelines.
- [`@atlas-composer/projection-core`](packages/projection-core/) ([npm](https://www.npmjs.com/package/@atlas-composer/projection-core)) holds the functions that combine several d3 projections into one composite projection.

## Documentation

- [Architecture](docs/architecture.md): framing, workspace packages, layers and domain invariants.
- [Architecture decisions](docs/adrs.md): recorded decisions and their reasons.
- [Contributing](docs/contributing.md): adding an atlas, a preset or a projection, converting layouts from `d3-composite-projections`, and running geographic data scripts.
- [Development](docs/development.md): tests and references, GIS and PROJ checks, package releases, deployment and debug logs.

## Acknowledgments

Atlas Composer uses the work of two projects:

- [d3-geo](https://github.com/d3/d3-geo), by [Mike Bostock](https://github.com/mbostock). The stream multiplexing and the composition of projections in `@atlas-composer/projection-core` derive from `geoAlbersUsa`.
- [d3-composite-projections](https://github.com/rveciana/d3-composite-projections), by [Roger Veciana](https://github.com/rveciana), which applies the composite projection to several countries, and whose layouts several presets of the editor reproduce.

[THIRD-PARTY-LICENSES.md](THIRD-PARTY-LICENSES.md) gives the license of each project.

## License

[MIT](LICENSE) © [ShallowRed](https://github.com/ShallowRed)
