import type { VueWrapper } from '@vue/test-utils'
import type { Router } from 'vue-router'
import type { AtlasId } from '@/types/branded'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, nextTick } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { changeScale, currentAtlas, refuseWritings, SAVED_COMPOSITION_KEY, savedText, startEditor } from '@/__tests__/composite-utils'
import App from '@/App.vue'
import { useCompositionLossGuard } from '@/composables/useCompositionLossGuard'
import { useUrlState } from '@/composables/useUrlState'
import { err, ok } from '@/core/types/result'
import { packComposition } from '@/core/view'
import i18n from '@/i18n'
import { PresetLoader } from '@/services/presets/preset-loader'
import { useAtlasStore } from '@/stores/atlas'
import { useCompositionStore } from '@/stores/composition'
import { useCompositionEntriesStore } from '@/stores/composition-entries'
import { useGeoDataStore } from '@/stores/geoData'
import { useParameterStore } from '@/stores/parameters'
import { useSavedCompositionStore } from '@/stores/saved-composition'
import { useUIStore } from '@/stores/ui'
import { useViewStore } from '@/stores/view'
import MapView from '../MapView.vue'

const JAPAN = 'japan' as AtlasId
const EUROPE = 'europe' as AtlasId
const DELAY = 500
const STUBS = ['StepNav', 'AtlasStep', 'DisplayOptionsSection', 'MapRenderer', 'ZoneDrawingMap', 'AppHeader', 'AppFooter', 'TransitionGroup']
const Page = defineComponent({ render: () => null })
const focusTitle = vi.fn()
const PanelStub = defineComponent({ setup: (_, { expose }) => {
  expose({ focusTitle })
  return () => null
} })

const savedAtlas = () => JSON.parse(savedText()!).metadata.atlasId
const asked = () => useCompositionLossGuard().pendingMessage.value

let page: VueWrapper | undefined

async function openingEnds() {
  await vi.waitFor(() => expect(useCompositionStore().isInitializing).toBe(false))
  await flushPromises()
}

// A page load at an address, up to the opening of the editor
async function startPage(url: string, prepare = () => {}): Promise<Router> {
  page?.unmount()
  vi.useRealTimers()
  await startEditor()
  prepare()
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'map', component: MapView },
      { path: '/atlas', name: 'atlases', component: Page },
      { path: '/about', name: 'about', component: Page },
    ],
  })
  await router.push(url)
  page = mount(App, { global: { plugins: [i18n, router], stubs: { ...Object.fromEntries(STUBS.map(name => [name, true])), EditorPanel: PanelStub } }, attachTo: document.body })
  return router
}

// The timers are simulated once the editor is open, so that a test counts the delay of the writing
async function openPage(url = '/'): Promise<Router> {
  const router = await startPage(url)
  await openingEnds()
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  return router
}

async function elapse(milliseconds: number) {
  await nextTick()
  vi.advanceTimersByTime(milliseconds)
}

async function saveJapan() {
  await openPage('/?atlas=japan')
  changeScale(1.75)
  await elapse(DELAY)
  return savedText()!
}

describe('the saved composition on the page of the editor', () => {
  beforeEach(() => {
    i18n.global.locale.value = 'en'
  })

  afterEach(() => {
    useCompositionLossGuard().answer(false)
    page?.unmount()
    page = undefined
    vi.useRealTimers()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  describe('the writing', () => {
    it('groups the changes of the delay', async () => {
      await openPage()
      const setItem = vi.fn()
      vi.stubGlobal('localStorage', { getItem: () => null, setItem })

      changeScale(2)
      await elapse(DELAY - 1)
      changeScale(3)
      await elapse(DELAY - 1)
      expect(setItem).not.toHaveBeenCalled()
      await elapse(1)

      expect(setItem).toHaveBeenCalledTimes(1)
    })

    it('happens when the page becomes hidden, without waiting for the delay', async () => {
      await openPage()
      changeScale(2)
      await nextTick()
      vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')

      document.dispatchEvent(new Event('visibilitychange'))

      expect(savedText()).not.toBeNull()
    })

    it('happens when the editor unmounts without navigation', async () => {
      await openPage()
      changeScale(2)
      await nextTick()

      page!.unmount()

      expect(savedText()).not.toBeNull()
    })
  })

  describe('the link in the address', () => {
    it.each(['/?atlas=japan', '/?atlas=atlantis', '/?t=%7B%7D'])('leaves %s after the opening, without another entry of the history, unmount nor confirmation', async (url) => {
      const router = await startPage(url)
      const replace = vi.spyOn(router, 'replace')
      const push = vi.spyOn(router, 'push')
      const editor = page!.findComponent(MapView)
      const { uid } = editor.vm.$
      await openingEnds()

      expect(router.currentRoute.value.fullPath).toBe('/')
      expect(replace).toHaveBeenCalledTimes(1)
      expect(push).not.toHaveBeenCalled()
      expect(page!.findComponent(MapView).vm.$.uid).toBe(uid)
      expect(asked()).toBeNull()
      expect(savedText()).toBeNull()
    })

    it('stays after a failed opening', async () => {
      vi.spyOn(PresetLoader, 'loadPreset').mockResolvedValueOnce(err({ code: 'PRESET_UNKNOWN', presetId: 'none' }))

      const router = await openPage('/?atlas=japan')

      expect(router.currentRoute.value.fullPath).toBe('/?atlas=japan')
    })

    it('leaves the query of another page that the person reached during the opening', async () => {
      const router = await startPage('/?atlas=japan')
      await router.push('/atlas?atlas=france')
      expect(useCompositionStore().isInitializing).toBe(true)
      await openingEnds()

      expect(router.currentRoute.value.fullPath).toBe('/atlas?atlas=france')
    })

    it('holds the zone of a layout once the composition is resumed, and no confirmation counts it', async () => {
      await openPage('/?atlas=europe')
      changeScale(1.2)
      await elapse(DELAY)

      await openPage()

      expect(currentAtlas()).toBe(EUROPE)
      const link = page!.findComponent(MapView).vm.$.appContext.app.runWithContext(() => useUrlState().serializeState())
      expect(link.t).toContain('ZZ-1')
      expect(await useCompositionLossGuard().confirmLoss('Opening this atlas')).toBe(true)
    })
  })

  describe('the composition of a link in the address', () => {
    // The address of the atlas japan with another scale for its first territory
    async function japanAt(scale: number): Promise<string> {
      await openPage('/?atlas=japan')
      changeScale(scale)
      const exported = useGeoDataStore().exportConfiguration()
      page!.unmount()
      page = undefined
      vi.useRealTimers()
      localStorage.clear()
      return `/?atlas=japan#composition=${await packComposition(JSON.stringify(exported.ok && exported.value))}`
    }
    const scale = () => useParameterStore().getTerritoryParameters([...useViewStore().activeTerritoryCodes][0]!).scaleMultiplier
    const failOnce = () => vi.spyOn(useAtlasStore(), 'loadAtlas').mockResolvedValueOnce(err({ code: 'JSON_FILE_UNREACHABLE', path: '/configs/atlases/japan.json' }))

    it('leaves the address after the opening, and is not saved', async () => {
      const router = await openPage(await japanAt(3))

      expect(scale()).toBe(3)
      expect(router.currentRoute.value.fullPath).toBe('/')
      expect(savedText()).toBeNull()
    })

    it('leaves the address when it cannot be read', async () => {
      const router = await openPage('/?atlas=japan#composition=eJyrVg')

      expect(currentAtlas()).toBe(JAPAN)
      expect(useUIStore().toasts).toHaveLength(1)
      expect(router.currentRoute.value.fullPath).toBe('/')
    })

    it('stays after a failure, under Skip to content too, and opens on Try again', async () => {
      const url = await japanAt(3)
      const router = await startPage(url, failOnce)
      await openingEnds()

      document.querySelector<HTMLAnchorElement>('a[href="#main-content"]')!.click()
      await flushPromises()
      expect(document.activeElement).toBe(document.querySelector('main'))
      expect(router.currentRoute.value.fullPath).toBe(url)

      ;[...document.querySelectorAll<HTMLButtonElement>('.toast button')].find(button => button.textContent?.trim() === 'Try again')!.click()
      await openingEnds()
      expect(scale()).toBe(3)
      expect(router.currentRoute.value.fullPath).toBe('/')
    })

    it('opens when it takes the place of another one in the address', async () => {
      const [first, second] = [await japanAt(3), await japanAt(4)]
      const router = await startPage(first, failOnce)
      await openingEnds()

      await router.push(second)
      await flushPromises()
      await openingEnds()

      expect(scale()).toBe(4)
      expect(router.currentRoute.value.fullPath).toBe('/')
    })

    it.each([[true, 3, 0], [false, 1.5, 1]])('asks before it replaces traced zones, on the Back button (answer: %s)', async (answer, expectedScale, zones) => {
      const url = await japanAt(3)
      const router = await openPage('/?atlas=japan')
      vi.useRealTimers()
      useCompositionStore().addZone([[-10, 35], [30, 60]])
      const code = [...useViewStore().activeTerritoryCodes].find(active => !active.startsWith('ZZ-'))!
      useParameterStore().setTerritoryParameter(code, 'scaleMultiplier', 1.5)
      await nextTick()

      await router.push(url)
      await flushPromises()
      expect(asked()).toBe('Opening this link replaces the composition and its traced zones.')
      // The last changes are written before the answer
      expect(JSON.parse(savedText()!).territories.some((territory: { code: string }) => territory.code === 'ZZ-1')).toBe(true)
      useCompositionLossGuard().answer(answer)
      await flushPromises()
      await openingEnds()

      expect(useParameterStore().getTerritoryParameters(code).scaleMultiplier).toBe(expectedScale)
      expect(useCompositionEntriesStore().tracedZoneCodes).toHaveLength(zones)
      expect(router.currentRoute.value.fullPath).toBe('/')
    })
  })

  describe('another address during the question about a link', () => {
    // The atlas japan with a traced zone, then the address of a link of the atlas europe, whose question is open
    async function askAboutLink() {
      await openPage('/?atlas=europe')
      const exported = useGeoDataStore().exportConfiguration()
      page!.unmount()
      page = undefined
      vi.useRealTimers()
      const packed = await packComposition(JSON.stringify(exported.ok && exported.value))
      const router = await openPage('/?atlas=japan')
      vi.useRealTimers()
      useCompositionStore().addZone([[-10, 35], [30, 60]])
      await router.push('/?atlas=japan#composition=eJyrVg')
      await flushPromises()
      expect(asked()).not.toBeNull()
      return { router, second: `/?atlas=europe#composition=${packed}` }
    }

    it('asks about the link that takes the place of the first one, and opens it', async () => {
      const { router, second } = await askAboutLink()

      await router.push(second)
      await flushPromises()
      expect(router.currentRoute.value.fullPath).toBe(second)
      expect(asked()).not.toBeNull()
      useCompositionLossGuard().answer(true)
      await flushPromises()
      await openingEnds()

      expect(currentAtlas()).toBe(EUROPE)
      expect(useUIStore().toasts).toEqual([])
      expect(router.currentRoute.value.fullPath).toBe('/')
    })

    it('closes the question when the address loses its link, and leaves the composition as it is', async () => {
      const { router } = await askAboutLink()

      await router.push('/')
      await flushPromises()

      expect(asked()).toBeNull()
      expect(currentAtlas()).toBe(JAPAN)
      expect(useCompositionEntriesStore().tracedZoneCodes).toEqual(['ZZ-1'])
    })
  })

  describe('the retry of a failed opening', () => {
    const FAILURE = err({ code: 'PRESET_UNKNOWN', presetId: 'none' } as const)
    const message = () => document.querySelector('.toast [class*="alert-error"]')
    const retryButton = () => [...message()?.querySelectorAll('button') ?? []].find(button => button.textContent?.trim() === 'Try again')

    async function retry() {
      vi.useRealTimers()
      retryButton()!.focus()
      retryButton()!.click()
      await openingEnds()
    }

    // The configuration of the atlas of the saved composition does not load
    async function openInFailure(url = '/') {
      const router = await startPage(url, () => {
        vi.spyOn(useAtlasStore(), 'loadAtlas').mockResolvedValueOnce(err({ code: 'JSON_FILE_UNREACHABLE', path: '/configs/atlases/japan.json' }))
      })
      await openingEnds()
      return router
    }

    it('opens the saved composition, removes the message and gives the focus to the page', async () => {
      const text = await saveJapan()
      await openInFailure()
      expect(message()?.textContent).toContain('/configs/atlases/japan.json')
      expect(savedText()).toBe(text)

      await retry()

      expect(message()).toBeNull()
      expect(document.activeElement).toBe(document.querySelector('main'))
      expect(currentAtlas()).toBe(JAPAN)
      expect(useCompositionStore().isEditable).toBe(true)
      expect(useParameterStore().getTerritoryParameters([...useViewStore().activeTerritoryCodes][0]!).scaleMultiplier).toBe(1.75)
      expect(savedText()).toBe(text)
    })

    it('stays possible on the empty map once the message is closed', async () => {
      await saveJapan()
      await openInFailure()
      const buttonOnMap = () => [...document.querySelectorAll<HTMLButtonElement>('main button')].find(button => button.textContent?.trim() === 'Try again')
      expect(buttonOnMap()).toBeUndefined()
      message()!.querySelector<HTMLButtonElement>('[aria-label="Close"]')!.click()
      await flushPromises()
      expect(message()).toBeNull()

      focusTitle.mockClear()
      buttonOnMap()!.click()
      expect(focusTitle).toHaveBeenCalledOnce()
      await openingEnds()

      expect(currentAtlas()).toBe(JAPAN)
      expect(useCompositionStore().isEditable).toBe(true)
      expect(buttonOnMap()).toBeUndefined()
    })

    it('opens the link of the address, then removes it', async () => {
      const text = await saveJapan()
      const router = await openInFailure('/?atlas=europe')
      expect(router.currentRoute.value.fullPath).toBe('/?atlas=europe')

      await retry()

      expect(currentAtlas()).toBe(EUROPE)
      expect(router.currentRoute.value.fullPath).toBe('/')
      expect(savedText()).toBe(text)
    })

    it('shows the message again after another failure', async () => {
      const text = await saveJapan()
      await openInFailure()
      vi.mocked(useAtlasStore().loadAtlas).mockResolvedValueOnce(err({ code: 'JSON_FILE_NETWORK_ERROR', path: '/configs/atlases/japan.json', status: 503 }))

      await retry()

      expect(message()?.textContent).toContain('503')
      expect(retryButton()).toBeDefined()
      expect(savedText()).toBe(text)
    })

    it('opens the saved composition when a change of atlas and the return to the previous atlas both fail', async () => {
      const text = await saveJapan()
      vi.spyOn(PresetLoader, 'loadPreset').mockResolvedValueOnce(FAILURE).mockResolvedValueOnce(FAILURE)
      await useCompositionStore().selectAtlas(EUROPE)
      await flushPromises()

      await retry()

      expect(currentAtlas()).toBe(JAPAN)
      expect(useCompositionStore().isEditable).toBe(true)
      expect(savedText()).toBe(text)
    })

    it('is offered neither on another page nor for another error', async () => {
      const router = await openInFailure()
      await router.push('/about')
      await flushPromises()
      expect(message()).not.toBeNull()
      expect(retryButton()).toBeUndefined()

      await openPage()
      useUIStore().showErrorToast({ code: 'EXPORT_NOT_AVAILABLE' }, 0)
      await nextTick()
      expect(message()).not.toBeNull()
      expect(retryButton()).toBeUndefined()
    })
  })

  describe('the leave of the editor', () => {
    it('writes a change of the delay, and asks nothing', async () => {
      const router = await openPage('/?atlas=japan')
      changeScale(2)

      await router.push('/atlas')

      expect(router.currentRoute.value.path).toBe('/atlas')
      expect(savedAtlas()).toBe(JAPAN)
    })

    it('asks nothing with traced zones, which are saved', async () => {
      const router = await openPage('/?atlas=world')
      useCompositionStore().addZone([[-10, 35], [30, 60]])

      await router.push('/about')

      expect(router.currentRoute.value.path).toBe('/about')
      expect(savedAtlas()).toBe('world')
    })

    it('asks nothing and writes nothing during an opening', async () => {
      const text = await saveJapan()
      const router = await startPage('/?atlas=europe')
      // The state of the link is in the stores, and the geographic data loads
      let endLoad = () => {}
      vi.mocked(useGeoDataStore().loadAllAtlasData).mockImplementation(() => new Promise((resolve) => {
        endLoad = () => resolve(ok(undefined))
      }))
      await vi.waitFor(() => expect(useGeoDataStore().loadAllAtlasData).toHaveBeenCalled())
      await flushPromises()
      expect(useViewStore().activeTerritoryCodes.size).toBeGreaterThan(0)
      expect(useCompositionStore().isInitializing).toBe(true)

      await router.push('/about')

      expect(asked()).toBeNull()
      expect(router.currentRoute.value.path).toBe('/about')
      expect(savedText()).toBe(text)
      endLoad()
      await openingEnds()
      expect(savedText()).toBe(text)
    })

    it('asks nothing for a territory unchecked then checked again', async () => {
      const text = await saveJapan()
      const router = await openPage()
      const code = [...useViewStore().activeTerritoryCodes][0]!
      useCompositionStore().removeTerritoryFromComposite(code)
      await elapse(DELAY - 1)
      useCompositionStore().addTerritoryToComposite(code)
      await nextTick()

      await router.push('/about')

      expect(router.currentRoute.value.path).toBe('/about')
      expect(savedText()).toBe(text)
    })

    it('asks after a failed writing, and stays when the person cancels', async () => {
      const router = await openPage()
      refuseWritings()
      changeScale(2)
      await elapse(DELAY)

      const leave = router.push('/about')
      await flushPromises()
      expect(asked()).toBe('The latest changes could not be saved in this browser. Leaving the page loses them.')
      expect(document.querySelector('.modal-open h2')?.textContent?.trim()).toBe('Leave the editor')
      useCompositionLossGuard().answer(false)
      await leave

      expect(router.currentRoute.value.path).toBe('/')
    })
  })

  describe('the leave of the editor with a saved composition to replace', () => {
    const titles = () => [...document.querySelectorAll('dialog h2')].map(title => title.textContent?.trim())
    const LEAVE = 'Leave the editor'
    const REPLACE = 'Replace the saved composition'
    const MESSAGE = /^The latest changes do not replace the composition saved on \w+ \d+, \d{4}\. Leaving the page loses them\.$/

    async function openLinkOverZones() {
      await openPage('/?atlas=japan')
      useCompositionStore().addZone([[-10, 35], [30, 60]])
      await elapse(DELAY)
      const text = savedText()!
      return { text, router: await openPage('/?atlas=europe') }
    }

    it('asks once on the leave after Do not replace, and leaves the saved composition as it is', async () => {
      const { text, router } = await openLinkOverZones()
      changeScale(2)
      await elapse(DELAY)
      await nextTick()
      expect(titles()).toEqual([REPLACE])
      useSavedCompositionStore().answerReplacement('keep')
      await nextTick()

      const leave = router.push('/about')
      await flushPromises()
      expect(titles()).toEqual([LEAVE])
      expect(asked()).toMatch(MESSAGE)
      useCompositionLossGuard().answer(true)
      await leave

      expect(router.currentRoute.value.path).toBe('/about')
      expect(savedText()).toBe(text)
    })

    it('closes the window of the replacement without answer, which comes back at the next change', async () => {
      const { text, router } = await openLinkOverZones()
      changeScale(2)
      await elapse(DELAY)

      const leave = router.push('/about')
      await flushPromises()
      expect(titles()).toEqual([LEAVE])
      expect(asked()).toMatch(MESSAGE)
      useCompositionLossGuard().answer(false)
      await leave
      await nextTick()
      expect(titles()).toEqual([])
      expect(savedText()).toBe(text)

      changeScale(3)
      await elapse(DELAY)
      await nextTick()
      expect(titles()).toEqual([REPLACE])
    })

    it('shows the confirmation alone when the delay of a change ends under it, and no window on the return', async () => {
      const { router } = await openLinkOverZones()
      changeScale(2)
      await nextTick()

      const leave = router.push('/about')
      await flushPromises()
      await elapse(DELAY)
      await nextTick()
      expect(titles()).toEqual([LEAVE])
      expect(useSavedCompositionStore().isReplacementAsked).toBe(false)
      useCompositionLossGuard().answer(true)
      await leave

      vi.useRealTimers()
      await router.push('/')
      await openingEnds()
      expect(titles()).toEqual([])
      expect(currentAtlas()).toBe(JAPAN)
      expect(useCompositionEntriesStore().tracedZoneCodes).toEqual(['ZZ-1'])
    })

    it('asks nothing after Replace', async () => {
      const { router } = await openLinkOverZones()
      changeScale(2)
      await elapse(DELAY)
      useSavedCompositionStore().answerReplacement('replace')

      await router.push('/about')

      expect(router.currentRoute.value.path).toBe('/about')
      expect(savedAtlas()).toBe(EUROPE)
    })
  })

  describe('an unreadable saved composition', () => {
    const titles = () => [...document.querySelectorAll('dialog h2')].map(title => title.textContent?.trim())
    const closeButton = () => [...document.querySelectorAll<HTMLButtonElement>('dialog .modal-action button')].find(button => button.textContent?.trim() === 'Close')!

    it('stays in the storage under another atlas until its window closes, which gives way to the confirmation of a leave', async () => {
      localStorage.setItem(SAVED_COMPOSITION_KEY, '{')
      const router = await startPage('/')
      await useCompositionStore().selectAtlas(JAPAN)
      await openingEnds()
      const [title] = titles()
      expect(titles()).toHaveLength(1)

      const leave = router.push('/about')
      await flushPromises()
      expect(titles()).toEqual(['Leave the editor'])
      useCompositionLossGuard().answer(false)
      await leave
      await nextTick()
      expect(titles()).toEqual([title])
      expect(savedText()).toBe('{')

      closeButton().click()
      await nextTick()
      expect(titles()).toEqual([])
      expect(savedAtlas()).toBe(JAPAN)
    })
  })

  describe('the return from another page', () => {
    async function leaveAndReturn(router: Router) {
      vi.useRealTimers()
      await router.push('/about')
      await router.push('/')
      await openingEnds()
    }

    it('resumes the composition with its last change', async () => {
      const router = await openPage('/?atlas=world')
      useCompositionStore().addZone([[-10, 35], [30, 60]])

      await leaveAndReturn(router)

      expect(currentAtlas()).toBe('world')
      expect(useCompositionEntriesStore().tracedZoneCodes).toEqual(['ZZ-1'])
    })

    it('resumes the composition saved before a link opened without change', async () => {
      const text = await saveJapan()
      const router = await openPage('/?atlas=europe')
      expect(currentAtlas()).toBe(EUROPE)

      await leaveAndReturn(router)

      expect(currentAtlas()).toBe(JAPAN)
      expect(savedText()).toBe(text)
    })
  })
})
