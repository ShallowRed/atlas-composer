// The composition file of an atlas and the file of its outlines have the same name
export function exportFileName(atlasId: string, extension: 'json' | 'geojson'): string {
  return `${atlasId}-projection.${extension}`
}

export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}
