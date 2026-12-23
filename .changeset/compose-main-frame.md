---
'@atlas-composer/cli': minor
---

`composeTerritories` takes `{ coordinateSpace: 'main-frame' }`: the territories of the largest frame keep their own longitudes and latitudes, and the insets get those of their place around it, so that other data overlays the main frame. When an inset has no place there, as beside a map of the whole world, the collection has the coordinates of the canvas. The result holds `coordinateSpace` and `mainFrame`.

`@atlas-composer/cli/compose` exports `composeTerritories` for a browser, without the command.

`compose` draws in each zone the territories that have no frame of their own: `europe-adjusted-west` and `europe-adjusted-east` hold 45 territories, where they held 9. A territory that two zones cover is written once for each. The territories that an exported file lists in `editor.uncheckedTerritories` are left out. The territories that no zone shows are in `emptyCodes`, where they were in `skippedCodes`: nine for `europe-adjusted-west`. Each feature has the property `frame`, the code of the frame that shows it, and `<out>.json` holds `coordinateSpace`.
