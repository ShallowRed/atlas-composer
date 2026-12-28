<script setup lang="ts">
import { breakpointsTailwind, useBreakpoints } from '@vueuse/core'
import { useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import LanguageSelector from '@/components/ui/settings/LanguageSelector.vue'
import { usePopoverMenu } from '@/composables/usePopoverMenu'

const route = useRoute()
const router = useRouter()
const { t } = useI18n()

// Below md, the names of the pages do not fit beside the title
const isCompact = useBreakpoints(breakpointsTailwind).smaller('md')
const { menuId, anchor, closeOnLink } = usePopoverMenu(useTemplateRef<HTMLElement>('menu'))

const NAV_LINKS = router.options.routes.flatMap(({ path, meta }) =>
  meta?.nav ? [{ path, ...meta.nav }] : [],
)
</script>

<template>
  <header>
    <!-- Navigation Bar -->
    <div class="border-b-(length:--border) border-base-300 bg-base-100">
      <nav class="navbar px-1 sm:px-2">
        <div class="min-w-0 flex-1">
          <div class="flex items-center gap-2 px-1.5 py-1.5 whitespace-nowrap sm:gap-3 sm:px-2">
            <!-- Same drawing as favicon.svg: in an <img>, Safari applies its dark colors on this light page. -->
            <svg
              viewBox="0 0 16 16"
              fill="currentColor"
              aria-hidden="true"
              class="size-6 shrink-0 sm:size-8"
            >
              <path d="M0 0H16V16H9V14H14V2H2V7H0z" />
              <path
                class="text-primary"
                fill-rule="evenodd"
                d="M0 9H7V16H0zM2 11V14H5V11z"
              />
            </svg>
            <div class="flex flex-col items-start justify-center">
              <span class="text-base font-bold leading-tight sm:text-lg">
                {{ t('app.title') }}
              </span>
              <span class="hidden text-xs font-normal text-base-content/70 sm:inline">
                {{ t('app.subtitle') }}
              </span>
            </div>
          </div>
        </div>
        <div class="flex flex-none items-center gap-1">
          <LanguageSelector
            v-if="isCompact"
            class="[&>button]:size-11"
          />
          <button
            v-if="isCompact"
            type="button"
            class="btn btn-ghost btn-square size-11 has-[+:popover-open]:bg-base-200"
            :aria-label="t('nav.menu')"
            :title="t('nav.menu')"
            :popovertarget="menuId"
            :style="{ anchorName: anchor }"
          >
            <i
              class="ri-menu-line text-lg"
              aria-hidden="true"
            />
          </button>
          <ul
            :id="menuId"
            ref="menu"
            :popover="isCompact ? 'auto' : null"
            :style="isCompact ? { positionAnchor: anchor } : undefined"
            class="menu"
            :class="isCompact
              ? 'dropdown dropdown-end w-56 gap-1 rounded-box border-(length:--border) border-base-300 bg-base-100 shadow-sm *:*:min-h-11 *:*:content-center'
              : 'menu-horizontal flex-nowrap gap-1 p-0 lg:gap-2'"
            @click="closeOnLink"
          >
            <li
              v-for="link in NAV_LINKS"
              :key="link.path"
            >
              <RouterLink
                v-if="route.path !== link.path"
                :to="link.path"
                :aria-current="route.path.startsWith(`${link.path}/`) ? 'true' : undefined"
              >
                {{ t(link.labelKey) }}
              </RouterLink>
              <span
                v-else
                aria-current="page"
              >{{ t(link.labelKey) }}</span>
            </li>
            <li>
              <a
                href="https://github.com/shallowred/atlas-composer"
                target="_blank"
                rel="noopener noreferrer"
              >GitHub</a>
            </li>
          </ul>
          <LanguageSelector v-if="!isCompact" />
        </div>
      </nav>
    </div>
  </header>
</template>
