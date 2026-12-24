---
'@atlas-composer/specification': major
---

The schema bounds each side of a canvas to 10,000 pixels, in `canvasDimensions` and in `editor.reference.canvasDimensions`. `validateConfig` refuses a configuration with a longer side.
