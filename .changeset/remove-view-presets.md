---
'@atlas-composer/preset-library': major
---

Remove the presets of type `split`, `built-in-composite` and `unified` and their import paths, such as `@atlas-composer/preset-library/france/france-split`, `@atlas-composer/preset-library/france/france-builtin-d3cp` and `@atlas-composer/preset-library/france/france-unified`. `PresetType` and `listTypes()` keep the `composite-custom` type only, and the atlas `world` has no preset. The atlas files and `atlas.schema.json` lose the `projectionPreferences.defaultCompositeProjection` field; `usa.json` and `world.json` lose their `modes` field, `france.json` loses its `incremental` territory collection, and `world.json` recommends `natural-earth` only. Remove `isViewModeType`, `listViewModePresets`, `listCompositePresets` and the `includeViewModes` option of `listPresets`, which returns every preset.
