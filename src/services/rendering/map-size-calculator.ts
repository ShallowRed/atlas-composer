export interface MapSizeConfig {
  compositeWidth: number
  compositeHeight: number
}

export interface MapSize {
  width: number
  height: number
}

export class MapSizeCalculator {
  private static readonly DEFAULT_CONFIG: MapSizeConfig = {
    compositeWidth: 800,
    compositeHeight: 600,
  }

  static calculateSize(options: { config?: Partial<MapSizeConfig> }): MapSize {
    const config = { ...this.DEFAULT_CONFIG, ...options.config }
    return {
      width: config.compositeWidth,
      height: config.compositeHeight,
    }
  }
}
