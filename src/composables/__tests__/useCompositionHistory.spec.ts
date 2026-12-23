import type { AtlasId, TerritoryCode } from '@/types/branded'
import { enableAutoUnmount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { openCompositeWithContours } from '@/__tests__/composite-utils'
import { withSetup } from '@/__tests__/test-utils'
import { useCompositionHistory } from '@/composables/useCompositionHistory'
import { useOpenDialogs } from '@/composables/useOpenDialogs'
import { useAppStore } from '@/stores/app'
import { useCompositionStore } from '@/stores/composition'
import { useParameterStore } from '@/stores/parameters'

const MAIN = 'JP-MAIN' as TerritoryCode
const DELAY = 400

const scale = () => useParameterStore().getTerritoryParameters(MAIN).scaleMultiplier

async function setScale(value: number) {
  useParameterStore().setTerritoryParameter(MAIN, 'scaleMultiplier', value)
  await nextTick()
}

function pointer(type: string, { buttons = type === 'pointerdown' ? 1 : 0, pointerId = 1 } = {}) {
  window.dispatchEvent(new PointerEvent(type, { buttons, pointerId }))
}

function press(options: KeyboardEventInit, target: Element = document.body) {
  const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...options })
  target.dispatchEvent(event)
  return event
}

function append(html: string): Element {
  document.body.innerHTML = html
  return document.body.querySelector('[data-target]')!
}

describe('the steps of the history', () => {
  let initial: number | undefined

  enableAutoUnmount(afterEach)

  beforeEach(async () => {
    await openCompositeWithContours('japan' as AtlasId)
    useAppStore().state = 'ready'
    initial = scale()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    withSetup(useCompositionHistory)
  })

  afterEach(() => {
    vi.useRealTimers()
    document.body.innerHTML = ''
    localStorage.clear()
  })

  it('enables undo immediately on a committed edit and on pointer release while still grouping edits within the delay', async () => {
    expect(useCompositionStore().canUndo).toBe(false)

    await setScale(2)
    expect(useCompositionStore().canUndo).toBe(true)

    vi.advanceTimersByTime(DELAY - 1)
    await setScale(3)
    expect(useCompositionStore().canUndo).toBe(true)

    useCompositionStore().undo()
    expect(scale()).toBe(initial)
    expect(useCompositionStore().canUndo).toBe(false)

    // During a drag canUndo stays false, then turns true immediately on pointerup
    pointer('pointerdown')
    await setScale(4)
    expect(useCompositionStore().canUndo).toBe(false)
    pointer('pointerup')
    expect(useCompositionStore().canUndo).toBe(true)
  })

  it('groups the changes that follow each other within the delay', async () => {
    await setScale(2)
    vi.advanceTimersByTime(DELAY - 1)
    await setScale(3)
    vi.advanceTimersByTime(DELAY)
    await setScale(4)
    vi.advanceTimersByTime(DELAY)

    useCompositionStore().undo()
    expect(scale()).toBe(3)
    useCompositionStore().undo()
    expect(scale()).toBe(initial)
  })

  it('takes a drag that pauses for one step', async () => {
    pointer('pointerdown')
    await setScale(2)
    vi.advanceTimersByTime(DELAY * 3)
    expect(useCompositionStore().canUndo).toBe(false)
    await setScale(3)
    pointer('pointerup')
    vi.advanceTimersByTime(DELAY)

    useCompositionStore().undo()
    expect(scale()).toBe(initial)
  })

  it('takes a drag for one step when a second finger touches the screen', async () => {
    pointer('pointerdown')
    await setScale(2)
    pointer('pointerdown', { pointerId: 2 })
    pointer('pointerup', { pointerId: 2 })
    pointer('pointermove', { buttons: 1 })
    await setScale(3)
    pointer('pointerup')

    useCompositionStore().undo()

    expect(scale()).toBe(initial)
  })

  it('separates two presses that follow each other within the delay', async () => {
    pointer('pointerdown')
    pointer('pointerup')
    await setScale(2)
    pointer('pointerdown')
    pointer('pointerup')
    await setScale(3)

    useCompositionStore().undo()

    expect(scale()).toBe(2)
  })

  it('keeps the undone steps after the delay', async () => {
    await setScale(2)
    vi.advanceTimersByTime(DELAY)

    useCompositionStore().undo()
    await nextTick()
    vi.advanceTimersByTime(DELAY)

    expect(useCompositionStore().canRedo).toBe(true)
  })

  it.each([
    ['Ctrl+Z', { key: 'z', ctrlKey: true }, 'Ctrl+Shift+Z', { key: 'Z', ctrlKey: true, shiftKey: true }],
    ['Cmd+Z', { key: 'z', metaKey: true }, 'Cmd+Shift+Z', { key: 'z', metaKey: true, shiftKey: true }],
    ['Ctrl+Z', { key: 'z', ctrlKey: true }, 'Ctrl+Y', { key: 'y', ctrlKey: true }],
  ])('undoes with %s, then gives back with %s', async (_undo, undo, _redo, redo) => {
    await setScale(2)

    expect(press(undo).defaultPrevented).toBe(true)
    expect(scale()).toBe(initial)
    expect(press(redo).defaultPrevented).toBe(true)
    expect(scale()).toBe(2)
  })

  it.each([
    ['Z', { key: 'z' }],
    ['Ctrl+Alt+Z', { key: 'z', ctrlKey: true, altKey: true }],
    ['Cmd+Y', { key: 'y', metaKey: true }],
  ])('leaves %s to the browser', async (_keys, keys) => {
    await setScale(2)

    expect(press(keys).defaultPrevented).toBe(false)
    expect(scale()).toBe(2)
  })

  it.each([
    ['a text field', '<input type="text" data-target>', 2],
    ['a number field of a form', '<input type="number" data-target>', 2],
    ['a spinbutton', '<input type="text" role="spinbutton" data-target>', null],
    ['a slider', '<input type="range" data-target>', null],
    ['a checkbox', '<input type="checkbox" data-target>', null],
  ])('from %s, leaves the shortcut to the field only when it holds a text', async (_field, html, expected) => {
    await setScale(2)

    press({ key: 'z', ctrlKey: true }, append(html))

    expect(scale()).toBe(expected ?? initial)
  })

  it('does nothing under an open dialog', async () => {
    const { addDialog, removeDialog } = useOpenDialogs()
    const dialog = document.createElement('dialog')
    addDialog(dialog)
    await setScale(2)

    press({ key: 'z', ctrlKey: true })
    removeDialog(dialog)

    expect(scale()).toBe(2)
  })

  it('does nothing during a drag, whose next move would bring the change back', async () => {
    pointer('pointerdown')
    await setScale(2)

    expect(press({ key: 'z', ctrlKey: true }).defaultPrevented).toBe(true)

    expect(scale()).toBe(2)
    pointer('pointercancel')
  })

  it('undoes after a right click, whose release goes to the native menu', async () => {
    await setScale(2)
    pointer('pointerdown', { buttons: 2 })

    press({ key: 'z', metaKey: true })

    expect(scale()).toBe(initial)
  })

  it('undoes after a press whose release was lost, once the pointer moves again', async () => {
    pointer('pointerdown')
    await setScale(2)
    pointer('pointermove')

    press({ key: 'z', metaKey: true })

    expect(scale()).toBe(initial)
  })
})
