import type { GeoProjection } from 'd3-geo'
import type { CompositeView } from '@/services/projection/composite-projection'
import { geoConicConformal, geoEquirectangular, geoMercator, geoPath } from 'd3-geo'
import { describe, expect, it, vi } from 'vitest'
import { DepartmentOverlayService } from '@/services/rendering/department-overlay-service'

const BOUNDARIES: GeoJSON.MultiLineString = { type: 'MultiLineString', coordinates: [[[1, 47], [3, 48]], [[2, 45], [4, 46]]] }

interface Frame { code: string, projection: GeoProjection, projectionId?: string }

const MAIN: Frame = { code: 'FR-MET', projection: geoConicConformal().parallels([44, 49]).center([2, 46.5]).scale(2000) }
const INSET: Frame = { code: 'ZZ-1', projection: geoConicConformal().parallels([44, 49]).center([2.4, 48.8]).scale(9000) }

function compositeOf(...frames: Frame[]) {
  return ({
    getAllSubProjectionData: () => frames.map(({ code, projection, projectionId = 'conic-conformal' }) => ({ territoryCode: code, projection, projectionId })),
  }) as unknown as CompositeView
}

// The entries of a map, each with an outline of metropolitan France and a layer of borders
function mapOf(...codes: string[]) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.innerHTML = [...codes, 'FR-RE'].map(code => `<g class="entry" data-entry="${code}"><g class="territories"><path data-territory="${code === 'FR-RE' ? code : 'FR-MET'}" data-entry="${code}" d="M0,0H${code.length}V9Z"/></g><g class="borders"/></g>`).join('')
  return svg
}

function apply(service: DepartmentOverlayService, frames: Frame[], onBasemap = false) {
  const svg = mapOf(...frames.map(({ code }) => code))
  service.applyDepartments(svg, { boundaries: BOUNDARIES, territoryCode: 'FR-MET', customComposite: compositeOf(...frames, { code: 'FR-RE', projection: geoMercator() }), onBasemap })
  return svg
}

const pathIn = (svg: SVGSVGElement, code: string) => svg.querySelector(`[data-entry="${code}"] > .departments > path`)

describe('departments of a map', () => {
  it('draws the boundaries with the projection of each entry that draws the territory, between it and the borders', () => {
    const svg = apply(new DepartmentOverlayService(), [MAIN, INSET])

    expect(pathIn(svg, 'FR-MET')?.getAttribute('d')).toBe(geoPath(MAIN.projection)(BOUNDARIES))
    expect(pathIn(svg, 'ZZ-1')?.getAttribute('d')).toBe(geoPath(INSET.projection)(BOUNDARIES))
    expect([...svg.querySelectorAll('.entry')].map(entry => [...entry.children].map(layer => layer.getAttribute('class')))).toEqual([
      ['territories', 'departments', 'borders'],
      ['territories', 'departments', 'borders'],
      ['territories', 'borders'],
    ])
  })

  it('cuts the boundaries off at the outline drawn in the entry', () => {
    const svg = apply(new DepartmentOverlayService(), [MAIN, INSET])

    for (const code of ['FR-MET', 'ZZ-1']) {
      const id = pathIn(svg, code)?.getAttribute('clip-path')?.slice('url(#'.length, -1)
      expect(svg.querySelector(`clipPath[id="${id}"] path`)?.getAttribute('d')).toBe(svg.querySelector(`path[data-entry="${code}"]`)?.getAttribute('d'))
    }
  })

  it('keeps the path of an entry until its projection changes', () => {
    const service = new DepartmentOverlayService()
    const streams = vi.spyOn(MAIN.projection, 'stream')
    apply(service, [MAIN])
    apply(service, [MAIN], true)
    expect(streams).toHaveBeenCalledOnce()

    const moved = { ...MAIN, projection: geoConicConformal().parallels([44, 49]).center([2, 46.5]).scale(2100) }
    expect(pathIn(apply(service, [moved]), 'FR-MET')?.getAttribute('d')).toBe(geoPath(moved.projection)(BOUNDARIES))

    const mercator = { code: 'FR-MET', projection: geoMercator().scale(500), projectionId: 'mercator' }
    const equirectangular = { code: 'FR-MET', projection: geoEquirectangular().scale(500), projectionId: 'equirectangular' }
    apply(service, [mercator])
    expect(pathIn(apply(service, [equirectangular]), 'FR-MET')?.getAttribute('d')).toBe(geoPath(equirectangular.projection)(BOUNDARIES))
  })
})
