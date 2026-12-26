---
'@atlas-composer/preset-library': patch
---

`hasArea` and the orientation of the rings measure a ring from its first point: aligned points far from the origin have no area, and a ring that spans more than 180° of longitude always has one. The territories of every atlas keep the same geometry.
