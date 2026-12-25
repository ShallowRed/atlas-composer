import type { SharedLinkTerritory } from '@/core/view'
import type { TerritoryCode } from '@/types'
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import { useActionCount } from '@/composables/useActionCount'
import { useCompositionLossGuard } from '@/composables/useCompositionLossGuard'
import { parameterRegistry } from '@/core/parameters'
import { parseSharedLink, serializeSharedLink } from '@/core/view'
import { isZoneCode } from '@/core/zones'
import i18n from '@/i18n'
import { useAtlasStore } from '@/stores/atlas'
import { useCompositionStore } from '@/stores/composition'
import { useCompositionEntriesStore } from '@/stores/composition-entries'
import { useGeoDataStore } from '@/stores/geoData'
import { useParameterStore } from '@/stores/parameters'
import { usePresetDefaultsStore } from '@/stores/presetDefaults'
import { useSavedCompositionStore } from '@/stores/saved-composition'
import { logger } from '@/utils/logger'

const debug = logger.vue.composable

export function useUrlState() {
  const route = useRoute()
  const router = useRouter()
  const atlasStore = useAtlasStore()
  const compositionStore = useCompositionStore()
  const parameterStore = useParameterStore()
  const geoDataStore = useGeoDataStore()
  const presetDefaults = usePresetDefaultsStore()
  const entriesStore = useCompositionEntriesStore()
  const savedComposition = useSavedCompositionStore()
  const { countAction } = useActionCount()
  const { confirmLoss, answer } = useCompositionLossGuard()
  let isAskingToOpen = false

  function serializeState() {
    debug('Serializing state...')

    const defaultScale = parameterRegistry.getDefaultValue('scaleMultiplier')

    // The preset gives values that differ from the default values of the registry: the link writes each territory
    const territories = new Map<string, SharedLinkTerritory>()
    // The link opens the layout of the atlas: a zone that this layout gives takes its scale and its position from the link
    const linkedCodes = [...geoDataStore.filteredTerritories.map(territory => territory.code as TerritoryCode), ...entriesStore.layoutZoneCodes]
    for (const code of linkedCodes) {
      const scale = parameterStore.getTerritoryParameters(code).scaleMultiplier ?? defaultScale
      const { x, y } = parameterStore.getTerritoryTranslation(code)
      territories.set(code, { scale, translation: [x, y] })
    }

    // The link of a proposal holds its territories, active or not, its options and the canvas on which it was composed
    const { proposal } = presetDefaults
    // A traced zone has no geometry that a link could reopen: the link of the free world holds no proposal
    const codes = proposal?.codes.filter(code => !isZoneCode(code)) ?? []
    const added = proposal?.additions.filter(code => !isZoneCode(code)) ?? []
    const sharedProposal = proposal && codes.length + added.length > 0
      ? { codes, added, arrangement: proposal.arrangement, scaleMode: proposal.scaleMode, canvas: presetDefaults.referenceCanvas().dimensions }
      : undefined
    return serializeSharedLink({
      atlas: atlasStore.selectedAtlasId,
      preset: presetDefaults.presetId ?? undefined,
      territories,
      proposal: sharedProposal,
    })
  }

  function readSharedLink() {
    return parseSharedLink(route.query, route.hash)
  }

  // The link leaves the address of the editor only: another page that the person reached meanwhile keeps its own
  function clearSharedLink() {
    if (route.name === 'map') {
      void router.replace({ name: 'map' })
    }
  }

  // Opens the editor from its address. Once the link is open, a reload opens the saved composition; after a failure, it tries the link again
  async function openFromAddress(): Promise<void> {
    const hasLink = Object.keys(route.query).length > 0 || route.hash !== ''
    if (await compositionStore.startMapView(readSharedLink()) && hasLink) {
      clearSharedLink()
    }
  }

  // Another link pasted in the tab, or the Back button, can bring a composition in the address without a load of the page.
  // The question about a link closes when this link leaves the address, and its answer then changes nothing
  async function openChangedAddress(): Promise<void> {
    if (isAskingToOpen) {
      isAskingToOpen = false
      answer(false)
    }
    if (route.name !== 'map' || readSharedLink().packedComposition === undefined) {
      return
    }
    const { hash } = route
    savedComposition.save({ leaving: true })
    isAskingToOpen = true
    const isConfirmed = await confirmLoss(i18n.global.t('zones.loss.openLink'))
    if (route.hash !== hash) {
      return
    }
    isAskingToOpen = false
    if (isConfirmed) {
      await openFromAddress()
    }
    else {
      clearSharedLink()
    }
  }

  const shareableUrl = computed(() => {
    const state = serializeState()
    const url = new URL(window.location.origin + window.location.pathname)
    url.search = new URLSearchParams(state).toString()
    return url.toString()
  })

  async function copyShareableUrl() {
    try {
      await navigator.clipboard.writeText(shareableUrl.value)
      countAction({ name: 'link-copied' })
      return true
    }
    catch (error) {
      debug('Failed to copy URL: %o', error)
      return false
    }
  }

  return {
    serializeState,
    readSharedLink,
    openFromAddress,
    openChangedAddress,
    copyShareableUrl,
  }
}
