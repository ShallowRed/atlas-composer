import type { ComputedRef, Ref } from 'vue'
import type { PresetPreviewError } from '@/composables/usePresetPreviewSource'
import type { CompositePreviewScene, GlobeFootprintScene } from '@/core/frames'
import type { AtlasConfigError, GeoDataError, JsonFileError } from '@/core/types/errors'
import type { PresetId } from '@/types/branded'
import { computed, ref, shallowRef, watch } from 'vue'
import { usePresetPreviewSource } from '@/composables/usePresetPreviewSource'
import { renderCompositePreview } from '@/services/rendering/composite-preview'
import { renderGlobeFootprint } from '@/services/rendering/globe-footprint'
import { useGeoDataStore } from '@/stores/geoData'

export type AtlasPreviewMode = 'composite' | 'footprint'

type PreviewError = PresetPreviewError | JsonFileError

export function useAtlasPreview(presetId: Ref<PresetId | undefined>, mode: Ref<AtlasPreviewMode>) {
  const geoDataStore = useGeoDataStore()
  const {
    source: previewSource,
    localizedLabels,
    projectionLabels,
    isLoading: compositeLoading,
    error: compositeError,
  } = usePresetPreviewSource(presetId)

  const worldCountries = shallowRef<GeoJSON.FeatureCollection | null>(null)
  const footprintLoading = ref(false)
  const footprintError = ref<AtlasConfigError | JsonFileError | GeoDataError | null>(null)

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
