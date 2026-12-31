---
'@atlas-composer/cli': minor
---

Add the `project` command and the `projectFeatures` function (also exported from `@atlas-composer/cli/compose` for browser use) to project arbitrary GeoJSON FeatureCollections of points, lines and polygons into the composite coordinate space. Expose `--coordinates canvas|main-frame` on `compose` and `project`, and drop flat rings and oversized stray holes in `canvas` space.
