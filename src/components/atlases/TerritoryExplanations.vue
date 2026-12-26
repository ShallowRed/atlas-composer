<script setup lang="ts">
import type { AtlasExplanations } from '#types'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useLocalizedName } from '@/composables/useLocalizedName'

const props = defineProps<{
  explanations: AtlasExplanations['explanations']
  nameOf: (code: string) => string
}>()

const { t, locale } = useI18n()
const { localize } = useLocalizedName()

const formatNames = (names: string[]) => new Intl.ListFormat(locale.value, { type: 'conjunction' }).format(names)
// The statements on the same territories go under one name
const groups = computed(() => {
  const byName = new Map<string, AtlasExplanations['explanations']>()
  for (const explanation of props.explanations) {
    const name = explanation.place ? localize(explanation.place) : formatNames((explanation.territories ?? []).map(props.nameOf))
    byName.set(name, [...byName.get(name) ?? [], explanation])
  }
  return byName
})

const formatDate = (date: string) => new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(date))
</script>

<template>
  <dl class="grid gap-x-8 gap-y-5 lg:grid-cols-2">
    <div
      v-for="[name, statements] in groups"
      :key="name"
      class="flex min-w-0 flex-col gap-1"
    >
      <dt class="font-semibold">
        {{ name }}
      </dt>
      <dd
        v-for="{ text, sources } in statements"
        :key="localize(text)"
        class="flex flex-col gap-1 not-first-of-type:mt-2"
      >
        <p class="text-sm">
          {{ localize(text) }}
        </p>
        <p
          v-for="source in sources"
          :key="source.url"
          class="text-xs text-base-content/70"
        >
          <a
            :href="source.url"
            class="link"
          >{{ source.title }}</a>, {{ source.publisher }}, {{ t('atlasPage.explanations.readOn', { date: formatDate(source.readOn) }) }}
        </p>
      </dd>
    </div>
  </dl>
</template>
