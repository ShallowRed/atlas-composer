import type { Ref } from 'vue'
import type { AtlasConfigError, GeoDataError, PresetError } from '@/core/types/errors'
import type { PresetPreviewSource } from '@/stores/examples'
import type { PresetId } from '@/types/branded'
import { computed, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useLocalizedName } from '@/composables/useLocalizedName'
import { projectionRegistry } from '@/core/projections/registry'
import { renderCompositePreview } from '@/services/rendering/composite-preview'
import { useExamplesStore } from '@/stores/examples'

export type PresetPreviewError = PresetError | AtlasConfigError | GeoDataError

export function usePresetPreviewSource(presetId: Ref<PresetId | undefined>) {
  const { t } = useI18n()
  const { localize } = useLocalizedName()
  const examplesStore = useExamplesStore()

  const source = shallowRef<PresetPreviewSource | null>(null)
  const isLoading = ref(false)
  const error = ref<PresetPreviewError | null>(null)
  let request = 0

  watch(presetId, async (id) => {
    const current = ++request
    if (!id) {
      source.value = null
      error.value = null
      isLoading.value = false
      return
    }

    isLoading.value = true
    error.value = null
    const result = await examplesStore.loadPresetPreview(id)
    if (current !== request) {
      return
    }
    isLoading.value = false
    if (result.ok) {
      source.value = result.value
    }
    else {
      source.value = null
      error.value = result.error
    }
  }, { immediate: true })

  const localizedLabels = computed(() => {
    const map = new Map<string, string>()
    for (const [code, name] of source.value?.territoryNames ?? []) {
      map.set(code, localize(name))
    }
    return map
  })

  const projectionLabels = computed(() => {
    const map = new Map<string, string>()
    for (const territory of source.value?.config.territories ?? []) {
      const id = territory.projection.id
      if (!map.has(id)) {
        const nameKey = projectionRegistry.get(id)?.name
        map.set(id, nameKey ? t(nameKey) : id)
      }
    }
    return map
  })

  const scene = computed(() => source.value
    ? renderCompositePreview(source.value.config, source.value.territories, localizedLabels.value, projectionLabels.value)
    : null)

  return {
    source,
    scene,
    localizedLabels,
    projectionLabels,
    isLoading,
    error,
  }
}
