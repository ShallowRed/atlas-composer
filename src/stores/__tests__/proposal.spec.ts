import type { AtlasId, TerritoryCode } from '@/types/branded'
import { readFile } from 'node:fs/promises'
import { describe, expect, it, vi } from 'vitest'
import { buildApplicationComposite, importIntoApplication, openCompositeWithContours, openFreeWorldWithCartographer, startApplication, territoriesWithContours } from '@/__tests__/composite-utils'
import { readPresetFiles } from '@/__tests__/test-utils'
import { rectFromFrame, subProjectionAnchor } from '@/core/positioning'
import { shapeFrame } from '@/core/positioning/fit'
import { freeCell } from '@/core/territories/proposal'
import { ok } from '@/core/types/result'
import { parseSharedLink } from '@/core/view'
import { boxPolygon, WORLD_BOX } from '@/core/zones'
import { CompositeImportService } from '@/services/export/composite-import-service'
import { useAppStore } from '@/stores/app'
import { useAtlasStore } from '@/stores/atlas'
import { useCompositionStore } from '@/stores/composition'
import { useCompositionEntriesStore } from '@/stores/composition-entries'
import { useGeoDataStore } from '@/stores/geoData'
import { useParameterStore } from '@/stores/parameters'
import { usePresetDefaultsStore } from '@/stores/presetDefaults'
import { useProjectionStore } from '@/stores/projection'
import { useViewStore } from '@/stores/view'
import { createPresetId } from '@/types/branded'

const JAPAN = 'japan' as AtlasId
const MAIN = 'JP-MAIN' as TerritoryCode
const HOKKAIDO = 'JP-01' as TerritoryCode
const RYUKYU = 'JP-RYU' as TerritoryCode
const OGASAWARA = 'JP-OGA' as TerritoryCode
const OPTIONS = { arrangement: 'insets-right', scaleMode: 'readable' } as const

async function propose(codes: TerritoryCode[] = [MAIN, RYUKYU]) {
  await openCompositeWithContours(JAPAN)
  useCompositionStore().startProposal(codes, OPTIONS)
}

const differsFromReference = () => useCompositionStore().differsFromReference
const parametersOf = (code: TerritoryCode) => useParameterStore().getTerritoryParameters(code)
// The rectangle of the canvas that the frame of a territory covers, at some parameters
function rectOf(parameters: { pixelClipExtent?: [number, number, number, number], translateOffset?: [number, number] }) {
  return rectFromFrame(parameters.pixelClipExtent!, subProjectionAnchor(useProjectionStore().canvasDimensions!, parameters.translateOffset!))
}

function overlaps(code: TerritoryCode, others: Array<Parameters<typeof rectOf>[0]>): boolean {
  const a = rectOf(parametersOf(code))
  return others.map(rectOf).some(b => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom)
}

// The entries of some territories as the catalogue gives them, in its order
function catalogueEntries(codes: TerritoryCode[]) {
  return useAtlasStore().territories.filter(({ code }) => codes.includes(code)).map(({ code, name, bounds }) => ({ code, name, bounds }))
}

const activeExcept = (code: TerritoryCode) => [...useViewStore().activeTerritoryCodes].filter(other => other !== code).map(parametersOf)

describe('a proposal as the reference of the reset', () => {
  it('becomes the reference, with its territories active and no difference', async () => {
    await propose()
    const presetDefaults = usePresetDefaultsStore()

    expect(presetDefaults.proposal).toMatchObject({ codes: [MAIN, RYUKYU], additions: [], ...OPTIONS })
    expect(Object.keys(presetDefaults.presetParameters)).toEqual([MAIN, RYUKYU])
    expect([...useViewStore().activeTerritoryCodes]).toEqual([MAIN, RYUKYU])
    expect(differsFromReference()).toBe(false)
  })

  it('differs after a change of a territory, and the reset gives the proposal back', async () => {
    await propose()
    const proposed = structuredClone(parametersOf(RYUKYU))
    useParameterStore().setTerritoryParameter(RYUKYU, 'scaleMultiplier', 3)

    expect(differsFromReference()).toBe(true)

    useCompositionStore().resetTransforms()

    expect(parametersOf(RYUKYU)).toMatchObject(proposed)
    expect(differsFromReference()).toBe(false)
  })

  it('composes again the composed and the added territories on a change of arrangement, with no addition left', async () => {
    await propose()
    const composition = useCompositionStore()
    composition.addTerritoryToComposite(OGASAWARA)
    composition.recomposeProposal({ arrangement: 'insets-bottom' })

    expect(usePresetDefaultsStore().proposal).toMatchObject({ codes: [MAIN, RYUKYU, OGASAWARA], additions: [], arrangement: 'insets-bottom' })
    expect(differsFromReference()).toBe(false)
  })
})

describe('entries of a proposal', () => {
  it('gives an entry by composed territory, with the bounds of the catalogue, in the order of the catalogue', async () => {
    await propose([RYUKYU, MAIN])

    expect(useCompositionEntriesStore().entries).toEqual(catalogueEntries([MAIN, RYUKYU]))
  })

  it('inserts an added territory at its place in the order of the catalogue', async () => {
    await propose([RYUKYU, MAIN])
    useCompositionStore().addTerritoryToComposite(OGASAWARA)
    useCompositionStore().addTerritoryToComposite(HOKKAIDO)

    expect(useCompositionEntriesStore().entries).toEqual(catalogueEntries([MAIN, HOKKAIDO, RYUKYU, OGASAWARA]))
  })
})

describe('a territory checked after a proposal', () => {
  it('goes in a free cell, enters the proposal and the reference, and keeps the composition equal to the reference', async () => {
    await propose()
    useCompositionStore().addTerritoryToComposite(OGASAWARA)
    const presetDefaults = usePresetDefaultsStore()

    expect(presetDefaults.proposal!.additions).toEqual([OGASAWARA])
    expect(presetDefaults.proposal!.reasons[OGASAWARA]).toBeDefined()
    expect(presetDefaults.presetParameters[OGASAWARA]).toEqual(parametersOf(OGASAWARA))
    expect(overlaps(OGASAWARA, activeExcept(OGASAWARA))).toBe(false)
    expect(differsFromReference()).toBe(false)
  })

  it('goes in a free cell that avoids the current position of a moved territory', async () => {
    await propose()
    const canvas = useProjectionStore().canvasDimensions!
    // Moves the Ryukyu islands to the top cell of the right column, where the first addition would go
    const top = freeCell([], 2, { arrangement: 'insets-right', canvas })
    const [left, upper] = parametersOf(RYUKYU).pixelClipExtent!
    const [x, y] = subProjectionAnchor(canvas, [0, 0])
    useParameterStore().setTerritoryTranslation(RYUKYU, 'x', top.left - left - x)
    useParameterStore().setTerritoryTranslation(RYUKYU, 'y', top.top - upper - y)
    useCompositionStore().addTerritoryToComposite(OGASAWARA)

    expect(usePresetDefaultsStore().proposal!.additions).toEqual([OGASAWARA])
    expect(overlaps(OGASAWARA, activeExcept(OGASAWARA))).toBe(false)
  })

  it('avoids the reference position of an added territory unchecked since', async () => {
    await propose()
    const composition = useCompositionStore()
    composition.addTerritoryToComposite(OGASAWARA)
    useViewStore().removeTerritoryFromComposite(OGASAWARA)
    composition.addTerritoryToComposite(HOKKAIDO)

    expect(overlaps(HOKKAIDO, [usePresetDefaultsStore().presetParameters[OGASAWARA]!, ...activeExcept(HOKKAIDO)])).toBe(false)
  })

  it('goes in the first cell, over another territory, when no cell is free', async () => {
    await openCompositeWithContours(JAPAN)
    // One territory fills the whole canvas
    useCompositionStore().startProposal([MAIN], OPTIONS)
    useCompositionStore().addTerritoryToComposite(OGASAWARA)

    expect(usePresetDefaultsStore().proposal!.additions).toEqual([OGASAWARA])
    const cell = freeCell([], 1, { arrangement: 'insets-right', canvas: useProjectionStore().canvasDimensions! })
    const rect = rectOf(parametersOf(OGASAWARA))
    for (const edge of ['left', 'top', 'right', 'bottom'] as const) {
      expect(rect[edge]).toBeCloseTo(cell[edge], 1)
    }
  })

  it('keeps its parameters when it was unchecked, without a second entry in the additions', async () => {
    await propose()
    const composition = useCompositionStore()
    composition.addTerritoryToComposite(OGASAWARA)
    useParameterStore().setTerritoryParameter(OGASAWARA, 'scaleMultiplier', 2)
    useViewStore().removeTerritoryFromComposite(OGASAWARA)
    composition.addTerritoryToComposite(OGASAWARA)

    expect(usePresetDefaultsStore().proposal!.additions).toEqual([OGASAWARA])
    expect(parametersOf(OGASAWARA).scaleMultiplier).toBe(2)
  })

  it('goes in a free cell after a reset of all territories, outside the reference', async () => {
    await propose()
    const composition = useCompositionStore()
    composition.resetTransforms()
    composition.addTerritoryToComposite(HOKKAIDO)

    expect(usePresetDefaultsStore().proposal!.additions).toEqual([HOKKAIDO])
    expect(overlaps(HOKKAIDO, activeExcept(HOKKAIDO))).toBe(false)
  })

  it('gets back the position of its addition on its own reset', async () => {
    await propose()
    const composition = useCompositionStore()
    composition.addTerritoryToComposite(OGASAWARA)
    const added = structuredClone(parametersOf(OGASAWARA))
    useParameterStore().setTerritoryTranslation(OGASAWARA, 'x', 0)
    composition.resetTerritoryToDefaults(OGASAWARA)

    expect(parametersOf(OGASAWARA)).toMatchObject(added)
  })
})

describe('a territory unchecked during a proposal', () => {
  it('leaves the proposal and the reference as they are', async () => {
    await propose()
    const before = JSON.parse(JSON.stringify({ proposal: usePresetDefaultsStore().proposal, reference: usePresetDefaultsStore().presetParameters }))
    useViewStore().removeTerritoryFromComposite(RYUKYU)

    expect({ proposal: usePresetDefaultsStore().proposal, reference: usePresetDefaultsStore().presetParameters }).toEqual(before)
  })
})

describe('the end of a proposal', () => {
  it('comes with a preset', async () => {
    await propose()
    const result = await useCompositionStore().loadPreset({ presetId: createPresetId('japan-adjusted') })

    expect(result.ok).toBe(true)
    expect(usePresetDefaultsStore().proposal).toBeNull()
  })

  it('comes with an imported file', async () => {
    await propose()
    const json = await readFile('configs/presets/japan/japan-adjusted.json', 'utf8')
    const composition = useCompositionStore()
    const result = await composition.importConfiguration(JSON.parse(json))

    expect(result.ok).toBe(true)
    expect(usePresetDefaultsStore().proposal).toBeNull()
  })

  it('comes with a change of atlas', async () => {
    await propose()
    await useCompositionStore().selectAtlas('france' as AtlasId)

    expect(usePresetDefaultsStore().proposal).toBeNull()
  })
})

// The query that a link of the current proposal held before the links held the whole composition
function earlierLink(): Record<string, string> {
  const presetDefaults = usePresetDefaultsStore()
  const { codes, additions, arrangement, scaleMode } = presetDefaults.proposal!
  const { width, height } = presetDefaults.referenceCanvas().dimensions
  const settings = [...codes, ...additions].flatMap((code) => {
    const { x, y } = useParameterStore().getTerritoryTranslation(code)
    return [[`s_${code}`, parametersOf(code).scaleMultiplier], [`tx_${code}`, x], [`ty_${code}`, y]]
  })
  return { atlas: JAPAN, proposal: codes.join(','), proposalVersion: '3', added: additions.join(','), arrangement, scaleMode, canvas: `${width}x${height}`, t: JSON.stringify(Object.fromEntries(settings)) }
}

// The page opened at an earlier link of the current state, in a new application whose loading gives the contours of the atlas; gives whether the proposal was applied when the page became ready
const reopenFromLink = (extraQuery: Record<string, string> = {}) => reopen({ ...earlierLink(), ...extraQuery })

async function reopen(query: Record<string, string>): Promise<{ proposedWhenReady: boolean }> {
  await startApplication(JAPAN)
  const geoDataStore = useGeoDataStore()
  vi.spyOn(geoDataStore, 'loadAllAtlasData').mockImplementation(async () => {
    geoDataStore.territoriesData = territoriesWithContours(JAPAN)
    return ok(undefined)
  })
  const appStore = useAppStore()
  const setReady = appStore.setReady
  let proposedWhenReady = false
  vi.spyOn(appStore, 'setReady').mockImplementation(() => {
    proposedWhenReady = usePresetDefaultsStore().proposal !== null
    setReady()
  })
  await useCompositionStore().startMapView(parseSharedLink(query))
  return { proposedWhenReady }
}

describe('a proposal in an earlier shared link', () => {
  it('opens the same proposal before the page is ready, with the territories added after it in their order, and no difference from its reference', async () => {
    await propose()
    useCompositionStore().addTerritoryToComposite(OGASAWARA)
    useCompositionStore().addTerritoryToComposite(HOKKAIDO)
    const proposal = usePresetDefaultsStore().proposal
    const codes = [MAIN, RYUKYU, OGASAWARA, HOKKAIDO]
    const parameters = codes.map(parametersOf)

    const { proposedWhenReady } = await reopenFromLink()

    expect(proposedWhenReady).toBe(true)
    expect(usePresetDefaultsStore().proposal).toEqual(proposal)
    expect(usePresetDefaultsStore().proposal!.additions).toEqual([OGASAWARA, HOKKAIDO])
    expect(codes.map(parametersOf)).toEqual(parameters)
    expect(useCompositionEntriesStore().entries).toEqual(catalogueEntries(codes))
    expect(differsFromReference()).toBe(false)
  })

  it('opens the proposal on the canvas on which it was composed, after a change of the canvas', async () => {
    await propose()
    const canvas = { ...useProjectionStore().canvasDimensions! }
    const parameters = [MAIN, RYUKYU].map(parametersOf)
    useProjectionStore().canvasDimensions = { width: 1400, height: 900 }

    await reopenFromLink()

    expect(useProjectionStore().canvasDimensions).toEqual(canvas)
    expect([MAIN, RYUKYU].map(parametersOf)).toEqual(parameters)
  })

  it('opens the proposal on its own canvas, and the moved territory at its position', async () => {
    await openCompositeWithContours(JAPAN)
    useProjectionStore().canvasDimensions = { width: 1200, height: 600 }
    useCompositionStore().startProposal([MAIN, RYUKYU], OPTIONS)
    useParameterStore().setTerritoryTranslation(RYUKYU, 'x', 300)

    await reopenFromLink()

    expect(useProjectionStore().canvasDimensions).toEqual({ width: 1200, height: 600 })
    expect(useParameterStore().getTerritoryTranslation(RYUKYU).x).toBe(300)
    expect(differsFromReference()).toBe(true)
  })

  it('opens the proposal of a link without version as it is composed today, without the changes made by hand', async () => {
    await propose()
    const parameters = [MAIN, RYUKYU].map(parametersOf)
    useParameterStore().setTerritoryParameter(RYUKYU, 'scaleMultiplier', 5)

    await reopenFromLink({ proposalVersion: '' })

    expect([MAIN, RYUKYU].map(parametersOf)).toEqual(parameters)
    expect(differsFromReference()).toBe(false)
  })

  it('opens a link copied from the site in December 2026 with its scales and its positions', async () => {
    const settings = '{"s_JP-MAIN":1,"s_JP-01":0.506,"s_JP-RYU":0.319,"tx_JP-MAIN":-33,"ty_JP-MAIN":21.61,"tx_JP-01":414.6,"ty_JP-01":-189.86,"tx_JP-RYU":414.68,"ty_JP-RYU":-65.67}'
    await reopen({ atlas: 'japan', t: settings, proposal: 'JP-MAIN,JP-01,JP-RYU', proposalVersion: '3', arrangement: 'insets-right', scaleMode: 'readable', canvas: '960x500' })

    expect(usePresetDefaultsStore().proposal).toMatchObject({ codes: [MAIN, HOKKAIDO, RYUKYU], arrangement: 'insets-right', scaleMode: 'readable' })
    expect([MAIN, HOKKAIDO, RYUKYU].map(code => [parametersOf(code).scaleMultiplier, parametersOf(code).translateOffset])).toEqual([[1, [-33, 21.61]], [0.506, [414.6, -189.86]], [0.319, [414.68, -65.67]]])
  })

  it('opens the default preset when the atlas has none of the composed territories', async () => {
    await startApplication(JAPAN)
    await useCompositionStore().startMapView(parseSharedLink({ atlas: JAPAN, view: 'composite-custom', proposal: 'XX-1,XX-2' }))

    expect(usePresetDefaultsStore().proposal).toBeNull()
    expect(useViewStore().activeTerritoryCodes.size).toBeGreaterThan(0)
  })
})

describe('a traced zone in the canvas', () => {
  const ALPS = [[5, 43.5], [16, 48.5]] as [[number, number], [number, number]]
  // The frame of a zone shows its projected box
  function framesItsBox(code: TerritoryCode) {
    const parameters = parametersOf(code)
    const canvas = useProjectionStore().canvasDimensions!
    const referenceScale = useProjectionStore().referenceScale!
    const entry = useCompositionEntriesStore().entries.find(candidate => candidate.code === code)!
    return shapeFrame(boxPolygon(entry.bounds!), parameters, { canvas, referenceScale })
  }

  it('enters an atlas without proposal in the first free cell, as its own reference', async () => {
    await openCompositeWithContours('france' as AtlasId)
    const code = useCompositionStore().addZone(ALPS)
    const presetDefaults = usePresetDefaultsStore()

    expect(presetDefaults.proposal).toBeNull()
    expect(presetDefaults.presetParameters[code]).toEqual(parametersOf(code))
    expect(parametersOf(code).pixelClipExtent).toEqual(framesItsBox(code))
    expect(overlaps(code, activeExcept(code))).toBe(false)
    expect(useCompositionEntriesStore().entries[0]!.code).toBe(code)
  })

  it('enters a proposal as an addition, framed on its box, and keeps that frame when composed again', async () => {
    await propose()
    const code = useCompositionStore().addZone(ALPS)

    expect(usePresetDefaultsStore().proposal!.additions).toEqual([code])
    expect(parametersOf(code).pixelClipExtent).toEqual(framesItsBox(code))

    useParameterStore().setTerritoryParameter(code, 'scaleMultiplier', 3)
    useCompositionStore().recomposeProposal({ arrangement: 'insets-bottom' })

    expect(parametersOf(code).scaleMultiplier).not.toBe(3)
    expect(parametersOf(code).pixelClipExtent).toEqual(framesItsBox(code))
    expect(overlaps(code, activeExcept(code))).toBe(false)

    useCompositionStore().recomposeProposal({ scaleMode: 'uniform' })
    expect(parametersOf(code).pixelClipExtent).toEqual(framesItsBox(code))
  })

  it('enters an imported composition whose codes have no shape, without error', async () => {
    const preset = readPresetFiles().find(({ id }) => id === 'france-inhabited-equal')!
    const config = JSON.parse(preset.json)
    const [first] = config.territories
    config.territories.push(
      { ...first, code: 'FR-XX', name: 'Absent', bounds: undefined },
      { ...first, code: 'ZZ-1', name: 'Zone without box', bounds: undefined },
    )
    await importIntoApplication(JSON.stringify(config))
    useGeoDataStore().territoriesData = territoriesWithContours('france' as AtlasId)

    expect(useCompositionStore().addZone(ALPS)).toBe('ZZ-2')
  })

  it('leaves the proposal when removed, which keeps its other territories', async () => {
    await propose()
    const code = useCompositionStore().addZone(ALPS)
    useCompositionStore().removeZone(code)

    expect(usePresetDefaultsStore().proposal).toMatchObject({ codes: [MAIN, RYUKYU], additions: [] })
    expect(usePresetDefaultsStore().proposal!.reasons).not.toHaveProperty(code)
  })
})

describe('traced zones in the free world', () => {
  const ALPS = [[5, 43.5], [16, 48.5]] as [[number, number], [number, number]]
  const ICELAND = [[-25, 63], [-13, 67]] as [[number, number], [number, number]]
  const MADAGASCAR = [[43, -26], [51, -11.5]] as [[number, number], [number, number]]
  const frames = (codes: TerritoryCode[]) => codes.map(parametersOf)
  const entryCodes = () => useCompositionEntriesStore().entries.map(({ code }) => code)

  it('composes the first zone in the main area and leaves the strip of the insets free', async () => {
    await openFreeWorldWithCartographer()
    const code = useCompositionStore().addZone(ALPS)

    expect(usePresetDefaultsStore().proposal).toMatchObject({ codes: [code], additions: [], arrangement: 'insets-right', scaleMode: 'readable' })
    const canvas = useProjectionStore().canvasDimensions!
    expect(rectOf(parametersOf(code)).right).toBeLessThan(canvas.width - 100)
  })

  it('composes every zone again while the composition follows its proposal, with the options chosen before', async () => {
    await openFreeWorldWithCartographer()
    const first = useCompositionStore().addZone(ALPS)
    const second = useCompositionStore().addZone(ICELAND)

    expect([...usePresetDefaultsStore().proposal!.codes].sort()).toEqual([first, second])
    expect(usePresetDefaultsStore().proposal!.additions).toEqual([])
    expect(overlaps(first, frames([second]))).toBe(false)

    useCompositionStore().recomposeProposal({ arrangement: 'insets-bottom' })
    const third = useCompositionStore().addZone(MADAGASCAR)
    expect(usePresetDefaultsStore().proposal).toMatchObject({ arrangement: 'insets-bottom', additions: [] })
    expect(usePresetDefaultsStore().proposal!.codes).toContain(third)

    for (const code of [first, second, third]) {
      useCompositionStore().removeZone(code)
    }
    expect(usePresetDefaultsStore().proposal).toBeNull()
    const next = useCompositionStore().addZone(ALPS)
    expect(usePresetDefaultsStore().proposal).toMatchObject({ codes: [next], additions: [] })
  })

  it('places a zone in a free cell once a zone is adjusted, and keeps the adjusted zone', async () => {
    await openFreeWorldWithCartographer()
    const first = useCompositionStore().addZone(ALPS)
    useParameterStore().setTerritoryParameter(first, 'scaleMultiplier', 0.8)
    const adjusted = parametersOf(first)
    const second = useCompositionStore().addZone(ICELAND)

    expect(usePresetDefaultsStore().proposal!.additions).toEqual([second])
    expect(parametersOf(first)).toEqual(adjusted)
    expect(overlaps(second, frames([first]))).toBe(false)

    const placed = parametersOf(second)
    const third = useCompositionStore().addZone(MADAGASCAR)
    expect(usePresetDefaultsStore().proposal!.additions).toEqual([second, third])
    expect([parametersOf(first), parametersOf(second)]).toEqual([adjusted, placed])
  })

  const CARIBBEAN = [[-90, 7], [-58, 28]] as [[number, number], [number, number]]
  const GUADELOUPE = [[-62, 15.8], [-61, 16.6]] as [[number, number], [number, number]]

  async function exportThenImport() {
    const exported = buildApplicationComposite('world' as AtlasId).exportToJSON()
    await openFreeWorldWithCartographer()
    const read = CompositeImportService.importFromJSON(JSON.stringify(exported), { atlasConfig: useAtlasStore().currentAtlasConfig!, canvasDimensions: useProjectionStore().canvasDimensions! })
    if (!read.ok) {
      throw new Error(read.error.code)
    }
    await useCompositionStore().importConfiguration(read.value)
  }

  it('keeps the zones of an imported file', async () => {
    await openFreeWorldWithCartographer()
    useCompositionStore().addZone(ALPS)
    useCompositionStore().addZone(ICELAND)
    await exportThenImport()
    const third = useCompositionStore().addZone(MADAGASCAR)

    expect(entryCodes()).toEqual(['ZZ-2', 'ZZ-1', third])
    expect(usePresetDefaultsStore().proposal).toBeNull()
  })

  it('puts a zone before the main map of an imported file', async () => {
    await openFreeWorldWithCartographer()
    const caribbean = useCompositionStore().addZone(CARIBBEAN)
    useCompositionStore().recomposeProposal({ mainMap: caribbean })
    await exportThenImport()

    const guadeloupe = useCompositionStore().addZone(GUADELOUPE)

    expect(entryCodes()).toEqual([guadeloupe, caribbean])
  })

  it('composes a zone as the main map, which a change of arrangement and a new zone keep, then as a zone again', async () => {
    await openFreeWorldWithCartographer()
    const guadeloupe = useCompositionStore().addZone(GUADELOUPE)
    const caribbean = useCompositionStore().addZone(CARIBBEAN)
    const entries = [...useCompositionEntriesStore().entries]
    const parameters = frames([guadeloupe, caribbean])
    expect(entryCodes()).toEqual([guadeloupe, caribbean])

    useCompositionStore().recomposeProposal({ mainMap: caribbean })
    expect(useCompositionEntriesStore().entries[1]).toMatchObject({ code: caribbean, bounds: WORLD_BOX, traced: CARIBBEAN })
    expect(usePresetDefaultsStore().proposal).not.toHaveProperty('mainMap')
    expect(useCompositionStore().differsFromReference).toBe(false)

    useCompositionStore().recomposeProposal({ mainMap: null })
    expect(useCompositionEntriesStore().entries).toEqual(entries)
    expect(frames([guadeloupe, caribbean])).toEqual(parameters)

    useCompositionStore().recomposeProposal({ mainMap: guadeloupe })
    expect(entryCodes()).toEqual([guadeloupe, caribbean])

    useCompositionStore().recomposeProposal({ arrangement: 'insets-bottom' })
    const alps = useCompositionStore().addZone(ALPS)
    expect(entryCodes()).toEqual([alps, guadeloupe, caribbean])
    expect(useCompositionEntriesStore().entries.filter(({ traced }) => traced).map(({ code }) => code)).toEqual([guadeloupe])

    useCompositionStore().removeZone(guadeloupe)
    expect(useCompositionEntriesStore().entries.some(({ traced }) => traced)).toBe(false)
  })

  it('puts a zone before the main map of an adjusted composition', async () => {
    await openFreeWorldWithCartographer()
    const caribbean = useCompositionStore().addZone(CARIBBEAN)
    useCompositionStore().recomposeProposal({ mainMap: caribbean })
    useParameterStore().setTerritoryParameter(caribbean, 'scaleMultiplier', 0.8)

    const guadeloupe = useCompositionStore().addZone(GUADELOUPE)

    expect(usePresetDefaultsStore().proposal!.additions).toEqual([guadeloupe])
    expect(entryCodes()).toEqual([guadeloupe, caribbean])
  })

  it('puts a zone of the whole world after every other zone, the main map included', async () => {
    await openFreeWorldWithCartographer()
    const world = useCompositionStore().addZone(WORLD_BOX)
    const caribbean = useCompositionStore().addZone(CARIBBEAN)
    const guadeloupe = useCompositionStore().addZone(GUADELOUPE)
    expect(entryCodes()).toEqual([guadeloupe, caribbean, world])

    useCompositionStore().recomposeProposal({ mainMap: caribbean })
    expect(entryCodes()).toEqual([guadeloupe, caribbean, world])
  })
})
