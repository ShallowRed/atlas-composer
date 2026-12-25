import type { CompositeProjectionConfig, GeoBounds } from '@atlas-composer/specification'
import type { AtlasId, TerritoryCode } from '@/types/branded'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { changeScale, currentAtlas, openLinkOf, refuseWritings, SAVED_COMPOSITION_KEY, savedText, startEditor } from '@/__tests__/composite-utils'
import { err } from '@/core/types/result'
import { parseSharedLink } from '@/core/view'
import { PresetLoader } from '@/services/presets/preset-loader'
import { useAtlasStore } from '@/stores/atlas'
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

// The atlas japan with traced zones, saved
async function saveZones(boxes: GeoBounds[] = [BOX]): Promise<string> {
  await openPage({ atlas: JAPAN })
  boxes.forEach(box => useCompositionStore().addZone(box))
  useSavedCompositionStore().save()
  return savedText()!
}

// A page load whose opening fails before the application of the saved composition
async function openInFailure(query: Record<string, string> = {}) {
  await startEditor()
  vi.spyOn(useAtlasStore(), 'loadAtlas').mockResolvedValueOnce(err({ code: 'JSON_FILE_UNREACHABLE', path: '/configs/atlases/japan.json' }))
  expect(await useCompositionStore().startMapView(parseSharedLink(query))).toBe(false)
}

function changeAndSave(options?: { leaving: boolean }) {
  changeScale(2)
  useSavedCompositionStore().markChanged()
  useSavedCompositionStore().save(options)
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
      ['that is not JSON', () => '{', 'france', { atlasId: null, date: null }],
      ['of an unknown atlas', (file: CompositeProjectionConfig) => JSON.stringify({ ...file, metadata: { ...file.metadata, atlasId: 'atlantis' } }), 'france', { atlasId: null, date: NOW }],
      ['without date', ({ metadata: { exportDate: _date, ...metadata }, ...file }: CompositeProjectionConfig) => JSON.stringify({ ...file, metadata }), JAPAN, { atlasId: JAPAN, date: null }],
      ['that the specification refuses', (file: CompositeProjectionConfig) => JSON.stringify({ ...file, unknown: true }, null, 1), JAPAN, { atlasId: JAPAN, date: NOW }],
    ])('opens the preset for a text %s, which stays in the storage and is offered as it is', async (_title, spoil, opened, metadata) => {
      const { code } = await saveJapan()
      const text = spoil(savedFile())
      localStorage.setItem(SAVED_COMPOSITION_KEY, text)

      expect(await openPage()).toBe(true)

      expect(currentAtlas()).toBe(opened)
      expect(useViewStore().activeTerritoryCodes.size).toBeGreaterThan(0)
      expect(scaleOf(code)).not.toBe(1.75)
      expect(savedText()).toBe(text)
      expect(useSavedCompositionStore().unreadable).toEqual({ text, ...metadata })
    })

    it('is offered under a link when its text is unreadable, and no more once a readable one opens', async () => {
      localStorage.setItem(SAVED_COMPOSITION_KEY, '{')
      await openPage({ atlas: JAPAN })
      expect(currentAtlas()).toBe(JAPAN)
      expect(useSavedCompositionStore().unreadable?.text).toBe('{')

      useSavedCompositionStore().dismissUnreadable()
      expect(savedText()).toBe('{')

      changeAndSave()
      await useCompositionStore().startMapView()
      expect(currentAtlas()).toBe(JAPAN)
      expect(useSavedCompositionStore().unreadable).toBeNull()
    })

    it.each([
      ['a text that is not JSON', async () => '{'],
      ['a file with traced zones that the specification refuses', async () => JSON.stringify({ ...JSON.parse(await saveZones()), unknown: true })],
    ])('stays as it is when another atlas is chosen during the opening of %s, until its window closes', async (_title, spoil) => {
      const text = await spoil()
      localStorage.setItem(SAVED_COMPOSITION_KEY, text)
      await startEditor()
      const store = useSavedCompositionStore()
      const loadPreset = PresetLoader.loadPreset.bind(PresetLoader)
      let change: Promise<void> | undefined
      vi.spyOn(PresetLoader, 'loadPreset').mockImplementation((id) => {
        change ??= useCompositionStore().selectAtlas(PORTUGAL)
        return loadPreset(id)
      })

      await useCompositionStore().startMapView()
      await change

      expect(currentAtlas()).toBe(PORTUGAL)
      expect(savedText()).toBe(text)
      expect(store.unreadable?.text).toBe(text)
      expect(store.pendingReplacement).toBeNull()
      expect(store.isReplacementAsked).toBe(false)
      expect(store.isUnsaved).toBe(true)

      store.dismissUnreadable()
      expect(savedFile().metadata.atlasId).toBe(PORTUGAL)
      expect(store.isUnsaved).toBe(false)
    })

    it('is offered, and replaced without question, when the specification refuses a file with traced zones', async () => {
      const text = JSON.stringify({ ...JSON.parse(await saveZones()), unknown: true })
      localStorage.setItem(SAVED_COMPOSITION_KEY, text)

      await openPage()
      expect(useSavedCompositionStore().unreadable?.text).toBe(text)
      useSavedCompositionStore().dismissUnreadable()
      expect(savedText()).toBe(text)
      changeAndSave()

      expect(useSavedCompositionStore().isReplacementAsked).toBe(false)
      expect(savedText()).not.toBe(text)
    })

    it('is still offered when the atlas chosen during its opening and the return to the previous one both fail', async () => {
      const { text: readable } = await saveJapan()
      const text = JSON.stringify({ ...JSON.parse(readable), unknown: true })
      localStorage.setItem(SAVED_COMPOSITION_KEY, text)
      await startEditor()
      let change: Promise<void> | undefined
      vi.spyOn(PresetLoader, 'loadPreset').mockImplementation(async () => {
        change ??= useCompositionStore().selectAtlas(PORTUGAL)
        return FAILURE
      })

      await useCompositionStore().startMapView()
      await change

      expect(useCompositionStore().hasOpeningFailed).toBe(true)
      expect(useSavedCompositionStore().unreadable?.text).toBe(text)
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

  it('keeps the last file that the editor can reopen, and takes the changes that follow', async () => {
    await openPage()
    await useCompositionStore().openFreeWorld()
    useCompositionStore().addZone(BOX)
    useSavedCompositionStore().save()
    const text = savedText()!
    const code = useCompositionEntriesStore().zoneCodes[0]!
    const translateOffset = useParameterStore().getTerritoryParameters(code).translateOffset!

    useParameterStore().setTerritoryParameter(code, 'translateOffset', [Number.NaN, 0])
    useSavedCompositionStore().save()

    expect(savedText()).toBe(text)
    expect(useSavedCompositionStore().isUnsaved).toBe(true)
    expect(storageToasts()).toHaveLength(1)

    useParameterStore().setTerritoryParameter(code, 'translateOffset', [translateOffset[0] + 10, translateOffset[1]])
    useSavedCompositionStore().save()

    expect(savedText()).not.toBe(text)
    expect(useSavedCompositionStore().isUnsaved).toBe(false)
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

  describe('with traced zones that the editor did not open', () => {
    const store = () => useSavedCompositionStore()

    it('stays as it is under a link until the answer to the first change', async () => {
      const text = await saveZones([BOX, [[100, -45], [155, -10]]])
      await openPage({ atlas: PORTUGAL })
      expect(store().pendingReplacement).toEqual({ text, atlasId: JAPAN, date: NOW, tracedZoneCount: 2 })
      expect(store().isReplacementAsked).toBe(false)

      changeAndSave()

      expect(store().isReplacementAsked).toBe(true)
      expect(store().isUnsaved).toBe(true)
      expect(savedText()).toBe(text)
    })

    it.each([
      ['readable', (packed: string) => packed],
      ['unreadable', (packed: string) => packed.slice(0, -20)],
    ])('stays as it is under a link that holds a composition, %s, until the answer to the first change', async (_title, change) => {
      const text = await saveZones()

      expect(await openLinkOf(savedFile(), { change })).toBe(true)
      expect(savedText()).toBe(text)
      expect(store().unreadable).toBeNull()
      expect(store().pendingReplacement?.text).toBe(text)

      changeAndSave()
      expect(store().isReplacementAsked).toBe(true)
      expect(savedText()).toBe(text)
    })

    it('is replaced on Replace, then by each change without question', async () => {
      await saveZones()
      await openPage({ atlas: PORTUGAL })
      changeAndSave()

      store().answerReplacement('replace')

      expect(savedFile().metadata.atlasId).toBe(PORTUGAL)
      expect(store().isUnsaved).toBe(false)
      changeScale(3)
      store().save()
      expect(store().isReplacementAsked).toBe(false)
      expect(savedFile().territories[0].projection.parameters.scaleMultiplier).toBe(3)
    })

    it('stays as it is on Do not replace, for the changes and the changes of atlas that follow, until the next opening', async () => {
      const text = await saveZones()
      await openPage({ atlas: PORTUGAL })
      changeAndSave()

      store().answerReplacement('keep')
      changeScale(3)
      store().save()
      await useCompositionStore().selectAtlas(EUROPE)

      expect(store().isReplacementAsked).toBe(false)
      expect(store().isUnsaved).toBe(true)
      expect(savedText()).toBe(text)

      await useCompositionStore().startMapView(parseSharedLink({ atlas: PORTUGAL }))
      expect(store().isUnsaved).toBe(false)
      changeAndSave()
      expect(store().isReplacementAsked).toBe(true)
    })

    it('stays as it is without question when the person leaves, and the next change asks', async () => {
      const text = await saveZones()
      await openPage({ atlas: PORTUGAL })

      changeAndSave({ leaving: true })
      expect(store().isReplacementAsked).toBe(false)
      expect(store().isUnsaved).toBe(true)
      expect(savedText()).toBe(text)

      store().save()
      expect(store().isReplacementAsked).toBe(true)
    })

    it('is neither replaced nor asked about when a link opens without change', async () => {
      const text = await saveZones()
      await openPage({ atlas: PORTUGAL })

      store().save()

      expect(store().isReplacementAsked).toBe(false)
      expect(store().isUnsaved).toBe(false)
      expect(savedText()).toBe(text)
    })

    it('is asked about by the removal of the last territory, which would erase it', async () => {
      const text = await saveZones()
      await openPage({ atlas: PORTUGAL })

      useViewStore().setActiveTerritories([])
      store().save()

      expect(store().isReplacementAsked).toBe(true)
      expect(savedText()).toBe(text)
    })

    it('is asked about after a failed opening, by a change of atlas, and stays as it is before the answer', async () => {
      const text = await saveZones()
      await openInFailure()
      expect(store().isReplacementAsked).toBe(false)

      await useCompositionStore().selectAtlas(PORTUGAL)

      expect(currentAtlas()).toBe(PORTUGAL)
      expect(store().isReplacementAsked).toBe(true)
      expect(store().isUnsaved).toBe(true)
      expect(savedText()).toBe(text)

      store().answerReplacement('replace')
      expect(savedFile().metadata.atlasId).toBe(PORTUGAL)
    })

    it.each([
      ['its own atlas', {}],
      ['a link and Do not replace', { atlas: PORTUGAL }],
    ])('is asked about after %s, once a change of atlas and the return to the previous one both fail', async (_title, query: Record<string, string>) => {
      const text = await saveZones()
      await openPage(query)
      if (query.atlas) {
        changeAndSave()
        store().answerReplacement('keep')
      }
      vi.spyOn(PresetLoader, 'loadPreset').mockResolvedValueOnce(FAILURE).mockResolvedValueOnce(FAILURE)

      await useCompositionStore().selectAtlas(EUROPE)
      expect(useCompositionStore().hasOpeningFailed).toBe(true)
      expect(store().isReplacementAsked).toBe(false)
      await useCompositionStore().selectAtlas('france' as AtlasId)

      expect(currentAtlas()).toBe('france')
      expect(store().isReplacementAsked).toBe(true)
      expect(savedText()).toBe(text)
    })

    it('is no longer asked about after an opening that finds no saved composition', async () => {
      await saveZones()
      await openPage({ atlas: PORTUGAL })
      changeAndSave()
      localStorage.clear()

      await useCompositionStore().startMapView(parseSharedLink({ atlas: PORTUGAL }))

      expect(store().isReplacementAsked).toBe(false)
      expect(store().pendingReplacement).toBeNull()
    })

    it('is asked about when another atlas supersedes its opening', async () => {
      const text = await saveZones()
      await startEditor()
      const superseded = useCompositionStore().startMapView()
      await useCompositionStore().selectAtlas(PORTUGAL)
      await superseded

      expect(store().isReplacementAsked).toBe(true)
      expect(savedText()).toBe(text)
    })

    it('is replaced without question once it is resumed, by a new try after a failure too', async () => {
      const text = await saveZones()
      await openInFailure()
      await useCompositionStore().startMapView()
      expect(useCompositionEntriesStore().tracedZoneCodes).toEqual(['ZZ-1'])
      expect(store().pendingReplacement).toBeNull()

      changeAndSave()

      expect(store().isReplacementAsked).toBe(false)
      expect(savedText()).not.toBe(text)
    })

    it.each([
      ['a link', () => openPage({ atlas: PORTUGAL })],
      ['a failed opening', async () => {
        await openInFailure()
        await useCompositionStore().selectAtlas(PORTUGAL)
      }],
    ])('is replaced without question after %s when it holds the zone of a layout only', async (_title, open) => {
      await openPage({ atlas: EUROPE })
      changeAndSave()

      await open()
      changeAndSave()

      expect(store().isReplacementAsked).toBe(false)
      expect(savedFile().metadata.atlasId).toBe(PORTUGAL)
    })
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
