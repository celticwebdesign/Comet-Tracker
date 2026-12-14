// 3D view of the Sun, planets and comets. 1 scene unit = 1 AU.
// Ecliptic (x toward the March equinox, y, z toward ecliptic north) maps to Three.js as
// (x, z, −y), so the ecliptic plane is horizontal and ecliptic north is up.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { orbitAxes, orbitPoints } from './kepler.js';
import { PLANETS, PLANET_PERIOD_DAYS, planetPos, cometAt, msToJD } from './sky.js';

const toThree = (p) => new THREE.Vector3(p[0], p[2], -p[1]);
const ABOVE = new THREE.Color('#7fe0ff');
const BELOW = new THREE.Color('#c08bff');
const ION = new THREE.Color('#79b8ff');
const DUST = new THREE.Color('#ffe7b0');
const TAIL_PARTICLES = 2400;

function glowTexture(inner = 'rgba(255,240,200,1)', outer = 'rgba(255,170,60,0)') {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, inner);
  grad.addColorStop(0.2, inner.replace(/[\d.]+\)$/, '0.6)'));
  grad.addColorStop(1, outer);
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function dotTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0.5)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(c);
}

/**
 * How active a comet looks at r AU from the Sun: 0 (no coma, no tail) beyond about 5 AU,
 * rising toward the Sun. Brighter comets (lower M1) get longer tails. Illustrative, not physics:
 * real tail lengths vary hugely from comet to comet.
 */
function activity(comet, r) {
  const fade = Math.min(1, Math.max(0, (5 - r) / 2.5));
  const m1 = Number.isFinite(comet.M1) ? comet.M1 : 12;
  const strength = Math.min(3, Math.max(0.25, Math.pow(10, -0.2 * (m1 - 9))));
  return { fade, length: Math.min(1.6, (0.25 * strength) / Math.max(r, 0.15)) * fade };
}

/** Particles for one comet's ion (gas) and dust tails, rebuilt each frame from its position. */
class Tail {
  constructor(seed) {
    let s = seed * 9301 + 49297;
    const rnd = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
    this.u = new Float32Array(TAIL_PARTICLES);
    this.a = new Float32Array(TAIL_PARTICLES);
    this.b = new Float32Array(TAIL_PARTICLES);
    for (let k = 0; k < TAIL_PARTICLES; k++) {
      this.u[k] = Math.pow(rnd(), 1.6); // more particles near the head
      this.a[k] = rnd() * 2 - 1;
      this.b[k] = rnd() * 2 - 1;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TAIL_PARTICLES * 3), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(TAIL_PARTICLES * 3), 3));
    this.points = new THREE.Points(geo, new THREE.PointsMaterial({
      size: 2.6, sizeAttenuation: false, vertexColors: true, transparent: true,
      blending: THREE.AdditiveBlending, depthWrite: false, map: dotTexture(),
    }));
    this.points.frustumCulled = false;
  }

  /** pos, vel: ecliptic AU and AU/day. Half the particles make the ion tail, half the dust. */
  update(pos, vel, act) {
    this.points.visible = act.length > 0.002;
    if (!this.points.visible) return;
    const P = toThree(pos);
    const sun = P.clone().normalize(); // anti-sunward
    const v = toThree(vel).normalize();
    // Axes across the tail: n is the orbit normal, w lies in the orbit plane.
    const n = new THREE.Vector3().crossVectors(sun, v).normalize();
    const w = new THREE.Vector3().crossVectors(n, sun).normalize();
    const posAttr = this.points.geometry.attributes.position;
    const colAttr = this.points.geometry.attributes.color;
    const L = act.length;
    const tmp = new THREE.Vector3();
    for (let k = 0; k < TAIL_PARTICLES; k++) {
      const u = this.u[k];
      const ion = k % 2 === 0;
      let along, spread;
      if (ion) {
        // Gas tail: straight away from the Sun, narrow.
        along = u * L * 1.0;
        spread = (0.012 + 0.05 * u) * L;
        tmp.copy(P).addScaledVector(sun, along)
          .addScaledVector(n, this.a[k] * spread).addScaledVector(w, this.b[k] * spread);
      } else {
        // Dust tail: pushed out by sunlight but lagging behind the comet's motion, so it curves
        // back along the orbit; it is broad in the orbit plane and thin across it.
        along = u * L * 0.75;
        tmp.copy(P).addScaledVector(sun, along).addScaledVector(v, -0.55 * along * u)
          .addScaledVector(w, this.a[k] * (0.03 + 0.18 * u) * along)
          .addScaledVector(n, this.b[k] * 0.02 * along);
      }
      posAttr.setXYZ(k, tmp.x, tmp.y, tmp.z);
      const fade = act.fade * (1 - u) * (ion ? 0.9 : 0.75);
      const c = ion ? ION : DUST;
      colAttr.setXYZ(k, c.r * fade, c.g * fade, c.b * fade);
    }
    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
  }
}

export class Scene3D {
  constructor(container, labels, comets, { onPick } = {}) {
    this.container = container;
    this.labelsEl = labels;
    this.comets = comets;
    this.onPick = onPick;

    this.renderer = new THREE.WebGLRenderer({ antialias: true, logarithmicDepthBuffer: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    container.prepend(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#03050a');
    this.camera = new THREE.PerspectiveCamera(45, 1, 1e-4, 1e7);
    this.camera.position.set(0, 2.2, 3.4);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.minDistance = 0.02;
    this.controls.maxDistance = 3000;
    this.follow = false;

    this.addStars();
    this.addSun();
    this.addRings();
    this.addPlanets();
    this.addComets();
    this.addStream();

    this.resize();
    new ResizeObserver(() => this.resize()).observe(container);
  }

  resize() {
    const w = this.container.clientWidth, h = this.container.clientHeight;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  addStars() {
    let s = 7;
    const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    const n = 4000, pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
    for (let k = 0; k < n; k++) {
      const z = rnd() * 2 - 1, t = rnd() * Math.PI * 2, r = Math.sqrt(1 - z * z);
      pos.set([r * Math.cos(t) * 2e5, z * 2e5, r * Math.sin(t) * 2e5], k * 3);
      const b = 0.25 + Math.pow(rnd(), 4) * 0.75;
      col.set([b, b, b * (0.9 + rnd() * 0.2)], k * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.scene.add(new THREE.Points(g, new THREE.PointsMaterial({ size: 1.3, sizeAttenuation: false, vertexColors: true })));
  }

  addSun() {
    const sun = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: false }));
    sun.scale.set(0.09, 0.09, 1);
    this.scene.add(sun);
    // The real Sun, to scale (radius 0.00465 AU), for close-ups of sungrazers.
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.00465, 32, 16), new THREE.MeshBasicMaterial({ color: '#fff2c8' }));
    this.scene.add(body);
    this.sunLabel = this.label('Sun', 'label-sun');
  }

  /** Faint distance rings in the ecliptic plane, for scale. */
  addRings() {
    this.rings = [];
    for (const r of [1, 5, 10, 30, 100]) {
      const pts = [];
      for (let k = 0; k <= 256; k++) {
        const t = (k / 256) * Math.PI * 2;
        pts.push(new THREE.Vector3(r * Math.cos(t), 0, r * Math.sin(t)));
      }
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts),
        new THREE.LineDashedMaterial({ color: '#2a3550', dashSize: r * 0.03, gapSize: r * 0.03, transparent: true, opacity: 0.6 }));
      line.computeLineDistances();
      this.scene.add(line);
      this.rings.push({ r, el: this.label(`${r} AU`, 'label-ring') });
    }
  }

  addPlanets() {
    const tex = dotTexture();
    const now = Date.now();
    this.planets = PLANETS.map((p) => {
      const n = 360, period = PLANET_PERIOD_DAYS[p.body] * 86400e3, pts = [];
      for (let k = 0; k <= n; k++) pts.push(toThree(planetPos(p.body, now + (period * k) / n)));
      const orbit = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts),
        new THREE.LineBasicMaterial({ color: p.color, transparent: true, opacity: 0.35 }));
      this.scene.add(orbit);
      const dot = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: p.color, sizeAttenuation: false, depthWrite: false }));
      dot.scale.set(p.size * 0.0028, p.size * 0.0028, 1);
      this.scene.add(dot);
      return { ...p, dot, el: this.label(p.body, 'label-planet') };
    });
  }

  addComets() {
    const coma = glowTexture('rgba(220,245,255,1)', 'rgba(120,200,255,0)');
    const tex = dotTexture();
    this.cometViews = this.comets.map((c, k) => {
      const orbit = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.25 }));
      orbit.frustumCulled = false;
      this.scene.add(orbit);
      const head = new THREE.Sprite(new THREE.SpriteMaterial({ map: coma, blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: false }));
      this.scene.add(head);
      const nucleus = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: '#dfe9ff', sizeAttenuation: false, depthWrite: false }));
      nucleus.scale.set(0.012, 0.012, 1);
      this.scene.add(nucleus);
      const tail = new Tail(k + 3);
      this.scene.add(tail.points);
      const el = this.label(shortName(c.name), 'label-comet');
      el.style.pointerEvents = 'auto';
      el.style.cursor = 'pointer';
      el.addEventListener('click', () => this.onPick?.(c.id));
      return { comet: c, orbit, head, nucleus, tail, el, epoch: null, state: null };
    });
  }

  label(text, cls) {
    const el = document.createElement('div');
    el.className = `label ${cls}`;
    el.textContent = text;
    this.labelsEl.appendChild(el);
    return el;
  }

  rebuildOrbit(view, el) {
    const axes = orbitAxes(el);
    const { points } = orbitPoints(el, { n: 900, maxR: 120, axes });
    const pos = new Float32Array(points.length * 3), col = new Float32Array(points.length * 3);
    points.forEach((p, k) => {
      const v = toThree(p);
      pos.set([v.x, v.y, v.z], k * 3);
      const c = p[2] >= 0 ? ABOVE : BELOW;
      col.set([c.r, c.g, c.b], k * 3);
    });
    const g = view.orbit.geometry;
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeBoundingSphere();
  }

  /** Dust-stream particles and the crossing marker for the selected meteor shower (hidden until set). */
  addStream() {
    const n = 9000;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    this.stream = new THREE.Points(g, new THREE.PointsMaterial({
      size: 2, sizeAttenuation: false, vertexColors: true, transparent: true,
      blending: THREE.AdditiveBlending, depthWrite: false, map: dotTexture(),
    }));
    this.stream.visible = false;
    this.stream.frustumCulled = false;
    this.scene.add(this.stream);
    const ring = document.createElement('canvas');
    ring.width = ring.height = 64;
    const c = ring.getContext('2d');
    c.strokeStyle = '#ffcf66'; c.lineWidth = 4;
    c.beginPath(); c.arc(32, 32, 26, 0, Math.PI * 2); c.stroke();
    this.crossMarker = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(ring), sizeAttenuation: false, depthTest: false, transparent: true }));
    this.crossMarker.scale.set(0.035, 0.035, 1);
    this.crossMarker.visible = false;
    this.scene.add(this.crossMarker);
    this.crossLabel = this.label('', 'label-cross');
    this.crossLabel.style.display = 'none';
  }

  /**
   * Shows the dust stream of a meteor shower: particles spread around the parent's whole orbit
   * (old dust has had time to spread out), brightest near where Earth crosses it.
   * el: parent's orbit; crossing: from showers.streamCrossings (pos in ecliptic AU); width: the
   * stream's spread as a fraction of the distance from the Sun. Pass null to hide.
   */
  setStream(el, crossing, labelText, width = 0.02) {
    const show = Boolean(el && crossing);
    this.stream.visible = show;
    this.crossMarker.visible = show;
    this.crossing = show ? toThree(crossing.pos) : null;
    this.crossLabel.textContent = labelText ?? '';
    if (!show) return;
    this.crossMarker.position.copy(this.crossing);
    const axes = orbitAxes(el);
    const { points } = orbitPoints(el, { n: 4000, maxR: 40, axes });
    const pos = this.stream.geometry.attributes.position, col = this.stream.geometry.attributes.color;
    let seed = 11;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
    const tint = new THREE.Color('#ffc98a');
    for (let k = 0; k < pos.count; k++) {
      // Sample along the orbit, weighted toward the stretch near the crossing.
      const nearX = k % 3 === 0;
      let idx = Math.floor(rnd() * points.length);
      if (nearX) {
        let bi = 0, bd = Infinity;
        for (let j = 0; j < points.length; j += 8) {
          const q = points[j];
          const d = (q[0] - crossing.pos[0]) ** 2 + (q[1] - crossing.pos[1]) ** 2 + (q[2] - crossing.pos[2]) ** 2;
          if (d < bd) { bd = d; bi = j; }
        }
        idx = Math.max(0, Math.min(points.length - 1, bi + Math.round(gauss() * 60)));
      }
      const p = points[idx];
      const r = Math.hypot(p[0], p[1], p[2]);
      const w = width * r;
      const v = toThree([p[0] + gauss() * w, p[1] + gauss() * w, p[2] + gauss() * w * 0.5]);
      pos.setXYZ(k, v.x, v.y, v.z);
      const d = v.distanceTo(this.crossing);
      const b = 0.18 + 0.7 * Math.exp(-d * 3);
      col.setXYZ(k, tint.r * b, tint.g * b, tint.b * b);
    }
    pos.needsUpdate = true;
    col.needsUpdate = true;
  }

  /** Camera presets. */
  setView(name, selectedPos) {
    this.follow = name === 'follow';
    const t = this.controls.target;
    if (name === 'inner') { t.set(0, 0, 0); this.camera.position.set(0.6, 2.6, 3.8); }
    if (name === 'outer') { t.set(0, 0, 0); this.camera.position.set(8, 30, 48); }
    if (name === 'above') { t.set(0, 0, 0); this.camera.position.set(0, 7, 0.001); }
    if (name === 'stream' && this.crossing) {
      // Look along Earth's orbit at the crossing, from a little above and outside.
      const p = this.crossing;
      const out = p.clone().normalize();
      t.copy(p);
      this.camera.position.copy(p).addScaledVector(out, 0.55).add(new THREE.Vector3(0, 0.35, 0));
    }
    if (name === 'follow' && selectedPos) {
      const p = toThree(selectedPos);
      const d = Math.max(0.25, Math.min(3, p.length() * 0.6));
      t.copy(p);
      this.camera.position.copy(p).add(new THREE.Vector3(0.35 * d, 0.45 * d, 0.8 * d));
    }
    this.controls.update();
  }

  /** Draws the scene at Unix ms. Returns the state of every comet (from sky.cometAt). */
  update(ms, selectedId) {
    const earth = planetPos('Earth', ms);
    for (const p of this.planets) p.pos = p.body === 'Earth' ? earth : planetPos(p.body, ms);
    for (const p of this.planets) p.dot.position.copy(toThree(p.pos));

    const states = {};
    for (const v of this.cometViews) {
      const st = cometAt(v.comet, ms, earth);
      states[v.comet.id] = st;
      v.state = st;
      if (st.el.epoch !== v.epoch) { this.rebuildOrbit(v, st.el); v.epoch = st.el.epoch; }
      const sel = v.comet.id === selectedId;
      v.orbit.material.opacity = sel ? 0.95 : 0.1;
      const P = toThree(st.pos);
      v.head.position.copy(P);
      v.nucleus.position.copy(P);
      v.nucleus.material.color.set(sel ? '#ffffff' : '#9fb4d8');
      const act = v.comet.kind === 'asteroid' ? { fade: 0, length: 0 } : activity(v.comet, st.r);
      const s = 0.012 + 0.05 * Math.min(1, act.length * 1.5) * act.fade;
      v.head.scale.set(s, s, 1);
      v.head.visible = act.fade > 0;
      v.tail.update(st.pos, st.vel, act);
      v.active = act.fade > 0;
    }

    const sel = states[selectedId];
    if (this.follow && sel) {
      // Keep the camera's offset from the comet as the comet moves.
      const p = toThree(sel.pos);
      const delta = p.clone().sub(this.controls.target);
      this.controls.target.add(delta);
      this.camera.position.add(delta);
    }
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    this.placeLabels(selectedId);
    return states;
  }

  placeLabels(selectedId) {
    const w = this.container.clientWidth, h = this.container.clientHeight;
    const camDist = this.camera.position.distanceTo(this.controls.target);
    const put = (el, v3, show = true, dx = 8, dy = -8) => {
      const p = v3.clone().project(this.camera);
      const visible = show && p.z < 1 && Math.abs(p.x) < 1.05 && Math.abs(p.y) < 1.05;
      el.style.display = visible ? '' : 'none';
      if (visible) el.style.transform = `translate(${((p.x + 1) / 2) * w + dx}px, ${((1 - p.y) / 2) * h + dy}px)`;
    };
    put(this.sunLabel, new THREE.Vector3(0, 0, 0));
    if (this.crossing) put(this.crossLabel, this.crossing, true, 14, 10); else this.crossLabel.style.display = 'none';
    for (const r of this.rings) put(r.el, new THREE.Vector3(r.r * Math.SQRT1_2, 0, r.r * Math.SQRT1_2), r.r < camDist * 1.5 && r.r > camDist * 0.04, 2, 2);
    for (const p of this.planets) {
      const outer = ['Jupiter', 'Saturn', 'Uranus', 'Neptune'].includes(p.body);
      put(p.el, p.dot.position, outer || camDist < 25);
    }
    for (const v of this.cometViews) {
      const sel = v.comet.id === selectedId;
      v.el.classList.toggle('selected', sel);
      put(v.el, v.head.position, sel || (v.active && v.state.r < camDist * 1.2));
    }
  }
}

/** "C/2020 F3 (NEOWISE)" → "NEOWISE", "1P/Halley" → "Halley". */
export function shortName(name) {
  const paren = /\(([^)]+)\)/.exec(name);
  if (paren) return paren[1];
  const slash = name.indexOf('/');
  return slash >= 0 ? name.slice(slash + 1) : name;
}

export { msToJD };
