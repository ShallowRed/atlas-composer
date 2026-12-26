# @atlas-composer/projection-loader

> Runtime loader for Atlas Composer composite projections.

This package turns exported Atlas Composer configurations into d3 projections. It ships TypeScript types and has no runtime dependency beyond its `d3-geo` peer dependency. You register the projection factories your composite uses.

## Installation

```bash
npm install @atlas-composer/projection-loader d3-geo
```

## Usage

```typescript
import { ProjectionLoader } from '@atlas-composer/projection-loader'
import * as d3 from 'd3-geo'
import config from './my-exported-config.json'

const loader = new ProjectionLoader()
loader.register('mercator', () => d3.geoMercator())
loader.register('conic-conformal', () => d3.geoConicConformal())

const projection = loader.load(config, {
  width: 800,
  height: 600,
})

const path = d3.geoPath(projection)

d3.select('svg')
  .selectAll('path')
  .data(geojson.features)
  .join('path')
  .attr('d', path)
```

`@atlas-composer/projection-loader/helpers` exports `d3ProjectionFactories`, mapping `@atlas-composer/specification` identifiers to `d3-geo` factories for bulk registration with `loader.registerAll(d3ProjectionFactories)`. A catalog alias (`albers` for `conic-equal-area`, `natural-earth-1` for `natural-earth`) uses a factory registered under the alias first, then the canonical identifier's factory. To use `geoAlbers` for `albers`:

```typescript
import { albers } from '@atlas-composer/projection-loader/helpers'

loader.register('albers', albers)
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

`createSubProjections(config, { scale, translate })` returns a `Map` from territory code to clipped sub-projection, useful when projecting each geometry through its own territory projection. Passing `referenceScale` and the center of `canvasDimensions` reproduces the configured layout:

```typescript
const { referenceScale, canvasDimensions: { width, height } } = config
const subProjections = loader.createSubProjections(config, {
  scale: referenceScale,
  translate: [width / 2, height / 2],
})

const path = geoPath(subProjections.get('FR-GP'))
```

The composite projection places a point in the first entry whose bounds hold it. In a composition with an inset, a zone whose bounds lie within those of another entry, a point of this zone goes in the inset. To place it on the main map, call the sub-projection of the territory: `subProjections.get('FR-MET')([2.35, 48.86])`. The example above matches a map loaded at the size of `canvasDimensions`. For a map of another size, multiply `referenceScale` by the smaller of the two ratios between this size and the canvas, and translate to the center of the map.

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

`ogr2ogr -ct` expects `(latitude, longitude)` input and swaps output axes, so insert `+step +proj=axisswap +order=2,1` right after `+proj=pipeline` and at the end of the pipeline.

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
