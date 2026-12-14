// Meteor showers and the comets (and two asteroids) whose dust makes them. Pure, no DOM.
//
// Observed values are from the International Meteor Organization's 2026 Meteor Shower Calendar
// (Table 5, working list of visual showers): peak as solar longitude λ☉ (J2000, degrees), ZHR
// (meteors an hour for one observer under a perfect sky with the radiant overhead), entry speed in
// km/s, radiant at the peak, and the activity period, stored as [days before, days after] the
// peak so it follows the peak as it drifts through the calendar over the centuries.
// radiantIn is the constellation each shower is named after.
//
// The model side (streamCrossing) works the shower out from the parent's orbit alone: find where
// Earth's orbit passes closest to the parent's orbit, and the date, speed and radiant that would
// give. Where the two agree, the stream still follows its parent. Where they don't, the dust has
// drifted away from the parent's current orbit over centuries (the page says so).
import * as Astronomy from 'astronomy-engine';
import { MU, orbitAxes } from './kepler.js';
import { planetPos, KM_PER_AU } from './sky.js';

const DAY_MS = 86400000;
const DEG = Math.PI / 180;
const ECL_TO_EQJ = Astronomy.Rotation_ECL_EQJ();
const EARTH_ESCAPE_KMS = 11.19;

export const SHOWERS = [
  { id: 'quadrantids', radiantIn: 'Boötes', name: 'Quadrantids', parent: '2003-EH1', lambda: 283.15, zhr: 80, speed: 41, ra: 230, dec: 49, active: [6, 9],
    note: 'A sharp peak, only a few hours long. Named after Quadrans Muralis, an old constellation near Boötes that is no longer used.' },
  { id: 'lyrids', radiantIn: 'Lyra', name: 'Lyrids', parent: 'Thatcher', lambda: 32.32, zhr: 18, speed: 49, ra: 271, dec: 34, active: [8, 8],
    note: 'The oldest recorded shower, seen by Chinese astronomers in 687 BC. Usually modest, with occasional outbursts.' },
  { id: 'eta-aquariids', radiantIn: 'Aquarius', name: 'Eta Aquariids', parent: '1P', lambda: 45.5, zhr: 50, speed: 66, ra: 338, dec: -1, active: [17, 22],
    note: 'Dust from Halley\'s Comet, met where Earth\'s orbit passes Halley\'s on the way in. Best from the southern hemisphere, before dawn.' },
  { id: 'perseids', radiantIn: 'Perseus', name: 'Perseids', parent: '109P', lambda: 140.0, zhr: 100, speed: 59, ra: 48, dec: 58, active: [27, 11],
    note: 'The best-known shower, on warm August nights in the north. Fast, bright meteors, often with glowing trails.' },
  { id: 'draconids', radiantIn: 'Draco', name: 'Draconids', parent: '21P', lambda: 195.4, zhr: 5, speed: 20, ra: 262, dec: 54, active: [3, 1],
    note: 'Slow meteors, usually few, but there were storms of thousands an hour in 1933 and 1946, when Earth hit fresh dust trails.' },
  { id: 's-taurids', radiantIn: 'Taurus', name: 'Southern Taurids', parent: '2P', lambda: 223, zhr: 7, speed: 27, ra: 52, dec: 15, active: [46, 15],
    note: 'A long, weak shower from the broad, old stream of Comet Encke, known for slow fireballs. Some years have a "fireball swarm".' },
  { id: 'orionids', radiantIn: 'Orion', name: 'Orionids', parent: '1P', lambda: 208, zhr: 20, speed: 66, ra: 95, dec: 16, active: [19, 17],
    note: 'Halley\'s dust again, on the other side of its orbit, where it is heading back out from the Sun.' },
  { id: 'n-taurids', radiantIn: 'Taurus', name: 'Northern Taurids', parent: '2P', lambda: 230, zhr: 5, speed: 29, ra: 58, dec: 22, active: [23, 28],
    note: 'The other branch of Encke\'s stream, peaking a month after the southern branch.' },
  { id: 'leonids', radiantIn: 'Leo', name: 'Leonids', parent: '55P', lambda: 235.27, zhr: 15, speed: 71, ra: 152, dec: 22, active: [11, 13],
    note: 'The fastest meteors of the year: Earth meets the dust head-on. Storms of thousands an hour in 1833, 1966 and 1999–2002, near the comet\'s returns.' },
  { id: 'geminids', radiantIn: 'Gemini', name: 'Geminids', parent: 'Phaethon', lambda: 262.2, zhr: 150, speed: 35, ra: 112, dec: 33, active: [10, 6],
    note: 'Now the richest shower of the year, and the only major one from an asteroid. Visible most of the night.' },
  { id: 'ursids', radiantIn: 'Ursa Minor', name: 'Ursids', parent: '8P', lambda: 270.7, zhr: 10, speed: 33, ra: 217, dec: 76, active: [5, 4],
    note: 'A small shower around the winter solstice, radiating from near the Little Dipper\'s bowl.' },
];

/** Sun's ecliptic longitude (J2000), as seen from Earth, at Unix ms: the meteor-shower calendar. */
export function solarLongitude(ms) {
  const e = planetPos('Earth', ms);
  return ((Math.atan2(-e[1], -e[0]) / DEG) % 360 + 360) % 360;
}

/**
 * Unix ms when the Sun is at ecliptic longitude `lambda` (J2000), searching the 366 days from
 * `fromMs`. The Sun moves about 1° a day, steadily: bisection on the wrapped difference.
 */
export function timeOfSolarLongitude(lambda, fromMs) {
  const diff = (ms) => ((solarLongitude(ms) - lambda + 540) % 360) - 180; // −180..180
  let a = fromMs + ((((lambda - solarLongitude(fromMs)) % 360) + 360) % 360) * 1.0147 * DAY_MS - 6 * DAY_MS;
  let da = diff(a);
  while (da > 0) { a -= 3 * DAY_MS; da = diff(a); }
  let b = a + 3 * DAY_MS;
  while (diff(b) < 0) b += 3 * DAY_MS;
  for (let k = 0; k < 40; k++) {
    const m = (a + b) / 2;
    if (diff(m) < 0) a = m; else b = m;
  }
  return (a + b) / 2;
}

/** Peak time of a shower in the year that contains `ms` (UT calendar year). */
export function peakInYear(shower, ms) {
  const y = new Date(ms).getUTCFullYear();
  const start = Date.UTC(y, 0, 1);
  const t = timeOfSolarLongitude(shower.lambda, start);
  return t >= Date.UTC(y + 1, 0, 1) ? timeOfSolarLongitude(shower.lambda, start - 10 * DAY_MS) : t;
}

/** Next peak at or after `ms` (the peak counts as "now" for 12 hours after). */
export function nextPeak(shower, ms) {
  const t = timeOfSolarLongitude(shower.lambda, ms - DAY_MS / 2);
  return t < ms - DAY_MS / 2 ? timeOfSolarLongitude(shower.lambda, ms + 300 * DAY_MS) : t;
}

/** Activity window [start, end] in Unix ms around the peak at `peakMs`. */
export function activeWindow(shower, peakMs) {
  const [before, after] = shower.active;
  return [peakMs - before * DAY_MS, peakMs + (after + 1) * DAY_MS];
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);

/** Earth's orbit for the year starting at `ms`, sampled every 6 hours: positions and times. */
function earthTrack(ms) {
  const pts = [];
  for (let k = 0; k <= 1461; k++) {
    const t = ms + k * DAY_MS / 4;
    pts.push({ t, p: planetPos('Earth', t) });
  }
  return pts;
}

/**
 * Places where Earth's orbit passes within `maxGap` AU of a parent body's orbit, worked out from
 * the orbit `el` alone (q, e, i, om, w as in kepler.js). For each:
 *   gap AU (closest distance between the two orbits), pos (point on the parent's orbit),
 *   time (when Earth reaches its nearest point, in the year from `yearMs`), λ☉,
 *   speedKms (entry speed into the air, with Earth's gravity), ra/dec (radiant, degrees), inbound.
 */
export function streamCrossings(el, yearMs, { maxGap = 0.35 } = {}) {
  const track = earthTrack(yearMs);
  const { P, Q } = orbitAxes(el);
  const p = el.q * (1 + el.e);
  const nuMax = el.e >= 1 ? Math.acos(-1 / el.e) - 1e-3 : Math.PI;
  const N = 7200;
  const samples = [];
  for (let k = 0; k <= N; k++) {
    const nu = -nuMax + (2 * nuMax * k) / N;
    const r = p / (1 + el.e * Math.cos(nu));
    if (r < 0.5 || r > 1.6) { samples.push(null); continue; } // Earth's orbit is at 0.98–1.02 AU
    const x = r * Math.cos(nu), y = r * Math.sin(nu);
    const pos = [P[0] * x + Q[0] * y, P[1] * x + Q[1] * y, P[2] * x + Q[2] * y];
    let best = Infinity, bi = 0;
    for (let j = 0; j < track.length; j++) {
      const d = len(sub(pos, track[j].p));
      if (d < best) { best = d; bi = j; }
    }
    samples.push({ nu, r, pos, gap: best, j: bi });
  }
  const out = [];
  for (let k = 1; k < N; k++) {
    const s = samples[k], a = samples[k - 1], b = samples[k + 1];
    if (!s || !a || !b || s.gap > maxGap || s.gap > a.gap || s.gap > b.gap) continue;
    // Parent's velocity at true anomaly ν, and Earth's from a 2-hour difference.
    const vk = Math.sqrt(MU / p);
    const vx = -vk * Math.sin(s.nu), vy = vk * (el.e + Math.cos(s.nu));
    const vel = [P[0] * vx + Q[0] * vy, P[1] * vx + Q[1] * vy, P[2] * vx + Q[2] * vy];
    const t = track[s.j].t;
    const e1 = planetPos('Earth', t + 3600e3), e0 = planetPos('Earth', t - 3600e3);
    const vEarth = sub(e1, e0).map((x) => x / (2 / 24));
    const rel = sub(vel, vEarth); // meteoroid relative to Earth, AU/day
    const vInf = (len(rel) * KM_PER_AU) / 86400;
    // The radiant is where the meteors come from: opposite to their motion relative to Earth.
    const from = rel.map((x) => -x);
    const eq = Astronomy.RotateVector(ECL_TO_EQJ, new Astronomy.Vector(from[0], from[1], from[2], new Astronomy.AstroTime(new Date(t))));
    const sph = Astronomy.EquatorFromVector(eq);
    out.push({
      gap: s.gap, pos: s.pos, time: t, lambda: solarLongitude(t),
      speedKms: Math.sqrt(vInf * vInf + EARTH_ESCAPE_KMS * EARTH_ESCAPE_KMS),
      ra: sph.ra * 15, dec: sph.dec,
      inbound: Math.sin(s.nu) < 0,
      constellation: Astronomy.Constellation(sph.ra, sph.dec).name,
    });
  }
  return out;
}

/** The crossing that matches a shower: the one whose date is nearest the observed peak. */
export function matchCrossing(shower, crossings) {
  let best = null, bestD = Infinity;
  for (const c of crossings) {
    const d = Math.abs(((c.lambda - shower.lambda + 540) % 360) - 180);
    if (d < bestD) { bestD = d; best = c; }
  }
  return best ? { ...best, dLambda: bestD } : null;
}

/** Angle between two sky positions (degrees). */
export function skySeparation(ra1, dec1, ra2, dec2) {
  const c = Math.sin(dec1 * DEG) * Math.sin(dec2 * DEG) + Math.cos(dec1 * DEG) * Math.cos(dec2 * DEG) * Math.cos((ra1 - ra2) * DEG);
  return Math.acos(Math.max(-1, Math.min(1, c))) / DEG;
}

/**
 * Constellation the radiant is in, as the shower is known (its namesake). Some radiants sit on a
 * boundary: the Perseid radiant is just over the line in Cassiopeia by the official boundaries.
 */
export function radiantConstellation(shower) {
  return shower.radiantIn ?? Astronomy.Constellation(shower.ra / 15, shower.dec).name;
}
