// Checks the site's comet positions (catalogue element sets + src/kepler.js) against JPL Horizons
// position vectors, which come from a full numerical integration (planets, relativity, the
// comet's own gas jets). Run with `npm run check:comets` after `npm run build:catalogue`.
//
// For each test date it reports the heliocentric position error and the error in direction as
// seen from Earth, which is what matters for "where is it in the sky". Exit code 1 on failure.
//
// Test dates cover every orbit type, dates exactly between two element epochs (the worst case),
// close passes by Jupiter, and the ends of each comet's data span.
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cometState } from '../src/kepler.js';
import { elementsAt, planetPos, jdToMs, inDataSpan } from '../src/sky.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const CACHE = join(HERE, '.cache');
const data = JSON.parse(await readFile(join(HERE, '..', 'public', 'data', 'comets.json'), 'utf8'));
const byId = Object.fromEntries(data.comets.map((c) => [c.id, c]));

// Julian Days of a few calendar dates (UT midnight; TT−UT is ignored, as on the site).
const jd = (y, m, d) => {
  const a = Math.floor((14 - m) / 12), yy = y + 4800 - a, mm = m + 12 * a - 3;
  return d + Math.floor((153 * mm + 2) / 5) + 365 * yy + Math.floor(yy / 4) - Math.floor(yy / 100) + Math.floor(yy / 400) - 32045 - 0.5;
};

// [comet id, label, JD]. Gregorian dates only (all after 1582).
const CASES = [
  ['1P', 'Halley perihelion 1986', jd(1986, 2, 9)],
  ['1P', 'Halley near Earth 1910', jd(1910, 5, 20)],
  ['1P', 'Halley perihelion 2061', jd(2061, 7, 28)],
  ['1P', 'Halley 1607 return (edge of data)', jd(1607, 10, 27)],
  ['1P', 'Halley mid-way between epochs', jd(1985, 7, 2)],
  ['2P', 'Encke perihelion 2023', jd(2023, 10, 22)],
  ['2P', 'Encke mid-way between epochs', jd(2023, 7, 2)],
  ['67P', 'Rosetta era 2015', jd(2015, 8, 13)],
  ['67P', 'Before the 1959 Jupiter pass', jd(1950, 7, 2)],
  ['67P', 'Close to Jupiter, Feb 1959', jd(1959, 2, 4)],
  ['109P', 'Swift–Tuttle perihelion 1992', jd(1992, 12, 12)],
  ['12P', 'Pons–Brooks perihelion 2024', jd(2024, 4, 21)],
  ['Hale-Bopp', 'Hale–Bopp perihelion', jd(1997, 4, 1)],
  ['Hale-Bopp', 'Hale–Bopp at discovery', jd(1995, 7, 23)],
  ['Hyakutake', 'Hyakutake near Earth', jd(1996, 3, 25)],
  ['Lovejoy', 'Lovejoy grazing the Sun', jd(2011, 12, 16)],
  ['NEOWISE', 'NEOWISE at its best', jd(2020, 7, 15)],
  ['1I', 'ʻOumuamua at discovery', jd(2017, 10, 19)],
  ['2I', 'Borisov perihelion', jd(2019, 12, 8)],
  ['3I', '3I/ATLAS at discovery', jd(2025, 7, 1)],
  ['3I', '3I/ATLAS perihelion', jd(2025, 10, 29)],
];
// The "bright around now" comets change with each catalogue build: check each at its predicted peak.
for (const c of data.comets) {
  if (c.now) { const [y, m, d] = c.now.peakDate.split('-').map(Number); CASES.push([c.id, `${c.name} at predicted peak`.slice(0, 31), jd(y, m, d)]); }
}

// Tolerances. The site shows the sky to about a tenth of a degree, and the 3D view to far less.
// Positions very close to the Sun (Lovejoy, r ≈ 0.006 AU) are judged by relative error instead.
const MAX_SKY_DEG = 0.1;
const MAX_REL = 2e-3;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function getJson(url) {
  const file = join(CACHE, `${createHash('sha1').update(url).digest('hex')}.json`);
  try { return JSON.parse(await readFile(file, 'utf8')).body; } catch { /* not cached */ }
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} from Horizons`);
  const body = await res.json();
  await mkdir(CACHE, { recursive: true });
  await writeFile(file, JSON.stringify({ time: Date.now(), url, body }));
  await sleep(300);
  return body;
}

async function horizonsVector(comet, jdTdb) {
  const isComet = comet.id !== '1I';
  const p = new URLSearchParams({
    format: 'json', COMMAND: `'DES=${comet.spkid};${isComet ? 'CAP;NOFRAG' : ''}'`, EPHEM_TYPE: 'VECTORS',
    CENTER: "'500@10'", REF_PLANE: 'ECLIPTIC', REF_SYSTEM: 'J2000', OUT_UNITS: 'AU-D',
    VEC_TABLE: '1', CSV_FORMAT: 'YES', TLIST: `'${jdTdb}'`, TLIST_TYPE: 'JD',
  });
  const body = await getJson(`https://ssd.jpl.nasa.gov/api/horizons.api?${p}`);
  const r = body.result || '';
  const a = r.indexOf('$$SOE');
  if (a < 0) throw new Error(`Horizons gave no vector for ${comet.name}: ${r.slice(0, 200)}`);
  const f = r.slice(a + 5, r.indexOf('$$EOE')).trim().split(',').map((s) => s.trim());
  return [Number(f[2]), Number(f[3]), Number(f[4])];
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a) => Math.hypot(...a);
const angleDeg = (a, b) => {
  const c = (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (len(a) * len(b));
  return (Math.acos(Math.max(-1, Math.min(1, c))) * 180) / Math.PI;
};

let fails = 0;
console.log('Comet'.padEnd(36) + 'r (AU)'.padStart(8) + 'error (AU)'.padStart(12) + 'from Earth'.padStart(12) + '  days from epoch');
for (const [id, label, jdTdb] of CASES) {
  const comet = byId[id];
  if (!comet) { console.log(`skip ${label}: ${id} not in catalogue`); continue; }
  const truth = await horizonsVector(comet, jdTdb);
  const el = elementsAt(comet, jdTdb);
  const mine = cometState(el, jdTdb).pos;
  const err = len(sub(mine, truth));
  const r = len(truth);
  const earth = planetPos('Earth', jdToMs(jdTdb));
  const sky = angleDeg(sub(mine, earth), sub(truth, earth));
  const ok = (sky <= MAX_SKY_DEG || err / r <= MAX_REL) && inDataSpan(comet, jdTdb);
  if (!ok) fails++;
  const skyTxt = sky < 1 / 60 ? `${(sky * 3600).toFixed(1)}″` : `${(sky * 60).toFixed(2)}′`;
  console.log(
    `${ok ? 'ok  ' : 'FAIL'} ${label.padEnd(31)}${r.toFixed(3).padStart(8)}${err.toExponential(1).padStart(12)}${skyTxt.padStart(12)}  ${Math.abs(jdTdb - el.epoch).toFixed(0).padStart(5)}`,
  );
}
console.log(fails ? `\n${fails} check(s) failed` : `\nAll ${CASES.length} positions within ${MAX_SKY_DEG}° (or ${MAX_REL * 100}% of the Sun distance) of JPL Horizons`);
process.exit(fails ? 1 : 0);
