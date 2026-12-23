import type { AtlasId } from '@/types/branded'
import { readFile } from 'node:fs/promises'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { startApplication } from '@/__tests__/composite-utils'
import { readPresetFiles } from '@/__tests__/test-utils'
import { err } from '@/core/types/result'
import { PresetLoader } from '@/services/presets/preset-loader'
import { createPresetId } from '@/types/branded'

const FRANCE = 'france' as AtlasId
const COMPOSITE_PRESET = createPresetId('france-departments-equal')

function stubPresetFile(rewrite: (preset: any) => unknown) {
  vi.stubGlobal('fetch', async (url: string) =>
    new Response(JSON.stringify(rewrite(JSON.parse(await readFile(`.${url}`, 'utf8'))))))
}

function issuesOf(result: Awaited<ReturnType<typeof PresetLoader.loadPreset>>) {
  return !result.ok && result.error.code === 'PRESET_INVALID' ? result.error.issues : []
}

describe('loadPreset', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('loads a preset', async () => {
    await startApplication(FRANCE)
    stubPresetFile(preset => preset)

    const result = await PresetLoader.loadPreset(COMPOSITE_PRESET)

    expect(result).toMatchObject({ ok: true, value: { id: COMPOSITE_PRESET, atlasId: FRANCE, type: 'composite-custom' } })
  })

  it('refuses a preset that the registry does not declare', async () => {
    await startApplication(FRANCE)

    const result = await PresetLoader.loadPreset(createPresetId('france-nothing'))

    expect(result).toEqual(err({ code: 'PRESET_UNKNOWN', presetId: 'france-nothing' }))
  })

  it('reports the file that does not load', async () => {
    await startApplication(FRANCE)
    const { path } = readPresetFiles().find(({ id }) => id === COMPOSITE_PRESET)!
    vi.stubGlobal('fetch', async () => new Response('', { status: 404 }))

    const result = await PresetLoader.loadPreset(COMPOSITE_PRESET)

    expect(result).toEqual(err({ code: 'JSON_FILE_NOT_FOUND', path: `/${path}` }))
  })

  it('refuses a composite preset with a territory without rotate nor center', async () => {
    await startApplication(FRANCE)
    stubPresetFile((preset) => {
      const [territory] = preset.territories
      delete territory.projection.parameters.rotate
      delete territory.projection.parameters.center
      return preset
    })

    const result = await PresetLoader.loadPreset(COMPOSITE_PRESET)

    expect(issuesOf(result)).toEqual([{ code: 'PRESET_POSITIONING_REQUIRED', territory: 'FR-MET' }])
  })

  it('refuses a composite preset with an empty projection identifier', async () => {
    await startApplication(FRANCE)
    stubPresetFile((preset) => {
      preset.territories[0].projection.id = ''
      return preset
    })

    const result = await PresetLoader.loadPreset(COMPOSITE_PRESET)

    expect(issuesOf(result)).toEqual([{ code: 'PRESET_PROJECTION_ID_INVALID', territory: 'FR-MET' }])
  })

  it('refuses a composite preset file that contains null', async () => {
    await startApplication(FRANCE)
    stubPresetFile(() => null)

    const result = await PresetLoader.loadPreset(COMPOSITE_PRESET)

    expect(issuesOf(result)).toContainEqual({ code: 'PRESET_SCHEMA_INVALID_TYPE', path: '/' })
  })
})
