---
'@atlas-composer/specification': minor
---

Format 1.2 adds the optional `editor` field (`EditorState`): the unchecked territories, the box traced for the main map of the free world, the automatic proposal, the state that the editor's Reset all returns to, the zones that come from a preset's layout and the preset. `validateConfig` rejects a territory code that appears twice in `territories` and `editor.uncheckedTerritories` together. Versions older than 4.1.0 reject a file that contains `editor`.
