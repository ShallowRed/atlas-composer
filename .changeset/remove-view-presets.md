---
'@atlas-composer/preset-library': major
---

Remove the presets of type `split` and `built-in-composite` and their import paths, such as `@atlas-composer/preset-library/france/france-split` and `@atlas-composer/preset-library/france/france-builtin-d3cp`. `PresetType` and `listTypes()` lose the `split` and `built-in-composite` types. The atlas files and `atlas.schema.json` lose the `projectionPreferences.defaultCompositeProjection` field.
