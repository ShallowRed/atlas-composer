export function getTerritoryFillColor(claimed = false): string {
  return `color-mix(in oklch, ${getTerritoryStrokeColor(claimed)} 20%, transparent)`
}

export function getTerritoryStrokeColor(claimed = false): string {
  return claimed ? 'var(--color-claimed)' : 'var(--color-primary)'
}

export function getNeighborFill(): { color: string, opacity: number } {
  return { color: 'var(--color-base-content)', opacity: 0.12 }
}

export function getNeighborStroke(): { color: string, opacity: number, width: number } {
  return { color: 'var(--color-base-content)', opacity: 0.3, width: 0.5 }
}
