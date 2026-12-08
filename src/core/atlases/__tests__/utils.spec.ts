import { describe, expect, it } from 'vitest'
import { FREE_WORLD_ATLAS_ID, isFreeWorld } from '@/core/atlases/utils'

describe('the free world', () => {
  it('is the atlas world', () => {
    expect(isFreeWorld(FREE_WORLD_ATLAS_ID)).toBe(true)
    expect(isFreeWorld('france')).toBe(false)
  })
})
