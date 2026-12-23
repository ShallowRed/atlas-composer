import type { PresetIssue } from '@/core/types/errors'
import type { Result } from '@/core/types/result'
import type { AtlasConfig } from '@/types'
import { describe, expect, it } from 'vitest'
import { readPresetFiles } from '@/__tests__/test-utils'
import { readCompositeConfig } from '@/core/presets'
import { validateCompositePreset } from '@/core/presets/validator'
import { DEFAULT_CANVAS_DIMENSIONS } from '@/core/projections/defaults'

interface IssueCase<C extends PresetIssue['code']> {
  run: () => PresetIssue[]
  expected: PresetIssue & { code: C }
}

function issuesOf(result: Result<unknown, PresetIssue[]>): PresetIssue[] {
  return result.ok ? [] : result.error
}

function frenchPreset(alter: (preset: any) => void) {
  const preset = JSON.parse(readPresetFiles().find(({ id }) => id === 'france-departments-equal')!.json)
  alter(preset)
  return preset
}

function compositeIssues(alter: (preset: any) => void): PresetIssue[] {
  return issuesOf(validateCompositePreset(frenchPreset(alter)))
}

// The issues of a file that the import reads
function importIssues(alter: (preset: any) => void): PresetIssue[] {
  return issuesOf(readCompositeConfig(frenchPreset(alter), { atlasConfig: { id: 'france' } as AtlasConfig, canvasDimensions: DEFAULT_CANVAS_DIMENSIONS }))
}

const CASES = {
  PRESET_SCHEMA_INVALID_TYPE: {
    run: () => compositeIssues((preset) => { preset.referenceScale = 'large' }),
    expected: { code: 'PRESET_SCHEMA_INVALID_TYPE', path: 'referenceScale' },
  },
  PRESET_SCHEMA_MISSING_FIELD: {
    run: () => compositeIssues((preset) => { delete preset.territories }),
    expected: { code: 'PRESET_SCHEMA_MISSING_FIELD', path: 'territories' },
  },
  PRESET_SCHEMA_INVALID_VALUE: {
    run: () => compositeIssues((preset) => { preset.territories[1].code = preset.territories[0].code }),
    expected: { code: 'PRESET_SCHEMA_INVALID_VALUE', path: 'territories[1].code' },
  },
  PRESET_SCHEMA_VERSION_UNSUPPORTED: {
    run: () => compositeIssues((preset) => { preset.version = 'x' }),
    expected: { code: 'PRESET_SCHEMA_VERSION_UNSUPPORTED', path: 'version' },
  },
  PRESET_PARAMETER_REQUIRED: {
    run: () => compositeIssues((preset) => { delete preset.territories[0].projection.parameters.parallels }),
    expected: { code: 'PRESET_PARAMETER_REQUIRED', territory: 'FR-MET', parameter: 'parallels' },
  },
  PRESET_POSITIONING_REQUIRED: {
    run: () => compositeIssues((preset) => {
      delete preset.territories[0].projection.parameters.rotate
      delete preset.territories[0].projection.parameters.center
    }),
    expected: { code: 'PRESET_POSITIONING_REQUIRED', territory: 'FR-MET' },
  },
  PRESET_PROJECTION_ID_INVALID: {
    run: () => compositeIssues((preset) => { preset.territories[0].projection.id = '' }),
    expected: { code: 'PRESET_PROJECTION_ID_INVALID', territory: 'FR-MET' },
  },
  PRESET_PROJECTION_UNKNOWN: {
    run: () => importIssues((preset) => { preset.territories[0].projection.id = 'flat-earth' }),
    expected: { code: 'PRESET_PROJECTION_UNKNOWN', territory: 'FR-MET', projectionId: 'flat-earth' },
  },
} satisfies { [C in PresetIssue['code']]: IssueCase<C> }

describe('preset issues', () => {
  it.each(Object.values(CASES))('$expected.code is produced by its rule', ({ run, expected }) => {
    expect(run()).toContainEqual(expected)
  })
})
