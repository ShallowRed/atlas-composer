---
'@atlas-composer/preset-library': minor
---

`fiji-adjusted` draws Ceva-i-Ra with the scale multiplier 100, and `brazil-adjusted` draws Saint Peter and Saint Paul with the scale multiplier 700: at 4 and 40, the coasts of these islets measure less than one pixel. Compose these two presets with the coasts of `@atlas-composer/preset-library/coastlines`: without them, Natural Earth draws the islets outside of their frames. A composition saved with the former multipliers keeps them.
