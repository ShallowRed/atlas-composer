import type { CompositeConfigContext } from '@/core/presets'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { loadAtlasFromConfigs, franceCompositionFile as validConfig } from '@/__tests__/test-utils'
import { getAtlasConfig } from '@/core/atlases/registry'
import { err } from '@/core/types/result'
import { createAtlasId } from '@/types/branded'
import { CompositeImportService } from '../composite-import-service'

describe('compositeImportService', () => {
  let context: CompositeConfigContext

  beforeAll(async () => {
    await loadAtlasFromConfigs(createAtlasId('france'))
    context = { atlasConfig: getAtlasConfig(createAtlasId('france')), canvasDimensions: { width: 800, height: 600 } }
  })

  function importConfig(config: unknown) {
    return CompositeImportService.importFromJSON(JSON.stringify(config), context)
  }

  describe('importFromJSON', () => {
    it('should successfully parse valid JSON config', () => {
      expect(importConfig(validConfig)).toEqual({ ok: true, value: validConfig })
    })

    it('should reject invalid JSON', () => {
      expect(CompositeImportService.importFromJSON('{ invalid json }', context)).toEqual(err({ code: 'IMPORT_MALFORMED_JSON' }))
    })
  })

  describe('importFromFile', () => {
    it('should reject non-JSON files', async () => {
      const file = new File(['{}'], 'config.txt', { type: 'text/plain' })

      expect(await CompositeImportService.importFromFile(file, context)).toEqual(err({ code: 'IMPORT_NOT_JSON_FILE', fileName: 'config.txt' }))
    })

    it('should reject files that are too large', async () => {
      const largeContent = 'x'.repeat(11 * 1024 * 1024) // 11MB
      const file = new File([largeContent], 'config.json', { type: 'application/json' })

      expect(await CompositeImportService.importFromFile(file, context)).toEqual(err({ code: 'IMPORT_FILE_TOO_LARGE', fileName: 'config.json', maxSizeInMb: 10 }))
    })

    it('should report a file that cannot be read', async () => {
      const file = new File(['{}'], 'config.json', { type: 'application/json' })
      vi.spyOn(file, 'text').mockRejectedValue(new Error('read failed'))

      expect(await CompositeImportService.importFromFile(file, context)).toEqual(err({ code: 'IMPORT_FILE_UNREADABLE', fileName: 'config.json' }))
    })

    it('should successfully import valid JSON file', async () => {
      const file = new File([JSON.stringify(validConfig)], 'config.json', { type: 'application/json' })

      expect(await CompositeImportService.importFromFile(file, context)).toEqual({ ok: true, value: validConfig })
    })
  })
})
