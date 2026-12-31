# @atlas-composer/projection-loader

> Runtime loader for Atlas Composer composite projections.

This package turns exported Atlas Composer configurations into d3 projections. It ships TypeScript types and has no runtime dependency beyond its `d3-geo` peer dependency. You register the projection factories your composite uses.

## Installation

```bash
npm install @atlas-composer/projection-loader d3-geo
```

## Usage with d3

```typescript
import { ProjectionLoader } from '@atlas-composer/projection-loader'
import { d3ProjectionFactories } from '@atlas-composer/projection-loader/helpers'
import { geoPath } from 'd3-geo'
import { select } from 'd3-selection'
import config from './my-exported-config.json'

const loader = new ProjectionLoader()
loader.registerAll(d3ProjectionFactories)

const projection = loader.load(config, {
  width: 800,
  height: 600,
})

const path = geoPath(projection)
const svg = select('svg')

svg.selectAll('path.territory')
  .data(geojson.features)
  .join('path')
  .attr('class', 'territory')
  .attr('d', path)

svg.append('path')
  .attr('class', 'composition-borders')
  .attr('d', projection.getCompositionBorders())
  .attr('fill', 'none')
  .attr('stroke', '#ccc')
```

Register individual factories with `loader.register(id, factory)` when bundling a subset of projections. `@atlas-composer/projection-loader/helpers` exports `d3ProjectionFactories`, mapping `@atlas-composer/specification` identifiers to `d3-geo` factories for bulk registration. A catalog alias (`albers` for `conic-equal-area`, `natural-earth-1` for `natural-earth`) uses a factory registered under the alias first, then the canonical identifier's factory. To use `geoAlbers` for `albers`:

```typescript
import { albers } from '@atlas-composer/projection-loader/helpers'

loader.register('albers', albers)
```

## Usage with Observable Plot

Observable Plot accepts a projection factory `({ width, height }) => ...` that fits the composite to the plot area, or `() => projection` when reusing a projection already loaded at fixed dimensions. `Plot.geo({ type: 'Sphere' })` traces each territory's frame through the projection stream:

```typescript
import { ProjectionLoader } from '@atlas-composer/projection-loader'
import { d3ProjectionFactories } from '@atlas-composer/projection-loader/helpers'
import * as Plot from '@observablehq/plot'
import config from './my-exported-config.json'

const loader = new ProjectionLoader()
loader.registerAll(d3ProjectionFactories)

const chart = Plot.plot({
  width: 800,
  height: 500,
  projection: ({ width, height }) => loader.load(config, { width, height }),
  marks: [
    Plot.geo({ type: 'Sphere' }, { stroke: '#ccc' }),
    Plot.geo(departements, { fill: 'density', stroke: '#fff', strokeWidth: 0.5 }),
  ],
})
```

Wrap a pre-loaded projection in a function (`projection: () => projection`) when reusing the same instance with `projection.getCompositionBorders()` or `projection.locatePixel(...)`.

## Composition borders and frames

`projection.getCompositionBorders()` returns an SVG path string (`M...H...V...H...Z`) for every visible frame, clamped to the current canvas extent, dropping empty frames and deduplicating territories that share a frame (such as Saint-Martin and Saint-Barthélemy). The path stays aligned after `scale`, `translate`, `fitSize` and `fitExtent`.

`geoPath(projection)({ type: 'Sphere' })` and `Plot.geo({ type: 'Sphere' })` also trace frame rectangles through the projection stream using each territory's raw `clipExtent`, so frames extending past the canvas rely on the SVG viewport for clipping and shared frames trace once per territory.

`projection.getFrames()` returns each visible, clamped frame (`{ code, projection, extent, bounds }`) in back-to-front drawing order: main world map first, outer zones before inner zones, atlas territories, then zoomed insets traced on a territory. Use it for Canvas borders, per-frame SVG labels or tiled basemaps:

```typescript
for (const { extent: [[x0, y0], [x1, y1]] } of projection.getFrames()) {
  context.strokeRect(x0, y0, x1 - x0, y1 - y0)
}
```

## Point maps, zoomed insets and pointer lookup

Calling `projection([lon, lat])` places a point in the first entry in configuration order whose `bounds` and `clipExtent` accept it. In a composition with a zoomed inset (a zone whose `bounds` lie inside a host territory), a point inside the inset falls in the inset entry alone.

`projection.projectAll([lon, lat])` returns every matching `{ code, point }` in routing order, so points inside a zoomed inset draw on both the inset and the host map, and inter-territory routes know each endpoint's frame:

```typescript
const marks = places.flatMap(place =>
  projection.projectAll([place.lon, place.lat]).map(({ code, point: [x, y] }) => ({
    ...place,
    frame: code,
    x,
    y,
  })),
)
```

`projection.locatePixel([x, y])` inverts a canvas pixel and returns `{ code, coordinates }` (`[lon, lat]`) for the matching frame, or `null` outside all frames or off the globe (for projections such as `orthographic`, `natural-earth` and `equal-earth`). Its `coordinates` match `projection.invert([x, y])`:

```typescript
svg.on('pointermove', (event) => {
  const hit = projection.locatePixel(pointer(event))
  if (hit) {
    const [lon, lat] = hit.coordinates
    console.log(hit.code, lon.toFixed(2), lat.toFixed(2))
  }
})
```

## Validation

`load` and `loadFromJSON` validate input with `validateConfig` from `@atlas-composer/specification` and throw `ConfigValidationError` on invalid configurations. `error.errors` lists the path and message of each error:

```typescript
import { ConfigValidationError } from '@atlas-composer/projection-loader'

try {
  loader.loadFromJSON(json, { width: 800, height: 600 })
}
catch (error) {
  if (error instanceof ConfigValidationError) {
    for (const { path, message } of error.errors)
      console.error(`${path}: ${message}`)
  }
}
```

The package also exports `validateConfig`, which returns `{ valid, errors, warnings }` without throwing. The loader ignores the `editor` field of a configuration, which versions older than 3.6.0 reject; versions older than 4.1.0 reject a file whose `editor.borders` is set.

## Projection parameters

The loader applies `center`, `rotate`, `parallels`, `clipAngle` and `precision` when present, keeping `d3-geo` defaults otherwise. Territory scale is `referenceScale` × `scaleMultiplier` (default `1`), scaled to fit `{ width, height }` relative to `canvasDimensions`. The loader ignores `scale`, `distance` and `tilt`.

Center-placed `mercator` and `equirectangular` sub-projections cut along the opposite meridian, boxes with `minLon > maxLon` cross the antimeridian, and clipping falls back from `pixelClipExtent` to `bounds`. The [specification README](https://github.com/ShallowRed/atlas-composer/tree/main/packages/specification#format) defines these rules in full.

## Dynamic scaling

The projection returned by `loader.load` supports dynamic `scale`, `translate`, `fitSize`, `fitExtent` and `invert`, matching Observable Plot's auto-sizing:

```typescript
const projection = loader.load(config, { width: 960, height: 500 })

projection.scale(5000)
projection.translate([480, 250])
projection.fitSize([800, 600], {})
projection.fitExtent([[20, 20], [780, 580]], {})
projection.invert([400, 300])
```

## Sub-projections

`createSubProjections(config, options?)` returns a `Map` from territory code to clipped sub-projection, useful when projecting each geometry through its own territory projection. Omitting `options` uses `referenceScale` and the center of `canvasDimensions`:

```typescript
const subProjections = loader.createSubProjections(config)
const path = geoPath(subProjections.get('FR-GP'))
```

Pass `{ scale, translate }` to build sub-projections at another size, or read the live sub-projections of a loaded composite from `projection.getFrames()`.

## Neutral description

`@atlas-composer/projection-loader/neutral` exports `describeComposite(config)` for non-d3 tools (PROJ, pyproj, GDAL). It returns a `NeutralComposite` from `@atlas-composer/specification`, with one PROJ pipeline and one `clip` ring per territory:

```typescript
import { describeComposite } from '@atlas-composer/projection-loader/neutral'

const { territories, unsupported, emptyClipCodes } = describeComposite(config)
```

Each pipeline maps `(longitude, latitude)` in degrees to canvas pixels (y axis pointing down) at `referenceScale` on a unit sphere (`+R=1`), matching the sub-projections built by `createSubProjections` with `d3ProjectionFactories`:

```
+proj=pipeline
  +step +proj=unitconvert +xy_in=deg +xy_out=rad
  +step +proj=ob_tran +o_proj=lcc +o_lon_p=0 +o_lat_p=50.7 +lon_0=-10 +lat_1=0 +lat_2=60 +R=1
  +step +proj=affine +s11=4200 +s22=-4200 +xoff=480 +yoff=250
```

`cct` and `pyproj.Transformer.from_pipeline` accept the pipeline directly:

```bash
echo "-8 39.5 0 0" | cct -d 9 +proj=pipeline +step +proj=unitconvert +xy_in=deg +xy_out=rad +step +proj=ob_tran +o_proj=lcc +o_lon_p=0 +o_lat_p=50.7 +lon_0=-10 +lat_1=0 +lat_2=60 +R=1 +step +proj=affine +s11=4200 +s22=-4200 +xoff=480 +yoff=250
```

```python
from pyproj import Transformer

to_canvas = Transformer.from_pipeline(territory["pipeline"])
x, y = to_canvas.transform(-8.0, 39.5)
```

`ogr2ogr -ct` expects `(latitude, longitude)` input and swaps output axes, so insert `+step +proj=axisswap +order=2,1` right after `+proj=pipeline` and at the end of the pipeline. For pre-composed GeoJSON ready for QGIS, tippecanoe or MapLibre (with `renderWorldCopies: false` when displaying a canvas-space composition), use `@atlas-composer/cli`.

`clip` is the closed pixel ring of the territory frame intersected with the canvas (or the full canvas for an unframed territory). `bounds` copies the territory's geographic bounding box when present. Known limits:

- points outside `clip` also project to canvas coordinates, which the composite omits;
- pipelines omit `clipAngle` and d3 adaptive resampling;
- `orthographic` and `gnomonic` pipelines accept points within 90° of the projection center;
- `clip` omits d3's world-square clipping on `mercator` and `transverse-mercator`.

`unsupported` lists territories whose conic standard parallels are symmetric about the equator (d3 draws them as cylindrical, while PROJ rejects those parallels). `emptyClipCodes` lists territories whose frame falls outside the canvas or has zero area. `describeComposite` throws a loader error for any projection identifier outside `d3ProjectionFactories`.

## Acknowledgments

This package uses composite projection techniques derived from [d3-geo](https://github.com/d3/d3-geo) by [Mike Bostock](https://github.com/mbostock) (ISC License), with inspiration from [d3-composite-projections](https://github.com/rveciana/d3-composite-projections) by [Roger Veciana](https://github.com/rveciana). See [NOTICES.md](./NOTICES.md) for details.

## License

MIT © [ShallowRed](https://github.com/ShallowRed)
