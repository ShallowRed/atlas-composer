import type { Ref } from 'vue'
import type { I18nValue } from '#types'
import type { ExampleDefinition } from '@/core/examples'
import type { AtlasConfigError, GeoDataError, PresetError } from '@/core/types/errors'
import type { ExampleMapSource } from '@/stores/examples'
import type { PresetId } from '@/types/branded'
import { computed, ref, shallowRef, watch } from 'vue'
import { renderExampleMap } from '@/services/rendering/example-map'
import { useExamplesStore } from '@/stores/examples'

type ExampleMapError = PresetError | AtlasConfigError | GeoDataError

export function useExampleMap(example: ExampleDefinition, presetId: Ref<PresetId> = ref(example.presetId)) {
  const examplesStore = useExamplesStore()
  const source = shallowRef<ExampleMapSource | null>(null)
  const error = ref<ExampleMapError | null>(null)
  const isLoading = ref(false)
  let request = 0

  watch(presetId, async (id) => {
    const current = ++request
    isLoading.value = true
    error.value = null
    const result = await examplesStore.loadExampleMap(example, id)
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

  const map = computed(() => source.value
    ? renderExampleMap(source.value.config, source.value.topology, example, source.value.territories)
    : null)
  const territoryNames = computed<Map<string, I18nValue>>(() => source.value?.territoryNames ?? new Map())

  return { map, territoryNames, error, isLoading }
}
