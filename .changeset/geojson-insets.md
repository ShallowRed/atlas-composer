---
'@atlas-composer/specification': minor
'@atlas-composer/cli': minor
'@atlas-composer/projection-loader': patch
---

`atlas-composer compose` writes a territory once more in each inset that shows a part of it: a zone whose bounds lie within those of another entry. The `frame` property tells the features apart. `@atlas-composer/specification` exports `isInsetOf`, `insetsShowing`, `containsBox` and `boxRects`. The README of the loader says how to place a point of an inset on the main map.
