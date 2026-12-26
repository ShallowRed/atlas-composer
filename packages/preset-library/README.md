# @atlas-composer/preset-library

> Composite map presets and atlas definitions for Atlas Composer.

This package publishes the Atlas Composer `composite-custom` presets (valid `@atlas-composer/specification` configurations for `@atlas-composer/projection-loader`), their catalog metadata and the atlas definitions for building territory geometries.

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

const config = await getPreset('france-departments-equal')

if (config) {
  const projection = loader.load(config, { width: 800, height: 600 })
  const path = d3.geoPath(projection)
}
```

`listPresets(options)` filters presets by `atlasId`, `type`, `region` and `tags`, and `getDefaultPreset(atlasId)` returns the preset tagged `default` (or the first preset of that atlas):

```typescript
import { listPresets } from '@atlas-composer/preset-library'

for (const preset of listPresets({ atlasId: 'france' }))
  console.log(preset.id, preset.name)
```

`getPreset`, `getPresetMetadata` and `getPresetPath` also take the IDs under which a preset was published before.

Each preset is also importable directly at `@atlas-composer/preset-library/<atlas>/<id>`:

```typescript
import config from '@atlas-composer/preset-library/france/france-departments-equal' with { type: 'json' }
```

## Catalog

`catalog` exposes `version` (package version), `atlases` and `presets` (keyed by preset ID). Each preset entry includes `id`, English `name` and `description`, `notes` (English sentences that complete the description, such as the statuses of the territories, `[]` without any), `atlasId`, `region`, `type` (`composite-custom`), `tags` (`['default']` for the atlas default, `[]` otherwise), and `revision` and `revisedOn`, the number and the date of the latest change of its drawing. `listAtlases()` returns atlas IDs sorted alphabetically, while `listRegions()` preserves the order of [`configs/atlas-registry.json`](https://github.com/ShallowRed/atlas-composer/blob/main/configs/atlas-registry.json).

## Atlases

Atlas definitions are exported at `@atlas-composer/preset-library/atlases/<atlas>`, alongside their JSON Schema at `@atlas-composer/preset-library/schemas/atlas.schema`. Each definition declares territories (codes, bounds, centers), Natural Earth extraction rules, territory collections and `dataSources` paths for Atlas Composer.

`buildTerritories(config, source)` builds one GeoJSON feature per territory. Reading `world-atlas` requires `topojson-client` (plus `@types/topojson-client` and `@types/topojson-specification` in TypeScript):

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

Extraction and matching rules:

- Natural Earth sources run through the atlas extraction rules. `polygonIndices` index into `countries-50m.json` from `world-atlas` 2.0.2 (`RULES_RESOLUTION = '50m'`); other `world-atlas` versions assign different polygon indices. All-country atlases (like `world`) accept any resolution and assign codes `WD-<id>`.
- `world-atlas` draws some areas without an ID, such as Kosovo: the `id` of their territory is their name in `world-atlas`, and an all-country atlas gives them the code `WD-<name>`, such as `WD-Kosovo`. It lists the features without geometry or name in `skippedFeatures`.
- The borders are those of Natural Earth, whose [policy](https://www.naturalearthdata.com/about/disputed-boundaries-policy/) is to follow de facto control: Kosovo, Somaliland, Northern Cyprus (`N. Cyprus`) and the Siachen Glacier are areas of their own.
- At `10m` or `110m`, `createNaturalEarthSource(features, resolution, features50m)` also takes the `50m` features whenever the atlas has extraction rules. Each polygon matches the `50m` polygon of the same ID containing its centroid, falling back to the first territory without `polygonIndices` whose `bounds` contain the polygon, then to the nearest vertex of a `50m` polygon.
- In that nearest-vertex fallback, any polygon farther than 50 km from its nearest `50m` polygon and outside its territory's `bounds` (for example a `10m`-only islet) is dropped and listed in `leftOutPolygons`. Territories without polygon at the chosen resolution are omitted and listed in `emptyTerritories`: at `50m`, those without `polygonIndices` whose islands exist at `10m` only; at `110m`, most islands.
- `createNaturalEarthSource(features, resolution, features50m, coastlines)` takes finer coasts that replace the geometry of the territories whose code they hold ([Coasts of the islands](#coasts-of-the-islands)).
- When `extractFrom` names a country that is not a territory of the atlas, the collection takes only the polygons that the rules extract from it.
- An area that a line separates from countries of the atlas (`extraction.cutFrom`) is a territory at the resolutions that its lines name. At the others, the countries keep it, and `emptyTerritories` lists it when Natural Earth draws nothing else for it. At `110m`, `EH` of `africa-claimed` is the part of Western Sahara that Natural Earth draws apart from Morocco.
- A territory that several governments claim has `properties.claimed` set to `true`.
- An atlas can hold territories that a preset does not place. Before drawing a preset, keep the features whose `properties.code` is one of its territories.
- A `{ kind: 'by-code', features }` source groups features by their `properties.code` (for example `FR-GF`).
- Output rings use d3-geo winding (clockwise exterior rings); `rewindToRfc7946` converts planar geometries to RFC 7946 winding, and `hasArea` tells whether the exterior ring of a polygon has an area, which a ring of aligned points lacks.
- `buildTerritories` throws `TerritoryBuildError` with `issues` covering missing or unknown codes, out-of-range indices, duplicated territories without source, lines that do not cut their country, antimeridian-crossing rings, `by-code` sources on all-country atlases and unsupported resolutions.

### Coasts of the islands

`@atlas-composer/preset-library/coastlines` is a GeoJSON `FeatureCollection` with the coasts of 52 territories made of islands, such as `FR-PF` or `US-HI`, alongside its JSON Schema at `@atlas-composer/preset-library/schemas/coastlines.schema`. Natural Earth draws some of these islands several kilometers away from their place.

```typescript
import coastlines from '@atlas-composer/preset-library/coastlines' with { type: 'json' }

const source = createNaturalEarthSource(countries10m, '10m', countries50m, coastlines)
```

A coast replaces the geometry of its territory at `10m`. Those of `FJ-CR`, `BR-SPP` and `JP-DOK`, whose `atEveryResolution` is true, do so at every resolution: Natural Earth draws the first two more than 5 km away from their place, and the third as a triangle, at `10m` only. `fiji-adjusted`, `brazil-adjusted` and `japan-claimed-adjusted` enlarge them, so compose these three presets with the coasts: without them, the frame of `FJ-CR` is empty, that of `BR-SPP` too at `10m`, and that of `JP-DOK` shows the triangle, or is empty at the other resolutions.

Each feature names its `code` and its `sources`:

- `USGS`: [Global Islands](https://doi.org/10.5066/P91ZCSGM), U.S. Geological Survey, in the public domain. Islands of 0.2 km² and more, drawn from satellite images of 2014 and simplified.
- `OpenStreetMap`: `BR-SPP`, `FJ-CR` and `JP-DOK`, © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).
- `Natural Earth`: the islands that the USGS lacks or draws incompletely in `FJ-MAIN`, `FR-PF` and `MT`, in the public domain.

## License

MIT © [ShallowRed](https://github.com/ShallowRed)
