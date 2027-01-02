---
'@atlas-composer/projection-core': patch
'@atlas-composer/projection-loader': patch
---

`invertWithBoundsValidation` rejects non-finite coordinates, latitudes beyond 90 degrees and off-globe pixels whose forward projection diverges by more than 0.5 pixel (such as corners outside `orthographic`, `natural-earth`, `equal-earth`, `azimuthal-equal-area`, `conic-equal-area` or wrapped `mercator` copies).
