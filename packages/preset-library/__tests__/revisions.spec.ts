import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import process from 'node:process'
import { describe, expect, it } from 'vitest'

interface RegistryPreset {
  id: string
  configPath: string
  revisions: { date: string, reason?: { en: string, fr: string } }[]
}

const FINGERPRINTS = 'packages/preset-library/__tests__/fixtures/revisions.json'

function readJson(path: string) {
  return JSON.parse(readFileSync(path, 'utf8'))
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortKeys)
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a < b ? -1 : 1).map(([key, child]) => [key, sortKeys(child)]))
  }
  return value
}

// What a revision counts as the drawing of a preset. The bounds of a named territory only choose where its data is projected; those of a zone choose the countries drawn
function drawingOf({ referenceScale, canvasDimensions, territories }: any) {
  return {
    referenceScale,
    canvasDimensions,
    territories: territories.map(({ name: _name, bounds, ...territory }: any) => territory.code.startsWith('ZZ-') ? { ...territory, bounds } : territory),
  }
}

function fingerprintOf(config: unknown): string {
  return createHash('sha256').update(JSON.stringify(sortKeys(drawingOf(config)))).digest('hex')
}

const presets: RegistryPreset[] = readJson('configs/atlas-registry.json').atlases.flatMap((atlas: { presets: RegistryPreset[] }) => atlas.presets)
const configOf = (preset: RegistryPreset) => readJson(`configs/${preset.configPath}`)
const fingerprints: Record<string, string[]> = existsSync(FINGERPRINTS) ? readJson(FINGERPRINTS) : {}

// Adds the fingerprint of a revision that has none, and keeps those of the earlier revisions
if (process.env.UPDATE_PRESET_REVISIONS) {
  for (const preset of presets) {
    const known = fingerprints[preset.id] ??= []
    if (known.length === preset.revisions.length - 1) {
      known.push(fingerprintOf(configOf(preset)))
    }
  }
  writeFileSync(FINGERPRINTS, `${JSON.stringify(fingerprints, null, 2)}\n`)
}

describe('revisions of a preset', () => {
  it('records the fingerprints of the presets of the registry only', () => {
    expect(Object.keys(fingerprints).sort()).toEqual(presets.map(({ id }) => id).sort())
  })

  it.each(presets)('gives $id a revision for each drawing', (preset) => {
    const known = fingerprints[preset.id] ?? []

    expect(known.at(-1), 'the drawing changed: add a revision to the registry, then run this test with UPDATE_PRESET_REVISIONS=1').toBe(fingerprintOf(configOf(preset)))
    expect(known).toHaveLength(preset.revisions.length)
  })

  it.each(presets)('gives a reason to each revision of $id after the first, in the order of their dates', ({ revisions }) => {
    const dates = revisions.map(({ date }) => date)

    expect(dates).toEqual([...dates].sort())
    for (const { reason } of revisions.slice(1)) {
      expect(reason).toEqual({ en: expect.stringMatching(/\S/), fr: expect.stringMatching(/\S/) })
    }
  })

  const drawn = {
    referenceScale: 100,
    canvasDimensions: { width: 10, height: 10 },
    territories: [
      { code: 'A', name: 'A', bounds: [[0, 0], [1, 1]], projection: { parameters: { scaleMultiplier: 1 } }, layout: { translateOffset: [0, 0] } },
      { code: 'ZZ-1', name: 'Zone', bounds: [[0, 0], [1, 1]], projection: { parameters: { scaleMultiplier: 1 } }, layout: { translateOffset: [5, 0] } },
    ],
  }
  const [territory, zone] = drawn.territories

  it.each([
    ['the reference scale', { ...drawn, referenceScale: 101 }],
    ['the canvas', { ...drawn, canvasDimensions: { width: 11, height: 10 } }],
    ['a frame', { ...drawn, territories: [{ ...territory, layout: { translateOffset: [1, 0] } }, zone] }],
    ['the projection of a territory', { ...drawn, territories: [{ ...territory, projection: { parameters: { scaleMultiplier: 2 } } }, zone] }],
    ['the bounds of a zone', { ...drawn, territories: [territory, { ...zone, bounds: [[0, 0], [2, 1]] }] }],
  ])('counts %s as the drawing', (_part, changed) => {
    expect(fingerprintOf(changed)).not.toBe(fingerprintOf(drawn))
  })

  it.each([
    ['the name', { name: 'B' }],
    ['the bounds', { bounds: [[0, 0], [2, 1]] }],
  ])('leaves %s of a named territory out of the drawing', (_part, change) => {
    expect(fingerprintOf({ ...drawn, territories: [{ ...territory, ...change }, zone] })).toBe(fingerprintOf(drawn))
  })
})
