export interface CompositePreviewFrame {
  codes: string[]
  x: number
  y: number
  width: number
  height: number
  graticulePath: string
  contoursPath: string
  claimedPath: string
  antimeridianPath: string
  title: string
  subtitle: string
  labelX: number
  labelY: number
  labelAnchor: 'start' | 'end'
}

export interface CompositePreviewScene {
  width: number
  height: number
  frames: CompositePreviewFrame[]
}

export interface GlobeFootprintBox {
  codes: string[]
  path: string
  label: string
  labelX: number
  labelY: number
  labelAnchor: 'start' | 'middle' | 'end'
  showLabel: boolean
}

export interface GlobeFootprintScene {
  width: number
  height: number
  isGlobal: boolean
  spherePath: string
  graticulePath: string
  worldPath: string
  antimeridianPath: string
  boxes: GlobeFootprintBox[]
}
