import { expect, it, vi } from 'vitest'
import { loadExplanations } from '@/services/atlas/explanations-loader'
import { createAtlasId } from '@/types/branded'

vi.mock('../../../../configs/explanations/japan.json', () => {
  throw new Error('unreachable')
})

it('reads the statements of an atlas, none when it has no file, and reports a file that does not load', async () => {
  const france = await loadExplanations(createAtlasId('france'))

  expect(france.ok && france.value.length).toBeGreaterThan(0)
  expect(await loadExplanations(createAtlasId('portugal'))).toEqual({ ok: true, value: [] })
  expect(await loadExplanations(createAtlasId('japan'))).toEqual({ ok: false, error: { code: 'JSON_FILE_UNREACHABLE', path: 'configs/explanations/japan.json' } })
})
