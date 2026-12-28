<script setup lang="ts">
import type { AtlasExplanations } from '#types'
import { useI18n } from 'vue-i18n'
import { useLocalizedName } from '@/composables/useLocalizedName'

defineProps<{ explanation: AtlasExplanations['explanations'][number] }>()

const { t, locale } = useI18n()
const { localize } = useLocalizedName()

const formatDate = (date: string) => new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(date))
</script>

<template>
  <div class="flex flex-col gap-1">
    <p class="text-sm">
      {{ localize(explanation.text) }}
    </p>
    <p
      v-for="source in explanation.sources"
      :key="source.url"
      class="text-xs text-base-content/70"
    >
      <a
        :href="source.url"
        class="link"
      >{{ source.title }}</a>, {{ source.publisher }}, {{ t('atlasPage.explanations.readOn', { date: formatDate(source.readOn) }) }}
    </p>
  </div>
</template>
