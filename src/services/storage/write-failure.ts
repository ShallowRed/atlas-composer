import type { StorageError } from '@/core/types/errors'
import type { Result } from '@/core/types/result'
import { err } from '@/core/types/result'

export function writeFailure(error: unknown): Result<never, StorageError> {
  return err({ code: 'STORAGE_WRITE_FAILED', quotaExceeded: error instanceof DOMException && error.name === 'QuotaExceededError' })
}
