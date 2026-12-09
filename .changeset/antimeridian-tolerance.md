---
'@atlas-composer/cli': patch
---

Take a vertex within 0.002 degree of the antimeridian as a vertex on it, the tolerance that the Atlas composer site uses to draw the borders. The geometries written from world-atlas at 10m, 50m and 110m are unchanged: none of their vertices lies between 0.001 and 0.002 degree from the antimeridian.
