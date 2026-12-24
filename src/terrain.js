import * as THREE from 'three';
import { SIZE, HALF, WEST, clamp, lerp, edgeOf } from './geo.js';
import { run } from './pool.js';
import { TERRAIN_VS, TERRAIN_FS } from './shaders.js';
import { ROOT } from './i18n.js';

const key = (l, x, y) => l * 1e6 + y * 1000 + x;

// Корни: восточный квадрат целиком и два тайла первого уровня к западу от него (x там отрицательный).
const ROOTS = [[0, 0, 0, false], [1, -1, 0, false], [1, -1, 1, false]];
const BASE = [1, 2].flatMap((l) => Array.from({ length: 2 ** l * 1.5 * 2 ** l }, (_, i) => [l, (i % (1.5 * 2 ** l)) - 2 ** (l - 1), Math.floor(i / (1.5 * 2 ** l))]));
// Дерево тайлов: данные (снимок 512 px и рельеф 257x257) отдельно от геометрии — сетка дробится глубже, чем текстуры.
export class Terrain {
  constructor(scene, uniforms, q, near, R, far) {
    this.R = R; this.far = far; this.kids = new Map(); this.done = []; this.first = true; this.now = 0; this.scene = scene; this.u = uniforms; this.q = q; this.near = new Set(near); this.data = new Map(); this.patches = new Map(); this.busy = 0; this.queue = []; this.tick = 0; this.mats = new Map();
    this.floatLinear = q.floatLinear; this.geo = this.grid(q.grid); this.box = new THREE.Box3(); this.fr = new THREE.Frustum(); this.m4 = new THREE.Matrix4();
    this.damBox = [581000 - 547920, 4580920 - 4608800];
  }
  grid(n) {
    const v = [], ix = [], w = n + 3;
    for (let j = -1; j <= n + 1; j++) for (let i = -1; i <= n + 1; i++) { const s = i < 0 || j < 0 || i > n || j > n; v.push(clamp(i, 0, n) / n, s ? 1 : 0, clamp(j, 0, n) / n); }
    for (let j = 0; j < n + 2; j++) for (let i = 0; i < n + 2; i++) { const a = j * w + i, b = a + 1, c = a + w, d = c + 1; (i + j) & 1 ? ix.push(a, c, b, b, c, d) : ix.push(a, c, d, a, d, b); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setIndex(ix); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9); return g;
  }
  maxLevel(l, x, y) { if (l < 5) return l; const k = l - 4; return this.near.has((x >> k) + 8 + 24 * (y >> k)) ? 5 : 4; }
  want(l, x, y, pri, keep) {
    const k = key(l, x, y); let t = this.data.get(k); if (!t) { t = { l, x, y, k, state: 0, used: 0, want: -1, pri, next: 0, fail: 0 }; this.data.set(k, t); this.queue.push(t); }
    t.used = this.tick; t.pri = t.want === this.tick ? Math.min(t.pri, pri) : pri; t.want = this.tick; if (keep) t.keep = true;
  }
  pump() {
    if (!this.queue.length || this.busy >= 6) return; const now = performance.now();
    this.queue = this.queue.filter((t) => { if (t.want < this.tick - 30 && !t.keep) { this.data.delete(t.k); return false; } return true; }).sort((a, b) => a.pri - b.pri);
    for (let i = 0; i < this.queue.length && this.busy < 6;) { if (this.queue[i].next > now) i++; else this.load(this.queue.splice(i, 1)[0]); }
  }
  async load(t) {
    t.state = 1; this.busy++; const f = `${t.l}/${t.x}_${t.y}`, size = SIZE / 2 ** t.l;
    try { const [d, i] = await Promise.all([run('dem', { url: ROOT + `data/dem/${f}.bin`, cell: size / 256 }), run('img', { url: ROOT + `data/img/${f}.webp`, green: t.l === 5 && this.q.trees > 0 })]); this.done.push([t, d, i]); }
    catch { t.state = 0; t.next = performance.now() + Math.min(12000, 1200 * 2 ** t.fail++); this.queue.push(t); }
    this.busy--;
  }
  // в видеопамять отправляем по одному-два тайла за кадр, чтобы телефон не дёргался
  finish() {
    for (let n = this.tick < 3 || this.first ? 6 : this.q.upload; n > 0 && this.done.length; n--) {
      const [t, d, { bmp, green }] = this.done.shift(), size = SIZE / 2 ** t.l; t.green = green;
      const tx = (img, w, fmt, type) => { const a = new THREE.DataTexture(img, w, w, fmt, type); a.minFilter = a.magFilter = THREE.LinearFilter; a.needsUpdate = true; this.R.initTexture(a); return a; };
      let hd = d.h, ty = THREE.FloatType; if (!this.floatLinear) { hd = Uint16Array.from(d.h, THREE.DataUtils.toHalfFloat); ty = THREE.HalfFloatType; }
      t.H = tx(hd, 257, THREE.RedFormat, ty); t.N = tx(d.nrm, 257, THREE.RGFormat, THREE.UnsignedByteType); t.h = d.h; t.base = d.base; t.max = d.max;
      const I = new THREE.Texture(bmp); I.flipY = false; I.generateMipmaps = true; I.minFilter = THREE.LinearMipmapLinearFilter; I.anisotropy = this.q.aniso; I.colorSpace = THREE.NoColorSpace; I.needsUpdate = true; I.onUpdate = () => { bmp.close?.(); I.onUpdate = null; }; this.R.initTexture(I); t.I = I;
      t.ox = -HALF + t.x * size; t.oz = -HALF + t.y * size; t.size = size; t.v4 = new THREE.Vector4(t.ox, t.oz, 1 / size, 0); t.state = 2; this.count2(t, 1);
    }
  }
  // сколько готовых тайлов лежит глубже каждого узла
  count2(t, n) { for (let l = t.l - 1, x = t.x >> 1, y = t.y >> 1; l >= 0; l--, x >>= 1, y >>= 1) { const k = key(l, x, y); this.kids.set(k, (this.kids.get(k) || 0) + n); } }
  exact(l, x, y) { const t = this.data.get(key(l, x, y)); if (t?.state !== 2) return null; t.used = this.tick; return t; }
  ready(l, x, y) { for (; l >= 0; l--, x >>= 1, y >>= 1) { const t = this.data.get(key(l, x, y)); if (t?.state === 2) { t.used = this.tick; return t; } } return null; }
  material(t) {
    let m = this.mats.get(t.k); if (m) return m; const p = t.par || t;
    m = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: TERRAIN_VS, fragmentShader: TERRAIN_FS(this.q.water), uniforms: { ...this.u, uH: { value: t.H }, uN: { value: t.N }, uI: { value: t.I }, uTile: { value: t.v4 }, uITile: { value: t.v4 }, uBase: { value: t.base }, uH2: { value: p.H }, uN2: { value: p.N }, uI2: { value: p.I }, uTile2: { value: p.v4 }, uBase2: { value: p.base }, uFade: { value: t.fade } } });
    this.mats.set(t.k, m); return m;
  }
  // Новый тайл проступает за треть секунды. Если на его месте уже стояли более подробные, показываем сразу: муть была бы заметнее.
  show(t) {
    if (t.fade === undefined) { t.par = t.l ? this.ready(t.l - 1, t.x >> 1, t.y >> 1) : null; t.fade = this.first || !t.par || this.kids.get(t.k) > 0 ? 1 : 0; if (t.fade === 1) t.par = null; t.born = this.now; }
    const m = this.material(t); if (t.fade < 1) { t.par.used = this.tick; t.fade = Math.min(1, (this.now - t.born) / 320); m.uniforms.uFade.value = t.fade; if (t.fade === 1) { m.uniforms.uH2.value = t.H; m.uniforms.uN2.value = t.N; m.uniforms.uI2.value = t.I; t.par = null; } } return m;
  }
  heightAt(x, z) {
    const fx = (x + HALF) / SIZE, fy = (z + HALF) / SIZE; if (x <= WEST || fy <= 0 || fx >= 1 || fy >= 1) return this.far.heightAt(x, z);
    for (let l = 5; l >= 0; l--) {
      const n = 1 << l, t = this.data.get(key(l, Math.floor(fx * n), Math.floor(fy * n))); if (t?.state !== 2) continue;
      const u = (fx * n - t.x) * 256, v = (fy * n - t.y) * 256, i = Math.min(255, u | 0), j = Math.min(255, v | 0), a = u - i, b = v - j, k = j * 257 + i, h = t.h;
      const g = t.base + (h[k] * (1 - a) + h[k + 1] * a) * (1 - b) + (h[k + 257] * (1 - a) + h[k + 258] * a) * b, e = edgeOf(x, z) * this.u.uFarK.value; return e > 0 ? lerp(g, this.far.heightAt(x, z), e) : g;
    } return this.far.heightAt(x, z);
  }
  update(cam, camPos, pxPerRad) {
    this.tick++; this.now = performance.now(); this.finish(); this.fr.setFromProjectionMatrix(this.m4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    this.want(0, 0, 0, -1e9, true); if (!this.first) for (const [l, x, y] of BASE) this.want(l, x, y, 1e8 * l, true); // грубая земля всегда под рукой: пустоты не бывает
    const vis = new Set(), K = this.q.split, st = ROOTS.slice(); let pend = 0; this.holes = 0;
    while (st.length) {
      const [l, x, y, held] = st.pop(), s = SIZE / 2 ** l, ox = -HALF + x * s, oz = -HALF + y * s, near = this.ready(Math.min(l, 5), l > 5 ? x >> (l - 5) : x, l > 5 ? y >> (l - 5) : y);
      const dx = Math.max(ox - camPos.x, 0, camPos.x - ox - s), dz = Math.max(oz - camPos.z, 0, camPos.z - oz - s), rim = ox < -138000 || oz < 8000 - HALF || Math.max(ox, oz) + s > HALF - 8000 ? 900 : 0, top = near ? near.max + 62 + rim : 4100, lo = near ? near.base - 60 - rim : 200;
      const dy = Math.max(camPos.y - top, 0), hd = Math.hypot(dx, dz), d = Math.hypot(hd, dy), drop = (hd * hd) / 12742000;
      this.box.min.set(ox, lo - drop - s * 0.05 - (hd + s) * (hd + s) / 12742000, oz); this.box.max.set(ox + s, top + 60, oz + s); if (!this.fr.intersectsBox(this.box)) continue;
      const damNear = l < 10 && Math.abs(ox + s / 2 - this.damBox[0]) < s / 2 + 700 && Math.abs(oz + s / 2 - this.damBox[1]) < s / 2 + 700, split = (h) => { for (let c = 0; c < 4; c++) st.push([l + 1, x * 2 + (c & 1), y * 2 + (c >> 1), h]); };
      if (l < 3 || (d < s * K && (l < this.q.maxPatch || (damNear && d < s * K * 0.8)))) { split(false); continue; }
      const texel = Math.max(d, 60) / pxPerRad; let dl = Math.min(l, 5); if (!held) { dl = clamp(Math.ceil(Math.log2(320 / texel) - 0.35 + this.q.bias), 0, dl); dl = Math.min(dl, l >= 5 ? this.maxLevel(l, x, y) : l); }
      const px = x >> (l - dl), py = y >> (l - dl); let t = this.exact(dl, px, py);
      if (!t) {
        const a = this.ready(dl, px, py); if (!held) { pend++; const w = this.first || !a ? dl : Math.min(dl, a.l + 2); this.want(w, px >> (dl - w), py >> (dl - w), d); }
        // нужный тайл ещё в пути: держим на экране то, что подробнее, и только потом то, что грубее
        for (let e = dl + 1; e <= Math.min(l, 5) && !t; e++) t = this.exact(e, x >> (l - e), y >> (l - e));
        if (!t && l < 5 && this.kids.get(key(l, x, y)) > 0) { split(true); continue; }
        t = t || a; if (!t) { if (this.first || x >= 0 || !this.far.b) this.holes++; continue; }
      }
      const k = l * 1e8 + y * 1e4 + x; let p = this.patches.get(k);
      if (!p) { p = new THREE.Mesh(this.geo, null); p.frustumCulled = false; p.matrixAutoUpdate = false; p.matrix.makeScale(s, 1, s).setPosition(ox, 0, oz); p.matrix.elements[0] = s; p.matrixWorldNeedsUpdate = true; this.scene.add(p); this.patches.set(k, p); }
      p.material = this.show(t); p.visible = true; p.seen = this.tick; p.renderOrder = d; vis.add(k);
    }
    for (const y of [0, 1]) this.far.plug(y, !this.ready(1, -1, y));
    for (const [k, p] of this.patches) if (!vis.has(k)) { p.visible = false; if (p.seen < this.tick - 240) { this.scene.remove(p); this.patches.delete(k); } }
    this.pending = pend + this.queue.filter((t) => !t.keep || !t.l).length + this.done.length; this.count = vis.size; this.pump();
    if (this.tick % 60 === 0) this.evict();
  }
  evict() {
    const L = [...this.data.values()].filter((t) => t.state === 2 && t.l > 2); if (L.length <= this.q.cache) return;
    L.sort((a, b) => a.used - b.used); for (const t of L.slice(0, L.length - this.q.cache)) { if (t.used > this.tick - 90) break; t.H.dispose(); t.N.dispose(); t.I.dispose(); this.mats.get(t.k)?.dispose(); this.mats.delete(t.k); this.data.delete(t.k); this.count2(t, -1); }
  }
}
