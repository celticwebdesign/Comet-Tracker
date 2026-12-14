// Builds public/data/comets.json from JPL data. Run with `npm run build:catalogue`.
//
// For each comet:
// - JPL Small-Body Database (sbdb.api): JPL's object number, full name, total-magnitude
//   parameters M1/K1.
// - JPL Horizons (EPHEM_TYPE=ELEMENTS): osculating orbital elements at regular epochs over the
//   comet's span (yearly for periodic comets, monthly for one-time visitors). Horizons integrates
//   the orbit with the planets' pull and the comet's own gas jets, so switching to the nearest
//   epoch keeps a simple two-body orbit close to the real one, through close passes by Jupiter
//   and over many returns.
//
// It also adds up to NOW_COUNT comets predicted to be brightest from two months before to two
// years after the build date (from the full SBDB comet list), counting only times when the comet
// is at least MIN_ELONGATION degrees from the Sun in Earth's sky.
//
// Requests are sent one at a time and cached in scripts/.cache, so re-runs are quick and polite.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CURATED } from '../src/comets.js';
import { cometState } from '../src/kepler.js';
import { planetPos, cometMagnitude, jdToMs, msToJD } from '../src/sky.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const CACHE = join(HERE, '.cache');
const OUT = join(HERE, '..', 'public', 'data', 'comets.json');
const NOW_COUNT = 6;
const NOW_MAG_LIMIT = 11;
const MIN_ELONGATION = 20;
const CACHE_DAYS = Number(process.env.CACHE_DAYS ?? 7);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getJson(url) {
  const key = createHash('sha1').update(url).digest('hex');
  const file = join(CACHE, `${key}.json`);
  try {
    const { time, body } = JSON.parse(await readFile(file, 'utf8'));
    if (Date.now() - time < CACHE_DAYS * 86400e3) return body;
  } catch { /* not cached */ }
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(url);
    if (res.ok) {
      const body = await res.json();
      await mkdir(CACHE, { recursive: true });
      await writeFile(file, JSON.stringify({ time: Date.now(), url, body }));
      await sleep(300);
      return body;
    }
    if (attempt >= 3) throw new Error(`${res.status} from ${url}`);
    await sleep(2000 * attempt);
  }
}

const sbdbUrl = (sstr) =>
  `https://ssd-api.jpl.nasa.gov/sbdb.api?${new URLSearchParams({ sstr, 'phys-par': '1', 'full-prec': '1' })}`;

function horizonsUrl(spkid, start, stop, step, comet = true) {
  // "DES=<SPK-ID>;" selects a small body; for comets, CAP picks the orbit solution of the latest
  // apparition and NOFRAG leaves out fragments.
  const p = new URLSearchParams({
    format: 'json',
    COMMAND: `'DES=${spkid};${comet ? 'CAP;NOFRAG' : ''}'`,
    EPHEM_TYPE: 'ELEMENTS',
    CENTER: "'500@10'",
    REF_PLANE: 'ECLIPTIC',
    REF_SYSTEM: 'J2000',
    OUT_UNITS: 'AU-D',
    START_TIME: `'${start}'`,
    STOP_TIME: `'${stop}'`,
    STEP_SIZE: `'${step}'`,
    CSV_FORMAT: 'YES',
  });
  return `https://ssd.jpl.nasa.gov/api/horizons.api?${p}`;
}

/** Parses a Horizons ELEMENTS CSV table into [epochJD, q, e, i, om, w, tp] rows. */
function parseElements(result) {
  const a = result.indexOf('$$SOE'), b = result.indexOf('$$EOE');
  if (a < 0 || b < 0) return null;
  const head = result.slice(result.lastIndexOf('JDTDB', a), a).split('\n')[0].split(',').map((s) => s.trim());
  const col = (n) => head.indexOf(n);
  const ix = { jd: col('JDTDB'), e: col('EC'), q: col('QR'), i: col('IN'), om: col('OM'), w: col('W'), tp: col('Tp') };
  return result.slice(a + 5, b).trim().split('\n').map((line) => {
    const f = line.split(',').map((s) => s.trim());
    const n = (k) => Number(f[ix[k]]);
    return [n('jd'), n('q'), n('e'), n('i'), n('om'), n('w'), n('tp')];
  }).filter((r) => r.every(Number.isFinite));
}

const pad = (n) => String(n).padStart(2, '0');
const isoDate = (ms) => { const d = new Date(ms); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; };
const yearStart = (y) => `${y}-01-01`;

/**
 * Fetches element sets over [from, to] (years), narrowing the span if Horizons refuses dates far
 * from the orbit solution. Returns { sets, span: [from, to] }.
 */
async function fetchSets(spkid, from, to, step, comet) {
  let [a, b] = [from, to];
  for (let tries = 0; tries < 6; tries++) {
    const body = await getJson(horizonsUrl(spkid, yearStart(a), yearStart(b), step, comet));
    const sets = body.result && parseElements(body.result);
    if (sets && sets.length) return { sets, span: [a, b] };
    const msg = (body.result || body.error || '').toString();
    // Horizons states the allowed range for some objects; otherwise shrink toward the middle.
    const m = /(\d{4})-[A-Za-z]{3}-\d\d.*?(?:to|and|-)\s*A\.D\.\s*(\d{4})/s.exec(msg);
    if (m) { a = Math.max(a, Number(m[1]) + 1); b = Math.min(b, Number(m[2])); continue; }
    const mid = (a + b) / 2, half = (b - a) / 4;
    [a, b] = [Math.round(mid - half), Math.round(mid + half)];
    console.warn(`  Horizons refused span for ${spkid}; trying ${a}–${b}. (${msg.split('\n').find((l) => /error|cannot|no ephemeris/i.test(l)) ?? msg.slice(0, 120)})`);
  }
  throw new Error(`No Horizons elements for ${spkid}`);
}

/**
 * A close pass by a planet (usually Jupiter) can change a periodic comet's orbit within weeks,
 * which yearly element sets can't follow. Test each pair of neighbouring sets: propagate both to
 * the moment half-way between them (where the site switches from one to the other). If they
 * disagree by more than REFINE_REL of the Sun distance, fetch sets every 10 days for that year.
 * (Comparing the elements themselves doesn't work: heliocentric elements wobble every year as
 * Jupiter tugs the Sun about, without the comet's path changing much.)
 */
const REFINE_REL = 1e-3;
async function refineEncounters(spkid, sets, isComet) {
  const extra = [];
  const el = ([, q, e, i, om, w, tp]) => ({ q, e, i, om, w, tp });
  for (let k = 1; k < sets.length; k++) {
    const mid = (sets[k - 1][0] + sets[k][0]) / 2;
    const a = cometState(el(sets[k - 1]), mid), b = cometState(el(sets[k]), mid);
    const gap = Math.hypot(a.pos[0] - b.pos[0], a.pos[1] - b.pos[1], a.pos[2] - b.pos[2]);
    if (gap < REFINE_REL * a.r) continue;
    const from = isoDate(jdToMs(sets[k - 1][0])), to = isoDate(jdToMs(sets[k][0]));
    const body = await getJson(horizonsUrl(spkid, from, to, '10d', isComet));
    const fine = body.result && parseElements(body.result);
    if (fine) extra.push(...fine.slice(1, -1));
  }
  if (!extra.length) return sets;
  console.log(`  …added ${extra.length} sets around ${new Set(extra.map((s) => new Date(jdToMs(s[0])).getUTCFullYear())).size} year(s) of fast orbit change`);
  return [...sets, ...extra].sort((x, y) => x[0] - y[0]);
}

const roundSet =([jd, q, e, i, om, w, tp]) => [
  +jd.toFixed(1), +q.toFixed(10), +e.toFixed(10), +i.toFixed(7), +om.toFixed(7), +w.toFixed(7), +tp.toFixed(6),
];

const physNum = (sb, name) => {
  const p = (sb.phys_par || []).find((x) => x.name === name);
  const v = p ? Number(p.value) : NaN;
  return Number.isFinite(v) ? v : null;
};

function kindOf(sb, sets, interstellar) {
  if (interstellar) return 'interstellar';
  if (sb.object.kind?.startsWith('a')) return 'asteroid';
  const e = sets[Math.floor(sets.length / 2)][2];
  if (e >= 1) return 'hyperbolic';
  const q = sets[Math.floor(sets.length / 2)][1];
  const a = q / (1 - e);
  const years = Math.pow(a, 1.5);
  return years < 200 ? 'periodic' : 'long-period';
}

async function buildOne({ id, des, name, span, story, interstellar, color, now }) {
  const sb = await getJson(sbdbUrl(des));
  if (!sb.object) throw new Error(`SBDB has no single match for ${des}: ${JSON.stringify(sb).slice(0, 200)}`);
  const spkid = sb.object.spkid;
  const els = Object.fromEntries(sb.orbit.elements.map((x) => [x.name, Number(x.value)]));
  const periodic = els.e < 1 && Math.pow(els.q / (1 - els.e), 1.5) < 200;
  const isComet = sb.object.kind?.startsWith('c');
  let { sets, span: got } = await fetchSets(spkid, span[0], span[1], periodic || span[1] - span[0] > 20 ? '1y' : '30d', isComet);
  if (periodic && isComet) sets = await refineEncounters(spkid, sets, isComet);
  const comet = {
    id, name: name ?? sb.object.fullname, des, spkid, color,
    kind: kindOf(sb, sets, interstellar),
    M1: physNum(sb, 'M1'), K1: physNum(sb, 'K1'),
    span: got,
    story: story ?? null,
    now: now ?? null,
    sets: sets.map(roundSet),
  };
  console.log(`  ${comet.name.padEnd(34)} ${comet.kind.padEnd(12)} ${sets.length} sets ${got[0]}–${got[1]}  M1=${comet.M1 ?? '—'} K1=${comet.K1 ?? '—'}`);
  return comet;
}

/** Comets predicted to be brightest around the build date, from the full SBDB list. */
async function brightNow(taken) {
  const url = `https://ssd-api.jpl.nasa.gov/sbdb_query.api?${new URLSearchParams({
    fields: 'full_name,pdes,spkid,prefix,e,q,i,om,w,tp,M1,K1', 'sb-kind': 'c', 'full-prec': '1',
  })}`;
  const body = await getJson(url);
  const nowJd = msToJD(Date.now());
  const from = nowJd - 60, to = nowJd + 730;
  const out = [];
  for (const row of body.data) {
    const [fullName, pdes, spkid, prefix, ...nums] = row;
    const [e, q, i, om, w, tp, M1, K1] = nums.map(Number);
    if (!pdes || pdes.includes('-') || taken.has(Number(spkid))) continue; // skip fragments and curated ones
    if (prefix === 'D' || prefix === 'X') continue; // defunct / uncertain orbits
    if (![e, q, i, om, w, tp, M1, K1].every(Number.isFinite)) continue;
    if (tp < from - 200 || tp > to + 200) continue;
    const el = { q, e, i, om, w, tp };
    let best = { mag: Infinity, jd: tp };
    for (let jd = from; jd <= to; jd += 4) {
      const s = cometState(el, jd);
      const earth = planetPos('Earth', jdToMs(jd));
      const delta = Math.hypot(s.pos[0] - earth[0], s.pos[1] - earth[1], s.pos[2] - earth[2]);
      // Angle from the Sun as seen from Earth: near the Sun a comet can't be seen, and the
      // brightness formula runs away for sungrazers.
      const toSun = [-earth[0], -earth[1], -earth[2]];
      const toC = [s.pos[0] - earth[0], s.pos[1] - earth[1], s.pos[2] - earth[2]];
      const cosE = (toSun[0] * toC[0] + toSun[1] * toC[1] + toSun[2] * toC[2]) / (Math.hypot(...toSun) * delta);
      if (Math.acos(Math.max(-1, Math.min(1, cosE))) * 180 / Math.PI < MIN_ELONGATION) continue;
      const mag = cometMagnitude(M1, K1, s.r, delta);
      if (mag < best.mag) best = { mag, jd };
    }
    if (best.mag <= NOW_MAG_LIMIT) {
      out.push({ des: prefix && !/^\d/.test(pdes) ? pdes : pdes, name: fullName.trim(), mag: best.mag, jd: best.jd, tp, prefix });
    }
  }
  out.sort((a, b) => a.mag - b.mag);
  return out.slice(0, NOW_COUNT);
}

async function main() {
  console.log('Hand-picked comets:');
  const comets = [];
  for (const c of CURATED) comets.push(await buildOne(c));

  console.log('\nBright around now (predicted from SBDB elements):');
  const taken = new Set(comets.map((c) => Number(c.spkid)));
  for (const n of await brightNow(taken)) {
    const tpYear = new Date(jdToMs(n.tp)).getUTCFullYear();
    const peak = new Date(jdToMs(n.jd));
    const des = n.prefix === 'C' || n.prefix === 'I' ? `${n.prefix}/${n.des}` : n.des;
    try {
      comets.push(await buildOne({
        id: n.des.replace(/\s+/g, '-'), des, name: n.name, span: [tpYear - 3, tpYear + 3],
        now: { peakMag: +n.mag.toFixed(1), peakDate: isoDate(peak.getTime()) },
      }));
    } catch (err) {
      console.warn(`  skipped ${n.name}: ${err.message}`);
    }
  }

  const data = {
    built: new Date().toISOString(),
    source: 'JPL Small-Body Database and JPL Horizons (osculating elements, heliocentric J2000 ecliptic, AU and TDB Julian Days)',
    sets: 'Each row: [epoch JD, q AU, e, i°, Ω°, ω°, perihelion JD]',
    comets,
  };
  await mkdir(dirname(OUT), { recursive: true });
  await writeFile(OUT, JSON.stringify(data));
  const kb = (JSON.stringify(data).length / 1024).toFixed(0);
  console.log(`\nWrote ${comets.length} comets to public/data/comets.json (${kb} KB)`);
}

main().catch((err) => { console.error(err); process.exit(1); });
