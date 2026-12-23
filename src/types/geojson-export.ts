export interface GeoJsonExport {
  content: string
  fileName: string
  // canvas: longitudes and latitudes of the page, on which no other data fits. main-frame: those of the projection of the largest frame
  coordinateSpace: 'canvas' | 'main-frame'
}
