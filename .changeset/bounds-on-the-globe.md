---
'@atlas-composer/specification': major
---

The schema bounds the numbers of `geoBounds`: longitudes in [-180, 180], latitudes in [-90, 90]. `validateConfig` refuses a territory whose `bounds` leave the globe; a box across the antimeridian stays valid.
