---
'@atlas-composer/preset-library': minor
'@atlas-composer/cli': minor
---

At 10m, 41 territories made of islands take their coasts from USGS Global Islands and OpenStreetMap: Natural Earth draws some of these islands several kilometers away from their place, such as Trindade, Ceva-i-Ra and Saint Peter and Saint Paul. `@atlas-composer/preset-library/coastlines` holds these coasts, and `createNaturalEarthSource` takes them as its fourth argument. The command `atlas-composer` reads them with `--resolution 10m`, and draws Ceva-i-Ra and Saint Peter and Saint Paul with them at every resolution. Without this argument, `buildTerritories` gives the same territories.
