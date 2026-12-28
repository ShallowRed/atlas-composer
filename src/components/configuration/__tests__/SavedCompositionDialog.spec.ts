import type { VueWrapper } from '@vue/test-utils'
import type { AtlasId } from '@/types/branded'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import i18n from '@/i18n'
import { useCompositionStore } from '@/stores/composition'
import { useSavedCompositionStore } from '@/stores/saved-composition'
import { useTelemetryStore } from '@/stores/telemetry'
import { useUIStore } from '@/stores/ui'
import { downloadBlob } from '@/utils/download'
import SavedCompositionDialog from '../SavedCompositionDialog.vue'

vi.mock('@/utils/download')

const TEXT = '{ "metadata": {"atlasId":"japan"},\n "name": "Réunion" }'
const SAVED = { text: TEXT, atlasId: 'japan' as AtlasId, date: new Date(2026, 11, 3, 0, 30).getTime() }

let wrapper: VueWrapper

const dialog = () => document.querySelector('dialog')
const message = () => dialog()?.querySelector('p')?.textContent
const button = (name: string) => [...dialog()!.querySelectorAll('button')].find(element => element.textContent?.trim() === name)!

async function settle() {
  await nextTick()
  await nextTick()
}

async function showUnreadable(saved: Partial<typeof SAVED> | { atlasId: null, date: null } = {}) {
  useSavedCompositionStore().unreadable = { ...SAVED, ...saved }
  await settle()
}

async function askReplacement(tracedZoneCount = 1) {
  useSavedCompositionStore().pendingReplacement = { ...SAVED, tracedZoneCount }
  useSavedCompositionStore().isReplacementAsked = true
  await settle()
}

async function downloaded() {
  const [blob, name] = vi.mocked(downloadBlob).mock.lastCall!
  return { text: await blob.text(), name }
}

describe('the windows of the saved composition', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    i18n.global.locale.value = 'en'
    vi.mocked(downloadBlob).mockReset()
    wrapper = mount(SavedCompositionDialog, { global: { plugins: [i18n] }, attachTo: document.body })
  })

  afterEach(() => wrapper.unmount())

  describe('of an unreadable composition', () => {
    it('opens once the opening ends, with the focus on Download', async () => {
      useCompositionStore().isInitializing = true
      await showUnreadable()
      expect(dialog()).toBeNull()

      useCompositionStore().isInitializing = false
      await settle()

      expect(message()).toContain('The composition saved on December 3, 2026 does not open')
      expect(document.activeElement).toBe(button('Download'))
    })

    it('downloads the text as it is, then closes', async () => {
      await showUnreadable()

      button('Download').click()
      await settle()

      expect(await downloaded()).toEqual({ text: TEXT, name: 'saved-composition-japan-2026-12-03.json' })
      expect(dialog()).toBeNull()
    })

    it('stays open after a failed download, and reports its exception', async () => {
      const unexpected = new Error('Unexpected')
      const reportError = vi.spyOn(useTelemetryStore(), 'reportError')
      vi.mocked(downloadBlob).mockImplementation(() => {
        throw unexpected
      })
      await showUnreadable()

      button('Download').click()
      await settle()

      expect(dialog()).not.toBeNull()
      expect(useUIStore().toasts).toMatchObject([{ type: 'error' }])
      expect(reportError.mock.calls).toEqual([[unexpected]])
    })

    it('names neither the date nor the atlas that the text does not give', async () => {
      await showUnreadable({ atlasId: null, date: null })
      expect(message()).toContain('The composition saved in this browser does not open')

      button('Download').click()

      expect((await downloaded()).name).toBe('saved-composition-unknown.json')
    })

    it.each([
      ['Escape', () => dialog()!.close()],
      ['a click outside', () => dialog()!.click()],
      ['Close', () => button('Close').click()],
    ])('closes for good on %s', async (_title, close) => {
      await showUnreadable()

      close()
      await settle()

      expect(dialog()).toBeNull()
      expect(useSavedCompositionStore().unreadable).toBeNull()
      expect(downloadBlob).not.toHaveBeenCalled()
    })
  })

  describe('of a replacement', () => {
    it.each([
      ['en', 1, 'The editor is about to replace the composition saved on December 3, 2026, which contains one traced zone.'],
      ['en', 3, 'The editor is about to replace the composition saved on December 3, 2026, which contains traced zones.'],
      ['fr', 1, 'L\'éditeur va remplacer la composition gardée le 3 décembre 2026, qui contient une zone tracée.'],
      ['fr', 3, 'L\'éditeur va remplacer la composition gardée le 3 décembre 2026, qui contient des zones tracées.'],
    ] as const)('says in %s that it replaces %i traced zones', async (locale, count, text) => {
      i18n.global.locale.value = locale

      await askReplacement(count)

      expect(message()).toBe(text)
    })

    it('has the focus on Download, which leaves it open without answer', async () => {
      await askReplacement()
      expect(document.activeElement).toBe(button('Download'))

      button('Download').click()
      await settle()

      expect(await downloaded()).toEqual({ text: TEXT, name: 'saved-composition-japan-2026-12-03.json' })
      expect(dialog()).not.toBeNull()
      expect(useSavedCompositionStore().isReplacementKept).toBe(false)
    })

    it.each([
      ['Escape', () => dialog()!.close()],
      ['a click outside', () => dialog()!.click()],
      ['the cross', () => dialog()!.querySelector<HTMLButtonElement>('[aria-label="Close"]')!.click()],
      ['Do not replace', () => button('Do not replace').click()],
    ])('keeps the saved composition on %s', async (_title, close) => {
      await askReplacement()

      close()
      await settle()

      expect(dialog()).toBeNull()
      expect(useSavedCompositionStore().isReplacementKept).toBe(true)
      expect(useSavedCompositionStore().pendingReplacement).not.toBeNull()
    })

    it('accepts the replacement on Replace', async () => {
      await askReplacement()

      button('Replace').click()
      await settle()

      expect(dialog()).toBeNull()
      expect(useSavedCompositionStore().isReplacementKept).toBe(false)
      expect(useSavedCompositionStore().pendingReplacement).toBeNull()
    })

    it.each([
      ['a cancelled touch', 'pointercancel'],
      ['a move without button, after a lost release', 'pointermove'],
    ])('opens on %s', async (_title, type) => {
      window.dispatchEvent(new PointerEvent('pointerdown', { buttons: 1 }))
      await askReplacement()
      expect(dialog()).toBeNull()

      window.dispatchEvent(new PointerEvent(type, { buttons: 0 }))
      await settle()

      expect(dialog()).not.toBeNull()
    })

    it('waits for the release of the pointer, then stays open under the next press', async () => {
      window.dispatchEvent(new PointerEvent('pointerdown', { buttons: 1 }))
      await askReplacement()
      window.dispatchEvent(new PointerEvent('pointermove', { buttons: 1 }))
      await settle()
      expect(dialog()).toBeNull()

      window.dispatchEvent(new PointerEvent('pointerup', { buttons: 0 }))
      await settle()
      expect(dialog()).not.toBeNull()

      window.dispatchEvent(new PointerEvent('pointerdown', { buttons: 1 }))
      await settle()
      expect(dialog()).not.toBeNull()
    })
  })
})
