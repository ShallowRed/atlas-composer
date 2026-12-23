# Atlas Composer

> Interactive editor and npm packages for composite map projections.

<p align="center">
  <img src="src/public/og-img.png" alt="Atlas Composer - Composite map projection editor" width="800" />
</p>

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE) ![Vue.js](https://img.shields.io/badge/Vue.js-3-4FC08D?logo=vue.js&logoColor=white) ![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white) ![D3.js](https://img.shields.io/badge/D3.js-7-F9A03C?logo=d3.js&logoColor=white)

A composite map displays distant territories together on one canvas, each with its own projection, scale and position.

## Editor

Open the [browser editor](https://shallowred.github.io/atlas-composer) to:

- start from a built-in atlas (for example France, USA or Europe) or trace custom zones on the world map;
- tune each territory's projection, scale and frame on the canvas;
- export the layout as JSON for `@atlas-composer/projection-loader`, or download the outlines as GeoJSON and the map as SVG or PNG.

## Local setup

Local development requires Node (`.node-version`) and pnpm (`packageManager` in `package.json`). Build the workspace packages and prepare at least one atlas before starting the dev server:

```bash
pnpm install
pnpm build:packages
pnpm geodata:prepare france
pnpm dev
```

The app runs at http://localhost:5173 (default atlas: `france`). See [docs/contributing.md](docs/contributing.md#geographic-data-scripts) to prepare other atlases.

## Packages

- [`@atlas-composer/projection-loader`](packages/projection-loader/) ([npm](https://www.npmjs.com/package/@atlas-composer/projection-loader)): loads exported JSON into a d3 projection or PROJ pipelines.
- [`@atlas-composer/preset-library`](packages/preset-library/) ([npm](https://www.npmjs.com/package/@atlas-composer/preset-library)): composite presets, atlas configs and `buildTerritories`.
- [`@atlas-composer/specification`](packages/specification/) ([npm](https://www.npmjs.com/package/@atlas-composer/specification)): JSON Schemas, TypeScript types and `validateConfig`.
- [`@atlas-composer/cli`](packages/cli/) ([npm](https://www.npmjs.com/package/@atlas-composer/cli)): outputs atlas GeoJSON, composed GeoJSON and PROJ pipelines.
- [`@atlas-composer/projection-core`](packages/projection-core/) ([npm](https://www.npmjs.com/package/@atlas-composer/projection-core)): low-level d3 stream multiplexing and projection composition utilities.

## Documentation

- [Architecture](docs/architecture.md): framing, layers, interface, packages and invariants.
- [Architecture decisions](docs/adrs.md): recorded decisions and rationale.
- [Contributing](docs/contributing.md): adding atlases, presets and projections, converting `d3-composite-projections` layouts and running geodata scripts.
- [Development](docs/development.md): toolchain, checks, GIS tests, releases, deployment and debug logs.

## Acknowledgments

Built on [d3-geo](https://github.com/d3/d3-geo) by [Mike Bostock](https://github.com/mbostock) (stream multiplexing derived from `geoAlbersUsa`) and inspired by [d3-composite-projections](https://github.com/rveciana/d3-composite-projections) by [Roger Veciana](https://github.com/rveciana). See [THIRD-PARTY-LICENSES.md](THIRD-PARTY-LICENSES.md).

## License

[MIT](LICENSE) © [ShallowRed](https://github.com/ShallowRed)
