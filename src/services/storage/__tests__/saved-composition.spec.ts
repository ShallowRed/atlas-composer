import { afterEach, describe, expect, it, vi } from 'vitest'
import { readSavedComposition, removeSavedComposition, writeSavedComposition } from '../saved-composition'

function throwing(name: string) {
  const fail = () => {
    throw new DOMException('refused', name)
  }
  vi.stubGlobal('localStorage', { getItem: fail, setItem: fail, removeItem: fail })
}

describe('the saved composition in the browser storage', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('reads the text as it was written, under the key of the application, and nothing once removed', () => {
    expect(readSavedComposition()).toEqual({ ok: true, value: null })

    writeSavedComposition('{"a": 1}')
    expect(localStorage.getItem('atlas-composer:saved-composition')).toBe('{"a": 1}')
    expect(readSavedComposition()).toEqual({ ok: true, value: '{"a": 1}' })

    removeSavedComposition()
    expect(readSavedComposition()).toEqual({ ok: true, value: null })
  })

  it.each([['QuotaExceededError', true], ['SecurityError', false]])('gives a typed error when the browser throws %s', (name, quotaExceeded) => {
    throwing(name)

    expect(readSavedComposition()).toEqual({ ok: false, error: { code: 'STORAGE_READ_FAILED' } })
    expect(writeSavedComposition('text')).toEqual({ ok: false, error: { code: 'STORAGE_WRITE_FAILED', quotaExceeded } })
    expect(removeSavedComposition()).toEqual({ ok: false, error: { code: 'STORAGE_WRITE_FAILED', quotaExceeded } })
  })
})
