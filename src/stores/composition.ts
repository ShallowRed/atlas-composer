import type { CompositeProjectionConfig, GeoBounds } from '@atlas-composer/specification'
import type { BorderRule } from '@/core/atlases/border-rule'
import type { Positioning } from '@/core/positioning'
import type { CompositionState } from '@/core/presets'
import type { ProjectionFamilyType } from '@/core/projections/types'
import type { MeasuredMap } from '@/core/telemetry/audience'
import type { CompositionProposal, ProposalOptions, ProposedTerritory } from '@/core/territories/proposal'
import type { TerritoryResetOperation } from '@/core/territories/types'
import type { GeoDataError, ImportError, InitializationError, PresetApplicationError } from '@/core/types/errors'
import type { Result } from '@/core/types/result'
import type { SharedLink, SharedLinkProposal } from '@/core/view'
import type { SupportedLocale } from '@/i18n'
import type { AtlasConfig, AtlasId, TerritoryCode } from '@/types'
import type { PresetId } from '@/types/branded'
import type { AtlasInitializationOptions, PresetLoadOptions } from '@/types/initialization'
import type { ProjectionParameters } from '@/types/projection-parameters'
import type { CompositionEntry } from '@/types/territory'

import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { DEFAULT_BORDER_RULE } from '@/core/atlases/border-rule'
import { findPresetById, getAtlasConfig, getDefaultPreset } from '@/core/atlases/registry'
import { FREE_WORLD_ATLAS_ID, isFreeWorld } from '@/core/atlases/utils'
import { areValuesEqual, parameterRegistry } from '@/core/parameters'
import { isPlacedUpright, placeTerritory, updatePositioningAxis } from '@/core/positioning'
import { frameRect, territoryRect } from '@/core/positioning/fit'
import { compositionStateFromConfig, emptyCompositionState, MAX_COMPOSITION_FILE_SIZE_IN_MB, readCompositionFile, widenCanvas } from '@/core/presets'
import { DEFAULT_CANVAS_DIMENSIONS, DEFAULT_TERRITORY_PROJECTION_ID } from '@/core/projections/defaults'
import { projectionRegistry } from '@/core/projections/registry'
import { ARRANGEMENTS, freeCell, insetCell, proposeAddition, proposeComposition, SCALE_MODES } from '@/core/territories/proposal'
import { defaultTerritoryParameters, TerritoryResetService } from '@/core/territories/territory-reset-service'
import { err, ok } from '@/core/types/result'
import { unpackComposition } from '@/core/view'
import { isInsetOf, isZoneCode, nextZoneCode, normalizeBox, proposedZone, zoneNumber } from '@/core/zones'
import i18n, { SUPPORTED_LOCALES } from '@/i18n'
import { CompositeImportService } from '@/services/export/composite-import-service'
import { PresetLoader } from '@/services/presets/preset-loader'
import { useAppStore } from '@/stores/app'
import { useAtlasStore } from '@/stores/atlas'
import { useBordersStore } from '@/stores/borders'
import { useCompositionEntriesStore } from '@/stores/composition-entries'
import { useGeoDataStore } from '@/stores/geoData'
import { useHistoryStore } from '@/stores/history'
import { useParameterStore } from '@/stores/parameters'
import { usePresetDefaultsStore } from '@/stores/presetDefaults'
import { useProjectionStore } from '@/stores/projection'
import { useSavedCompositionStore } from '@/stores/saved-composition'
import { useTelemetryStore } from '@/stores/telemetry'
import { useUIStore } from '@/stores/ui'
import { useViewStore } from '@/stores/view'
import { logger } from '@/utils/logger'

const debug = logger.store.config

function failureReason(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

type StartProposalOptions = Pick<ProposalOptions, 'arrangement' | 'scaleMode'> & { mainMap?: TerritoryCode | null }

export type TerritoryParameterKey
  = | 'rotate'
    | 'center'
    | 'parallels'
    | 'scaleMultiplier'
    | 'translateOffset'
    | 'pixelClipExtent'
    | 'clipAngle'
    | 'precision'

function copyTuple<T extends readonly number[] | undefined>(value: T): T {
  return (value ? [...value] : undefined) as T
}

function referencePositioning(current: ProjectionParameters, reference: ProjectionParameters): Positioning {
  if (current.projectionId && reference.projectionId && current.projectionId !== reference.projectionId) {
    const unknown = { id: '', family: 'MISCELLANEOUS' } as const
    const refProjection = projectionRegistry.get(reference.projectionId) ?? unknown
    const currentProjection = projectionRegistry.get(current.projectionId) ?? unknown
    const changesPlacement = currentProjection.family !== refProjection.family
      || isPlacedUpright(currentProjection) !== isPlacedUpright(refProjection)
    const hasPositioning = reference.center !== undefined || reference.rotate !== undefined
    if (hasPositioning && changesPlacement) {
      return placeTerritory(reference, currentProjection)
    }
  }
  return { rotate: reference.rotate, center: reference.center }
}

// Use cases that write several stores. It imports the other stores: a store that
// imports it forms a cycle, which knip --cycles refuses.
export const useCompositionStore = defineStore('composition', () => {
  const appStore = useAppStore()
  const atlasStore = useAtlasStore()
  const bordersStore = useBordersStore()
  const entriesStore = useCompositionEntriesStore()
  const geoDataStore = useGeoDataStore()
  const historyStore = useHistoryStore()
  const parameterStore = useParameterStore()
  const presetDefaults = usePresetDefaultsStore()
  const projectionStore = useProjectionStore()
  const savedComposition = useSavedCompositionStore()
  const telemetryStore = useTelemetryStore()
  const uiStore = useUIStore()
  const viewStore = useViewStore()

  let initializationRun = 0
  // From the entry in initializeAtlas to its end, for the most recent initialization: a zone traced then would be cleared
  const isInitializing = ref(false)
  // The most recent initialization applied the saved composition
  let hasResumed = false
  // The most recent initialization could not read the composition of its link
  let hasRefusedLink = false
  // How the most recent initialization ended
  const lastOpening = ref<'none' | 'succeeded' | 'failed'>('none')
  // A change made during an opening, or after a failed one, would be neither saved nor announced as lost
  const isEditable = computed(() => lastOpening.value === 'succeeded' && !isInitializing.value)
  const hasOpeningFailed = computed(() => lastOpening.value === 'failed' && !isInitializing.value)
  // The load of a layout would replace a change made meanwhile
  const isSettled = computed(() => isEditable.value && !appStore.showSkeleton)
  // A zone traced during the load of a layout would be cleared
  const zoneTracingDisabled = computed(() => !isSettled.value)
  // True between a committed edit and the end of the debounce that records it as a history step
  const hasPendingHistory = ref(false)
  const isApplyingHistory = ref(false)
  const canUndo = computed(() => isSettled.value && (historyStore.hasPast || hasPendingHistory.value))
  const canRedo = computed(() => isSettled.value && historyStore.hasFuture)

  // The list of the panel: the active entries in their order, zones included
  const listedEntries = computed<CompositionEntry[]>(() =>
    entriesStore.entries.filter(({ code }) => viewStore.activeTerritoryCodes.has(code)))

  // The territories of the list, or their parameters, differ from the reference: the preset, the imported file or the proposal
  const differsFromReference = computed(() => {
    return presetDefaults.territoriesDifferFromPreset(
      Object.fromEntries(listedEntries.value.map(({ code }) => [code, parameterStore.getTerritoryParameters(code)])),
      viewStore.activeTerritoryCodes,
    )
  })

  // Opens the link, or else the saved composition, or else the current atlas; a link without a valid atlas is ignored.
  // Gives whether the opening ended without failure and without another one that supersedes it
  async function startMapView(sharedLink?: SharedLink): Promise<boolean> {
    geoDataStore.clearError()

    const link = sharedLink?.atlas ? sharedLink : undefined
    const saved = savedComposition.readAtOpening({ withLink: link !== undefined })
    const atlasId = link?.atlas ?? saved?.atlasId
    if (atlasId) {
      atlasStore.selectedAtlasId = atlasId
    }

    const pending = initializeAtlas({ sharedLink: link, saved: saved?.value, writes: false, askedBy: link ? 'link' : 'address' })
    const run = initializationRun
    const result = await pending

    if (!result.ok) {
      geoDataStore.failInitialization(result.error)
      debug('Initialization error: %O', result.error)
    }
    const isOpen = result.ok && run === initializationRun
    if (isOpen && (hasRefusedLink || (!link && sharedLink?.packedComposition !== undefined))) {
      // The map on screen is not the one of the link: the message stays until the person closes it
      uiStore.showErrorToast({ code: 'LINK_UNREADABLE' }, 0)
    }
    return isOpen
  }

  function measuredMap(): MeasuredMap {
    return { atlasId: atlasStore.selectedAtlasId, presetId: presetDefaults.presetId }
  }

  async function initializeAtlas(options: AtlasInitializationOptions = {}): Promise<Result<void, InitializationError>> {
    isInitializing.value = true
    hasPendingHistory.value = false
    historyStore.stop()
    savedComposition.beginOpening()
    const pending = initialize(options)
    const run = initializationRun
    let succeeded = false
    try {
      const result = await pending
      succeeded = result.ok
      return result
    }
    finally {
      if (run === initializationRun) {
        isInitializing.value = false
        hasPendingHistory.value = false
        lastOpening.value = succeeded ? 'succeeded' : 'failed'
        if (succeeded) {
          historyStore.start()
        }
        savedComposition.endOpening({ writes: options.writes === true && succeeded, resumes: hasResumed && succeeded })
        if (succeeded && options.askedBy) {
          const via = options.askedBy === 'address' ? (hasResumed ? 'saved' : 'default') : options.askedBy
          telemetryStore.countOpening(via, measuredMap())
        }
      }
    }
  }

  async function initialize(
    options: AtlasInitializationOptions,
  ): Promise<Result<void, InitializationError>> {
    const { sharedLink, saved } = options
    const atlasId = atlasStore.selectedAtlasId
    const run = ++initializationRun
    const isSuperseded = () => run !== initializationRun

    const fail = (error: InitializationError): Result<void, InitializationError> => {
      geoDataStore.setReinitializing(false)
      appStore.setFailed()
      return err(error)
    }

    const initialPresetState = async (): Promise<Result<{ state: CompositionState, presetId: PresetId }, InitializationError>> => {
      const requestedPreset = !sharedLink?.proposal && sharedLink?.preset && findPresetById(sharedLink.preset)?.atlasId === atlasId
        ? sharedLink.preset
        : undefined
      const presetId = requestedPreset ?? getDefaultPreset(atlasId)?.id as PresetId | undefined
      if (!presetId) {
        return err({ code: 'ATLAS_NO_DEFAULT_PRESET', atlasId })
      }
      const presetResult = await PresetLoader.loadPreset(presetId)
      if (!presetResult.ok) {
        return err(presetResult.error)
      }
      return ok({ state: compositionStateFromConfig(presetResult.value.config), presetId: presetResult.value.id })
    }

    // The state of a file of the editor, saved in the browser or held by a link
    const reopenedState = (file: unknown, atlasConfig: AtlasConfig): CompositionState | null => {
      const read = readCompositionFile(file, { atlasConfig, canvasDimensions: DEFAULT_CANVAS_DIMENSIONS })
      if (!read.ok) {
        debug('Composition refused: %O', read.error)
        return null
      }
      return compositionStateFromConfig(read.value, { resume: true, catalogueCodes: atlasStore.territoryCodes })
    }

    try {
      const loadedAtlas = await atlasStore.loadAtlas(atlasId)
      if (isSuperseded()) {
        return ok(undefined)
      }
      if (!loadedAtlas.ok) {
        return fail(loadedAtlas.error)
      }

      const atlasConfig = getAtlasConfig(atlasId)
      const packed = sharedLink?.packedComposition
      const linked = packed === undefined ? undefined : await unpackComposition(packed, MAX_COMPOSITION_FILE_SIZE_IN_MB * 1024 * 1024)
      if (isSuperseded()) {
        return ok(undefined)
      }

      appStore.startLoadingAtlas()
      geoDataStore.setReinitializing(true)
      clearAllApplicationData()

      const resumed = saved === undefined ? null : reopenedState(saved, atlasConfig)
      if (saved !== undefined && !resumed) {
        savedComposition.markUnreadable()
      }
      const shared = linked === undefined ? null : reopenedState(linked, atlasConfig)
      const reopened = resumed ?? shared
      const loaded = reopened || isFreeWorld(atlasId)
        ? ok({ state: reopened ?? emptyCompositionState(), presetId: null as PresetId | null })
        : await initialPresetState()
      if (isSuperseded()) {
        return ok(undefined)
      }
      if (!loaded.ok) {
        return fail(loaded.error)
      }

      hasResumed = resumed !== null
      hasRefusedLink = packed !== undefined && !shared
      applyCompositionState(loaded.value.state, { fromLayout: !reopened, presetId: loaded.value.presetId })

      // With a link of a proposal, initializeAtlas applies the territories once the geometries, which the proposal reads, are loaded
      const linkProposal = sharedLink?.proposal
      if (sharedLink && !linkProposal) {
        applySharedLinkTerritories(sharedLink)
      }

      appStore.startLoadingGeoData()
      const geoDataResult = await geoDataStore.reinitialize(atlasConfig)
      if (isSuperseded()) {
        return ok(undefined)
      }
      if (!geoDataResult.ok) {
        return fail(geoDataResult.error)
      }

      const preloadResult = await preloadAtlasData()
      if (isSuperseded()) {
        return ok(undefined)
      }
      if (!preloadResult.ok) {
        return fail(preloadResult.error)
      }
      if (sharedLink && linkProposal) {
        reopenSharedProposal(linkProposal)
        applySharedLinkTerritories(sharedLink)
      }
      geoDataStore.setReinitializing(false)
      appStore.setReady()
      geoDataStore.triggerRender()
      // The countries of the world are a context: the first render goes without them, the next one with them
      void geoDataStore.loadNeighbors()

      return ok(undefined)
    }
    catch (error) {
      if (isSuperseded()) {
        return ok(undefined)
      }
      telemetryStore.reportError(error)
      return fail({ code: 'INITIALIZATION_FAILED', reason: failureReason(error) })
    }
  }

  async function loadPreset(options: PresetLoadOptions): Promise<Result<void, PresetApplicationError>> {
    const { presetId } = options
    const currentAtlasId = atlasStore.selectedAtlasId
    const isAtlasChanged = () => atlasStore.selectedAtlasId !== currentAtlasId

    try {
      appStore.startLoadingPreset()

      const presetResult = await PresetLoader.loadPreset(presetId)
      if (isAtlasChanged()) {
        return ok(undefined)
      }

      if (!presetResult.ok) {
        appStore.setReady()
        return presetResult
      }

      const preset = presetResult.value

      parameterStore.clearAll()
      applyCompositionState(compositionStateFromConfig(preset.config), { fromLayout: true, presetId: preset.id })
      const geoDataResult = await ensureAtlasDataLoaded()
      if (isAtlasChanged()) {
        return ok(undefined)
      }

      if (!geoDataResult.ok) {
        appStore.setFailed()
        return geoDataResult
      }
      appStore.setReady()
      updateCartographer(preset.config.referenceScale)
      telemetryStore.countAction({ name: 'preset-applied' }, measuredMap())

      return ok(undefined)
    }
    catch (error) {
      if (isAtlasChanged()) {
        return ok(undefined)
      }
      appStore.setFailed()
      telemetryStore.reportError(error)
      return err({ code: 'PRESET_APPLICATION_FAILED', presetId, reason: failureReason(error) })
    }
  }

  // The composite reads the stores at each render; until the next one, it keeps the frames where the map drew them
  function updateCartographer(referenceScale: number): void {
    const cartographer = geoDataStore.cartographer
    if (!cartographer) {
      return
    }

    cartographer.updateReferenceScale(referenceScale)
    geoDataStore.triggerRender()
  }

  async function readConfigurationFile(file: File): Promise<Result<CompositeProjectionConfig, ImportError>> {
    const atlasConfig = atlasStore.currentAtlasConfig
    if (!isEditable.value || !atlasConfig || atlasConfig.id !== atlasStore.selectedAtlasId) {
      return err({ code: 'IMPORT_ATLAS_NOT_LOADED' })
    }

    return CompositeImportService.importFromFile(file, {
      atlasConfig,
      canvasDimensions: projectionStore.canvasDimensions ?? DEFAULT_CANVAS_DIMENSIONS,
    })
  }

  async function importConfiguration(config: CompositeProjectionConfig): Promise<Result<void, ImportError>> {
    const currentAtlasId = atlasStore.selectedAtlasId
    const isAtlasChanged = () => atlasStore.selectedAtlasId !== currentAtlasId

    try {
      parameterStore.clearAll()
      applyCompositionState(compositionStateFromConfig(config, { catalogueCodes: atlasStore.territoryCodes }))

      const geoDataResult = await ensureAtlasDataLoaded()
      if (isAtlasChanged()) {
        return ok(undefined)
      }

      if (!geoDataResult.ok) {
        return geoDataResult
      }

      updateCartographer(config.referenceScale)
      return ok(undefined)
    }
    catch (error) {
      if (isAtlasChanged()) {
        return ok(undefined)
      }
      telemetryStore.reportError(error)
      return err({ code: 'IMPORT_APPLICATION_FAILED', reason: failureReason(error) })
    }
  }

  function resetTransforms(): void {
    const operation = TerritoryResetService.calculateBulkReset({
      territories: atlasStore.territories,
      presetParameters: presetDefaults.presetParameters,
    })

    operation.operations.forEach(resetTerritory)

    if (operation.activeTerritories) {
      viewStore.setActiveTerritories(operation.activeTerritories)
    }

    debug('Reset all territories: %d in the preset', operation.activeTerritories?.length ?? 0)
  }

  function referenceParametersFor(territoryCode: TerritoryCode): ProjectionParameters {
    return TerritoryResetService.calculateTerritoryReset({
      territoryCode,
      presetParameters: presetDefaults.presetParameters,
      territoryCenter: () => atlasStore.territoryCenter(territoryCode),
    }).parameters
  }

  function territoryParameterDiffersFromReference(territoryCode: TerritoryCode, key: TerritoryParameterKey): boolean {
    const current = parameterStore.getTerritoryParameters(territoryCode)
    const reference = referenceParametersFor(territoryCode)
    if (key === 'rotate' || key === 'center') {
      const target = referencePositioning(current, reference)
      return !areValuesEqual(current[key], target[key])
    }
    if (key === 'translateOffset' || key === 'scaleMultiplier') {
      const currentValue = current[key] ?? parameterRegistry.getDefaultValue(key)
      return !areValuesEqual(currentValue, reference[key])
    }
    return !areValuesEqual(current[key], reference[key])
  }

  function resetTerritoryParameter(territoryCode: TerritoryCode, key: TerritoryParameterKey): void {
    const current = parameterStore.getTerritoryParameters(territoryCode)
    const reference = referenceParametersFor(territoryCode)

    if (key === 'rotate' || key === 'center') {
      const target = referencePositioning(current, reference)
      const rollChanged = (current.rotate?.[2] ?? 0) !== (target.rotate?.[2] ?? 0)
      let positioning: Positioning
      if (key === 'rotate') {
        const base = rollChanged && current.center?.some(coordinate => coordinate !== 0)
          ? updatePositioningAxis(current, 'rotate', 2, target.rotate?.[2] ?? 0)
          : current
        const center = base.center && target.center
          && Math.abs(base.center[0] - target.center[0]) < 1e-9
          && Math.abs(base.center[1] - target.center[1]) < 1e-9
          ? target.center
          : base.center
        positioning = {
          rotate: copyTuple(target.rotate),
          center: copyTuple(center),
        }
      }
      else {
        positioning = rollChanged && target.center?.some(coordinate => coordinate !== 0)
          ? { rotate: copyTuple(target.rotate), center: copyTuple(target.center) }
          : { rotate: copyTuple(current.rotate), center: copyTuple(target.center) }
      }
      parameterStore.setTerritoryParameters(territoryCode, positioning)
      debug('Reset %s of territory %s', key, territoryCode)
      return
    }

    const next: ProjectionParameters = { ...current }
    const referenceValue = reference[key]
    if (referenceValue === undefined) {
      delete next[key]
    }
    else {
      Object.assign(next, { [key]: Array.isArray(referenceValue) ? [...referenceValue] : referenceValue })
    }
    parameterStore.clearAllTerritoryOverrides(territoryCode)
    parameterStore.setTerritoryParameters(territoryCode, next)
    debug('Reset %s of territory %s', key, territoryCode)
  }

  function resetTerritoryToDefaults(territoryCode: TerritoryCode): void {
    const operation = TerritoryResetService.calculateTerritoryReset({
      territoryCode,
      presetParameters: presetDefaults.presetParameters,
      territoryCenter: () => atlasStore.territoryCenter(territoryCode),
    })

    resetTerritory(operation)
    debug('Reset territory %s', territoryCode)
  }

  // During a proposal, a territory outside the reference goes in the first free cell; else it keeps its parameters, or receives the default ones.
  // A territory checked again keeps its entry. A code of a file that the atlas does not declare has no default parameters: it enters the reference with its own
  function addTerritoryToComposite(territoryCode: TerritoryCode): void {
    const proposal = presetDefaults.proposal
    const isReferenced = territoryCode in presetDefaults.presetParameters
    const isDeclared = atlasStore.territoryCodes.includes(territoryCode)
    if (proposal && !isReferenced && (isDeclared || hasShape(territoryCode))) {
      addToProposal(territoryCode, proposal)
    }
    else if (!isReferenced && !isDeclared) {
      presetDefaults.addToReference(territoryCode, parameterStore.getTerritoryParameters(territoryCode))
    }
    else if (!parameterStore.getTerritoryProjection(territoryCode)) {
      parameterStore.setTerritoryParameters(territoryCode, defaultTerritoryParameters(atlasStore.territoryCenter(territoryCode)))
    }
    if (!entriesStore.hasEntry(territoryCode)) {
      const { name, bounds } = atlasStore.territory(territoryCode)
      entriesStore.addEntry({ code: territoryCode, name, bounds }, atlasStore.territoryCodes)
    }
    viewStore.addTerritoryToComposite(territoryCode)
    geoDataStore.triggerRender()
  }

  // An unchecked territory keeps its entry and its parameters for the next check
  function removeTerritoryFromComposite(territoryCode: TerritoryCode): void {
    viewStore.removeTerritoryFromComposite(territoryCode)
    geoDataStore.triggerRender()
  }

  // A zone with a box, or a territory of the atlas with a geometry and bounds
  function hasShape(territoryCode: TerritoryCode): boolean {
    if (isZoneCode(territoryCode)) {
      return entriesStore.entries.some(({ code, bounds }) => code === territoryCode && bounds)
    }
    return geoDataStore.territoriesData.some(({ code }) => code === territoryCode) && atlasStore.latitudeBand(territoryCode) !== null
  }

  // A territory of the atlas as a proposal reads it: its geometry, and the name, the bounds, the center and the latitudes of the bounds of its configuration
  function proposedTerritory(territoryCode: TerritoryCode, mainMap?: TerritoryCode | null): ProposedTerritory {
    if (isZoneCode(territoryCode)) {
      const entry = entriesStore.entries.find(({ code }) => code === territoryCode)
      if (!entry) {
        throw new Error(`Zone ${territoryCode} has no entry`)
      }
      return proposedZone(entry, mainMap === undefined ? undefined : mainMap === territoryCode)
    }
    const territory = geoDataStore.territoriesData.find(candidate => candidate.code === territoryCode)
    const band = atlasStore.latitudeBand(territoryCode)
    if (!territory || !band) {
      throw new Error(`Territory ${territoryCode} has no geometry or no bounds`)
    }
    const { name, bounds, center } = atlasStore.territory(territoryCode)
    return { code: territoryCode, name, bounds, geometry: territory.data, center, band }
  }

  // The proposal of the checked territories becomes the reference of the reset.
  // The main map of the entries stays the main map, unless the options give another one, or null for none
  function startProposal(territoryCodes: TerritoryCode[], { mainMap, ...options }: StartProposalOptions): void {
    const canvas = projectionStore.canvasDimensions ?? DEFAULT_CANVAS_DIMENSIONS
    const { state, reasons } = proposeComposition(territoryCodes.map(code => proposedTerritory(code, mainMap)), { ...options, canvas }, atlasStore.territoryCodes)
    for (const code of new Set([...atlasStore.territoryCodes, ...territoryCodes])) {
      parameterStore.clearAllTerritoryOverrides(code as TerritoryCode)
    }
    // A proposal gives the zones their place and keeps the borders
    applyCompositionState({ ...state, borders: bordersStore.rule }, { proposal: { codes: state.activeTerritories, additions: [], ...options, reasons } })
    updateCartographer(state.canvas!.referenceScale)
    debug('Proposal of %d territories', territoryCodes.length)
  }

  // A new arrangement, scale or main map composes again the territories of the proposal, those added after it included
  function recomposeProposal(options: Partial<StartProposalOptions>): void {
    const proposal = presetDefaults.proposal
    if (!proposal) {
      throw new Error('No proposal to compose again')
    }
    startProposal([...proposal.codes, ...proposal.additions], {
      arrangement: options.arrangement ?? proposal.arrangement,
      scaleMode: options.scaleMode ?? proposal.scaleMode,
      mainMap: options.mainMap,
    })
  }

  // A territory checked during a proposal, fitted at the current reference scale
  function addToProposal(territoryCode: TerritoryCode, proposal: CompositionProposal): void {
    const { parameters, reason } = placeInFreeCell(territoryCode, proposal.codes.length, proposal.arrangement)
    parameterStore.clearAllTerritoryOverrides(territoryCode)
    parameterStore.setTerritoryParameters(territoryCode, parameters)
    presetDefaults.addToProposal(territoryCode, parameters, reason)
  }

  function currentCanvas() {
    return {
      canvas: projectionStore.canvasDimensions ?? DEFAULT_CANVAS_DIMENSIONS,
      referenceScale: projectionStore.referenceScale ?? presetDefaults.referenceCanvas().referenceScale,
    }
  }

  // The rectangle of each active territory and of each territory of the reference
  function occupiedRects() {
    const { canvas, referenceScale } = currentCanvas()
    // A code without frame and without shape, such as a code of an imported file that the atlas does not declare, occupies nothing
    const rectOf = (code: TerritoryCode, parameters: ProjectionParameters) => {
      const framed = frameRect(parameters, canvas)
      return framed ? [framed] : hasShape(code) ? [territoryRect(proposedTerritory(code).geometry, parameters, { canvas, referenceScale })] : []
    }
    return [
      ...[...viewStore.activeTerritoryCodes].flatMap(code => rectOf(code, parameterStore.getTerritoryParameters(code))),
      ...Object.entries(presetDefaults.presetParameters).flatMap(([code, parameters]) => rectOf(code as TerritoryCode, parameters)),
    ]
  }

  // Makes room for a territory, then gives its projection fitted at the current reference scale: the first cell that avoids the occupied
  // rectangles, or for an inset of a country a larger cell, for which the canvas may widen
  function placeInFreeCell(territoryCode: TerritoryCode, composedCount: number, arrangement: CompositionProposal['arrangement']) {
    const { canvas } = currentCanvas()
    const entry = entriesStore.entries.find(({ code }) => code === territoryCode)
    if (isFreeWorld(atlasStore.selectedAtlasId) || !entry || !listedEntries.value.some(host => isInsetOf(entry, host))) {
      return proposeAddition(proposedTerritory(territoryCode), freeCell(occupiedRects(), composedCount, { arrangement, canvas }), currentCanvas())
    }
    const { cell, addedWidth } = insetCell(occupiedRects(), canvas)
    if (addedWidth > 0) {
      applyCompositionState(widenCanvas(historyStore.currentState(), addedWidth))
    }
    return proposeAddition(proposedTerritory(territoryCode), cell, currentCanvas())
  }

  function zoneName(code: TerritoryCode): CompositionEntry['name'] {
    const number = zoneNumber(code)
    const nameIn = (locale: SupportedLocale) => i18n.global.t('zones.defaultName', { n: number }, { locale })
    return { en: nameIn('en'), ...Object.fromEntries((Object.keys(SUPPORTED_LOCALES) as SupportedLocale[]).map(locale => [locale, nameIn(locale)])) }
  }

  // A zone traced on the world enters the zones at the head of the entries, before the first one that it precedes. The free world composes
  // its zones again while the composition follows its proposal; else the zone goes in a free cell, during a proposal as an addition,
  // outside one as its own reference
  function addZone(bounds: GeoBounds): TerritoryCode {
    if (isInitializing.value) {
      throw new Error('No zone is traced during the initialization of an atlas')
    }
    const code = nextZoneCode(entriesStore.entries)
    entriesStore.addEntry({ code, name: zoneName(code), bounds: normalizeBox(bounds) }, atlasStore.territoryCodes)
    const proposal = presetDefaults.proposal
    const hadZone = entriesStore.zoneCodes.length > 1
    if (isFreeWorld(atlasStore.selectedAtlasId) && (proposal ? !differsFromReference.value : !hadZone)) {
      // The free world composes its zones again while the composition follows its proposal
      startProposal([...(proposal ? [...proposal.codes, ...proposal.additions] : []), code], {
        arrangement: proposal?.arrangement ?? ARRANGEMENTS[0],
        scaleMode: proposal?.scaleMode ?? SCALE_MODES[0],
      })
      debug('Zone %s added', code)
      return code
    }
    if (proposal) {
      addToProposal(code, proposal)
    }
    else {
      const { parameters } = placeInFreeCell(code, viewStore.activeTerritoryCodes.size, ARRANGEMENTS[0])
      parameterStore.clearAllTerritoryOverrides(code)
      parameterStore.setTerritoryParameters(code, parameters)
      presetDefaults.addToReference(code, parameters)
    }
    viewStore.addTerritoryToComposite(code)
    debug('Zone %s added', code)
    return code
  }

  function removeZone(code: TerritoryCode): void {
    viewStore.removeTerritoryFromComposite(code)
    entriesStore.removeEntry(code)
    parameterStore.clearAllTerritoryOverrides(code)
    presetDefaults.removeFromReference(code)
    debug('Zone %s removed', code)
  }

  function renameZone(code: TerritoryCode, name: string): void {
    entriesStore.renameEntry(code, name)
  }

  function setBorderRule(rule: BorderRule): void {
    if (isInitializing.value || !isFreeWorld(atlasStore.selectedAtlasId)) {
      throw new Error('The rule of the borders changes in the free world, outside the initialization of an atlas')
    }
    bordersStore.setRule(rule)
  }

  function resetTerritory(operation: TerritoryResetOperation): void {
    parameterStore.clearAllTerritoryOverrides(operation.territoryCode)
    parameterStore.setTerritoryParameters(operation.territoryCode, operation.parameters)
  }

  function resetCanvas(): void {
    const canvas = presetDefaults.referenceCanvas()
    projectionStore.referenceScale = canvas.referenceScale
    projectionStore.canvasDimensions = { ...canvas.dimensions }
  }

  // The applied state is the state that the editor's Reset all returns to, unless it holds another one. The proposal is the one
  // that the state holds, from a resumed file, or else the given one, null for a preset or an imported file.
  // The zones of a layout of the registry come back when it opens again, unlike the zones of a file or of a proposal
  function applyCompositionState(
    state: CompositionState,
    { proposal = null, fromLayout = false, presetId = null }: { proposal?: CompositionProposal | null, fromLayout?: boolean, presetId?: PresetId | null } = {},
  ): void {
    if (state.canvas) {
      projectionStore.referenceScale = state.canvas.referenceScale
      projectionStore.canvasDimensions = state.canvas.dimensions
    }
    const reference = state.reference ?? { territoryParameters: state.territoryParameters, canvas: state.canvas }
    presetDefaults.storePresetCanvas(reference.canvas)

    viewStore.setActiveTerritories(state.activeTerritories)
    entriesStore.setEntries(state.entries, { fromLayout, layoutZones: state.layoutZones })

    for (const [code, parameters] of Object.entries(state.territoryParameters)) {
      parameterStore.setTerritoryParameters(code as TerritoryCode, parameters)
    }

    presetDefaults.storePresetDefaults(reference.territoryParameters)
    presetDefaults.storePresetId(state.presetId ?? presetId)
    presetDefaults.storeProposal(state.proposal ?? proposal)
    bordersStore.setRule(state.borders ?? DEFAULT_BORDER_RULE)
  }

  // A state of the history replaces the composition of the open atlas, which only an opening changes
  function applyHistoryState(state: CompositionState | null): void {
    hasPendingHistory.value = false
    if (state) {
      isApplyingHistory.value = true
      try {
        parameterStore.clearAll()
        applyCompositionState(state)
        updateCartographer(state.canvas!.referenceScale)
      }
      finally {
        isApplyingHistory.value = false
      }
    }
  }

  function undo(): void {
    if (isSettled.value) {
      applyHistoryState(historyStore.back())
    }
  }

  function redo(): void {
    if (isSettled.value) {
      applyHistoryState(historyStore.forward())
    }
  }

  function familyOf(projectionId: string | null | undefined): ProjectionFamilyType {
    return projectionRegistry.get(projectionId ?? '')?.family ?? 'MISCELLANEOUS'
  }

  // The scale and the position of each territory of a link
  function applySharedLinkTerritories(link: SharedLink): void {
    const linkedCodes = new Set<string>([...atlasStore.territoryCodes, ...entriesStore.layoutZoneCodes])
    for (const [territory, { scale, translation }] of link.territories) {
      if (!linkedCodes.has(territory)) {
        continue
      }

      const code = territory as TerritoryCode
      const family = familyOf(parameterStore.getTerritoryProjection(code) ?? DEFAULT_TERRITORY_PROJECTION_ID)
      if (scale !== undefined && parameterRegistry.validate('scaleMultiplier', scale, family).ok) {
        parameterStore.setTerritoryParameter(code, 'scaleMultiplier', scale)
      }
      if (translation && parameterRegistry.validate('translateOffset', translation, family).ok) {
        parameterStore.setTerritoryTranslation(code, 'x', translation[0])
        parameterStore.setTerritoryTranslation(code, 'y', translation[1])
      }
    }
  }

  // The proposal of a link composed again on its canvas, with each territory added after it replayed in its order; a code that the atlas has not loaded is left out
  function reopenSharedProposal({ codes, added, arrangement, scaleMode, canvas }: SharedLinkProposal): void {
    const loaded = new Set<string>(geoDataStore.territoriesData.map(territory => territory.code))
    const composed = codes.filter(code => loaded.has(code)) as TerritoryCode[]
    if (composed.length === 0) {
      return
    }
    if (canvas) {
      projectionStore.canvasDimensions = { ...canvas }
    }
    startProposal(composed, { arrangement, scaleMode })
    for (const code of added.filter(code => loaded.has(code)) as TerritoryCode[]) {
      addTerritoryToComposite(code)
    }
  }

  function clearAllApplicationData(): void {
    debug('Clearing all application data')
    parameterStore.clearAll()
    geoDataStore.clearAllData()
    presetDefaults.clearAll()
    entriesStore.clear()
  }

  async function preloadAtlasData(): Promise<Result<void, GeoDataError>> {
    debug('Preloading all atlas data types')
    return geoDataStore.loadAllAtlasData()
  }

  async function ensureAtlasDataLoaded(): Promise<Result<void, GeoDataError>> {
    if (geoDataStore.territoriesData.length > 0) {
      debug('Atlas data already loaded, skipping preload')
      return ok(undefined)
    }

    debug('Atlas data not fully loaded, preloading...')
    return preloadAtlasData()
  }

  async function selectAtlas(atlasId: AtlasId): Promise<void> {
    const previousAtlasId = atlasStore.selectedAtlasId
    if (atlasId === previousAtlasId) {
      return
    }

    savedComposition.save({ leaving: true })
    atlasStore.selectedAtlasId = atlasId
    const result = await initializeAtlas({ writes: true, askedBy: 'choice' })

    if (result.ok) {
      debug('Atlas changed: %s -> %s', previousAtlasId, atlasId)
      return
    }
    await restoreAtlas(previousAtlasId, { code: 'ATLAS_SWITCH_FAILED', atlasId, cause: result.error })
  }

  // The free world, empty, in the atlas world
  async function openFreeWorld(): Promise<void> {
    const previousAtlasId = atlasStore.selectedAtlasId
    savedComposition.save({ leaving: true })
    atlasStore.selectedAtlasId = FREE_WORLD_ATLAS_ID
    const result = await initializeAtlas({ writes: true, askedBy: 'choice' })

    if (result.ok) {
      debug('Free world opened from %s', previousAtlasId)
      return
    }
    await restoreAtlas(previousAtlasId, { code: 'ATLAS_SWITCH_FAILED', atlasId: FREE_WORLD_ATLAS_ID, cause: result.error })
  }

  // After a failed change, the previous atlas, the failed initialization having cleared its data
  async function restoreAtlas(atlasId: AtlasId, failure: Parameters<typeof uiStore.showErrorToast>[0]): Promise<void> {
    debug('Atlas change failed: %O', failure)
    atlasStore.selectedAtlasId = atlasId
    uiStore.showErrorToast(failure, 5000)
    const restored = await initializeAtlas({ writes: false })
    if (!restored.ok) {
      geoDataStore.failInitialization(restored.error)
      // No atlas is open any more: the saved composition is read again, so that its traced zones are not replaced without question.
      // An unreadable one still waits for its window
      if (!savedComposition.unreadable) {
        savedComposition.readAtOpening({ withLink: true })
      }
      debug('Atlas restore failed: %O', restored.error)
    }
  }

  return {
    isInitializing,
    isEditable,
    hasOpeningFailed,
    zoneTracingDisabled,
    hasPendingHistory,
    isApplyingHistory,
    canUndo,
    canRedo,
    listedEntries,
    differsFromReference,
    startMapView,
    initializeAtlas,
    loadPreset,
    readConfigurationFile,
    importConfiguration,
    resetTransforms,
    territoryParameterDiffersFromReference,
    resetTerritoryParameter,
    resetTerritoryToDefaults,
    addTerritoryToComposite,
    removeTerritoryFromComposite,
    addZone,
    removeZone,
    renameZone,
    setBorderRule,
    startProposal,
    recomposeProposal,
    resetCanvas,
    undo,
    redo,
    selectAtlas,
    openFreeWorld,
  }
})
