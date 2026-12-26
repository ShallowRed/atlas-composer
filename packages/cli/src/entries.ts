import type { CompositeProjectionConfig } from '@atlas-composer/specification'
import { insetsShowing, isZoneCode } from '@atlas-composer/specification'

/**
 * The entries of the composition that place a territory: its own one and the insets that show a part of it,
 * or each zone when it has none and the person did not uncheck it
 */
export function entrySelector<Entry extends { code: string }>(config: CompositeProjectionConfig, entries: readonly Entry[]): (code: string) => Entry[] {
  const byCode = new Map(entries.map(entry => [entry.code, entry]))
  const zones = entries.filter(({ code }) => isZoneCode(code))
  const unchecked = new Set(config.editor?.uncheckedTerritories?.map(({ code }) => code))
  const boundsOf = new Map(config.territories.map(({ code, bounds }) => [code, bounds]))
  return (code) => {
    const own = byCode.get(code)
    if (own) {
      return [own, ...insetsShowing(boundsOf.get(code), config.territories).flatMap(inset => byCode.get(inset.code) ?? [])]
    }
    return unchecked.has(code) ? [] : zones
  }
}
