import type { SharedLinkTerritory } from '@/core/view'
import type { TerritoryCode } from '@/types'
import { computed } from 'vue'
import { useRoute } from 'vue-router'

import { parameterRegistry } from '@/core/parameters'
import { FALLBACK_PROJECTION_ID } from '@/core/projections/defaults'
import { parseSharedLink, serializeSharedLink } from '@/core/view'
import { isZoneCode } from '@/core/zones'
import { useAtlasStore } from '@/stores/atlas'
import { useCompositionEntriesStore } from '@/stores/composition-entries'
import { useGeoDataStore } from '@/stores/geoData'
import { useParameterStore } from '@/stores/parameters'
import { usePresetDefaultsStore } from '@/stores/presetDefaults'
import { useProjectionStore } from '@/stores/projection'
import { useViewStore } from '@/stores/view'
import { logger } from '@/utils/logger'

const debug = logger.vue.composable

export function useUrlState() {
  const route = useRoute()
  const atlasStore = useAtlasStore()
  const parameterStore = useParameterStore()
  const projectionStore = useProjectionStore()
  const viewStore = useViewStore()
  const geoDataStore = useGeoDataStore()
  const presetDefaults = usePresetDefaultsStore()
  const entriesStore = useCompositionEntriesStore()

  function serializeState() {
    debug('Serializing state...')

    const defaultScale = parameterRegistry.getDefaultValue('scaleMultiplier')
    const [defaultX, defaultY] = parameterRegistry.getDefaultValue('translateOffset')
    // The preset of the composite-custom view gives values that differ from the default values of the registry
    const writesEveryTerritory = viewStore.viewMode === 'composite-custom'

    const territories = new Map<string, SharedLinkTerritory>()
    // The link opens the default layout of the atlas: a zone that this layout gives takes its scale and its position from the link
    const linkedCodes = [...geoDataStore.filteredTerritories.map(territory => territory.code as TerritoryCode), ...entriesStore.layoutZoneCodes]
    for (const code of linkedCodes) {
      const scale = parameterStore.getTerritoryParameters(code).scaleMultiplier ?? defaultScale
      const { x, y } = parameterStore.getTerritoryTranslation(code)
      territories.set(code, {
        scale: writesEveryTerritory || scale !== defaultScale ? scale : undefined,
        translation: writesEveryTerritory || x !== defaultX || y !== defaultY ? [x, y] : undefined,
      })
    }

    const { customParallel1, customParallel2 } = projectionStore
    // The link of a proposal holds its territories, active or not, its options and the canvas on which it was composed
    const { proposal } = presetDefaults
    // A traced zone has no geometry that a link could reopen: the link of the free world holds no proposal
    const codes = proposal?.codes.filter(code => !isZoneCode(code)) ?? []
    const added = proposal?.additions.filter(code => !isZoneCode(code)) ?? []
    return serializeSharedLink({
      atlas: atlasStore.selectedAtlasId,
      view: viewStore.viewMode,
      projection: projectionStore.selectedProjection ?? FALLBACK_PROJECTION_ID,
      territoryMode: viewStore.territoryMode,
      rotate: projectionStore.customRotate ?? undefined,
      parallels: customParallel1 !== null && customParallel2 !== null ? [customParallel1, customParallel2] : undefined,
      territories,
      proposal: proposal && writesEveryTerritory && codes.length + added.length > 0
        ? { codes, added, arrangement: proposal.arrangement, scaleMode: proposal.scaleMode, canvas: presetDefaults.referenceCanvas().dimensions }
        : undefined,
    })
  }

  function readSharedLink() {
    return parseSharedLink(route.query)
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
    copyShareableUrl,
  }
}
