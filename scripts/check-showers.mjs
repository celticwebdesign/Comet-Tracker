// Compares each meteor shower worked out from its parent's orbit (src/showers.js) with the
// observed shower (IMO values in SHOWERS): date of the peak (as solar longitude), entry speed and
// radiant. Run with `npm run check:showers`.
//
// Streams whose dust still follows the parent's present orbit must match closely ("strict").
// The others are reported but not failed: their dust left the parent centuries or millennia ago
// and has drifted (Halley's two showers, Encke's Taurids, the Quadrantids' broken-up parent).
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SHOWERS, streamCrossings, matchCrossing, skySeparation } from '../src/showers.js';
import { elementsAt, msToJD } from '../src/sky.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const data = JSON.parse(await readFile(join(HERE, '..', 'public', 'data', 'comets.json'), 'utf8'));
const byId = Object.fromEntries(data.comets.map((c) => [c.id, c]));

const STRICT = new Set(['perseids', 'leonids', 'draconids', 'ursids', 'lyrids', 'geminids']);
const TOL = { lambda: 3, speed: 4, radiant: 6 }; // degrees of solar longitude, km/s, degrees

const year = Date.UTC(2026, 0, 1);
let fails = 0;
console.log('Shower'.padEnd(18) + 'gap AU'.padStart(8) + '  Δdate'.padStart(8) + '  speed obs/model'.padStart(18) + '  radiant off'.padStart(13) + '  model radiant in');
for (const s of SHOWERS) {
  const parent = byId[s.parent];
  if (!parent) { console.log(`skip ${s.name}: parent ${s.parent} not in catalogue`); fails++; continue; }
  const el = elementsAt(parent, msToJD(year + 182 * 86400e3));
  const m = matchCrossing(s, streamCrossings(el, year));
  if (!m) {
    const strict = STRICT.has(s.id);
    if (strict) fails++;
    console.log(`${strict ? 'FAIL' : 'note'} ${s.name.padEnd(17)} no crossing within 0.35 AU of Earth's orbit`);
    continue;
  }
  const off = skySeparation(s.ra, s.dec, m.ra, m.dec);
  const good = m.dLambda <= TOL.lambda && Math.abs(m.speedKms - s.speed) <= TOL.speed && off <= TOL.radiant;
  const strict = STRICT.has(s.id);
  if (strict && !good) fails++;
  const tag = good ? 'ok  ' : strict ? 'FAIL' : 'note';
  console.log(`${tag} ${s.name.padEnd(17)}${m.gap.toFixed(3).padStart(8)}${(m.dLambda.toFixed(1) + '°').padStart(8)}${`${s.speed} / ${m.speedKms.toFixed(1)}`.padStart(18)}${(off.toFixed(1) + '°').padStart(13)}  ${m.constellation}`);
}
console.log(fails ? `\n${fails} strict check(s) failed` : '\nAll strict showers match their parent\'s orbit');
process.exit(fails ? 1 : 0);
