import { computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import { useTerritoryData } from '@/composables/useTerritoryData'
import { useDepartmentsStore } from '@/stores/departments'
import { useGeoDataStore } from '@/stores/geoData'
import { useParameterStore } from '@/stores/parameters'
import { useProjectionStore } from '@/stores/projection'
import { useUIStore } from '@/stores/ui'
import { useViewStore } from '@/stores/view'
import { logger } from '@/utils/logger'

const debug = logger.vue.composable

interface MapWatcherCallbacks {
  onCanvasDimensionsChange: () => Promise<void>
  onReferenceScaleChange: () => Promise<void>
  onDependenciesChange: () => Promise<void>
  onBasemapChange: () => void
  onOverlaysChange: () => void
}

export function useMapWatchers(callbacks: MapWatcherCallbacks) {
  const departmentsStore = useDepartmentsStore()
  const geoDataStore = useGeoDataStore()
  const parameterStore = useParameterStore()
  const projectionStore = useProjectionStore()
  const uiStore = useUIStore()
  const viewStore = useViewStore()
  const { locale } = useI18n()
  const { territories } = useTerritoryData()

  // A zone takes another name without a render of the map
  const labelNames = computed(() => uiStore.showFrameLabels ? territories.value.map(({ name }) => name).join('\n') : null)

  const stopWatchingCanvasDimensions = watch(
    () => projectionStore.canvasDimensions,
    async () => {
      debug('Canvas dimensions changed, calling onCanvasDimensionsChange')
      if (geoDataStore.cartographer) {
        await callbacks.onCanvasDimensionsChange()
      }
    },
    { deep: true },
  )

  const stopWatchingReferenceScale = watch(
    () => projectionStore.referenceScale,
    async (newScale) => {
      debug('Reference scale changed, calling onReferenceScaleChange')
      if (geoDataStore.cartographer && newScale !== undefined) {
        geoDataStore.cartographer.updateReferenceScale(newScale)
        await callbacks.onReferenceScaleChange()
      }
    },
  )

  const stopWatchingRenderKey = watch(
    () => geoDataStore.renderKey,
    async (newKey, oldKey) => {
      debug('renderKey changed: %s → %s, triggering re-render', oldKey, newKey)
      await callbacks.onDependenciesChange()
    },
  )

  const stopWatchingDependencies = watch(
    () => ({
      fillTerritories: uiStore.fillTerritories,
      territoryParametersVersion: parameterStore.territoryParametersVersion,
      filteredTerritoriesCount: geoDataStore.filteredTerritories.length,
      activeTerritoryCodes: viewStore.activeTerritoryCodes,
      locale: locale.value,
    }),
    async () => {
      await callbacks.onDependenciesChange()
    },
    { deep: true, flush: 'post' },
  )

  // Borders, limits, departments, labels and graticule redraw in place without re-rendering territories or basemap tiles
  const stopWatchingOverlays = watch(
    () => [uiStore.showGraticule, uiStore.showCompositionBorders, uiStore.showMapLimits, departmentsStore.drawn, labelNames.value] as const,
    () => {
      callbacks.onOverlaysChange()
    },
    { flush: 'post' },
  )

  // Another basemap redraws the basemap only; when the territories gain or lose their fill, the render above draws the map again
  const stopWatchingBasemap = watch(
    () => [uiStore.basemap, uiStore.fillTerritories] as const,
    ([, fill], [, previousFill]) => {
      if (fill === previousFill) {
        callbacks.onBasemapChange()
      }
    },
    { flush: 'post' },
  )

  const cleanup = () => {
    stopWatchingCanvasDimensions()
    stopWatchingReferenceScale()
    stopWatchingRenderKey()
    stopWatchingDependencies()
    stopWatchingOverlays()
    stopWatchingBasemap()
  }

  return {
    cleanup,
  }
}
