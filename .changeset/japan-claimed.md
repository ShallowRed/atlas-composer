---
'@atlas-composer/preset-library': minor
---

Adds the preset `japan-claimed-adjusted`, which places three groups of islands claimed by several states on the layout of `japan-inhabited-equal`: the Southern Kurils (`JP-KUR`), extracted from Russia, Dokdo (`JP-DOK`), extracted from South Korea, and the Senkaku islands (`JP-SEN`). Dokdo takes its coast from OpenStreetMap, the two other groups from the USGS. Natural Earth draws the Senkaku islands at 10m only: compose this preset with `--resolution 10m` in the CLI, or with the 10m data and `@atlas-composer/preset-library/coastlines` in the library.
