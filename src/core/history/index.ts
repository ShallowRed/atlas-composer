import { areValuesEqual } from '@/core/parameters'

// The states around the present one: past ends with the state to go back to, future starts with the state to give back
export interface History<T> {
  past: readonly T[]
  present: T
  future: readonly T[]
}

// Beyond this number of steps, the oldest one is forgotten
export const HISTORY_LIMIT = 100

export function startHistory<T>(present: T): History<T> {
  return { past: [], present, future: [] }
}

// A new state drops the undone ones; a state equal to the present one is no step and leaves the history as it is
export function recordState<T>(history: History<T>, state: T): History<T> {
  if (areValuesEqual(history.present, state)) {
    return history
  }
  return { past: [...history.past, history.present].slice(-HISTORY_LIMIT), present: state, future: [] }
}

// The history itself without a state to go back to
export function undoState<T>(history: History<T>): History<T> {
  const { past, present, future } = history
  return past.length > 0 ? { past: past.slice(0, -1), present: past.at(-1)!, future: [present, ...future] } : history
}

// The history itself without a state to give back
export function redoState<T>(history: History<T>): History<T> {
  const { past, present, future } = history
  return future.length > 0 ? { past: [...past, present], present: future[0]!, future: future.slice(1) } : history
}

type ShortcutKeys = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey'>

// Ctrl+Z or Cmd+Z undoes; the same with Shift, or Ctrl+Y, gives back. The key is the typed letter, whatever the layout of the keyboard
export function historyShortcut({ key, ctrlKey, metaKey, shiftKey, altKey }: ShortcutKeys): 'undo' | 'redo' | null {
  const letter = key.toLowerCase()
  if (altKey || ctrlKey === metaKey) {
    return null
  }
  if (letter === 'z') {
    return shiftKey ? 'redo' : 'undo'
  }
  return letter === 'y' && ctrlKey && !shiftKey ? 'redo' : null
}
