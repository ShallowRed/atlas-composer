import { createAtlasId } from '@/types/branded'

/** The atlas whose map can show the boundaries of the departments, the territory that they divide and their file, written by scripts/dev/fetch-departments.ts */
export const DEPARTMENTS = {
  atlasId: createAtlasId('france'),
  territoryCode: 'FR-MET',
  path: 'france-departments.json',
} as const
