import * as THREE from 'three';
import { clamp, lerp, smooth, inside, BOX, R_EARTH } from './geo.js';

const V = () => new THREE.Vector3();
// Навигация как в Google Earth: хватаем точку на земле, колесо приближает к курсору, правая кнопка — наклон и поворот.
export class Controls {
  constructor(cam, el, ground) {
    this.cam = cam; this.el = el; this.ground = ground; this.p = { x: 0, y: 900, z: 0, d: 9000, az: 0, tilt: 0.9 }; this.g = { ...this.p }; this.ptr = new Map(); this.vel = [0, 0]; this.fly = null; this.min = 90; this.max = innerWidth < innerHeight ? 270000 : 210000; this.onuser = () => {}; this.onclick = () => {}; this.moved = 0; this.bind(); this.apply();
  }
  bind() {
    const el = this.el; el.style.touchAction = 'none';
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('pointerdown', (e) => { el.setPointerCapture(e.pointerId); this.ptr.set(e.pointerId, { x: e.clientX, y: e.clientY, b: e.button, mod: e.ctrlKey || e.shiftKey || e.metaKey }); this.fly = null; this.vel = [0, 0]; this.moved = 0; this.anchor(); this.start(); el.classList.add('grab'); });
    el.addEventListener('pointermove', (e) => { const q = this.ptr.get(e.pointerId); if (!q) return; const dx = e.clientX - q.x, dy = e.clientY - q.y; q.x = e.clientX; q.y = e.clientY; this.moved += Math.abs(dx) + Math.abs(dy); if (this.moved < 4) return; this.ptr.size > 1 ? this.pinch() : q.b === 2 || q.b === 1 || q.mod ? this.orbit(dx, dy) : this.pan(e.clientX, e.clientY); });
    const up = (e) => { if (!this.ptr.has(e.pointerId)) return; const q = this.ptr.get(e.pointerId); this.ptr.delete(e.pointerId); if (this.moved < 5 && q.b === 0 && !this.ptr.size && e.type === 'pointerup') this.tap(e); if (performance.now() - (this.lastPan || 0) > 60) this.vel = [0, 0]; if (this.ptr.size) { this.vel = [0, 0]; this.start(); } else el.classList.remove('grab'); };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', (e) => { e.preventDefault(); const k = e.deltaMode ? 24 : 1; if (e.ctrlKey || Math.abs(e.deltaY) >= Math.abs(e.deltaX) * 0.5) this.zoom(Math.exp(clamp(e.deltaY * k * (e.ctrlKey ? 0.009 : 0.0016), -0.6, 0.6)), e.clientX, e.clientY); }, { passive: false });
  }
  tap(e) { const n = performance.now(); if (n - (this.lastTap || 0) < 320) { clearTimeout(this.tapT); this.lastTap = 0; this.zoom(e.shiftKey ? 2.4 : 0.42, e.clientX, e.clientY); return; } this.lastTap = n; const h = this.hit(e.clientX, e.clientY); this.tapT = setTimeout(() => this.onclick(h, e.clientX, e.clientY), 330); }
  ray(cx, cy) { const r = this.el.getBoundingClientRect(), v = V().set(((cx - r.left) / r.width) * 2 - 1, 1 - ((cy - r.top) / r.height) * 2, 0.5).unproject(this.cam); return v.sub(this.cam.position).normalize(); }
  hit(cx, cy) {
    const o = this.cam.position, d = this.ray(cx, cy); let t = 0, pt = 0; const h = (t) => { const x = o.x + d.x * t, z = o.z + d.z * t, r = Math.hypot(x - o.x, z - o.z); return o.y + d.y * t - this.ground(x, z) + (r * r) / (2 * R_EARTH); };
    for (let i = 0; i < 260 && t < 900000; i++) { const g = h(t); if (g < 0) { let a = pt, b = t; for (let k = 0; k < 14; k++) { const m = (a + b) / 2; h(m) < 0 ? (b = m) : (a = m); } t = b; return V().copy(o).addScaledVector(d, t); } pt = t; t += Math.max(4, g * 0.55, t * 0.002); if (d.y > 0 && g > 5000) break; } return null;
  }
  // переносим центр вращения на землю в середине экрана, не двигая камеру
  anchor() {
    const r = this.el.getBoundingClientRect(), o = this.off || [0, 0], h = this.hit(r.left + r.width / 2 + o[0], r.top + r.height / 2 + o[1]); const p = this.p, c = this.cam.position; if (h) { const d = h.distanceTo(c); if (d < this.max && d > 5 && inside(h.x, h.z, this.room(d))) { p.x = h.x; p.y = h.y; p.z = h.z; p.d = d; p.tilt = Math.acos(clamp((c.y - h.y) / d, -0.2, 1)); } } Object.assign(this.g, p);
  }
  start() {
    const q = [...this.ptr.values()]; if (q.length === 1) { this.grab = this.hit(q[0].x, q[0].y); } else if (q.length === 2) { const [a, b] = q; this.pp = { d: Math.hypot(a.x - b.x, a.y - b.y), a: Math.atan2(b.y - a.y, b.x - a.x), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, y0: (a.y + b.y) / 2, d0: Math.hypot(a.x - b.x, a.y - b.y), a0: Math.atan2(b.y - a.y, b.x - a.x), mode: 0 }; this.grab = this.hit(this.pp.x, this.pp.y); }
  }
  shift(dx, dz) { const m = this.p.d * 1.2, l = Math.hypot(dx, dz); if (l > m) { dx *= m / l; dz *= m / l; } for (const s of [this.p, this.g]) { s.x += dx; s.z += dz; this.fence(s); } this.apply(); }
  pan(x, y) {
    if (!this.grab) return; this.onuser('pan'); const d = this.ray(x, y), o = this.cam.position; if (d.y > -0.02) return; const t = (this.grab.y - o.y) / d.y; if (t < 0) return; const dx = this.grab.x - o.x - d.x * t, dz = this.grab.z - o.z - d.z * t; this.shift(dx, dz);
    const n = performance.now(), dt = Math.max(8, n - (this.lastPan || n - 16)); this.lastPan = n; const k = 0.35; this.vel = [lerp(this.vel[0], (dx / dt) * 1000, k), lerp(this.vel[1], (dz / dt) * 1000, k)];
  }
  orbit(dx, dy) { this.onuser('orbit'); this.g.az -= dx * 0.0052; this.g.tilt = clamp(this.g.tilt - dy * 0.0042, 0.0, 1.5); }
  zoom(f, x, y) {
    this.fly = null; this.vel = [0, 0]; this.onuser('zoom'); if (!this.zt || performance.now() - this.zt > 350) this.anchor(); this.zt = performance.now(); const nd = clamp(this.g.d * f, this.min, this.max), k = nd / this.g.d; const h = x === undefined || this.follow ? null : this.hit(x, y); this.g.d = nd;
    if (h && h.distanceTo(this.cam.position) < this.p.d * 6) { this.g.x += (h.x - this.g.x) * (1 - k); this.g.z += (h.z - this.g.z) * (1 - k); } this.fence(this.g); this.g.y = this.ground(this.g.x, this.g.z);
  }
  pinch() {
    const [a, b] = [...this.ptr.values()], P = this.pp; if (!P) return this.start(); const d = Math.hypot(a.x - b.x, a.y - b.y), an = Math.atan2(b.y - a.y, b.x - a.x), x = (a.x + b.x) / 2, y = (a.y + b.y) / 2;
    if (!P.mode) { const da = Math.abs(Math.atan2(Math.sin(an - P.a0), Math.cos(an - P.a0))); if (Math.abs(d - P.d0) > 14 || da > 0.12) P.mode = 1; else if (Math.abs(y - P.y0) > 12) P.mode = 2; }
    this.onuser('orbit'); if (P.mode === 2) { this.g.tilt = clamp(this.g.tilt - (y - P.y) * 0.006, 0, 1.5); this.p.tilt = this.g.tilt; } else if (P.mode === 1) { this.g.d = this.p.d = clamp(this.p.d * (P.d / d), this.min, this.max); const r = Math.atan2(Math.sin(an - P.a), Math.cos(an - P.a)); this.g.az = this.p.az = this.p.az - r; this.apply(); if (!this.follow) this.pan(x, y); this.vel = [0, 0]; }
    P.d = d; P.a = an; P.x = x; P.y = y;
  }
  to(o, dur = 1.8) { this.vel = [0, 0]; const a = { ...this.p }, b = { ...this.p, ...o }; this.fence(b); if (o.y === undefined) b.y = this.ground(b.x, b.z); let da = b.az - a.az; da = Math.atan2(Math.sin(da), Math.cos(da)); b.az = a.az + da; const L = Math.hypot(b.x - a.x, b.z - a.z); this.fly = { a, b, t: 0, dur: dur + Math.min(2.2, L / 45000), hop: Math.max(0, Math.log((L * 0.75) / Math.max(a.d, b.d))) }; }
  // За карту улететь нельзя: точка обзора держится внутри, с высотой ближе к середине, а сама камера не выходит за край
  room(d) { return lerp(4000, 45000, smooth(25000, 150000, d)); }
  fence(o) { o.d = clamp(o.d, this.min, this.max); const m = this.room(o.d); o.x = clamp(o.x, BOX.x0 + m, BOX.x1 - m); o.z = clamp(o.z, BOX.z0 + m, BOX.z1 - m); }
  lean(o) { const E = 1500, a = Math.sin(o.az) * o.d, b = Math.cos(o.az) * o.d, m = Math.min((a > 0 ? BOX.x1 - E - o.x : o.x - BOX.x0 - E) / Math.max(Math.abs(a), 1), (b > 0 ? BOX.z1 - E - o.z : o.z - BOX.z0 - E) / Math.max(Math.abs(b), 1)); if (Math.sin(o.tilt) > m) o.tilt = Math.asin(clamp(m, 0, 1)); }
  update(dt) {
    const p = this.p, g = this.g; this.fence(g);
    if (this.fly) { const f = this.fly; f.t = Math.min(1, f.t + dt / f.dur); const k = f.t < 0.5 ? 4 * f.t ** 3 : 1 - (-2 * f.t + 2) ** 3 / 2; for (const q of ['x', 'y', 'z', 'az', 'tilt']) p[q] = lerp(f.a[q], f.b[q], k); p.d = Math.exp(lerp(Math.log(f.a.d), Math.log(f.b.d), k) + f.hop * Math.sin(Math.PI * k)); if (f.t > 0.9) p.y = lerp(p.y, this.ground(p.x, p.z), 0.1); Object.assign(g, p); if (f.t >= 1) this.fly = null; }
    else {
      if (!this.ptr.size && (Math.abs(this.vel[0]) + Math.abs(this.vel[1])) > p.d * 0.004) { const e = Math.exp(-dt * 4.2); this.shift(this.vel[0] * dt, this.vel[1] * dt); this.vel[0] *= e; this.vel[1] *= e; }
      const k = 1 - Math.exp(-dt * 11), d = p.d * (g.d / p.d) ** k, m = Math.abs(g.d / p.d - 1) < 1e-3 ? k : (d - p.d) / (g.d - p.d); // точка обзора идёт вровень с высотой: место под курсором не уплывает
      for (const q of ['x', 'y', 'z']) p[q] += (g[q] - p[q]) * m; for (const q of ['az', 'tilt']) p[q] += (g[q] - p[q]) * k; p.d = d;
    } this.apply();
  }
  apply() {
    const p = this.p, c = this.cam; this.fence(p); this.lean(p); const s = Math.sin(p.tilt), y = Math.cos(p.tilt); c.position.set(p.x + Math.sin(p.az) * s * p.d, p.y + y * p.d, p.z + Math.cos(p.az) * s * p.d); const h = this.ground(c.position.x, c.position.z) + Math.max(8, p.d * 0.012); if (c.position.y < h) c.position.y = h;
    c.up.set(-Math.sin(p.az) * y, s, -Math.cos(p.az) * y); if (s > 0.05) c.up.set(0, 1, 0); c.lookAt(p.x, p.y, p.z);
    const alt = Math.max(c.position.y - this.ground(c.position.x, c.position.z), 8); c.near = clamp(alt * 0.12, 1.5, 12000); c.far = Math.sqrt(2 * R_EARTH * Math.max(c.position.y, 100)) + 400000; c.updateProjectionMatrix(); c.updateMatrixWorld(); c.matrixWorldInverse.copy(c.matrixWorld).invert();
  }
}
