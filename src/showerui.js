// The meteor-showers card, the "shower active now" banner, and showing a shower's dust stream.
import { SHOWERS, timeOfSolarLongitude, activeWindow, streamCrossings, matchCrossing, skySeparation, radiantConstellation } from './showers.js';
import { elementsAt, msToJD } from './sky.js';
import { formatDate } from './dates.js';

const DAY = 86400e3;
const byId = Object.fromEntries(SHOWERS.map((s) => [s.id, s]));
// How wide each stream is drawn, as a fraction of the distance from the Sun (old streams are broad).
const WIDTH = { 's-taurids': 0.07, 'n-taurids': 0.07, 'eta-aquariids': 0.04, orionids: 0.04, quadrantids: 0.015, draconids: 0.012 };

const peakCache = new Map();
/** Peak of a shower in calendar year y (cached: the Sun search costs a few dozen planet positions). */
function peakIn(s, y) {
  const key = `${s.id}:${y}`;
  if (!peakCache.has(key)) {
    let t = timeOfSolarLongitude(s.lambda, Date.UTC(y, 0, 1));
    if (t >= Date.UTC(y + 1, 0, 1)) t = timeOfSolarLongitude(s.lambda, Date.UTC(y, 0, 1) - 10 * DAY);
    peakCache.set(key, t);
  }
  return peakCache.get(key);
}
/** Next peak after ms (a peak counts as current for 12 hours after). */
export function nextPeakCached(s, ms) {
  const y = new Date(ms).getUTCFullYear();
  for (const yy of [y - 1, y, y + 1, y + 2]) { const t = peakIn(s, yy); if (t >= ms - DAY / 2) return t; }
  return peakIn(s, y + 1);
}
/** The shower's activity window that contains ms, with its peak, or null. */
export function activeAt(s, ms) {
  const y = new Date(ms).getUTCFullYear();
  for (const yy of [y - 1, y, y + 1]) {
    const p = peakIn(s, yy);
    const [a, b] = activeWindow(s, p);
    if (ms >= a && ms <= b) return { peak: p, start: a, end: b };
  }
  return null;
}

const crossingCache = new Map();
/** Where Earth crosses the parent's orbit, for the year around `peakMs` (cached per element set). */
function crossingFor(s, parent, peakMs) {
  const el = elementsAt(parent, msToJD(peakMs));
  const key = `${s.id}:${el.epoch}:${new Date(peakMs).getUTCFullYear()}`;
  if (!crossingCache.has(key)) crossingCache.set(key, matchCrossing(s, streamCrossings(el, peakMs - 182 * DAY)));
  return { el, crossing: crossingCache.get(key) };
}

const relDays = (ms) => {
  const d = Math.round(ms / DAY);
  if (d === 0) return 'today';
  return d > 0 ? `in ${d} d` : `${-d} d ago`;
};
const dayMonth = (ms) => formatDate(ms).replace(/ \S+$/, '').replace(/ (AD|BC)$/, '');

export class ShowerUI {
  /**
   * els: { list, info, banner }; comets: id → comet; hooks:
   *   getTime(), setTime(ms, { speed, play }), selectComet(id), scene (Scene3D), setView(name)
   */
  constructor(els, comets, hooks) {
    this.els = els;
    this.comets = comets;
    this.hooks = hooks;
    this.selected = null;
    this.buildList();
    els.banner.addEventListener('click', () => { if (this.bannerShower) this.select(this.bannerShower, { jump: true }); });
  }

  /** Shower names for a comet, for the comet facts panel. */
  showersOf(cometId) {
    return SHOWERS.filter((s) => s.parent === cometId);
  }

  buildList() {
    const ul = this.els.list;
    ul.innerHTML = '';
    for (const s of SHOWERS) {
      const parent = this.comets[s.parent];
      const li = document.createElement('li');
      li.dataset.id = s.id;
      li.tabIndex = 0;
      li.innerHTML = `<span class="what">${s.name}<small>ZHR ${s.zhr} · ${s.speed} km/s · from ${parent ? parent.name : s.parent}</small></span><span class="when" data-when></span>`;
      li.addEventListener('click', () => this.select(s.id, { jump: true }));
      li.addEventListener('keydown', (e) => { if (e.key === 'Enter') this.select(s.id, { jump: true }); });
      ul.appendChild(li);
    }
  }

  clear() {
    this.selected = null;
    this.els.info.hidden = true;
    this.hooks.scene.setStream(null);
    document.querySelectorAll('.shower-list li').forEach((li) => li.classList.remove('selected'));
    const url = new URL(location.href);
    url.searchParams.delete('s');
    history.replaceState(null, '', url);
    document.body.classList.remove('has-shower');
  }

  /** Selects a shower; with jump, moves time to a few days before its next peak and plays. */
  select(id, { jump = false } = {}) {
    const s = byId[id];
    const parent = s && this.comets[s.parent];
    if (!s || !parent) return;
    this.hooks.selectComet(s.parent);
    this.selected = id;
    const url = new URL(location.href);
    url.searchParams.set('s', id);
    history.replaceState(null, '', url);
    document.body.classList.add('has-shower');
    document.querySelectorAll('.shower-list li').forEach((li) => li.classList.toggle('selected', li.dataset.id === id));

    const now = this.hooks.getTime();
    const active = activeAt(s, now);
    const peak = active ? active.peak : nextPeakCached(s, now);
    const { el, crossing } = crossingFor(s, parent, peak);
    this.hooks.scene.setStream(el, crossing, `${s.name}: Earth crosses here around ${dayMonth(peak)}`, WIDTH[id] ?? 0.025);
    if (jump) {
      this.hooks.setTime(peak - 4 * DAY, { speed: 21600, play: true });
      this.hooks.setView('stream');
    }
    this.renderInfo(s, parent, peak, crossing);
  }

  renderInfo(s, parent, peak, m) {
    const [a, b] = activeWindow(s, peak);
    const rows = [
      ['Peak', `${formatDate(peak, { withTime: true })} <small>(Sun at ${s.lambda}°)</small>`],
      ['Active', `${dayMonth(a)} – ${dayMonth(b - DAY)}`],
      ['Rate', `up to ~${s.zhr} an hour <small>(ZHR: one observer, perfect dark sky, radiant overhead)</small>`],
      ['Speed', `${s.speed} km/s <small>into the air</small>`],
      ['Radiant', `in ${radiantConstellation(s)} <small>(RA ${s.ra}°, Dec ${s.dec > 0 ? '+' : ''}${s.dec}°)</small>`],
      ['Parent', `<a href="#" data-parent>${parent.name}</a>`],
    ];
    let model;
    if (!m) {
      model = `Earth's orbit doesn't come within 0.35 AU of ${parent.name}'s present orbit: the dust has drifted away from its parent since it was shed.`;
    } else {
      const off = skySeparation(s.ra, s.dec, m.ra, m.dec);
      const days = m.dLambda * 1.0147;
      model = `From ${parent.name}'s orbit alone: Earth passes ${m.gap < 0.01 ? (m.gap * 149.6).toFixed(1) + ' million km' : m.gap.toFixed(2) + ' AU'} from it around ${dayMonth(m.time)}, and its dust would hit at ${m.speedKms.toFixed(0)} km/s from a radiant ${off.toFixed(1)}° from the observed one.`;
      if (days > 3 || off > 6) {
        model += ` That is ${days.toFixed(0)} days and ${off.toFixed(0)}° (in ${m.constellation}) away from the real shower: this dust left the parent long ago and its stream has drifted since.`;
      } else {
        model += ' A close match: the stream still follows its parent.';
      }
    }
    const info = this.els.info;
    info.hidden = false;
    info.innerHTML = `<h3>${s.name}</h3><dl>${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl><p class="story">${s.note}</p><p class="model">${model}</p>`;
    info.querySelector('[data-parent]').addEventListener('click', (e) => { e.preventDefault(); this.clear(); this.hooks.selectComet(parent.id, { jump: true }); });
  }

  /** Called a few times a second: list dates and the banner. */
  frame(ms) {
    let best = null;
    for (const s of SHOWERS) {
      const act = activeAt(s, ms);
      if (act && (!best || Math.abs(act.peak - ms) < Math.abs(best.act.peak - ms))) best = { s, act };
    }
    const banner = this.els.banner;
    this.bannerShower = best?.s.id ?? null;
    banner.hidden = !best;
    if (best) {
      const { s, act } = best;
      const when = Math.abs(act.peak - ms) < DAY / 2 ? 'peaking now' : act.peak > ms ? `peak ${dayMonth(act.peak)} (${relDays(act.peak - ms)})` : `peaked ${dayMonth(act.peak)}`;
      banner.textContent = `☄ Earth is passing through the ${s.name} stream: ${when}, up to ~${s.zhr} meteors an hour at best. Click to see it.`;
    }
    document.querySelectorAll('.shower-list li').forEach((li) => {
      const s = byId[li.dataset.id];
      const act = activeAt(s, ms);
      const t = act ? act.peak : nextPeakCached(s, ms);
      li.classList.toggle('active', Boolean(act));
      li.querySelector('[data-when]').textContent = `${dayMonth(t)}${act ? ' · active' : ''}`;
    });
  }
}
