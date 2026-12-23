// Planet positions and comet brightness. Pure, no DOM: runs in the browser and in Node.
// Vectors are heliocentric J2000 ecliptic, in AU (the same frame as src/kepler.js).
import * as Astronomy from 'astronomy-engine';
import { cometState } from './kepler.js';
import { lightPiece } from './lightcurves.js';

export const KM_PER_AU = Astronomy.KM_PER_AU;
const EQJ_TO_ECL = Astronomy.Rotation_EQJ_ECL();
const DAY_MS = 86400000;
const JD_UNIX = 2440587.5;

export const msToJD = (ms) => ms / DAY_MS + JD_UNIX;
export const jdToMs = (jd) => (jd - JD_UNIX) * DAY_MS;

export const PLANETS = [
  { body: 'Mercury', color: '#b9b0a6', size: 5 },
  { body: 'Venus', color: '#f1d9a0', size: 6 },
  { body: 'Earth', color: '#6fb3ff', size: 7 },
  { body: 'Mars', color: '#ff7a4d', size: 6 },
  { body: 'Jupiter', color: '#e8c08f', size: 9 },
  { body: 'Saturn', color: '#f2dc9b', size: 8 },
  { body: 'Uranus', color: '#a6e8ef', size: 7 },
  { body: 'Neptune', color: '#6f8cff', size: 7 },
];
/** Sidereal periods in days, for drawing each planet's orbit once. */
export const PLANET_PERIOD_DAYS = {
  Mercury: 87.969, Venus: 224.701, Earth: 365.256, Mars: 686.98,
  Jupiter: 4332.59, Saturn: 10759.22, Uranus: 30688.5, Neptune: 60182,
};

/** Heliocentric ecliptic position of a planet ('Earth', 'Mars', …) at Unix ms, as [x, y, z] AU. */
export function planetPos(body, ms) {
  const v = Astronomy.HelioVector(Astronomy.Body[body], new Date(ms));
  const r = Astronomy.RotateVector(EQJ_TO_ECL, v);
  return [r.x, r.y, r.z];
}

/**
 * Orbit data for one comet: the set of osculating elements nearest in time to jd.
 * comet.sets: [[epochJD, q, e, i, om, w, tp], …] sorted by epoch.
 */
export function elementsAt(comet, jd) {
  const sets = comet.sets;
  let lo = 0, hi = sets.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (sets[mid][0] <= jd) lo = mid; else hi = mid;
  }
  const s = Math.abs(sets[lo][0] - jd) <= Math.abs(sets[hi][0] - jd) ? sets[lo] : sets[hi];
  return { epoch: s[0], q: s[1], e: s[2], i: s[3], om: s[4], w: s[5], tp: s[6] };
}

/** True when jd is inside the span JPL orbit data was fetched for (with half a step of slack). */
export function inDataSpan(comet, jd) {
  const s = comet.sets;
  const step = s.length > 1 ? (s[s.length - 1][0] - s[0][0]) / (s.length - 1) : 365;
  return jd >= s[0][0] - step && jd <= s[s.length - 1][0] + step;
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);

/**
 * Total visual magnitude from the standard comet formula m = M1 + 5 log Δ + K1 log r,
 * with r (Sun distance) and Δ (Earth distance) in AU. null when M1/K1 aren't known.
 * Comet brightness predictions are often off by a magnitude or more: label them as estimates.
 */
export function cometMagnitude(M1, K1, r, delta) {
  if (!Number.isFinite(M1) || !Number.isFinite(K1)) return null;
  return M1 + 5 * Math.log10(delta) + K1 * Math.log10(r);
}

/** Everything the page shows about a comet at Unix ms. */
export function cometAt(comet, ms, earth = planetPos('Earth', ms)) {
  const jd = msToJD(ms);
  const el = elementsAt(comet, jd);
  const s = cometState(el, jd);
  const toEarth = sub(s.pos, earth);
  const delta = len(toEarth);
  const speedKms = (len(s.vel) * KM_PER_AU) / 86400;
  // An observed light curve (src/lightcurves.js) beats JPL's M1/K1 where there is one.
  // Inside about 0.05 AU of the Sun (sungrazers like Lovejoy 2011) neither formula holds: the
  // comet was only seen by spacecraft there, so its brightness is shown as unknown.
  const lp = lightPiece(comet.id, jd - el.tp);
  const mag = s.r < 0.05 ? null : lp
    ? cometMagnitude(lp.H, lp.K, lp.lag ? cometState(el, jd - lp.lag).r : s.r, delta)
    : cometMagnitude(comet.M1, comet.K1, s.r, delta);
  return {
    el, pos: s.pos, vel: s.vel, r: s.r, delta, speedKms, mag, magSource: lp ? 'observed' : 'jpl',
    inSpan: inDataSpan(comet, jd),
  };
}

/** "C/2020 F3 (NEOWISE)" → "NEOWISE", "1P/Halley" → "Halley". */
export function shortName(name) {
  const paren = /\(([^)]+)\)/.exec(name);
  if (paren) return paren[1];
  const slash = name.indexOf('/');
  return slash >= 0 ? name.slice(slash + 1) : name;
}
