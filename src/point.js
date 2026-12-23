// Comet Finder (point.html): hold up a phone and see where each comet is in the real sky, drawn
// over the camera. A page of its own, without the 3D engine, so it opens quickly on a phone.
// It always shows the sky right now, not the time chosen on the main page.
//
// Most comets are far too faint for a camera or the eye. The page shows where they are and says
// how bright they are; stars, planets and the Moon are drawn too, to line the view up with.
import { skyFrame, cometInSky, nightAround, track, compass, constellationAt } from './localsky.js';
import { planetPos, PLANETS, shortName } from './sky.js';
import { SHOWERS } from './showers.js';
import { activeAt } from './showerui.js';
import * as P from './pointing.js';
import './night.js';

const $ = (id) => document.getElementById(id);
const PLACE_KEY = 'comet-tracker-location'; // the same place as "Your sky tonight"
const SET_KEY = 'comet-finder-settings';
const BROKEN_UP = new Set(['Lovejoy']); // C/2011 W3 fell apart in December 2011: nothing left to find
const STEP = 10 * 60e3;

const read = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private browsing */ } };
const validPlace = (l) => (l && Number.isFinite(l.lat) && Number.isFinite(l.lon) ? l : null);

const settings = { nudge: 0, fov: 64, stars: true, ...read(SET_KEY) };
const saveSettings = () => write(SET_KEY, settings);
let place = validPlace(read(PLACE_KEY));
let comets = [];
let skyData = null;
let sky = null; // the sky now: see computeSky
let targetId = new URLSearchParams(location.search).get('c');

const time = (ms) => {
  const d = new Date(ms), t = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return d.toDateString() === new Date().toDateString() ? t : `${t} tomorrow`;
};

/** How a comet of this magnitude can be seen in a dark sky, with the colour it is drawn in. */
function seen(mag) {
  if (mag == null) return { text: 'brightness not known', color: '#8fa3cc' };
  if (mag < 6) return { text: 'naked eye', color: '#ffcf66' };
  if (mag < 9) return { text: 'binoculars', color: '#9fe8ff' };
  if (mag < 13) return { text: 'telescope', color: '#79b8ff' };
  if (mag < 18) return { text: 'large telescope only', color: '#8fa3cc' };
  return { text: 'far too faint to see', color: '#8fa3cc' };
}

// ---------- The sky now ----------
/** Works out where everything is at this moment, as directions the camera view can draw. */
function computeSky() {
  if (!place || !comets.length) return;
  const ms = Date.now();
  const f = skyFrame(place, ms);
  const earth = planetPos('Earth', ms);
  const sun = f.body('Sun');
  const at = (p, more) => ({ ...p, ...more, dir: P.enu(p.az, p.alt) });
  const list = comets.map((c) => {
    const p = cometInSky(c, f, earth);
    return at(p, { id: c.id, name: c.kind === 'interstellar' ? c.name : shortName(c.name), comet: c, tailDir: P.enu(p.tail.az, p.tail.alt) });
  });
  list.sort((a, b) => (a.mag ?? 99) - (b.mag ?? 99));
  sky = {
    ms, sun: at(sun, { name: 'Sun' }), comets: list,
    bodies: [at(f.body('Moon'), { name: 'Moon', color: '#e8ecf6', size: 9 }),
      ...PLANETS.filter((p) => p.body !== 'Earth').map((p) => at(f.body(p.body), { name: p.body, color: p.color, size: 4 }))],
    radiants: SHOWERS.filter((s) => activeAt(s, ms)).map((s) => at(f.radec(s.ra, s.dec), { name: s.name })),
    names: skyData.names.map(([ra, dec, name]) => at(f.radec(ra, dec), { name })),
    stars: [], lines: [],
  };
  if (settings.stars) {
    sky.stars = skyData.stars.map(([ra, dec, mag]) => at(f.radec(ra, dec), { mag }));
    sky.lines = skyData.lines.map((seg) => seg.map(([ra, dec]) => { const p = f.radec(ra, dec); return P.enu(p.az, p.alt); }));
  }
  if (!list.some((c) => c.id === targetId)) targetId = (list.find((c) => c.alt > 0) ?? list[0]).id;
}
const target = () => sky?.comets.find((c) => c.id === targetId);

// When the tracked comet next rises, and its best time tonight. Worked out once, then every 10 minutes.
let outlook = { key: '', text: '' };
function outlookFor(t) {
  const key = `${t.id}|${place.lat},${place.lon}|${Math.floor(sky.ms / STEP)}`;
  if (outlook.key === key) return outlook.text;
  const altAz = (f) => cometInSky(t.comet, f);
  let text = '';
  if (t.alt <= 0) {
    text = 'It doesn\'t rise from here today.';
    for (let k = 1; k <= 144; k++) {
      const ms = sky.ms + k * STEP;
      if (altAz(skyFrame(place, ms)).alt > 0) { text = `Rises about ${time(ms)}.`; break; }
    }
  } else if (t.mag != null && t.mag < 13) {
    const n = nightAround(place, sky.ms);
    const best = n.darkStart && track(place, Math.max(n.darkStart, sky.ms), n.darkEnd, altAz).best;
    if (best && best.alt > 0) text = `Highest in the dark at ${time(best.ms)}, ${Math.round(best.alt)}° up.`;
  }
  outlook = { key, text };
  return text;
}

/** What to expect of the tracked comet, in a sentence or two. */
function describe(t) {
  const how = seen(t.mag);
  const mag = t.mag == null ? how.text : `magnitude ${t.mag.toFixed(1)}, ${how.text}`;
  const nearSun = P.offAim(t.dir, { fwd: sky.sun.dir }) < 15;
  let where = t.alt > 0
    ? `${Math.round(t.alt)}° up in the ${compass(t.az)}, in ${constellationAt(t.ra, t.dec)}.`
    : `Below the horizon, towards the ${compass(t.az)}.`;
  if (t.alt > 0 && t.mag != null && t.mag < 13 && sky.sun.alt > -6) where += ' The sky is too bright to see it now.';
  if (nearSun) where += ' It is close to the Sun: don\'t look with binoculars.';
  return { mag, where: `${where} ${outlookFor(t)}`.trim() };
}

// ---------- Start page ----------
function renderMain() {
  $('place-now').textContent = place
    ? `${place.source === 'device' ? 'Your location' : 'Chosen place'}: ${Math.abs(place.lat).toFixed(2)}°${place.lat >= 0 ? 'N' : 'S'}, ${Math.abs(place.lon).toFixed(2)}°${place.lon >= 0 ? 'E' : 'W'}. Kept in this browser only.`
    : 'Not set yet. It is kept in this browser only.';
  if (!comets.length) return;
  if (!place) { $('now-note').textContent = 'Set your place to see which comets are above your horizon.'; $('now-list').replaceChildren(); return; }
  if (!sky) computeSky();
  const up = sky.comets.filter((c) => c.alt > 0);
  const best = up[0];
  $('now-note').textContent = !best ? 'No comet from the list is above your horizon just now.'
    : best.mag != null && best.mag < 6 ? `${best.name} is bright enough to see with the naked eye in a dark sky.`
      : best.mag != null && best.mag < 9 ? `None is bright enough for the naked eye. ${best.name} needs binoculars.`
        : best.mag != null && best.mag < 13 ? `None is bright enough for binoculars. ${best.name} needs a telescope.`
          : 'All of these are too faint to see just now, even with a small telescope. You can still find the spot in the sky where each one is.';
  $('now-list').replaceChildren(...sky.comets.map((c) => {
    const li = document.createElement('li'), b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('aria-pressed', String(c.id === targetId));
    b.innerHTML = `<span>${c.name}<small>${c.mag == null ? '' : `mag ${c.mag.toFixed(1)}, `}${seen(c.mag).text}</small></span>
      <span class="where">${c.alt > 0 ? `${Math.round(c.alt)}° up, ${compass(c.az)}` : '<small>below horizon</small>'}</span>`;
    b.addEventListener('click', () => { setTarget(c.id); start(); });
    li.append(b);
    return li;
  }));
}

function setTarget(id) {
  targetId = id;
  $('target').value = id;
  lastCard = '';
}

function fillTargets() {
  const group = (label, list) => {
    const g = document.createElement('optgroup');
    g.label = label;
    g.append(...list.map((c) => new Option(c.mag == null ? c.name : `${c.name} (mag ${c.mag.toFixed(0)})`, c.id)));
    return g;
  };
  $('target').replaceChildren(
    group('Above the horizon', sky.comets.filter((c) => c.alt > 0)),
    group('Below the horizon', sky.comets.filter((c) => c.alt <= 0)),
  );
  $('target').value = targetId;
}

// ---------- Place ----------
function setPlace(p) {
  place = p;
  write(PLACE_KEY, p);
  sky = null;
  computeSky();
  renderMain();
}
/** Asks the browser where we are. Resolves true when it answered. */
function locate() {
  return new Promise((done) => {
    if (!navigator.geolocation) return done(false);
    navigator.geolocation.getCurrentPosition(
      (p) => { setPlace({ lat: +p.coords.latitude.toFixed(2), lon: +p.coords.longitude.toFixed(2), name: 'Your location', source: 'device' }); done(true); },
      () => done(false),
      { maximumAge: 600e3, timeout: 15000 },
    );
  });
}

// ---------- Compass ----------
let basis = null; // where the camera points, or null before the first compass reading
let manual = null; // { az, el } when looking round by dragging instead
let refused = false; // motion access was refused
let sensor = false; // the phone reports its tilt (even if the compass isn't ready)
let fuse = P.headingFuser();
const screenAngle = () => screen.orientation?.angle ?? window.orientation ?? 0;

function onOrient(e) {
  if (e.beta == null || e.gamma == null || e.alpha == null) return;
  sensor = true;
  let alpha = null;
  if (typeof e.webkitCompassHeading === 'number') { // iPhone: turning from the gyro, north from the compass
    alpha = fuse({ alpha: e.alpha, beta: e.beta, gamma: e.gamma, heading: e.webkitCompassHeading, t: e.timeStamp });
  } else if (e.absolute || e.type === 'deviceorientationabsolute') alpha = e.alpha;
  if (alpha == null) return;
  const b = P.cameraBasis(P.deviceMatrix(alpha, e.beta, e.gamma), screenAngle());
  basis = P.smoothBasis(basis, b, P.smoothAmount(basis, b));
}
const orientEvent = 'ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation';

/** The view being drawn, with the compass correction, or null when there's nothing to go on. */
const view = () => (manual ? P.levelBasis(manual.az, manual.el) : basis && P.turnBasis(basis, settings.nudge));

// ---------- Camera view ----------
let run = 0; // goes up on every start and stop, so a slow permission prompt can't restart a closed view
let raf = 0, stream = null, wake = null, lastSky = 0, lastCard = '', lastText = 0;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function start() {
  const me = ++run;
  const msg = (m) => { $('msg').textContent = m; };
  msg('');
  if (!comets.length) { msg('Still loading the comet orbits. Try again in a moment.'); return; }
  // iPhone: must be asked first, straight from the tap.
  if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
    try { refused = (await DeviceOrientationEvent.requestPermission()) !== 'granted'; } catch { refused = true; }
    if (me !== run) return;
  }
  // The direction depends on where you really are, so a typed-in place is only a fallback.
  if (place?.source === 'device') locate(); // refresh it in the background
  else {
    msg('Finding your location…');
    const found = await locate();
    if (me !== run) return;
    msg('');
    if (!found && !place) { window.scrollTo(0, 0); msg('Your location isn\'t available. Type it in under "Your place", then try again.'); return; }
  }
  basis = null; manual = null; sensor = false; fuse = P.headingFuser(); lastCard = ''; lastSky = performance.now();
  computeSky();
  fillTargets();
  window.addEventListener(orientEvent, onOrient, true);
  $('main').hidden = true;
  $('cam').hidden = false;
  loop();
  navigator.wakeLock?.request('screen').then((w) => { if (me === run) wake = w; else w.release(); }, () => {});

  // A computer has no compass: look round by dragging, and leave its webcam alone.
  for (let k = 0; k < 20 && !sensor && !refused; k++) await wait(100);
  if (me !== run) return;
  if (!sensor) { const t = target(); manual = { az: t.az, el: Math.max(10, t.alt) }; lastCard = ''; return; }
  try {
    const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
    if (me !== run) { s.getTracks().forEach((t) => t.stop()); return; }
    stream = s;
    $('video').srcObject = s;
    $('video').play().catch(() => {});
  } catch { /* no camera or refused: the same view on a dark sky */ }
}

function stop() {
  run++;
  cancelAnimationFrame(raf);
  window.removeEventListener(orientEvent, onOrient, true);
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  $('video').srcObject = null;
  wake?.release().catch(() => {});
  wake = null;
  $('cam').hidden = true;
  showAdjust(false);
  $('main').hidden = false;
  computeSky();
  renderMain();
}

function loop() {
  raf = requestAnimationFrame(loop);
  const now = performance.now();
  if (now - lastSky > 2000) { lastSky = now; computeSky(); }
  const cv = $('overlay'), dpr = Math.min(window.devicePixelRatio || 1, 2);
  const W = cv.clientWidth, H = cv.clientHeight;
  if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
  const g = cv.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, W, H);
  const b = view();
  if (b) draw(g, W, H, b);
  if (now - lastText > 200) { lastText = now; renderText(b); }
}

function draw(g, W, H, b) {
  const F = P.focal(W, H, settings.fov);
  const at = (dir) => P.project(dir, b, W, H, F);
  const label = (text, p, gap, color, font) => { // on whichever side of the dot has room
    g.font = font;
    g.textBaseline = 'middle';
    const left = p.x + gap + g.measureText(text).width > W - 4;
    g.textAlign = left ? 'right' : 'left';
    const x = left ? p.x - gap : p.x + gap;
    g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillText(text, x + 1, p.y + 1);
    g.fillStyle = color; g.fillText(text, x, p.y);
  };
  const disc = (p, r, color) => { g.fillStyle = color; g.beginPath(); g.arc(p.x, p.y, r, 0, Math.PI * 2); g.fill(); };
  const path = (dirs) => {
    let pen = false;
    g.beginPath();
    for (const d of dirs) {
      const p = at(d);
      if (!p) { pen = false; continue; }
      if (pen) g.lineTo(p.x, p.y); else g.moveTo(p.x, p.y);
      pen = true;
    }
    g.stroke();
  };

  // Stars and constellations, faint: something real to line up with.
  g.lineWidth = 1;
  g.strokeStyle = 'rgba(130,165,235,0.35)';
  sky.lines.forEach(path);
  for (const s of sky.stars) { const p = at(s.dir); if (p?.onScreen) disc(p, Math.max(0.7, 3 - 0.5 * s.mag), 'rgba(235,240,255,0.75)'); }
  if (settings.stars) for (const s of sky.names) { const p = at(s.dir); if (p?.onScreen) label(s.name, p, 7, 'rgba(190,205,240,0.85)', '12px system-ui'); }

  // Horizon and compass points.
  g.strokeStyle = 'rgba(120,200,255,0.6)';
  g.lineWidth = 1.5;
  path(Array.from({ length: 121 }, (_, k) => P.enu(k * 3, 0)));
  g.font = '700 15px system-ui'; g.textAlign = 'center'; g.textBaseline = 'bottom';
  for (let az = 0; az < 360; az += 45) {
    const p = at(P.enu(az, 0));
    if (p) { g.fillStyle = az === 0 ? '#ff8a7a' : 'rgba(180,225,255,0.95)'; g.fillText(compass(az), p.x, p.y - 4); }
  }

  // Meteor-shower radiants, planets, Moon and Sun.
  g.strokeStyle = '#ffc98a'; g.lineWidth = 1.2;
  for (const r of sky.radiants) {
    const p = at(r.dir);
    if (!p?.onScreen) continue;
    g.beginPath();
    for (let a = 0; a < Math.PI * 2; a += Math.PI / 4) { g.moveTo(p.x + Math.cos(a) * 4, p.y + Math.sin(a) * 4); g.lineTo(p.x + Math.cos(a) * 11, p.y + Math.sin(a) * 11); }
    g.stroke();
    label(`${r.name} meteors`, p, 15, '#ffc98a', '12px system-ui');
  }
  for (const o of sky.bodies) { const p = at(o.dir); if (p?.onScreen) { disc(p, o.size, o.color); label(o.name, p, o.size + 5, o.color, '600 13px system-ui'); } }
  const sp = at(sky.sun.dir);
  if (sp?.onScreen) { disc(sp, 12, '#ffe58a'); label('Sun', sp, 17, '#ffe58a', '600 13px system-ui'); }

  // Comets: a head and a tail pointing away from the Sun, the tracked one last and ringed.
  const drawComet = (c, on) => {
    const p = at(c.dir);
    if (!p?.onScreen) return;
    const color = seen(c.mag).color;
    const q = at(c.tailDir);
    const len = q ? Math.hypot(q.x - p.x, q.y - p.y) : 0;
    if (len > 0.01) {
      const L = on ? 46 : 28, x = p.x + ((q.x - p.x) / len) * L, y = p.y + ((q.y - p.y) / len) * L;
      const grad = g.createLinearGradient(p.x, p.y, x, y);
      grad.addColorStop(0, color); grad.addColorStop(1, 'rgba(160,215,255,0)');
      g.strokeStyle = grad; g.lineWidth = on ? 4 : 2.5;
      g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(x, y); g.stroke();
    }
    disc(p, on ? 6 : 4, color);
    if (on) { g.strokeStyle = '#ffcf66'; g.lineWidth = 2; g.beginPath(); g.arc(p.x, p.y, 14, 0, Math.PI * 2); g.stroke(); }
    label(c.name, p, on ? 20 : 9, on ? '#fff' : 'rgba(215,232,255,0.95)', on ? '700 16px system-ui' : '500 13px system-ui');
  };
  const t = target();
  for (const c of sky.comets) if (c !== t) drawComet(c, false);
  drawComet(t, true);

  // Aiming ring, and an arrow to the tracked comet when it's off the screen.
  g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = 1.5;
  g.beginPath(); g.arc(W / 2, H / 2, 24, 0, Math.PI * 2); g.stroke();
  if (!at(t.dir)?.onScreen) {
    const v = P.pointer(t.dir, b), R = Math.min(W, H) / 2 - 56;
    const x = W / 2 + v.x * R, y = H / 2 + v.y * R;
    g.save();
    g.translate(x, y); g.rotate(Math.atan2(v.y, v.x));
    g.fillStyle = '#ffcf66';
    g.beginPath(); g.moveTo(20, 0); g.lineTo(-11, -13); g.lineTo(-4, 0); g.lineTo(-11, 13); g.closePath(); g.fill();
    g.restore();
    g.font = '700 14px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#ffcf66';
    const text = `${t.name}, ${Math.round(P.offAim(t.dir, b))}° away`, half = g.measureText(text).width / 2 + 8;
    g.fillText(text, Math.max(half, Math.min(W - half, x)), y + (v.y > 0.3 ? -30 : 30)); // clear of the arrow
  }
}

function renderText(b) {
  const aim = b && P.azEl(b.fwd);
  $('aim').textContent = aim ? `${compass(aim.az)}, ${Math.round(aim.el)}° up` : 'Waiting for compass…';
  let html;
  if (!b) html = sensor ? 'Move the phone in a figure of eight to wake its compass.' : 'Looking for a compass…';
  else {
    const t = target(), d = describe(t), off = P.offAim(t.dir, b);
    html = `<b>${off < 4 ? `You're pointing at ${t.name}` : t.name}</b>, ${d.mag}<small>${d.where}${!manual ? '' : refused ? ' Motion access was refused, so drag to look round. To use the compass, close this tab, open the page again and tap Allow.' : ' No compass here: drag to look round.'}${place.source === 'device' ? '' : ' For the place you typed in.'}</small>`;
  }
  if (html !== lastCard) { lastCard = html; $('cam-card').innerHTML = html; }
  if (!$('adjust').hidden) renderAlign();
}

// ---------- Adjusting ----------
/** The bright things nearest to where the phone points, to line the labels up with. Never the Sun. */
function renderAlign() {
  const el = $('align');
  if (!basis || manual) { el.textContent = 'This needs a phone with a compass.'; el.dataset.key = ''; return; }
  const raw = P.azEl(basis.fwd);
  // Compare heights and directions separately: the height is right, only the compass is off.
  const near = [...sky.bodies.filter((o) => !['Uranus', 'Neptune'].includes(o.name)), ...sky.names]
    .filter((o) => o.alt > 0 && o.alt < 75 && Math.abs(o.alt - raw.el) < 12 && Math.abs(P.wrap180(o.az - raw.az)) < 60)
    .sort((a, c) => Math.abs(P.wrap180(a.az - raw.az)) - Math.abs(P.wrap180(c.az - raw.az)))
    .slice(0, 4);
  const key = near.map((o) => o.name).sort().join();
  if (el.dataset.key === key && el.childElementCount) return;
  el.dataset.key = key;
  if (!near.length) { el.textContent = 'Nothing bright is near the ring. Try the Moon, a planet or a bright star.'; return; }
  el.replaceChildren(...near.map(({ name }) => {
    const btn = document.createElement('button');
    btn.className = 'btn'; btn.type = 'button'; btn.textContent = name;
    btn.addEventListener('click', () => {
      const o = [...sky.bodies, ...sky.names].find((x) => x.name === name);
      setNudge(Math.round(P.wrap180(o.az - P.azEl(basis.fwd).az)));
    });
    return btn;
  }));
}
function setNudge(v) {
  settings.nudge = Math.max(-60, Math.min(60, v));
  $('nudge').value = settings.nudge;
  $('nudge-out').textContent = `${settings.nudge}°`;
  saveSettings();
}
function setFov(v) {
  settings.fov = v;
  $('fov').value = v;
  $('fov-out').textContent = `${v}°`;
  saveSettings();
}

// ---------- Wiring ----------
$('start').addEventListener('click', start);
$('cam-back').addEventListener('click', stop);
const showAdjust = (on) => { $('adjust').hidden = !on; $('cam-panel').hidden = on; };
$('cam-adjust').addEventListener('click', () => showAdjust($('adjust').hidden));
$('adjust-done').addEventListener('click', () => showAdjust(false));
$('target').addEventListener('change', (e) => setTarget(e.target.value));
$('nudge').addEventListener('input', (e) => setNudge(+e.target.value));
$('fov').addEventListener('input', (e) => setFov(+e.target.value));
$('show-stars').addEventListener('change', (e) => { settings.stars = e.target.checked; saveSettings(); computeSky(); });
$('gps').addEventListener('click', async () => {
  $('place-now').textContent = 'Asking your browser…';
  if (!(await locate())) { renderMain(); $('place-now').textContent = 'Your location isn\'t available. Type it in instead.'; }
});
$('place-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const lat = parseFloat($('lat').value), lon = parseFloat($('lon').value);
  if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) { $('place-now').textContent = 'Latitude is −90 to 90 (north positive), longitude −180 to 180 (east positive).'; return; }
  setPlace({ lat, lon, name: 'Chosen place', source: 'typed' });
});
let drag = null;
$('overlay').addEventListener('pointerdown', (e) => { if (manual) { drag = { x: e.clientX, y: e.clientY, ...manual }; $('overlay').setPointerCapture(e.pointerId); } });
$('overlay').addEventListener('pointermove', (e) => {
  if (!drag || !manual) return;
  const perPx = 180 / Math.PI / P.focal($('overlay').clientWidth, $('overlay').clientHeight, settings.fov);
  const el = Math.max(-89, Math.min(89, drag.el + (e.clientY - drag.y) * perPx));
  manual = { az: (drag.az - ((e.clientX - drag.x) * perPx) / Math.max(0.2, Math.cos((el * Math.PI) / 180)) + 720) % 360, el };
});
for (const ev of ['pointerup', 'pointercancel']) $('overlay').addEventListener(ev, () => { drag = null; });
document.addEventListener('visibilitychange', () => { if (!document.hidden && stream) $('video').play().catch(() => {}); });
setInterval(() => { if ($('cam').hidden && !document.hidden && place) { computeSky(); renderMain(); } }, 60e3);

setNudge(settings.nudge);
setFov(settings.fov);
$('show-stars').checked = settings.stars;
renderMain();
Promise.all(['/data/comets.json', '/data/sky.json'].map((u) => fetch(u).then((r) => r.json()))).then(([c, s]) => {
  comets = c.comets.filter((x) => x.kind !== 'asteroid' && !BROKEN_UP.has(x.id));
  skyData = s;
  computeSky();
  renderMain();
}).catch((err) => {
  console.error(err);
  $('now-note').textContent = 'Could not load the comet data. Try reloading the page.';
});
