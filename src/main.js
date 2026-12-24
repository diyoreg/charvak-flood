import * as THREE from 'three';
import './style.css';
import { CX, CY, inside, clamp, lerp, toLocal, R_EARTH } from './geo.js';
import { Terrain } from './terrain.js';
import { Far } from './far.js';
import { Water } from './water.js';
import { Buildings } from './buildings.js';
import { Controls } from './controls.js';
import { SKY_VS, SKY_FS } from './shaders.js';
import { Trees } from './trees.js';
import { Spray } from './spray.js';
import { UI } from './ui.js';
import { T, PLACES, LABELS, f, num, words } from './i18n.js';
import { data } from './data.js';
import { fresh, onFresh } from './fresh.js';

const canvas = document.getElementById('gl'), js = (u, n = 0) => fetch(u, n ? { cache: 'reload' } : undefined).then((r) => { if (!r.ok) throw new Error(u); return r.json(); }).catch((e) => { fresh(); if (n > 3) throw e; return new Promise((r) => setTimeout(r, 400 * 2 ** n)).then(() => js(u, n + 1)); }), prm = new URLSearchParams(location.search);
const bar = (k, t) => { document.getElementById('load-b').style.width = k * 100 + '%'; if (t) document.getElementById('load-t').textContent = t; };

const TIERS = {
  low: { grid: 24, split: 1.45, maxPatch: 7, bias: -0.6, cache: 46, water: 0, dpr: 1, bldDist: 2300, bldCache: 8, chunks: 3, aniso: 1, trees: 0, far: 26, upload: 1 },
  mid: { grid: 32, split: 1.9, maxPatch: 8, bias: 0, cache: 90, water: 1, dpr: 1.5, bldDist: 4200, bldCache: 18, chunks: 5, aniso: 4, trees: 1500, far: 36, upload: 1 },
  high: { grid: 32, split: 2.6, maxPatch: 8, bias: 0.35, cache: 170, water: 2, dpr: 2, bldDist: 8000, bldCache: 60, chunks: 8, aniso: 8, trees: 3400, far: 48, upload: 2 },
};
function detect(gl) {
  const x = gl.getExtension('WEBGL_debug_renderer_info'), n = String(x ? gl.getParameter(x.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)), touch = matchMedia('(pointer:coarse)').matches, mem = navigator.deviceMemory || 8, cpu = navigator.hardwareConcurrency || 4;
  if (/swiftshader|llvmpipe|software|basic render/i.test(n) || mem <= 3 || cpu <= 3) return 'low'; if (touch) return mem <= 4 && !/apple/i.test(n) ? 'low' : 'mid'; if (/intel|uhd|iris|mali|adreno|vega \d\b/i.test(n)) return 'mid'; return 'high';
}

async function start() {
  const gl = canvas.getContext('webgl2', { antialias: devicePixelRatio < 1.5, powerPreference: 'high-performance', alpha: false, stencil: false });
  if (!gl) { document.getElementById('load-t').textContent = T.noGl; return; }
  const saved = prm.get('gfx') || localStorage.getItem('gfx') || 'auto', tier = TIERS[saved] ? saved : detect(gl), q = { ...TIERS[tier] };
  const R = new THREE.WebGLRenderer({ canvas, context: gl }); R.outputColorSpace = THREE.LinearSRGBColorSpace; R.autoClear = false; R.sortObjects = true; q.floatLinear = !!gl.getExtension('OES_texture_float_linear'); q.aniso = Math.min(q.aniso, R.capabilities.getMaxAnisotropy());
  const [meta, places, tiles, blds, front] = await Promise.all([js(data('water.json')), js(data('places.json')), js(data('tiles.json')), js(data('bld.json')), js(data('front.json'))]); bar(0.15); for (const p of places) [p.name, , p.full = p.name] = PLACES[p.id];
  const tl = new THREE.TextureLoader(), again = (u, n = 0) => tl.loadAsync(u).catch((e) => { if (n > 3) throw e; return new Promise((r) => setTimeout(r, 400 * 2 ** n)).then(() => fetch(u, { cache: 'reload' }).catch(() => { })).then(() => again(u, n + 1)); }), rep = (u) => again(u).then((t) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.colorSpace = THREE.NoColorSpace; t.anisotropy = q.aniso; return t; });
  const v = (value) => ({ value }), v2 = () => v(new THREE.Vector2()), v4 = () => v(new THREE.Vector4()); const az = (125 * Math.PI) / 180, el = (47 * Math.PI) / 180;
  const [waves, grain] = await Promise.all([rep(data('waves.webp')), rep(data('grain.webp'))]);
  const U = { uCam: v(new THREE.Vector3()), uSun: v(new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el))), uHaze: v(1 / 190000), uWA: v(null), uWB: v(null), uArr: v(null), uFlow: v(null), uPeak: v(null), uMix: v(0), uT: v(0), uRamp: v(20), uGridW: v4(), uGridB: v4(), uLimA: v4(), uLimB: v4(), uSplit: v(0), uAxis: v4(), uDamA: v2(), uDamT: v2(), uDamN: v2(), uDamL: v(780), uCrest: v(896), uZb: v(2000), uWb: v(0), uS0: v(300), uLakeFlow: v(0), uCurv: v(new THREE.Vector2(1 / (2 * R_EARTH), 0)), uWaves: v(waves), uGrain: v(grain), uAnim: v(0), uFlowT: v(0), uProbe: v4(), uFHa: v(null), uFHb: v(null), uFCa: v(null), uFCb: v(null), uFHe: v(null), uFCe: v(null), uFarK: v(0), uFarA: v(0), uFarS: v(1) };
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(42, 1, 10, 260000), far = new Far(scene, U, q), terrain = new Terrain(scene, U, q, tiles.near, R, far), water = new Water(meta, U, q), bl = new Buildings(scene, U, terrain, blds, q);
  const sky = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Array(9).fill(0), 3)), new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: SKY_VS, fragmentShader: SKY_FS, depthWrite: false, depthTest: true, depthFunc: THREE.LessEqualDepth, uniforms: { ...U, uInv: v(new THREE.Matrix4()) } })); sky.frustumCulled = false; sky.renderOrder = 1e9; scene.add(sky);
  const trees = new Trees(scene, U, terrain, q); const spray = new Spray(scene, U, tier === 'low' ? 70 : tier === 'mid' ? 160 : 320);
  const ground = (x, z) => { const g = terrain.heightAt(x, z), w = water.arr && water.probe(x, z, g); return Math.max(water.dam(x, z, g), w && w.init ? Math.min(w.level, g + 200) : 0); };
  const ctl = new Controls(cam, canvas, ground); const [dx, dz] = toLocal(580780, 4608800);
  const HOME = { x: dx - 500, z: dz + 60, y: 790, d: 5200, az: -1.95, tilt: 1.16 };
  const app = { t: 0, lakeAt: (front.find((p) => p[0] < 456000) || front.at(-1))[2], speed: 300, playing: false, follow: false, wait: false, ctl, water, terrain, bl, gfx: saved, tier, R,
    toggle() { if (this.t >= water.end - 1) this.t = 0; this.playing = !this.playing; }, seek(t) { this.t = clamp(t, 0, water.end - 1); }, setSpeed(s) { this.speed = s; ui.speedUi(); }, setFollow(f) { this.follow = ctl.follow = f; ui.followUi(); if (f) { const p = this.front(this.t); ctl.to({ x: p.x, z: p.z, d: 9500, az: p.az, tilt: 1.12 }, 1.6); if (!this.playing) this.playing = true; } },
    keep() { try { const { x, y, z, d, az, tilt } = ctl.g; sessionStorage.setItem('keep', JSON.stringify({ t: this.t, speed: this.speed, playing: this.playing, follow: this.follow, cam: { x, y, z, d, az, tilt } })); } catch { } },
    home() { this.setFollow(false); ctl.to(HOME, 1.8); }, goPlace(i) { const p = places[i], [x, z] = toLocal(p.x, p.y); if (this.follow) this.setFollow(false); const r = Math.max(p.arr - 420, 0); if (this.t < r || this.t > p.arr + 5400) this.seek(r); if (this.speed > 300) this.setSpeed(300); ctl.to({ x, z, d: p.depth > 12 ? 5200 : 6400, az: 0.65, tilt: 1.02 }, 2); this.playing = true; },
    front(t) { let i = 1; while (i < front.length - 1 && front[i][2] < t) i++; const a = front[i - 1], b = front[i], k = clamp((t - a[2]) / Math.max(1, b[2] - a[2]), 0, 1), [x, z] = toLocal(lerp(a[0], b[0], k), lerp(a[1], b[1], k)), c = front[Math.min(front.length - 1, i + 8)], e = front[Math.max(0, i - 8)]; return { x, z, az: Math.atan2(c[0] - e[0], -(c[1] - e[1])) + 0.35 }; } };
  bar(0.3, T.loadFlow); let ui = null; const loadFar = (k) => far[k]().catch(() => setTimeout(loadFar, 4000, k)); loadFar('coarse'); const waterReady = water.init().then(() => bar(0.75)); let kept = null; try { kept = JSON.parse(sessionStorage.getItem('keep')); sessionStorage.removeItem('keep'); } catch { } Object.assign(ctl.p, HOME, kept?.cam); Object.assign(ctl.g, HOME, kept?.cam); ctl.apply();
  // Смена размера стирает холст, поэтому откладываем её до начала следующего кадра: иначе на экране мелькает пустота
  let scale = 1, W = 0, H = 0, D = 0, dirty = false; const resize = () => { dirty = true; }, size = () => { dirty = false; const w = innerWidth, h = innerHeight, d = Math.min(devicePixelRatio, q.dpr) * scale; if (w !== W || h !== H || d !== D) { W = w; H = h; D = d; R.setPixelRatio(d); R.setSize(w, h, false); } cam.aspect = w / h; cam.fov = w < h ? 56 : 42; const px = w > 820 && !document.body.classList.contains('bare') ? 180 : 0, py = document.body.classList.contains('bare') ? 0 : w > 820 ? 50 : 60; ctl.off = [px, -py]; cam.setViewOffset(w, h, -px, py, w, h); cam.updateProjectionMatrix(); }; addEventListener('resize', resize); size();
  await waterReady; ui = new UI(app, places); if (kept) { app.t = clamp(kept.t, 0, water.end - 1); app.speed = kept.speed; app.playing = kept.playing; if (kept.follow) { app.follow = ctl.follow = true; ui.followUi(); } } ui.speedUi(); app.ui = ui; app.size = resize; app.far = far; window.__app = app; onFresh(() => app.keep()); new MutationObserver(resize).observe(document.body, { attributeFilter: ['class'] });
  // телефон может отобрать видеопамять у вкладки в фоне: возвращаемся на то же место, со второго раза в лёгкой графике
  canvas.addEventListener('webglcontextlost', () => { const n = +(sessionStorage.getItem('lost') || 0) + 1; sessionStorage.setItem('lost', n); if (n > 3) return; if (n > 1) localStorage.setItem('gfx', 'low'); app.keep(); const go = () => document.hidden || location.reload(); go(); document.addEventListener('visibilitychange', go); });
  ctl.onuser = (k) => { if (app.follow && k === 'pan') app.setFollow(false); hideProbe(); };
  // метка с замером
  let pr = null; const pv = new THREE.Vector3(); const hideProbe = () => { }; ctl.onclick = (h) => { if (h && !inside(h.x, h.z, 1500)) h = null; pr = pr && h && Math.hypot(pr.x - h.x, pr.z - h.z) < ctl.p.d * 0.03 ? null : h && { x: h.x, z: h.z }; if (!pr) { U.uProbe.value.w = 0; ui.probe(null); } };
  const project = (x, y, z) => { const r = Math.hypot(x - cam.position.x, z - cam.position.z); pv.set(x, y - (r * r) / (2 * R_EARTH), z).project(cam); return pv.z < 1 && Math.abs(pv.x) < 1.05 && Math.abs(pv.y) < 1.05 ? [(pv.x * 0.5 + 0.5) * W, (0.5 - pv.y * 0.5) * H, pv.z] : null; };
  const doProbe = () => { if (!pr) return; const g = water.dam(pr.x, pr.z, terrain.heightAt(pr.x, pr.z)), o = water.probe(pr.x, pr.z, g); U.uProbe.value.set(pr.x, pr.z, ctl.p.d * 0.012, 1); const s = project(pr.x, g + (o?.depth || 0), pr.z); if (!s) { ui.probe(null); return; } let H, L = []; if (o && o.depth > 0.05) { H = f(T.depth, { d: num(o.depth < 10 ? +o.depth.toFixed(1) : Math.round(o.depth)) }); L.push(o.speed > 0.3 ? f(T.current, { v: Math.round(o.speed * 3.6) }) : T.still); if (!o.init && o.arrival !== null) L.push(f(T.came, { t: words(o.arrival) })); } else if (o && o.arrival !== null && !o.init) { H = app.t < o.arrival ? f(T.waterIn, { t: words(o.arrival - app.t) }) : T.gone; } else H = T.never; L.push(f(T.alt, { h: Math.round(g) })); ui.probe({ title: H, lines: L }, s[0], s[1]); };
  // подписи
  const LB = [...places.map((p) => ({ n: p.id === 'center' ? LABELS.tashkent : p.name, x: p.x, y: p.y, arr: p.arr, big: ['center', 'chirchik', 'gazalkent'].includes(p.id), max: ['center', 'chirchik', 'gazalkent', 'chinaz'].includes(p.id) ? 160000 : ['charvak', 'khodjikent', 'iskandar', 'kuylyuk', 'bektemir', 'dustlik'].includes(p.id) ? 26000 : 60000 })), { n: LABELS.reservoir, x: 585600, y: 4609200, big: false, max: 60000 }, { n: LABELS.brichmulla, x: 595300, y: 4608300, max: 30000 }, { n: LABELS.chimgan, x: 586700, y: 4600000, max: 30000 }, { n: LABELS.parkent, x: 556900, y: 4572600, max: 60000 }, { n: LABELS.yangiyul, x: 504000, y: 4551300, max: 60000 }, { n: LABELS.chardara, x: 428000, y: 4554500, big: false, max: 170000 }].map((l) => { const e = document.createElement('div'); e.textContent = l.n; if (l.big) e.className = 'big'; document.getElementById('labels').append(e); const [x, z] = toLocal(l.x, l.y); return { ...l, e, lx: x, lz: z, on: false }; });
  let li = 0; const occl = (l) => { const c = cam.position, y = ground(l.lx, l.lz) + 60, n = 24; for (let i = 1; i < n; i++) { const k = i / n; if (terrain.heightAt(lerp(l.lx, c.x, k), lerp(l.lz, c.z, k)) > lerp(y, c.y, k) + 5) return true; } return false; };
  const labels = () => { li = (li + 1) % LB.length; LB[li].hid = occl(LB[li]); const used = []; for (const l of LB) { const d = Math.hypot(l.lx - cam.position.x, l.lz - cam.position.z), s = d < l.max && !l.hid ? project(l.lx, terrain.heightAt(l.lx, l.lz) + 40, l.lz) : null; let on = !!s && !(W > 820 && s[0] < 376 + l.n.length * 4 && !document.body.classList.contains('bare')); if (s && on) { const w = l.n.length * (l.big ? 9 : 7) / 2 + 6; for (const u of used) if (Math.abs(u[0] - s[0]) < u[2] + w && Math.abs(u[1] - s[1]) < 30) { on = false; break; } if (s[0] < w || s[0] > W - w) on = false; if (on) { used.push([s[0], s[1], w]); l.e.style.transform = `translate(${s[0].toFixed(1)}px,${s[1].toFixed(1)}px) translate(-50%,-6px)`; } } if (on !== l.on) { l.on = on; l.e.style.opacity = on ? 1 : 0; } if (l.arr) { const w = app.t >= l.arr; if (w !== l.w) { l.w = w; l.e.classList.toggle('wet', w); } } } };
  let last = performance.now(), acc = 0, n = 0, slow = 0, first = true, t0 = last, ups = 0, dir = 1, pt = 0;
  const loop = (now) => {
    requestAnimationFrame(loop); if (dirty) size(); const raw = now - last; const dt = Math.min(0.1, raw / 1000); last = now; const o = app;
    if (o.playing && !o.wait) { o.t = Math.min(water.end - 1, o.t + dt * o.speed); if (o.t >= water.end - 1) o.playing = false; }
    if (o.t !== pt) dir = o.t < pt ? -1 : 1; pt = o.t; if (o.t !== water.shown) o.wait = !water.set(o.t, dir); else o.wait = false;
    if (o.follow && !ctl.fly) { const p = o.front(o.t); ctl.g.x = p.x; ctl.g.z = p.z; ctl.g.y = terrain.heightAt(p.x, p.z); }
    ctl.update(dt); U.uCam.value.copy(cam.position); U.uAnim.value = (U.uAnim.value + dt * (o.playing ? 0.42 : 0.12)) % 1; U.uFlowT.value = (U.uFlowT.value + dt * (o.playing ? 0.05 : 0.012)) % 1; sky.material.uniforms.uInv.value.copy(cam.projectionMatrixInverse).premultiply(cam.matrixWorld);
    far.update(dt, first); terrain.update(cam, cam.position, (H * R.getPixelRatio()) / (2 * Math.tan((cam.fov * Math.PI) / 360))); bl.update(cam.position, terrain.fr); trees.update(cam.position, terrain.fr); spray.update(dt * (o.playing ? 1 : 0.3), Math.sqrt(U.uLakeFlow.value) * clamp(1.5 - ctl.p.d / 24000, 0, 1)); R.clear(); R.render(scene, cam); labels(); doProbe(); ui.tick(o.t);
    if (first && terrain.holes && now - t0 > 45000) bar(1, T.fail); if (first && !terrain.holes && (far.b || now - t0 > 6000) && (terrain.pending === 0 || now - t0 > 9000)) { first = terrain.first = false; loadFar('fine'); ui.done(); app.ready = true; if (prm.has('t')) o.seek(+prm.get('t')); }
    if (!first && raw < 1500) { acc += raw; n++; if (n >= 45 || acc > 1600) { const ms = acc / n; app.ms = ms; acc = n = 0; const lo = tier === 'low' ? 0.35 : 0.5; if (ms > 60) { q.trees = 0; q.bldDist = Math.min(q.bldDist, 1200); q.split = Math.min(q.split, 1.3); } if (ms > 25 && scale > lo) { slow++; if (slow > 1 || ms > 60) { scale = Math.max(lo, scale * (ms > 60 ? 0.6 : 0.82)); resize(); slow = 0; ups++; if (scale < 0.7 && q.bldDist > 2300) { q.bldDist = 2300; q.trees = 0; } } } else { slow = 0; if (ms < 17.500 && scale < 1 && ups < 4) { scale = Math.min(1, scale * 1.12); resize(); } } } }
  }; requestAnimationFrame(loop);
}
start().catch((e) => { console.error(e); document.getElementById('load-t').textContent = T.fail; });
