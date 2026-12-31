# @atlas-composer/cli

> CLI for exporting Atlas Composer territories, composed maps, projected user datasets and PROJ pipelines.

The `atlas-composer` CLI reads atlases and presets from `@atlas-composer/preset-library` and country geometries from `world-atlas`, with the coasts of the islands of the preset library.

## Installation

```bash
npm install @atlas-composer/cli
```

## Territories

```bash
npx atlas-composer territories france > france.geojson
```

`territories <atlas>` writes a GeoJSON `FeatureCollection` to stdout with one feature per territory in longitude and latitude (`id`, `code`, `name` and `iso` in `properties`, and `claimed` for a territory that several governments claim). Territories without polygon at the chosen resolution are omitted and logged to stderr: at `50m`, islands that exist at `10m` only (`BR-FN` and `BR-TMV` in `brazil`); at `110m`, most islands. Rings follow RFC 7946 (counterclockwise exterior rings, antimeridian crossings split). Geometries at `50m` are GEOS-valid; at `10m` and `110m`, some Natural Earth rings self-intersect and can be repaired with `ogr2ogr -makevalid`.

- `--resolution 10m|50m|110m` selects the Natural Earth resolution (`50m` by default), using the multi-resolution matching rules of `buildTerritories` in [`@atlas-composer/preset-library`](https://github.com/ShallowRed/atlas-composer/tree/main/packages/preset-library#atlases). At `10m`, the territories made of islands take their coasts from the [USGS and OpenStreetMap](https://github.com/ShallowRed/atlas-composer/tree/main/packages/preset-library#coasts-of-the-islands); `FJ-CR`, `BR-SPP` and `JP-DOK` do so at every resolution.
- `--data <file>` reads custom GeoJSON features from a JSON file, matched by `properties.code`.

## Composed maps

```bash
npx atlas-composer compose france-departments-equal --out france-departments-equal.geojson
```

`compose <preset>` arranges each territory according to a `composite-custom` preset (each territory in its frame of the canvas) and writes two files:

- `france-departments-equal.geojson`: GeoJSON `FeatureCollection` of placed territories. The property `frame` of a territory is the code of the frame that shows it.
- `france-departments-equal.geojson.json`: `coordinateSpace` (`canvas` or `main-frame`), `mainFrame` in `main-frame` space, `canvasDimensions`, `referenceScale`, `skippedCodes` (territories that the composition leaves out) and `emptyCodes` (territories that their frame, the zones or the canvas clip completely).

`compose <file.json>` reads an exported Atlas Composer configuration using its `metadata.atlasId`. `--data <file>` and `--resolution` (default `50m`, logging to stderr the missing territories that the composition places) behave as in `territories`. `--coordinates canvas|main-frame` selects the output coordinate space (`canvas` by default).

### Coordinates

In `canvas` space, composed coordinates encode the layout in Web Mercator: display the file in EPSG:3857 or reproject from EPSG:4326 to EPSG:3857. The longer canvas side spans 360° of longitude centered on `(0, 0)`, so longitudes represent layout positions unrelated to real-world longitudes.

In `main-frame` space, the largest frame keeps its own longitudes and latitudes, and the other frames receive the longitudes and latitudes of their position around it so the projection of the main frame draws the file as the composition. When a projected vertex has no inverse in the main frame, as beside a map of the whole world, the command falls back to `canvas` and writes `coordinateSpace: "canvas"` to `<out>.json`.

This output targets GIS and tile tools (QGIS, GDAL, tippecanoe, MapLibre). For d3-geo, load the preset through `@atlas-composer/projection-loader`, because d3-geo interpolates along great circles and reads RFC 7946 winding as inverted.

### Territory matching

`compose` projects each territory through its own sub-projection, rejoining Natural Earth antimeridian splits before clipping to the territory frame and canvas. A territory with a frame of its own appears in this frame (`FR-MF` and `FR-BL` in `france-inhabited-equal`), and once more in each inset that shows a part of it: a zone whose bounds lie within those of another entry. The `frame` property gives the code of the frame, so that `frame = code` keeps one feature for each of these territories. In a composition with zones, each zone shows the part of the other territories that it covers: `europe-adjusted-west` draws 38 of its 47 territories in the frame of its zone, and a territory that two zones cover is written once for each. Territories without a frame are omitted when no zone covers them (`US-ALEU`, `US-VI` and `US-MP` in `usa-adjusted`), and so are those that an exported file lists in `editor.uncheckedTerritories`.

`compose` draws the countries of the free world by de facto control. It says so on the standard error for a file whose `editor.borders` is `un-maps`, which the editor draws as the maps of the United Nations do.

## Projecting user data

```bash
npx atlas-composer project france-departments-equal --data cities.geojson --out cities-composed.geojson
```

`project <preset|file.json> --data <file> --out <file>` projects an arbitrary GeoJSON `FeatureCollection` (`Point`, `MultiPoint`, `LineString`, `MultiLineString`, `Polygon` or `MultiPolygon`) into the exact composite coordinate space of `compose`, so custom points, routes or sub-territory polygons align with composed territories in QGIS, MapLibre and tippecanoe. It writes `<out>` and a `<out>.json` metadata file containing `coordinateSpace`, `mainFrame` when in `main-frame` space, `canvasDimensions`, `referenceScale` and `omittedCount` (input features with a `null` geometry or clipped out of every frame).

- `--coordinates canvas|main-frame` selects the output coordinate space (`canvas` by default), matching `compose`.
- Entries sharing the same projection and canvas frame (such as `FR-MF` and `FR-BL` in `france-inhabited-equal`) are grouped so features inside them appear once, while separate zoomed insets each receive their own clipped copy.
- Polygon inputs work with either RFC 7946 or d3-geo winding and rejoin antimeridian splits before projection; output polygons follow RFC 7946 winding and split antimeridian crossings in `main-frame` space.
- Every output feature preserves all properties of its input feature and adds `frame` with the frame code when the feature has no `frame` property.

## PROJ pipelines

```bash
npx atlas-composer describe france-departments-equal > france-departments-equal.proj.json
```

`describe <preset>` (or `describe <file.json>`) writes a JSON object to stdout containing one PROJ pipeline (degrees to canvas pixels) and one `clip` ring per territory, without reading any geometry. See the [`@atlas-composer/projection-loader` README](https://github.com/ShallowRed/atlas-composer/tree/main/packages/projection-loader#neutral-description) for pipeline format, usage with `cct`, pyproj and GDAL, and known limits.

## API

```typescript
import { composeTerritories, naturalEarthSource, projectFeatures } from '@atlas-composer/cli'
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
const projected = projectFeatures(loader, config, userFeatureCollection)
```

`naturalEarthSource(resolution)` loads `world-atlas` countries as a `buildTerritories` source. `composeTerritories(loader, config, territories, options)` returns the composed territories along with `coordinateSpace`, `canvasDimensions`, `referenceScale`, `skippedCodes` and `emptyCodes`. `projectFeatures(loader, config, data, options)` projects any GeoJSON `FeatureCollection` of points, lines or polygons into the same composite coordinate space and returns `collection`, `coordinateSpace`, `mainFrame`, `canvasDimensions`, `referenceScale` and `omittedCount`. In a browser, import both functions from `@atlas-composer/cli/compose`, which reads no file.

With `{ coordinateSpace: 'main-frame' }`, the territories and projected features of the largest frame keep their own longitudes and latitudes, and the other frames get those of their place around it: other data in longitude and latitude overlays the main frame, whose code is `mainFrame`. The projection of this frame draws the file as the composition. When a frame has no place there, as beside a map of the whole world, the whole collection has the coordinates of the canvas, and `coordinateSpace` is `canvas`.

## License

MIT © [ShallowRed](https://github.com/ShallowRed)
