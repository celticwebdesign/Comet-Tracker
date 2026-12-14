// Checks the universal-variable solver in src/kepler.js against the classical Kepler equations
// (ellipse, hyperbola, Barker's equation for the parabola), and checks that near-parabolic orbits
// (e = 0.99999, 1, 1.00001) give continuous answers. Exit code 1 on any failure.
import { perifocalState, MU, periodDays } from '../src/kepler.js';

let fails = 0;
const check = (label, ok, detail) => {
  if (!ok) fails++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${detail ? `  (${detail})` : ''}`);
};

// Classical reference positions in the perifocal frame.
function classical(q, e, dt) {
  if (Math.abs(e - 1) < 1e-12) { // Barker
    const W = 3 * Math.sqrt(MU / (2 * q * q * q)) * dt;
    const Y = Math.cbrt(W / 2 + Math.sqrt((W * W) / 4 + 1));
    const D = Y - 1 / Y; // tan(ν/2)
    const nu = 2 * Math.atan(D);
    const r = q * (1 + D * D);
    return [r * Math.cos(nu), r * Math.sin(nu)];
  }
  if (e < 1) {
    const a = q / (1 - e), n = Math.sqrt(MU / (a * a * a));
    const M = n * dt;
    let E = e < 0.8 ? M : Math.PI * Math.sign(M) || M;
    for (let k = 0; k < 200; k++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
    return [a * (Math.cos(E) - e), a * Math.sqrt(1 - e * e) * Math.sin(E)];
  }
  const a = q / (e - 1), n = Math.sqrt(MU / (a * a * a));
  const M = n * dt;
  let H = Math.asinh(M / e);
  for (let k = 0; k < 200; k++) H -= (e * Math.sinh(H) - H - M) / (e * Math.cosh(H) - 1);
  return [a * (e - Math.cosh(H)), a * Math.sqrt(e * e - 1) * Math.sinh(H)];
}

const cases = [
  ['Encke-like ellipse', 0.34, 0.847, [-400, -30, 0, 1, 25, 300, 1200]],
  ['Halley-like ellipse', 0.575, 0.968, [-9000, -100, -3, 0, 3, 100, 9000, 27728 * 2.3]],
  ['Parabola', 1.0, 1.0, [-2000, -50, -1, 0, 1, 50, 2000]],
  ['Mild hyperbola', 1.35, 1.2, [-1000, -10, 0, 10, 1000]],
  ['Interstellar (3I-like)', 1.36, 6.14, [-3000, -100, 0, 100, 3000, 36500]],
];
for (const [name, q, e, dts] of cases) {
  let worst = 0;
  for (const dt of dts) {
    const s = perifocalState(q, e, dt);
    const [x, y] = classical(q, e, dt);
    worst = Math.max(worst, Math.hypot(s.x - x, s.y - y) / Math.max(1, Math.hypot(x, y)));
  }
  check(`${name} matches classical Kepler`, worst < 1e-9, `worst relative error ${worst.toExponential(2)}`);
}

// Continuity across e = 1.
for (const dt of [-500, -20, 0.5, 20, 500, 5000]) {
  const q = 0.8;
  const a = perifocalState(q, 0.99999, dt), b = perifocalState(q, 1, dt), c = perifocalState(q, 1.00001, dt);
  const d = Math.max(Math.hypot(a.x - b.x, a.y - b.y), Math.hypot(c.x - b.x, c.y - b.y));
  check(`Continuous across e = 1 at dt = ${dt} d`, d < 1e-3 * Math.max(1, b.r), `max jump ${d.toExponential(2)} AU at r = ${b.r.toFixed(2)} AU`);
}

// Velocity: compare with a finite difference.
for (const [q, e] of [[0.34, 0.847], [1, 1], [1.36, 6.14]]) {
  const dt = 37.3, h = 1e-3;
  const s = perifocalState(q, e, dt), p = perifocalState(q, e, dt + h), m = perifocalState(q, e, dt - h);
  const vx = (p.x - m.x) / (2 * h), vy = (p.y - m.y) / (2 * h);
  const err = Math.hypot(vx - s.vx, vy - s.vy) / Math.hypot(s.vx, s.vy);
  check(`Velocity matches finite difference (e = ${e})`, err < 1e-6, err.toExponential(2));
}

// Energy: v²/2 − μ/r = −μ/(2a), i.e. vis-viva, for a long arc of a periodic orbit.
{
  const q = 0.575, e = 0.968, a = q / (1 - e);
  const s = perifocalState(q, e, periodDays({ q, e }) * 0.37);
  const lhs = (s.vx * s.vx + s.vy * s.vy) / 2 - MU / s.r;
  check('Vis-viva holds on Halley-like orbit', Math.abs(lhs + MU / (2 * a)) < 1e-12, lhs.toExponential(3));
}

console.log(fails ? `\n${fails} check(s) failed` : '\nAll Kepler checks passed');
process.exit(fails ? 1 : 0);
