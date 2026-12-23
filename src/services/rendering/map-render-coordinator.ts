import type { DrawnBasemapSource } from '@/core/basemap'
import type { FramePlacement } from '@/core/frames'
import { FINGERPRINT_ATTRIBUTE, SOURCE_ATTRIBUTE } from '@/core/basemap'

const SVG_NS = 'http://www.w3.org/2000/svg'

interface BasemapPicture {
  url: string
  source: DrawnBasemapSource
}

export class MapRenderCoordinator {
  // The basemap goes under every other layer, in a group that the pointer goes through
  private static basemapGroup(svg: SVGSVGElement): SVGGElement {
    const existing = svg.querySelector<SVGGElement>(':scope > g.basemap')
    if (existing) {
      return existing
    }
    const group = document.createElementNS(SVG_NS, 'g')
    group.setAttribute('class', 'basemap')
    group.setAttribute('pointer-events', 'none')
    svg.insertBefore(group, svg.firstChild)
    return group
  }

  private static basemapImage({ url, source }: BasemapPicture, [x, y, width, height]: number[]): SVGImageElement {
    const image = document.createElementNS(SVG_NS, 'image')
    image.setAttribute('href', url)
    image.setAttribute('x', String(x))
    image.setAttribute('y', String(y))
    image.setAttribute('width', String(width))
    image.setAttribute('height', String(height))
    image.setAttribute('preserveAspectRatio', 'none')
    image.setAttribute(SOURCE_ATTRIBUTE, source)
    return image
  }

  // Without placements, the image covers the viewBox, over the previous content until it is decoded, and carries the fingerprint of a complete image; with placements, the image of a previous view shows each rectangle `from` in the rectangle `to` of the current view, in a nested svg that clips and scales it.
  // The promise ends once the image is decoded, or could not be
  static async insertBasemap(svg: SVGSVGElement, picture: BasemapPicture, options: { placements: FramePlacement[], view: number[] } | { fingerprint?: string } = {}): Promise<void> {
    const group = MapRenderCoordinator.basemapGroup(svg)
    if (!('placements' in options)) {
      const previous = [...group.children]
      const { x, y, width, height } = svg.viewBox.baseVal
      const image = MapRenderCoordinator.basemapImage(picture, [x, y, width, height])
      if (options.fingerprint) {
        image.setAttribute(FINGERPRINT_ATTRIBUTE, options.fingerprint)
      }
      group.append(image)
      // A browser paints an image that it has not decoded yet as empty: the previous content stays under it until then
      await image.decode().catch(() => {})
      previous.forEach(element => element.remove())
      return
    }
    group.replaceChildren(...options.placements.map(({ from: [[fx0, fy0], [fx1, fy1]], to: [[tx0, ty0], [tx1, ty1]] }) => {
      const nested = document.createElementNS(SVG_NS, 'svg')
      nested.setAttribute('viewBox', `${fx0} ${fy0} ${fx1 - fx0} ${fy1 - fy0}`)
      nested.setAttribute('x', String(tx0))
      nested.setAttribute('y', String(ty0))
      nested.setAttribute('width', String(tx1 - tx0))
      nested.setAttribute('height', String(ty1 - ty0))
      nested.setAttribute('preserveAspectRatio', 'none')
      nested.append(MapRenderCoordinator.basemapImage(picture, options.view))
      return nested
    }))
  }

  static removeBasemap(svg: SVGSVGElement): void {
    svg.querySelector(':scope > g.basemap')?.replaceChildren()
  }
}
