import * as THREE from 'three';
import { HALF } from './geo.js';
import { run } from './pool.js';
import { BLD_VS, BLD_FS } from './shaders.js';
import { ROOT } from './i18n.js';

const TS = 2560;
export class Buildings {
  constructor(scene, uniforms, terrain, list, q) { this.scene = scene; this.u = uniforms; this.t = terrain; this.has = new Set(list); this.q = q; this.m = new Map(); this.busy = 0; this.tick = 0; }
  update(cam, fr) {
    this.tick++; const R = this.q.bldDist, on = R > 0 && cam.y - this.t.heightAt(cam.x, cam.z) < R; const want = [];
    if (on) { const cx = Math.floor((cam.x + HALF) / TS), cy = Math.floor((cam.z + HALF) / TS), r = Math.ceil(R / TS);
      for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) { if (!this.has.has(y * 128 + x + 32)) continue; const ox = -HALF + x * TS, oz = -HALF + y * TS, d = Math.hypot(Math.max(ox - cam.x, 0, cam.x - ox - TS), Math.max(oz - cam.z, 0, cam.z - oz - TS)); if (d < R) want.push([d, x, y]); } want.sort((a, b) => a[0] - b[0]); }
    for (const o of this.m.values()) if (o.mesh) o.mesh.visible = false;
    for (const [, x, y] of want) {
      const k = y * 128 + x; let o = this.m.get(k); if (!o) { if (this.busy >= 2) continue; o = { x, y }; this.m.set(k, o); this.load(o); } o.used = this.tick;
      if (o.mesh) { const t = this.t.ready(5, x >> 1, y >> 1) || this.t.ready(4, x >> 2, y >> 2); if (t) { o.born ??= performance.now(); o.mesh.material.uniforms.uBorn.value = Math.min(1, (performance.now() - o.born) / 450); o.mesh.material.uniforms.uI.value = t.I; o.mesh.material.uniforms.uITile.value.set(t.ox, t.oz, 1 / t.size, 0); o.mesh.visible = fr.intersectsBox(o.box); } }
    }
    if (this.tick % 90 === 0 && this.m.size > this.q.bldCache) { const L = [...this.m.entries()].filter((e) => e[1].mesh && e[1].used < this.tick - 60).sort((a, b) => a[1].used - b[1].used); for (const [k, o] of L.slice(0, this.m.size - this.q.bldCache)) { this.scene.remove(o.mesh); o.mesh.geometry.dispose(); o.mesh.material.dispose(); this.m.delete(k); } }
  }
  async load(o) {
    this.busy++;
    try {
      const r = await run('bld', { url: ROOT + `data/bld/${o.x}_${o.y}.bin` }), g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(r.pos, 3)); g.setAttribute('aAtt', new THREE.BufferAttribute(r.att, 4, true)); g.setAttribute('aCol', new THREE.BufferAttribute(r.col, 1)); g.setIndex(new THREE.BufferAttribute(r.idx, 1));
      const ox = -HALF + o.x * TS, oz = -HALF + o.y * TS; o.box = new THREE.Box3(new THREE.Vector3(ox - 50, r.z0 - 40, oz - 50), new THREE.Vector3(ox + TS + 50, r.z0 + 400, oz + TS + 50));
      const m = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: BLD_VS, fragmentShader: BLD_FS, side: THREE.DoubleSide, uniforms: { ...this.u, uOrg: { value: new THREE.Vector3(ox, r.z0, oz) }, uNear: { value: this.q.bldDist }, uBorn: { value: 0 }, uI: { value: null }, uITile: { value: new THREE.Vector4() } } });
      o.mesh = new THREE.Mesh(g, m); o.mesh.frustumCulled = false; o.mesh.visible = false; this.scene.add(o.mesh);
    } catch { setTimeout(() => this.m.delete(o.y * 128 + o.x), 3000); }
    this.busy--;
  }
}
