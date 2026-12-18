export interface VectorPalette {
  land: string
  water: string
  wood: string
  grass: string
  ice: string
  residential: string
  minorRoad: string
  majorRoad: string
  motorway: string
  region: string
  country: string
  label: string
  labelHalo: string
}

export const VECTOR_PALETTE: VectorPalette = {
  land: '#f4f1ea',
  water: '#a9cfe0',
  wood: '#cfe3c1',
  grass: '#e1ecd0',
  ice: '#ffffff',
  residential: '#e8e2da',
  minorRoad: '#ffffff',
  majorRoad: '#f2c46b',
  motorway: '#e5935a',
  region: '#b9a6c4',
  country: '#8a6f9c',
  label: '#222222',
  labelHalo: 'rgba(255, 255, 255, 0.85)',
}
