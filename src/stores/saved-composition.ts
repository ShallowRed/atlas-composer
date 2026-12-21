import type { CompositeProjectionConfig } from '@atlas-composer/specification'
import type { StorageError } from '@/core/types/errors'
import type { AtlasId } from '@/types/branded'

import { defineStore } from 'pinia'
import { computed, ref, shallowRef } from 'vue'
import { parseSavedComposition } from '@/core/presets/saved-composition'
import { readSavedComposition, removeSavedComposition, writeSavedComposition } from '@/services/storage/saved-composition'
import { useGeoDataStore } from '@/stores/geoData'
import { useUIStore } from '@/stores/ui'
import { logger } from '@/utils/logger'

const debug = logger.store.config

// An execution of initializeAtlas is under way: the stores may hold a partial state
const OPENING = Symbol('opening')
// The JSON text of a composition file without its date, null for no file
type FileText = string | null

// The two exports of a same state differ by their date only
function withoutDate({ metadata: { exportDate: _date, ...metadata }, ...file }: CompositeProjectionConfig): string {
  return JSON.stringify({ ...file, metadata })
}

// The composition of the editor in the browser storage. src/stores/composition.ts imports it for the openings,
// so this store reads the composition through the export and does not import that store
export const useSavedCompositionStore = defineStore('savedComposition', () => {
  const geoDataStore = useGeoDataStore()
  const uiStore = useUIStore()

  // The last file held as written, which the export is compared with: the file of the last opening, then of each writing
  const lastWritten = shallowRef<FileText | typeof OPENING>(null)
  // The last file held as written before the opening under way, and before the ones that it supersedes
  let beforeOpening: FileText = null
  const isDirty = ref(false)
  // A failure shows its message once, until a writing succeeds
  let hasFailed = false

  const isUnsaved = computed(() => lastWritten.value !== OPENING && isDirty.value)

  // The composition to resume, or the atlas alone when only the atlas of the text can be read
  function readAtOpening({ withLink }: { withLink: boolean }): { atlasId: AtlasId | null, value?: unknown } | null {
    const read = readSavedComposition()
    if (!read.ok) {
      debug('Saved composition not read: %O', read.error)
      return null
    }
    if (read.value === null) {
      return null
    }

    const parsed = parseSavedComposition(read.value, Date.now())
    if (parsed.state === 'expired') {
      const removed = removeSavedComposition()
      debug('Expired saved composition: %O', removed.ok ? 'removed' : removed.error)
      return null
    }
    if (withLink) {
      return null
    }
    return parsed.state === 'readable'
      ? { atlasId: parsed.atlasId, value: parsed.value }
      : { atlasId: parsed.atlasId }
  }

  function beginOpening(): void {
    if (lastWritten.value !== OPENING) {
      beforeOpening = lastWritten.value
      lastWritten.value = OPENING
    }
  }

  // At the end of the last execution of initializeAtlas; writes tells that a change of atlas succeeded, which is written at once
  function endOpening({ writes }: { writes: boolean }): void {
    if (writes) {
      lastWritten.value = beforeOpening
      save()
      return
    }
    const exported = geoDataStore.exportConfiguration()
    lastWritten.value = exported.ok ? withoutDate(exported.value) : null
    isDirty.value = false
  }

  function markChanged(): void {
    isDirty.value = true
  }

  function fail(error: StorageError): void {
    debug('Composition not saved: %O', error)
    isDirty.value = true
    if (!hasFailed) {
      hasFailed = true
      uiStore.showErrorToast(error, 5000)
    }
  }

  // Writes the composition when it differs from the last file held as written, and removes the saved one when no territory is checked
  function save(_options: { leaving?: boolean } = {}): void {
    if (lastWritten.value === OPENING) {
      return
    }
    const exported = geoDataStore.exportConfiguration()
    if (!exported.ok && exported.error.code === 'EXPORT_NOT_AVAILABLE') {
      isDirty.value = false
      return
    }
    const file = exported.ok ? withoutDate(exported.value) : null
    if (file !== lastWritten.value) {
      const written = exported.ok ? writeSavedComposition(JSON.stringify(exported.value)) : removeSavedComposition()
      if (!written.ok) {
        fail(written.error)
        return
      }
      lastWritten.value = file
      hasFailed = false
    }
    isDirty.value = false
  }

  return { isUnsaved, readAtOpening, beginOpening, endOpening, markChanged, save }
})
