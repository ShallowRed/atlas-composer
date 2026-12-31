// @vitest-environment node
import type { NeutralComposite } from '@atlas-composer/specification'
import { getPreset } from '@atlas-composer/preset-library'
import { describeComposite } from '@atlas-composer/projection-loader/neutral'
import { describe, expect, it } from 'vitest'
import { failureOf, run } from './cli'

describe('atlas-composer describe', () => {
  it('writes the neutral description of a preset to the standard output', async () => {
    const description: NeutralComposite = JSON.parse(run(['describe', 'portugal-adjusted']))

    expect(description).toEqual(describeComposite((await getPreset('portugal-adjusted'))!))
  })

  it('writes the same description for the file of the preset, at any resolution', () => {
    const fromFile = run(['describe', 'configs/presets/portugal/portugal-adjusted.json', '--resolution', '10m'])

    expect(fromFile).toBe(run(['describe', 'portugal-adjusted']))
  })

  it('writes the same description for a former identifier of the preset', () => {
    expect(run(['describe', 'portugal-standard'])).toBe(run(['describe', 'portugal-adjusted']))
  })

  it('refuses --data, --out and --coordinates', () => {
    expect(failureOf(['describe', 'portugal-adjusted', '--data', 'features.json'])).toContain('describe reads no geometry')
    expect(failureOf(['describe', 'portugal-adjusted', '--out', 'out.json'])).toContain('describe writes to the standard output')
    expect(failureOf(['describe', 'portugal-adjusted', '--coordinates', 'canvas'])).toContain('--coordinates')
  })
})
