/**
 * Types for the options of an initialization and of a preset load
 */

import type { SharedLink } from '@/core/view'
import type { PresetId } from '@/types/branded'

export interface AtlasInitializationOptions {
  sharedLink?: SharedLink
  // A saved composition of the selected atlas, as its JSON text gives it, opened in place of the default preset
  saved?: unknown
  // A change of atlas, which the browser storage keeps once it succeeds
  writes?: boolean
  // What asks for the opening, for the audience measurement: a link, a choice in the editor, or an address that names no atlas. The restoration of the previous atlas gives none
  askedBy?: 'link' | 'choice' | 'address'
}

export interface PresetLoadOptions {
  presetId: PresetId
}
