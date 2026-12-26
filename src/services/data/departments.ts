import type { MultiLineString, Topology } from 'topojson-specification'
import type { GeoDataError } from '@/core/types/errors'
import type { Result } from '@/core/types/result'
import { feature } from 'topojson-client'
import { DEPARTMENTS } from '@/core/atlases/departments'
import { err, ok } from '@/core/types/result'
import { JsonFileLoader } from '@/services/data/json-file-loader'

const OBJECT_NAME = 'departments'

/** Reads the boundaries between the departments */
export async function loadDepartments(): Promise<Result<GeoJSON.MultiLineString, GeoDataError>> {
  const topology = await JsonFileLoader.loadJSON<Topology<Record<string, MultiLineString>>>(DEPARTMENTS.path)
  if (!topology.ok) {
    return topology
  }
  const boundaries = topology.value.objects?.[OBJECT_NAME]
  return boundaries ? ok(feature(topology.value, boundaries).geometry) : err({ code: 'GEODATA_MISSING_OBJECT', objectName: OBJECT_NAME })
}
