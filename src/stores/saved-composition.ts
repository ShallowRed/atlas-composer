import type { CompositeProjectionConfig } from '@atlas-composer/specification'
import type { StorageError } from '@/core/types/errors'
import type { Result } from '@/core/types/result'
import type { AtlasId } from '@/types/branded'

import { defineStore } from 'pinia'
import { computed, ref, shallowRef } from 'vue'
import { getAtlasConfig } from '@/core/atlases/registry'
import { readCompositionFile } from '@/core/presets'
import { parseSavedComposition } from '@/core/presets/saved-composition'
import { DEFAULT_CANVAS_DIMENSIONS } from '@/core/projections/defaults'
import { err } from '@/core/types/result'
import { readSavedComposition, removeSavedComposition, writeSavedComposition } from '@/services/storage/saved-composition'
import { useGeoDataStore } from '@/stores/geoData'
import { useUIStore } from '@/stores/ui'
import { logger } from '@/utils/logger'

const debug = logger.store.config

// An execution of initializeAtlas is under way: the stores may hold a partial state
const OPENING = Symbol('opening')
// The JSON text of a composition file without its date, null for no file
type FileText = string | null

// The text that the browser storage held at the opening, with what its metadata gives
interface SavedText {
  text: string
  atlasId: AtlasId | null
  date: number | null
}

interface PendingReplacement extends SavedText {
  date: number
  tracedZoneCount: number
}

// The two exports of a same state differ by their date only
function withoutDate({ metadata: { exportDate: _date, ...metadata }, ...file }: CompositeProjectionConfig): string {
  return JSON.stringify({ ...file, metadata })
}

// Writes the file unless the next opening would refuse it, for example when a placement gives NaN, which JSON writes as null
function writeReadable(file: CompositeProjectionConfig): Result<void, StorageError> {
  const text = JSON.stringify(file)
  const read = readCompositionFile(JSON.parse(text), { atlasConfig: getAtlasConfig(file.metadata.atlasId as AtlasId), canvasDimensions: DEFAULT_CANVAS_DIMENSIONS })
  if (!read.ok) {
    debug('Composition that the editor would not reopen: %O', read.error)
    return err({ code: 'STORAGE_WRITE_FAILED', quotaExceeded: false })
  }
  return writeSavedComposition(text)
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

  // The saved composition that the editor cannot open, which stays in the storage until the person downloads it or closes its window
  const unreadable = shallowRef<SavedText | null>(null)
  // The saved composition with traced zones that the editor did not open, under a link or after a failure: its replacement needs an answer
  const pendingReplacement = shallowRef<PendingReplacement | null>(null)
  const isReplacementAsked = ref(false)
  const isReplacementKept = ref(false)
  // The text whose value the opening under way applies
  let resumed: SavedText | null = null

  const isUnsaved = computed(() => lastWritten.value !== OPENING && isDirty.value)

  // The composition to resume, or the atlas alone when only the atlas of the text can be read
  function readAtOpening({ withLink }: { withLink: boolean }): { atlasId: AtlasId | null, value?: unknown } | null {
    unreadable.value = null
    pendingReplacement.value = null
    isReplacementAsked.value = false
    isReplacementKept.value = false
    resumed = null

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
    const { atlasId, date } = parsed
    if (parsed.state === 'unreadable') {
      unreadable.value = { text: read.value, atlasId, date }
      return { atlasId }
    }
    if (parsed.tracedZoneCount > 0) {
      pendingReplacement.value = { text: read.value, atlasId, date: parsed.date, tracedZoneCount: parsed.tracedZoneCount }
    }
    if (withLink) {
      return null
    }
    resumed = { text: read.value, atlasId, date }
    return { atlasId, value: parsed.value }
  }

  // The specification refuses the value that readAtOpening gave
  function markUnreadable(): void {
    unreadable.value = resumed
    pendingReplacement.value = null
  }

  function beginOpening(): void {
    if (lastWritten.value !== OPENING) {
      beforeOpening = lastWritten.value
      lastWritten.value = OPENING
    }
  }

  // At the end of the last execution of initializeAtlas; writes tells that a change of atlas succeeded, which is written at once,
  // and resumes that the opening applied the saved composition, so that changes replace it without question
  function endOpening({ writes, resumes = false }: { writes: boolean, resumes?: boolean }): void {
    if (resumes) {
      pendingReplacement.value = null
    }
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

  // Writes the composition when it differs from the last file held as written, and removes the saved one when no territory is checked.
  // An unreadable composition whose window is not closed stays as it is. So does one whose replacement needs an answer, and leaving tells
  // that the person cannot answer now
  function save({ leaving = false }: { leaving?: boolean } = {}): void {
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
      if (unreadable.value) {
        isDirty.value = true
        return
      }
      if (pendingReplacement.value) {
        isDirty.value = true
        if (!leaving && !isReplacementKept.value) {
          isReplacementAsked.value = true
        }
        return
      }
      const written = exported.ok ? writeReadable(exported.value) : removeSavedComposition()
      if (!written.ok) {
        fail(written.error)
        return
      }
      lastWritten.value = file
      hasFailed = false
    }
    isDirty.value = false
  }

  // The person downloaded the unreadable composition or closed its window
  function dismissUnreadable(): void {
    unreadable.value = null
    save()
  }

  function answerReplacement(answer: 'replace' | 'keep'): void {
    isReplacementAsked.value = false
    if (answer === 'keep') {
      isReplacementKept.value = true
      return
    }
    pendingReplacement.value = null
    save()
  }

  return {
    isUnsaved,
    unreadable,
    pendingReplacement,
    isReplacementAsked,
    isReplacementKept,
    readAtOpening,
    markUnreadable,
    beginOpening,
    endOpening,
    markChanged,
    save,
    dismissUnreadable,
    answerReplacement,
  }
})
