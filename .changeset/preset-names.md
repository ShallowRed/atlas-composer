---
'@atlas-composer/preset-library': major
---

The ID of a preset names its territories, when the atlas has others, and its scale: `equal` when the scale of every territory is within 10% of that of the main one, `adjusted` otherwise.

- `france-pseudo-d3cp` is `france-inhabited-adjusted`, `france-proportional` is `france-inhabited-equal` and `france-standard` is `france-departments-equal`.
- `europe-standard` is `europe-adjusted-west` and `europe-pseudo-d3cp` is `europe-adjusted-east`. `usa-pseudo-d3cp` is `usa-adjusted`.
- `ecuador-standard`, `norway-standard` and `spain-standard` end with `-equal`.
- `brazil-standard`, `chile-standard`, `fiji-standard`, `japan-standard`, `macaronesia-standard`, `malaysia-standard`, `new-zealand-standard`, `portugal-standard`, `south-africa-standard` and `south-west-indian-ocean-standard` end with `-adjusted`.

`getPreset`, `getPresetMetadata`, `getPresetPath` and the CLI still take the former IDs. `catalog.presets` is keyed by the current IDs, and the import of a JSON file takes the current path: `@atlas-composer/preset-library/france/france-departments-equal`.

Each entry of the catalog has `revision` and `revisedOn`, the number and the date of the latest change of its drawing.
