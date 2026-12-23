import type { PresetPreviewSource } from '@/stores/examples'
import { flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { readAtlasContours, readCompositeSources, withSetup } from '@/__tests__/test-utils'
import { useProjInspector } from '@/composables/useProjInspector'
import { err, ok } from '@/core/types/result'
import { useExamplesStore } from '@/stores/examples'
import { createPresetId } from '@/types/branded'

const COMPOSITE_SOURCES = readCompositeSources()

function previewSource(presetId: string): PresetPreviewSource {
  const source = COMPOSITE_SOURCES.find(candidate => candidate.presetId === presetId)!
  return {
    config: source.config,
    territories: readAtlasContours(source.atlasId),
    territoryNames: new Map(source.config.territories.map(territory => [territory.code, territory.name])),
  }
}

describe('useProjInspector', () => {
  it('selects the first territory, updates selection and resets on preset switch while ignoring stale responses', async () => {
    setActivePinia(createPinia())
    const store = useExamplesStore()
    const resolvers = new Map<string, (result: ReturnType<typeof ok<PresetPreviewSource>>) => void>()
    vi.spyOn(store, 'loadPresetPreview').mockImplementation(id => new Promise((resolve) => {
      resolvers.set(id, resolve)
    }))

    const presetId = ref(createPresetId('france-inhabited-equal'))
    const { inspection, selectedCode, selectedTerritory, selectTerritory, isLoading } = withSetup(() => useProjInspector(presetId))

    resolvers.get('france-inhabited-equal')!(ok(previewSource('france-inhabited-equal')))
    await flushPromises()

    expect(isLoading.value).toBe(false)
    expect(selectedCode.value).toBe('FR-MET')
    expect(selectedTerritory.value?.commands).not.toBeNull()

    selectTerritory('FR-BL')
    expect(selectedCode.value).toBe('FR-BL')
    expect(selectedTerritory.value?.code).toBe('FR-BL')

    presetId.value = createPresetId('japan-adjusted')
    await flushPromises()
    presetId.value = createPresetId('fiji-adjusted')
    await flushPromises()

    resolvers.get('fiji-adjusted')!(ok(previewSource('fiji-adjusted')))
    await flushPromises()
    resolvers.get('japan-adjusted')!(ok(previewSource('japan-adjusted')))
    await flushPromises()

    expect(isLoading.value).toBe(false)
    expect(inspection.value?.territories.map(t => t.code)).toContain('FJ-MAIN')
    expect(selectedCode.value).toBe('FJ-MAIN')
  })

  it('clears the previous inspection and exposes error when a preset switch fails', async () => {
    setActivePinia(createPinia())
    const store = useExamplesStore()
    vi.spyOn(store, 'loadPresetPreview')
      .mockResolvedValueOnce(ok(previewSource('france-departments-equal')))
      .mockResolvedValueOnce(err({ code: 'JSON_FILE_NOT_FOUND', path: 'presets/fiji-adjusted.json' }))

    const presetId = ref(createPresetId('france-departments-equal'))
    const { inspection, selectedCode, error, isLoading } = withSetup(() => useProjInspector(presetId))
    await flushPromises()
    expect(inspection.value).not.toBeNull()

    presetId.value = createPresetId('fiji-adjusted')
    await flushPromises()

    expect(isLoading.value).toBe(false)
    expect(inspection.value).toBeNull()
    expect(selectedCode.value).toBe('')
    expect(error.value).toEqual({ code: 'JSON_FILE_NOT_FOUND', path: 'presets/fiji-adjusted.json' })
  })
})
