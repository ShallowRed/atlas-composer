import type { Territory } from '@/types'

type GeoDataService = any

export interface TerritoryLoadResult {
  territories: Territory[]
}

export class TerritoryDataLoader {
  static create(): TerritoryDataLoader {
    return new TerritoryDataLoader()
  }

  async loadTerritories(service: GeoDataService): Promise<TerritoryLoadResult> {
    const allTerritoriesData = await service.getAllTerritories()

    if (allTerritoriesData.length === 0) {
      return { territories: [] }
    }

    const territories: Territory[] = allTerritoriesData.map((territoryData: any) => ({
      name: territoryData.territory.name,
      code: territoryData.territory.code,
      area: territoryData.territory.area,
      region: territoryData.territory.region || 'Other',
      data: {
        type: 'FeatureCollection' as const,
        features: [territoryData.feature],
      },
    }))

    return { territories }
  }
}
