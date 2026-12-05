export function getTerritoryFillColor(): string {
  return 'color-mix(in oklch, var(--color-primary) 20%, transparent)'
}

export function getTerritoryStrokeColor(): string {
  return 'var(--color-primary)'
}

export function getNeighborFill(): { color: string, opacity: number } {
  return { color: 'var(--color-base-content)', opacity: 0.12 }
}

export function getNeighborStroke(): { color: string, opacity: number, width: number } {
  return { color: 'var(--color-base-content)', opacity: 0.3, width: 0.5 }
}
