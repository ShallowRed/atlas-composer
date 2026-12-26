<script setup lang="ts">
import type { TerritoryGroup } from '@/composables/useAtlasPage'
import type { Presence, TerritoryMeasure } from '@/core/measures'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useMeasureFormat } from '@/composables/useMeasureFormat'
import { presenceOf } from '@/core/measures'

const props = defineProps<{
  groups: readonly TerritoryGroup[]
  zones: readonly TerritoryGroup[]
  selected: TerritoryMeasure | undefined
  nameOf: (code: string) => string
}>()

const emit = defineEmits<{ select: [code: string] }>()

const ICONS: Record<Presence, string> = {
  shown: 'ri-checkbox-circle-fill text-primary',
  partial: 'ri-contrast-fill text-primary',
  missing: 'ri-close-circle-line text-base-content/50',
}

const { t } = useI18n()
const { formatShare } = useMeasureFormat()

// The zone of the chosen territory opens, and stays open for the next choice
const openZones = ref(new Set<string>())
watch(() => props.zones.find(({ territories }) => territories.some(({ code }) => code === props.selected?.code))?.id, (id) => {
  if (id) {
    openZones.value.add(id)
  }
})

const lists = computed(() => [
  ...props.zones.map(group => ({ ...group, isZone: true })),
  ...props.groups.map(group => ({ ...group, isZone: false })),
].map(group => ({
  ...group,
  members: group.territories.map(({ code, shownShare }) => {
    const presence = presenceOf(shownShare)
    return {
      code,
      name: props.nameOf(code),
      icon: ICONS[presence],
      note: presence === 'partial'
        ? t('atlasPage.territories.partial', { share: formatShare(shownShare) })
        : presence === 'missing' ? t('atlasPage.territories.missing') : '',
    }
  }),
})))
</script>

<template>
  <div class="flex flex-col gap-5">
    <component
      :is="list.isZone ? 'details' : 'div'"
      v-for="list in lists"
      :key="list.id"
      :open="openZones.has(list.id) || undefined"
      class="flex flex-col gap-1"
    >
      <summary
        v-if="list.isZone"
        class="w-fit cursor-pointer rounded-field text-sm font-semibold"
      >
        {{ t('atlasPage.territories.zone', { name: list.label, count: list.members.length }) }}
      </summary>
      <h3
        v-else-if="list.label"
        class="text-sm font-semibold"
      >
        {{ list.label }}
      </h3>
      <ul class="menu -mx-3 grid w-auto gap-x-4 p-0 sm:grid-cols-2 lg:grid-cols-3">
        <li
          v-for="member in list.members"
          :key="member.code"
        >
          <button
            type="button"
            class="flex items-baseline gap-2 text-left"
            :aria-current="selected?.code === member.code ? 'true' : undefined"
            @click="emit('select', member.code)"
          >
            <i
              :class="member.icon"
              aria-hidden="true"
            />
            <span class="min-w-0 flex-1">
              {{ member.name }}<span
                v-if="member.note"
                class="text-base-content/70"
              >, {{ member.note }}</span>
            </span>
          </button>
        </li>
      </ul>
    </component>
  </div>
</template>
