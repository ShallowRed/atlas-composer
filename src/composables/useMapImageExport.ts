import { useActionCount } from '@/composables/useActionCount'
import { ImageExportService } from '@/services/rendering/image-export-service'
import { useAtlasStore } from '@/stores/atlas'
import { downloadBlob } from '@/utils/download'

export type MapImageFormat = 'svg' | 'png'

// Downloads the composite map drawn on the page as an image; false when no map is drawn
export function useMapImageExport() {
  const atlasStore = useAtlasStore()
  const { countAction } = useActionCount()

  async function downloadMapImage(format: MapImageFormat): Promise<boolean> {
    const svg = ImageExportService.findMapSvg()
    if (!svg) {
      return false
    }
    const blob = format === 'svg' ? await ImageExportService.svgToBlob(svg) : await ImageExportService.svgToPngBlob(svg)
    downloadBlob(blob, `${atlasStore.selectedAtlasId || 'map'}-map.${format}`)
    countAction({ name: 'map-exported', format, method: 'download' })
    return true
  }

  return { downloadMapImage }
}
