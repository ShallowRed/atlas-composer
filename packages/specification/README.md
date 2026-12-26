# @atlas-composer/specification

> Configuration format and JSON Schemas for Atlas Composer composite projections.

This package defines format 1.3 for composite projection configurations shared by Atlas Composer, `@atlas-composer/projection-loader` and `@atlas-composer/preset-library`. Validation code and TypeScript types are generated at build time from the JSON Schemas in `schemas/`.

## Exports

- Draft-07 JSON Schemas: `@atlas-composer/specification/schemas/composite-projection`, `@atlas-composer/specification/schemas/definitions` and `@atlas-composer/specification/schemas/neutral-composite` (paired with `NeutralComposite` for per-territory PROJ pipelines).
- Runtime validation: `validateConfig`, `isCompositeProjectionConfig`, `validateVersion` and schema TypeScript types (`CompositeProjectionConfig`, `TerritoryConfig` and related interfaces).
- Zones: `isZoneCode` tells whether the code of an entry is that of a traced zone (`ZZ-1`), and `zoneNumber` gives its number. `isInsetOf` tells whether a zone enlarges a part of the map of an entry, whose bounds contain it, and `insetsShowing` gives the insets that can show a part of a territory. `boxRects` cuts bounds at the antimeridian, and `containsBox` compares two of them.
- Projection catalog: `PROJECTION_CATALOG` (identifiers, families and aliases), `resolveProjectionAlias` and format constants (`SPECIFICATION_VERSION`, `PROJECTION_FAMILIES`, `PROJECTION_PARAMETER_KEYS`, `DEFAULT_REFERENCE_SCALE`, `DEFAULT_SCALE_MULTIPLIER`).

## Usage

```typescript
import { validateConfig } from '@atlas-composer/specification'

const { valid, errors } = validateConfig(JSON.parse(json))
if (!valid) {
  for (const { path, message } of errors)
    console.error(`${path}: ${message}`)
}
```

Each error has a `path` (for example `territories[0].code`), a schema `message` and a `code` (`MISSING_FIELD`, `INVALID_TYPE`, `VERSION_UNSUPPORTED` or `INVALID_VALUE`). `isCompositeProjectionConfig(value)` narrows values accepted by `validateConfig`.

## Format

Configurations declare a `version` with major 1 (for example `"1.3"`) and contain at most 1000 territories. Each side of a canvas measures at most 10,000 pixels. Beyond JSON Schema, `validateConfig` rejects a territory `code` that appears twice in `territories` and `editor.uncheckedTerritories` together.

The optional `editor` field (format 1.2, `EditorState`) holds the state of the Atlas Composer editor beside `territories`: the unchecked territories, the box traced for the main map of the free world, the automatic proposal, the state that the editor's Reset all returns to, the zones that come from a preset's layout, the preset and, since format 1.3, the borders of the countries of the free world (`borders`). Loaders and `describeComposite` ignore it. Validators of `@atlas-composer/specification` older than 4.1.0 reject a file that contains it, and those older than 5.1.0 a file that contains `editor.borders`.

A `mercator` or `equirectangular` territory placed with `center: [λ, φ]`, no non-zero `rotate` and no `clipAngle` is cut along the opposite meridian λ + 180°. The loader applies `rotate([-λ, 0, 0])` and `center([0, φ])` so coordinates stay continuous around the center and match `center([λ, φ])` modulo one world width.

`bounds` stores longitudes in `[−180, 180]` and latitudes in `[−90, 90]`. A box where `minLon` exceeds `maxLon` crosses the antimeridian, spanning `[minLon, 180]` and `[−180, maxLon]` as `d3-geo`'s `geoBounds` writes it (versions of `@atlas-composer/projection-loader` older than 3.5.0 treat it as empty). A territory without `pixelClipExtent` clips to its `bounds`; one with neither is unclipped. A territory without `bounds` is drawn, and the composite projection returns `null` for its points.

Territory scale equals `referenceScale` × `scaleMultiplier`, with `scaleMultiplier` defaulting to `DEFAULT_SCALE_MULTIPLIER`. The schema permits `scale`, `distance` and `tilt`, which the loader ignores. `resolveProjectionAlias` maps aliases to catalog identifiers (`albers` to `conic-equal-area`, `natural-earth-1` to `natural-earth`).

## License

MIT © [ShallowRed](https://github.com/ShallowRed)
