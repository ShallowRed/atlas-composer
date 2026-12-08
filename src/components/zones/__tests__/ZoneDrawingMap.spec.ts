import type { AtlasId, TerritoryCode } from '@/types/branded'
import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { startApplication } from '@/__tests__/composite-utils'
import { err, ok } from '@/core/types/result'
import i18n from '@/i18n'
import { useAppStore } from '@/stores/app'
import { useCompositionStore } from '@/stores/composition'
import { useCompositionEntriesStore } from '@/stores/composition-entries'
import { useGeoDataStore } from '@/stores/geoData'
import { useViewStore } from '@/stores/view'
import ZoneDrawingMap from '../ZoneDrawingMap.vue'

const WORLD: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] }

async function mountMap() {
  i18n.global.locale.value = 'en'
  vi.spyOn(useGeoDataStore(), 'worldCountries').mockResolvedValue(ok(WORLD))
  const wrapper = mount(ZoneDrawingMap, { global: { plugins: [i18n] }, attachTo: document.body })
  await flushPromises()
  // The viewBox of the map is the screen: 960 by 480 pixels
  wrapper.find('svg').element.getScreenCTM = () => new DOMMatrix()
  return wrapper
}

function pointer(type: string, x: number, y: number) {
  return new PointerEvent(type, { clientX: x, clientY: y, button: 0, bubbles: true })
}

// A pixel of the plate carrée of 960 by 480 pixels, at a longitude and a latitude
const pixel = (lon: number, lat: number) => [480 + lon * 960 / 360, 240 - lat * 480 / 180] as const

describe('zoneDrawingMap', () => {
  beforeEach(async () => {
    await startApplication('france' as AtlasId)
    useAppStore().setReady()
    document.body.innerHTML = ''
  })

  it('emits the normalized box of a drag, from any corner', async () => {
    const wrapper = await mountMap()
    const svg = wrapper.find('svg').element
    svg.dispatchEvent(pointer('pointerdown', ...pixel(16, 43.5)))
    svg.dispatchEvent(pointer('pointermove', ...pixel(5, 48.5)))
    svg.dispatchEvent(pointer('pointerup', ...pixel(5, 48.5)))

    expect(wrapper.emitted('draw')).toEqual([[[[5, 43.5], [16, 48.5]]]])
  })

  it('emits nothing for a drag of less than 0.2 degree', async () => {
    const wrapper = await mountMap()
    const svg = wrapper.find('svg').element
    svg.dispatchEvent(pointer('pointerdown', ...pixel(5, 43.5)))
    svg.dispatchEvent(pointer('pointerup', ...pixel(5.1, 48.5)))

    expect(wrapper.emitted('draw')).toBeUndefined()
  })

  it('draws two rectangles for an entry whose box crosses the antimeridian', async () => {
    const code = 'FJ' as TerritoryCode
    useCompositionEntriesStore().setEntries([{ code, name: 'Fiji', bounds: [[177, -21], [-178, -12]] }])
    useViewStore().setActiveTerritories([code])
    const wrapper = await mountMap()

    expect(wrapper.findAll('[data-entry-rect]')).toHaveLength(2)
  })

  it('names each rectangle in its title', async () => {
    const codes = ['ZZ-1', 'ZZ-2'] as TerritoryCode[]
    useCompositionEntriesStore().setEntries(codes.map((code, index) => ({ code, name: `Zone ${index + 1}`, bounds: [[0, 0], [10, 10]] })))
    useViewStore().setActiveTerritories(codes)
    const wrapper = await mountMap()

    expect(wrapper.findAll('[data-entry-rect] title').map(title => title.text())).toEqual(['Zone 1', 'Zone 2'])
  })

  it('draws the box traced for the main map', async () => {
    const code = 'ZZ-1' as TerritoryCode
    useCompositionEntriesStore().setEntries([{ code, name: 'Zone 1', bounds: [[-180, -90], [180, 90]], traced: [[0, 0], [36, 18]] }])
    useViewStore().setActiveTerritories([code])
    const wrapper = await mountMap()

    expect(Number(wrapper.find('[data-entry-rect] rect').attributes('width'))).toBeCloseTo(96)
  })

  it('moves the view with the arrows', async () => {
    const wrapper = await mountMap()
    const group = () => wrapper.find('svg > g').attributes('transform')
    await wrapper.find('svg').trigger('keydown', { key: '+' })
    const zoomed = group()
    await wrapper.find('svg').trigger('keydown', { key: 'ArrowRight' })

    expect(zoomed).not.toBe('translate(0,0) scale(1)')
    expect(group()).not.toBe(zoomed)
  })

  it('emits nothing while an atlas loads', async () => {
    useAppStore().startLoadingAtlas()
    const wrapper = await mountMap()
    const svg = wrapper.find('svg').element
    svg.dispatchEvent(pointer('pointerdown', ...pixel(16, 43.5)))
    svg.dispatchEvent(pointer('pointerup', ...pixel(5, 48.5)))

    expect(wrapper.emitted('draw')).toBeUndefined()
  })

  it('shows a failed read of the world, and reads it again on retry', async () => {
    i18n.global.locale.value = 'en'
    const read = vi.spyOn(useGeoDataStore(), 'worldCountries')
      .mockResolvedValueOnce(err({ code: 'JSON_FILE_UNREACHABLE', path: '/data/world.json' }))
      .mockResolvedValueOnce(ok(WORLD))
    const wrapper = mount(ZoneDrawingMap, { global: { plugins: [i18n] }, attachTo: document.body })
    await flushPromises()
    expect(wrapper.find('[role="alert"]').exists()).toBe(true)

    await wrapper.find('[role="alert"] button').trigger('click')
    await flushPromises()
    expect(read).toHaveBeenCalledTimes(2)
    expect(wrapper.find('svg[role="application"]').exists()).toBe(true)
  })

  it('emits nothing while an atlas initializes', async () => {
    const wrapper = await mountMap()
    useCompositionStore().isInitializing = true
    const svg = wrapper.find('svg').element
    svg.dispatchEvent(pointer('pointerdown', ...pixel(16, 43.5)))
    svg.dispatchEvent(pointer('pointerup', ...pixel(5, 48.5)))

    expect(wrapper.emitted('draw')).toBeUndefined()
  })
})
