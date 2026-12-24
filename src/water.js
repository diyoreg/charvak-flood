import * as THREE from 'three';
import { water as W } from './pool.js';
import { CX, CY, clamp } from './geo.js';
import { data } from './data.js';

const half = THREE.DataUtils.fromHalfFloat;
// Кадры расчёта подгружаются по мере надобности: два соседних лежат в видеопамяти, между ними — интерполяция.
export class Water {
  constructor(meta, u, q) {
    this.m = meta; this.u = u; this.times = meta.times; this.end = meta.times.at(-1); this.slot = [-1, -1]; this.cache = new Map(); this.q = q; this.loading = new Set();
    const mk = () => { const t = new THREE.DataTexture(new Uint16Array(meta.ns * meta.nc * 2), meta.ns, meta.nc, THREE.RGFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; return t; };
    this.A = mk(); this.B = mk(); u.uWA.value = this.A; u.uWB.value = this.B;
    const c = Math.cos(meta.ang), s = Math.sin(meta.ang); u.uAxis.value.set(c, s, meta.O[0] - CX, CY - meta.O[1]);
    const g = meta.cell, a = meta.a, b = meta.b, e = 1.01 * g; u.uSplit.value = meta.split;
    // начало каждого блока в метрах атласа; у блока Б строки и столбцы переставлены
    u.uGridW.value.set(a.s, a.c, 1 / (meta.ns * g), 1 / (meta.nc * g)); u.uLimA.value.set(0, e, a.ns * g, a.nc * g - e); u.uGridB.value.set(b.c, b.s - b.row * g, 0, 0); u.uLimB.value.set(0, b.row * g + e, b.nc * g, (b.row + b.ns) * g);
    const D = meta.dam, dx = D.b[0] - D.a[0], dy = D.b[1] - D.a[1], L = Math.hypot(dx, dy); u.uDamA.value.set(D.a[0] - CX, CY - D.a[1]); u.uDamT.value.set(dx / L, -dy / L); u.uDamN.value.set(dy / L, dx / L); u.uDamL.value = L; u.uCrest.value = D.crest; u.uS0.value = meta.breach.s0;
    this.Qm = Math.max(...meta.Q);
  }
  async init() {
    const m = this.m, r = await W.call('water', { url: data('water/'), meta: m, keep: this.q.chunks });
    const t = new THREE.DataTexture(r.arr, m.ans, m.anc, THREE.RedFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; this.u.uArr.value = t; this.arr = r.raw;
    const f = new THREE.DataTexture(r.flow, m.ns, m.nc, THREE.RGBAFormat, THREE.UnsignedByteType); f.minFilter = f.magFilter = THREE.LinearFilter; f.needsUpdate = true; this.u.uFlow.value = f; this.flow = r.flow;
    const k = new THREE.DataTexture(r.peak, m.ns, m.nc, THREE.RGBAFormat, THREE.HalfFloatType); k.minFilter = k.magFilter = THREE.LinearFilter; k.needsUpdate = true; this.u.uPeak.value = k;
    await Promise.all([this.fetch(0), this.fetch(1)]); this.set(0);
  }
  fetch(f) {
    if (this.cache.has(f)) return Promise.resolve(this.cache.get(f)); if (this.loading.has(f)) return null; this.loading.add(f);
    return W.call('frame', { f }).then((a) => { this.cache.set(f, a); while (this.cache.size > 6) { const far = [...this.cache.keys()].filter((k) => !this.slot.includes(k)).sort((x, y) => Math.abs(y - this.want) - Math.abs(x - this.want))[0]; if (far === undefined) break; this.cache.delete(far); } return a; }).finally(() => this.loading.delete(f));
  }
  index(t) { let a = 0, b = this.times.length - 2; while (a < b) { const m = (a + b + 1) >> 1; this.times[m] <= t ? (a = m) : (b = m - 1); } return a; }
  at(series, t) { const i = this.index(t), k = clamp((t - this.times[i]) / (this.times[i + 1] - this.times[i]), 0, 1); return series[i] + (series[i + 1] - series[i]) * k; }
  // true — нужный кадр уже на экране
  set(t, dir = 1) {
    const i = this.index(t); this.want = i; let ok = true;
    for (const f of [i, i + 1]) if (!this.slot.includes(f)) { const a = this.cache.get(f); if (!a) { this.fetch(f)?.catch(() => {}); ok = false; } }
    if (this.loading.size < 3) for (const n of [i + 2 * dir, i + 3 * dir]) if (n >= 0 && n < this.times.length && !this.cache.has(n)) { this.fetch(n)?.catch(() => {}); break; }
    const nextC = Math.floor(i / this.m.chunk) + 1; if (this.warmed !== nextC && nextC * this.m.chunk < this.times.length) { this.warmed = nextC; W.call('warm', { c: nextC }).catch(() => {}); }
    if (ok) {
      for (const f of [i, i + 1]) if (!this.slot.includes(f)) { const s = this.slot[0] === i || this.slot[0] === i + 1 ? 1 : 0, tx = s ? this.B : this.A; tx.image.data = this.cache.get(f); tx.needsUpdate = true; this.slot[s] = f; }
      const k = clamp((t - this.times[i]) / (this.times[i + 1] - this.times[i]), 0, 1); this.u.uMix.value = this.slot[0] === i ? k : 1 - k; this.u.uRamp.value = Math.max(16, (this.times[i + 1] - this.times[i]) / 6); this.shown = t; this.breach(t); this.u.uT.value = t / 6;
      this.u.uLakeFlow.value = clamp(this.at(this.m.Q, t) / this.Qm * 1.15, 0, 1);
    } return ok;
  }
  breach(t) { const b = this.m.breach, p = 0.5 * (1 - Math.cos(Math.PI * Math.min(1, t / b.tf))); this.u.uZb.value = t < 1 ? 2000 : b.zStart + (b.zEnd - b.zStart) * p; this.u.uWb.value = b.wStart + (b.wEnd - b.wStart) * p; }
  dam(x, z, g) { const u = this.u, dx = x - u.uDamA.value.x, dz = z - u.uDamA.value.y, s = dx * u.uDamT.value.x + dz * u.uDamT.value.y, n = dx * u.uDamN.value.x + dz * u.uDamN.value.y; if (s < -60 || s > u.uDamL.value + 60 || Math.abs(n) > 340) return g; return Math.max(g, Math.min(u.uCrest.value - Math.max(0, Math.abs(n) - 6) / 2, u.uZb.value + Math.max(0, Math.abs(s - u.uS0.value) - u.uWb.value / 2) / 0.7)); }
  // замер в точке: глубина сейчас, скорость, время прихода
  cell(s, c) { const m = this.m, b = s < m.split, k = b ? m.b : m.a, i = Math.floor(((b ? c - k.c : s - k.s)) / m.cell), j = Math.floor((b ? s - k.s : c - k.c) / m.cell); return i < 0 || j < 0 || i >= (b ? k.nc : k.ns) || j >= (b ? k.ns : k.nc) ? null : [b ? c - k.c : s - k.s, (b ? s - k.s + k.row * m.cell : c - k.c)]; }
  probe(x, z, g) {
    const m = this.m, a = this.u.uAxis.value, dx = x - a.z, dn = a.w - z, s = dx * a.x + dn * a.y, c = -dx * a.y + dn * a.x, at = this.cell(s, c); if (!at) return null; const i = Math.floor(at[0] / m.cell), j = Math.floor(at[1] / m.cell);
    const k = (j * m.ns + i), v = (d) => half(d[k * 2]) + half(d[k * 2 + 1]), A = v(this.A.image.data), B = v(this.B.image.data), mx = this.u.uMix.value, wl = A + (B - A) * mx, ai = Math.min(m.ans - 1, Math.floor(at[0] / m.acell)), aj = Math.min(m.anc - 1, Math.floor(at[1] / m.acell)), arr = this.arr[aj * m.ans + ai];
    const init = this.flow[k * 4 + 3] > 90, on = init || this.shown / 6 >= arr, d = on ? Math.max(0, wl - g) : 0, V = (this.flow[k * 4 + 2] / 255) * 4 * d ** 0.667 * (init && this.lakeSide(x, z) ? this.u.uLakeFlow.value : 1); return { depth: d, speed: V, arrival: arr >= 30000 ? null : arr * 6, init, level: wl };
  }
  // наибольшая глубина за весь расчёт
  peak(x, z, g) { const m = this.m, a = this.u.uAxis.value, dx = x - a.z, dn = a.w - z, at = this.cell(dx * a.x + dn * a.y, -dx * a.y + dn * a.x), P = this.u.uPeak.value.image.data; if (!at) return 0; const k = (Math.floor(at[1] / m.cell) * m.ns + Math.floor(at[0] / m.cell)) * 4; return Math.max(0, half(P[k]) + half(P[k + 1]) - g); }
  lakeSide(x, z) { const u = this.u; return (x - u.uDamA.value.x) * u.uDamN.value.x + (z - u.uDamA.value.y) * u.uDamN.value.y < 0; }
}
