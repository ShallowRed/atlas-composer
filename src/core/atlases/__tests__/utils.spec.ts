import { describe, expect, it } from 'vitest'
import { FREE_WORLD_ATLAS_ID, getInitialTerritoryMode, hasCustomComposite, isFreeWorld } from '@/core/atlases/utils'

const OPTIONS = [{ value: 'metropole-only', label: 'Metropole' }, { value: 'all-territories', label: 'All' }]

describe('getInitialTerritoryMode', () => {
  it('gives the first option of an atlas with a territory selector', () => {
    expect(getInitialTerritoryMode({ hasTerritorySelector: true, territoryModeOptions: OPTIONS })).toBe('metropole-only')
  })

  it('gives all territories to an atlas without territory selector', () => {
    expect(getInitialTerritoryMode({ hasTerritorySelector: false })).toBe('all-territories')
  })

  it('gives all territories to a wildcard atlas without option', () => {
    expect(getInitialTerritoryMode({ hasTerritorySelector: true, isWildcard: true, territoryModeOptions: [] })).toBe('all-territories')
  })

  it('throws for an atlas with a territory selector and no option', () => {
    expect(() => getInitialTerritoryMode({ hasTerritorySelector: true, territoryModeOptions: [] })).toThrow()
  })
})

describe('the free world', () => {
  it('is the atlas world in the custom composite view only', () => {
    expect(isFreeWorld(FREE_WORLD_ATLAS_ID, 'composite-custom')).toBe(true)
    expect(isFreeWorld(FREE_WORLD_ATLAS_ID, 'unified')).toBe(false)
    expect(isFreeWorld('france', 'composite-custom')).toBe(false)
  })

  it('gives a custom composite to an atlas with a catalogue in any view, and to the atlas world in the free world only', () => {
    const france = { id: 'france', compositeTerritories: { territories: [] } }
    const world = { id: FREE_WORLD_ATLAS_ID }

    expect(hasCustomComposite(france, 'unified')).toBe(true)
    expect(hasCustomComposite(world, 'composite-custom')).toBe(true)
    expect(hasCustomComposite(world, 'unified')).toBe(false)
  })
})
