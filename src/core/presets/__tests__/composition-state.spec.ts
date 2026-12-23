import type { CompositeProjectionConfig } from '@atlas-composer/specification'
import type { TerritoryCode } from '@/types/branded'
import type { CompositionEntry } from '@/types/territory'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { readPresetFiles } from '@/__tests__/test-utils'
import { compositionStateFromConfig, emptyCompositionState, entryName, exportedFile, insertInCatalogueOrder } from '../composition-state'
import { extractTerritoryParameters } from '../converter'

const compositePresets = readPresetFiles()
  .filter(({ type }) => type === 'composite-custom')
  .map(({ id, json }) => ({ id, config: JSON.parse(json) as CompositeProjectionConfig }))
const config = compositePresets.find(({ id }) => id === 'france-inhabited-adjusted')!.config

function entry(code: string, bounds?: CompositionEntry['bounds']): CompositionEntry {
  return { code: code as TerritoryCode, name: code, ...(bounds && { bounds }) }
}

describe('compositionStateFromConfig', () => {
  it('gives the parameters, the territories and the entries in the order of the file and the canvas of a composite file', () => {
    const canvas = { referenceScale: config.referenceScale, dimensions: config.canvasDimensions }
    expect(compositionStateFromConfig(config)).toEqual({
      territoryParameters: extractTerritoryParameters(config),
      activeTerritories: config.territories.map(({ code }) => code),
      entries: config.territories.map(({ code, name, bounds }) => ({ code, name, bounds })),
      canvas,
      reference: { territoryParameters: extractTerritoryParameters(config), canvas },
    })
  })

  it.each(compositePresets)('gives an entry by territory of $id, with the code, the name and the bounds of the file, in its order', ({ config }) => {
    expect(compositionStateFromConfig(config).entries).toEqual(config.territories.map(({ code, name, bounds }) => ({ code, name, bounds })))
  })

  it('gives no bounds to an entry whose territory has none in the file', () => {
    const [first, ...rest] = config.territories
    const { bounds: _bounds, ...withoutBounds } = first!

    const [read] = compositionStateFromConfig({ ...config, territories: [withoutBounds, ...rest] }).entries

    expect(read).toEqual({ code: first!.code, name: first!.name })
  })
})

describe('compositionStateFromConfig on the editor state', () => {
  const format = JSON.parse(readFileSync('packages/specification/__tests__/fixtures/valid/editor.json', 'utf8')) as CompositeProjectionConfig
  const [guadeloupe] = format.territories
  const [guyane] = format.editor!.uncheckedTerritories!
  const zone = (code: string, bounds: CompositionEntry['bounds']) => ({ ...guadeloupe!, code, name: code, bounds: bounds! })
  const world: CompositionEntry['bounds'] = [[-180, -90], [180, 90]]
  const box: CompositionEntry['bounds'] = [[-12, 34], [32, 60]]
  const file: CompositeProjectionConfig = {
    ...format,
    territories: [zone('ZZ-1', world), guadeloupe!],
    editor: {
      ...format.editor,
      uncheckedTerritories: [guyane!, zone('ZZ-2', [[0, 0], [10, 10]])],
      tracedMainMap: { code: 'ZZ-1', bounds: box! },
      layoutZones: ['ZZ-1', 'ZZ-9', 'FR-GP'],
    },
  }
  const catalogueCodes = ['FR-GP', 'FR-MQ', 'FR-GF']

  it('gives the unchecked territories an entry in the order of the catalogue and their parameters, outside the active codes', () => {
    const state = compositionStateFromConfig(file, { catalogueCodes })

    // A zone goes before the main map, whose traced box it does not contain
    expect(state.entries.map(({ code }) => code)).toEqual(['ZZ-2', 'ZZ-1', 'FR-GP', 'FR-GF'])
    expect(state.activeTerritories).toEqual(['ZZ-1', 'FR-GP'])
    expect(state.territoryParameters).toEqual(extractTerritoryParameters({ territories: [...file.territories, ...file.editor!.uncheckedTerritories!] }))
  })

  it('gives the traced box to the entry of the main map', () => {
    expect(compositionStateFromConfig(file).entries.find(({ code }) => code === 'ZZ-1')).toEqual({ code: 'ZZ-1', name: 'ZZ-1', bounds: world, traced: box })
  })

  it('takes for an import the active territories and the canvas as the reference, without proposal, zone of a layout nor preset', () => {
    const state = compositionStateFromConfig(file)

    expect(state.reference).toEqual({ territoryParameters: extractTerritoryParameters(file), canvas: { referenceScale: file.referenceScale, dimensions: file.canvasDimensions } })
    expect(state).not.toHaveProperty('proposal')
    expect(state).not.toHaveProperty('layoutZones')
    expect(state).not.toHaveProperty('presetId')
  })

  it('takes for a resume the reference, the proposal, the zones of a layout that are zones of the entries and the preset', () => {
    const state = compositionStateFromConfig(file, { resume: true })
    const { reference } = file.editor!

    expect(state.reference).toEqual({ territoryParameters: extractTerritoryParameters(reference!), canvas: { referenceScale: reference!.referenceScale, dimensions: reference!.canvasDimensions } })
    expect(state.proposal).toEqual(file.editor!.proposal)
    expect(state.layoutZones).toEqual(['ZZ-1'])
    expect(state.presetId).toBe('france-inhabited-equal')
  })

  it.each(['france-unknown', 'japan-adjusted'])('ignores for a resume the preset %s, which is not one of the atlas', (presetId) => {
    const state = compositionStateFromConfig({ ...file, editor: { ...file.editor, presetId } }, { resume: true })

    expect(state).not.toHaveProperty('presetId')
  })
})

describe('exportedFile', () => {
  const format = JSON.parse(readFileSync('packages/specification/__tests__/fixtures/valid/editor.json', 'utf8')) as CompositeProjectionConfig

  it('leaves out the reference, the zones of a layout and the preset, and keeps the other members of the editor state', () => {
    const { reference: _reference, layoutZones: _layoutZones, presetId: _presetId, ...editor } = format.editor!

    expect(exportedFile(format)).toEqual({ ...format, editor })
  })

  it('leaves out an editor state that holds only the reference, the zones of a layout and the preset', () => {
    const { editor: _editor, ...file } = format

    expect(exportedFile({ ...format, editor: { reference: format.editor!.reference, layoutZones: ['ZZ-1'], presetId: 'france-inhabited-equal' } })).toEqual(file)
  })

  it('gives a file without editor state as it is', () => {
    expect(exportedFile(config)).toBe(config)
  })
})

describe('entryName', () => {
  const catalogue = [{ code: 'FR-GP' as TerritoryCode, name: { en: 'Guadeloupe', fr: 'Guadeloupe' } }]

  it('gives the name of the catalogue for a code that it declares', () => {
    expect(entryName('FR-GP', 'GP', catalogue)).toEqual({ en: 'Guadeloupe', fr: 'Guadeloupe' })
  })

  it('gives the fallback name for a code that the catalogue does not declare', () => {
    expect(entryName('FR-XX', { en: 'Elsewhere' }, catalogue)).toEqual({ en: 'Elsewhere' })
  })
})

describe('emptyCompositionState', () => {
  it('gives no entry, no active code, no parameter and the default canvas', () => {
    expect(emptyCompositionState()).toEqual({ territoryParameters: {}, activeTerritories: [], entries: [], canvas: { referenceScale: 2700, dimensions: { width: 960, height: 500 } } })
  })
})

describe('insertInCatalogueOrder', () => {
  const catalogueCodes = ['A', 'B', 'C', 'D']

  it('inserts an entry before the first entry that follows it in the catalogue', () => {
    expect(insertInCatalogueOrder([entry('A'), entry('D')], entry('B'), catalogueCodes)).toEqual([entry('A'), entry('B'), entry('D')])
  })

  it('inserts an entry first when every entry follows it in the catalogue', () => {
    expect(insertInCatalogueOrder([entry('C'), entry('B')], entry('A'), catalogueCodes)).toEqual([entry('A'), entry('C'), entry('B')])
  })

  it('appends an entry that no entry follows in the catalogue', () => {
    expect(insertInCatalogueOrder([entry('A'), entry('B')], entry('D'), catalogueCodes)).toEqual([entry('A'), entry('B'), entry('D')])
  })

  it('appends an entry whose code the catalogue does not declare', () => {
    expect(insertInCatalogueOrder([entry('A'), entry('C')], entry('X'), catalogueCodes)).toEqual([entry('A'), entry('C'), entry('X')])
  })

  it('inserts a zone after the zones at the head and before any other entry', () => {
    expect(insertInCatalogueOrder([entry('A'), entry('C')], entry('ZZ-1'), catalogueCodes)).toEqual([entry('ZZ-1'), entry('A'), entry('C')])
    expect(insertInCatalogueOrder([entry('ZZ-1'), entry('A')], entry('ZZ-2'), catalogueCodes)).toEqual([entry('ZZ-1'), entry('ZZ-2'), entry('A')])
    expect(insertInCatalogueOrder([entry('ZZ-1')], entry('ZZ-2'), catalogueCodes)).toEqual([entry('ZZ-1'), entry('ZZ-2')])
  })

  it('inserts a territory of the catalogue after the zones', () => {
    expect(insertInCatalogueOrder([entry('ZZ-1'), entry('C')], entry('A'), catalogueCodes)).toEqual([entry('ZZ-1'), entry('A'), entry('C')])
  })

  it('passes over the entries whose code the catalogue does not declare', () => {
    expect(insertInCatalogueOrder([entry('X'), entry('C')], entry('B'), catalogueCodes)).toEqual([entry('X'), entry('B'), entry('C')])
  })

  it('keeps the bounds of the inserted entry and leaves the given entries unchanged', () => {
    const entries = [entry('A')]

    expect(insertInCatalogueOrder(entries, entry('B', [[0, 0], [1, 1]]), catalogueCodes)).toEqual([entry('A'), entry('B', [[0, 0], [1, 1]])])
    expect(entries).toEqual([entry('A')])
  })
})
