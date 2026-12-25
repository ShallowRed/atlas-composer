import type { Mock } from 'vitest'
import type { TerritoryCode } from '@/types/branded'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { useCompositionEntriesStore } from '@/stores/composition-entries'
import ShareButton from '../ShareButton.vue'

vi.mock('vue-i18n', () => ({
  useI18n: () => ({
    t: (key: string) => {
      const translations: Record<string, string> = {
        'share.button': 'Share',
        'share.copied': 'Copied!',
        'share.error': 'Failed to copy',
      }
      return translations[key] || key
    },
  }),
}))

vi.mock('@/composables/useUrlState', () => ({
  useUrlState: vi.fn(),
}))

describe('shareButton', () => {
  let mockCopyShareableUrl: Mock<() => Promise<boolean>>

  beforeEach(async () => {
    setActivePinia(createPinia())

    mockCopyShareableUrl = vi.fn<() => Promise<boolean>>()

    const useUrlStateModule = await import('@/composables/useUrlState')
    vi.mocked(useUrlStateModule.useUrlState).mockReturnValue({
      copyShareableUrl: mockCopyShareableUrl,
      serializeState: vi.fn(),
      readSharedLink: vi.fn(),
      openFromAddress: vi.fn(),
      openChangedAddress: vi.fn(),
    })

    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('should render with default state', () => {
    const wrapper = mount(ShareButton)

    expect(wrapper.find('button').exists()).toBe(true)
    expect(wrapper.find('.ri-share-line').exists()).toBe(true)
    expect(wrapper.text()).toContain('Share')
  })

  it('should call copyShareableUrl when clicked', async () => {
    mockCopyShareableUrl.mockResolvedValue(true)
    const wrapper = mount(ShareButton)

    await wrapper.find('button').trigger('click')

    expect(mockCopyShareableUrl).toHaveBeenCalledTimes(1)
  })

  it('should show success state after successful copy', async () => {
    mockCopyShareableUrl.mockResolvedValue(true)
    const wrapper = mount(ShareButton)

    await wrapper.find('button').trigger('click')
    await nextTick()

    expect(wrapper.find('.btn-success').exists()).toBe(true)
    expect(wrapper.find('.ri-check-line').exists()).toBe(true)
    expect(wrapper.text()).toContain('Copied!')
  })

  it('should reset to default state after 2 seconds', async () => {
    mockCopyShareableUrl.mockResolvedValue(true)
    const wrapper = mount(ShareButton)

    await wrapper.find('button').trigger('click')
    await nextTick()

    expect(wrapper.find('.btn-success').exists()).toBe(true)

    vi.advanceTimersByTime(2000)
    await nextTick()

    expect(wrapper.find('.btn-success').exists()).toBe(false)
    expect(wrapper.find('.ri-share-line').exists()).toBe(true)
    expect(wrapper.text()).toContain('Share')
  })

  it('should show error state after failed copy', async () => {
    mockCopyShareableUrl.mockResolvedValue(false)
    const wrapper = mount(ShareButton)

    await wrapper.find('button').trigger('click')
    await nextTick()

    expect(wrapper.find('.btn-error').exists()).toBe(true)
    expect(wrapper.find('.ri-error-warning-line').exists()).toBe(true)
    expect(wrapper.text()).toContain('Failed to copy')
  })

  it('should reset error state after 3 seconds', async () => {
    mockCopyShareableUrl.mockResolvedValue(false)
    const wrapper = mount(ShareButton)

    await wrapper.find('button').trigger('click')
    await nextTick()

    expect(wrapper.find('.btn-error').exists()).toBe(true)

    vi.advanceTimersByTime(3000)
    await nextTick()

    expect(wrapper.find('.btn-error').exists()).toBe(false)
    expect(wrapper.find('.ri-share-line').exists()).toBe(true)
    expect(wrapper.text()).toContain('Share')
  })

  it('should clear previous timeout when clicked again', async () => {
    mockCopyShareableUrl.mockResolvedValue(true)
    const wrapper = mount(ShareButton)

    await wrapper.find('button').trigger('click')
    await nextTick()
    expect(wrapper.find('.btn-success').exists()).toBe(true)

    vi.advanceTimersByTime(1000)

    await wrapper.find('button').trigger('click')
    await nextTick()

    expect(wrapper.find('.btn-success').exists()).toBe(true)

    vi.advanceTimersByTime(2000)
    await nextTick()

    expect(wrapper.find('.btn-success').exists()).toBe(false)
  })

  it('should handle rapid clicks', async () => {
    mockCopyShareableUrl.mockResolvedValue(true)
    const wrapper = mount(ShareButton)

    await wrapper.find('button').trigger('click')
    await wrapper.find('button').trigger('click')
    await wrapper.find('button').trigger('click')
    await nextTick()

    expect(mockCopyShareableUrl).toHaveBeenCalledTimes(3)

    expect(wrapper.find('.btn-success').exists()).toBe(true)
  })

  it('says that the link holds no traced zone when the composition has one', async () => {
    mockCopyShareableUrl.mockResolvedValue(true)
    const wrapper = mount(ShareButton)
    expect(wrapper.find('button').attributes('title')).toBeUndefined()

    useCompositionEntriesStore().setEntries([{ code: 'ZZ-1' as TerritoryCode, name: 'Zone 1', bounds: [[5, 43.5], [16, 48.5]] }])
    await nextTick()
    expect(wrapper.find('button').attributes('title')).toBe('share.withoutZones')

    await wrapper.find('button').trigger('click')
    await nextTick()
    expect(wrapper.text()).toContain('share.copiedWithoutZones')
  })

  it('clears the pending reset timer when unmounted', async () => {
    mockCopyShareableUrl.mockResolvedValue(true)
    const wrapper = mount(ShareButton)

    await wrapper.find('button').trigger('click')
    await nextTick()
    expect(vi.getTimerCount()).toBe(1)

    wrapper.unmount()
    expect(vi.getTimerCount()).toBe(0)
  })
})
