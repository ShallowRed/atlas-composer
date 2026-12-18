# Export and import

The application writes a custom composite to a JSON file and reads this file back. Another application draws the same file with `@atlas-composer/projection-loader`. `packages/specification/schemas/` defines the format, and `packages/specification/__tests__/fixtures/valid/minimal.json` is a complete file in this format.

## Export

`EditorPanel`, at the step Export, opens `CompositeExportDialog`. The dialog calls `exportConfiguration` of `src/stores/geoData.ts`, which returns a `Result` and writes the territories of the custom composite: the checked territories of `activeTerritoryCodes` that have a projection. Its error is an `ExportError` with the code `EXPORT_NOT_AVAILABLE` when no atlas or no cartographer is loaded, and with the code `EXPORT_NO_TERRITORY` when the composite exports no territory. The dialog shows the message that `useErrorMessage` gives for this code.

`exportToJSON`, in `src/services/export/composite-export-service.ts`, receives the `CompositeProjection`, the parameter provider of the parameters store, the atlas and the canvas, and builds the file. For each territory:

- `rotate`, `center` and `parallels` are the values that the d3 projection of the territory holds at the time of the export. The file has `parallels` for a conic projection.
- The other projection parameters come from `getExportableParameters`, filtered by `PROJECTION_PARAMETER_KEYS`.
- `projection.id` and `projection.family` come from the definition in `projectionRegistry`. A projection missing from the registry is a programming error, and `exportToJSON` throws an `Error`.
- `translateOffset`, `pixelClipExtent` and `bounds` are rounded to six decimals.
- `name` is the name of the territory in the atlas configuration, with each language that it gives, for a code that the atlas declares, and the name of the entry otherwise.

The territories of the file are in the order of the entries, which decides where a place goes: the first territory whose `bounds` hold it and whose frame shows it. A zone comes before a zone that contains it, and the main map of the free world, whose `bounds` are the whole world, comes after its insets. The `invert` of the loader gives a pixel to the last territory whose frame holds it: for a zone laid over the main map or over a wider zone, it gives the place that the frame under the zone shows. A program that paints a basemap by frame paints the main map first, then each zone after the zones that contain it.

`referenceScale` and `canvasDimensions` are the values of the projection store, or `DEFAULT_REFERENCE_SCALE` and `DEFAULT_CANVAS_DIMENSIONS` when the store has none. `metadata.atlasName` is the name of the atlas in its configuration, with each language that it gives, and the import dialog shows it in the language of the interface. `version` is `SPECIFICATION_VERSION`. The downloaded file is named after the atlas, such as `france-projection.json`.

The section Image of the step Export downloads the map as `<atlas>-map.svg` or `<atlas>-map.png`, through `useMapImageExport`. `ImageExportService`, in `src/services/rendering/image-export-service.ts`, finds the map by the selector `.map-plot svg` of `MapRenderer`, of which the editor mounts one at the steps Composition and Export. It copies the computed colors into the style of each element, writes each image of the basemap, a blob URL of the page, in a data URL, and gives the image the size of the canvas, from the viewBox; the PNG has twice this size and a transparent background.

[presets.md](presets.md) describes how to turn an exported file into a preset, and [development.md](development.md) describes the tests of the exported files.

## Import

`ImportModal` works in two steps, and both are actions of `src/stores/composition.ts`.

`readConfigurationFile` runs when the user selects a file. It passes the file to `importFromFile`, in `src/services/export/composite-import-service.ts`. The service requires a name that ends in `.json` and a size of at most 10 MB, parses the text and calls `readCompositeConfig`. Each failure has a code of `ImportError`, in `src/core/types/errors.ts`, and `ImportModal` shows the message that `useErrorMessage` gives for it.

`importConfiguration` applies the file when the user confirms. It sets the active territories to the territories of the file, and writes `referenceScale`, `canvasDimensions` and the parameters of each territory. It then loads the geographic data that the store lacks and updates the cartographer. An exception during these steps gives the error `IMPORT_APPLICATION_FAILED`.

## Files of another atlas

The codes of the territories in a file belong to one atlas, so the application refuses a file of another atlas. `checkAtlasCompatibility`, in `src/core/presets/composite-config.ts`, compares `metadata.atlasId` with the id of the current atlas and returns `IMPORT_ATLAS_MISMATCH` with the two ids. `readConfigurationFile` calls it after the file is read, so the user sees the refusal before applying anything. To import this file, the user selects its atlas and opens the file again.

`readConfigurationFile` returns `IMPORT_ATLAS_NOT_LOADED` when the loaded configuration differs from the selected atlas.

## Deprecated forms

`readCompositeConfig`, in `src/core/presets/composite-config.ts`, reads the format of the specification and the forms that earlier versions of the application exported. It rewrites these forms and passes the result to `validateConfig`, which decides whether the file is accepted. Each file of `src/__tests__/fixtures/exports/` holds one of these forms.

- `focusLongitude`, `focusLatitude` and `rotateGamma` become `center` for a cylindrical projection and `rotate` for the other families, through `replaceDeprecatedPositioning` of `src/core/positioning/converters.ts`.
- A `rotateGamma` without the two focus values turns around the target point of the file. When the file gives no position, it turns around the `center` of the territory in the atlas configuration.
- A territory with neither `rotate` nor `center` takes the `center` that the atlas configuration gives to the territory, converted for its family.
- The parameters `projectionId` and `zoomLevel` are removed.
- A `family` outside `PROJECTION_FAMILIES` is replaced by the family of the definition in `projectionRegistry`.
- A `pixelClipExtent` equal to `null` is removed.
- A missing `referenceScale` takes `DEFAULT_REFERENCE_SCALE`, and missing `canvasDimensions` take the dimensions of the current canvas.

A projection id missing from `projectionRegistry` gives the issue `PRESET_PROJECTION_UNKNOWN`, and the import stops.

## Using a file in another application

[packages/projection-loader/README.md](../packages/projection-loader/README.md) describes the installation of `@atlas-composer/projection-loader`, the registration of the projections and the validation. The loader accepts the format of the specification and throws a `ConfigValidationError` for a deprecated form. To use a file in a deprecated form, import it in the application and export it again.
