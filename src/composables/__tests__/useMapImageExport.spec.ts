import type { AtlasId } from '@/types/branded'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { startApplication } from '@/__tests__/composite-utils'
import { ImageExportService } from '@/services/rendering/image-export-service'
import { useTelemetryStore } from '@/stores/telemetry'
import { downloadBlob } from '@/utils/download'
import { useMapImageExport } from '../useMapImageExport'

vi.mock('@/utils/download', () => ({ downloadBlob: vi.fn() }))

beforeEach(async () => {
  await startApplication('france' as AtlasId)
  vi.spyOn(ImageExportService, 'svgToBlob').mockResolvedValue(new Blob())
  vi.spyOn(ImageExportService, 'svgToPngBlob').mockResolvedValue(new Blob())
})

afterEach(() => {
  vi.restoreAllMocks()
})

it.each(['svg', 'png'] as const)('counts a map downloaded in %s once the file is given to the browser', async (format) => {
  vi.spyOn(ImageExportService, 'findMapSvg').mockReturnValue(document.createElementNS('http://www.w3.org/2000/svg', 'svg'))
  const countAction = vi.spyOn(useTelemetryStore(), 'countAction')

  expect(await useMapImageExport().downloadMapImage(format)).toBe(true)

  expect(downloadBlob).toHaveBeenCalledWith(expect.any(Blob), `france-map.${format}`)
  expect(countAction.mock.calls.map(([action]) => action)).toEqual([{ name: 'map-exported', format, method: 'download' }])
})

it('counts nothing when no map is drawn', async () => {
  vi.spyOn(ImageExportService, 'findMapSvg').mockReturnValue(null)
  const countAction = vi.spyOn(useTelemetryStore(), 'countAction')

  expect(await useMapImageExport().downloadMapImage('svg')).toBe(false)
  expect(countAction).not.toHaveBeenCalled()
})
