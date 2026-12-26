import type { MaybeRefOrGetter } from 'vue'
import type { AtlasExplanations } from '#types'
import type { JsonFileError } from '@/core/types/errors'
import type { AtlasId } from '@/types/branded'
import { shallowRef, toValue, watch } from 'vue'
import { useExamplesStore } from '@/stores/examples'

// The sourced statements on the territories of an atlas, none for most atlases
export function useExplanations(atlasId: MaybeRefOrGetter<AtlasId>) {
  const { loadExplanations } = useExamplesStore()

  const explanations = shallowRef<AtlasExplanations['explanations']>([])
  const error = shallowRef<JsonFileError | null>(null)

  watch(() => toValue(atlasId), async (id) => {
    explanations.value = []
    error.value = null
    const result = await loadExplanations(id)
    if (id !== toValue(atlasId)) {
      return
    }
    if (result.ok) {
      explanations.value = result.value
    }
    else {
      error.value = result.error
    }
  }, { immediate: true })

  return { explanations, error }
}
