import { beforeEach, describe, expect, it, vi } from 'vitest'
import { isReactive } from 'vue'
import { startApplication } from '@/__tests__/composite-utils'
import { err, ok } from '@/core/types/result'
import { loadDepartments } from '@/services/data/departments'
import { useAtlasStore } from '@/stores/atlas'
import { useCompositionStore } from '@/stores/composition'
import { useCompositionEntriesStore } from '@/stores/composition-entries'
import { useDepartmentsStore } from '@/stores/departments'
import { useUIStore } from '@/stores/ui'
import { useViewStore } from '@/stores/view'
import { createAtlasId, createTerritoryCode } from '@/types/branded'

vi.mock('@/services/data/departments', () => ({ loadDepartments: vi.fn() }))

const BOUNDARIES: GeoJSON.MultiLineString = { type: 'MultiLineString', coordinates: [[[2, 47], [3, 47]]] }
const ERROR = { code: 'JSON_FILE_UNREACHABLE', path: 'france-departments.json' } as const
const FAILURE = err(ERROR)

// A read that ends when the test gives its result
function holdRead() {
  let end!: (result: Awaited<ReturnType<typeof loadDepartments>>) => void
  vi.mocked(loadDepartments).mockReturnValueOnce(new Promise(resolve => end = resolve))
  return (result: Awaited<ReturnType<typeof loadDepartments>>) => end(result)
}

describe('departments store', () => {
  beforeEach(async () => {
    vi.mocked(loadDepartments).mockReset().mockResolvedValue(ok(BOUNDARIES))
    await startApplication(createAtlasId('france'))
    await useCompositionStore().initializeAtlas()
  })

  it('reads the boundaries once, when the person first shows them', async () => {
    const store = useDepartmentsStore()
    expect(loadDepartments).not.toHaveBeenCalled()
    expect(store.drawn).toBeNull()

    await Promise.all([store.setShown(true), store.setShown(true)])
    expect(store.drawn).toEqual(BOUNDARIES)
    expect(isReactive(store.drawn)).toBe(false)

    await store.setShown(false)
    expect(store.drawn).toBeNull()

    await store.setShown(true)
    expect(store.drawn).toEqual(BOUNDARIES)
    expect(loadDepartments).toHaveBeenCalledOnce()
  })

  it('draws them in the atlas of France only, and again on the way back', async () => {
    const store = useDepartmentsStore()
    await store.setShown(true)

    useAtlasStore().selectedAtlasId = createAtlasId('portugal')
    expect([store.available, store.drawn]).toEqual([false, null])

    useAtlasStore().selectedAtlasId = createAtlasId('france')
    expect([store.available, store.drawn]).toEqual([true, BOUNDARIES])
  })

  it('draws them neither with an unchecked metropolitan France, nor before the end of the read', async () => {
    const store = useDepartmentsStore()
    const end = holdRead()
    const shown = store.setShown(true)
    expect([store.shown, store.drawn]).toEqual([true, null])
    end(ok(BOUNDARIES))
    await shown
    expect(store.drawn).toEqual(BOUNDARIES)

    useViewStore().removeTerritoryFromComposite(createTerritoryCode('FR-MET'))
    expect(store.drawn).toBeNull()

    // The insets of a composition without its entry show the territory
    const entriesStore = useCompositionEntriesStore()
    entriesStore.removeEntry('FR-MET')
    expect(store.drawn).toBeNull()
    entriesStore.addEntry({ code: createTerritoryCode('ZZ-1'), name: 'Paris', bounds: [[1, 48], [4, 50]] }, [])
    expect(store.drawn).toEqual(BOUNDARIES)
  })

  it('switches the setting off with a message when the read fails, and reads again at the next try', async () => {
    const store = useDepartmentsStore()
    vi.mocked(loadDepartments).mockResolvedValueOnce(FAILURE)

    await store.setShown(true)
    expect(store.shown).toBe(false)
    expect(useUIStore().toasts).toMatchObject([{ type: 'error', error: ERROR }])

    await store.setShown(true)
    expect(store.drawn).toEqual(BOUNDARIES)
  })

  it.each([
    ['the person hides them', () => useDepartmentsStore().setShown(false)],
    ['another atlas opens', () => { useAtlasStore().selectedAtlasId = createAtlasId('portugal') }],
  ])('fails without a message when %s during the read', async (_case, leave) => {
    const store = useDepartmentsStore()
    const end = holdRead()
    const shown = store.setShown(true)
    await leave()

    end(FAILURE)
    await shown

    expect(store.shown).toBe(false)
    expect(useUIStore().toasts).toEqual([])
  })
})
