import type { EditorState } from '@atlas-composer/specification'

/** The rule that gives the free world its countries: de facto control, which Natural Earth follows, or the maps of the United Nations */
export type BorderRule = 'de-facto' | NonNullable<EditorState['borders']>

export const BORDER_RULES: readonly BorderRule[] = ['de-facto', 'un-maps']

export const DEFAULT_BORDER_RULE: BorderRule = 'de-facto'
