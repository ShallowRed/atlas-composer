import { mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { afterEach, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { BASEMAP_SOURCE_DEFINITIONS, sourceAddresses } from '@/core/basemap'
import { EARTHQUAKE_FEED } from '@/core/examples'
import i18n from '@/i18n'
import { useTelemetryStore } from '@/stores/telemetry'
import PrivacyView from '../PrivacyView.vue'

function mountPage() {
  const pinia = createPinia()
  const wrapper = mount(PrivacyView, { global: { plugins: [pinia, i18n] } })
  return { wrapper, toggle: wrapper.find<HTMLInputElement>('input[type="checkbox"]'), store: useTelemetryStore(pinia) }
}

const lostMessage = () => i18n.global.t('privacy.audience.choiceLost')

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
})

it('keeps the choice for the next visit', async () => {
  const { wrapper, toggle, store } = mountPage()
  expect(toggle.element.checked).toBe(true)

  await toggle.setValue(false)

  expect(store.isCounted).toBe(false)
  expect(wrapper.text()).not.toContain(lostMessage())
  expect(mountPage().toggle.element.checked).toBe(false)
})

it('puts the toggle back and says it when the browser refuses the choice', async () => {
  const fail = () => {
    throw new DOMException('refused', 'SecurityError')
  }
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: fail, removeItem: fail })
  const { wrapper, toggle, store } = mountPage()

  await toggle.setValue(false)
  await nextTick()

  expect(toggle.element.checked).toBe(true)
  expect(store.isCounted).toBe(true)
  expect(wrapper.find('[role="alert"]').text()).toBe(lostMessage())
})

it('names each service that the browser contacts', () => {
  const nameByHost: Record<string, string> = {
    'tiles.mapterhorn.com': 'Mapterhorn',
    'tiles.maps.eox.at': 'EOX',
    'tiles.openfreemap.org': 'OpenFreeMap',
    'earthquake.usgs.gov': 'USGS',
  }
  const lines = mountPage().wrapper.findAll('li').map(line => line.text())
  const contacts = [
    ...Object.entries(BASEMAP_SOURCE_DEFINITIONS).map(([source, definition]) => ({ subject: i18n.global.t(`basemap.sources.${source}`), addresses: sourceAddresses(definition) })),
    { subject: 'USGS', addresses: [EARTHQUAKE_FEED] },
  ]

  for (const { subject, addresses } of contacts) {
    const line = lines.find(line => line.includes(subject))
    for (const address of addresses) {
      const { host } = new URL(address)
      expect(nameByHost, `${host} is a new service: name it in the page`).toHaveProperty([host])
      expect(line).toContain(nameByHost[host])
    }
  }
})

it('gives the contact address', () => {
  expect(mountPage().wrapper.find('a[href^="mailto:"]').attributes('href')).toBe('mailto:atlas-composer@lucaspoulain.com')
})
