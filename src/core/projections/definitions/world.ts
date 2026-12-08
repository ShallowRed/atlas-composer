/**
 * World Projection Definitions
 */

import type { ProjectionDefinition } from '../types'
import { geoNaturalEarth1 } from 'd3-geo'
import { ProjectionCategory, ProjectionFamily } from '../types'

const NATURAL_EARTH: ProjectionDefinition = {
  id: 'natural-earth',
  name: 'projections.naturalEarth.name',
  description: 'projections.naturalEarth.description',
  category: ProjectionCategory.WORLD,
  family: ProjectionFamily.PSEUDOCYLINDRICAL,
  create: geoNaturalEarth1,

  capabilities: {
    preserves: [],
    distorts: ['area', 'angle', 'distance'],
    supportsComposite: false,
  },

  aliases: ['naturalEarth1', 'natural-earth-1'],

  creator: 'Tom Patterson',
  year: 2007,

  metadata: {
    infoUrl: 'https://en.wikipedia.org/wiki/Natural_Earth_projection',
    experimental: false,
  },
}

export const WORLD_PROJECTIONS: ProjectionDefinition[] = [
  NATURAL_EARTH,
]
