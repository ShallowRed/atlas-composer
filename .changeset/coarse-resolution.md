---
'@atlas-composer/preset-library': patch
'@atlas-composer/cli': patch
---

At `110m`, `buildTerritories` leaves out the territories that Natural Earth does not draw, such as Malta or Réunion, and lists them in `emptyTerritories`. It threw an error for the atlases that hold such territories, and `atlas-composer territories <atlas> --resolution 110m` failed.
