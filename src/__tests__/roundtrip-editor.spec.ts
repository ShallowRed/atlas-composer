import type { CompositeProjectionConfig, GeoBounds } from '@atlas-composer/specification'
import type { AtlasId, PresetId, TerritoryCode } from '@/types/branded'
import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { importIntoApplication, openAtlasWithCartographer, openFreeWorldWithCartographer, openLinkOf, resumeIntoApplication, savedText } from '@/__tests__/composite-utils'
import { getAtlasConfig } from '@/core/atlases/registry'
import { readCompositionFile } from '@/core/presets'
import { exportedFile } from '@/core/presets/composition-state'
import { DEFAULT_CANVAS_DIMENSIONS } from '@/core/projections/defaults'
import { useCompositionStore } from '@/stores/composition'
import { useCompositionEntriesStore } from '@/stores/composition-entries'
import { useGeoDataStore } from '@/stores/geoData'
import { useParameterStore } from '@/stores/parameters'
import { usePresetDefaultsStore } from '@/stores/presetDefaults'
import { useProjectionStore } from '@/stores/projection'
import { useSavedCompositionStore } from '@/stores/saved-composition'
import { useViewStore } from '@/stores/view'

const registry = JSON.parse(readFileSync('configs/atlas-registry.json', 'utf8')) as { atlases: { id: AtlasId, presets?: unknown[] }[] }
// The atlases of the catalogue that open on a preset
const ATLASES = registry.atlases.filter(({ presets }) => presets && presets.length > 0).map(({ id }) => id)
// The last one is taller than wide, beyond 90° of longitude
const BOXES: GeoBounds[] = [[[-10, 35], [30, 60]], [[100, -45], [155, -10]], [[-80, 5], [-35, 30]], [[139, 30], [146, 46]]]

function exportFile(): CompositeProjectionConfig {
  const exported = useGeoDataStore().exportConfiguration()
  if (!exported.ok) {
    throw new Error(exported.error.code)
  }
  return JSON.parse(JSON.stringify(exported.value)) as CompositeProjectionConfig
}

// The file without its date; the place of an unchecked entry is computed again at the resume, in the order of the catalogue, so the
// unchecked territories and the territories of the reference, which follow the entries, are compared by code
function withoutDate({ metadata: { exportDate: _date, ...metadata }, editor, ...file }: CompositeProjectionConfig) {
  const byCode = (territories: CompositeProjectionConfig['territories'][number][] = []) => [...territories].sort((a, b) => a.code.localeCompare(b.code))
  return {
    ...file,
    metadata,
    editor: editor && {
      ...editor,
      uncheckedTerritories: byCode(editor.uncheckedTerritories),
      reference: editor.reference && { ...editor.reference, territories: byCode(editor.reference.territories) },
    },
  }
}

// The file of the state, then the file of the same state reopened from it, with whether each differs from its reference, its zones of a layout and its preset
async function reopenCurrent(reopen: (file: CompositeProjectionConfig) => Promise<unknown>) {
  const saved = exportFile()
  const before = { differsFromReference: useCompositionStore().differsFromReference, layoutZoneCodes: [...useCompositionEntriesStore().layoutZoneCodes], presetId: usePresetDefaultsStore().presetId }
  await reopen(saved)
  const after = { differsFromReference: useCompositionStore().differsFromReference, layoutZoneCodes: [...useCompositionEntriesStore().layoutZoneCodes], presetId: usePresetDefaultsStore().presetId }
  return { saved, resumed: exportFile(), before, after }
}

function lastActive(): TerritoryCode {
  return [...useViewStore().activeTerritoryCodes].at(-1)!
}

// A file in the browser storage, and the link of a file: both reopen the same state
describe.each([
  ['the saved composition', resumeIntoApplication],
  ['a link', openLinkOf],
])('the state of the editor through %s', (_title, reopen) => {
  const resumeCurrent = () => reopenCurrent(reopen)

  afterEach(() => {
    localStorage.clear()
    vi.restoreAllMocks()
  })

  it.each(ATLASES)('keeps %s on its preset', async (atlasId) => {
    await openAtlasWithCartographer(atlasId)

    const { saved, resumed, before, after } = await resumeCurrent()

    expect(readCompositionFile(saved, { atlasConfig: getAtlasConfig(atlasId), canvasDimensions: DEFAULT_CANVAS_DIMENSIONS }).ok).toBe(true)
    expect(withoutDate(resumed)).toEqual(withoutDate(saved))
    expect(after).toEqual(before)
  })

  it.each(ATLASES)('keeps %s with an unchecked territory and a territory adjusted by hand', async (atlasId) => {
    await openAtlasWithCartographer(atlasId)
    const [first] = useViewStore().activeTerritoryCodes
    useParameterStore().setTerritoryParameter(first!, 'scaleMultiplier', 1.25)
    useCompositionStore().removeTerritoryFromComposite(lastActive())

    const { saved, resumed, before, after } = await resumeCurrent()

    expect(saved.editor?.uncheckedTerritories).toHaveLength(1)
    expect(withoutDate(resumed)).toEqual(withoutDate(saved))
    expect(after).toEqual({ ...before, differsFromReference: true })
  })

  it('keeps the place of an unchecked territory among the entries', async () => {
    await openAtlasWithCartographer('france' as AtlasId)
    const codes = () => useCompositionEntriesStore().entries.map(({ code }) => code)
    const before = codes()
    useCompositionStore().removeTerritoryFromComposite(before[0]!)

    await resumeCurrent()

    expect(codes()).toEqual(before)
  })

  it.each(ATLASES)('keeps %s with a territory adjusted by hand as differing from its preset', async (atlasId) => {
    await openAtlasWithCartographer(atlasId)
    const [first] = useViewStore().activeTerritoryCodes
    useParameterStore().setTerritoryParameter(first!, 'scaleMultiplier', 1.25)

    const { before, after } = await resumeCurrent()

    expect(after).toEqual({ ...before, differsFromReference: true })
    expect(usePresetDefaultsStore().territoryDiffersFromPreset(first!, useParameterStore().getTerritoryParameters(first!))).toBe(true)
  })

  it('keeps a free world of traced zones, with its proposal, its main map and an unchecked zone', async () => {
    await openFreeWorldWithCartographer()
    for (const box of BOXES) {
      useCompositionStore().addZone(box)
    }
    useCompositionStore().recomposeProposal({ mainMap: 'ZZ-1' as TerritoryCode })
    useCompositionStore().removeTerritoryFromComposite('ZZ-3' as TerritoryCode)
    const proposal = usePresetDefaultsStore().proposal
    useSavedCompositionStore().save()
    expect(useSavedCompositionStore().isUnsaved).toBe(false)
    expect(JSON.parse(savedText()!).territories.map(({ code }: { code: string }) => code)).toContain('ZZ-4')

    const { saved, resumed, before, after } = await resumeCurrent()

    expect(saved.editor).toMatchObject({ tracedMainMap: { code: 'ZZ-1', bounds: BOXES[0] }, uncheckedTerritories: [expect.objectContaining({ code: 'ZZ-3' })] })
    expect(withoutDate(resumed)).toEqual(withoutDate(saved))
    expect(usePresetDefaultsStore().proposal).toEqual(proposal)
    expect(useCompositionEntriesStore().entries.find(({ code }) => code === 'ZZ-1')?.traced).toEqual(BOXES[0])
    expect(after).toEqual(before)
  })

  it('keeps a preset other than the default one', async () => {
    await openAtlasWithCartographer('france' as AtlasId)
    await useCompositionStore().loadPreset({ presetId: 'france-inhabited-equal' as PresetId })

    const { after } = await resumeCurrent()

    expect(after.presetId).toBe('france-inhabited-equal')
  })

  it('keeps ZZ-1 of the layout of europe-adjusted-west as a zone of a layout and a zone traced after it as a traced zone', async () => {
    await openAtlasWithCartographer('europe' as AtlasId)
    useCompositionStore().addZone(BOXES[1]!)
    expect(useCompositionEntriesStore().layoutZoneCodes).toEqual(['ZZ-1'])

    const { saved, resumed, before, after } = await resumeCurrent()

    expect(saved.editor?.layoutZones).toEqual(['ZZ-1'])
    expect(withoutDate(resumed)).toEqual(withoutDate(saved))
    expect(after).toEqual(before)
    expect(useCompositionEntriesStore().tracedZoneCodes).toEqual(['ZZ-2'])
  })
})

describe('the state of the editor through the exported file', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  // A free world proposed then adjusted by the given change, exported by the export dialog
  async function adjustedFreeWorld(adjust: () => void): Promise<CompositeProjectionConfig> {
    await openFreeWorldWithCartographer()
    useCompositionStore().addZone(BOXES[0]!)
    useCompositionStore().addZone(BOXES[1]!)
    adjust()
    return exportedFile(exportFile())
  }

  it('gives the file without its reference, its zones of a layout and its preset, then imports it as its own reference, without proposal', async () => {
    const file = await adjustedFreeWorld(() => useParameterStore().setTerritoryParameter('ZZ-1' as TerritoryCode, 'scaleMultiplier', 1.5))

    expect(file.editor).not.toHaveProperty('reference')
    expect(file.editor).not.toHaveProperty('layoutZones')
    expect([...file.editor!.proposal!.codes].sort()).toEqual(['ZZ-1', 'ZZ-2'])

    await importIntoApplication(JSON.stringify(file))

    expect(useCompositionStore().differsFromReference).toBe(false)
    expect(usePresetDefaultsStore().proposal).toBeNull()
    expect(usePresetDefaultsStore().presetId).toBeNull()
    expect(useCompositionEntriesStore().layoutZoneCodes).toEqual([])
  })

  it('keeps the parameters adjusted after the proposal when a zone is traced after the import', async () => {
    const file = await adjustedFreeWorld(() => useParameterStore().setTerritoryParameter('ZZ-1' as TerritoryCode, 'scaleMultiplier', 1.5))
    await importIntoApplication(JSON.stringify(file))
    const parameters = useParameterStore().getTerritoryParameters('ZZ-1' as TerritoryCode)

    useCompositionStore().addZone(BOXES[2]!)

    expect(useParameterStore().getTerritoryParameters('ZZ-1' as TerritoryCode)).toEqual(parameters)
    expect(parameters.scaleMultiplier).toBe(1.5)
  })

  it('keeps the reference scale changed by hand when a zone is traced after the import', async () => {
    const file = await adjustedFreeWorld(() => useProjectionStore().referenceScale = 1234)
    await importIntoApplication(JSON.stringify(file))

    useCompositionStore().addZone(BOXES[2]!)

    expect(useProjectionStore().referenceScale).toBe(1234)
  })
})
