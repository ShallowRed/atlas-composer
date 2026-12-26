import type { CompositionEntry } from '@/types/territory'
import { describe, expect, it } from 'vitest'
import { readPresetFiles } from '@/__tests__/test-utils'
import { validateCompositePreset } from '@/core/presets/validator'
import { coversWorld, drawingOrder, isInsetOf, isZoneCode } from '@/core/zones'

describe('presets of configs/presets', () => {
  it.each(readPresetFiles())('$path is valid', ({ json }) => {
    expect(validateCompositePreset(JSON.parse(json))).toMatchObject({ ok: true })
  })

  // The state of the editor belongs to an exported file or to a saved composition, not to a layout of the registry
  it.each(readPresetFiles())('$path holds no editor state', ({ json }) => {
    expect(JSON.parse(json)).not.toHaveProperty('editor')
  })

  it.each(readPresetFiles())('$path has no inset on a territory, lists each inset before its zone, and draws its zones under its territories', ({ json }) => {
    const { territories } = JSON.parse(json) as { territories: CompositionEntry[] }
    const zones = territories.filter(({ code }) => isZoneCode(code))
    const order = [
      ...zones.filter(({ bounds }) => coversWorld(bounds)),
      ...zones.filter(({ bounds }) => !coversWorld(bounds)).reverse(),
      ...territories.filter(({ code }) => !isZoneCode(code)),
    ]

    for (const [index, host] of territories.entries()) {
      const misplaced = territories.filter((zone, place) => isInsetOf(zone, host) && (!isZoneCode(host.code) || place > index))
      expect(misplaced.map(({ code }) => code), host.code).toEqual([])
    }
    expect(drawingOrder(territories, entry => entry)).toEqual(order)
  })
})
