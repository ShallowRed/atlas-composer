import type { ComputedRef, Ref } from 'vue'
import type { CompositePreviewScene, GlobeFootprintScene } from '@/core/frames'
import type { AtlasConfigError, GeoDataError, JsonFileError, PresetError } from '@/core/types/errors'
import type { PresetPreviewSource } from '@/stores/examples'
import type { PresetId } from '@/types/branded'
import { computed, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useLocalizedName } from '@/composables/useLocalizedName'
import { projectionRegistry } from '@/core/projections/registry'
import { renderCompositePreview } from '@/services/rendering/composite-preview'
import { renderGlobeFootprint } from '@/services/rendering/globe-footprint'
import { useExamplesStore } from '@/stores/examples'
import { useGeoDataStore } from '@/stores/geoData'

export type AtlasPreviewMode = 'composite' | 'footprint'

type PreviewError = PresetError | AtlasConfigError | JsonFileError | GeoDataError

export function useAtlasPreview(presetId: Ref<PresetId | undefined>, mode: Ref<AtlasPreviewMode>) {
  const { t } = useI18n()
  const { localize } = useLocalizedName()
  const examplesStore = useExamplesStore()
  const geoDataStore = useGeoDataStore()

  const previewSource = shallowRef<PresetPreviewSource | null>(null)
  const compositeLoading = ref(false)
  const compositeError = ref<PresetError | AtlasConfigError | GeoDataError | null>(null)

  const worldCountries = shallowRef<GeoJSON.FeatureCollection | null>(null)
  const footprintLoading = ref(false)
  const footprintError = ref<AtlasConfigError | JsonFileError | GeoDataError | null>(null)

  let presetRequest = 0

  watch(presetId, async (id) => {
    const request = ++presetRequest
    if (!id) {
      previewSource.value = null
      compositeError.value = null
      compositeLoading.value = false
      return
    }

    compositeLoading.value = true
    compositeError.value = null
    const result = await examplesStore.loadPresetPreview(id)
    if (request !== presetRequest) {
      return
    }
    compositeLoading.value = false
    if (result.ok) {
      previewSource.value = result.value
    }
    else {
      previewSource.value = null
      compositeError.value = result.error
    }
  }, { immediate: true })

  async function ensureWorldCountries() {
    if (worldCountries.value || footprintLoading.value) {
      return
    }
    footprintLoading.value = true
    footprintError.value = null
    const result = await geoDataStore.worldCountries()
    footprintLoading.value = false
    if (result.ok) {
      worldCountries.value = result.value
    }
    else {
      footprintError.value = result.error
    }
  }

  watch(mode, (currentMode) => {
    if (currentMode === 'footprint' && !worldCountries.value) {
      void ensureWorldCountries()
    }
  }, { immediate: true })

  function retryFootprint() {
    void ensureWorldCountries()
  }

  const localizedLabels = computed(() => {
    const map = new Map<string, string>()
    for (const [code, name] of previewSource.value?.territoryNames ?? []) {
      map.set(code, localize(name))
    }
    return map
  })

  const projectionLabels = computed(() => {
    const map = new Map<string, string>()
    for (const territory of previewSource.value?.config.territories ?? []) {
      const id = territory.projection.id
      if (!map.has(id)) {
        const nameKey = projectionRegistry.get(id)?.name
        map.set(id, nameKey ? t(nameKey) : id)
      }
    }
    return map
  })

  const compositeScene: ComputedRef<CompositePreviewScene | null> = computed(() =>
    previewSource.value
      ? renderCompositePreview(previewSource.value.config, previewSource.value.territories, localizedLabels.value, projectionLabels.value)
      : null,
  )

  const footprintScene: ComputedRef<GlobeFootprintScene | null> = computed(() =>
    previewSource.value && worldCountries.value
      ? renderGlobeFootprint(previewSource.value.config, worldCountries.value, localizedLabels.value)
      : null,
  )

  const isLoading = computed(() =>
    mode.value === 'footprint' ? (compositeLoading.value || footprintLoading.value) : compositeLoading.value,
  )

  const error = computed<PreviewError | null>(() =>
    mode.value === 'footprint' ? (compositeError.value ?? footprintError.value) : compositeError.value,
  )

  const canRetryFootprint = computed(() =>
    mode.value === 'footprint' && compositeError.value === null && footprintError.value !== null,
  )

  return {
    compositeScene,
    footprintScene,
    isLoading,
    error,
    canRetryFootprint,
    retryFootprint,
  }
}
