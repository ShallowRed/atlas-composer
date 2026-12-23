import type { CompositeProjectionConfig } from '@atlas-composer/specification'
import type { AtlasId, ProjectionId, TerritoryCode } from '@/types/branded'
import { readFile } from 'node:fs/promises'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { startApplication } from '@/__tests__/composite-utils'
import { withSetup } from '@/__tests__/test-utils'
import { useTerritoryData } from '@/composables/useTerritoryData'
import { parameterRegistry } from '@/core/parameters'
import { useAtlasStore } from '@/stores/atlas'
import { useCompositionStore } from '@/stores/composition'
import { useParameterStore } from '@/stores/parameters'
import { usePresetDefaultsStore } from '@/stores/presetDefaults'
import { useProjectionStore } from '@/stores/projection'
import { createPresetId } from '@/types/branded'

const FRANCE = 'france' as AtlasId
const PORTUGAL = 'portugal' as AtlasId
const PORTUGAL_STANDARD_CANVAS = { referenceScale: 4200, dimensions: { width: 960, height: 500 } }
const FRANCE_STANDARD_CANVAS = { referenceScale: 2700, dimensions: { width: 760, height: 500 } }

function displayedCodes(): TerritoryCode[] {
  return withSetup(useTerritoryData).territories.value.map(({ code }) => code as TerritoryCode)
}

function territoryDiffers(code: TerritoryCode): boolean {
  return usePresetDefaultsStore().territoryDiffersFromPreset(code, useParameterStore().getTerritoryParameters(code))
}

function territoriesDiffer(): boolean {
  return useCompositionStore().differsFromReference
}

function codeOutsidePreset(): TerritoryCode {
  const presetCodes = Object.keys(usePresetDefaultsStore().presetParameters)
  const code = useAtlasStore().territories.map(t => t.code).find(c => !presetCodes.includes(c))
  return code as TerritoryCode
}

async function openComposite() {
  await startApplication(FRANCE)
  await useCompositionStore().initializeAtlas()
}

async function openPortugal() {
  await startApplication(PORTUGAL)
  await useCompositionStore().initializeAtlas()
}

async function openFranceStandard() {
  await openComposite()
  await useCompositionStore().loadPreset({ presetId: createPresetId('france-departments-equal') })
}

async function importFranceStandard() {
  await openComposite()
  const json = await readFile('configs/presets/france/france-departments-equal.json', 'utf8')
  await useCompositionStore().importConfiguration(JSON.parse(json) as CompositeProjectionConfig)
}

function currentCanvas() {
  const { referenceScale, canvasDimensions } = useProjectionStore()
  if (referenceScale === undefined || canvasDimensions === undefined) {
    throw new Error('The projection store holds no canvas')
  }
  return { referenceScale, dimensions: canvasDimensions }
}

function canvasDiffers(): boolean {
  return usePresetDefaultsStore().canvasDiffersFromPreset(currentCanvas())
}

async function addOutsidePreset(): Promise<TerritoryCode> {
  await openComposite()
  const code = codeOutsidePreset()
  useCompositionStore().addTerritoryToComposite(code)
  return code
}

function changeRotation(code: TerritoryCode) {
  useParameterStore().setTerritoryParameters(code, { rotate: [12, 34, 0] })
}

describe('difference with the preset values', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  describe('after the application of a preset', () => {
    it('shows no difference with the default preset', async () => {
      await openComposite()

      expect(displayedCodes().length).toBeGreaterThan(0)
      expect(territoriesDiffer()).toBe(false)
      expect(displayedCodes().filter(territoryDiffers)).toEqual([])
    })

    it('shows no difference with a preset applied after another', async () => {
      await openComposite()

      expect(await useCompositionStore().loadPreset({ presetId: createPresetId('france-inhabited-equal') })).toMatchObject({ ok: true })

      expect(territoriesDiffer()).toBe(false)
      expect(displayedCodes().filter(territoryDiffers)).toEqual([])
    })
  })

  describe('after a reset', () => {
    it('shows no difference after the reset of a territory of the preset', async () => {
      await openComposite()
      const [code] = displayedCodes()
      changeRotation(code!)

      useCompositionStore().resetTerritoryToDefaults(code!)

      expect(territoryDiffers(code!)).toBe(false)
      expect(territoriesDiffer()).toBe(false)
    })

    it('shows no difference after the reset of a territory without preset values', async () => {
      const code = await addOutsidePreset()
      changeRotation(code)

      useCompositionStore().resetTerritoryToDefaults(code)

      expect(territoryDiffers(code)).toBe(false)
    })

    it('shows no difference after the reset of all territories', async () => {
      await openComposite()
      displayedCodes().forEach(changeRotation)

      useCompositionStore().resetTransforms()

      expect(territoriesDiffer()).toBe(false)
    })

    it('shows no difference after the reset of all territories when a territory outside the preset is displayed', async () => {
      const code = await addOutsidePreset()
      changeRotation(code)

      useCompositionStore().resetTransforms()

      expect(territoriesDiffer()).toBe(false)
    })

    it('gives a territory outside the preset the same values after the reset of all territories as after its own reset', async () => {
      const code = await addOutsidePreset()
      changeRotation(code)
      useCompositionStore().resetTerritoryToDefaults(code)
      const ownReset = useParameterStore().getTerritoryParameters(code)
      changeRotation(code)

      useCompositionStore().resetTransforms()

      expect(useParameterStore().getTerritoryParameters(code)).toEqual(ownReset)
    })
  })

  describe('after a change', () => {
    it('shows a difference after a change of a parameter', async () => {
      await openComposite()
      const [code] = displayedCodes()

      changeRotation(code!)

      expect(territoryDiffers(code!)).toBe(true)
      expect(territoriesDiffer()).toBe(true)
    })

    it('shows a difference after a change of projection', async () => {
      await openComposite()
      const [code] = displayedCodes()
      const projectionId = useParameterStore().getTerritoryProjection(code!) === 'mercator' ? 'albers' : 'mercator'

      useParameterStore().setTerritoryProjection(code!, projectionId as ProjectionId)

      expect(territoryDiffers(code!)).toBe(true)
      expect(territoriesDiffer()).toBe(true)
    })

    it('shows a difference after a change of a key that the preset does not set', async () => {
      await openComposite()
      const [code] = displayedCodes()
      expect(usePresetDefaultsStore().presetParameters[code!]?.precision).toBeUndefined()

      useParameterStore().setTerritoryParameter(code!, 'precision', parameterRegistry.getDefaultValue('precision'))

      expect(territoryDiffers(code!)).toBe(true)
      expect(territoriesDiffer()).toBe(true)
    })

    it('shows a difference after a change of the translation', async () => {
      await openComposite()
      const [code] = displayedCodes()

      useParameterStore().setTerritoryTranslation(code!, 'x', 999)

      expect(territoryDiffers(code!)).toBe(true)
      expect(territoriesDiffer()).toBe(true)
    })

    it('shows no difference for a territory without preset values just after its addition', async () => {
      const code = await addOutsidePreset()

      expect(territoryDiffers(code)).toBe(false)
    })

    it('shows a difference after a change of a territory without preset values', async () => {
      const code = await addOutsidePreset()

      changeRotation(code)

      expect(territoryDiffers(code)).toBe(true)
    })
  })

  describe('of the canvas', () => {
    it.each([
      ['the default preset of Portugal', openPortugal, PORTUGAL_STANDARD_CANVAS],
      ['the france-departments-equal preset', openFranceStandard, FRANCE_STANDARD_CANVAS],
      ['the import of the france-departments-equal file', importFranceStandard, FRANCE_STANDARD_CANVAS],
    ])('shows no difference after %s, and a difference after a change of each value', async (_name, open, canvas) => {
      await open()
      const projectionStore = useProjectionStore()

      expect(currentCanvas()).toEqual(canvas)
      expect(canvasDiffers()).toBe(false)

      projectionStore.referenceScale = canvas.referenceScale + 50
      expect(canvasDiffers()).toBe(true)

      projectionStore.referenceScale = canvas.referenceScale
      projectionStore.canvasDimensions = { ...canvas.dimensions, width: canvas.dimensions.width + 10 }
      expect(canvasDiffers()).toBe(true)

      projectionStore.canvasDimensions = { ...canvas.dimensions, height: canvas.dimensions.height + 10 }
      expect(canvasDiffers()).toBe(true)
    })

    it.each([
      ['the default preset of Portugal', openPortugal, PORTUGAL_STANDARD_CANVAS],
      ['the france-departments-equal preset', openFranceStandard, FRANCE_STANDARD_CANVAS],
    ])('puts back the canvas of %s at a reset', async (_name, open, canvas) => {
      await open()
      const projectionStore = useProjectionStore()
      projectionStore.referenceScale = 1000
      projectionStore.canvasDimensions = { width: 1200, height: 800 }

      useCompositionStore().resetCanvas()

      expect(currentCanvas()).toEqual(canvas)
      expect(canvasDiffers()).toBe(false)
    })
  })

  describe('after an addition to the composition', () => {
    it('shows no difference for the added territory', async () => {
      const code = await addOutsidePreset()

      expect(displayedCodes()).toContain(code)
      expect(territoryDiffers(code)).toBe(false)
    })

    it('shows a difference by the set of active territories', async () => {
      await addOutsidePreset()

      expect(territoriesDiffer()).toBe(true)
    })
  })
})
