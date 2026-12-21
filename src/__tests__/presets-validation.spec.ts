import { describe, expect, it } from 'vitest'
import { readPresetFiles } from '@/__tests__/test-utils'
import { validateCompositePreset } from '@/core/presets/validator'

describe('presets of configs/presets', () => {
  it.each(readPresetFiles())('$path is valid', ({ json }) => {
    expect(validateCompositePreset(JSON.parse(json))).toMatchObject({ ok: true })
  })

  // The state of the editor belongs to an exported file or to a saved composition, not to a layout of the registry
  it.each(readPresetFiles())('$path holds no editor state', ({ json }) => {
    expect(JSON.parse(json)).not.toHaveProperty('editor')
  })
})
