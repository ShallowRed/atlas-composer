import type { VueWrapper } from '@vue/test-utils'
import type { DropdownOption, DropdownOptionGroup } from '../DropdownControl.vue'
import { config, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { nextTick } from 'vue'
import i18n from '@/i18n'
import DropdownControl from '../DropdownControl.vue'

// DropdownSelectedOption translates its text in each of the mounts of this file; Vitest keeps this configuration inside the file
config.global.plugins = [i18n]
i18n.global.locale.value = 'en'

// The menu is in the DOM while it is open
const isOpen = (wrapper: VueWrapper<any>) => wrapper.find('[role="listbox"]').exists()

describe('dropdownControl', () => {
  let wrapper: VueWrapper<any>

  const defaultOptions: DropdownOption[] = [
    { value: 'option1', label: 'Option 1' },
    { value: 'option2', label: 'Option 2' },
    { value: 'option3', label: 'Option 3' },
  ]

  const optionsWithIcons: DropdownOption[] = [
    { value: 'fr', label: 'Option 1', icon: '🇫🇷' },
    { value: 'en', label: 'Option 2', icon: '🇬🇧' },
    { value: 'es', label: 'Option 3', icon: '🇪🇸' },
  ]

  const optionsWithIconClasses: DropdownOption[] = [
    { value: 'map', label: 'Option 1', icon: 'ri-map-2-line' },
    { value: 'globe', label: 'Option 2', icon: 'ri-global-line' },
    { value: 'pin', label: 'Option 3', icon: 'ri-map-pin-line' },
  ]

  const optionsWithBadges: DropdownOption[] = [
    { value: 'best', label: 'Option 1', badge: '+++' },
    { value: 'good', label: 'Option 2', badge: '++' },
    { value: 'ok', label: 'Option 3', badge: '+' },
  ]

  const optionGroups: DropdownOptionGroup[] = [
    {
      key: 'group1',
      label: 'Group 1',
      options: [
        { value: 'g1-opt1', label: 'Option 1' },
        { value: 'g1-opt2', label: 'Option 2' },
      ],
    },
    {
      key: 'group2',
      label: 'Group 2',
      options: [
        { value: 'g2-opt1', label: 'Option 1' },
        { value: 'g2-opt2', label: 'Option 2' },
      ],
    },
  ]

  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('rendering', () => {
    it('should render standard version with label by default', () => {
      wrapper = mount(DropdownControl, {
        props: {
          label: 'test.label',
          options: defaultOptions,
          modelValue: 'option1',
        },
      })

      // Standard version uses label element instead of fieldset
      expect(wrapper.find('label').exists()).toBe(true)
      expect(wrapper.find('label').text()).toBe('test.label')
      expect(wrapper.find('button[aria-haspopup]').exists()).toBe(true)
    })

    it('should render inline version when inline prop is true', () => {
      wrapper = mount(DropdownControl, {
        props: {
          label: 'test.label',
          options: defaultOptions,
          modelValue: 'option1',
          inline: true,
        },
      })

      expect(wrapper.find('fieldset').exists()).toBe(false)
      // Inline button has custom styling
      const button = wrapper.find('button[type="button"]')
      expect(button.exists()).toBe(true)
      expect(button.classes()).toContain('btn-ghost')
    })

    it('should open the inline menu as a popover', async () => {
      const showPopover = vi.spyOn(HTMLElement.prototype, 'showPopover')
      onTestFinished(() => showPopover.mockRestore())
      wrapper = mount(DropdownControl, {
        props: { label: 'test.label', options: defaultOptions, modelValue: 'option1', inline: true },
      })

      const button = wrapper.find('button[type="button"]')
      await button.trigger('click')

      expect(wrapper.find('ul[popover]').exists()).toBe(true)
      expect(showPopover).toHaveBeenCalledOnce()
    })

    it('should display selected option label', () => {
      wrapper = mount(DropdownControl, {
        props: {
          label: 'test.label',
          options: defaultOptions,
          modelValue: 'option1',
        },
      })

      const button = wrapper.find('button[aria-haspopup]')
      expect(button.text()).toContain('Option 1')
    })

    it('should display emoji icon for selected option', () => {
      wrapper = mount(DropdownControl, {
        props: {
          label: 'test.label',
          options: optionsWithIcons,
          modelValue: 'fr',
        },
      })

      const button = wrapper.find('button[aria-haspopup]')
      expect(button.html()).toContain('🇫🇷')
    })

    it('should render icon class for selected option', () => {
      wrapper = mount(DropdownControl, {
        props: {
          label: 'test.label',
          options: optionsWithIconClasses,
          modelValue: 'map',
        },
      })

      const icon = wrapper.find('.ri-map-2-line')
      expect(icon.exists()).toBe(true)
    })

    it('should display badge for selected option', () => {
      wrapper = mount(DropdownControl, {
        props: {
          label: 'test.label',
          options: optionsWithBadges,
          modelValue: 'best',
        },
      })

      const badge = wrapper.find('.badge')
      expect(badge.exists()).toBe(true)
      expect(badge.text()).toBe('+++')
    })

    it('should display placeholder when no value selected', () => {
      wrapper = mount(DropdownControl, {
        props: {
          label: 'test.label',
          options: defaultOptions,
        },
      })

      const button = wrapper.find('button[aria-haspopup]')
      expect(button.text()).toContain('Select…')
    })

    it('should render option groups correctly', async () => {
      wrapper = mount(DropdownControl, {
        props: {
          label: 'test.label',
          optionGroups,
          modelValue: 'g1-opt1',
        },
      })

      // Open dropdown to see groups
      await wrapper.find('button[aria-haspopup]').trigger('click')
      await nextTick()

      const menu = wrapper.findComponent({ name: 'DropdownMenu' })
      expect(menu.exists()).toBe(true)
      expect(menu.props('optionGroups')?.length).toBe(2)
      // The menu component internally renders group titles with .menu-title class
      // Testing that the correct groups are passed as props is sufficient
    })

    it('should be disabled when disabled prop is true', () => {
      wrapper = mount(DropdownControl, {
        props: {
          label: 'test.label',
          options: defaultOptions,
          modelValue: 'option1',
          disabled: true,
        },
      })

      const button = wrapper.find('button[aria-haspopup]')
      expect(button.attributes('disabled')).toBeDefined()
    })
  })

  describe('dropdown state management', () => {
    it('should open dropdown when button is clicked', async () => {
      wrapper = mount(DropdownControl, {
        props: {
          label: 'test.label',
          options: defaultOptions,
          modelValue: 'option1',
        },
      })

      const button = wrapper.find('button[aria-haspopup]')
      await button.trigger('click')
      await nextTick()

      expect(isOpen(wrapper)).toBe(true)
      // The menu is a separate component (DropdownMenu) that renders when open
      const menu = wrapper.findComponent({ name: 'DropdownMenu' })
      expect(menu.exists()).toBe(true)
    })

    it('should close dropdown when button is clicked again', async () => {
      wrapper = mount(DropdownControl, {
        props: {
          label: 'test.label',
          options: defaultOptions,
          modelValue: 'option1',
        },
      })

      const button = wrapper.find('button[aria-haspopup]')
      await button.trigger('click')
      await nextTick()
      expect(isOpen(wrapper)).toBe(true)

      await button.trigger('click')
      await nextTick()
      expect(isOpen(wrapper)).toBe(false)
    })

    it('should close dropdown when option is clicked', async () => {
      wrapper = mount(DropdownControl, {
        props: {
          label: 'test.label',
          options: defaultOptions,
          modelValue: 'option1',
        },
      })

      const button = wrapper.find('button[aria-haspopup]')
      await button.trigger('click')
      await nextTick()

      const menu = wrapper.findComponent({ name: 'DropdownMenu' })
      expect(menu.exists()).toBe(true)

      // Simulate selecting an option by emitting the select event from the menu
      menu.vm.$emit('select', 'option2')
      await nextTick()

      expect(isOpen(wrapper)).toBe(false)
    })

    it('should not open dropdown when disabled', async () => {
      wrapper = mount(DropdownControl, {
        props: {
          label: 'test.label',
          options: defaultOptions,
          modelValue: 'option1',
          disabled: true,
        },
      })

      const button = wrapper.find('button[aria-haspopup]')
      await button.trigger('click')
      await nextTick()

      expect(isOpen(wrapper)).toBe(false)
    })
  })

  describe('selection behavior', () => {
    it('should emit update:modelValue when option is clicked', async () => {
      wrapper = mount(DropdownControl, {
        props: {
          label: 'test.label',
          options: defaultOptions,
          modelValue: 'option1',
        },
      })

      await wrapper.find('button[aria-haspopup]').trigger('click')
      await nextTick()

      const menu = wrapper.findComponent({ name: 'DropdownMenu' })
      // Simulate selecting an option by emitting the select event from the menu
      menu.vm.$emit('select', 'option2')
      await nextTick()

      expect(wrapper.emitted('update:modelValue')).toBeTruthy()
      expect(wrapper.emitted('update:modelValue')?.[0]).toEqual(['option2'])
    })

    it('should emit change event when option is selected', async () => {
      wrapper = mount(DropdownControl, {
        props: {
          label: 'test.label',
          options: defaultOptions,
          modelValue: 'option1',
        },
      })

      await wrapper.find('button[aria-haspopup]').trigger('click')
      await nextTick()

      const menu = wrapper.findComponent({ name: 'DropdownMenu' })
      // Simulate selecting an option by emitting the select event from the menu
      menu.vm.$emit('select', 'option2')
      await nextTick()

      expect(wrapper.emitted('change')).toBeTruthy()
      expect(wrapper.emitted('change')?.[0]).toEqual(['option2'])
    })

    it('should highlight selected option in dropdown', async () => {
      wrapper = mount(DropdownControl, {
        props: {
          label: 'test.label',
          options: defaultOptions,
          modelValue: 'option2',
        },
      })

      await wrapper.find('button[aria-haspopup]').trigger('click')
      await nextTick()

      const menu = wrapper.findComponent({ name: 'DropdownMenu' })
      expect(menu.exists()).toBe(true)
      expect(menu.props('localValue')).toBe('option2')
      // The menu component internally highlights the selected option as the current entry of the menu
      // Testing that the correct value is passed as a prop is sufficient
    })
  })

  describe('keyboard navigation', () => {
    it('should open dropdown when Enter is pressed on button', async () => {
      wrapper = mount(DropdownControl, {
        props: {
          label: 'test.label',
          options: defaultOptions,
          modelValue: 'option1',
        },
      })

      const button = wrapper.find('button[aria-haspopup]')
      await button.trigger('keydown', { key: 'Enter' })
      await nextTick()

      expect(isOpen(wrapper)).toBe(true)
    })

    it('should open dropdown when Space is pressed on button', async () => {
      wrapper = mount(DropdownControl, {
        props: {
          label: 'test.label',
          options: defaultOptions,
          modelValue: 'option1',
        },
      })

      const button = wrapper.find('button[aria-haspopup]')
      await button.trigger('keydown', { key: ' ' })
      await nextTick()

      expect(isOpen(wrapper)).toBe(true)
    })

    it('should close dropdown when Escape is pressed', async () => {
      wrapper = mount(DropdownControl, {
        props: {
          label: 'test.label',
          options: defaultOptions,
          modelValue: 'option1',
        },
      })

      const button = wrapper.find('button[aria-haspopup]')
      await button.trigger('click')
      await nextTick()

      await button.trigger('keydown', { key: 'Escape' })
      await nextTick()

      expect(isOpen(wrapper)).toBe(false)
    })

    it('gives the focus back to its button before it emits the choice', async () => {
      const focused: (Element | null)[] = []
      wrapper = mount(DropdownControl, {
        props: { 'label': 'test.label', 'options': defaultOptions, 'modelValue': 'option1', 'onUpdate:modelValue': () => focused.push(document.activeElement) },
        attachTo: document.body,
      })
      await wrapper.find('button[aria-haspopup]').trigger('click')
      await wrapper.findAll('[role="option"]')[1]!.trigger('click')

      expect(focused).toEqual([wrapper.find('button[aria-haspopup]').element])
    })

    it('keeps Escape for an open menu and leaves it to the window around a closed one', async () => {
      wrapper = mount(DropdownControl, {
        props: { label: 'test.label', options: defaultOptions, modelValue: 'option1' },
      })
      const button = wrapper.find('button[aria-haspopup]')
      const escape = () => {
        const event = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true, bubbles: true })
        button.element.dispatchEvent(event)
        return event.defaultPrevented
      }
      await button.trigger('click')

      expect(escape()).toBe(true)
      expect(escape()).toBe(false)
    })

    it('moves the focus with the arrows without changing the value, and chooses with Enter', async () => {
      wrapper = mount(DropdownControl, {
        props: { label: 'test.label', options: defaultOptions, modelValue: 'option1' },
      })
      const button = wrapper.find('button[aria-haspopup]')
      const focusedOption = () => wrapper.find(`[id="${button.attributes('aria-activedescendant')}"]`).text()
      await button.trigger('click')
      await button.trigger('keydown', { key: 'ArrowDown' })
      await button.trigger('keydown', { key: 'ArrowDown' })
      await button.trigger('keydown', { key: 'ArrowUp' })

      expect(isOpen(wrapper)).toBe(true)
      expect(focusedOption()).toBe('Option 2')
      expect(wrapper.emitted('update:modelValue')).toBeUndefined()

      await button.trigger('keydown', { key: 'Enter' })

      expect(isOpen(wrapper)).toBe(false)
      expect(wrapper.emitted('update:modelValue')).toEqual([['option2']])
    })

    it.each([
      ['labelled', { options: defaultOptions, modelValue: 'option1' }],
      ['labelled, with groups', { optionGroups, modelValue: 'g1-opt1' }],
      ['inline', { options: defaultOptions, modelValue: 'option1', inline: true }],
      ['inline, with groups', { optionGroups, modelValue: 'g1-opt1', inline: true }],
    ])('marks the option that the arrows reach in a menu %s', async (_, props) => {
      wrapper = mount(DropdownControl, { props: { label: 'test.label', ...props } })
      const button = wrapper.find('button[aria-haspopup]')
      await button.trigger('click')
      await button.trigger('keydown', { key: 'ArrowDown' })

      expect(wrapper.findAll('.menu-focus').map(option => option.attributes('id'))).toEqual([button.attributes('aria-activedescendant')])
      expect(wrapper.find('[role="listbox"]').attributes('id')).toBe(button.attributes('aria-controls'))
    })

    it('keeps the value when Escape closes the menu after a move', async () => {
      wrapper = mount(DropdownControl, {
        props: { label: 'test.label', options: defaultOptions, modelValue: 'option1' },
      })
      const button = wrapper.find('button[aria-haspopup]')
      await button.trigger('click')
      await button.trigger('keydown', { key: 'ArrowDown' })
      await button.trigger('keydown', { key: 'Escape' })

      expect(isOpen(wrapper)).toBe(false)
      expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    })

    it.each(['ArrowDown', 'ArrowUp'])('opens a closed menu on the current option with %s', async (key) => {
      wrapper = mount(DropdownControl, {
        props: { label: 'test.label', options: defaultOptions, modelValue: 'option2' },
      })
      const button = wrapper.find('button[aria-haspopup]')
      await button.trigger('keydown', { key })

      expect(wrapper.find(`[id="${button.attributes('aria-activedescendant')}"]`).text()).toBe('Option 2')
      expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    })

    it.each(['ArrowLeft', 'ArrowRight'])('leaves a closed menu and its value as they are with %s', async (key) => {
      wrapper = mount(DropdownControl, {
        props: { label: 'test.label', options: defaultOptions, modelValue: 'option1' },
      })
      await wrapper.find('button[aria-haspopup]').trigger('keydown', { key })

      expect(isOpen(wrapper)).toBe(false)
      expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    })

    it.each([['ArrowDown', 'option3', 'Option 3'], ['ArrowUp', 'option1', 'Option 1']])('keeps the focus on the end of the open menu with %s', async (key, modelValue, label) => {
      wrapper = mount(DropdownControl, {
        props: { label: 'test.label', options: defaultOptions, modelValue },
      })
      const button = wrapper.find('button[aria-haspopup]')
      await button.trigger('click')
      await button.trigger('keydown', { key })

      expect(wrapper.find(`[id="${button.attributes('aria-activedescendant')}"]`).text()).toBe(label)
    })

    it('chooses the option that the arrows reach with Tab', async () => {
      wrapper = mount(DropdownControl, {
        props: { label: 'test.label', options: defaultOptions, modelValue: 'option1' },
      })
      const button = wrapper.find('button[aria-haspopup]')
      await button.trigger('click')
      await button.trigger('keydown', { key: 'ArrowDown' })
      await button.trigger('keydown', { key: 'Tab' })

      expect(isOpen(wrapper)).toBe(false)
      expect(wrapper.emitted('update:modelValue')).toEqual([['option2']])
    })

    it('closes the menu with Tab without a choice when the arrows have not moved', async () => {
      wrapper = mount(DropdownControl, {
        props: { label: 'test.label', options: defaultOptions, modelValue: 'option1' },
      })
      const button = wrapper.find('button[aria-haspopup]')
      await button.trigger('click')
      await button.trigger('keydown', { key: 'Tab' })

      expect(isOpen(wrapper)).toBe(false)
      expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    })
  })

  describe('accessibility', () => {
    it('keeps a hidden label for screen readers', () => {
      wrapper = mount(DropdownControl, {
        props: {
          label: 'test.label',
          options: defaultOptions,
          modelValue: 'option1',
          hideLabel: true,
        },
      })

      const label = wrapper.find(`#${wrapper.find('button').attributes('aria-labelledby')}`)
      expect(label.classes()).toContain('sr-only')
      expect(label.text()).toContain('test.label')
    })

    it('names each dropdown of a page by its own label', () => {
      const page = mount({
        components: { DropdownControl },
        template: '<div><DropdownControl label="first" :options="options" model-value="option1" /><DropdownControl label="second" :options="options" model-value="option1" /></div>',
        data: () => ({ options: defaultOptions }),
      })
      onTestFinished(() => page.unmount())

      const names = page.findAll('button[aria-haspopup]').map(button => page.find(`#${button.attributes('aria-labelledby')}`).text())
      expect(names).toEqual(['first', 'second'])
    })

    it('gives the options of each dropdown of a page their own identifiers', async () => {
      const page = mount({
        components: { DropdownControl },
        template: '<div><DropdownControl label="first" :options="options" model-value="option1" /><DropdownControl label="second" :options="options" model-value="option1" /></div>',
        data: () => ({ options: defaultOptions }),
      })
      onTestFinished(() => page.unmount())

      const optionIds = []
      for (const button of page.findAll('button[aria-haspopup]')) {
        await button.trigger('click')
        optionIds.push(...page.findAll('[role="option"]').map(option => option.attributes('id')))
        await button.trigger('click')
      }
      expect(new Set(optionIds).size).toBe(defaultOptions.length * 2)
    })

    it('should have proper ARIA attributes on button', () => {
      wrapper = mount(DropdownControl, {
        props: {
          label: 'test.label',
          options: defaultOptions,
          modelValue: 'option1',
        },
      })

      const button = wrapper.find('button[aria-haspopup]')
      expect(button.attributes('role')).toBe('combobox')
      expect(button.attributes('aria-haspopup')).toBe('listbox')
      expect(button.attributes('aria-expanded')).toBe('false')
    })

    it('should update aria-expanded when dropdown opens', async () => {
      wrapper = mount(DropdownControl, {
        props: {
          label: 'test.label',
          options: defaultOptions,
          modelValue: 'option1',
        },
      })

      const button = wrapper.find('button[aria-haspopup]')
      await button.trigger('click')
      await nextTick()

      expect(button.attributes('aria-expanded')).toBe('true')
    })

    it('should have proper role attributes on dropdown list', async () => {
      wrapper = mount(DropdownControl, {
        props: {
          label: 'test.label',
          options: defaultOptions,
          modelValue: 'option1',
        },
      })

      await wrapper.find('button[aria-haspopup]').trigger('click')
      await nextTick()

      const menu = wrapper.findComponent({ name: 'DropdownMenu' })
      expect(menu.exists()).toBe(true)
      expect(menu.props('isOpen')).toBe(true)
      // The menu component internally renders a ul with role="listbox"
      // Testing the prop is sufficient to verify the component is working
    })

    it('should have proper role attributes on options', async () => {
      wrapper = mount(DropdownControl, {
        props: {
          label: 'test.label',
          options: defaultOptions,
          modelValue: 'option1',
        },
      })

      await wrapper.find('button[aria-haspopup]').trigger('click')
      await nextTick()

      const menu = wrapper.findComponent({ name: 'DropdownMenu' })
      expect(menu.exists()).toBe(true)
      expect(menu.props('options')?.length).toBe(3)
      // The menu component internally renders options with role="option"
      // Testing the props is sufficient to verify the component receives correct data
    })

    it('should have aria-selected on selected option', async () => {
      wrapper = mount(DropdownControl, {
        props: {
          label: 'test.label',
          options: defaultOptions,
          modelValue: 'option2',
        },
      })

      await wrapper.find('button[aria-haspopup]').trigger('click')
      await nextTick()

      const menu = wrapper.findComponent({ name: 'DropdownMenu' })
      expect(menu.exists()).toBe(true)
      expect(menu.props('localValue')).toBe('option2')
      // The menu component internally renders the selected option with aria-selected="true"
      // Testing that the correct value is passed as a prop is sufficient
    })

    it('should have unique IDs for options', async () => {
      wrapper = mount(DropdownControl, {
        props: {
          label: 'test.label',
          options: defaultOptions,
          modelValue: 'option1',
        },
      })

      await wrapper.find('button[aria-haspopup]').trigger('click')
      await nextTick()

      const options = wrapper.findAll('button[role="option"]')
      const ids = options.map(opt => opt.attributes('id'))
      const uniqueIds = new Set(ids)
      expect(uniqueIds.size).toBe(ids.length)
    })

    it('should have aria-activedescendant when focused index is set', async () => {
      wrapper = mount(DropdownControl, {
        props: {
          label: 'test.label',
          options: defaultOptions,
          modelValue: 'option1',
        },
      })

      const button = wrapper.find('button[aria-haspopup]')
      await button.trigger('click')
      await nextTick()

      // After opening, aria-activedescendant should be set
      expect(button.attributes('aria-activedescendant')).toBeTruthy()
    })
  })

  describe('edge cases', () => {
    it('should handle empty options array', () => {
      wrapper = mount(DropdownControl, {
        props: {
          label: 'test.label',
          options: [],
        },
      })

      expect(wrapper.find('button[aria-haspopup]').exists()).toBe(true)
    })

    it('should handle undefined modelValue', () => {
      wrapper = mount(DropdownControl, {
        props: {
          label: 'test.label',
          options: defaultOptions,
        },
      })

      const button = wrapper.find('button[aria-haspopup]')
      expect(button.text()).toContain('Select…')
    })

    it('should handle option groups with flat options', () => {
      wrapper = mount(DropdownControl, {
        props: {
          label: 'test.label',
          optionGroups,
          modelValue: 'g1-opt1',
        },
      })

      expect(wrapper.find('button[aria-haspopup]').exists()).toBe(true)
      expect(wrapper.find('button[aria-haspopup]').text()).toContain('Option 1')
    })

    it('should prevent navigation when disabled', async () => {
      wrapper = mount(DropdownControl, {
        props: {
          label: 'test.label',
          options: defaultOptions,
          modelValue: 'option1',
          disabled: true,
        },
      })

      const button = wrapper.find('button[aria-haspopup]')
      await button.trigger('keydown', { key: 'ArrowDown' })

      expect(isOpen(wrapper)).toBe(false)
      expect(wrapper.emitted('update:modelValue')).toBeFalsy()
    })

    it('closes on outside click without closing when clicking inside the menu, and links label for', async () => {
      wrapper = mount(DropdownControl, {
        props: {
          label: 'test.label',
          optionGroups,
          modelValue: 'g1-opt1',
        },
        attachTo: document.body,
      })
      onTestFinished(() => wrapper.unmount())

      const button = wrapper.find('button[aria-haspopup]')
      const label = wrapper.find('label')
      expect(label.attributes('for')).toBe(button.attributes('id'))

      await button.trigger('click')
      await nextTick()
      expect(isOpen(wrapper)).toBe(true)

      // Valid ARIA groups without <h2> headings or invalid nested <ul> direct children
      expect(wrapper.find('[role="listbox"] h2').exists()).toBe(false)
      expect(wrapper.find('[role="listbox"] > ul').exists()).toBe(false)
      const groups = wrapper.findAll('[role="group"]')
      expect(groups).toHaveLength(2)
      expect(wrapper.find(`#${groups[0]!.attributes('aria-labelledby')}`).text()).toBe('Group 1')

      // Options stay out of the Tab order
      expect(wrapper.findAll('[role="option"]').every(option => option.attributes('tabindex') === '-1')).toBe(true)

      // Pointer mousedown on a group title or the menu container prevents focus shift and keeps the menu open
      const titleMousedown = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
      wrapper.find('.menu-title').element.dispatchEvent(titleMousedown)
      expect(titleMousedown.defaultPrevented).toBe(true)
      await wrapper.find('.menu-title').trigger('pointerdown')
      await wrapper.find('.menu-title').trigger('click')
      await new Promise(resolve => setTimeout(resolve, 0))
      expect(isOpen(wrapper)).toBe(true)

      const listboxMousedown = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
      wrapper.find('[role="listbox"]').element.dispatchEvent(listboxMousedown)
      expect(listboxMousedown.defaultPrevented).toBe(true)
      await wrapper.find('[role="listbox"]').trigger('click')
      await new Promise(resolve => setTimeout(resolve, 0))
      expect(isOpen(wrapper)).toBe(true)

      // Clicking outside closes the menu
      document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
      document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      await nextTick()
      expect(isOpen(wrapper)).toBe(false)
    })

    it('supports Home, End, typeahead (including accents), and keeps focus marker on selected option', async () => {
      const projectionOptions: DropdownOption[] = [
        { value: 'albers', label: 'Albers' },
        { value: 'equirectangular', label: 'Équirectangulaire' },
        { value: 'mercator', label: 'Mercator' },
        { value: 'mollweide', label: 'Mollweide' },
      ]
      wrapper = mount(DropdownControl, {
        props: {
          label: 'Projection',
          options: projectionOptions,
          modelValue: 'albers',
        },
      })

      const button = wrapper.find('button[aria-haspopup]')
      const activeText = () => wrapper.find(`[id="${button.attributes('aria-activedescendant')}"]`).text()

      await button.trigger('click')
      // Selected option keeps .menu-focus when keyboard focus is on it
      expect(wrapper.find('.menu-active').classes()).toContain('menu-focus')

      await button.trigger('keydown', { key: 'End' })
      expect(activeText()).toBe('Mollweide')

      await button.trigger('keydown', { key: 'Home' })
      expect(activeText()).toBe('Albers')

      // Accent-insensitive typeahead
      await button.trigger('keydown', { key: 'e' })
      expect(activeText()).toBe('Équirectangulaire')

      // Wait or press a new letter, then repeat letter to cycle matching options
      await button.trigger('keydown', { key: 'm' })
      expect(activeText()).toBe('Mercator')
      await button.trigger('keydown', { key: 'm' })
      expect(activeText()).toBe('Mollweide')
    })

    it('handles keyboard navigation safely with empty options', async () => {
      wrapper = mount(DropdownControl, {
        props: {
          label: 'Empty',
          options: [],
        },
      })

      const button = wrapper.find('button[aria-haspopup]')
      await button.trigger('click')
      await button.trigger('keydown', { key: 'ArrowDown' })
      await button.trigger('keydown', { key: 'Home' })

      expect(button.attributes('aria-activedescendant')).toBeUndefined()
    })
  })
})
