import type { Topology } from 'topojson-specification'
import type { ExampleMapSource } from '@/stores/examples'
import { readFileSync } from 'node:fs'
import { flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { readAtlasContours, readCompositeSources, withSetup } from '@/__tests__/test-utils'
import { useExampleMap } from '@/composables/useExampleMap'
import { EXAMPLES } from '@/core/examples'
import { err, ok } from '@/core/types/result'
import { useExamplesStore } from '@/stores/examples'
import { createPresetId } from '@/types/branded'

const FRANCE = EXAMPLES.find(example => example.id === 'france-density')!
const FRANCE_TOPOLOGY = JSON.parse(readFileSync(`src/public/${FRANCE.dataPath}`, 'utf8')) as Topology
const FRANCE_CONTOURS = readAtlasContours('france')
const COMPOSITE_SOURCES = readCompositeSources()

function mapSource(presetId: string): ExampleMapSource {
  const config = COMPOSITE_SOURCES.find(source => source.presetId === presetId)!.config
  return {
    config,
    topology: FRANCE_TOPOLOGY,
    territories: FRANCE_CONTOURS,
    territoryNames: new Map([['FR-MET', { en: 'Metropolitan France', fr: 'France métropolitaine' }]]),
  }
}

describe('useExampleMap', () => {
  it('keeps the previous map rendered while switching presets and ignores stale out-of-order responses', async () => {
    setActivePinia(createPinia())
    const store = useExamplesStore()
    const resolvers = new Map<string, (result: ReturnType<typeof ok<ExampleMapSource>>) => void>()
    vi.spyOn(store, 'loadExampleMap').mockImplementation((_example, id) => new Promise((resolve) => {
      resolvers.set(id!, resolve)
    }))

    const presetId = ref(createPresetId('france-standard'))
    const { map, territoryNames, isLoading, error } = withSetup(() => useExampleMap(FRANCE, presetId))

    expect(isLoading.value).toBe(true)
    expect(map.value).toBeNull()

    resolvers.get('france-standard')!(ok(mapSource('france-standard')))
    await flushPromises()

    expect(isLoading.value).toBe(false)
    expect(error.value).toBeNull()
    expect(map.value?.frames).toHaveLength(6)
    expect(territoryNames.value.has('FR-MET')).toBe(true)

    presetId.value = createPresetId('france-proportional')
    await flushPromises()
    expect(isLoading.value).toBe(true)
    expect(map.value?.frames).toHaveLength(6)

    presetId.value = createPresetId('france-pseudo-d3cp')
    await flushPromises()

    resolvers.get('france-pseudo-d3cp')!(ok(mapSource('france-pseudo-d3cp')))
    await flushPromises()
    const pseudoFrameCount = map.value?.frames.length

    resolvers.get('france-proportional')!(ok(mapSource('france-proportional')))
    await flushPromises()

    expect(isLoading.value).toBe(false)
    expect(map.value?.frames).toHaveLength(pseudoFrameCount!)
    expect(map.value?.frames.map(frame => frame.code)).not.toContain('FR-MF')
  })

  it('clears the previous map and exposes error when a preset switch fails', async () => {
    setActivePinia(createPinia())
    const store = useExamplesStore()
    const loadSpy = vi.spyOn(store, 'loadExampleMap')
      .mockResolvedValueOnce(ok(mapSource('france-standard')))
      .mockResolvedValueOnce(err({ code: 'JSON_FILE_NOT_FOUND', path: 'presets/france-proportional.json' }))

    const presetId = ref(createPresetId('france-standard'))
    const { map, error, isLoading } = withSetup(() => useExampleMap(FRANCE, presetId))
    await flushPromises()
    expect(map.value?.frames).toHaveLength(6)

    presetId.value = createPresetId('france-proportional')
    await flushPromises()

    expect(loadSpy).toHaveBeenCalledTimes(2)
    expect(isLoading.value).toBe(false)
    expect(map.value).toBeNull()
    expect(error.value).toEqual({ code: 'JSON_FILE_NOT_FOUND', path: 'presets/france-proportional.json' })
  })
})
