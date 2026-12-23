import { logger } from '@/utils/logger'

const debug = logger.render.export

/**
 * Style properties copied onto the exported SVG. The rendered map relies on
 * `currentColor` and DaisyUI CSS variables (e.g. var(--color-neutral)) that
 * only resolve inside the app's DOM, so exports must inline computed values.
 */
const INLINED_STYLE_PROPERTIES = [
  'fill',
  'fill-opacity',
  'stroke',
  'stroke-width',
  'stroke-opacity',
  'stroke-dasharray',
  'stroke-linecap',
  'stroke-linejoin',
  'opacity',
  'visibility',
  'display',
  'font-family',
  'font-size',
  'font-weight',
  'text-anchor',
] as const

const EDITOR_OVERLAY_SELECTOR = '.map-selection, .map-hover, .border-zone-overlays, .selection-handle, .selection-label, .border-zone-overlay'

export class ImageExportService {
  /**
   * Locates the composite map SVG in the document: the steps Composition and Export of the editor
   * mount a single composite MapRenderer.
   */
  static findMapSvg(): SVGSVGElement | null {
    return document.querySelector<SVGSVGElement>('.map-plot svg')
  }

  /**
   * Serializes an SVG element to a standalone SVG document string,
   * with computed styles inlined so theme colors survive outside the app,
   * editor-only interaction overlays stripped,
   * and the images of the basemap, held in blob URLs of this page, written in data URLs.
   */
  static async toSvgString(svg: SVGSVGElement): Promise<string> {
    const clone = svg.cloneNode(true) as SVGSVGElement

    // Inline computed styles before stripping editor overlays so source and clone node lists stay aligned
    this.inlineComputedStyles(svg, clone)
    this.stripEditorOverlays(clone)
    await this.embedImages(clone)

    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
    clone.setAttribute('xmlns:xlink', 'http://www.w3.org/1999/xlink')

    const { width, height } = this.getExportSize(svg)
    clone.setAttribute('width', String(width))
    clone.setAttribute('height', String(height))

    return new XMLSerializer().serializeToString(clone)
  }

  private static stripEditorOverlays(svg: SVGSVGElement): void {
    svg.querySelectorAll(EDITOR_OVERLAY_SELECTOR).forEach(node => node.remove())
  }

  static async svgToBlob(svg: SVGSVGElement): Promise<Blob> {
    return new Blob([await this.toSvgString(svg)], { type: 'image/svg+xml;charset=utf-8' })
  }

  // Rasterizes the SVG to a PNG of twice the size of the canvas, on a transparent background
  static async svgToPngBlob(svg: SVGSVGElement): Promise<Blob> {
    const scale = 2
    const svgBlob = await this.svgToBlob(svg)
    const url = URL.createObjectURL(svgBlob)

    try {
      const image = await this.loadImage(url)
      const { width, height } = this.getExportSize(svg)

      const canvas = document.createElement('canvas')
      canvas.width = Math.round(width * scale)
      canvas.height = Math.round(height * scale)

      const context = canvas.getContext('2d')
      if (!context) {
        throw new Error('Canvas 2D context unavailable')
      }

      context.drawImage(image, 0, 0, canvas.width, canvas.height)

      return await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((blob) => {
          if (blob) {
            resolve(blob)
          }
          else {
            reject(new Error('Failed to encode PNG'))
          }
        }, 'image/png')
      })
    }
    finally {
      URL.revokeObjectURL(url)
    }
  }

  private static loadImage(url: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
      const image = new Image()
      image.onload = () => resolve(image)
      image.onerror = () => reject(new Error('Failed to load SVG for rasterization'))
      image.src = url
    })
  }

  private static async embedImages(svg: SVGSVGElement): Promise<void> {
    const images = [...svg.querySelectorAll('image')].filter(image => image.getAttribute('href')?.startsWith('blob:'))
    await Promise.all(images.map(async (image) => {
      image.setAttribute('href', await this.dataUrl(image.getAttribute('href')!))
    }))
  }

  // The image of a URL of this page, encoded in PNG in a data URL
  private static async dataUrl(url: string): Promise<string> {
    const image = await this.loadImage(url)
    const canvas = document.createElement('canvas')
    canvas.width = image.naturalWidth
    canvas.height = image.naturalHeight
    const context = canvas.getContext('2d')
    if (!context) {
      throw new Error('Canvas 2D context unavailable')
    }
    context.drawImage(image, 0, 0)
    return canvas.toDataURL('image/png')
  }

  private static inlineComputedStyles(source: SVGSVGElement, target: SVGSVGElement): void {
    const sourceNodes = [source, ...source.querySelectorAll('*')]
    const targetNodes = [target, ...target.querySelectorAll('*')]

    if (sourceNodes.length !== targetNodes.length) {
      debug('SVG clone node count mismatch (%d vs %d), styles may be incomplete', sourceNodes.length, targetNodes.length)
    }

    const count = Math.min(sourceNodes.length, targetNodes.length)
    for (let i = 0; i < count; i++) {
      const sourceNode = sourceNodes[i]!
      const targetNode = targetNodes[i]!
      if (!(targetNode instanceof SVGElement) && !(targetNode instanceof HTMLElement)) {
        continue
      }

      const computed = window.getComputedStyle(sourceNode)
      for (const property of INLINED_STYLE_PROPERTIES) {
        const value = computed.getPropertyValue(property)
        if (value) {
          targetNode.style.setProperty(property, value)
        }
      }
    }
  }

  // The size of the canvas of the composition, which the viewBox of the map holds
  private static getExportSize(svg: SVGSVGElement): { width: number, height: number } {
    const { width, height } = svg.viewBox.baseVal
    return { width, height }
  }
}
