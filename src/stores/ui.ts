import type { BasemapSource } from '@/core/basemap'
import type { AppError } from '@/core/types/errors'
import type { TerritoryCode } from '@/types/branded'
import { defineStore } from 'pinia'
import { computed, ref } from 'vue'

type ToastContent = { message: string } | { error: AppError }

type ToastMessage = ToastContent & {
  id: string
  type: 'error' | 'success' | 'warning' | 'info'
  duration?: number
}

export const useUIStore = defineStore('ui', () => {
  const showGraticule = ref(false)
  const showCompositionBorders = ref(true)
  const showMapLimits = ref(true)
  const showFrameLabels = ref(false)
  const showOutlines = ref(true)
  // A display preference, outside the shared link and the exported configuration
  const basemap = ref<BasemapSource>('relief')
  // Without a basemap, the territories are filled; over a basemap, only their outline is drawn
  const fillTerritories = computed(() => basemap.value === 'none')
  // Without a basemap, the outlines always show
  const drawsOutlines = computed(() => showOutlines.value || basemap.value === 'none')

  const hoveredTerritoryCode = ref<TerritoryCode | null>(null)

  // The map waits for the rectangle of an inset
  const isTracingInset = ref(false)
  // The zone traced on the map, whose name the person can write at once
  const namedZoneCode = ref<TerritoryCode | null>(null)

  const toasts = ref<ToastMessage[]>([])
  let toastIdCounter = 0

  function setHoveredTerritory(code: TerritoryCode | null) {
    hoveredTerritoryCode.value = code
  }

  function clearHoveredTerritory(code?: TerritoryCode) {
    if (code === undefined || hoveredTerritoryCode.value === code) {
      hoveredTerritoryCode.value = null
    }
  }

  function startTracingInset() {
    isTracingInset.value = true
    namedZoneCode.value = null
  }

  function stopTracingInset() {
    isTracingInset.value = false
  }

  function showToast(
    message: string,
    type: ToastMessage['type'] = 'info',
    duration = 3000,
  ) {
    return addToast({ message }, type, duration)
  }

  function showErrorToast(error: AppError, duration: number) {
    return addToast({ error }, 'error', duration)
  }

  function addToast(content: ToastContent, type: ToastMessage['type'], duration: number) {
    const id = `toast-${toastIdCounter++}`
    const toast: ToastMessage = { ...content, id, type, duration }
    toasts.value.push(toast)

    if (duration > 0) {
      setTimeout(() => {
        dismissToast(id)
      }, duration)
    }

    return id
  }

  function dismissToast(id: string) {
    const index = toasts.value.findIndex(t => t.id === id)
    if (index > -1) {
      toasts.value.splice(index, 1)
    }
  }

  return {
    showGraticule,
    showCompositionBorders,
    showMapLimits,
    showFrameLabels,
    showOutlines,
    basemap,
    fillTerritories,
    drawsOutlines,
    hoveredTerritoryCode,
    isTracingInset,
    namedZoneCode,
    toasts,

    setHoveredTerritory,
    clearHoveredTerritory,
    startTracingInset,
    stopTracingInset,
    showToast,
    showErrorToast,
    dismissToast,
  }
})
