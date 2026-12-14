// "Your sky tonight": choose a place (kept in this browser only, never in links), then see an
// all-sky chart for the moment shown and a list of the comets and meteor showers worth looking
// for that night, with the best time and direction for each.
import { skyFrame, cometInSky, nightAround, track, moonTonight, compass, constellationAt, meteorRate } from './localsky.js';
import { planetPos, PLANETS } from './sky.js';
import { SHOWERS } from './showers.js';
import { activeAt } from './showerui.js';
import { shortName } from './scene.js';

const KEY = 'comet-tracker-location';
const $ = (id) => document.getElementById(id);
const DAY = 86400e3;
const MAG_LIMIT = 13; // fainter than this needs a big telescope: not listed
const DEG = Math.PI / 180;

// Times are shown in this device's time zone, except for a typed-in place far from it (more than
// 3 hours from the device's offset, judged by longitude): then an approximate local time from the
// longitude (UT ± whole hours), since the page has no time-zone map. Real zones can be 2 hours off
// longitude (Paris in summer, Madrid, western China), hence the wide margin, and a place from the
// browser's location always uses the device's zone. `zone` is null, or { offsetMin, label }.
let zone = null;
export function zoneFor(loc, deviceOffsetH) {
  if (loc.source === 'device') return null;
  if (Math.abs(deviceOffsetH - loc.lon / 15) <= 3) return null;
  const placeH = Math.round(loc.lon / 15);
  return { offsetMin: placeH * 60, label: `UT${placeH >= 0 ? '+' : '−'}${Math.abs(placeH)}` };
}
const shifted = (ms) => (zone ? new Date(ms + zone.offsetMin * 60e3) : new Date(ms));
const tzOpt = () => (zone ? { timeZone: 'UTC' } : {});
const timeStr = (ms) => shifted(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', ...tzOpt() });
const dayStr = (ms) => shifted(ms).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short', ...tzOpt() });
const howToSee = (m) => (m < 6 ? 'naked eye' : m < 9 ? 'binoculars' : 'telescope');

function loadLocation() {
  try { const l = JSON.parse(localStorage.getItem(KEY)); return l && Number.isFinite(l.lat) && Number.isFinite(l.lon) ? l : null; } catch { return null; }
}

export class SkyCard {
  /**
   * comets: array of catalogue comets; hooks: { selectedId(), selectComet(id), setTime(ms),
   * selectShower(id) }; skyData: { stars, names, lines } from /data/sky.json.
   */
  constructor(comets, skyData, hooks) {
    this.comets = comets;
    this.sky = skyData;
    this.hooks = hooks;
    this.loc = loadLocation();
    this.key = '';
    this.lastCompute = 0;
    $('loc-gps').addEventListener('click', () => {
      if (!navigator.geolocation) { $('loc-msg').textContent = 'This browser cannot share its location.'; return; }
      $('loc-msg').textContent = 'Asking your browser…';
      navigator.geolocation.getCurrentPosition(
        (p) => this.set({ lat: +p.coords.latitude.toFixed(2), lon: +p.coords.longitude.toFixed(2), name: 'Your location', source: 'device' }),
        (e) => { $('loc-msg').textContent = `Location not available (${e.message}). Type it in instead.`; },
        { maximumAge: 3600e3, timeout: 15000 },
      );
    });
    $('loc-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const lat = parseFloat($('loc-lat').value), lon = parseFloat($('loc-lon').value);
      if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) { $('loc-msg').textContent = 'Latitude −90 to 90 (north positive), longitude −180 to 180 (east positive).'; return; }
      this.set({ lat, lon, name: 'Chosen place', source: 'typed' });
    });
    $('loc-clear').addEventListener('click', () => this.set(null));
    this.render();
  }

  set(loc) {
    this.loc = loc;
    if (loc) localStorage.setItem(KEY, JSON.stringify(loc)); else localStorage.removeItem(KEY);
    $('loc-msg').textContent = '';
    this.key = '';
    this.render();
  }

  render() {
    const has = Boolean(this.loc);
    $('sky-body').hidden = !has;
    $('sky-empty').hidden = has;
    $('loc-clear').hidden = !has;
    if (has) { $('loc-lat').value = this.loc.lat; $('loc-lon').value = this.loc.lon; }
    $('loc-where').textContent = has
      ? `${this.loc.name || 'Chosen place'}: ${Math.abs(this.loc.lat).toFixed(2)}°${this.loc.lat >= 0 ? 'N' : 'S'}, ${Math.abs(this.loc.lon).toFixed(2)}°${this.loc.lon >= 0 ? 'E' : 'W'}`
      : '';
  }

  /** Called a few times a second with the shown time. */
  frame(ms) {
    if (!this.loc) return;
    // The "night" changes at local noon (by longitude). Recompute the list then, at most every 1.5 s.
    const localDay = Math.floor((ms + (this.loc.lon / 360) * DAY - DAY / 2) / DAY);
    const key = `${this.loc.lat},${this.loc.lon}|${localDay}`;
    if (key !== this.key && performance.now() - this.lastCompute > 1500) {
      this.key = key;
      this.lastCompute = performance.now();
      this.computeTonight(ms);
    }
    this.drawChart(ms);
  }

  computeTonight(ms) {
    const loc = this.loc;
    const night = nightAround(loc, ms);
    this.night = night;
    zone = zoneFor(loc, -new Date(ms).getTimezoneOffset() / 60);
    const info = $('night-info');
    if (night.polar === 'day') {
      info.innerHTML = '<b>The Sun doesn\'t set here tonight</b> (midnight Sun): no dark sky for comets.';
      $('t-comets').replaceChildren();
      $('t-showers').replaceChildren();
      return;
    }
    const from = night.darkStart, to = night.darkEnd;
    const moon = moonTonight(loc, from, to);
    const darkWord = { astronomical: 'Dark', nautical: 'Darkest (never fully dark)', civil: 'Twilight all night' }[night.darkness] ?? 'Night';
    const parts = [];
    if (night.sunset) parts.push(`sunset ${timeStr(night.sunset)}`);
    parts.push(`${darkWord.toLowerCase()} ${timeStr(from)}–${timeStr(to)}`);
    if (night.sunrise) parts.push(`sunrise ${timeStr(night.sunrise)}`);
    // A Moon up for only a few minutes at either end of the dark hours doesn't count.
    if (moon.upFrom && moon.upTo - moon.upFrom < 20 * 60e3) moon.upFrom = moon.upTo = null;
    const moonTxt = moon.upFrom ? `Moon ${Math.round(moon.lit * 100)}% lit, up ${timeStr(moon.upFrom)}–${timeStr(moon.upTo)}` : `Moon ${Math.round(moon.lit * 100)}% lit, not up while it's dark`;
    info.innerHTML = `<b>Night of ${dayStr(from)}</b>${night.polar === 'night' ? ' (polar night)' : ''}: ${parts.join(', ')}.<br>${moonTxt}.<br><small>${zone ? `Times are approximate local time for this place (${zone.label}); summer time and local time zones may differ.` : 'Times are in this device\'s time zone.'}</small>`;

    // Comets.
    const darkLimit = { astronomical: -18, nautical: -12, civil: -6 }[night.darkness] ?? -0.833;
    const mid = (from + to) / 2;
    const midFrame = skyFrame(loc, mid);
    const earthMid = planetPos('Earth', mid);
    const rows = [];
    const poor = [];
    for (const c of this.comets) {
      if (c.kind === 'asteroid') continue;
      const m = cometInSky(c, midFrame, earthMid);
      if (m.mag === null || m.mag > MAG_LIMIT) continue;
      // Bright comets show in deep twilight (NEOWISE was seen at dusk); fainter ones need a dark sky.
      const sunMax = Math.max(m.mag < 6 ? -6 : -12, darkLimit);
      const t = track(loc, night.sunset ?? from, night.sunrise ?? to, (f) => cometInSky(c, f), 10, sunMax);
      if (!t.best) continue;
      const at = cometInSky(c, skyFrame(loc, t.best.ms));
      if (at.mag === null) continue;
      // Angle from the Sun, from the comet and Sun directions at the best time.
      const sun = skyFrame(loc, t.best.ms).body('Sun');
      const elong = Math.acos(Math.sin(at.alt * DEG) * Math.sin(sun.alt * DEG) + Math.cos(at.alt * DEG) * Math.cos(sun.alt * DEG) * Math.cos((at.az - sun.az) * DEG)) / DEG;
      if (!t.upFrom) { poor.push({ c, why: elong < 30 ? 'too close to the Sun' : 'below the horizon while it\'s dark' }); continue; }
      rows.push({ c, t, at });
    }
    rows.sort((a, b) => a.at.mag - b.at.mag);
    const ul = $('t-comets');
    const items = rows.map(({ c, t, at }) => {
      const li = document.createElement('li');
      li.innerHTML = `<span class="what"><b>${shortName(c.name)}</b> <span class="tmag">mag ≈ ${at.mag.toFixed(1)} · ${howToSee(at.mag)}</span>
        <small>Best ${timeStr(t.best.ms)}, ${Math.round(t.best.alt)}° up in the ${compass(t.best.az)} · in ${constellationAt(at.ra, at.dec)} · up ${timeStr(t.upFrom)}–${timeStr(t.upTo)}</small></span>`;
      li.title = 'Show this comet in the sky at its best time tonight';
      li.addEventListener('click', () => { this.hooks.selectComet(c.id); this.hooks.setTime(t.best.ms); });
      return li;
    });
    if (!items.length) {
      const li = document.createElement('li');
      li.className = 'none';
      li.textContent = `No comet brighter than magnitude ${MAG_LIMIT} is well placed from here tonight.`;
      items.push(li);
    }
    if (poor.length) {
      const li = document.createElement('li');
      li.className = 'none';
      li.textContent = `Not well placed tonight: ${poor.map((p) => `${shortName(p.c.name)} (${p.why})`).join(', ')}.`;
      items.push(li);
    }
    ul.replaceChildren(...items);

    // Meteor showers active tonight.
    const sItems = [];
    for (const s of SHOWERS) {
      const act = activeAt(s, mid);
      if (!act) continue;
      const t = track(loc, from, to, (f) => f.radec(s.ra, s.dec), 0);
      const li = document.createElement('li');
      const peakTxt = Math.abs(act.peak - mid) < DAY ? 'peak tonight' : act.peak > mid ? `peak ${dayStr(act.peak)}` : `peaked ${dayStr(act.peak)}`;
      if (!t.upFrom) {
        li.innerHTML = `<span class="what"><b>${s.name}</b> <span class="tmag">${peakTxt}</span><small>The radiant stays below the horizon from here: few or no meteors.</small></span>`;
      } else {
        const moonUp = moon.upFrom && t.best.ms >= moon.upFrom && t.best.ms <= moon.upTo;
        const rate = meteorRate(s.zhr, t.best.alt, moon.lit, moonUp);
        const near = Math.abs(act.peak - mid) < 1.5 * DAY;
        li.innerHTML = `<span class="what"><b>${s.name}</b> <span class="tmag">${peakTxt}</span>
          <small>Radiant highest ${timeStr(t.best.ms)}, ${Math.round(t.best.alt)}° up in the ${compass(t.best.az)}.
          ${near ? `Perhaps ${Math.max(1, Math.round(rate))} an hour from a dark site` : 'Well below its peak rate tonight'}${moonUp && moon.lit > 0.4 ? ', fewer with the Moon up' : ''}.</small></span>`;
      }
      li.title = 'Show this shower';
      li.addEventListener('click', () => this.hooks.selectShower(s.id));
      sItems.push(li);
    }
    if (!sItems.length) {
      const li = document.createElement('li');
      li.className = 'none';
      li.textContent = 'No major meteor shower is active tonight.';
      sItems.push(li);
    }
    $('t-showers').replaceChildren(...sItems);
  }

  /** All-sky chart for the moment shown: zenith in the middle, horizon round the edge, north up. */
  drawChart(ms) {
    const canvas = $('sky-chart');
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const size = canvas.clientWidth;
    if (size < 50) return;
    if (canvas.width !== Math.round(size * dpr)) { canvas.width = canvas.height = Math.round(size * dpr); }
    const g = canvas.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const R = size / 2 - 18, cx = size / 2, cy = size / 2;
    // Looking up with north at the top, east is on the left.
    const xy = (p) => {
      const r = ((90 - p.alt) / 90) * R;
      return [cx - r * Math.sin(p.az * DEG), cy - r * Math.cos(p.az * DEG)];
    };
    const f = skyFrame(this.loc, ms);
    const sun = f.body('Sun');
    const day = Math.max(0, Math.min(1, (sun.alt + 12) / 18)); // 0 dark … 1 daylight
    g.clearRect(0, 0, size, size);
    g.save();
    g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.clip();
    g.fillStyle = `rgb(${Math.round(5 + 40 * day)}, ${Math.round(9 + 90 * day)}, ${Math.round(20 + 150 * day)})`;
    g.fillRect(0, 0, size, size);
    const starAlpha = Math.max(0.12, 1 - day * 1.2);

    // Altitude rings.
    g.strokeStyle = 'rgba(80,100,140,0.35)'; g.setLineDash([3, 4]);
    for (const a of [30, 60]) { g.beginPath(); g.arc(cx, cy, ((90 - a) / 90) * R, 0, Math.PI * 2); g.stroke(); }
    g.setLineDash([]);

    // Constellation lines and stars.
    g.strokeStyle = `rgba(70,95,150,${0.55 * starAlpha})`; g.lineWidth = 1;
    for (const seg of this.sky.lines) {
      g.beginPath();
      let pen = false;
      for (const [ra, dec] of seg) {
        const p = f.radec(ra, dec);
        if (p.alt < -5) { pen = false; continue; }
        const [x, y] = xy(p);
        if (pen) g.lineTo(x, y); else g.moveTo(x, y);
        pen = true;
      }
      g.stroke();
    }
    g.fillStyle = `rgba(235,240,255,${starAlpha})`;
    for (const [ra, dec, mag] of this.sky.stars) {
      const p = f.radec(ra, dec);
      if (p.alt < 0) continue;
      const [x, y] = xy(p);
      g.beginPath(); g.arc(x, y, Math.max(0.5, 2.8 - 0.48 * mag), 0, Math.PI * 2); g.fill();
    }
    g.font = '10px system-ui, sans-serif';
    g.fillStyle = `rgba(150,165,200,${starAlpha})`;
    for (const [ra, dec, name] of this.sky.names) {
      const p = f.radec(ra, dec);
      if (p.alt < 3) continue;
      const [x, y] = xy(p);
      g.fillText(name, x + 4, y - 3);
    }

    // Active meteor-shower radiants.
    g.font = '11px system-ui, sans-serif';
    for (const s of SHOWERS) {
      if (!activeAt(s, ms)) continue;
      const p = f.radec(s.ra, s.dec);
      if (p.alt < 0) continue;
      const [x, y] = xy(p);
      g.strokeStyle = '#ffc98a'; g.lineWidth = 1.2;
      for (let k = 0; k < 8; k++) {
        const a = (k * Math.PI) / 4;
        g.beginPath(); g.moveTo(x + Math.cos(a) * 3, y + Math.sin(a) * 3); g.lineTo(x + Math.cos(a) * 9, y + Math.sin(a) * 9); g.stroke();
      }
      g.fillStyle = '#ffc98a';
      g.fillText(s.name, x + 10, y + 12);
    }

    // Sun, Moon and planets.
    const dot = (p, r, color, label) => {
      if (p.alt < 0) return;
      const [x, y] = xy(p);
      g.fillStyle = color;
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
      if (label) { g.fillStyle = color; g.fillText(label, x + r + 3, y + 4); }
    };
    dot(sun, 8, '#ffe58a', 'Sun');
    const moon = f.body('Moon');
    dot(moon, 6, '#e8ecf6', 'Moon');
    for (const p of PLANETS) if (p.body !== 'Earth') dot(f.body(p.body), 2.6, p.color, p.body);

    // Comets: a head and a short tail pointing away from the Sun.
    const earth = planetPos('Earth', ms);
    const sel = this.hooks.selectedId();
    for (const c of this.comets) {
      if (c.kind === 'asteroid') continue;
      const m = cometInSky(c, f, earth);
      const isSel = c.id === sel;
      if (!isSel && (m.mag === null || m.mag > MAG_LIMIT)) continue;
      if (m.alt < 0) continue;
      const [x, y] = xy(m);
      const [tx, ty] = xy(m.tail);
      const len = Math.hypot(tx - x, ty - y);
      const maxLen = 40;
      const k = len > maxLen ? maxLen / len : 1;
      const grad = g.createLinearGradient(x, y, x + (tx - x) * k, y + (ty - y) * k);
      grad.addColorStop(0, 'rgba(160,215,255,0.9)'); grad.addColorStop(1, 'rgba(160,215,255,0)');
      g.strokeStyle = grad; g.lineWidth = 2.2;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + (tx - x) * k, y + (ty - y) * k); g.stroke();
      g.fillStyle = '#e8f6ff';
      g.beginPath(); g.arc(x, y, isSel ? 3.6 : 2.6, 0, Math.PI * 2); g.fill();
      if (isSel) { g.strokeStyle = '#ffcf66'; g.lineWidth = 1.5; g.beginPath(); g.arc(x, y, 8, 0, Math.PI * 2); g.stroke(); }
      g.fillStyle = isSel ? '#ffffff' : '#bfe3ff';
      g.font = isSel ? '600 12px system-ui, sans-serif' : '11px system-ui, sans-serif';
      g.fillText(`${shortName(c.name)}${m.mag !== null ? ` ${m.mag.toFixed(1)}` : ''}`, x + 8, y - 6);
    }
    g.restore();

    // Horizon and compass points.
    g.strokeStyle = '#3f5a92'; g.lineWidth = 1.5;
    g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.stroke();
    g.fillStyle = '#c9d3e8'; g.font = '600 12px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('N', cx, cy - R - 9); g.fillText('S', cx, cy + R + 9);
    g.fillText('E', cx - R - 9, cy); g.fillText('W', cx + R + 9, cy);
    g.textAlign = 'start'; g.textBaseline = 'alphabetic';

    // Note on what's selected.
    const s = this.comets.find((c) => c.id === sel);
    let note = `${dayStr(ms)}, ${timeStr(ms)}${zone ? ` (${zone.label})` : ''} · looking up, north at the top.`;
    if (sun.alt > 0) note += ' The Sun is up: stars shown faintly for reference.';
    if (s && s.kind !== 'asteroid') {
      const m = cometInSky(s, f, earth);
      note += m.alt < 0 ? ` ${shortName(s.name)} is below the horizon now.` : ` ${shortName(s.name)}: ${Math.round(m.alt)}° up in the ${compass(m.az)}, in ${constellationAt(m.ra, m.dec)}.`;
    }
    $('sky-note').textContent = note;
  }
}
