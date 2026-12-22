import { afterEach, expect, it, vi } from 'vitest'
import { readAudienceChoice, writeAudienceChoice } from '../audience-choice'

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
})

it('counts by default, and keeps the refusal until the person takes it back', () => {
  expect(readAudienceChoice()).toEqual({ ok: true, value: true })
  writeAudienceChoice(false)
  expect(readAudienceChoice()).toEqual({ ok: true, value: false })
  writeAudienceChoice(true)
  expect(readAudienceChoice()).toEqual({ ok: true, value: true })
  expect(localStorage).toHaveLength(0)
})

it('gives a typed error when the browser refuses the storage', () => {
  const fail = () => {
    throw new DOMException('refused', 'SecurityError')
  }
  vi.stubGlobal('localStorage', { getItem: fail, setItem: fail, removeItem: fail })

  expect(readAudienceChoice()).toEqual({ ok: false, error: { code: 'STORAGE_READ_FAILED' } })
  expect(writeAudienceChoice(false)).toEqual({ ok: false, error: { code: 'STORAGE_WRITE_FAILED', quotaExceeded: false } })
  expect(writeAudienceChoice(true)).toEqual({ ok: false, error: { code: 'STORAGE_WRITE_FAILED', quotaExceeded: false } })
})
