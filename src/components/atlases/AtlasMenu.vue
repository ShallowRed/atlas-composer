<script setup lang="ts">
import type { AtlasId } from '@/types/branded'
import { useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import { useAtlasList } from '@/composables/useAtlasList'
import { usePopoverMenu } from '@/composables/usePopoverMenu'
import { FREE_WORLD_ATLAS_ID } from '@/core/atlases/utils'
import { atlasPagePath } from '@/router/page-paths'

defineProps<{
  atlasId: AtlasId
  label: string
}>()

const { t } = useI18n()
const { atlasList } = useAtlasList()

const { menuId, anchor, closeOnLink } = usePopoverMenu(useTemplateRef<HTMLElement>('menu'))
</script>

<template>
  <h1>
    <button
      type="button"
      class="btn btn-ghost -ml-3 h-auto min-h-11 px-3 py-1 text-left text-3xl leading-tight font-bold max-sm:text-2xl"
      :popovertarget="menuId"
      :style="{ anchorName: anchor }"
    >
      {{ label }}
      <i
        class="ri-arrow-down-s-line text-2xl"
        aria-hidden="true"
      />
    </button>
  </h1>
  <nav
    :id="menuId"
    ref="menu"
    popover="auto"
    :aria-label="t('nav.atlases')"
    :style="{ positionAnchor: anchor }"
    class="dropdown mt-1 max-h-[70dvh] w-72 overflow-y-auto rounded-box border-(length:--border) border-base-300 bg-base-100 shadow-sm max-lg:[&_a]:min-h-11 max-lg:[&_a]:content-center"
    @click="closeOnLink"
  >
    <ul class="menu w-full">
      <li>
        <RouterLink :to="{ path: '/', query: { atlas: FREE_WORLD_ATLAS_ID } }">
          {{ t('start.world') }}
          <i
            class="ri-arrow-right-line justify-self-end"
            aria-hidden="true"
          />
        </RouterLink>
      </li>
      <template
        v-for="group in atlasList"
        :key="group.id"
      >
        <li class="menu-title">
          {{ group.label }}
        </li>
        <li
          v-for="option in group.options"
          :key="option.value"
        >
          <RouterLink
            :to="atlasPagePath(option.value)"
            :aria-current="option.value === atlasId ? 'page' : undefined"
          >
            <span aria-hidden="true">{{ option.icon }}</span>
            {{ option.label }}
          </RouterLink>
        </li>
      </template>
    </ul>
  </nav>
</template>
