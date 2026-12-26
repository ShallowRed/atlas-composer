import type { AtlasExplanations } from '#types'
import type { JsonFileError } from '@/core/types/errors'
import type { Result } from '@/core/types/result'
import type { AtlasId } from '@/types/branded'
import { err, ok } from '@/core/types/result'

// The build makes a chunk of each file, loaded with the page of its atlas
const FILES = import.meta.glob<AtlasExplanations>('../../../configs/explanations/*.json', { import: 'default' })

export async function loadExplanations(atlasId: AtlasId): Promise<Result<AtlasExplanations['explanations'], JsonFileError>> {
  const path = `configs/explanations/${atlasId}.json`
  const load = FILES[`../../../${path}`]
  if (!load) {
    return ok([])
  }
  try {
    return ok((await load()).explanations)
  }
  catch {
    return err({ code: 'JSON_FILE_UNREACHABLE', path })
  }
}
