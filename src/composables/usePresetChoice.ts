import type { Ref } from 'vue'
import type { LocationQueryRaw } from 'vue-router'
import type { useAtlasList } from '@/composables/useAtlasList'
import type { PresetId } from '@/types/branded'
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { findPresetById, getDefaultPreset } from '@/core/atlases/registry'
import { atlasPagePath } from '@/router/page-paths'

type ListedAtlas = ReturnType<typeof useAtlasList>['atlasList']['value'][number]['options'][number]

// The preset of an atlas that the address asks for, under its identifier or a former one, or the default one, and the addresses that open a preset
export function usePresetChoice(atlas: Ref<ListedAtlas | undefined>) {
  const route = useRoute()

  const defaultId = computed(() => atlas.value && getDefaultPreset(atlas.value.value)?.id)

  const preset = computed(() => {
    const presets = atlas.value?.layouts ?? []
    const requested = typeof route.query.preset === 'string' ? findPresetById(route.query.preset as PresetId)?.preset.id : undefined
    return presets.find(({ id }) => id === requested)
      ?? presets.find(({ id }) => id === defaultId.value)
      ?? presets[0]
  })

  const presetId = computed(() => preset.value?.id as PresetId | undefined)

  function presetQuery(id: string | undefined): LocationQueryRaw {
    return id && id !== defaultId.value ? { preset: id } : {}
  }

  const editorTo = computed(() => ({
    path: '/',
    query: { atlas: atlas.value?.value, ...presetQuery(presetId.value) },
  }))

  const pageTo = computed(() => ({
    path: atlasPagePath(atlas.value?.value ?? ''),
    query: presetQuery(presetId.value),
  }))

  return { preset, presetId, presetQuery, editorTo, pageTo }
}
