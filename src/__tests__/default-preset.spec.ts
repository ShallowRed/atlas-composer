import { getDefaultPreset as getLibraryDefaultPreset } from '@atlas-composer/preset-library'
import { describe, expect, it } from 'vitest'
import atlasRegistry from '#configs/atlas-registry.json'
import { getDefaultPreset } from '@/core/atlases/registry'

const atlasIds = atlasRegistry.atlases.map(atlas => atlas.id)

describe('default preset of an atlas', () => {
  it.each(atlasIds)('is the same in the site and in preset-library for %s', (atlasId) => {
    expect(getLibraryDefaultPreset(atlasId)?.id).toBe(getDefaultPreset(atlasId)?.id)
  })
})
