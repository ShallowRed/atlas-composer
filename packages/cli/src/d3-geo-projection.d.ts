declare module 'd3-geo-projection' {
  import type { AreaGeometry } from '@atlas-composer/preset-library'
  import type { GeoStream } from 'd3-geo'
  import type { LineGeometry, PointLikeGeometry, ProjectableGeometry } from './geojson.js'

  interface StreamProjection { stream: (output: GeoStream) => GeoStream }

  export function geoProject<Feature extends { type: 'Feature', geometry: AreaGeometry }>(
    feature: Feature,
    projection: StreamProjection,
  ): Omit<Feature, 'geometry'> & { geometry: AreaGeometry | null }
  export function geoProject<Feature extends { type: 'Feature', geometry: LineGeometry }>(
    feature: Feature,
    projection: StreamProjection,
  ): Omit<Feature, 'geometry'> & { geometry: LineGeometry | null }
  export function geoProject<Feature extends { type: 'Feature', geometry: PointLikeGeometry }>(
    feature: Feature,
    projection: StreamProjection,
  ): Omit<Feature, 'geometry'> & { geometry: PointLikeGeometry | null }
  export function geoProject<Feature extends { type: 'Feature', geometry: ProjectableGeometry }>(
    feature: Feature,
    projection: StreamProjection,
  ): Omit<Feature, 'geometry'> & { geometry: ProjectableGeometry | null }
  export function geoProject<Collection extends { type: 'FeatureCollection', features: ReadonlyArray<{ geometry: AreaGeometry }> }>(
    collection: Collection,
    projection: StreamProjection,
  ): Collection

  export function geoStitch(geometry: AreaGeometry): AreaGeometry
}
