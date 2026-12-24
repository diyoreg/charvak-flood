import * as THREE from 'three';
import { HALF, clamp } from './geo.js';
import { run } from './pool.js';
import { FAR_VS, FAR_FS } from './shaders.js';
import { ROOT } from './i18n.js';

const NA = 1024, NB = 512, SA = 655360, SB = 3276800;
// Земля вокруг карты до самого горизонта: грубый рельеф и плавные цвета. Одна сетка, шаг растёт к краям.
export class Far {
  constructor(scene, uniforms, q) {
    this.u = uniforms; this.k = 0; const n = q.far, m = Math.round(HALF / 2560), line = []; let s = 2560, x = HALF;
    let lo = 1, hi = 1.6; for (let i = 0; i < 40; i++) { const g = (lo + hi) / 2, sum = (s * (g ** n - 1)) / (g - 1); sum < SB / 2 - HALF - 8000 ? (lo = g) : (hi = g); }
    for (let i = -m; i <= m; i++) line.push(i * 2560); for (let i = 0; i < n; i++) { x += s; s *= lo; line.push(x); line.unshift(-x); }
    const w = line.length, v = new Float32Array(w * w * 3), ix = [], inside = (i) => Math.abs(line[i]) < HALF - 1;
    for (let j = 0, k = 0; j < w; j++) for (let i = 0; i < w; i++) { v[k++] = line[i]; v[k++] = inside(i) && inside(j) ? 1 : 0; v[k++] = line[j]; }
    // внутри карты остаётся один ряд ячеек, утопленный под землю: закрывает щель на стыке
    for (let j = 0; j < w - 1; j++) for (let i = 0; i < w - 1; i++) { const mx = Math.abs(line[i] + line[i + 1]) / 2, mz = Math.abs(line[j] + line[j + 1]) / 2; if (Math.max(mx, mz) < HALF - 2560) continue; const a = j * w + i, b = a + 1, c = a + w, d = c + 1; ix.push(a, c, b, b, c, d); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(v, 3)); g.setIndex(ix);
    this.mesh = new THREE.Mesh(g, new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: FAR_VS, fragmentShader: FAR_FS, uniforms })); this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 1e8; scene.add(this.mesh);
  }
  async load() {
    const get = async (n, size, step, N) => { const [h, img] = await Promise.all([run('far', { url: ROOT + `data/far/${n}.bin`, n: N, step, cell: size / N }), run('img', { url: ROOT + `data/far/${n}.webp` })]); return [h, img.bmp]; };
    const [[a, ca], [b, cb]] = await Promise.all([get('a', SA, 4, NA), get('b', SB, 8, NB)]);
    const H = (d, N) => { const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; }, C = (b) => { const t = new THREE.Texture(b); t.flipY = false; t.generateMipmaps = false; t.minFilter = t.magFilter = THREE.LinearFilter; t.colorSpace = THREE.NoColorSpace; t.needsUpdate = true; return t; };
    this.u.uFHa.value = H(a.tex, NA); this.u.uFHb.value = H(b.tex, NB); this.u.uFCa.value = C(ca); this.u.uFCb.value = C(cb); this.a = a.h; this.b = b.h; this.mesh.visible = true;
  }
  heightAt(x, z) {
    if (!this.a) return 500; const near = Math.max(Math.abs(x), Math.abs(z)) < SA * 0.47, S = near ? SA : SB, N = near ? NA : NB, h = near ? this.a : this.b, q = near ? 4 : 8, u = clamp((x / S + 0.5) * N - 0.5, 0, N - 1.001), v = clamp((z / S + 0.5) * N - 0.5, 0, N - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * N + i;
    return ((h[k] * (1 - a) + h[k + 1] * a) * (1 - b) + (h[k + N] * (1 - a) + h[k + N + 1] * a) * b) * q;
  }
  // проявляется плавно, без скачка
  update(dt) { if (this.a && this.k < 1) { this.k = Math.min(1, this.k + dt / 0.9); this.u.uFarK.value = this.k * this.k * (3 - 2 * this.k); } }
}
