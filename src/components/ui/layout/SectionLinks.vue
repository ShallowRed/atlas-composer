<script setup lang="ts">
import { RouterLink, useRoute } from 'vue-router'

defineProps<{
  sections: readonly { id: string, label: string }[]
  active: string | undefined
}>()

const route = useRoute()
</script>

<template>
  <li
    v-for="section in sections"
    :key="section.id"
  >
    <RouterLink
      :to="{ query: route.query, hash: `#${section.id}` }"
      :aria-current="section.id === active ? 'location' : undefined"
    >
      {{ section.label }}
    </RouterLink>
  </li>
</template>
