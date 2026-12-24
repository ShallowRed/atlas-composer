import type { CompositeProjectionConfig } from '@atlas-composer/specification'
import { isZoneCode } from '@atlas-composer/specification'

/** The entries of the composition that place a territory: its own one, or each zone when it has none and the person did not uncheck it */
export function entrySelector<Entry extends { code: string }>(config: CompositeProjectionConfig, entries: readonly Entry[]): (code: string) => Entry[] {
  const byCode = new Map(entries.map(entry => [entry.code, entry]))
  const zones = entries.filter(({ code }) => isZoneCode(code))
  const unchecked = new Set(config.editor?.uncheckedTerritories?.map(({ code }) => code))
  return (code) => {
    const own = byCode.get(code)
    if (own) {
      return [own]
    }
    return unchecked.has(code) ? [] : zones
  }
}
