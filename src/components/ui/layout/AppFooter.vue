<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'

const { t } = useI18n()
</script>

<template>
  <footer class="border-t-(length:--border) border-base-300 bg-base-100">
    <div class="page-column flex flex-col gap-2 py-6 text-sm text-base-content/70 sm:flex-row sm:items-center sm:justify-between">
      <p>{{ t('footer.builtWith') }}</p>
      <div class="flex flex-wrap items-center gap-x-4 gap-y-1">
        <a
          href="https://github.com/ShallowRed/atlas-composer"
          target="_blank"
          rel="noopener noreferrer"
          class="link link-hover"
        >GitHub</a>
        <RouterLink
          to="/privacy"
          class="link link-hover"
        >
          {{ t('footer.privacy') }}
        </RouterLink>
        <p>
          {{ t('footer.license') }}
          <a
            href="https://github.com/ShallowRed/atlas-composer/blob/main/LICENSE"
            target="_blank"
            rel="noopener noreferrer"
            class="link link-hover"
          >{{ t('footer.licenseName') }}</a>
        </p>
      </div>
    </div>
  </footer>
</template>
