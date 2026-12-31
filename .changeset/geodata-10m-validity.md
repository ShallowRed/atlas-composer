---
'@atlas-composer/preset-library': patch
---

Repair invalid 10m coast geometries in `coastlines.json` (`FJ-MAIN`, `FR-PF`, `FR-RE`, `FR-TF`, `FR-YT`, `KI-G`, `KI-P`, `MU`, `TO` and `US-PR`), removing duplicate lake and lagoon polygons, resolving inter-polygon crossings, untangling self-crossing Natural Earth fallback rings and aligning antimeridian cuts. Strip collapsed flat holes and zero-area 180° fold-backs in `buildTerritories`.
