# @atlas-composer/specification

> The data contract of the Atlas Composer ecosystem.

This package defines the composite projection configuration, format 1.1, that the editor exports, the loader reads and the presets follow. The JSON Schema of `schemas/` is the definition of the format: the build generates the validation code and the TypeScript types from it.

## Contents

- The JSON Schemas, draft-07, exported as `@atlas-composer/specification/schemas/composite-projection` and `@atlas-composer/specification/schemas/definitions`.
- The JSON Schema of the neutral description, exported as `@atlas-composer/specification/schemas/neutral-composite`, with the type `NeutralComposite`: one PROJ pipeline per territory, which `describeComposite` of `@atlas-composer/projection-loader/neutral` computes from a configuration.
- `validateConfig`, which applies the schema, and the types `CompositeProjectionConfig`, `TerritoryConfig` and the others of the schema.
- `PROJECTION_CATALOG`, the projection identifiers with their family and aliases, and `resolveProjectionAlias`.
- The values of the format: `SPECIFICATION_VERSION`, `PROJECTION_FAMILIES`, `PROJECTION_PARAMETER_KEYS`, `DEFAULT_REFERENCE_SCALE` and `DEFAULT_SCALE_MULTIPLIER`.

## Usage

```typescript
import { validateConfig } from '@atlas-composer/specification'

const { valid, errors } = validateConfig(JSON.parse(json))
if (!valid) {
  for (const { path, message } of errors)
    console.error(`${path}: ${message}`)
}
```

Each error has a `path` such as `territories[0].code`, the message of the schema and a `code`: `MISSING_FIELD`, `INVALID_TYPE`, `VERSION_UNSUPPORTED` or `INVALID_VALUE`. `isCompositeProjectionConfig(value)` narrows a value that `validateConfig` accepts.

## Format

A configuration declares a `version` of major 1, such as `"1.1"`. Beyond the schema, `validateConfig` refuses two territories with the same `code`, a rule that JSON Schema cannot express.

A `mercator` or an `equirectangular` placed by `center: [λ, φ]`, with a missing `rotate` or a `rotate` whose values are all zero, and without `clipAngle`, has its cut on the meridian λ + 180, opposite its center: the loader applies `rotate([-λ, 0, 0])` and `center([0, φ])`, which give each point the image of `center([λ, φ])` alone, a turn of the world apart beyond the cut.

`bounds` holds longitudes in `[−180, 180]` and latitudes in `[−90, 90]`. A box whose `minLon` exceeds `maxLon` crosses the antimeridian: it holds the longitudes from `minLon` to 180 and from −180 to `maxLon`, as `geoBounds` of d3-geo writes it (loaders older than `@atlas-composer/projection-loader` 3.5.0 read it as empty). A territory without `pixelClipExtent` is clipped at its `bounds`, and a territory with neither is unclipped. A territory without `bounds` is drawn, and the composite projection of `@atlas-composer/projection-loader` returns `null` for its points.

The scale of a territory is `referenceScale` × `scaleMultiplier`, and `scaleMultiplier` defaults to `DEFAULT_SCALE_MULTIPLIER`. A configuration has at most 1000 territories. The schema accepts the parameters `scale`, `distance` and `tilt`, which the loader ignores.

`resolveProjectionAlias` gives the catalog identifier of an alias: `albers` is `conic-equal-area`, and `natural-earth-1` is `natural-earth`.

## License

MIT © [ShallowRed](https://github.com/ShallowRed)
