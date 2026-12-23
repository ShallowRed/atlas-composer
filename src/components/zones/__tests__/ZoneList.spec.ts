import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import { openFreeWorldWithCartographer } from '@/__tests__/composite-utils'
import i18n from '@/i18n'
import { useCompositionStore } from '@/stores/composition'
import { useCompositionEntriesStore } from '@/stores/composition-entries'
import { useUIStore } from '@/stores/ui'
import ZoneList from '../ZoneList.vue'

describe('zone list', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('shows each zone name with its formatted bounds, removes a zone, then gives the focus to the next zone or heading', async () => {
    i18n.global.locale.value = 'en'
    await openFreeWorldWithCartographer()
    const compositionStore = useCompositionStore()
    const first = compositionStore.addZone([[5, 43.5], [16, 48.5]])
    const second = compositionStore.addZone([[-62, 15.8], [-61, 16.6]])
    const wrapper = mount(ZoneList, { global: { plugins: [i18n] }, attachTo: document.body })
    const removeButton = (code: string) => wrapper.find(`button[data-zone="${code}"]`)
    // The proposal of the free world orders its zones by area, the smallest first
    expect(wrapper.findAll('[data-zone-name]').map(name => name.text())).toEqual(['Zone 2', 'Zone 1'])
    expect(wrapper.findAll('[data-zone-bounds]').map(bounds => bounds.text())).toEqual([
      '62° W – 61° W · 15.8° N – 16.6° N',
      '5° E – 16° E · 43.5° N – 48.5° N',
    ])

    const [top, bottom] = [second, first]
    await removeButton(top).trigger('click')
    await nextTick()
    expect(useCompositionEntriesStore().hasEntry(top)).toBe(false)
    expect(document.activeElement).toBe(removeButton(bottom).element)

    await removeButton(bottom).trigger('click')
    await nextTick()
    expect(useCompositionEntriesStore().hasEntry(bottom)).toBe(false)
    expect(document.activeElement).toBe(wrapper.get('h3').element)
    expect(wrapper.text()).toContain('Trace a rectangle on the map or enter its bounds.')
  })

  it('formats zone bounds in French including for the traced main map', async () => {
    i18n.global.locale.value = 'fr'
    await openFreeWorldWithCartographer()
    const compositionStore = useCompositionStore()
    compositionStore.addZone([[-5, 41], [10, 51]])
    const wrapper = mount(ZoneList, { global: { plugins: [i18n] }, attachTo: document.body })

    expect(wrapper.get('[data-zone-bounds]').text()).toBe('5° O – 10° E · 41° N – 51° N')
  })

  it('syncs hover and focus state with uiStore and highlights the externally hovered row', async () => {
    i18n.global.locale.value = 'en'
    await openFreeWorldWithCartographer()
    const compositionStore = useCompositionStore()
    const uiStore = useUIStore()
    const first = compositionStore.addZone([[5, 43.5], [16, 48.5]])
    const second = compositionStore.addZone([[-62, 15.8], [-61, 16.6]])
    const wrapper = mount(ZoneList, { global: { plugins: [i18n] }, attachTo: document.body })
    const rowOf = (code: string) => wrapper.get(`[data-zone-row="${code}"]`)

    await rowOf(first).trigger('pointerenter')
    expect(uiStore.hoveredTerritoryCode).toBe(first)
    expect(rowOf(first).classes()).toContain('bg-base-content/10')
    expect(rowOf(second).classes()).not.toContain('bg-base-content/10')

    await rowOf(first).trigger('pointerleave')
    expect(uiStore.hoveredTerritoryCode).toBeNull()

    await rowOf(second).trigger('focusin')
    expect(uiStore.hoveredTerritoryCode).toBe(second)
    expect(rowOf(second).classes()).toContain('bg-base-content/10')

    await rowOf(second).trigger('focusout', { relatedTarget: document.body })
    expect(uiStore.hoveredTerritoryCode).toBeNull()

    uiStore.setHoveredTerritory(first)
    await nextTick()
    expect(rowOf(first).classes()).toContain('bg-base-content/10')

    wrapper.unmount()
    expect(uiStore.hoveredTerritoryCode).toBeNull()
  })

  it('focuses the preceding zone when the last zone in a list is removed', async () => {
    i18n.global.locale.value = 'en'
    await openFreeWorldWithCartographer()
    const compositionStore = useCompositionStore()
    const first = compositionStore.addZone([[5, 43.5], [16, 48.5]])
    const second = compositionStore.addZone([[-62, 15.8], [-61, 16.6]])
    const wrapper = mount(ZoneList, { global: { plugins: [i18n] }, attachTo: document.body })
    const removeButton = (code: string) => wrapper.find(`button[data-zone="${code}"]`)

    // Order is [second, first]; removing the last item focuses the preceding item
    await removeButton(first).trigger('click')
    await nextTick()

    expect(document.activeElement).toBe(removeButton(second).element)
  })
})
