import type { AtlasId } from '@/types/branded'
import { readFileSync } from 'node:fs'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { topology } from 'topojson-server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import { startApplication } from '@/__tests__/composite-utils'
import { readAtlasContours } from '@/__tests__/test-utils'
import { findPresetById } from '@/core/atlases/registry'
import { compositionStateFromConfig } from '@/core/presets/composition-state'
import { parseSharedLink } from '@/core/view'
import i18n from '@/i18n'
import { useCompositionStore } from '@/stores/composition'
import { usePresetDefaultsStore } from '@/stores/presetDefaults'
import { createPresetId } from '@/types/branded'
import AtlasesView from '@/views/AtlasesView.vue'

// A former identifier to try
vi.mock('#configs/atlas-registry.json', async (importOriginal) => {
  const { default: registry } = structuredClone(await importOriginal<{ default: { atlases: { presets: { id: string, formerIds?: string[] }[] }[] } }>())
  registry.atlases.flatMap(({ presets }) => presets).find(({ id }) => id === 'france-standard')!.formerIds = ['france-former']
  return { default: registry }
})

const FRANCE = 'france' as AtlasId
const FORMER = createPresetId('france-former')
const CURRENT = 'france-standard'
const PUBLISHED_IDS: Record<string, string> = JSON.parse(readFileSync('packages/preset-library/__tests__/fixtures/published-ids.json', 'utf8'))

describe('identifiers of the presets', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it.each(Object.entries(PUBLISHED_IDS))('opens %s, an identifier already published, as %s', (published, current) => {
    expect(findPresetById(createPresetId(published))?.preset.id).toBe(current)
  })

  it('opens a shared link and a saved composition by a former identifier, as the current preset', () => {
    const file = JSON.parse(readFileSync('configs/presets/france/france-standard.json', 'utf8'))

    expect(parseSharedLink({ atlas: 'france', preset: FORMER }).preset).toBe(CURRENT)
    expect(parseSharedLink({ preset: FORMER })).toMatchObject({ atlas: 'france', preset: CURRENT })
    expect(compositionStateFromConfig({ ...file, editor: { presetId: FORMER } }, { resume: true }).presetId).toBe(CURRENT)
  })

  it('keeps the current identifier in the editor when a preset opens by a former one', async () => {
    await startApplication(FRANCE)
    const compositionStore = useCompositionStore()

    await compositionStore.initializeAtlas({ sharedLink: { atlas: FRANCE, preset: FORMER, territories: new Map() } })
    expect(usePresetDefaultsStore().presetId).toBe(CURRENT)

    await compositionStore.loadPreset({ presetId: createPresetId('france-proportional') })
    await compositionStore.loadPreset({ presetId: FORMER })
    expect(usePresetDefaultsStore().presetId).toBe(CURRENT)
  })

  it('shows on the atlas page the preset that a former identifier names', async () => {
    vi.stubGlobal('fetch', async (url: string) => {
      const atlasId = /\/([a-z-]+)-territories-(?:10m|50m)\.json$/.exec(url)?.[1]
      return new Response(atlasId ? JSON.stringify(topology({ territories: readAtlasContours(atlasId) })) : readFileSync(`.${url}`, 'utf8'))
    })
    const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/', component: { render: () => null } }, { path: '/atlas', component: AtlasesView }] })
    await router.push(`/atlas?atlas=france&preset=${FORMER}`)
    const wrapper = mount(AtlasesView, { global: { plugins: [createPinia(), i18n, router] } })
    await flushPromises()

    expect(wrapper.find('a.btn-primary').attributes('href')).toBe(`/?atlas=france&preset=${CURRENT}`)
  })
})
