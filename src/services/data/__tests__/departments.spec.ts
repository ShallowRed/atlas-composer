import { afterEach, describe, expect, it, vi } from 'vitest'
import { loadDepartments } from '@/services/data/departments'

describe('loadDepartments', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('reads the boundaries of the topology', async () => {
    const topology = { type: 'Topology', objects: { departments: { type: 'MultiLineString', arcs: [[0]] } }, arcs: [[[2, 47], [3, 48]]] }
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(topology))))

    expect(await loadDepartments()).toEqual({ ok: true, value: { type: 'MultiLineString', coordinates: [[[2, 47], [3, 48]]] } })
  })

  it.each([
    ['a file without the departments', () => new Response('{"type":"Topology","objects":{},"arcs":[]}'), 'GEODATA_MISSING_OBJECT'],
    ['a missing file', () => new Response('', { status: 404 }), 'JSON_FILE_NOT_FOUND'],
  ])('fails on %s', async (_case, answer, code) => {
    vi.stubGlobal('fetch', vi.fn(async () => answer()))

    const result = await loadDepartments()

    expect(!result.ok && result.error.code).toBe(code)
  })
})
