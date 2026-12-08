import type { CompositeProjectionConfig } from '@atlas-composer/specification'
import type { AtlasId } from '@/types/branded'

export interface Preset {
  id: string
  atlasId: AtlasId
  type: 'composite-custom'
  config: CompositeProjectionConfig
}
