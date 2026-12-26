import type { AtlasExplanations } from '#types'
import type { Result } from '@/core/types/result'
import { flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { expect, it } from 'vitest'
import { ref } from 'vue'
import { withSetup } from '@/__tests__/test-utils'
import { useExplanations } from '@/composables/useExplanations'
import { ok } from '@/core/types/result'
import { useExamplesStore } from '@/stores/examples'
import { createAtlasId } from '@/types/branded'

type Loaded = Result<AtlasExplanations['explanations'], never>

it('keeps the statements of the current atlas when those of the previous one load later', async () => {
  setActivePinia(createPinia())
  const loads = new Map<string, (loaded: Loaded) => void>()
  useExamplesStore().loadExplanations = atlasId => new Promise(resolve => loads.set(atlasId, resolve))
  const statement = (en: string) => [{ text: { en, fr: en }, sources: [] }]

  const atlasId = ref(createAtlasId('france'))
  const { explanations } = withSetup(() => useExplanations(atlasId))
  atlasId.value = createAtlasId('japan')
  await flushPromises()
  loads.get('japan')!(ok(statement('Japan')))
  loads.get('france')!(ok(statement('France')))
  await flushPromises()

  expect(explanations.value.map(({ text }) => text.en)).toEqual(['Japan'])
})
