import type { Ref } from 'vue'
import type { PresetId } from '@/types/branded'
import { computed } from 'vue'
import { usePresetPreviewSource } from '@/composables/usePresetPreviewSource'

// What the page of an atlas shows of a preset
export function useAtlasPage(presetId: Ref<PresetId | undefined>) {
  const { source, scene, isLoading, error } = usePresetPreviewSource(presetId)

  // The file of another library that the layout comes from, such as d3-composite-projections/conicConformalEurope.js
  const layoutSource = computed(() => {
    const layout = source.value?.config.metadata?.source
    return typeof layout === 'string' ? layout : undefined
  })

  return { scene, layoutSource, isLoading, error }
}
