// Builds public/data/sky.json (bright stars, star names, constellation lines) for the
// "Your sky tonight" chart, from d3-celestial's data by Olaf Frohn (BSD 3-clause licence; star
// positions from the Hipparcos catalogue). Run with `npm run build:stars`; rarely needed.
//
// Output: { stars: [[raDeg, decDeg, mag], …] for mag ≤ MAG_LIMIT, names: [[raDeg, decDeg, name], …]
// for the brightest named stars, lines: [[[raDeg, decDeg], …], …] }. RA 0–360°, J2000.
import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = 'https://raw.githubusercontent.com/ofrohn/d3-celestial/master/data/';
const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'data', 'sky.json');
const MAG_LIMIT = 5.0;
const NAME_LIMIT = 1.6;

const get = async (f) => {
  const r = await fetch(BASE + f);
  if (!r.ok) throw new Error(`${r.status} for ${f}`);
  return r.json();
};
const ra360 = (ra) => +(((ra % 360) + 360) % 360).toFixed(3);

const stars = await get('stars.6.json');
const names = await get('starnames.json');
const lines = await get('constellations.lines.json');

const out = {
  licence: 'BSD 3-clause, Copyright (c) 2015 Olaf Frohn; see LICENSE-d3-celestial.txt',
    source: 'd3-celestial by Olaf Frohn (BSD 3-clause; Copyright (c) 2015, Olaf Frohn), from the Hipparcos catalogue. J2000, degrees.',
  stars: [],
  names: [],
  lines: [],
};
for (const f of [...stars.features].sort((a, b) => a.properties.mag - b.properties.mag)) { // brightest first, so names go to the brighter star
  const { mag } = f.properties;
  if (mag > MAG_LIMIT) continue;
  const [ra, dec] = f.geometry.coordinates;
  out.stars.push([ra360(ra), +dec.toFixed(3), +mag.toFixed(2)]);
  const n = names[String(f.id)]?.name;
  // Bright named stars, plus Polaris for finding north. Skip a name right next to one already kept
  // (α Centauri A and B have one each).
  const near = (x) => Math.abs(x[0] - ra360(ra)) < 0.3 && Math.abs(x[1] - dec) < 0.3;
  if (n && (mag <= NAME_LIMIT || n === 'Polaris') && !out.names.some(near)) out.names.push([ra360(ra), +dec.toFixed(3), n]);
}
for (const f of lines.features) {
  for (const seg of f.geometry.coordinates) out.lines.push(seg.map(([ra, dec]) => [ra360(ra), +dec.toFixed(3)]));
}
await writeFile(OUT, JSON.stringify(out));
console.log(`Wrote ${out.stars.length} stars, ${out.names.length} names, ${out.lines.length} line segments to public/data/sky.json (${(JSON.stringify(out).length / 1024).toFixed(0)} KB)`);
