import { sampleHeight } from './terrain.js';

// Hand-crafted named Landmarks around the starting open-world region
export const LANDMARKS = [
  { id: 'valley',   name: 'Emerald Crossroads',  x: 0,    z: 0,    desc: 'Starting Valley Lane', found: true },
  { id: 'overlook', name: 'Sunridge Overlook',   x: 112,  z: -240, desc: 'Lakeside Vista',       found: false },
  { id: 'mill',     name: 'Whispering Mill',     x: -145, z: -135, desc: 'Windmill Hilltop',     found: false },
  { id: 'bridge',   name: 'Lagoon Causeway',     x: 105,  z: -185, desc: 'Timber Water Bridge',  found: false },
  { id: 'summit',   name: 'Pinecrest Summit',    x: -22,  z: -415, desc: 'High Alpine Pass',     found: false },
  { id: 'bay',      name: 'Amber Cove',          x: -172, z: 185,  desc: 'Coastal Peninsula',    found: false },
  { id: 'grove',    name: 'Copper Birch Hollow', x: 265,  z: 45,   desc: 'Autumn Forest Loop',   found: false },
];
for (const lm of LANDMARKS) lm.y = sampleHeight(lm.x, lm.z);
