<script setup lang="ts">
import type { LocationQueryRaw } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'

defineProps<{
  presets: readonly { id: string, name: string }[]
  selectedId: string | undefined
  queryOf: (id: string) => LocationQueryRaw
}>()

const { t } = useI18n()
</script>

<template>
  <nav :aria-label="t('atlases.layouts')">
    <ul class="menu w-full gap-1 p-0 sm:menu-horizontal">
      <li
        v-for="preset in presets"
        :key="preset.id"
      >
        <RouterLink
          :to="{ query: queryOf(preset.id) }"
          replace
          :aria-current="preset.id === selectedId ? 'true' : undefined"
        >
          {{ preset.name }}
        </RouterLink>
      </li>
    </ul>
  </nav>
</template>
