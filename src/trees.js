import * as THREE from 'three';
import { HALF } from './geo.js';
import { COMMON, WATER } from './shaders.js';

const CH = 640, STEP = 11.5;
// Деревья: расставлены там, где на снимке зелень. Цвет берут с того же снимка, исчезают под глубоким потоком.
export class Trees {
  constructor(scene, U, terrain, q) {
    this.scene = scene; this.t = terrain; this.q = q; this.m = new Map(); this.tick = 0;
    const g = new THREE.IcosahedronGeometry(1, 0), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i), p.getY(i) * 1.12 + 0.85, p.getZ(i)); this.pos = p;
    this.mat = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: { ...U, uFar: { value: q.trees } }, vertexShader: /* glsl */`${COMMON}${WATER}
uniform mat4 viewMatrix,projectionMatrix; uniform float uFar; uniform vec2 uCurv; in vec3 position; in vec4 aP; in vec4 aC; out vec3 vN,vC,vW;
void main(){ float d=distance(aP.xz,uCam.xz); float k=1.-smoothstep(uFar*.7,uFar,d); float wl,age; vec4 fl; vec2 su=damSU(aP.xz),q=sc(aP.xz); float w=waterDepth(aP.xz,q,aP.y,su,wl,age,fl);
 vec4 pk=texture(uPeak,(q-uGridW.xy)*uGridW.zw); float over=pk.x+pk.y-aP.y; if(age>0.&&(w>2.6||(over>2.6&&uT>pk.z))) k*=1.-smoothstep(0.,20.,age); if(su.x>-30.&&su.x<uDamL+30.&&abs(su.y)<320.) k=0.;
 float s=aP.w*k; vec3 p=position*vec3(s,s*(.95+aC.a*.5),s); vec3 W=aP.xyz+p; vW=W; vN=normalize(position-vec3(0.,.85,0.)); vC=min(aC.rgb*1.06+vec3(.03,.035,.012),1.)*(.70+.45*position.y/2.); W.y-=d*d*uCurv.x+(1.-k)*3.; gl_Position=projectionMatrix*viewMatrix*vec4(W,1.); }`,
      fragmentShader: /* glsl */`${COMMON} in vec3 vN,vC,vW; out vec4 o; void main(){ vec3 c=vC*vC; float l=max(dot(normalize(vN),uSun),0.); o=vec4(finish(haze(c*(vec3(1.12,1.05,.92)*l*1.25+vec3(.22,.27,.30)),vW)),1.); }` });
  }
  build(k, cx, cz) {
    const ox = -HALF + cx * CH, oz = -HALF + cz * CH, t = this.t.ready(5, cx >> 3, cz >> 3); if (!t || t.l !== 5 || !t.green) return null;
    const P = [], C = [], n = Math.floor(CH / STEP); let s = (cx * 73856093) ^ (cz * 19349663); const r = () => ((s = (Math.imul(s, 1103515245) + 12345) | 0) >>> 8) / 16777216;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = ox + (i + r()) * STEP, z = oz + (j + r()) * STEP, a = r(), b = r(), px = Math.min(511, ((x - t.ox) / t.size) * 512 | 0), pz = Math.min(511, ((z - t.oz) / t.size) * 512 | 0), g = t.green, o = (pz * 512 + px) * 4, G = g[o + 3];
      if (G < 20 || a * 255 > G) continue; P.push(x, this.t.heightAt(x, z), z, 2.1 + b * b * 3.6); const v = 0.8 + r() * 0.35; C.push(Math.min(255, g[o] * v), Math.min(255, g[o + 1] * v), Math.min(255, g[o + 2] * v), b * 255);
    }
    if (!P.length) return { n: 0 }; const G = new THREE.InstancedBufferGeometry(); G.setAttribute('position', this.pos); G.setAttribute('aP', new THREE.InstancedBufferAttribute(new Float32Array(P), 4)); G.setAttribute('aC', new THREE.InstancedBufferAttribute(new Uint8Array(C), 4, true)); G.instanceCount = P.length / 4;
    const m = new THREE.Mesh(G, this.mat); m.frustumCulled = false; this.scene.add(m); const y = P[1]; return { mesh: m, n: P.length / 4, box: new THREE.Box3(new THREE.Vector3(ox, y - 260, oz), new THREE.Vector3(ox + CH, y + 260, oz + CH)) };
  }
  update(cam, fr) {
    this.tick++; const R = this.q.trees, on = R > 0 && cam.y - this.t.heightAt(cam.x, cam.z) < R; for (const o of this.m.values()) if (o.mesh) o.mesh.visible = false; if (!on) return;
    const cx = Math.floor((cam.x + HALF) / CH), cz = Math.floor((cam.z + HALF) / CH), r = Math.ceil(R / CH), L = [];
    for (let z = cz - r; z <= cz + r; z++) for (let x = cx - r; x <= cx + r; x++) { const ox = -HALF + x * CH, oz = -HALF + z * CH, d = Math.hypot(Math.max(ox - cam.x, 0, cam.x - ox - CH), Math.max(oz - cam.z, 0, cam.z - oz - CH)); if (d < R) L.push([d, x, z]); } L.sort((a, b) => a[0] - b[0]); let b = 0;
    for (const [, x, z] of L) { const k = z * 256 + x; let o = this.m.get(k); if (!o && b < 2) { o = this.build(k, x, z); if (o) { b++; this.m.set(k, o); } } if (o?.mesh) { o.mesh.visible = fr.intersectsBox(o.box); o.used = this.tick; } }
    if (this.tick % 120 === 0 && this.m.size > 420) for (const [k, o] of this.m) if (!(o.used > this.tick - 200)) { if (o.mesh) { this.scene.remove(o.mesh); o.mesh.geometry.dispose(); } this.m.delete(k); }
  }
}
