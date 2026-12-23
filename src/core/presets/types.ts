import type { CompositeProjectionConfig } from '@atlas-composer/specification'
import type { AtlasId, PresetId } from '@/types/branded'

export interface Preset {
  id: PresetId
  atlasId: AtlasId
  type: 'composite-custom'
  config: CompositeProjectionConfig
}
