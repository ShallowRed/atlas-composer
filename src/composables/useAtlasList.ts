import { computed } from 'vue'
import { useAtlasGroups } from '@/composables/useAtlasGroups'
import { useLocalizedName } from '@/composables/useLocalizedName'
import { getAtlasPresets } from '@/core/atlases/registry'

export function useAtlasList() {
  const { localize } = useLocalizedName()
  const { atlasGroups } = useAtlasGroups()

  const atlasList = computed(() => atlasGroups.value.map(group => ({
    ...group,
    options: group.options.map(atlas => ({
      ...atlas,
      layouts: getAtlasPresets(atlas.value).map(preset => ({
        id: preset.id,
        name: localize(preset.name),
        description: preset.description ? localize(preset.description) : '',
        notes: (preset.notes ?? []).map(localize),
        revision: preset.revisions.at(-1),
      })),
    })),
  })))

  return { atlasList }
}
