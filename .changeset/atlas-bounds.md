---
'@atlas-composer/preset-library': patch
---

The bounds of each territory cover its coasts at 10m, in the atlases and in the presets. In the presets, the composite projects each point of the coasts that the frames show, among them Porto Santo in Madeira, the Florida Keys, the coasts of Guam and American Samoa, and the north of Svalbard. In the `europe` atlas, the bounds of `GB` cover Northern Ireland, the Hebrides and Shetland. At 10m, `buildTerritories` gives the Isles of Scilly to `GB` in the `europe` atlas and Amatignak to `US-ALEU` in the `usa` atlas. The entry `FR` of the `south-west-indian-ocean` atlas keeps the bounds of metropolitan France.
