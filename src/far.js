import * as THREE from 'three';
import { HALF, WEST, clamp } from './geo.js';
import { run } from './pool.js';
import { FAR_VS, FAR_FS } from './shaders.js';
import { ROOT } from './i18n.js';

const NA = 1024, NB = 512, SA = 655360, SB = 3276800;
// Земля вокруг карты до самого горизонта: грубый рельеф и плавные цвета. Одна сетка, шаг растёт к краям.
export class Far {
  constructor(scene, uniforms, q) {
    this.u = uniforms; const n = q.far, S = 2560;
    // шаг растёт от края карты к горизонту
    const out = (from) => { let lo = 1, hi = 1.6; for (let i = 0; i < 40; i++) { const g = (lo + hi) / 2; (S * (g ** n - 1)) / (g - 1) < SB / 2 - from - 8000 ? (lo = g) : (hi = g); } const r = []; let s = S, x = from; for (let i = 0; i < n; i++) { x += s; s *= lo; r.push(x); } return r; };
    const line = (a, b) => [...out(-a).map((x) => -x).reverse(), ...Array.from({ length: Math.round((b - a) / S) + 1 }, (_, i) => a + i * S), ...out(b)];
    const X = line(WEST, HALF), Z = line(-HALF, HALF), w = X.length, H = Z.length, v = new Float32Array(w * H * 3), ix = [], inX = (x, m) => x > WEST + m && x < HALF - m, inZ = (z, m) => Math.abs(z) < HALF - m;
    for (let j = 0, k = 0; j < H; j++) for (let i = 0; i < w; i++) { v[k++] = X[i]; v[k++] = inX(X[i], 1) && inZ(Z[j], 1) ? 1 : 0; v[k++] = Z[j]; }
    // внутри карты остаётся один ряд ячеек, утопленный под землю: закрывает щель на стыке
    for (let j = 0; j < H - 1; j++) for (let i = 0; i < w - 1; i++) { if (inX((X[i] + X[i + 1]) / 2, S) && inZ((Z[j] + Z[j + 1]) / 2, S)) continue; const a = j * w + i, b = a + 1, c = a + w, d = c + 1; ix.push(a, c, b, b, c, d); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(v, 3)); g.setIndex(ix);
    this.mesh = new THREE.Mesh(g, new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: FAR_VS, fragmentShader: FAR_FS, uniforms })); this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 1e8; scene.add(this.mesh);
    // Заплатки на западную часть карты: у неё нет общего тайла нулевого уровня, и пока её тайлы в пути, на их месте лежит грубая земля
    this.plugs = [0, 1].map((k) => {
      const p = [], t = [], C = 32; for (let j = 0; j <= C; j++) for (let i = 0; i <= C; i++) p.push(WEST + i * S, 0.1, -HALF + k * HALF + j * S);
      for (let j = 0; j < C; j++) for (let i = 0; i < C; i++) { const a = j * (C + 1) + i, b = a + 1, c = a + C + 1; t.push(a, c, b, b, c, c + 1); }
      const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); q.setIndex(t); const m = new THREE.Mesh(q, this.mesh.material); m.frustumCulled = false; m.visible = false; m.renderOrder = 1e8; scene.add(m); return m;
    });
  }
  async get(n, size, step, N) {
    const [h, { bmp }] = await Promise.all([run('far', { url: ROOT + `data/far/${n}.bin`, n: N, step, cell: size / N }), run('img', { url: ROOT + `data/far/${n}.webp` })]);
    const H = new THREE.DataTexture(h.tex, N, N, THREE.RGBAFormat, THREE.HalfFloatType), C = new THREE.Texture(bmp); C.flipY = false; C.generateMipmaps = false; C.colorSpace = THREE.NoColorSpace;
    for (const t of [H, C]) { t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; } return { h: h.h, H, C, S: size, N, q: step };
  }
  // Два шага: лёгкая земля до горизонта приходит вместе с первым экраном, подробная вокруг карты проступает позже
  async coarse() { const b = await this.get('b', SB, 8, NB), u = this.u; u.uFHb.value = u.uFHa.value = b.H; u.uFCb.value = u.uFCa.value = b.C; this.b = b; this.rim(b); this.mesh.visible = true; }
  async fine() { const a = await this.get('a', SA, 4, NA); this.u.uFHa.value = a.H; this.u.uFCa.value = a.C; this.a = a; }
  rim(t) { this.e = t; this.u.uFHe.value = t.H; this.u.uFCe.value = t.C; this.u.uFarS.value = t.S; }
  heightAt(x, z) {
    if (!this.b) return 500; const { h, S, N, q } = Math.max(Math.abs(x), Math.abs(z)) < SA * 0.47 ? this.e : this.b, u = clamp((x / S + 0.5) * N - 0.5, 0, N - 1.001), v = clamp((z / S + 0.5) * N - 0.5, 0, N - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * N + i;
    return ((h[k] * (1 - a) + h[k + 1] * a) * (1 - b) + (h[k + N] * (1 - a) + h[k + N + 1] * a) * b) * q;
  }
  plug(k, on) { this.plugs[k].visible = on && !!this.b; }
  update(dt, now) {
    const u = this.u, up = (v) => Math.min(1, now ? 1 : v + dt / 0.9); if (this.b && u.uFarK.value < 1) u.uFarK.value = up(u.uFarK.value);
    if (this.a && u.uFarA.value < 1) { u.uFarA.value = up(u.uFarA.value); if (u.uFarA.value > 0.5 && this.e !== this.a) this.rim(this.a); }
  }
}
