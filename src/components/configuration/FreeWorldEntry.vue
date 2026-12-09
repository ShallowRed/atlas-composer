<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import { FREE_WORLD_ATLAS_ID } from '@/core/atlases/utils'

withDefaults(defineProps<{
  headingTag?: 'h2' | 'h3'
}>(), {
  headingTag: 'h2',
})

const { t } = useI18n()
</script>

<template>
  <div class="card card-border bg-base-100">
    <div class="card-body flex-row flex-wrap items-center gap-4">
      <i
        class="ri-earth-line text-3xl"
        aria-hidden="true"
      />
      <div class="flex min-w-0 flex-1 basis-48 flex-col gap-1">
        <component
          :is="headingTag"
          class="font-semibold"
        >
          {{ t('start.world') }}
        </component>
        <p class="text-sm text-base-content/70">
          {{ t('freeWorld.description') }}
        </p>
      </div>
      <RouterLink
        :to="{ path: '/', query: { atlas: FREE_WORLD_ATLAS_ID } }"
        class="btn"
      >
        {{ t('freeWorld.open') }}
        <i
          class="ri-arrow-right-line"
          aria-hidden="true"
        />
      </RouterLink>
    </div>
  </div>
</template>
