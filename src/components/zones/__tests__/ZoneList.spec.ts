import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import { openFreeWorldWithCartographer } from '@/__tests__/composite-utils'
import i18n from '@/i18n'
import { useCompositionStore } from '@/stores/composition'
import { useCompositionEntriesStore } from '@/stores/composition-entries'
import ZoneList from '../ZoneList.vue'

describe('zone list', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('removes a zone, then gives the focus to the zone that follows, or to the heading', async () => {
    i18n.global.locale.value = 'en'
    await openFreeWorldWithCartographer()
    const compositionStore = useCompositionStore()
    const first = compositionStore.addZone([[5, 43.5], [16, 48.5]])
    const second = compositionStore.addZone([[-62, 15.8], [-61, 16.6]])
    const wrapper = mount(ZoneList, { global: { plugins: [i18n] }, attachTo: document.body })
    const removeButton = (code: string) => wrapper.find(`button[data-zone="${code}"]`)
    // The proposal of the free world orders its zones by area, the smallest first
    expect(wrapper.findAll('li').map(row => row.text())).toEqual(['Zone 2', 'Zone 1'])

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
