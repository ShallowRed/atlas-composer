interface BasemapAttribution {
  // Complete without a link, since an exported image holds it
  attribution: string
  // The short form of the attribution, on one line under the map, which opens to the full one
  attributionSummary: string
}

interface RasterSourceDefinition extends BasemapAttribution {
  kind: 'raster'
  // Template of a Web Mercator tile, with {z}, {x} and {y}
  tiles: string
  tileSize: number
  maxZoom: number
}

// Terrarium: the altitude of each pixel in its red, green and blue, shaded in the browser
interface ReliefSourceDefinition extends RasterSourceDefinition {
  // The vector source of the water, whose tiles have the size of the tiles of altitudes
  water: 'streets'
}

interface VectorSourceDefinition extends BasemapAttribution {
  kind: 'vector'
  // TileJSON whose tiles[0] is the current template of the OpenMapTiles tiles
  tileJson: string
  tileSize: number
  maxZoom: number
}

export type BasemapSourceDefinition = RasterSourceDefinition | ReliefSourceDefinition | VectorSourceDefinition

export const BASEMAP_SOURCE_DEFINITIONS = {
  relief: {
    kind: 'raster',
    tiles: 'https://tiles.mapterhorn.com/{z}/{x}/{y}.webp',
    tileSize: 512,
    maxZoom: 12,
    water: 'streets',
    attributionSummary: 'Mapterhorn, OpenFreeMap ©\u00A0OpenStreetMap',
    // Copernicus asks for its notice of a modified model and for its sentence on liability (article 6 of the license of WorldDEM-30)
    attribution: 'Relief shaded and reprojected from Mapterhorn and its sources https://mapterhorn.com/attribution, produced using Copernicus WorldDEM-30 ©\u00A0DLR e.V. 2010-2014 and ©\u00A0Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved. The organisations in charge of the Copernicus programme by law or by delegation do not incur any liability for any use of the Copernicus WorldDEM-30. Water from OpenFreeMap ©\u00A0OpenMapTiles, ©\u00A0OpenStreetMap contributors https://www.openstreetmap.org/copyright',
  },
  imagery: {
    kind: 'raster',
    tiles: 'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2024_3857/default/g/{z}/{y}/{x}.jpg',
    tileSize: 256,
    maxZoom: 13,
    attributionSummary: 'EOxCloudless by EOX',
    attribution: 'EOxCloudless https://cloudless.eox.at by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2024)',
  },
  streets: {
    kind: 'vector',
    tileJson: 'https://tiles.openfreemap.org/planet',
    tileSize: 512,
    maxZoom: 10,
    attributionSummary: 'OpenFreeMap ©\u00A0OpenStreetMap',
    attribution: 'OpenFreeMap ©\u00A0OpenMapTiles, ©\u00A0OpenStreetMap contributors https://www.openstreetmap.org/copyright',
  },
} as const satisfies Record<string, BasemapSourceDefinition>

export type DrawnBasemapSource = keyof typeof BASEMAP_SOURCE_DEFINITIONS
export type BasemapSource = 'none' | DrawnBasemapSource

// The attribute of an image of a basemap on the map, whose value is its source
export const SOURCE_ATTRIBUTE = 'data-basemap-source'

export const BASEMAP_SOURCES = ['none', ...Object.keys(BASEMAP_SOURCE_DEFINITIONS)] as BasemapSource[]

// The address of a tile
export function tileUrl(template: string, zoom: number, x: number, y: number): string {
  return template.replace('{z}', String(zoom)).replace('{x}', String(x)).replace('{y}', String(y))
}

// The addresses that a source requests, each up to a slash: a policy or a filter that admits them admits no other service of the same host.
// A raster source gives the folder of its tiles, before their first placeholder; the template of a vector source comes from its TileJSON, whose host it shares
export function sourceAddresses(source: BasemapSourceDefinition): string[] {
  if (source.kind === 'vector') {
    return [`${new URL(source.tileJson).origin}/`]
  }
  const { tiles } = source
  const folder = tiles.slice(0, tiles.lastIndexOf('/', tiles.indexOf('{')) + 1)
  return 'water' in source ? [folder, ...sourceAddresses(BASEMAP_SOURCE_DEFINITIONS[source.water])] : [folder]
}
