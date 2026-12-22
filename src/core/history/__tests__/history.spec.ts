import { describe, expect, it } from 'vitest'
import { HISTORY_LIMIT, recordState, redoState, startHistory, undoState } from '..'

const recorded = (...states: unknown[]) => states.reduce(recordState, startHistory<unknown>('start'))

describe('history', () => {
  it('goes back through the recorded states, then gives them back', () => {
    const history = recorded('a', 'b')

    const undone = undoState(undoState(history))
    expect(undone).toEqual({ past: [], present: 'start', future: ['a', 'b'] })
    expect(redoState(redoState(undone))).toEqual(history)
  })

  it('stays as it is at each end', () => {
    const history = startHistory('start')

    expect(undoState(history)).toBe(history)
    expect(redoState(history)).toBe(history)
  })

  it('drops the undone states at the next step', () => {
    expect(recordState(undoState(recorded('a', 'b')), 'c')).toEqual({ past: ['start', 'a'], present: 'c', future: [] })
  })

  it.each([
    ['the order of the keys', { x: 1, y: [2, 3] }, { y: [2, 3], x: 1 }],
    ['an undefined value', { x: 1 }, { x: 1, y: undefined }],
    ['NaN', { x: Number.NaN }, { x: Number.NaN }],
  ])('takes no step for a state that differs by %s only, and keeps the undone ones', (_difference, state, same) => {
    const history = undoState(recorded(state, 'b'))

    expect(recordState(history, same)).toBe(history)
  })

  it('forgets the oldest state beyond its limit', () => {
    const history = recorded(...Array.from({ length: HISTORY_LIMIT + 5 }, (_, index) => index))

    expect(history.past).toHaveLength(HISTORY_LIMIT)
    expect(history.past[0]).toBe(4)
  })
})
