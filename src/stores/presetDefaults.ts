import type { CompositionState } from '@/core/presets'
import type { ProjectionReason } from '@/core/projections/defaults'
import type { CompositionProposal } from '@/core/territories/proposal'
import type { TerritoryCode } from '@/types'
import type { PresetId } from '@/types/branded'
import type { ProjectionParameterProvider, ProjectionParameters } from '@/types/projection-parameters'

import { DEFAULT_REFERENCE_SCALE } from '@atlas-composer/specification'
import { defineStore } from 'pinia'
import { markRaw, ref } from 'vue'
import { areParametersEqual, exportableParameters, parameterRegistry } from '@/core/parameters'
import { DEFAULT_CANVAS_DIMENSIONS } from '@/core/projections/defaults'
import { RESET_KEYS, TerritoryResetService } from '@/core/territories/territory-reset-service'
import { useAtlasStore } from '@/stores/atlas'

type Canvas = NonNullable<CompositionState['canvas']>

export const usePresetDefaultsStore = defineStore('presetDefaults', () => {
  const presetParameters = ref<Record<string, ProjectionParameters>>({})
  const presetCanvas = ref<Canvas | null>(null)
  const presetId = ref<PresetId | null>(null)
  // The proposal whose state is the reference, null for a preset or a file
  const proposal = ref<CompositionProposal | null>(null)

  function storePresetDefaults(parameters: Record<string, ProjectionParameters>) {
    presetParameters.value = { ...parameters }
  }

  function storePresetCanvas(canvas: Canvas | null) {
    presetCanvas.value = canvas ? { referenceScale: canvas.referenceScale, dimensions: { ...canvas.dimensions } } : null
  }

  function storePresetId(id: PresetId | null) {
    presetId.value = id
  }

  function storeProposal(applied: CompositionProposal | null) {
    proposal.value = applied ? { ...applied, codes: [...applied.codes], additions: [...applied.additions], reasons: { ...applied.reasons } } : null
  }

  // A territory checked after a proposal enters the proposal and the reference with its fitted parameters
  function addToProposal(territoryCode: TerritoryCode, parameters: ProjectionParameters, reason: ProjectionReason) {
    if (!proposal.value) {
      throw new Error('No proposal to add a territory to')
    }
    proposal.value = {
      ...proposal.value,
      additions: [...proposal.value.additions, territoryCode],
      reasons: { ...proposal.value.reasons, [territoryCode]: reason },
    }
    addToReference(territoryCode, parameters)
  }

  // A zone placed outside a proposal enters the reference with its parameters, so that the reset keeps it
  function addToReference(territoryCode: TerritoryCode, parameters: ProjectionParameters) {
    presetParameters.value = { ...presetParameters.value, [territoryCode]: { ...parameters } }
  }

  // A removed zone leaves the reference and the proposal; a proposal without territory becomes null
  function removeFromReference(territoryCode: TerritoryCode) {
    const { [territoryCode]: _removed, ...rest } = presetParameters.value
    presetParameters.value = rest
    if (!proposal.value) {
      return
    }
    const { [territoryCode]: _reason, ...reasons } = proposal.value.reasons
    const codes = proposal.value.codes.filter(code => code !== territoryCode)
    const additions = proposal.value.additions.filter(code => code !== territoryCode)
    // The additions become the composed territories when none of these remains, so that the cells of the proposal stay defined
    proposal.value = codes.length > 0
      ? { ...proposal.value, codes, additions, reasons }
      : additions.length > 0 ? { ...proposal.value, codes: additions, additions: [], reasons } : null
  }

  function clearAll() {
    presetParameters.value = {}
    presetCanvas.value = null
    presetId.value = null
    proposal.value = null
  }

  function referenceCanvas(): Canvas {
    return presetCanvas.value ?? { referenceScale: DEFAULT_REFERENCE_SCALE, dimensions: DEFAULT_CANVAS_DIMENSIONS }
  }

  function canvasDiffersFromPreset(canvas: Canvas): boolean {
    const reference = referenceCanvas()
    return canvas.referenceScale !== reference.referenceScale
      || canvas.dimensions.width !== reference.dimensions.width
      || canvas.dimensions.height !== reference.dimensions.height
  }

  function territoryDiffersFromPreset(territoryCode: TerritoryCode, territoryParameters: ProjectionParameters): boolean {
    const { parameters: reference } = TerritoryResetService.calculateTerritoryReset({
      territoryCode,
      presetParameters: presetParameters.value,
      territoryCenter: () => useAtlasStore().territoryCenter(territoryCode),
    })
    const current: ProjectionParameters = { ...territoryParameters }
    for (const key of RESET_KEYS) {
      if (current[key] === undefined) {
        Object.assign(current, { [key]: parameterRegistry.getDefaultValue(key) })
      }
    }
    return !areParametersEqual(current, reference)
  }

  function territoriesDifferFromPreset(
    parametersByCode: Record<string, ProjectionParameters>,
    activeCodes: ReadonlySet<TerritoryCode>,
  ): boolean {
    const presetCodes = Object.keys(presetParameters.value) as TerritoryCode[]
    if (presetCodes.length > 0
      && (presetCodes.length !== activeCodes.size || presetCodes.some(code => !activeCodes.has(code)))) {
      return true
    }
    return Object.entries(parametersByCode)
      .some(([code, parameters]) => territoryDiffersFromPreset(code as TerritoryCode, parameters))
  }

  // The parameters of the reference, which the export writes as it writes the parameters of the territories
  const referenceParameterProvider: ProjectionParameterProvider = markRaw({
    getEffectiveParameters: territoryCode => ({ ...presetParameters.value[territoryCode] }),
    getExportableParameters: territoryCode => exportableParameters(presetParameters.value[territoryCode] ?? {}),
  })

  return {
    presetParameters,
    presetCanvas,
    presetId,
    proposal,
    storePresetDefaults,
    storePresetId,
    storeProposal,
    addToReference,
    removeFromReference,
    addToProposal,
    storePresetCanvas,
    clearAll,
    referenceCanvas,
    territoryDiffersFromPreset,
    territoriesDifferFromPreset,
    canvasDiffersFromPreset,
    referenceParameterProvider,
  }
})
