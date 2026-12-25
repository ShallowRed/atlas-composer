---
'@atlas-composer/specification': minor
'@atlas-composer/projection-loader': minor
'@atlas-composer/cli': patch
---

Format 1.3 adds the optional field `editor.borders`, whose value `un-maps` asks the free world for the countries as the maps of the United Nations attach them. Loaders ignore it, and older versions reject a file that contains it. `atlas-composer compose` draws the countries by de facto control and says so on the standard error for such a file.
