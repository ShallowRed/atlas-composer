export const TRANSITION_DURATION = {
  fade: 250,
  slide: 200,
  renderDelay: 50,
  minLoadingDisplay: 350,
} as const

export const STATE_DURATION = {
  switchingView: TRANSITION_DURATION.fade * 2,
} as const
