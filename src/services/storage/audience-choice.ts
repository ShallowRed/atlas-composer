import type { StorageError } from '@/core/types/errors'
import type { Result } from '@/core/types/result'
import { err, ok } from '@/core/types/result'
import { writeFailure } from '@/services/storage/write-failure'

const KEY = 'atlas-composer:audience-choice'
const REFUSED = 'refused'

// Whether the visits of this browser are counted. The storage holds the refusal only
export function readAudienceChoice(): Result<boolean, StorageError> {
  try {
    return ok(localStorage.getItem(KEY) !== REFUSED)
  }
  catch {
    return err({ code: 'STORAGE_READ_FAILED' })
  }
}

export function writeAudienceChoice(isCounted: boolean): Result<void, StorageError> {
  try {
    if (isCounted) {
      localStorage.removeItem(KEY)
    }
    else {
      localStorage.setItem(KEY, REFUSED)
    }
    return ok(undefined)
  }
  catch (error) {
    return writeFailure(error)
  }
}
