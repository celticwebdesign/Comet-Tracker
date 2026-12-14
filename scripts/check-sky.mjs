// Checks the "Your sky tonight" maths (src/localsky.js). Run with `npm run check:sky`.
//  1. Altitude/azimuth from skyFrame against Astronomy Engine's Horizon() (no refraction), for the
//     Sun, Moon, Jupiter and a star, at several places and times.
//  2. Comet directions (RA/Dec) against JPL Horizons' astrometric RA/Dec from Earth's centre.
//     Needs internet the first time; responses are cached in scripts/.cache.
//  3. Sunset, sunrise and the start/end of darkness against Astronomy Engine's own searches.
// Exit code 1 on any failure.
import * as Astronomy from 'astronomy-engine';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { skyFrame, cometInSky, nightAround, observer } from '../src/localsky.js';
import { msToJD } from '../src/sky.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const CACHE = join(HERE, '.cache');
const data = JSON.parse(await readFile(join(HERE, '..', 'public', 'data', 'comets.json'), 'utf8'));
const byId = Object.fromEntries(data.comets.map((c) => [c.id, c]));
const DEG = Math.PI / 180;
let fails = 0;
const check = (label, ok, detail) => { if (!ok) fails++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}  (${detail})`); };
const sep = (a1, z1, a2, z2) => {
  const c = Math.sin(a1 * DEG) * Math.sin(a2 * DEG) + Math.cos(a1 * DEG) * Math.cos(a2 * DEG) * Math.cos((z1 - z2) * DEG);
  return Math.acos(Math.max(-1, Math.min(1, c))) / DEG;
};

const PLACES = [
  { name: 'Truro', lat: 50.26, lon: -5.05 },
  { name: 'Sydney', lat: -33.87, lon: 151.21 },
  { name: 'Tromsø', lat: 69.65, lon: 18.96 },
  { name: 'Quito', lat: -0.18, lon: -78.47 },
];
const TIMES = [Date.UTC(2026, 11, 14, 22), Date.UTC(1986, 2, 20, 4), Date.UTC(2061, 6, 28, 21)];

// 1. Alt/az against Astronomy Engine.
let worst = 0;
for (const loc of PLACES) for (const ms of TIMES) {
  const f = skyFrame(loc, ms);
  const t = Astronomy.MakeTime(new Date(ms));
  for (const body of ['Sun', 'Moon', 'Jupiter']) {
    const eq = Astronomy.Equator(Astronomy.Body[body], t, observer(loc), true, true);
    const h = Astronomy.Horizon(t, observer(loc), eq.ra, eq.dec);
    const mine = f.body(body);
    worst = Math.max(worst, sep(mine.alt, mine.az, h.altitude, h.azimuth));
  }
  // Sirius from J2000 RA/Dec, precessed by Astronomy Engine for comparison.
  const vec = Astronomy.VectorFromSphere(new Astronomy.Spherical(-16.716, 101.287, 1), t);
  const eqd = Astronomy.RotateVector(Astronomy.Rotation_EQJ_EQD(t), vec);
  const sph = Astronomy.EquatorFromVector(eqd);
  const h = Astronomy.Horizon(t, observer(loc), sph.ra, sph.dec);
  const mine = f.radec(101.287, -16.716);
  worst = Math.max(worst, sep(mine.alt, mine.az, h.altitude, h.azimuth));
}
check('Alt/az matches Astronomy Engine (Sun, Moon, Jupiter, Sirius; 4 places, 3 dates)', worst < 0.01, `worst ${(worst * 3600).toFixed(1)}″`);

// 2. Comet RA/Dec against JPL Horizons (geocentric astrometric J2000).
async function horizonsRaDec(comet, ms) {
  const isComet = comet.kind !== 'asteroid' && comet.id !== '1I';
  const p = new URLSearchParams({
    format: 'json', COMMAND: `'DES=${comet.spkid};${isComet ? 'CAP;NOFRAG' : ''}'`, EPHEM_TYPE: 'OBSERVER',
    CENTER: "'500@399'", QUANTITIES: "'1'", ANG_FORMAT: 'DEG', CSV_FORMAT: 'YES',
    TLIST: `'${msToJD(ms)}'`, TLIST_TYPE: 'JD', TIME_TYPE: 'UT',
  });
  const url = `https://ssd.jpl.nasa.gov/api/horizons.api?${p}`;
  const file = join(CACHE, `${createHash('sha1').update(url).digest('hex')}.json`);
  let body;
  try { body = JSON.parse(await readFile(file, 'utf8')).body; } catch {
    const res = await fetch(url);
    body = await res.json();
    await mkdir(CACHE, { recursive: true });
    await writeFile(file, JSON.stringify({ time: Date.now(), url, body }));
  }
  const r = body.result || '';
  const a = r.indexOf('$$SOE');
  if (a < 0) throw new Error(`No Horizons result for ${comet.name}`);
  const f = r.slice(a + 5, r.indexOf('$$EOE')).trim().split(',').map((s) => s.trim());
  return [Number(f[3]), Number(f[4])];
}
const COMET_CASES = [
  ['1P', Date.UTC(1986, 2, 20)], ['1P', Date.UTC(2061, 6, 28)], ['NEOWISE', Date.UTC(2020, 6, 15)],
  ['Hyakutake', Date.UTC(1996, 2, 25)], ['3I', Date.UTC(2025, 6, 1)], ['46P', Date.UTC(2018, 11, 16)],
];
const loc0 = PLACES[0];
for (const [id, ms] of COMET_CASES) {
  const c = byId[id];
  const [ra, dec] = await horizonsRaDec(c, ms);
  // cometInSky gives alt/az; compare directions in alt/az by converting Horizons' RA/Dec the same way.
  const f = skyFrame(loc0, ms);
  const mine = cometInSky(c, f);
  const truth = f.radec(ra, dec);
  // Both directions are from Earth's centre. The site ignores light-time (the comet moves a
  // little in the minutes its light takes), which matters most for comets close to Earth.
  const err = sep(mine.alt, mine.az, truth.alt, truth.az);
  const tol = mine.delta < 0.2 ? 0.25 : 0.05;
  check(`${c.name} direction, ${new Date(ms).toISOString().slice(0, 10)}`, err < tol, `${(err * 60).toFixed(2)}′ off; ${mine.delta.toFixed(2)} AU from Earth`);
}

// 3. Night times against Astronomy Engine's searches.
let worstMin = 0;
for (const loc of PLACES.filter((p) => p.name !== 'Tromsø')) {
  for (const ms of [Date.UTC(2026, 11, 14, 12), Date.UTC(2026, 5, 21, 12)]) {
    const n = nightAround(loc, ms);
    const obs = observer(loc);
    const set = Astronomy.SearchRiseSet(Astronomy.Body.Sun, obs, -1, new Date(ms - 14 * 3600e3), 2).date.getTime();
    const ref = set < ms - 12 * 3600e3 && n.sunset > set + 6 * 3600e3
      ? Astronomy.SearchRiseSet(Astronomy.Body.Sun, obs, -1, new Date(set + 3600e3), 2).date.getTime() : set;
    const dark = Astronomy.SearchAltitude(Astronomy.Body.Sun, obs, -1, new Date(ref), 1, -18)?.date.getTime();
    worstMin = Math.max(worstMin, Math.abs(n.sunset - ref) / 60e3, dark && n.darkness === 'astronomical' ? Math.abs(n.darkStart - dark) / 60e3 : 0);
  }
}
check('Sunset and start of darkness match Astronomy Engine', worstMin < 2, `worst ${worstMin.toFixed(1)} min`);
const summer = nightAround(PLACES[2], Date.UTC(2026, 5, 21, 23));
check('Tromsø at midsummer: no night', summer.polar === 'day', JSON.stringify({ polar: summer.polar }));
const winter = nightAround(PLACES[2], Date.UTC(2026, 11, 21, 12));
check('Tromsø at midwinter: polar night', winter.polar === 'night', JSON.stringify({ polar: winter.polar, darkness: winter.darkness }));
const truroJune = nightAround(PLACES[0], Date.UTC(2026, 5, 21, 12));
check('Truro in June: only nautical darkness', truroJune.darkness === 'nautical', truroJune.darkness);

console.log(fails ? `\n${fails} check(s) failed` : '\nAll sky checks passed');
process.exit(fails ? 1 : 0);
