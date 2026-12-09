/**
 * World Projection Definitions
 */

import type { ProjectionDefinition } from '../types'
import { geoEqualEarth, geoNaturalEarth1 } from 'd3-geo'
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

const EQUAL_EARTH: ProjectionDefinition = {
  id: 'equal-earth',
  name: 'projections.equalEarth.name',
  description: 'projections.equalEarth.description',
  category: ProjectionCategory.WORLD,
  family: ProjectionFamily.PSEUDOCYLINDRICAL,
  create: geoEqualEarth,

  capabilities: {
    preserves: ['area'],
    distorts: ['angle', 'distance'],
    supportsComposite: false,
  },

  creator: 'Bojan Šavrič, Tom Patterson, Bernhard Jenny',
  year: 2018,

  metadata: {
    epsgCode: '8857',
    infoUrl: 'https://en.wikipedia.org/wiki/Equal_Earth_projection',
    experimental: false,
  },
}

export const WORLD_PROJECTIONS: ProjectionDefinition[] = [
  NATURAL_EARTH,
  EQUAL_EARTH,
]
