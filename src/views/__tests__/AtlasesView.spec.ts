import { readFileSync } from 'node:fs'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { topology } from 'topojson-server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { readAtlasContours, WORLD_TOPOLOGY_FILE } from '@/__tests__/test-utils'
import i18n from '@/i18n'
import AtlasesView from '@/views/AtlasesView.vue'

function stubAtlasPreviewFetch(shouldFail?: (url: string) => boolean) {
  const fetchSpy = vi.fn(async (url: string) => {
    if (shouldFail?.(url)) {
      return new Response('', { status: 500 })
    }
    const match = /\/([a-z-]+)-territories-(?:10m|50m)\.json$/.exec(url)
    if (match) {
      const atlasId = match[1]!
      return new Response(JSON.stringify(topology({ territories: readAtlasContours(atlasId) })))
    }
    return new Response(readFileSync(`.${url}`, 'utf8'))
  })
  vi.stubGlobal('fetch', fetchSpy)
  return fetchSpy
}

async function mountAtlasesPage(path: string) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: defineComponent({ render: () => null }) },
      { path: '/atlas', component: AtlasesView },
    ],
  })
  await router.push(path)
  const wrapper = mount(AtlasesView, { global: { plugins: [createPinia(), i18n, router] } })
  await flushPromises()
  return { wrapper, router }
}

describe('atlasesView', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('shows the atlas named in the address', async () => {
    stubAtlasPreviewFetch()
    const { wrapper } = await mountAtlasesPage('/atlas?atlas=spain')
    expect(wrapper.find('section h2').text()).toBe('Spain')
  })

  it('shows the default atlas of the registry for an address without atlas or with an unknown one', async () => {
    stubAtlasPreviewFetch()
    expect((await mountAtlasesPage('/atlas')).wrapper.find('section h2').text()).toBe('France')
    expect((await mountAtlasesPage('/atlas?atlas=atlantis')).wrapper.find('section h2').text()).toBe('France')
  })

  it('opens the free world from its entry', async () => {
    stubAtlasPreviewFetch()
    const { wrapper } = await mountAtlasesPage('/atlas')
    expect(wrapper.findAll('a').map(link => link.attributes('href'))).toContain('/?atlas=world')
  })

  it('renders a live composite preview without loading world countries, and passes a non-default preset to Open the atlas', async () => {
    const fetchSpy = stubAtlasPreviewFetch()
    const { wrapper } = await mountAtlasesPage('/atlas?atlas=france')

    await vi.waitFor(() => expect(wrapper.find('svg').exists()).toBe(true))
    expect(fetchSpy.mock.calls.some(([url]) => String(url).endsWith(WORLD_TOPOLOGY_FILE))).toBe(false)
    expect(wrapper.find('a.btn-primary').attributes('href')).toBe('/?atlas=france')

    const proportionalLink = wrapper.findAll('a').find(link => link.text() === 'Inhabited territories, one scale')!
    await proportionalLink.trigger('click')
    await flushPromises()

    expect(wrapper.find('a.btn-primary').attributes('href')).toBe('/?atlas=france&preset=france-inhabited-equal')
    await vi.waitFor(() => {
      expect(wrapper.find('svg').attributes('aria-label')).toContain('Inhabited territories, one scale')
      expect(wrapper.find('svg').text()).toContain('Saint Martin')
    })
  })

  it('writes the caption of the chosen layout only, with its notes folded', async () => {
    stubAtlasPreviewFetch()
    const { wrapper } = await mountAtlasesPage('/atlas?atlas=europe&preset=europe-adjusted-east')
    await vi.waitFor(() => expect(wrapper.find('svg').exists()).toBe(true))

    const caption = wrapper.get('figcaption')
    expect(caption.text()).toContain('europe-adjusted-east')
    expect(wrapper.text()).not.toContain('europe-adjusted-west')
    expect(caption.get('details').attributes('open')).toBeUndefined()
    expect(caption.findAll('details li').map(note => note.text())).toContainEqual(expect.stringMatching(/^Kosovo: this designation is without prejudice/))
  })

  it('loads world countries lazily when switching to globe footprint mode', async () => {
    const fetchSpy = stubAtlasPreviewFetch()
    const { wrapper } = await mountAtlasesPage('/atlas?atlas=fiji')

    await vi.waitFor(() => expect(wrapper.find('svg').exists()).toBe(true))
    expect(fetchSpy.mock.calls.some(([url]) => String(url).endsWith(WORLD_TOPOLOGY_FILE))).toBe(false)

    const tabs = wrapper.findAll('[role="tab"]')
    await tabs.at(1)?.trigger('click')
    await flushPromises()

    expect(fetchSpy.mock.calls.some(([url]) => String(url).endsWith(WORLD_TOPOLOGY_FILE))).toBe(true)
    await vi.waitFor(() => {
      expect(wrapper.find('svg').attributes('aria-label')).toContain('footprint')
      expect(wrapper.findAll('svg path.footprint-box')).toHaveLength(3)
    })
  })

  it('shows a retry button when globe footprint fails to load and recovers on click', async () => {
    let failWorld = true
    stubAtlasPreviewFetch(url => failWorld && url.endsWith(WORLD_TOPOLOGY_FILE))

    const { wrapper } = await mountAtlasesPage('/atlas?atlas=fiji')
    await vi.waitFor(() => expect(wrapper.find('svg').exists()).toBe(true))

    await wrapper.findAll('[role="tab"]').at(1)?.trigger('click')
    await vi.waitFor(() => expect(wrapper.find('[role="alert"]').exists()).toBe(true))

    const retryButton = wrapper.findAll('button').find(button => button.text() === 'Try again')!
    failWorld = false
    await retryButton.trigger('click')
    await vi.waitFor(() => expect(wrapper.findAll('svg path.footprint-box')).toHaveLength(3))
  })
})
