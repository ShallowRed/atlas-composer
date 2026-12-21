import type { CompositeProjectionConfig, GeoBounds } from '@atlas-composer/specification'
import type { AtlasId, TerritoryCode } from '@/types/branded'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { changeScale, currentAtlas, refuseWritings, SAVED_COMPOSITION_KEY, savedText, startEditor } from '@/__tests__/composite-utils'
import { err } from '@/core/types/result'
import { parseSharedLink } from '@/core/view'
import { PresetLoader } from '@/services/presets/preset-loader'
import { useCompositionStore } from '@/stores/composition'
import { useCompositionEntriesStore } from '@/stores/composition-entries'
import { useGeoDataStore } from '@/stores/geoData'
import { useParameterStore } from '@/stores/parameters'
import { useSavedCompositionStore } from '@/stores/saved-composition'
import { useUIStore } from '@/stores/ui'
import { useViewStore } from '@/stores/view'

const JAPAN = 'japan' as AtlasId
const PORTUGAL = 'portugal' as AtlasId
const EUROPE = 'europe' as AtlasId
const BOX: GeoBounds = [[-10, 35], [30, 60]]
const NOW = Date.parse('2026-12-21T10:00:00.000Z')
const DAY = 24 * 60 * 60 * 1000
const FAILURE = err({ code: 'PRESET_UNKNOWN', presetId: 'none' } as const)

const savedFile = () => JSON.parse(savedText()!) as CompositeProjectionConfig
const scaleOf = (code: TerritoryCode) => useParameterStore().getTerritoryParameters(code).scaleMultiplier

// A page load: new stores, then the opening of the editor at an address
async function openPage(query: Record<string, string> = {}): Promise<boolean> {
  await startEditor()
  return useCompositionStore().startMapView(parseSharedLink(query))
}

// The atlas japan with a changed scale, saved at the given date
async function saveJapan(date = NOW): Promise<{ code: TerritoryCode, text: string }> {
  vi.setSystemTime(date)
  await openPage({ atlas: JAPAN })
  const code = changeScale(1.75)
  useSavedCompositionStore().save()
  vi.setSystemTime(NOW)
  return { code, text: savedText()! }
}

const storageToasts = () => useUIStore().toasts.filter(toast => 'error' in toast && toast.error.code === 'STORAGE_WRITE_FAILED')

describe('the saved composition', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: NOW })
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  describe('at the opening of the editor', () => {
    it('is resumed on its atlas, with its adjusted territory', async () => {
      const { code } = await saveJapan()

      expect(await openPage()).toBe(true)

      expect(currentAtlas()).toBe(JAPAN)
      expect(scaleOf(code)).toBe(1.75)
    })

    it('stays as it is under a link with a valid atlas, during and after its opening', async () => {
      const { text } = await saveJapan()
      // The stores of a page that already opened the editor hold a cartographer, so the export answers during the opening
      await openPage()
      const texts = new Set<string | null>()
      const loadPreset = PresetLoader.loadPreset.bind(PresetLoader)
      vi.spyOn(PresetLoader, 'loadPreset').mockImplementation(async (id) => {
        useSavedCompositionStore().save()
        texts.add(savedText())
        const preset = await loadPreset(id)
        useSavedCompositionStore().save()
        texts.add(savedText())
        return preset
      })

      await useCompositionStore().startMapView(parseSharedLink({ atlas: PORTUGAL }))
      useSavedCompositionStore().save()

      expect(currentAtlas()).toBe(PORTUGAL)
      expect([...texts, savedText()]).toEqual([text, text])
    })

    it('gives way to a link to its own atlas', async () => {
      const { code, text } = await saveJapan()

      await openPage({ atlas: JAPAN })

      expect(scaleOf(code)).not.toBe(1.75)
      expect(savedText()).toBe(text)
    })

    it('is replaced by the first change after a link', async () => {
      await saveJapan()
      await openPage({ atlas: PORTUGAL })

      changeScale(2)
      useSavedCompositionStore().save()

      expect(savedFile().metadata.atlasId).toBe(PORTUGAL)
    })

    it('is resumed under a link without a valid atlas, whose territories are ignored', async () => {
      const { code } = await saveJapan()

      await openPage({ atlas: 'atlantis', t: JSON.stringify({ [`s_${code}`]: 3 }) })

      expect(currentAtlas()).toBe(JAPAN)
      expect(scaleOf(code)).toBe(1.75)
    })

    it('is resumed 29 days after its last writing', async () => {
      await saveJapan(NOW - 29 * DAY)

      await openPage()

      expect(currentAtlas()).toBe(JAPAN)
    })

    it.each([
      ['without link, on the preset of the current atlas', {}, 'france'],
      ['with a link', { atlas: PORTUGAL }, PORTUGAL],
    ])('is removed 31 days after its last writing, %s, without message', async (_title, query: Record<string, string>, opened) => {
      await saveJapan(NOW - 31 * DAY)

      await openPage(query)

      expect(currentAtlas()).toBe(opened)
      expect(savedText()).toBeNull()
      expect(useUIStore().toasts).toEqual([])
    })

    it.each([
      ['that is not JSON', () => '{', 'france'],
      ['without date', ({ metadata: { exportDate: _date, ...metadata }, ...file }: CompositeProjectionConfig) => JSON.stringify({ ...file, metadata }), JAPAN],
      ['that the specification refuses', (file: CompositeProjectionConfig) => JSON.stringify({ ...file, unknown: true }), JAPAN],
    ])('opens the preset for a text %s, which stays in the storage', async (_title, spoil, opened) => {
      const { code } = await saveJapan()
      const text = spoil(savedFile())
      localStorage.setItem(SAVED_COMPOSITION_KEY, text)

      expect(await openPage()).toBe(true)

      expect(currentAtlas()).toBe(opened)
      expect(useViewStore().activeTerritoryCodes.size).toBeGreaterThan(0)
      expect(scaleOf(code)).not.toBe(1.75)
      expect(savedText()).toBe(text)
    })

    it('is ignored when the browser refuses its reading', async () => {
      vi.stubGlobal('localStorage', { getItem: () => {
        throw new DOMException('refused', 'SecurityError')
      } })

      expect(await openPage()).toBe(true)
      expect(currentAtlas()).toBe('france')
    })
  })

  describe('after an opening or a change of atlas', () => {
    it('is not written by an opening, nor by another export of the same state', async () => {
      await openPage()
      vi.setSystemTime(NOW + 1000)
      useSavedCompositionStore().save()
      expect(savedText()).toBeNull()

      changeScale(2)
      useSavedCompositionStore().save()
      const text = savedText()
      vi.setSystemTime(NOW + 2000)
      useSavedCompositionStore().save()

      expect(text).not.toBeNull()
      expect(savedText()).toBe(text)
    })

    it('is written by a change of atlas that succeeds', async () => {
      await openPage()

      await useCompositionStore().selectAtlas(JAPAN)

      expect(savedFile().metadata.atlasId).toBe(JAPAN)
    })

    it('is not written by a change of atlas that fails, nor by the preset that the editor opens again', async () => {
      const { text } = await saveJapan()
      await openPage()
      vi.spyOn(PresetLoader, 'loadPreset').mockResolvedValueOnce(FAILURE)

      await useCompositionStore().selectAtlas(PORTUGAL)

      expect(currentAtlas()).toBe(JAPAN)
      expect(savedText()).toBe(text)
      expect(useSavedCompositionStore().isUnsaved).toBe(false)

      changeScale(2)
      useSavedCompositionStore().save()
      expect(savedText()).not.toBe(text)
    })

    it.each([
      ['an atlas', () => useCompositionStore().selectAtlas(PORTUGAL)],
      ['the free world', () => useCompositionStore().openFreeWorld()],
    ])('takes the last change before a failed change to %s', async (_title, open) => {
      await saveJapan()
      changeScale(2)
      vi.spyOn(useGeoDataStore(), 'reinitialize').mockResolvedValueOnce(FAILURE as never)

      await open()

      expect(currentAtlas()).toBe(JAPAN)
      expect(savedFile().territories[0].projection.parameters.scaleMultiplier).toBe(2)
    })

    it('takes the changes that follow an opening superseded by another one, which alone ends as opened', async () => {
      await startEditor()
      const superseded = useCompositionStore().startMapView(parseSharedLink({ atlas: PORTUGAL }))
      const latest = useCompositionStore().startMapView(parseSharedLink({ atlas: JAPAN }))

      expect(await Promise.all([superseded, latest])).toEqual([false, true])
      expect(savedText()).toBeNull()

      changeScale(2)
      useSavedCompositionStore().save()
      expect(savedFile().metadata.atlasId).toBe(JAPAN)
    })

    it('takes the changes that follow a failed opening', async () => {
      await startEditor()
      vi.spyOn(PresetLoader, 'loadPreset').mockResolvedValueOnce(FAILURE)
      expect(await useCompositionStore().startMapView()).toBe(false)
      expect(savedText()).toBeNull()

      await useCompositionStore().selectAtlas(JAPAN)
      changeScale(2)
      useSavedCompositionStore().save()

      expect(savedFile().metadata.atlasId).toBe(JAPAN)
      expect(savedFile().territories[0].projection.parameters.scaleMultiplier).toBe(2)
    })

    it('is written once by the last of two overlapping changes of atlas, and takes the changes that follow', async () => {
      await openPage()
      const setItem = vi.fn()
      vi.stubGlobal('localStorage', { getItem: () => null, setItem, removeItem: vi.fn() })

      await Promise.all([useCompositionStore().selectAtlas(JAPAN), useCompositionStore().selectAtlas(PORTUGAL)])
      expect(setItem.mock.calls.map(([, text]) => JSON.parse(text).metadata.atlasId)).toEqual([PORTUGAL])

      changeScale(2)
      useSavedCompositionStore().save()
      expect(setItem).toHaveBeenCalledTimes(2)
    })
  })

  describe('without a file to write', () => {
    it('stays as it is when the export is not available', async () => {
      const { text } = await saveJapan()
      useGeoDataStore().cartographer = null
      changeScale(2)
      useSavedCompositionStore().markChanged()

      useSavedCompositionStore().save()

      expect(savedText()).toBe(text)
      expect(useSavedCompositionStore().isUnsaved).toBe(false)
    })

    it('is removed by the opening of the free world, and comes back with its first zone', async () => {
      await saveJapan()

      await useCompositionStore().openFreeWorld()
      expect(savedText()).toBeNull()

      useCompositionStore().addZone(BOX)
      useSavedCompositionStore().save()
      expect(savedFile().metadata.atlasId).toBe('world')
    })

    it('is removed once every entry is unchecked, a traced zone included', async () => {
      await saveJapan()
      useCompositionStore().addZone(BOX)
      useSavedCompositionStore().save()

      for (const code of [...useViewStore().activeTerritoryCodes]) {
        useCompositionStore().removeTerritoryFromComposite(code)
      }
      useSavedCompositionStore().markChanged()
      useSavedCompositionStore().save()

      expect(savedText()).toBeNull()
      expect(useSavedCompositionStore().isUnsaved).toBe(false)
    })
  })

  it('shows its message at the first failed writing of a series, then again after a successful one', async () => {
    await openPage()
    refuseWritings()
    changeScale(2)
    useSavedCompositionStore().save()
    changeScale(3)
    useSavedCompositionStore().save()

    expect(storageToasts()).toHaveLength(1)
    expect(storageToasts()[0]).toMatchObject({ error: { quotaExceeded: true } })
    expect(useSavedCompositionStore().isUnsaved).toBe(true)

    vi.unstubAllGlobals()
    useSavedCompositionStore().save()
    expect(savedText()).not.toBeNull()
    expect(useSavedCompositionStore().isUnsaved).toBe(false)

    refuseWritings()
    changeScale(4)
    useSavedCompositionStore().save()
    expect(storageToasts()).toHaveLength(2)
  })

  it('leaves a change of atlas usable when the browser refuses its writing', async () => {
    await openPage()
    refuseWritings()

    await useCompositionStore().selectAtlas(JAPAN)

    expect(currentAtlas()).toBe(JAPAN)
    expect(storageToasts()).toHaveLength(1)
    expect(useSavedCompositionStore().isUnsaved).toBe(true)
  })

  it('gives back the zones of a layout as such, apart from the traced ones', async () => {
    await openPage({ atlas: EUROPE })
    useCompositionStore().addZone([[100, -45], [155, -10]])
    useSavedCompositionStore().save()

    await openPage()

    expect(useCompositionEntriesStore().layoutZoneCodes).toEqual(['ZZ-1'])
    expect(useCompositionEntriesStore().tracedZoneCodes).toEqual(['ZZ-2'])
  })
})
