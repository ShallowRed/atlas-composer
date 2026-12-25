import type { AtlasPreviewMode } from '@/composables/useAtlasPreview'
import type { AtlasConfigError, GeoDataError, JsonFileError, PresetError } from '@/core/types/errors'
import type { Result } from '@/core/types/result'
import type { PresetPreviewSource } from '@/stores/examples'
import type { PresetId } from '@/types/branded'
import { flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { readAtlasContours, readCompositeSources, withSetup } from '@/__tests__/test-utils'
import { useAtlasPreview } from '@/composables/useAtlasPreview'
import { err, ok } from '@/core/types/result'
import { useExamplesStore } from '@/stores/examples'
import { useGeoDataStore } from '@/stores/geoData'
import { createPresetId } from '@/types/branded'

function previewSourceFor(presetId: string): PresetPreviewSource {
  const source = readCompositeSources().find(candidate => candidate.presetId === presetId)!
  return {
    config: structuredClone(source.config),
    territories: readAtlasContours(source.atlasId),
    territoryNames: new Map(source.config.territories.map(({ code, name }) => [code, name ?? code])),
  }
}

describe('useAtlasPreview', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('loads worldCountries lazily on first switch to footprint, keeps composite intact on world error, and recovers via retryFootprint', async () => {
    const examplesStore = useExamplesStore()
    const geoDataStore = useGeoDataStore()
    vi.spyOn(examplesStore, 'loadPresetPreview').mockResolvedValue(ok(previewSourceFor('fiji-adjusted')))
    const worldCountriesSpy = vi.spyOn(geoDataStore, 'worldCountries')
      .mockResolvedValueOnce(err({ code: 'JSON_FILE_NOT_FOUND', path: '/data/world-territories-50m.json' } as JsonFileError))
      .mockResolvedValueOnce(ok(readAtlasContours('world')))

    const presetId = ref<PresetId | undefined>(createPresetId('fiji-adjusted'))
    const mode = ref<AtlasPreviewMode>('composite')
    const preview = withSetup(() => useAtlasPreview(presetId, mode))
    await flushPromises()

    expect(preview.compositeScene.value?.frames.length).toBeGreaterThan(0)
    expect(preview.footprintScene.value).toBeNull()
    expect(worldCountriesSpy).not.toHaveBeenCalled()

    mode.value = 'footprint'
    await flushPromises()
    expect(worldCountriesSpy).toHaveBeenCalledTimes(1)
    // Without a rule: the globe keeps de facto control, whatever the composition of the editor
    expect(worldCountriesSpy).toHaveBeenCalledWith()
    expect(preview.error.value).not.toBeNull()
    expect(preview.canRetryFootprint.value).toBe(true)

    // Switching back to composite keeps the already-loaded composite preview available with no error
    mode.value = 'composite'
    await flushPromises()
    expect(preview.error.value).toBeNull()
    expect(preview.canRetryFootprint.value).toBe(false)
    expect(preview.compositeScene.value?.frames.length).toBeGreaterThan(0)

    mode.value = 'footprint'
    await flushPromises()
    expect(worldCountriesSpy).toHaveBeenCalledTimes(2)
    expect(preview.error.value).toBeNull()
    expect(preview.footprintScene.value?.boxes).toHaveLength(3)
  })

  it('allows explicit retryFootprint while staying in footprint mode', async () => {
    const examplesStore = useExamplesStore()
    const geoDataStore = useGeoDataStore()
    vi.spyOn(examplesStore, 'loadPresetPreview').mockResolvedValue(ok(previewSourceFor('fiji-adjusted')))
    const worldCountriesSpy = vi.spyOn(geoDataStore, 'worldCountries')
      .mockResolvedValueOnce(err({ code: 'JSON_FILE_NOT_FOUND', path: '/data/world-territories-50m.json' } as JsonFileError))
      .mockResolvedValueOnce(ok(readAtlasContours('world')))

    const presetId = ref<PresetId | undefined>(createPresetId('fiji-adjusted'))
    const mode = ref<AtlasPreviewMode>('footprint')
    const preview = withSetup(() => useAtlasPreview(presetId, mode))
    await flushPromises()

    expect(preview.canRetryFootprint.value).toBe(true)
    preview.retryFootprint()
    await flushPromises()

    expect(worldCountriesSpy).toHaveBeenCalledTimes(2)
    expect(preview.canRetryFootprint.value).toBe(false)
    expect(preview.footprintScene.value?.boxes).toHaveLength(3)
  })

  it('ignores a stale preset response when a newer preset answers first', async () => {
    const examplesStore = useExamplesStore()
    const resolvers = new Map<string, (result: Result<PresetPreviewSource, PresetError | AtlasConfigError | GeoDataError>) => void>()
    vi.spyOn(examplesStore, 'loadPresetPreview').mockImplementation(id => new Promise((resolve) => {
      resolvers.set(id, resolve)
    }))

    const presetId = ref<PresetId | undefined>(createPresetId('fiji-adjusted'))
    const mode = ref<AtlasPreviewMode>('composite')
    const preview = withSetup(() => useAtlasPreview(presetId, mode))
    presetId.value = createPresetId('portugal-adjusted')
    await flushPromises()

    resolvers.get('portugal-adjusted')!(ok(previewSourceFor('portugal-adjusted')))
    await flushPromises()
    resolvers.get('fiji-adjusted')!(ok(previewSourceFor('fiji-adjusted')))
    await flushPromises()

    expect(preview.compositeScene.value?.frames.flatMap(frame => frame.codes)).toContain('PT-CONT')
    expect(preview.compositeScene.value?.frames.flatMap(frame => frame.codes)).not.toContain('FJ-MAIN')
    expect(preview.isLoading.value).toBe(false)
  })
})
