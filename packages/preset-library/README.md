# @atlas-composer/preset-library

> Composite map presets of Atlas Composer.

This package publishes the presets of the Atlas Composer app, such as France with its overseas territories or the USA with Alaska and Hawaii, and a catalog that describes them. A `composite-custom` preset is a configuration of `@atlas-composer/specification`, which `@atlas-composer/projection-loader` turns into a d3 projection.

## Installation

```bash
npm install @atlas-composer/preset-library @atlas-composer/projection-loader d3-geo
```

## Usage

```typescript
import { getPreset } from '@atlas-composer/preset-library'
import { ProjectionLoader } from '@atlas-composer/projection-loader'
import { d3ProjectionFactories } from '@atlas-composer/projection-loader/helpers'
import * as d3 from 'd3-geo'

const loader = new ProjectionLoader()
loader.registerAll(d3ProjectionFactories)

const config = await getPreset('france-standard')

if (config) {
  const projection = loader.load(config, { width: 800, height: 600 })
  const path = d3.geoPath(projection)
}
```

`loader.load` validates the configuration and throws a `ConfigValidationError` for a configuration that the format refuses. `validateConfig` of the loader returns `{ valid, errors, warnings }` without throwing.

`listPresets()` returns every preset, and its options filter them:

```typescript
import { listPresets } from '@atlas-composer/preset-library'

for (const preset of listPresets({ atlasId: 'france' }))
  console.log(preset.id, preset.name)
```

Each preset file is also published by its path, `@atlas-composer/preset-library/<atlas>/<identifier>`:

```typescript
import config from '@atlas-composer/preset-library/france/france-standard' with { type: 'json' }
```

## Catalog

`catalog.presets` has an entry for each preset, keyed by its identifier. An entry has:

- `id`, the identifier of the preset, such as `france-standard`;
- `name` and `description`, in English;
- `atlasId` and `region`, the identifier of the atlas, such as `france`;
- `type`: `composite-custom`;
- `tags`: `['default']` for the default preset of the atlas, `[]` for the others.

`catalog.version` is the version of the package.

## Atlases

The package serves the configuration of each atlas at `@atlas-composer/preset-library/atlases/<atlas>`, and its schema at `@atlas-composer/preset-library/schemas/atlas.schema`. An atlas configuration names the territories, their codes, bounds and centers, the rules that cut them out of Natural Earth, and the territory collections. `dataSources` names the files that the app loads.

`buildTerritories(config, source)` builds one GeoJSON feature per territory of an atlas. The example reads `world-atlas` with `topojson-client`, `@types/topojson-client` and `@types/topojson-specification`:

```typescript
import type { Topology } from 'topojson-specification'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { buildTerritories, createNaturalEarthSource } from '@atlas-composer/preset-library'
import config from '@atlas-composer/preset-library/atlases/france' with { type: 'json' }
import { feature } from 'topojson-client'

const require = createRequire(import.meta.url)
const topology: Topology = JSON.parse(readFileSync(require.resolve('world-atlas/countries-50m.json'), 'utf8'))

const source = createNaturalEarthSource(feature(topology, topology.objects.countries), '50m')
const { collection } = buildTerritories(config, source)
```

- A Natural Earth source goes through the extraction rules of the atlas. The polygon indices of these rules count the polygons of `countries-50m.json` of `world-atlas` 2.0.2, and another version of `world-atlas` cuts the territories at the wrong polygons. An atlas of every country, such as `world`, reads any resolution, and the code of each territory is `WD-<id>`.
- At `10m` or `110m`, `createNaturalEarthSource(features, resolution, features50m)` also takes the features of `countries-50m.json`, which `buildTerritories` requires for any atlas with extraction rules. Each polygon goes to the territory of the `50m` polygon of the same id containing its centroid, else to the first territory without `polygonIndices` whose `bounds` contain the polygon, else to the territory of the `50m` polygon with the nearest vertex.
- In that last fallback, a polygon farther than 50 km from its nearest `50m` polygon and outside its territory's `bounds` (such as a 10m-only islet) is dropped and reported in `leftOutPolygons`. A territory without `polygonIndices` whose islands exist at `10m` only is omitted at `50m` and `110m` and listed in `emptyTerritories`.
- A source `{ kind: 'by-code', features }` takes features carrying a territory code in `properties.code`, such as `FR-GF`, and gathers them by code.
- Rings are oriented for d3-geo (exterior rings clockwise); `rewindToRfc7946` converts planar geometries to RFC 7946 orientation.
- `buildTerritories` throws a `TerritoryBuildError` whose `issues` name missing or unknown codes, out-of-range indices, duplicated territories without source, rings crossing the antimeridian, a `by-code` source on an all-countries atlas, or a refused resolution.

## API

- `getPreset(id)` - Load the configuration of a `composite-custom` preset
- `getPresetMetadata(id)` - Get the catalog entry of a preset
- `getPresetPath(id)` - Get the path of the preset file, such as `france/france-standard.json`
- `getAllPresets()` - Get every catalog entry
- `listPresets(options)` - Filter the presets by `atlasId`, `type`, `region` and `tags`
- `getPresetsForAtlas(atlasId)` - List the presets of an atlas
- `getDefaultPreset(atlasId)` - Get the preset tagged `default` of an atlas, else its first preset
- `buildTerritories(config, source)` - Build one feature per territory of an atlas
- `createNaturalEarthSource(features, resolution, ruleFeatures?)` - Build a source from the features of a Natural Earth topology, with the features of the 50m topology for another resolution
- `RULES_RESOLUTION` - The resolution whose polygons the indices of the extraction rules count, `50m`
- `listAtlases()` - List the atlas identifiers, in alphabetical order
- `listRegions()` - List the atlas identifiers, in the order of the registry of the Atlas Composer app, [`configs/atlas-registry.json`](https://github.com/ShallowRed/atlas-composer/blob/main/configs/atlas-registry.json)
- `listTypes()` - List the preset types

## License

MIT © [ShallowRed](https://github.com/ShallowRed)
