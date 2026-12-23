# @atlas-composer/cli

> CLI for exporting Atlas Composer territories, composed maps and PROJ pipelines.

The `atlas-composer` CLI reads atlases and presets from `@atlas-composer/preset-library` and country geometries from `world-atlas`, with the coasts of the islands of the preset library.

## Installation

```bash
npm install @atlas-composer/cli
```

## Territories

```bash
npx atlas-composer territories france > france.geojson
```

`territories <atlas>` writes a GeoJSON `FeatureCollection` to stdout with one feature per territory in longitude and latitude (`id`, `code`, `name` and `iso` in `properties`). At `50m` and `110m`, territories without `polygonIndices` whose islands exist at `10m` only are omitted and logged to stderr (`BR-FN` and `BR-TMV` in `brazil`). Rings follow RFC 7946 (counterclockwise exterior rings, antimeridian crossings split). Geometries at `50m` are GEOS-valid; at `10m` and `110m`, some Natural Earth rings self-intersect and can be repaired with `ogr2ogr -makevalid`.

- `--resolution 10m|50m|110m` selects the Natural Earth resolution (`50m` by default), using the multi-resolution matching rules of `buildTerritories` in [`@atlas-composer/preset-library`](https://github.com/ShallowRed/atlas-composer/tree/main/packages/preset-library#atlases). At `10m`, the territories made of islands take their coasts from the [USGS and OpenStreetMap](https://github.com/ShallowRed/atlas-composer/tree/main/packages/preset-library#coasts-of-the-islands); `FJ-CR` and `BR-SPP` do so at every resolution.
- `--data <file>` reads custom GeoJSON features from a JSON file, matched by `properties.code`.

## Composed maps

```bash
npx atlas-composer compose france-departments-equal --out france-departments-equal.geojson
```

`compose <preset>` arranges each territory according to a `composite-custom` preset (placing overseas territories beside the mainland) and writes two files:

- `france-departments-equal.geojson`: GeoJSON `FeatureCollection` of placed territories.
- `france-departments-equal.geojson.json`: `canvasDimensions`, `referenceScale`, `skippedCodes` (territories absent from the preset) and `emptyCodes` (territories clipped completely by their frame).

`compose <file.json>` reads an exported Atlas Composer configuration using its `metadata.atlasId`. `--data <file>` and `--resolution` (default `50m`, logging missing territories to stderr) behave as in `territories`.

### Coordinates

Composed coordinates encode the layout in Web Mercator: display the file in EPSG:3857 or reproject from EPSG:4326 to EPSG:3857. The longer canvas side spans 360° of longitude centered on `(0, 0)`, so longitudes represent layout positions unrelated to real-world longitudes.

This output targets GIS and tile tools (QGIS, GDAL, tippecanoe, MapLibre). For d3-geo, load the preset through `@atlas-composer/projection-loader`, because d3-geo interpolates along great circles and reads RFC 7946 winding as inverted.

### Territory matching

`compose` projects each territory through its own sub-projection, rejoining Natural Earth antimeridian splits before clipping to the territory frame and canvas. Each territory appears once in its frame (`FR-MF` and `FR-BL` in `france-inhabited-equal`). Territories absent from the preset are omitted (`US-ALEU`, `US-VI` and `US-MP` in `usa-adjusted`).

## PROJ pipelines

```bash
npx atlas-composer describe france-departments-equal > france-departments-equal.proj.json
```

`describe <preset>` (or `describe <file.json>`) writes a JSON object to stdout containing one PROJ pipeline (degrees to canvas pixels) and one `clip` ring per territory, without reading any geometry. See the [`@atlas-composer/projection-loader` README](https://github.com/ShallowRed/atlas-composer/tree/main/packages/projection-loader#neutral-description) for pipeline format, usage with `cct`, pyproj and GDAL, and known limits.

## API

```typescript
import { composeTerritories, naturalEarthSource } from '@atlas-composer/cli'
import { buildTerritories, getPreset } from '@atlas-composer/preset-library'
import atlas from '@atlas-composer/preset-library/atlases/france' with { type: 'json' }
import { ProjectionLoader } from '@atlas-composer/projection-loader'
import { d3ProjectionFactories } from '@atlas-composer/projection-loader/helpers'

const loader = new ProjectionLoader()
loader.registerAll(d3ProjectionFactories)

const { collection: territories } = buildTerritories(atlas, naturalEarthSource('50m'))
const config = await getPreset('france-departments-equal')
if (!config) {
  throw new Error('Unknown preset')
}
const { collection, skippedCodes, emptyCodes } = composeTerritories(loader, config, territories)
```

`naturalEarthSource(resolution)` loads `world-atlas` countries as a `buildTerritories` source. `composeTerritories(loader, config, territories)` returns the composed collection along with `canvasDimensions`, `referenceScale`, `skippedCodes` and `emptyCodes`.

## License

MIT © [ShallowRed](https://github.com/ShallowRed)
