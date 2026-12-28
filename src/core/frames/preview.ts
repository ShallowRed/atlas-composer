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
