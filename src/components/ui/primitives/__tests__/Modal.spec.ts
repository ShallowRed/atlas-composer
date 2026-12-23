import { enableAutoUnmount, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { defineComponent, nextTick, ref } from 'vue'
import i18n from '@/i18n'
import ToastNotification from '../../export/ToastNotification.vue'
import Modal from '../Modal.vue'

const Page = defineComponent({
  components: { Modal },
  setup: () => ({ open: ref(false) }),
  template: `
    <button id="opener" @click="open = true">Open</button>
    <Modal v-model="open" title="Atlases"><button id="inside">Choose</button></Modal>
  `,
})

async function openFromButton() {
  const wrapper = mount(Page, { global: { plugins: [i18n] }, attachTo: document.body })
  const opener = wrapper.find<HTMLButtonElement>('#opener')
  opener.element.focus()
  await opener.trigger('click')
  await nextTick()
  return { wrapper, dialog: document.querySelector('dialog')! }
}

describe('modal', () => {
  enableAutoUnmount(afterEach)

  it('opens a modal dialog named by its title, with the focus inside', async () => {
    const { dialog } = await openFromButton()

    expect(dialog.open).toBe(true)
    const title = document.getElementById(dialog.getAttribute('aria-labelledby')!)!
    expect(title.tagName).toBe('H2')
    expect(title.textContent).toContain('Atlases')
    expect(dialog.querySelector('button[aria-label]')!.getAttribute('type')).toBe('button')
    expect(dialog.contains(document.activeElement)).toBe(true)
  })

  it('does not close when a pointer drag starts inside the modal box and releases on the backdrop', async () => {
    const { wrapper, dialog } = await openFromButton()
    const inside = dialog.querySelector<HTMLButtonElement>('#inside')!

    inside.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    dialog.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await nextTick()

    expect(wrapper.vm.open).toBe(true)

    dialog.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    dialog.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await nextTick()

    expect(wrapper.vm.open).toBe(false)
  })

  it('closes on the close event of the dialog, which Escape sends', async () => {
    const { wrapper, dialog } = await openFromButton()

    dialog.close()
    await nextTick()

    expect(wrapper.vm.open).toBe(false)
    expect(document.querySelector('dialog')).toBeNull()
  })

  // The browser gives the focus back when a dialog of the page closes
  it.each(['closed by its parent', 'unmounted'])('closes its dialog before the removal from the page when it is %s', async (how) => {
    const { wrapper, dialog } = await openFromButton()
    const wasInPage: boolean[] = []
    dialog.close = () => {
      wasInPage.push(dialog.isConnected)
    }

    if (how === 'unmounted') {
      wrapper.unmount()
    }
    else {
      wrapper.vm.open = false
      await nextTick()
    }

    expect(wasInPage[0]).toBe(true)
  })

  it('shows the notifications inside the open window, and in the page once it closes', async () => {
    mount(ToastNotification, { props: { toasts: [{ id: '1', message: 'Copied', type: 'success' }] }, global: { plugins: [i18n] }, attachTo: document.body })
    const { wrapper, dialog } = await openFromButton()
    await nextTick()
    expect(dialog.textContent).toContain('Copied')

    wrapper.vm.open = false
    await nextTick()

    expect(document.querySelector('dialog')).toBeNull()
    expect(document.body.textContent).toContain('Copied')
  })
})
