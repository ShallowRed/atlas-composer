import { useRoute, useRouter } from 'vue-router'

import { useActionCount } from '@/composables/useActionCount'
import { useCompositionLossGuard } from '@/composables/useCompositionLossGuard'
import { reopenableText } from '@/core/presets/saved-composition'
import { packComposition, parseSharedLink, sharedLinkAddress } from '@/core/view'
import i18n from '@/i18n'
import { useCompositionStore } from '@/stores/composition'
import { useGeoDataStore } from '@/stores/geoData'
import { useSavedCompositionStore } from '@/stores/saved-composition'
import { useUIStore } from '@/stores/ui'
import { logger } from '@/utils/logger'

const debug = logger.vue.composable

// Firefox has no ClipboardItem before its version 127, and Chrome refuses the promise of a string before its version 133
async function writeToClipboard(text: Promise<string>): Promise<void> {
  if (typeof ClipboardItem === 'undefined') {
    await navigator.clipboard.writeText(await text)
    return
  }
  await navigator.clipboard.write([new ClipboardItem({ 'text/plain': text.then(value => new Blob([value], { type: 'text/plain' })) })])
}

export function useUrlState() {
  const route = useRoute()
  const router = useRouter()
  const compositionStore = useCompositionStore()
  const geoDataStore = useGeoDataStore()
  const savedComposition = useSavedCompositionStore()
  const uiStore = useUIStore()
  const { countAction } = useActionCount()
  const { confirmLoss, answer } = useCompositionLossGuard()
  let isAskingToOpen = false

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

  // The link holds the file that the browser storage keeps, so that it reopens the same composition.
  // The browser accepts the writing during the click only, before the compression ends
  async function copyShareableUrl(): Promise<boolean> {
    const exported = geoDataStore.exportConfiguration()
    if (!exported.ok) {
      uiStore.showErrorToast(exported.error, 5000)
      return false
    }
    const text = reopenableText(exported.value)
    if (!text.ok) {
      debug('Composition that the editor would not reopen: %O', text.error)
      return false
    }

    const { atlasId } = exported.value.metadata
    try {
      await writeToClipboard(packComposition(text.value)
        .then(packed => `${window.location.origin}${window.location.pathname}${sharedLinkAddress(atlasId, packed)}`))
      countAction({ name: 'link-copied' })
      return true
    }
    catch (error) {
      debug('Failed to copy URL: %o', error)
      return false
    }
  }

  return {
    readSharedLink,
    openFromAddress,
    openChangedAddress,
    copyShareableUrl,
  }
}
