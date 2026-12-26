import type { DrawnBasemapSource } from '@/core/basemap'
import type { ProjectionFrame } from '@/core/frames'
import type { BasemapError } from '@/core/types/errors'
import type { Result } from '@/core/types/result'
import type { BasemapImage } from '@/services/rendering/basemap-renderer'
import { computed, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useProjectionConfig } from '@/composables/useProjectionConfig'
import { useTerritoryData } from '@/composables/useTerritoryData'
import { useTerritoryNames } from '@/composables/useTerritoryNames'
import { DEPARTMENTS } from '@/core/atlases/departments'
import { BASEMAP_SOURCE_DEFINITIONS, basemapFingerprint, CACHED_PIXEL_RATIOS, VECTOR_PALETTE } from '@/core/basemap'
import { provisionalPlacements } from '@/core/frames'
import { DEFAULT_CANVAS_DIMENSIONS } from '@/core/projections/defaults'
import { ok } from '@/core/types/result'
import { cachedBasemap, renderBasemap } from '@/services/rendering/basemap-renderer'
import { DepartmentOverlayService } from '@/services/rendering/department-overlay-service'
import { FrameLabelService } from '@/services/rendering/frame-label-service'
import { GraticuleOverlayService } from '@/services/rendering/graticule-overlay-service'
import { MapOverlayService } from '@/services/rendering/map-overlay-service'
import { MapRenderCoordinator } from '@/services/rendering/map-render-coordinator'
import { useDepartmentsStore } from '@/stores/departments'
import { useGeoDataStore } from '@/stores/geoData'
import { useProjectionStore } from '@/stores/projection'
import { useTelemetryStore } from '@/stores/telemetry'
import { useUIStore } from '@/stores/ui'
import { logger } from '@/utils/logger'

const debug = logger.vue.composable

// Delay between the last render of a map and the render of its basemap
const BASEMAP_DELAY = 200
const DEPARTMENTS_SELECTOR = '.entry > .departments'
const OVERLAY_SELECTOR = ':scope > .map-overlays, :scope > .graticule-overlays, :scope > .frame-labels'
const MAX_CACHED_PIXEL_RATIO = Math.max(...CACHED_PIXEL_RATIOS)

export function useMapRender() {
  const projectionStore = useProjectionStore()
  const departmentsStore = useDepartmentsStore()
  const departmentOverlay = new DepartmentOverlayService()
  const geoDataStore = useGeoDataStore()
  const uiStore = useUIStore()
  const telemetryStore = useTelemetryStore()
  const { territoryName } = useTerritoryNames()
  const { territories } = useTerritoryData()
  const { getTerritoryProjectionName } = useProjectionConfig()
  const { locale } = useI18n()
  // The frames of the last render of this map, for its basemap
  let frames: ProjectionFrame[] = []

  const size = computed(() => projectionStore.canvasDimensions ?? DEFAULT_CANVAS_DIMENSIONS)

  async function renderSvg(): Promise<SVGSVGElement | null> {
    const cartographer = geoDataStore.cartographer
    if (!cartographer) {
      return null
    }

    debug('renderSvg() starting - territories: %o', geoDataStore.filteredTerritories.map(t => t.code))

    const { width, height } = size.value
    const rendered = await cartographer.render({
      width,
      height,
      titleOf: territoryName,
      fillTerritories: uiStore.fillTerritories,
    })
    frames = rendered.frames
    return rendered.svg
  }

  function applyOverlays(svg: SVGSVGElement) {
    for (const element of svg.querySelectorAll(`${OVERLAY_SELECTOR}, ${DEPARTMENTS_SELECTOR}`)) {
      element.remove()
    }

    const { width, height } = size.value
    const cartographer = geoDataStore.cartographer

    MapOverlayService.applyOverlays(svg, {
      showBorders: uiStore.showCompositionBorders,
      showLimits: uiStore.showMapLimits,
      width,
      height,
      customComposite: cartographer?.customComposite,
    })

    GraticuleOverlayService.applyGraticuleOverlays(svg, {
      showGraticule: uiStore.showGraticule,
      customComposite: cartographer?.customComposite,
    })

    if (departmentsStore.drawn && cartographer?.customComposite) {
      departmentOverlay.applyDepartments(svg, {
        boundaries: departmentsStore.drawn,
        territoryCode: DEPARTMENTS.territoryCode,
        customComposite: cartographer.customComposite,
        onBasemap: uiStore.basemap !== 'none',
      })
    }

    const kilometers = new Intl.NumberFormat(locale.value, { style: 'unit', unit: 'kilometer' })
    FrameLabelService.applyFrameLabels(svg, {
      showFrameLabels: uiStore.showFrameLabels,
      canvas: { width, height },
      customComposite: cartographer?.customComposite,
      nameOf: code => territories.value.find(territory => territory.code === code)?.name ?? territoryName(code, code),
      projectionNameOf: getTerritoryProjectionName,
      formatKilometers: distance => kilometers.format(distance),
    })

    // Keep editor interaction overlays above map overlays when overlays redraw in place
    const editorOverlay = svg.querySelector(':scope > .map-hover, :scope > .map-selection')
    if (editorOverlay) {
      for (const layer of svg.querySelectorAll(OVERLAY_SELECTOR)) {
        svg.insertBefore(layer, editorOverlay)
      }
    }
  }

  let basemapController: AbortController | null = null
  let basemapTimer: ReturnType<typeof setTimeout> | null = null
  const basemapResult = shallowRef<Result<BasemapImage, BasemapError> | null>(null)
  // True from the scheduling of a basemap until its last image is decoded, or until its cancellation
  const basemapLoading = shallowRef(false)

  function cancelBasemap() {
    if (basemapTimer) {
      clearTimeout(basemapTimer)
      basemapTimer = null
    }
    basemapController?.abort()
    basemapController = null
    basemapLoading.value = false
  }

  // The image of the basemap on the map, with what produced it: two images of the same key differ by their projections only; a complete image of a raster basemap keeps its fingerprint
  let shown: { url: string, key: string, fingerprint: string | null, frames: ProjectionFrame[], view: number[] } | null = null

  // The previous image stays on the map, where an export reads it, until the next one is decoded
  async function replaceShown(next: typeof shown, decoded?: Promise<void>) {
    const previous = shown
    shown = next
    if (decoded) {
      await decoded
    }
    if (previous) {
      URL.revokeObjectURL(previous.url)
    }
  }

  function basemapKey(basemap: DrawnBasemapSource): string {
    return BASEMAP_SOURCE_DEFINITIONS[basemap].kind === 'raster' ? basemap : `${basemap} ${locale.value}`
  }

  // Draws the basemap 200 ms after the last render of the map, at the resolution of the screen; until then, the previous image stays on the frames that only moved or scaled.
  // A raster basemap whose image the deployment rendered shows that image instead, at once on the first render
  function applyBasemap(svg: SVGSVGElement) {
    cancelBasemap()
    const basemap = uiStore.basemap
    if (basemap === 'none') {
      basemapResult.value = null
      MapRenderCoordinator.removeBasemap(svg)
      replaceShown(null)
      return
    }
    const renderedFrames = frames
    const { x, y, width: viewWidth, height: viewHeight } = svg.viewBox.baseVal
    const view = [x, y, viewWidth, viewHeight]
    const key = basemapKey(basemap)
    const { width, height } = size.value
    const pixelRatio = window.devicePixelRatio || 1
    // An image of the next whole ratio, scaled by the image element, serves a screen at 1.5
    const cachedRatio = Math.min(MAX_CACHED_PIXEL_RATIO, Math.ceil(pixelRatio))
    const fingerprint = BASEMAP_SOURCE_DEFINITIONS[basemap].kind === 'raster'
      ? basemapFingerprint(basemap, renderedFrames, { width, height, pixelRatio: cachedRatio })
      : null
    // The graticule or the borders draw the map again without changing its basemap
    if (fingerprint && shown?.fingerprint === fingerprint) {
      void MapRenderCoordinator.insertBasemap(svg, { url: shown.url, source: basemap }, { fingerprint })
      return
    }
    const controller = new AbortController()
    basemapController = controller
    basemapLoading.value = true
    const placements = shown?.key === key ? provisionalPlacements(shown.frames, renderedFrames) : []
    if (shown && placements.length > 0) {
      void MapRenderCoordinator.insertBasemap(svg, { url: shown.url, source: basemap }, { placements, view: shown.view })
    }
    const scheduledAt = Date.now()
    const show = (image: Blob, complete: boolean) => {
      const url = URL.createObjectURL(image)
      const decoded = MapRenderCoordinator.insertBasemap(svg, { url, source: basemap }, complete && fingerprint ? { fingerprint } : {})
      replaceShown({ url, key, fingerprint: complete ? fingerprint : null, frames: renderedFrames, view }, decoded)
      return decoded
    }

    const draw = async () => {
      basemapTimer = null
      try {
        if (fingerprint) {
          const cached = await cachedBasemap(fingerprint, controller.signal)
          if (controller.signal.aborted) {
            return
          }
          if (cached) {
            basemapResult.value = ok({ image: cached, missingTiles: 0 })
            await show(cached, true)
            return
          }
        }
        // The render starts 200 ms after the render of the map, as when no image is cached
        const remaining = BASEMAP_DELAY - (Date.now() - scheduledAt)
        if (remaining > 0) {
          await new Promise<void>(resolve => basemapTimer = setTimeout(resolve, remaining))
          basemapTimer = null
          if (controller.signal.aborted) {
            return
          }
        }
        const options = { width, height, palette: VECTOR_PALETTE, locale: locale.value, signal: controller.signal, zoomPixelRatio: pixelRatio }
        // Without a provisional image, a raster basemap draws a coarse first pass, then the pass at the resolution of the screen; a coarse pass would blur the provisional image of every frame, and a vector basemap costs the same at any resolution
        const passes = BASEMAP_SOURCE_DEFINITIONS[basemap].kind === 'raster' && placements.length === 0 ? [0.5, pixelRatio] : [pixelRatio]
        let decoded: Promise<void> | undefined
        for (const passRatio of passes) {
          const result = await renderBasemap(renderedFrames, basemap, { ...options, pixelRatio: passRatio })
          if (!result || controller.signal.aborted) {
            return
          }
          basemapResult.value = result
          if (!result.ok) {
            MapRenderCoordinator.removeBasemap(svg)
            replaceShown(null)
            return
          }
          decoded = show(result.value.image, passRatio === pixelRatio && pixelRatio === cachedRatio && result.value.missingTiles === 0)
        }
        await decoded
      }
      catch (error) {
        console.error('Error rendering the basemap', error)
        telemetryStore.reportError(error)
        if (basemapController === controller) {
          basemapResult.value = null
          MapRenderCoordinator.removeBasemap(svg)
          replaceShown(null)
        }
      }
      finally {
        if (basemapController === controller) {
          basemapLoading.value = false
        }
      }
    }

    if (fingerprint && !shown) {
      void draw()
    }
    else {
      basemapTimer = setTimeout(draw, BASEMAP_DELAY)
    }
  }

  function dispose() {
    cancelBasemap()
    replaceShown(null)
  }

  return {
    size,
    renderSvg,
    applyOverlays,
    applyBasemap,
    dispose,
    basemapResult,
    basemapLoading,
  }
}
