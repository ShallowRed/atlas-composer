import type { TerritoryMeasure } from '@/core/measures'
import { mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { afterEach, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { stubWorldTopology } from '@/__tests__/test-utils'
import DistanceMap from '@/components/atlases/DistanceMap.vue'
import i18n from '@/i18n'

// jsdom has no layout: the map has the width of a phone, and is on the screen
vi.mock('@vueuse/core', async importOriginal => ({
  ...await importOriginal<typeof import('@vueuse/core')>(),
  useElementSize: () => ({ width: ref(293) }),
  useIntersectionObserver: (_target: unknown, callback: (entries: unknown[]) => void) => {
    queueMicrotask(() => callback([{ isIntersecting: true }]))
    return { stop: () => {} }
  },
}))

function measure(code: string, centroid: [number, number]): TerritoryMeasure {
  return { code, codes: [code], areaKm2: 1, centroid, shownShare: 1, frames: [{ code, pixelsPerKm: 1, anchor: [0, 0] }] }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

it('draws the reference and the territories, and names at the choice one whose name has no free place', async () => {
  stubWorldTopology()
  const longName = 'A territory whose name is longer than the width of the map'
  const territories = [measure('Azores', [-27.2, 38.4]), measure(longName, [55.5, -21.1])]
  const wrapper = mount(DistanceMap, {
    props: { reference: measure('France', [2.45, 46.6]), territories, selected: undefined, nameOf: (code: string) => code },
    global: { plugins: [createPinia(), i18n] },
  })
  await vi.waitFor(() => expect(wrapper.findAll('.place')).toHaveLength(3))
  expect(wrapper.findAll('.place title').map(title => title.text())).toEqual(['France', 'Azores', longName])
  expect(wrapper.findAll('.place text').map(name => name.text())).toEqual(['France', 'Azores'])

  await wrapper.findAll('.place').at(-1)!.trigger('click')
  expect(wrapper.emitted('select')).toEqual([[longName]])

  await wrapper.setProps({ selected: territories[1] })
  expect(wrapper.findAll('.place text').map(name => name.text())).toEqual(['France', 'Azores', longName])

  await wrapper.setProps({ selected: territories[0] })
  expect(wrapper.findAll('.place text').map(name => name.text())).toEqual(['France', 'Azores'])
  expect(wrapper.findAll('.place').at(-1)!.get('title').text()).toBe('Azores')
})
