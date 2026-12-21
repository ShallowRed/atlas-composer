import type { StorageError } from '@/core/types/errors'
import type { Result } from '@/core/types/result'
import { err, ok } from '@/core/types/result'

// The origin of the site is shared with the other GitHub Pages of the account, hence the prefix
const KEY = 'atlas-composer:saved-composition'

function writeFailure(error: unknown): Result<never, StorageError> {
  return err({ code: 'STORAGE_WRITE_FAILED', quotaExceeded: error instanceof DOMException && error.name === 'QuotaExceededError' })
}

export function readSavedComposition(): Result<string | null, StorageError> {
  try {
    return ok(localStorage.getItem(KEY))
  }
  catch {
    return err({ code: 'STORAGE_READ_FAILED' })
  }
}

export function writeSavedComposition(text: string): Result<void, StorageError> {
  try {
    localStorage.setItem(KEY, text)
    return ok(undefined)
  }
  catch (error) {
    return writeFailure(error)
  }
}

export function removeSavedComposition(): Result<void, StorageError> {
  try {
    localStorage.removeItem(KEY)
    return ok(undefined)
  }
  catch (error) {
    return writeFailure(error)
  }
}
