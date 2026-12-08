export interface MapSizeConfig {
  baseWidth: number
  baseHeight: number
  compositeWidth: number
  compositeHeight: number
}

export interface MapSize {
  width: number
  height: number
}

export class MapSizeCalculator {
  private static readonly DEFAULT_CONFIG: MapSizeConfig = {
    baseWidth: 500,
    baseHeight: 400,
    compositeWidth: 800,
    compositeHeight: 600,
  }

  static calculateSize(options: {
    mode: 'simple' | 'composite'
    width?: number
    height?: number
    config?: Partial<MapSizeConfig>
  }): MapSize {
    const config = { ...this.DEFAULT_CONFIG, ...options.config }

    if (options.mode === 'composite') {
      return {
        width: config.compositeWidth,
        height: config.compositeHeight,
      }
    }

    return {
      width: options.width || config.baseWidth,
      height: options.height || config.baseHeight,
    }
  }
}
