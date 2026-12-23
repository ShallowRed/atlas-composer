// Least recently used entries leave first once the total weight exceeds the limit
export class TileCache<V> {
  private entries = new Map<string, { value: V, weight: number }>()
  private total = 0
  private readonly limit: number

  constructor(limit: number) {
    this.limit = limit
  }

  get(key: string): V | undefined {
    const entry = this.entries.get(key)
    if (entry) {
      this.entries.delete(key)
      this.entries.set(key, entry)
    }
    return entry?.value
  }

  set(key: string, value: V, weight: number): void {
    this.delete(key)
    this.entries.set(key, { value, weight })
    this.total += weight
    for (const [oldest, entry] of this.entries) {
      if (this.total <= this.limit || oldest === key) {
        break
      }
      this.entries.delete(oldest)
      this.total -= entry.weight
    }
  }

  weigh(key: string, weight: number): void {
    const entry = this.entries.get(key)
    if (entry) {
      this.set(key, entry.value, weight)
    }
  }

  delete(key: string): void {
    const entry = this.entries.get(key)
    if (entry) {
      this.entries.delete(key)
      this.total -= entry.weight
    }
  }
}
