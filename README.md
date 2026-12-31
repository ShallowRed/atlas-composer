# Atlas Composer

A composite map shows territories far from each other together, each with its own projection, scale and position. Atlas Composer is an editor for these maps, with npm packages to draw them with your own data in D3, Observable Plot and GIS tools.

[Open the editor](https://shallowred.github.io/atlas-composer/) · [Atlases](https://shallowred.github.io/atlas-composer/atlas) · [Examples](https://shallowred.github.io/atlas-composer/examples) · [Observable notebook](https://observablehq.com/@shallowred/atlas-composer)

<p align="center">
  <img src="src/public/og-img.png" alt="Map of the Hexagon and Corsica, with Guadeloupe, Martinique, French Guiana, Mayotte and Réunion in frames" width="800" />
</p>

## Editor

- Start from a built-in atlas (for example France, Japan, Africa or Pacific Islands) or trace your own zones in the free world, with borders following de facto control or United Nations maps.
- Add zoomed insets over a territory or a zone, and set the projection, scale and frame of each one.
- Choose a basemap (relief, satellite imagery or street map) and display frame labels, borders, graticules and France department boundaries.
- Save the composition as JSON for `@atlas-composer/projection-loader`, share the full composition with a link, or download the outlines as GeoJSON and the map as SVG or PNG.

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
