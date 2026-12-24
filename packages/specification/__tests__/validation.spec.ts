import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  isCompositeProjectionConfig,
  SPECIFICATION_VERSION,
  validateConfig,
  validateVersion,
} from '../src'

const minimal = JSON.parse(readFileSync('packages/specification/__tests__/fixtures/valid/minimal.json', 'utf8'))
const withEditor = JSON.parse(readFileSync('packages/specification/__tests__/fixtures/valid/editor.json', 'utf8'))

describe('validateConfig', () => {
  it('names the missing property in the path', () => {
    const config = structuredClone(minimal)
    delete config.metadata

    expect(validateConfig(config).errors).toEqual([
      { path: 'metadata', message: 'must have required property \'metadata\'', code: 'MISSING_FIELD' },
    ])
  })

  it('names the unknown parameter in the path', () => {
    const config = structuredClone(minimal)
    config.territories[0].projection.parameters.foo = 1

    expect(validateConfig(config).errors).toEqual([
      { path: 'territories[0].projection.parameters.foo', message: 'must NOT have additional properties', code: 'INVALID_VALUE' },
    ])
  })

  it('reports a value of the wrong type', () => {
    const config = { ...minimal, referenceScale: '2700' }

    expect(validateConfig(config).errors).toEqual([
      { path: 'referenceScale', message: 'must be number', code: 'INVALID_TYPE' },
    ])
  })

  it('reports a territory code outside the pattern', () => {
    const config = structuredClone(minimal)
    config.territories[0].code = 'TEST'

    expect(validateConfig(config).errors).toEqual([
      expect.objectContaining({ path: 'territories[0].code', code: 'INVALID_VALUE' }),
    ])
  })

  it('reports a version of another major', () => {
    expect(validateConfig({ ...minimal, version: '2.0' }).errors).toEqual([
      expect.objectContaining({ path: 'version', code: 'VERSION_UNSUPPORTED' }),
    ])
  })

  it('reports the second territory of a duplicate code', () => {
    const config = structuredClone(minimal)
    config.territories.push(structuredClone(config.territories[0]))

    expect(validateConfig(config)).toEqual({
      valid: false,
      errors: [{ path: 'territories[1].code', message: 'Duplicate territory code: FR-GP', code: 'INVALID_VALUE' }],
      warnings: [],
    })
  })

  it.each([
    [[[-1000000, -60], [10, 60]], 'territories[0].bounds[0][0]'],
    [[[-10, -10], [10, 91]], 'territories[0].bounds[1][1]'],
  ])('reports bounds off the globe %j', (bounds, path) => {
    const config = structuredClone(minimal)
    config.territories[0].bounds = bounds

    expect(validateConfig(config).errors).toEqual([
      expect.objectContaining({ path, code: 'INVALID_VALUE' }),
    ])
  })

  it('accepts 1000 territories and reports one more', () => {
    const config = structuredClone(minimal)
    config.territories = Array.from({ length: 1000 }, (_, index) => ({ ...structuredClone(minimal.territories[0]), code: `ZZ-${index + 1}` }))
    expect(validateConfig(config).valid).toBe(true)

    config.territories.push({ ...structuredClone(minimal.territories[0]), code: 'ZZ-1001' })
    expect(validateConfig(config).valid).toBe(false)
  })

  it.each(['width', 'height'] as const)('accepts a canvas %s of 10,000 pixels and refuses one more', (side) => {
    const config = structuredClone(minimal)
    config.canvasDimensions[side] = 10000
    expect(validateConfig(config).valid).toBe(true)

    config.canvasDimensions[side] = 10001
    expect(validateConfig(config).valid).toBe(false)
  })

  it('accepts bounds across the antimeridian and on the edges of the globe', () => {
    const config = structuredClone(minimal)
    config.territories.push({ ...structuredClone(config.territories[0]), code: 'FR-MQ', bounds: [[170, -90], [-170, 90]] })

    expect(validateConfig(config).valid).toBe(true)
  })

  it('reports an unchecked territory whose code is in the territories', () => {
    const config = structuredClone(withEditor)
    config.editor.uncheckedTerritories.push({ ...structuredClone(minimal.territories[0]) })

    expect(validateConfig(config).errors).toEqual([
      { path: 'editor.uncheckedTerritories[1].code', message: 'Duplicate territory code: FR-GP', code: 'INVALID_VALUE' },
    ])
  })

  it.each([
    ['editor', (editor: any) => editor],
    ['editor.tracedMainMap', (editor: any) => editor.tracedMainMap],
    ['editor.proposal', (editor: any) => editor.proposal],
    ['editor.reference', (editor: any) => editor.reference],
  ])('names an unknown property of %s in the path', (path, member) => {
    const config = structuredClone(withEditor)
    member(config.editor).unknown = true

    expect(validateConfig(config).errors).toEqual([
      { path: `${path}.unknown`, message: 'must NOT have additional properties', code: 'INVALID_VALUE' },
    ])
  })

  it.each([
    ['editor.uncheckedTerritories', (config: any, count: number) => config.editor.uncheckedTerritories = Array.from({ length: count }, (_, index) => ({ ...structuredClone(minimal.territories[0]), code: `ZZ-${index + 1}` }))],
    ['editor.reference.territories', (config: any, count: number) => config.editor.reference.territories = Array.from({ length: count }, (_, index) => ({ ...structuredClone(minimal.territories[0]), code: `ZZ-${index + 1}` }))],
    ['editor.proposal.codes', (config: any, count: number) => config.editor.proposal.codes = Array.from({ length: count }, (_, index) => `ZZ-${index + 1}`)],
    ['editor.proposal.additions', (config: any, count: number) => config.editor.proposal.additions = Array.from({ length: count }, (_, index) => `ZZ-${index + 1}`)],
    ['editor.layoutZones', (config: any, count: number) => config.editor.layoutZones = Array.from({ length: count }, (_, index) => `ZZ-${index + 1}`)],
  ])('accepts 1000 elements in %s and reports one more', (_path, fill) => {
    const config = structuredClone(withEditor)
    config.territories[0].code = 'FR-MQ'
    fill(config, 1000)
    expect(validateConfig(config).errors).toEqual([])

    fill(config, 1001)
    expect(validateConfig(config).valid).toBe(false)
  })

  it('reports a reason whose key is not a territory code', () => {
    const config = structuredClone(withEditor)
    config.editor.proposal.reasons.guadeloupe = 'equatorial'

    expect(validateConfig(config).valid).toBe(false)
  })

  it('accepts the format version it writes', () => {
    expect(validateConfig({ ...minimal, version: SPECIFICATION_VERSION }).valid).toBe(true)
  })
})

describe('validateVersion', () => {
  it.each(['1.0', '1.1', '1.12'])('accepts %s', (version) => {
    expect(validateVersion(version)).toBe(true)
  })

  it.each(['2.0', '0.9', '1', '1.0.0'])('refuses %s', (version) => {
    expect(validateVersion(version)).toBe(false)
  })
})

describe('isCompositeProjectionConfig', () => {
  it('applies the whole schema', () => {
    expect(isCompositeProjectionConfig(minimal)).toBe(true)
    expect(isCompositeProjectionConfig({ ...minimal, unknown: true })).toBe(false)
  })
})
