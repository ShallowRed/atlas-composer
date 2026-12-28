import type { AtlasConfigError, GeoDataError, PresetError } from '@/core/types/errors'
import type { Result } from '@/core/types/result'
import type { PresetPreviewSource } from '@/stores/examples'
import type { PresetId } from '@/types/branded'
import { flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { readAtlasContours, readCompositeSources, withSetup } from '@/__tests__/test-utils'
import { usePresetPreviewSource } from '@/composables/usePresetPreviewSource'
import { ok } from '@/core/types/result'
import { useExamplesStore } from '@/stores/examples'
import { createPresetId } from '@/types/branded'

function previewSourceFor(presetId: string): PresetPreviewSource {
  const source = readCompositeSources().find(candidate => candidate.presetId === presetId)!
  return {
    config: structuredClone(source.config),
    territories: readAtlasContours(source.atlasId),
    territoryNames: new Map(source.config.territories.map(({ code, name }) => [code, name ?? code])),
  }
}

it('ignores a stale preset response when a newer preset answers first', async () => {
  setActivePinia(createPinia())
  const examplesStore = useExamplesStore()
  const resolvers = new Map<string, (result: Result<PresetPreviewSource, PresetError | AtlasConfigError | GeoDataError>) => void>()
  vi.spyOn(examplesStore, 'loadPresetPreview').mockImplementation(id => new Promise((resolve) => {
    resolvers.set(id, resolve)
  }))

  const presetId = ref<PresetId | undefined>(createPresetId('fiji-adjusted'))
  const preview = withSetup(() => usePresetPreviewSource(presetId))
  presetId.value = createPresetId('portugal-adjusted')
  await flushPromises()

  resolvers.get('portugal-adjusted')!(ok(previewSourceFor('portugal-adjusted')))
  await flushPromises()
  resolvers.get('fiji-adjusted')!(ok(previewSourceFor('fiji-adjusted')))
  await flushPromises()

  expect(preview.scene.value?.frames.flatMap(frame => frame.codes)).toContain('PT-CONT')
  expect(preview.scene.value?.frames.flatMap(frame => frame.codes)).not.toContain('FJ-MAIN')
  expect(preview.isLoading.value).toBe(false)
})
