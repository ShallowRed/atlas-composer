import type { CompositeProjectionConfig, GeoBounds } from '@atlas-composer/specification'
import type { CompositionState } from '@/core/presets'
import type { ProjectionFamilyType } from '@/core/projections/types'
import type { CompositionProposal, ProposalOptions, ProposedTerritory } from '@/core/territories/proposal'
import type { TerritoryResetOperation } from '@/core/territories/types'
import type { GeoDataError, ImportError, InitializationError, PresetApplicationError } from '@/core/types/errors'
import type { Result } from '@/core/types/result'
import type { SharedLink, SharedLinkProposal } from '@/core/view'
import type { SupportedLocale } from '@/i18n'
import type { AtlasConfig, AtlasId, TerritoryCode, ViewMode } from '@/types'
import type { PresetId } from '@/types/branded'
import type { AtlasInitializationOptions, PresetLoadOptions } from '@/types/initialization'
import type { ProjectionParameters } from '@/types/projection-parameters'
import type { CompositionEntry } from '@/types/territory'

import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { getAllTerritories, getAtlasConfig, getAvailableViewModes, getDefaultPresetForViewMode, getDefaultViewMode } from '@/core/atlases/registry'
import { FREE_WORLD_ATLAS_ID, getInitialTerritoryMode, hasCustomComposite, isFreeWorld } from '@/core/atlases/utils'
import { parameterRegistry } from '@/core/parameters'
import { frameRect, territoryRect } from '@/core/positioning/fit'
import { checkAtlasCompatibility, compositionStateFromConfig, compositionStateWithoutConfig, emptyCompositionState } from '@/core/presets'
import { DEFAULT_CANVAS_DIMENSIONS } from '@/core/projections/defaults'
import { projectionRegistry } from '@/core/projections/registry'
import { ARRANGEMENTS, freeCell, proposeAddition, proposeComposition, SCALE_MODES } from '@/core/territories/proposal'
import { defaultTerritoryParameters, TerritoryResetService } from '@/core/territories/territory-reset-service'
import { err, ok } from '@/core/types/result'
import { DEFAULT_SELECTED_PROJECTION } from '@/core/view'
import { isZoneCode, nextZoneCode, normalizeBox, proposedZone, zoneNumber } from '@/core/zones'
import i18n, { SUPPORTED_LOCALES } from '@/i18n'
import { CompositeImportService } from '@/services/export/composite-import-service'
import { PresetLoader } from '@/services/presets/preset-loader'
import { PresetValidationService } from '@/services/validation/preset-validation-service'
import { useAppStore } from '@/stores/app'
import { useAtlasStore } from '@/stores/atlas'
import { useCompositionEntriesStore } from '@/stores/composition-entries'
import { useGeoDataStore } from '@/stores/geoData'
import { useParameterStore } from '@/stores/parameters'
import { usePresetDefaultsStore } from '@/stores/presetDefaults'
import { useProjectionStore } from '@/stores/projection'
import { useUIStore } from '@/stores/ui'
import { useViewStore } from '@/stores/view'
import { logger } from '@/utils/logger'

const debug = logger.store.config

function failureReason(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

type StartProposalOptions = Pick<ProposalOptions, 'arrangement' | 'scaleMode'> & { mainMap?: TerritoryCode | null }

// Use cases that write several stores. It imports the other stores: a store that
// imports it forms a cycle, which knip --cycles refuses.
export const useCompositionStore = defineStore('composition', () => {
  const appStore = useAppStore()
  const atlasStore = useAtlasStore()
  const entriesStore = useCompositionEntriesStore()
  const geoDataStore = useGeoDataStore()
  const parameterStore = useParameterStore()
  const presetDefaults = usePresetDefaultsStore()
  const projectionStore = useProjectionStore()
  const uiStore = useUIStore()
  const viewStore = useViewStore()

  let initializationRun = 0
  // From the entry in initializeAtlas to its end, for the most recent initialization: a zone traced then would be cleared
  const isInitializing = ref(false)
  // A zone traced during the initialization of an atlas or the load of a layout would be cleared
  const zoneTracingDisabled = computed(() => isInitializing.value || appStore.showSkeleton)

  // The codes of the list of the panel: in the custom composite, the active entries in their order, zones included;
  // elsewhere, the territories of the topology
  const listedCodes = computed<TerritoryCode[]>(() => viewStore.viewMode === 'composite-custom'
    ? entriesStore.entries.map(({ code }) => code).filter(code => viewStore.activeTerritoryCodes.has(code))
    : geoDataStore.filteredTerritories.map(({ code }) => code as TerritoryCode))

  // The territories of the list, or their parameters, differ from the reference: the preset, the imported file or the proposal
  const differsFromReference = computed(() => {
    return presetDefaults.territoriesDifferFromPreset(
      Object.fromEntries(listedCodes.value.map(code => [code, parameterStore.getTerritoryParameters(code)])),
      viewStore.activeTerritoryCodes,
      viewStore.viewMode === 'composite-custom',
    )
  })

  async function startMapView(sharedLink?: SharedLink): Promise<void> {
    geoDataStore.clearError()

    // A link of the free world, or a link without atlas nor view while the stores hold the free world, opens an empty free world
    const freeWorld = sharedLink?.atlas || sharedLink?.view
      ? sharedLink.atlas !== undefined && sharedLink.view !== undefined && isFreeWorld(sharedLink.atlas, sharedLink.view)
      : isFreeWorld(atlasStore.selectedAtlasId, viewStore.viewMode)

    if (sharedLink?.atlas) {
      atlasStore.selectedAtlasId = sharedLink.atlas
    }
    if (sharedLink?.view) {
      viewStore.viewMode = sharedLink.view
    }

    const result = await initializeAtlas({
      preserveViewMode: sharedLink?.view !== undefined,
      sharedLink,
      freeWorld,
    })

    if (!result.ok) {
      geoDataStore.failInitialization(result.error)
      debug('Initialization error: %O', result.error)
    }
  }

  async function initializeAtlas(options: AtlasInitializationOptions = {}): Promise<Result<void, InitializationError>> {
    isInitializing.value = true
    const pending = initialize(options)
    const run = initializationRun
    try {
      return await pending
    }
    finally {
      if (run === initializationRun) {
        isInitializing.value = false
      }
    }
  }

  async function initialize(
    options: AtlasInitializationOptions,
  ): Promise<Result<void, InitializationError>> {
    const { preserveViewMode = false, sharedLink, freeWorld = false } = options
    const atlasId = atlasStore.selectedAtlasId
    const run = ++initializationRun
    const isSuperseded = () => run !== initializationRun

    const fail = (error: InitializationError): Result<void, InitializationError> => {
      geoDataStore.setReinitializing(false)
      appStore.setFailed()
      return err(error)
    }

    const defaultPresetState = async (atlasConfig: AtlasConfig, viewMode: ViewMode): Promise<Result<CompositionState, InitializationError>> => {
      const defaultPresetId = getDefaultPresetForViewMode(atlasId, viewMode)?.id as PresetId | undefined
      if (!defaultPresetId) {
        return err({ code: 'ATLAS_NO_DEFAULT_PRESET', atlasId, viewMode })
      }
      const presetResult = await PresetLoader.loadPreset(defaultPresetId)
      if (!presetResult.ok) {
        return err(presetResult.error)
      }
      const preset = presetResult.value
      const validation = PresetValidationService.validatePreset(preset, atlasConfig)
      if (!validation.ok) {
        return err(validation.error)
      }
      return ok(preset.type === 'composite-custom'
        ? compositionStateFromConfig(preset.config)
        : compositionStateWithoutConfig(getAllTerritories(atlasId).map(territory => territory.code)))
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

      const currentViewMode = viewStore.viewMode
      const availableViewModes = getAvailableViewModes(atlasId)
      const viewMode: ViewMode = freeWorld
        ? 'composite-custom'
        : preserveViewMode && availableViewModes.includes(currentViewMode)
          ? currentViewMode
          : getDefaultViewMode(atlasId)

      const linkTerritoryMode = sharedLink?.territoryMode
      const territoryMode = linkTerritoryMode && atlasConfig.territoryModeOptions?.some(option => option.value === linkTerritoryMode)
        ? linkTerritoryMode
        : getInitialTerritoryMode(atlasConfig)

      appStore.startLoadingAtlas()
      geoDataStore.setReinitializing(true)
      clearAllApplicationData()

      const state = freeWorld ? ok(emptyCompositionState()) : await defaultPresetState(atlasConfig, viewMode)
      if (isSuperseded()) {
        return ok(undefined)
      }
      if (!state.ok) {
        return fail(state.error)
      }

      viewStore.viewMode = viewMode
      viewStore.territoryMode = territoryMode
      projectionStore.selectedProjection = DEFAULT_SELECTED_PROJECTION[viewMode]
      projectionStore.compositeProjection = atlasConfig.projectionPreferences?.defaultCompositeProjection ?? null
      applyCompositionState(state.value, { fromLayout: true })

      viewStore.clearViewPreset()
      await viewStore.loadAvailableViewPresets()
      await viewStore.autoLoadFirstPreset(`initialization of ${atlasId}`)
      if (isSuperseded()) {
        return ok(undefined)
      }

      // With a link of a proposal, initializeAtlas applies the territories once the geometries, which the proposal reads, are loaded
      const linkProposal = viewMode === 'composite-custom' ? sharedLink?.proposal : undefined
      if (sharedLink) {
        applySharedLinkView(sharedLink)
        if (!linkProposal) {
          applySharedLinkTerritories(sharedLink)
        }
      }

      appStore.startLoadingGeoData()
      const geoDataResult = await geoDataStore.reinitialize(atlasConfig)
      if (isSuperseded()) {
        return ok(undefined)
      }
      if (!geoDataResult.ok) {
        return fail(geoDataResult.error)
      }

      const preloadResult = await preloadAtlasData(territoryMode)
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
      if (viewMode === 'composite-custom' && hasCustomComposite(atlasConfig, viewMode)) {
        void geoDataStore.loadNeighbors()
      }

      return ok(undefined)
    }
    catch (error) {
      if (isSuperseded()) {
        return ok(undefined)
      }
      return fail({ code: 'INITIALIZATION_FAILED', reason: failureReason(error) })
    }
  }

  async function loadPreset(options: PresetLoadOptions): Promise<Result<void, PresetApplicationError>> {
    const { presetId, skipValidation = false } = options
    const currentAtlasId = atlasStore.selectedAtlasId
    const isAtlasChanged = () => atlasStore.selectedAtlasId !== currentAtlasId

    try {
      appStore.startLoadingPreset()

      const atlasConfig = getAtlasConfig(currentAtlasId)
      const presetResult = await PresetLoader.loadPreset(presetId)
      if (isAtlasChanged()) {
        return ok(undefined)
      }
      if (viewStore.viewMode !== 'composite-custom') {
        appStore.setReady()
        return ok(undefined)
      }

      if (!presetResult.ok) {
        appStore.setReady()
        return presetResult
      }

      const preset = presetResult.value

      if (!skipValidation) {
        const validation = PresetValidationService.validatePreset(preset, atlasConfig)
        if (!validation.ok) {
          appStore.setReady()
          return validation
        }
      }

      if (preset.type !== 'composite-custom') {
        appStore.setReady()
        return ok(undefined)
      }

      parameterStore.clearAll()
      applyCompositionState(compositionStateFromConfig(preset.config), { fromLayout: true })
      const geoDataResult = await ensureAtlasDataLoaded(viewStore.territoryMode)
      if (isAtlasChanged()) {
        return ok(undefined)
      }

      if (!geoDataResult.ok) {
        appStore.setFailed()
        return geoDataResult
      }
      appStore.setReady()

      // The stores hold the preset: a rendering failure leaves the application ready
      try {
        updateCartographer(preset.config.referenceScale)
      }
      catch (error) {
        return err({ code: 'PRESET_APPLICATION_FAILED', presetId, reason: failureReason(error) })
      }

      return ok(undefined)
    }
    catch (error) {
      if (isAtlasChanged()) {
        return ok(undefined)
      }
      appStore.setFailed()
      return err({ code: 'PRESET_APPLICATION_FAILED', presetId, reason: failureReason(error) })
    }
  }

  function updateCartographer(referenceScale: number): void {
    const cartographer = geoDataStore.cartographer
    if (!cartographer) {
      return
    }

    const atlasConfig = atlasStore.currentAtlasConfig
    if (!atlasConfig || !hasCustomComposite(atlasConfig, viewStore.viewMode)) {
      geoDataStore.triggerRender()
      return
    }

    cartographer.rebuildCompositeProjection({
      entryProvider: entriesStore.entryProvider,
      parameterProvider: parameterStore.parameterProvider,
      activeTerritoryProvider: viewStore.activeTerritoryProvider,
      referenceScale,
    })
    geoDataStore.triggerRender()
  }

  async function readConfigurationFile(file: File): Promise<Result<CompositeProjectionConfig, ImportError>> {
    const atlasConfig = atlasStore.currentAtlasConfig
    if (!atlasConfig || atlasConfig.id !== atlasStore.selectedAtlasId) {
      return err({ code: 'IMPORT_ATLAS_NOT_LOADED' })
    }

    const read = await CompositeImportService.importFromFile(file, {
      atlasConfig,
      canvasDimensions: projectionStore.canvasDimensions ?? DEFAULT_CANVAS_DIMENSIONS,
    })
    if (!read.ok) {
      return read
    }

    const compatibility = checkAtlasCompatibility(read.value, atlasConfig.id)
    return compatibility.ok ? read : compatibility
  }

  async function importConfiguration(config: CompositeProjectionConfig): Promise<Result<void, ImportError>> {
    const currentAtlasId = atlasStore.selectedAtlasId
    const isAtlasChanged = () => atlasStore.selectedAtlasId !== currentAtlasId

    try {
      parameterStore.clearAll()
      viewStore.viewMode = 'composite-custom'
      applyCompositionState(compositionStateFromConfig(config))

      const geoDataResult = await ensureAtlasDataLoaded(viewStore.territoryMode)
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
  // A territory checked again keeps its entry
  function addTerritoryToComposite(territoryCode: TerritoryCode): void {
    const proposal = presetDefaults.proposal
    if (proposal && !(territoryCode in presetDefaults.presetParameters)) {
      addToProposal(territoryCode, proposal)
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

  // The proposal of the checked territories becomes the reference of the reset; the global parameters stay.
  // The main map of the entries stays the main map, unless the options give another one, or null for none
  function startProposal(territoryCodes: TerritoryCode[], { mainMap, ...options }: StartProposalOptions): void {
    const canvas = projectionStore.canvasDimensions ?? DEFAULT_CANVAS_DIMENSIONS
    const { state, reasons } = proposeComposition(territoryCodes.map(code => proposedTerritory(code, mainMap)), { ...options, canvas }, atlasStore.territoryCodes)
    for (const code of new Set([...atlasStore.territoryCodes, ...territoryCodes])) {
      parameterStore.clearAllTerritoryOverrides(code as TerritoryCode)
    }
    applyCompositionState(state, { proposal: { codes: state.activeTerritories, additions: [], ...options, reasons } })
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

  // A territory checked during a proposal, fitted at the current reference scale: the first free cell avoids the rectangle of each active territory and of each territory of the reference
  function addToProposal(territoryCode: TerritoryCode, proposal: CompositionProposal): void {
    const { parameters, reason } = proposeInFreeCell(territoryCode, proposal.codes.length, proposal.arrangement)
    parameterStore.clearAllTerritoryOverrides(territoryCode)
    parameterStore.setTerritoryParameters(territoryCode, parameters)
    presetDefaults.addToProposal(territoryCode, parameters, reason)
  }

  // The projection of a territory fitted at the current reference scale in the first cell that avoids the rectangle of each active territory and of each territory of the reference
  function proposeInFreeCell(territoryCode: TerritoryCode, composedCount: number, arrangement: CompositionProposal['arrangement']) {
    const canvas = projectionStore.canvasDimensions ?? DEFAULT_CANVAS_DIMENSIONS
    const referenceScale = projectionStore.referenceScale ?? presetDefaults.referenceCanvas().referenceScale
    // A code without frame and without shape, such as a code of an imported file that the atlas does not declare, occupies nothing
    const rectOf = (code: TerritoryCode, parameters: ProjectionParameters) => {
      const framed = frameRect(parameters, canvas)
      return framed ? [framed] : hasShape(code) ? [territoryRect(proposedTerritory(code).geometry, parameters, { canvas, referenceScale })] : []
    }
    const occupied = [
      ...[...viewStore.activeTerritoryCodes].flatMap(code => rectOf(code, parameterStore.getTerritoryParameters(code))),
      ...Object.entries(presetDefaults.presetParameters).flatMap(([code, parameters]) => rectOf(code as TerritoryCode, parameters)),
    ]
    const cell = freeCell(occupied, composedCount, { arrangement, canvas })
    return proposeAddition(proposedTerritory(territoryCode), cell, { canvas, referenceScale })
  }

  function zoneName(code: TerritoryCode): CompositionEntry['name'] {
    const number = zoneNumber(code)
    const nameIn = (locale: SupportedLocale) => i18n.global.t('zones.defaultName', { n: number }, { locale })
    return { en: nameIn('en'), ...Object.fromEntries((Object.keys(SUPPORTED_LOCALES) as SupportedLocale[]).map(locale => [locale, nameIn(locale)])) }
  }

  // A zone traced on the world enters the zones at the head of the entries, before the first one that it precedes. The free world composes
  // its zones again while the composition follows its proposal; else the zone goes in the first free cell, during a proposal as an addition,
  // outside one as its own reference
  function addZone(bounds: GeoBounds): TerritoryCode {
    if (isInitializing.value) {
      throw new Error('No zone is traced during the initialization of an atlas')
    }
    const code = nextZoneCode(entriesStore.entries)
    entriesStore.addEntry({ code, name: zoneName(code), bounds: normalizeBox(bounds) }, atlasStore.territoryCodes)
    const proposal = presetDefaults.proposal
    const hadZone = entriesStore.zoneCodes.length > 1
    if (isFreeWorld(atlasStore.selectedAtlasId, viewStore.viewMode) && (proposal ? !differsFromReference.value : !hadZone)) {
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
      const { parameters } = proposeInFreeCell(code, viewStore.activeTerritoryCodes.size, ARRANGEMENTS[0])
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

  function resetTerritory(operation: TerritoryResetOperation): void {
    parameterStore.clearAllTerritoryOverrides(operation.territoryCode)
    parameterStore.setTerritoryParameters(operation.territoryCode, operation.parameters)
  }

  function resetCanvas(): void {
    const canvas = presetDefaults.referenceCanvas()
    projectionStore.referenceScale = canvas.referenceScale
    projectionStore.canvasDimensions = { ...canvas.dimensions }
  }

  // The applied state is the reference of the reset, with the proposal it comes from, null for a preset or a file.
  // The zones of a layout of the registry come back with a link, unlike the zones of a file or of a proposal
  function applyCompositionState(state: CompositionState, { proposal = null, fromLayout = false }: { proposal?: CompositionProposal | null, fromLayout?: boolean } = {}): void {
    if (state.canvas) {
      projectionStore.referenceScale = state.canvas.referenceScale
      projectionStore.canvasDimensions = state.canvas.dimensions
    }
    presetDefaults.storePresetCanvas(state.canvas)

    viewStore.setActiveTerritories(state.activeTerritories)
    entriesStore.setEntries(state.entries, { fromLayout })

    for (const [code, parameters] of Object.entries(state.territoryParameters)) {
      parameterStore.setTerritoryParameters(code as TerritoryCode, parameters)
    }

    if (viewStore.viewMode === 'composite-custom') {
      presetDefaults.storePresetDefaults(state.territoryParameters)
    }
    presetDefaults.storeProposal(proposal)
  }

  function familyOf(projectionId: string | null | undefined): ProjectionFamilyType {
    return projectionRegistry.get(projectionId ?? '')?.family ?? 'MISCELLANEOUS'
  }

  // The projection, the rotation and the parallels of a link
  function applySharedLinkView(link: SharedLink): void {
    const isProposed = viewStore.projectionGroups.some(group => group.options?.some(option => option.value === link.projection))
    if (link.projection && isProposed) {
      projectionStore.setSelectedProjection(link.projection)
    }

    const selectedProjection = projectionStore.selectedProjection
    if (link.rotate && parameterRegistry.validate('rotate', link.rotate, familyOf(selectedProjection)).ok) {
      const [longitude, latitude, gamma] = link.rotate
      projectionStore.setCustomRotate({ longitude, latitude, gamma })
    }
    // Checked as conic, since the parallels apply as soon as a conic projection is selected
    if (link.parallels && parameterRegistry.validate('parallels', link.parallels, 'CONIC').ok) {
      parameterStore.setGlobalParameter('parallels', link.parallels)
    }
  }

  // The scale and the position of each territory of a link
  function applySharedLinkTerritories(link: SharedLink): void {
    const selectedProjection = projectionStore.selectedProjection
    const linkedCodes = new Set<string>([...atlasStore.territoryCodes, ...entriesStore.layoutZoneCodes])
    for (const [territory, { scale, translation }] of link.territories) {
      if (!linkedCodes.has(territory)) {
        continue
      }

      const code = territory as TerritoryCode
      const family = familyOf(parameterStore.getTerritoryProjection(code) ?? selectedProjection)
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

  async function preloadAtlasData(territoryMode: string): Promise<Result<void, GeoDataError>> {
    debug('Preloading all atlas data types')
    return geoDataStore.loadAllAtlasData(territoryMode)
  }

  async function ensureAtlasDataLoaded(territoryMode: string): Promise<Result<void, GeoDataError>> {
    const hasTerritoryData = geoDataStore.territoriesData.length > 0
    const hasUnifiedData = geoDataStore.rawUnifiedData !== null

    if (hasTerritoryData && hasUnifiedData) {
      debug('Atlas data already loaded, skipping preload')
      return ok(undefined)
    }

    debug('Atlas data not fully loaded, preloading...')
    return preloadAtlasData(territoryMode)
  }

  async function selectViewMode(viewMode: ViewMode): Promise<void> {
    if (viewMode === viewStore.viewMode) {
      return
    }

    viewStore.viewMode = viewMode
    viewStore.clearViewPreset()

    parameterStore.clearGlobalParameters()
    parameterStore.setAtlasParameters({})
    presetDefaults.storeGlobalParameters(null)

    if (viewMode !== 'composite-custom') {
      presetDefaults.clearAll()
      entriesStore.clear()
    }

    await viewStore.loadAvailableViewPresets()

    if (viewMode === 'composite-custom') {
      await initializeAtlas({ preserveViewMode: true })
    }
    else {
      await viewStore.autoLoadFirstPreset(`view mode changed to ${viewMode}`)
    }
  }

  async function selectAtlas(atlasId: AtlasId): Promise<void> {
    const previousAtlasId = atlasStore.selectedAtlasId
    const previousViewMode = viewStore.viewMode
    // The atlas of the free world, chosen from the free world, opens in its default view
    if (atlasId === previousAtlasId && !isFreeWorld(previousAtlasId, previousViewMode)) {
      return
    }

    atlasStore.selectedAtlasId = atlasId
    const result = await initializeAtlas({ preserveViewMode: true })

    if (result.ok) {
      debug('Atlas changed: %s -> %s', previousAtlasId, atlasId)
      return
    }
    await restoreAtlas(previousAtlasId, previousViewMode, { code: 'ATLAS_SWITCH_FAILED', atlasId, cause: result.error })
  }

  // The free world, empty, in the custom composite view of the atlas world
  async function openFreeWorld(): Promise<void> {
    const previousAtlasId = atlasStore.selectedAtlasId
    const previousViewMode = viewStore.viewMode
    atlasStore.selectedAtlasId = FREE_WORLD_ATLAS_ID
    viewStore.viewMode = 'composite-custom'
    const result = await initializeAtlas({ preserveViewMode: true, freeWorld: true })

    if (result.ok) {
      debug('Free world opened from %s', previousAtlasId)
      return
    }
    await restoreAtlas(previousAtlasId, previousViewMode, { code: 'ATLAS_SWITCH_FAILED', atlasId: FREE_WORLD_ATLAS_ID, cause: result.error })
  }

  // After a failed change, the previous atlas in its previous view, the failed initialization having cleared its data
  async function restoreAtlas(atlasId: AtlasId, viewMode: ViewMode, failure: Parameters<typeof uiStore.showErrorToast>[0]): Promise<void> {
    debug('Atlas change failed: %O', failure)
    atlasStore.selectedAtlasId = atlasId
    viewStore.viewMode = viewMode
    uiStore.showErrorToast(failure, 5000)
    const restored = await initializeAtlas({ preserveViewMode: true, freeWorld: isFreeWorld(atlasId, viewMode) })
    if (!restored.ok) {
      debug('Atlas restore failed: %O', restored.error)
    }
  }

  return {
    isInitializing,
    zoneTracingDisabled,
    listedCodes,
    differsFromReference,
    startMapView,
    initializeAtlas,
    loadPreset,
    readConfigurationFile,
    importConfiguration,
    resetTransforms,
    resetTerritoryToDefaults,
    addTerritoryToComposite,
    removeTerritoryFromComposite,
    addZone,
    removeZone,
    renameZone,
    startProposal,
    recomposeProposal,
    resetCanvas,
    selectAtlas,
    openFreeWorld,
    selectViewMode,
  }
})
