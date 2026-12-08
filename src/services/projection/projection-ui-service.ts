import { projectionRegistry } from '@/core/projections/registry'

interface ProjectionGroupOptions {
  value: string
  label: string
  category?: string
}

export interface ProjectionGroup {
  category: string
  options?: ProjectionGroupOptions[]
}

// The menu of a territory offers the projections marked supportsComposite
const OFFERED = { requiredCapabilities: { supportsComposite: true } }

export class ProjectionUIService {
  static getProjectionGroups(): ProjectionGroup[] {
    const filteredProjections = projectionRegistry.filter(OFFERED)

    const groups: { [key: string]: ProjectionGroupOptions[] } = {}

    filteredProjections.forEach((projection) => {
      const category = projection.category
      if (!groups[category]) {
        groups[category] = []
      }
      groups[category]!.push({
        value: projection.id,
        label: projection.name,
        category: projection.category,
      })
    })

    return Object.keys(groups).map(category => ({
      category,
      options: groups[category],
    }))
  }

  static getProjectionRecommendations(recommended: readonly string[] | undefined) {
    return projectionRegistry.recommend({ recommended, ...OFFERED })
  }
}
