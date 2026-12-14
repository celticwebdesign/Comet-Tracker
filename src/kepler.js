// Two-body orbits for comets. Pure maths, no DOM: runs in the browser and in Node.
//
// Units: AU and days. Frame: heliocentric J2000 ecliptic (x toward the March equinox, z toward
// ecliptic north), the frame JPL gives comet elements in.
//
// One solver for every orbit shape. Elements are taken as perihelion distance q, eccentricity e
// and time of perihelion tp (never a and mean anomaly, which break down at e = 1: interstellar
// objects have negative a and no period). The motion from perihelion is solved with the universal
// variable χ and Stumpff functions, so ellipses, parabolas and hyperbolas all use the same code
// and e = 0.99999, 1 and 1.00001 give continuous answers.

/** Gaussian gravitational constant: k² = GM☉ in AU³/day². */
export const K_GAUSS = 0.01720209895;
export const MU = K_GAUSS * K_GAUSS;
const SQRT_MU = K_GAUSS;
const DEG = Math.PI / 180;

// Stumpff functions C(z) and S(z), with series near z = 0 to avoid cancellation.
function stumpffC(z) {
  if (z > 1e-6) return (1 - Math.cos(Math.sqrt(z))) / z;
  if (z < -1e-6) return (Math.cosh(Math.sqrt(-z)) - 1) / -z;
  return 1 / 2 - z / 24 + (z * z) / 720;
}
function stumpffS(z) {
  if (z > 1e-6) { const s = Math.sqrt(z); return (s - Math.sin(s)) / (s * s * s); }
  if (z < -1e-6) { const s = Math.sqrt(-z); return (Math.sinh(s) - s) / (s * s * s); }
  return 1 / 6 - z / 120 + (z * z) / 5040;
}

/**
 * Rotation from the perifocal frame (x toward perihelion, z along the orbit normal) to the
 * ecliptic frame, as the three columns P, Q, W. Angles in degrees.
 */
export function orbitAxes({ i, om, w }) {
  const ci = Math.cos(i * DEG), si = Math.sin(i * DEG);
  const cO = Math.cos(om * DEG), sO = Math.sin(om * DEG);
  const cw = Math.cos(w * DEG), sw = Math.sin(w * DEG);
  return {
    P: [cO * cw - sO * sw * ci, sO * cw + cO * sw * ci, sw * si],
    Q: [-cO * sw - sO * cw * ci, -sO * sw + cO * cw * ci, cw * si],
    W: [sO * si, -cO * si, ci],
  };
}

/**
 * In-plane state dt days after perihelion: position (x, y) and velocity (vx, vy) in the
 * perifocal frame, AU and AU/day. Works for any e ≥ 0.
 */
export function perifocalState(q, e, dt) {
  const alpha = (1 - e) / q; // 1/a: > 0 ellipse, 0 parabola, < 0 hyperbola
  // A closed orbit repeats: fold dt into one period around perihelion so χ stays small.
  if (alpha > 0) {
    const period = (2 * Math.PI) / (SQRT_MU * Math.pow(alpha, 1.5));
    dt -= period * Math.round(dt / period);
  }
  const target = SQRT_MU * dt;
  // F(χ) = e·χ³·S(αχ²) + q·χ − √μ·dt. At perihelion the radial speed is 0, so 1 − αq = e.
  // F'(χ) = r(χ) > 0, so F is increasing: bracket the root, then Newton with a bisection guard.
  const F = (x) => {
    const z = alpha * x * x;
    return e * x * x * x * stumpffS(z) + q * x - target;
  };
  const dF = (x) => {
    const z = alpha * x * x;
    return e * x * x * stumpffC(z) + q;
  };
  let lo, hi;
  if (target === 0) {
    lo = hi = 0;
  } else {
    const sgn = Math.sign(target);
    let step = Math.min(Math.abs(target) / q, 1);
    let a = 0, b = sgn * step;
    // Grow the bracket; a non-finite F means χ overshot into cosh overflow: treat as "too far".
    for (let n = 0; n < 200; n++) {
      const fb = F(b);
      if (!Number.isFinite(fb) || Math.sign(fb) === sgn || fb === 0) break;
      a = b;
      step *= 2;
      b = sgn * step;
    }
    lo = Math.min(a, b); hi = Math.max(a, b);
  }
  let x = (lo + hi) / 2;
  if (target !== 0) {
    for (let n = 0; n < 100; n++) {
      const f = F(x);
      if (!Number.isFinite(f) || f > 0) hi = x; else lo = x;
      if (Number.isFinite(f) && Math.abs(f) < 1e-15 * Math.max(1, Math.abs(target))) break;
      const d = dF(x);
      let nx = x - f / d;
      if (!Number.isFinite(nx) || nx <= lo || nx >= hi) nx = (lo + hi) / 2;
      if (Math.abs(nx - x) < 1e-15 * Math.max(1, Math.abs(x))) { x = nx; break; }
      x = nx;
    }
  }
  const z = alpha * x * x;
  const C = stumpffC(z), S = stumpffS(z);
  // Lagrange coefficients from the perihelion state r0 = (q, 0), v0 = (0, √(μ(1+e)/q)).
  const v0 = Math.sqrt((MU * (1 + e)) / q);
  const f = 1 - (x * x / q) * C;
  const g = dt - (x * x * x * S) / SQRT_MU;
  const px = f * q, py = g * v0;
  const r = Math.hypot(px, py);
  const fdot = (SQRT_MU / (r * q)) * (alpha * x * x * x * S - x);
  const gdot = 1 - (x * x / r) * C;
  return { x: px, y: py, vx: fdot * q, vy: gdot * v0, r };
}

/**
 * Heliocentric ecliptic position and velocity of a comet at Julian Day jd (TDB; UT is close
 * enough here). el: { q, e, i, om, w, tp } with angles in degrees and tp as a Julian Day.
 * Returns { pos: [x,y,z], vel: [vx,vy,vz], r }, AU and AU/day.
 */
export function cometState(el, jd, axes = orbitAxes(el)) {
  const s = perifocalState(el.q, el.e, jd - el.tp);
  const { P, Q } = axes;
  return {
    pos: [P[0] * s.x + Q[0] * s.y, P[1] * s.x + Q[1] * s.y, P[2] * s.x + Q[2] * s.y],
    vel: [P[0] * s.vx + Q[0] * s.vy, P[1] * s.vx + Q[1] * s.vy, P[2] * s.vx + Q[2] * s.vy],
    r: s.r,
  };
}

/** Orbital period in days, or null for an open orbit. */
export function periodDays(el) {
  if (el.e >= 1) return null;
  const a = el.q / (1 - el.e);
  return (2 * Math.PI * Math.pow(a, 1.5)) / SQRT_MU;
}

/**
 * Points along the orbit, sampled by true anomaly, as an array of [x, y, z] in AU.
 * Open orbits stop short of their asymptote, and every orbit is cut at maxR AU.
 */
export function orbitPoints(el, { n = 720, maxR = 80, axes = orbitAxes(el) } = {}) {
  const { q, e } = el;
  const { P, Q } = axes;
  // Largest true anomaly with r ≤ maxR: from r = q(1+e)/(1+e cos ν).
  const p = q * (1 + e);
  let nuMax = Math.PI;
  const c = (p / maxR - 1) / e;
  if (e > 0 && c > -1) nuMax = Math.acos(Math.min(1, c));
  if (e >= 1) nuMax = Math.min(nuMax, Math.acos(-1 / e) - 1e-3);
  const pts = [];
  for (let k = 0; k <= n; k++) {
    const nu = -nuMax + (2 * nuMax * k) / n;
    const r = p / (1 + e * Math.cos(nu));
    const x = r * Math.cos(nu), y = r * Math.sin(nu);
    pts.push([P[0] * x + Q[0] * y, P[1] * x + Q[1] * y, P[2] * x + Q[2] * y]);
  }
  return { points: pts, closed: e < 1 && nuMax >= Math.PI };
}
