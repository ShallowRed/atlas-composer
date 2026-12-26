import type { DrawnBasemapSource } from '@/core/basemap'
import { SOURCE_ATTRIBUTE } from '@/core/basemap'
import { mapAttribution } from '@/core/view'
import { logger } from '@/utils/logger'

const debug = logger.render.export

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg'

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

// The mean width of a character of the attribution, over its font size
const CHARACTER_WIDTH = 0.52

const EDITOR_OVERLAY_SELECTOR = '.map-selection, .map-hover, .map-draft, .border-zone-overlays, .selection-handle, .selection-label, .border-zone-overlay'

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
   * the images of the basemap, held in blob URLs of this page, written in data URLs,
   * and the attribution of these images and of the outlines written under the map.
   */
  static async toSvgString(svg: SVGSVGElement): Promise<string> {
    return new XMLSerializer().serializeToString(await this.standaloneSvg(svg))
  }

  private static async standaloneSvg(svg: SVGSVGElement): Promise<SVGSVGElement> {
    const clone = svg.cloneNode(true) as SVGSVGElement

    // Inline computed styles before stripping editor overlays so source and clone node lists stay aligned
    this.inlineComputedStyles(svg, clone)
    this.stripEditorOverlays(clone)
    await this.embedImages(clone)

    // The size of the canvas of the composition, which the viewBox of the map holds
    const { width, height } = svg.viewBox.baseVal
    clone.setAttribute('width', String(width))
    clone.setAttribute('height', String(height))

    const attribution = this.attributionOf(clone)
    const root = attribution ? this.withAttribution(clone, attribution, { width, height }) : clone
    root.setAttribute('xmlns', SVG_NAMESPACE)
    root.setAttribute('xmlns:xlink', 'http://www.w3.org/1999/xlink')
    return root
  }

  // While a basemap replaces another one, the map can hold an image of both; the page hides the outlines by a rule of style, inlined in the clone
  private static attributionOf(map: SVGSVGElement): string {
    return mapAttribution({
      basemaps: new Set([...map.querySelectorAll(`[${SOURCE_ATTRIBUTE}]`)].map(image => image.getAttribute(SOURCE_ATTRIBUTE) as DrawnBasemapSource)),
      outlines: [...map.querySelectorAll<SVGPathElement>('.borders path')].some(path => path.style.visibility !== 'hidden'),
      departments: map.querySelector('.departments') !== null,
    })
  }

  // The map, nested to stay clipped to its canvas, above the attribution on a white band, readable on any page
  private static withAttribution(map: SVGSVGElement, attribution: string, canvas: { width: number, height: number }): SVGSVGElement {
    const { fontSize, margin, lineHeight, lines } = this.layOutAttribution(canvas.width, attribution)
    const bandHeight = Math.ceil((lines.length + 0.5) * lineHeight)

    const root = document.createElementNS(SVG_NAMESPACE, 'svg')
    root.setAttribute('viewBox', `0 0 ${canvas.width} ${canvas.height + bandHeight}`)
    root.setAttribute('width', String(canvas.width))
    root.setAttribute('height', String(canvas.height + bandHeight))

    const band = document.createElementNS(SVG_NAMESPACE, 'rect')
    band.setAttribute('y', String(canvas.height))
    band.setAttribute('width', String(canvas.width))
    band.setAttribute('height', String(bandHeight))
    band.setAttribute('fill', '#fff')

    const text = document.createElementNS(SVG_NAMESPACE, 'text')
    text.setAttribute('font-family', 'Arial, Helvetica, sans-serif')
    text.setAttribute('font-size', String(fontSize))
    text.setAttribute('fill', '#555')
    text.append(...lines.map((line, index) => {
      const span = document.createElementNS(SVG_NAMESPACE, 'tspan')
      span.setAttribute('x', String(margin))
      span.setAttribute('y', String(canvas.height + (index + 1) * lineHeight))
      span.textContent = line
      return span
    }))

    root.append(map, band, text)
    return root
  }

  private static layOutAttribution(width: number, attribution: string): { fontSize: number, margin: number, lineHeight: number, lines: string[] } {
    const fontSize = Math.max(8, width / 100)
    const margin = fontSize / 2
    const maxLength = Math.floor((width - 2 * margin) / (fontSize * CHARACTER_WIDTH))
    const lines: string[] = []
    for (const word of attribution.split(' ')) {
      const line = lines.at(-1)
      if (line !== undefined && line.length + 1 + word.length <= maxLength) {
        lines[lines.length - 1] = `${line} ${word}`
      }
      else {
        lines.push(word)
      }
    }
    return { fontSize, margin, lineHeight: fontSize * 1.3, lines }
  }

  private static stripEditorOverlays(svg: SVGSVGElement): void {
    svg.querySelectorAll(EDITOR_OVERLAY_SELECTOR).forEach(node => node.remove())
  }

  static async svgToBlob(svg: SVGSVGElement): Promise<Blob> {
    return this.blobOf(await this.standaloneSvg(svg))
  }

  private static blobOf(standalone: SVGSVGElement): Blob {
    return new Blob([new XMLSerializer().serializeToString(standalone)], { type: 'image/svg+xml;charset=utf-8' })
  }

  // Rasterizes the SVG to a PNG of twice its size, on a transparent background
  static async svgToPngBlob(svg: SVGSVGElement): Promise<Blob> {
    const scale = 2
    const standalone = await this.standaloneSvg(svg)
    const url = URL.createObjectURL(this.blobOf(standalone))

    try {
      const image = await this.loadImage(url)
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(Number(standalone.getAttribute('width')) * scale)
      canvas.height = Math.round(Number(standalone.getAttribute('height')) * scale)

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
}
