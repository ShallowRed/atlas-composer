<script setup lang="ts">
import { nextTick, ref } from 'vue'
import { I18nT, useI18n } from 'vue-i18n'
import ToggleControl from '@/components/ui/forms/ToggleControl.vue'
import Alert from '@/components/ui/primitives/Alert.vue'
import { BASEMAP_SOURCES } from '@/core/basemap'
import { useTelemetryStore } from '@/stores/telemetry'

const { t } = useI18n()
const telemetryStore = useTelemetryStore()

const CONTACT = 'atlas-composer@lucaspoulain.com'
// The purge of the Umami server removes older events
const RETENTION_MONTHS = 25
const CNIL_CONDITIONS = 'https://www.cnil.fr/fr/cookies-solutions-pour-les-outils-de-mesure-daudience'
const COLLECTED = ['page', 'origin', 'atlas', 'actions', 'device', 'place'] as const
// GLITCHTIP_EVENT_RETENTION_DAYS of the server
const ERROR_RETENTION_DAYS = 30
const REPORTED = ['error', 'page', 'device'] as const
const BASEMAPS = BASEMAP_SOURCES.filter(source => source !== 'none')

const isCounted = ref(telemetryStore.isCounted)
const isChoiceLost = ref(false)

// The checkbox moves before the choice is written: a refused writing puts it back
async function choose(value: boolean) {
  isCounted.value = value
  isChoiceLost.value = !telemetryStore.setCounted(value).ok
  await nextTick()
  isCounted.value = telemetryStore.isCounted
}
</script>

<template>
  <div class="flex flex-col gap-8">
    <header class="flex max-w-2xl flex-col gap-3">
      <h1 class="text-3xl font-bold">
        {{ t('privacy.title') }}
      </h1>
      <p class="text-lg text-base-content/80">
        {{ t('privacy.intro') }}
      </p>
    </header>

    <section class="card card-border bg-base-100">
      <div class="card-body gap-4">
        <div class="flex flex-col gap-1">
          <h2 class="card-title text-xl">
            {{ t('privacy.audience.title') }}
          </h2>
          <div class="flex max-w-2xl flex-col gap-3 text-base-content/80">
            <p>{{ t('privacy.audience.tool') }}</p>
            <p>{{ t('privacy.audience.collected') }}</p>
            <ul class="list-disc space-y-1 pl-5">
              <li
                v-for="item in COLLECTED"
                :key="item"
              >
                {{ t(`privacy.audience.items.${item}`) }}
              </li>
            </ul>
            <p>{{ t('privacy.audience.excluded') }}</p>
            <p>{{ t('privacy.audience.retention', { months: RETENTION_MONTHS }) }}</p>
            <I18nT
              keypath="privacy.audience.exemption"
              tag="p"
              scope="global"
            >
              <template #conditions>
                <a
                  :href="CNIL_CONDITIONS"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="link"
                >{{ t('privacy.audience.exemptionConditions') }}</a>
              </template>
            </I18nT>
          </div>
        </div>
        <div class="flex max-w-2xl flex-col gap-2 rounded-box bg-base-200 p-4">
          <ToggleControl
            :model-value="isCounted"
            :label="t('privacy.audience.choice')"
            size="md"
            @change="choose"
          />
          <p class="text-sm text-base-content/70">
            {{ t('privacy.audience.choiceScope') }}
          </p>
          <Alert
            v-if="isChoiceLost"
            type="error"
            size="sm"
            role="alert"
          >
            {{ t('privacy.audience.choiceLost') }}
          </Alert>
        </div>
      </div>
    </section>

    <section class="card card-border bg-base-100">
      <div class="card-body gap-1">
        <h2 class="card-title text-xl">
          {{ t('privacy.errors.title') }}
        </h2>
        <div class="flex max-w-2xl flex-col gap-3 text-base-content/80">
          <p>{{ t('privacy.errors.tool') }}</p>
          <p>{{ t('privacy.errors.reported') }}</p>
          <ul class="list-disc space-y-1 pl-5">
            <li
              v-for="item in REPORTED"
              :key="item"
            >
              {{ t(`privacy.errors.items.${item}`) }}
            </li>
          </ul>
          <p>{{ t('privacy.errors.excluded') }}</p>
          <p>{{ t('privacy.errors.retention', { days: ERROR_RETENTION_DAYS }) }}</p>
        </div>
      </div>
    </section>

    <section class="card card-border bg-base-100">
      <div class="card-body gap-1">
        <h2 class="card-title text-xl">
          {{ t('privacy.services.title') }}
        </h2>
        <div class="flex max-w-2xl flex-col gap-3 text-base-content/80">
          <p>{{ t('privacy.services.description') }}</p>
          <ul class="list-disc space-y-1 pl-5">
            <li>{{ t('privacy.services.hosting') }}</li>
            <li
              v-for="basemap in BASEMAPS"
              :key="basemap"
            >
              {{ t(`privacy.services.basemaps.${basemap}`, { basemap: t(`basemap.sources.${basemap}`) }) }}
            </li>
            <li>{{ t('privacy.services.earthquakes') }}</li>
          </ul>
          <p>{{ t('privacy.services.regions') }}</p>
          <p>{{ t('privacy.services.choice') }}</p>
        </div>
      </div>
    </section>

    <section class="card card-border bg-base-100">
      <div class="card-body gap-1">
        <h2 class="card-title text-xl">
          {{ t('privacy.contact.title') }}
        </h2>
        <I18nT
          keypath="privacy.contact.description"
          tag="p"
          scope="global"
          class="max-w-2xl text-base-content/80"
        >
          <template #address>
            <a
              :href="`mailto:${CONTACT}`"
              class="link whitespace-nowrap"
            >{{ CONTACT }}</a>
          </template>
        </I18nT>
      </div>
    </section>
  </div>
</template>
