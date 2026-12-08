import { createAtlasId } from '@/types/branded'

// The atlas of the free world, the only atlas without catalogue, whose custom composite holds traced zones
export const FREE_WORLD_ATLAS_ID = createAtlasId('world')

export function isFreeWorld(atlasId: string): boolean {
  return atlasId === FREE_WORLD_ATLAS_ID
}
