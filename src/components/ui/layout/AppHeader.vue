<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import LanguageSelector from '@/components/ui/settings/LanguageSelector.vue'

const route = useRoute()
const router = useRouter()
const { t } = useI18n()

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
          <div class="flex items-center gap-1.5 px-1.5 py-1.5 sm:gap-3 sm:px-2 sm:whitespace-nowrap">
            <!-- Same drawing as favicon.svg: in an <img>, Safari applies its dark colors on this light page. -->
            <svg
              viewBox="0 0 16 16"
              fill="currentColor"
              aria-hidden="true"
              class="size-4 shrink-0 sm:size-8"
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
        <div class="flex-none">
          <ul class="menu menu-horizontal flex-nowrap items-center gap-0.5 px-0 sm:gap-1 md:gap-2 md:px-1 max-lg:[&>li>:not(div)]:min-h-9 max-sm:[&>li>:not(div)]:min-w-8 max-sm:[&>li>:not(div)]:p-1.5 sm:max-lg:[&>li>:not(div)]:min-w-9 sm:max-lg:[&>li>:not(div)]:p-2 [&>li>div]:p-0 max-lg:[&>li_.btn]:min-h-9 max-sm:[&>li_.btn]:min-w-8 max-sm:[&>li_.btn]:px-1.5 sm:max-lg:[&>li_.btn]:min-w-9 sm:max-lg:[&>li_.btn]:px-2">
            <li
              v-for="link in NAV_LINKS"
              :key="link.path"
            >
              <RouterLink
                v-if="route.path !== link.path"
                :to="link.path"
                :title="t(link.labelKey)"
                :aria-current="route.path.startsWith(`${link.path}/`) ? 'true' : undefined"
                class="flex items-center justify-center gap-2"
              >
                <i
                  :class="link.icon"
                  aria-hidden="true"
                />
                <span class="sr-only lg:not-sr-only">{{ t(link.labelKey) }}</span>
              </RouterLink>
              <span
                v-else
                aria-current="page"
                :title="t(link.labelKey)"
                class="flex items-center justify-center gap-2"
              >
                <i
                  :class="link.icon"
                  aria-hidden="true"
                />
                <span class="sr-only lg:not-sr-only">{{ t(link.labelKey) }}</span>
              </span>
            </li>
            <li>
              <a
                href="https://github.com/shallowred/atlas-composer"
                target="_blank"
                rel="noopener noreferrer"
                title="GitHub"
                class="flex items-center justify-center gap-2"
              >
                <i
                  class="ri-github-line"
                  aria-hidden="true"
                />
                <span class="sr-only lg:not-sr-only">GitHub</span>
              </a>
            </li>
            <li>
              <!-- Language Selector -->
              <LanguageSelector />
            </li>
          </ul>
        </div>
      </nav>
    </div>
  </header>
</template>
