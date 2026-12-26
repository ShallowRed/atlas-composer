import type { ComputedRef, Ref } from 'vue'
import type { PresetPreviewError } from '@/composables/usePresetPreviewSource'
import type { GlobeFootprintScene } from '@/core/frames'
import type { JsonFileError } from '@/core/types/errors'
import type { PresetId } from '@/types/branded'
import { computed, watch } from 'vue'
import { usePresetPreviewSource } from '@/composables/usePresetPreviewSource'
import { useWorldCountries } from '@/composables/useWorldCountries'
import { renderGlobeFootprint } from '@/services/rendering/globe-footprint'

export type AtlasPreviewMode = 'composite' | 'footprint'

type PreviewError = PresetPreviewError | JsonFileError

export function useAtlasPreview(presetId: Ref<PresetId | undefined>, mode: Ref<AtlasPreviewMode>) {
  const {
    source: previewSource,
    scene: compositeScene,
    localizedLabels,
    isLoading: compositeLoading,
    error: compositeError,
  } = usePresetPreviewSource(presetId)

  const { world: worldCountries, isLoading: footprintLoading, error: footprintError, load: loadWorldCountries } = useWorldCountries()

  watch(mode, (currentMode) => {
    if (currentMode === 'footprint') {
      void loadWorldCountries()
    }
  }, { immediate: true })

  function retryFootprint() {
    void loadWorldCountries()
  }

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
