import { Scene3D, shortName } from './scene.js';
import { periodDays } from './kepler.js';
import { formatDate, toIsoLike, parseIsoLike, yearOf } from './dates.js';
import { planetPos, jdToMs, msToJD } from './sky.js';
import { ShowerUI } from './showerui.js';
import { SkyCard } from './skyui.js';
import './night.js';

const $ = (id) => document.getElementById(id);
const DAY = 86400e3;
const HOUR = 3600e3;

// ---------- Time ----------
const params = new URLSearchParams(location.search);
const startParam = params.get('t') ? parseIsoLike(params.get('t')) : NaN;
const sim = {
  ms: Number.isFinite(startParam) ? startParam : Date.now(),
  playing: !Number.isFinite(startParam),
  speed: 86400, // 1 day per second: comets move slowly, so real time looks frozen
  dir: 1,
};

function setPlaying(p) {
  sim.playing = p;
  $('btn-play').textContent = p ? '⏸' : '▶';
}
function setSpeed(s) {
  sim.speed = s;
  $('speed').value = String(s);
}
function updateWhenInput(force = false) {
  const el = $('when');
  if (document.activeElement === el && !force) return;
  el.value = toIsoLike(sim.ms).replace('T', ' ').replace('Z', '');
  el.classList.remove('bad');
}
const fmtUTC = (ms) => formatDate(ms, { withTime: true });

// ---------- Comets ----------
let comets = [];
let byId = {};
let selectedId = null;
let scene = null;
let states = {};
let showers = null;
let skyCard = null;

/**
 * Perihelion times of a comet, from its element sets: each set names the perihelion nearest its
 * epoch, so group close values and keep the one from the set whose epoch is nearest to it.
 */
function perihelia(comet) {
  // Only sets from within about a year of their perihelion: far from the Sun, the osculating
  // perihelion time wanders (Jupiter tugs the Sun about) and would add stray dates.
  const near = comet.sets.filter((s) => Math.abs(s[0] - s[6]) <= 400);
  const rows = (near.length ? near : comet.sets).map((s) => ({ tp: s[6], q: s[1], off: Math.abs(s[0] - s[6]) })).sort((a, b) => a.tp - b.tp);
  const out = [];
  for (const r of rows) {
    const last = out[out.length - 1];
    if (last && r.tp - last.tp < 60) { if (r.off < last.off) Object.assign(last, r); } else out.push({ ...r });
  }
  return out;
}

function kindLabel(c) {
  return { periodic: 'periodic comet', 'long-period': 'long-period comet', hyperbolic: 'one-time visitor', interstellar: 'interstellar', asteroid: 'asteroid' }[c.kind] ?? c.kind;
}

function select(id, { jump = false } = {}) {
  if (!byId[id]) return;
  selectedId = id;
  const url = new URL(location.href);
  url.searchParams.set('c', id);
  history.replaceState(null, '', url);
  document.querySelectorAll('.comet-list li').forEach((li) => li.classList.toggle('selected', li.dataset.id === id));
  const c = byId[id];
  $('c-name').textContent = c.name;
  $('c-kind').textContent = kindLabel(c);
  $('c-story').textContent = c.story ?? (c.now
    ? `Predicted to be at its brightest around ${formatDate(Date.parse(c.now.peakDate))}, at about magnitude ${c.now.peakMag} (estimate from JPL's brightness parameters; comets often do better or worse than predicted).`
    : '');
  // The camera page has comets only, and Lovejoy broke up in 2011.
  $('btn-point').hidden = c.kind === 'asteroid' || id === 'Lovejoy';
  $('btn-point').href = `/point.html?c=${encodeURIComponent(id)}`;
  // Meteor showers from this comet's dust (set here, not in renderInfo, which redraws constantly).
  const list = showers ? showers.showersOf(id) : [];
  const box = $('c-showers');
  box.hidden = !list.length;
  box.innerHTML = list.length ? `Its dust makes the ${list.map((x) => `<a href="#" data-shower="${x.id}">${x.name}</a>`).join(' and ')}.` : '';
  box.querySelectorAll('[data-shower]').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); showers.select(a.dataset.shower, { jump: true }); }));
  if (jump) goToPerihelion(0);
  renderInfo(true);
}

/** Jumps to the perihelion nearest the current time (dir 0), or the next/previous one. */
function goToPerihelion(dir) {
  const c = byId[selectedId];
  if (!c) return;
  const jd = msToJD(sim.ms);
  const list = perihelia(c);
  let target;
  if (dir > 0) target = list.find((p) => p.tp > jd + 1);
  else if (dir < 0) target = [...list].reverse().find((p) => p.tp < jd - 1);
  else target = list.reduce((best, p) => (!best || Math.abs(p.tp - jd) < Math.abs(best.tp - jd) ? p : best), null);
  if (!target) return;
  sim.ms = jdToMs(target.tp);
  setPlaying(false);
  setSpeed(86400);
  updateWhenInput(true);
}

const fmtAU = (au) => (au < 0.1 ? `${au.toFixed(4)} AU <small>(${(au * 149.6).toFixed(1)} million km)</small>` : `${au.toFixed(au < 10 ? 2 : 1)} AU <small>(${Math.round(au * 149.6).toLocaleString()} million km)</small>`);

function visibilityText(mag, elong, source) {
  if (mag === null) return elong < 15 ? '— <small>(too close to the Sun to estimate)</small>' : '—';
  const m = mag.toFixed(1);
  let how = mag < 0 ? 'very bright' : mag < 5 ? 'naked eye' : mag < 6.5 ? 'naked eye, dark sky' : mag < 9 ? 'binoculars' : mag < 13 ? 'telescope' : 'large telescope';
  if (elong < 15) how = 'lost in the Sun\'s glare';
  return `≈ ${m} <small>(${how}; ${source === 'observed' ? 'from observations' : 'estimate'})</small>`;
}

/** Angle between the Sun and a comet in Earth's sky, in degrees. */
function elongation(pos, earth) {
  const toSun = earth.map((x) => -x);
  const toComet = pos.map((x, k) => x - earth[k]);
  const dot = toSun[0] * toComet[0] + toSun[1] * toComet[1] + toSun[2] * toComet[2];
  return (Math.acos(Math.max(-1, Math.min(1, dot / (Math.hypot(...toSun) * Math.hypot(...toComet))))) * 180) / Math.PI;
}

function renderInfo() {
  const c = byId[selectedId];
  const st = states[selectedId];
  if (!c || !st) return;
  const elong = elongation(st.pos, planetPos('Earth', sim.ms));
  const P = periodDays(st.el);
  const jd = msToJD(sim.ms);
  const list = perihelia(c);
  const nearest = list.reduce((best, p) => (!best || Math.abs(p.tp - jd) < Math.abs(best.tp - jd) ? p : best), null);
  const rows = [
    ['From the Sun', fmtAU(st.r)],
    ['From Earth', fmtAU(st.delta)],
    ['Speed', `${st.speedKms.toFixed(1)} km/s <small>around the Sun</small>`],
    ['Brightness', visibilityText(st.mag, elong, st.magSource)],
    ['Angle from Sun', `${elong.toFixed(0)}° <small>in our sky</small>`],
    ['Perihelion', nearest ? `${formatDate(jdToMs(nearest.tp))} <small>at ${nearest.q.toFixed(3)} AU</small>` : '—'],
    ['Orbit', P ? `every ${P / 365.25 < 200 ? (P / 365.25).toFixed(1) : Math.round(P / 365.25).toLocaleString()} years <small>(e = ${st.el.e.toFixed(3)})</small>` : `open (e = ${st.el.e.toFixed(st.el.e < 1.01 ? 4 : 2)}): not coming back`],
    ['Tilt to Earth\'s orbit', `${st.el.i.toFixed(1)}°${st.el.i > 90 ? ' <small>(goes round backwards)</small>' : ''}`],
  ];
  $('c-facts').innerHTML = rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');
  const warn = $('c-warn');
  warn.hidden = st.inSpan;
  if (!st.inSpan) warn.textContent = `Outside the years JPL orbit data was fetched for (${c.span[0]}–${c.span[1]}): this position is an estimate from the nearest orbit and gets less accurate the further you go.`;
}

function buildLists() {
  const groups = [
    ['Bright around now <small>(predicted when the data was fetched)</small>', comets.filter((c) => c.now).sort((a, b) => a.now.peakDate.localeCompare(b.now.peakDate))],
    ['Famous comets', comets.filter((c) => !c.now && c.kind !== 'interstellar' && c.kind !== 'asteroid')],
    ['Interstellar visitors', comets.filter((c) => c.kind === 'interstellar')],
    ['Asteroids that make meteor showers', comets.filter((c) => c.kind === 'asteroid')],
  ];
  const root = $('lists');
  root.innerHTML = '';
  for (const [title, list] of groups) {
    if (!list.length) continue;
    const box = document.createElement('div');
    box.innerHTML = `<div class="mini">${title}</div>`;
    const ul = document.createElement('ul');
    ul.className = 'comet-list';
    for (const c of list) {
      const li = document.createElement('li');
      li.dataset.id = c.id;
      li.tabIndex = 0;
      const peri = perihelia(c);
      const sub = c.now
        ? `Brightest ≈ mag ${c.now.peakMag} around ${formatDate(Date.parse(c.now.peakDate))}`
        : `${kindLabel(c)} · perihelia ${peri.length > 1 ? `${yearOf(jdToMs(peri[0].tp))}–${yearOf(jdToMs(peri[peri.length - 1].tp))}` : formatDate(jdToMs(peri[0].tp))}`;
      li.innerHTML = `<span class="what">${c.name}<small>${sub}</small></span><span class="mag" data-mag></span>`;
      li.addEventListener('click', () => { showers?.clear(); select(c.id, { jump: true }); });
      li.addEventListener('keydown', (e) => { if (e.key === 'Enter') { showers?.clear(); select(c.id, { jump: true }); } });
      ul.appendChild(li);
    }
    box.appendChild(ul);
    root.appendChild(box);
  }
}

function updateListValues() {
  document.querySelectorAll('.comet-list li').forEach((li) => {
    const st = states[li.dataset.id];
    const el = li.querySelector('[data-mag]');
    if (!st) return;
    el.textContent = `${st.r.toFixed(st.r < 10 ? 2 : 0)} AU` + (st.mag !== null && st.mag < 14 ? ` · mag ${st.mag.toFixed(1)}` : '');
    el.classList.toggle('bright', st.mag !== null && st.mag < 6.5);
  });
}

// ---------- Controls ----------
$('btn-play').addEventListener('click', () => {
  if (sim.dir < 0 && sim.playing) sim.dir = 1;
  else { sim.dir = 1; setPlaying(!sim.playing); }
});
$('btn-reverse').addEventListener('click', () => { sim.dir = -1; setPlaying(true); });
$('speed').addEventListener('change', (e) => { sim.speed = Number(e.target.value); });
$('btn-now').addEventListener('click', () => { sim.ms = Date.now(); sim.dir = 1; setPlaying(true); updateWhenInput(true); });
$('btn-next').addEventListener('click', () => goToPerihelion(1));
$('btn-prev').addEventListener('click', () => goToPerihelion(-1));
$('btn-peri').addEventListener('click', () => goToPerihelion(0));
$('btn-follow').addEventListener('click', () => setView('follow'));
$('when').addEventListener('change', (e) => {
  const ms = parseIsoLike(e.target.value);
  e.target.classList.toggle('bad', !Number.isFinite(ms));
  if (Number.isFinite(ms)) { sim.ms = ms; setPlaying(false); }
});
$('btn-link').addEventListener('click', async () => {
  const url = `${location.origin}${location.pathname}?t=${toIsoLike(sim.ms)}&c=${encodeURIComponent(selectedId)}${showers?.selected ? `&s=${showers.selected}` : ''}`;
  history.replaceState(null, '', url);
  try { await navigator.clipboard.writeText(url); $('btn-link').textContent = 'Copied!'; } catch { $('btn-link').textContent = 'Link in address bar'; }
  setTimeout(() => { $('btn-link').textContent = 'Copy link'; }, 1500);
});
window.addEventListener('keydown', (e) => {
  if (e.target.closest('input, select, textarea, button, li')) return;
  if (e.code === 'Space') { e.preventDefault(); setPlaying(!sim.playing); }
  if (e.code === 'ArrowRight') { sim.ms += e.shiftKey ? 30 * DAY : DAY; updateWhenInput(true); }
  if (e.code === 'ArrowLeft') { sim.ms -= e.shiftKey ? 30 * DAY : DAY; updateWhenInput(true); }
});

function setView(name) {
  document.querySelectorAll('[data-view]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === name)));
  scene?.setView(name, states[selectedId]?.pos);
}
document.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => setView(b.dataset.view)));

// ---------- Main loop ----------
let last = performance.now();
let frame = 0;
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(100, now - last);
  last = now;
  if (sim.playing) sim.ms += sim.speed * sim.dir * dt;
  $('utc').textContent = fmtUTC(sim.ms);
  $('local').textContent = yearOf(sim.ms) > 1900
    ? `Your time: ${new Date(sim.ms).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}`
    : 'Dates before 15 Oct 1582 are Julian calendar';
  updateWhenInput();
  if (!scene) return;
  states = scene.update(sim.ms, selectedId);
  if (frame % 6 === 0) renderInfo();
  if (frame % 15 === 0) { updateListValues(); showers?.frame(sim.ms); }
  if (frame % 4 === 0) skyCard?.frame(sim.ms);
  frame++;
}

// ---------- Start ----------
async function start() {
  const [data, skyData] = await Promise.all([
    fetch('/data/comets.json').then((r) => r.json()),
    fetch('/data/sky.json').then((r) => r.json()),
  ]);
  comets = data.comets;
  byId = Object.fromEntries(comets.map((c) => [c.id, c]));
  $('built').textContent = `Comet data fetched ${formatDate(Date.parse(data.built))}.`;
  buildLists();
  scene = new Scene3D($('three'), $('labels'), comets, { onPick: (id) => { showers?.clear(); select(id); } });
  $('loading').hidden = true;

  // Default: the comet named in the link; else the brightest comet at the shown time that is at
  // least 20° from the Sun in our sky; else Halley.
  states = scene.update(sim.ms, null);
  let id = params.get('c');
  if (!byId[id]) {
    const earth = planetPos('Earth', sim.ms);
    const best = comets
      .map((c) => ({ id: c.id, mag: states[c.id].mag, elong: elongation(states[c.id].pos, earth) }))
      .filter((x) => x.mag !== null && x.elong >= 20)
      .sort((a, b) => a.mag - b.mag)[0];
    id = best ? best.id : '1P';
  }
  showers = new ShowerUI({ list: $('s-list'), info: $('s-info'), banner: $('banner') }, byId, {
    scene,
    getTime: () => sim.ms,
    setTime: (ms, { speed, play }) => { sim.ms = ms; sim.dir = 1; setSpeed(speed); setPlaying(play); updateWhenInput(true); },
    selectComet: (cid, opts) => select(cid, opts),
    setView,
  });
  select(id);
  states = scene.update(sim.ms, selectedId);
  setView('inner');
  if (params.get('s')) {
    showers.select(params.get('s'));
    if (showers.selected) setView('stream');
  }
  showers.frame(sim.ms);
  skyCard = new SkyCard(comets, skyData, {
    selectedId: () => selectedId,
    selectComet: (cid) => { showers.clear(); select(cid); },
    setTime: (ms) => { sim.ms = ms; setPlaying(false); updateWhenInput(true); },
    selectShower: (sid) => showers.select(sid),
  });
}

setPlaying(sim.playing);
setSpeed(sim.speed);
updateWhenInput(true);
requestAnimationFrame(loop);
start().catch((err) => {
  console.error(err);
  $('loading').textContent = 'Could not load the comet data. Try reloading the page.';
});
