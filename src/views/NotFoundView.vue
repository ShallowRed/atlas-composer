<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'

const { t } = useI18n()
</script>

<template>
  <div class="flex flex-col">
    <section class="card card-border max-w-xl bg-base-100">
      <div class="card-body gap-4">
        <p class="font-mono text-xs text-base-content/60">
          404
        </p>
        <div class="flex flex-col gap-3">
          <h1 class="text-3xl font-bold">
            {{ t('notFound.title') }}
          </h1>
          <p class="text-base-content/80">
            {{ t('notFound.description') }}
          </p>
        </div>
        <div class="flex flex-wrap gap-2 pt-2">
          <RouterLink
            to="/"
            class="btn btn-primary"
          >
            {{ t('nav.openApp') }}
            <i
              class="ri-arrow-right-line"
              aria-hidden="true"
            />
          </RouterLink>
          <RouterLink
            to="/atlas"
            class="btn"
          >
            {{ t('nav.atlases') }}
          </RouterLink>
          <RouterLink
            to="/examples"
            class="btn"
          >
            {{ t('nav.examples') }}
          </RouterLink>
        </div>
      </div>
    </section>
  </div>
</template>
