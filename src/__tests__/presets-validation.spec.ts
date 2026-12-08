import { describe, expect, it } from 'vitest'
import { readPresetFiles } from '@/__tests__/test-utils'
import { validateCompositePreset } from '@/core/presets/validator'

describe('presets of configs/presets', () => {
  it.each(readPresetFiles())('$path is valid', ({ json }) => {
    expect(validateCompositePreset(JSON.parse(json))).toMatchObject({ ok: true })
  })
})
