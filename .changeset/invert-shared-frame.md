---
'@atlas-composer/projection-core': patch
'@atlas-composer/projection-loader': patch
---

`invertWithBoundsValidation` inverts a pixel of a frame that several sub-projections share in the one whose bounds contain its inverse, trying them from the last drawn to the first. In the `france-proportional` preset, where Saint-Martin and Saint-Barthélemy share a frame, `invert` returns the coordinates of a point of Saint-Martin. A pixel of a frame drawn over another frame is inverted in the topmost frame alone.
