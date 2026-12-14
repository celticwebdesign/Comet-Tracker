// The sky from one place on Earth: where things are, when it is dark, and when each comet and
// meteor-shower radiant is best placed. Pure (no DOM): runs in the browser and in Node.
//
// Positions: comets from their heliocentric orbit minus Earth's position (geocentric, J2000
// ecliptic), rotated to the equator of date. Planets, Moon and Sun from Astronomy Engine. Stars
// and shower radiants are J2000 RA/Dec, precessed to the date. Altitude and azimuth are geometric
// (no refraction): at most about half a degree low near the horizon.
import * as Astronomy from 'astronomy-engine';
import { cometAt, planetPos } from './sky.js';

const DEG = Math.PI / 180;
const MIN = 60e3;
const ECL_TO_EQJ = Astronomy.Rotation_ECL_EQJ();

export const observer = (loc) => new Astronomy.Observer(loc.lat, loc.lon, 0);

/** A frame for one moment and place: turns J2000 directions into altitude/azimuth. */
export function skyFrame(loc, ms) {
  const time = Astronomy.MakeTime(new Date(ms));
  const toDate = Astronomy.Rotation_EQJ_EQD(time);
  const lst = (Astronomy.SiderealTime(time) + loc.lon / 15) * 15 * DEG; // local sidereal time, rad
  const sinLat = Math.sin(loc.lat * DEG), cosLat = Math.cos(loc.lat * DEG);
  /** Equator-of-date unit vector → { alt, az } in degrees (azimuth from north, through east). */
  const fromEqd = (x, y, z) => {
    const ra = Math.atan2(y, x), dec = Math.asin(Math.max(-1, Math.min(1, z / Math.hypot(x, y, z))));
    const ha = lst - ra;
    const sinAlt = sinLat * Math.sin(dec) + cosLat * Math.cos(dec) * Math.cos(ha);
    const alt = Math.asin(Math.max(-1, Math.min(1, sinAlt)));
    const az = Math.atan2(-Math.cos(dec) * Math.sin(ha), cosLat * Math.sin(dec) - sinLat * Math.cos(dec) * Math.cos(ha));
    return { alt: alt / DEG, az: ((az / DEG) + 360) % 360, ra: ((ra / DEG) + 360) % 360, dec: dec / DEG };
  };
  const rot = (m, v) => [
    m.rot[0][0] * v[0] + m.rot[1][0] * v[1] + m.rot[2][0] * v[2],
    m.rot[0][1] * v[0] + m.rot[1][1] * v[1] + m.rot[2][1] * v[2],
    m.rot[0][2] * v[0] + m.rot[1][2] * v[1] + m.rot[2][2] * v[2],
  ];
  return {
    ms, time,
    /** J2000 RA/Dec in degrees → alt/az. */
    radec(raDeg, decDeg) {
      const c = Math.cos(decDeg * DEG);
      return fromEqd(...rot(toDate, [c * Math.cos(raDeg * DEG), c * Math.sin(raDeg * DEG), Math.sin(decDeg * DEG)]));
    },
    /** Geocentric J2000 ecliptic vector (any length) → alt/az. */
    ecliptic(v) {
      return fromEqd(...rot(toDate, rot(ECL_TO_EQJ, v)));
    },
    /** Sun, Moon or planet (Astronomy.Body name) → alt/az, from Astronomy Engine. */
    body(name) {
      const eq = Astronomy.Equator(Astronomy.Body[name], time, observer(loc), true, true);
      const c = Math.cos(eq.dec * DEG), r = eq.ra * 15 * DEG;
      return { ...fromEqd(c * Math.cos(r), c * Math.sin(r), Math.sin(eq.dec * DEG)), dist: eq.dist };
    },
  };
}

/** A comet's place in this sky, plus a point 0.05 AU down its tail (away from the Sun) for drawing. */
export function cometInSky(comet, frame, earth = planetPos('Earth', frame.ms)) {
  const st = cometAt(comet, frame.ms, earth);
  const geo = [st.pos[0] - earth[0], st.pos[1] - earth[1], st.pos[2] - earth[2]];
  const k = 0.05 / st.r;
  const tail = [geo[0] + st.pos[0] * k, geo[1] + st.pos[1] * k, geo[2] + st.pos[2] * k];
  return { ...frame.ecliptic(geo), tail: frame.ecliptic(tail), mag: st.mag, r: st.r, delta: st.delta };
}

const sunAlt = (loc, ms) => skyFrame(loc, ms).body('Sun').alt;

/** Refines the moment between a and b where f crosses zero (f(a) and f(b) differ in sign). */
function crossing(f, a, b) {
  let fa = f(a);
  for (let k = 0; k < 12; k++) {
    const m = (a + b) / 2, fm = f(m);
    if (Math.sign(fm) === Math.sign(fa)) { a = m; fa = fm; } else b = m;
  }
  return (a + b) / 2;
}

/**
 * The night that contains `ms`, or the next one if it is daytime. Returns
 *   { sunset, sunrise, darkStart, darkEnd, darkness: 'astronomical'|'nautical'|'civil'|null,
 *     polar: 'day'|'night'|null }
 * "Dark" is the Sun below −18° (true darkness), or −12° / −6° where it never gets that low.
 * Times are Unix ms; any can be null (no sunset in polar day, and so on).
 */
export function nightAround(loc, ms) {
  const step = 10 * MIN;
  const t0 = ms - 14 * 3600e3, t1 = ms + 34 * 3600e3;
  const samples = [];
  for (let t = t0; t <= t1; t += step) samples.push([t, sunAlt(loc, t)]);
  // Find the stretch with the Sun below `limit` that contains ms, else the next one.
  const stretch = (limit) => {
    const spans = [];
    let start = null;
    for (const [t, a] of samples) {
      if (a < limit && start === null) start = t;
      if (a >= limit && start !== null) { spans.push([start, t]); start = null; }
    }
    if (start !== null) spans.push([start, t1]);
    const span = spans.find(([a, b]) => ms >= a && ms <= b) ?? spans.find(([a]) => a > ms);
    if (!span) return null;
    const f = (t) => sunAlt(loc, t) - limit;
    return [span[0] > t0 ? crossing(f, span[0] - step, span[0]) : span[0], span[1] < t1 ? crossing(f, span[1] - step, span[1]) : span[1]];
  };
  const night = stretch(-0.833);
  if (!night) return { sunset: null, sunrise: null, darkStart: null, darkEnd: null, darkness: null, polar: 'day' };
  const out = { sunset: night[0] > t0 ? night[0] : null, sunrise: night[1] < t1 ? night[1] : null, polar: null };
  if (!out.sunset && !out.sunrise) out.polar = 'night';
  for (const [limit, name] of [[-18, 'astronomical'], [-12, 'nautical'], [-6, 'civil']]) {
    const d = stretch(limit);
    // It must be the same night: inside the sunset–sunrise span.
    if (d && d[0] >= night[0] - step && d[1] <= night[1] + step) {
      return { ...out, darkStart: d[0], darkEnd: d[1], darkness: name };
    }
  }
  return { ...out, darkStart: night[0], darkEnd: night[1], darkness: null };
}

/**
 * Follows something through a time window (every 10 minutes), from altAz(frame) → { alt, az }.
 * With sunMax, only moments when the Sun is below that altitude count (the sky dark enough).
 * Returns { best: { ms, alt, az } (highest point), upFrom, upTo (first/last time ≥ minAlt), or
 * null when never up }. best is null when no moment counts.
 */
export function track(loc, from, to, altAz, minAlt = 10, sunMax = null) {
  let best = null, upFrom = null, upTo = null;
  const n = Math.max(2, Math.ceil((to - from) / (10 * MIN)));
  for (let k = 0; k <= n; k++) {
    const t = from + ((to - from) * k) / n;
    const frame = skyFrame(loc, t);
    if (sunMax !== null && frame.body('Sun').alt > sunMax) continue;
    const p = altAz(frame);
    if (!best || p.alt > best.alt) best = { ms: t, alt: p.alt, az: p.az };
    if (p.alt >= minAlt) { upFrom ??= t; upTo = t; }
  }
  return upFrom === null ? { best, upFrom: null, upTo: null } : { best, upFrom, upTo };
}

/** The Moon tonight: fraction lit, and when it is up during the window. */
export function moonTonight(loc, from, to) {
  const lit = Astronomy.Illumination(Astronomy.Body.Moon, new Date((from + to) / 2)).phase_fraction;
  const t = track(loc, from, to, (f) => f.body('Moon'), 0);
  return { lit, upFrom: t.upFrom, upTo: t.upTo, best: t.best };
}

/** "NE", "SSW", … for an azimuth in degrees. */
export function compass(az) {
  const names = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  return names[Math.round((((az % 360) + 360) % 360) / 22.5) % 16];
}

/** Constellation for a J2000 RA/Dec in degrees. */
export function constellationAt(raDeg, decDeg) {
  return Astronomy.Constellation(raDeg / 15, decDeg).name;
}

/**
 * Meteors you might see in an hour, from ZHR: ZHR × sin(radiant altitude), cut further when a
 * bright Moon is up. A rough guide only: real rates depend on the sky, the observer and the year.
 */
export function meteorRate(zhr, radiantAlt, moonLit = 0, moonUp = false) {
  if (radiantAlt <= 0) return 0;
  const moon = moonUp ? 1 - 0.6 * moonLit : 1;
  return zhr * Math.sin(radiantAlt * DEG) * moon;
}
