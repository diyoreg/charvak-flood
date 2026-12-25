import * as THREE from 'three';
import { clamp, lerp, smooth, R_EARTH } from './geo.js';
import { run } from './pool.js';
import { data } from './data.js';
import { ROAD_VS, ROAD_FS } from './shaders.js';
import { T, f, num } from './i18n.js';

// Улицы, кварталы и районы Ташкента. Линии рисует видеокарта, подписи — обычный HTML поверх карты.
const BOX = [-38000, -5200, -3600, 24900], MID = { x: -22500, z: 11500 }, FAR = 95000, BORDER = 9;
// по классам улиц: с какого расстояния видна линия, с какого подпись, полутолщина линии вдали и вблизи, кегль
const ROAD = [{ l: 95000, t: 17000, w: [1.1, 2.6], s: 13 }, { l: 72000, t: 15000, w: [1, 2.3], s: 13 }, { l: 24000, t: 9500, w: [0.8, 1.9], s: 12 }, { l: 12500, t: 6200, w: [0.7, 1.6], s: 12 }, { l: 5600, t: 3300, w: [0.6, 1.2], s: 11.5 }];
const file = { ru: 'ru', en: 'en', 'uz-Latn': 'uz', 'uz-Latn-x-2026': 'uz-new', 'uz-Cyrl': 'uz-cyrl' }[document.documentElement.lang] || 'ru';
const pen = document.createElement('canvas').getContext('2d'), FONT = 'Golos,system-ui,sans-serif';
const inRing = (r, x, z) => { let on = false; for (let i = 0, j = r.length - 3; i < r.length; j = i, i += 3) if (r[i + 2] > z !== r[j + 2] > z && x < ((r[j] - r[i]) * (z - r[i + 2])) / (r[j + 2] - r[i + 2]) + r[i]) on = !on; return on; };

export class City {
  constructor(scene, U, app, cam, tier) {
    this.app = app; this.cam = cam; this.scene = scene; this.on = localStorage.getItem('city') !== '0'; this.max = { low: 20, mid: 34, high: 60 }[tier]; this.items = new Map(); this.pool = []; this.sizes = new Map(); this.shown = false; this.next = 0;
    this.u = { uRes: { value: new THREE.Vector2(1, 1) }, uW: { value: new Float32Array(10) }, uA: { value: new Float32Array(10) }, uDash: { value: 400 }, uPx: { value: 1 } };
    this.mat = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: ROAD_VS, fragmentShader: ROAD_FS, uniforms: { ...U, ...this.u }, transparent: true, depthWrite: false, side: THREE.DoubleSide }); this.box = document.getElementById('labels');
  }
  // город перед глазами?
  get near() { const p = this.app.ctl.p, m = p.d * 0.3; return p.d < FAR && p.x > BOX[0] - m && p.x < BOX[2] + m && p.z > BOX[1] - m && p.z < BOX[3] + m; }
  // Кнопка: город на экране — показать или скрыть, иначе — перелететь к нему
  toggle() { const go = !this.near; this.on = go || !this.on; localStorage.setItem('city', this.on ? '1' : '0'); if (go) { if (this.app.follow) this.app.setFollow(false); const tall = innerWidth < innerHeight; this.app.ctl.to({ ...MID, x: tall ? -25200 : MID.x, d: tall ? 50000 : 42000, az: 0, tilt: 0.25 }, 1.8); } }
  async need() { while (!this.D) this.busy ? await new Promise((r) => setTimeout(r, 120)) : await this.load(); }
  async load() {
    this.busy = true;
    try {
      const D = await run('city', { url: data('city/geo.bin'), names: data(`city/${file}.bin`) });
      D.meshes = D.parts.map((o) => { const m = this.mesh(o.a, 1.5e9), g = m.geometry; g.boundingBox = new THREE.Box3(new THREE.Vector3(...o.lo), new THREE.Vector3(...o.hi)); g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere()); m.userData = { g: o.g, box: new THREE.Box3(new THREE.Vector3(...o.lo), new THREE.Vector3(...o.hi)).expandByVector(new THREE.Vector3(30, 60, 30)) }; return m; });
      delete D.parts; D.by = [0, 1, 2, 3, 4].map((c) => { const a = []; for (let i = 0; i < D.cls.length; i++) if (D.cls[i] === c) a.push(i); return a; });
      let k = D.cls.length; for (const d of D.dist) { d.rings = d.ring.map(() => { const a = D.off[k], b = D.off[++k]; return D.p.subarray(a * 3, b * 3); }); d.at = this.spots(d); d.sub = d.pct ? f(T.dPart, { p: d.pct < 1 ? '<1' : num(Math.round(d.pct)) }) : T.dDry; }
      D.sx = new Float32Array(D.p.length / 3); D.sy = new Float32Array(D.sx.length); D.sw = new Float32Array(D.sx.length); D.seen = new Uint32Array(D.cls.length); document.fonts?.ready.then(() => this.sizes.clear()); this.D = D;
    } catch { await new Promise((r) => setTimeout(r, 5000)); } this.busy = false;
  }
  district(x, z) { return this.D.dist.find((q) => { const b = q.bb ||= q.rings.map((r) => { const o = [1e9, 1e9, -1e9, -1e9]; for (let i = 0; i < r.length; i += 3) { o[0] = Math.min(o[0], r[i]); o[1] = Math.min(o[1], r[i + 2]); o[2] = Math.max(o[2], r[i]); o[3] = Math.max(o[3], r[i + 2]); } return o; }); return q.rings.some((r, i) => x > b[i][0] && z > b[i][1] && x < b[i][2] && z < b[i][3] && inRing(r, x, z)); }); }
  // Подсветить найденное: улицу (класс 8) или границу района (класс 7)
  mark(P, cls, ids) {
    if (this.hot) { this.scene.remove(this.hot); this.hot.geometry.dispose(); this.hot = null; } this.sel = ids || null; this.next = 0; if (!P) return; const a = [];
    for (const p of P) for (let i = 0, s = 0; i < p.length - 3; i += 3) { a.push(p[i], p[i + 1], p[i + 2], cls, p[i + 3], p[i + 4], p[i + 5], s); s += Math.hypot(p[i + 3] - p[i], p[i + 5] - p[i + 2]); }
    this.hot = this.mesh(new Float32Array(a), 1.6e9); this.hot.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(a[0], a[1], a[2]), 5e4);
  }
  mesh(a, order) { const g = new THREE.InstancedBufferGeometry(), b = new THREE.InstancedInterleavedBuffer(a, 8); this.quad ||= new THREE.BufferAttribute(new Float32Array([0, -1, 1, -1, 0, 1, 1, 1]), 2); g.setAttribute('position', this.quad); g.setIndex([0, 1, 2, 2, 1, 3]); g.setAttribute('aA', new THREE.InterleavedBufferAttribute(b, 4, 0)); g.setAttribute('aB', new THREE.InterleavedBufferAttribute(b, 4, 4)); g.instanceCount = a.length / 8; const m = new THREE.Mesh(g, this.mat); m.frustumCulled = false; m.visible = false; m.renderOrder = order; this.scene.add(m); return m; }
  // места под название района: сначала самое просторное, дальше — всё, что не у границы
  spots(d) {
    const r = d.rings[0], xs = [], zs = [], out = []; for (let i = 0; i < r.length; i += 3) { xs.push(r[i]); zs.push(r[i + 2]); } const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs), h = Math.max(450, Math.max(x1 - x0, z1 - z0) / 22);
    const edge = (x, z) => { let m = 1e12; for (let i = 0; i < xs.length - 1; i++) { const a = xs[i + 1] - xs[i], b = zs[i + 1] - zs[i], t = clamp(((x - xs[i]) * a + (z - zs[i]) * b) / (a * a + b * b || 1), 0, 1); m = Math.min(m, (xs[i] + a * t - x) ** 2 + (zs[i] + b * t - z) ** 2); } return Math.sqrt(m); };
    for (let x = x0 + h / 2; x < x1; x += h) for (let z = z0 + h / 2; z < z1; z += h) if (inRing(r, x, z)) { const e = edge(x, z); if (e > 260) out.push([x, z, e]); }
    const top = edge(d.x, d.z); return [[d.x, d.z, top], ...out.sort((a, b) => Math.hypot(a[0] - d.x, a[1] - d.z) - a[2] - Math.hypot(b[0] - d.x, b[1] - d.z) + b[2])].map((p) => [p[0], this.app.terrain.heightAt(p[0], p[1]), p[1]]);
  }
  frame(W, H, now, taken) {
    const bare = document.body.classList.contains('bare'), near = this.near, on = this.on && near && !bare, p = this.app.ctl.p; if (this.on && near !== this.lit || this.on !== this.was) { this.was = this.on; this.lit = near; this.app.ui?.cityUi(this.on && near); }
    if (on && !this.D && !this.busy) this.load(); const D = this.D; if (!D) return; const u = this.u, d = p.d, z = 1 - smooth(1200, 16000, d), r = this.app.R.getPixelRatio(), k = Math.max(r, 0.6);
    if (on) { u.uRes.value.set(W * r, H * r); ROAD.forEach((c, i) => { u.uW.value[i] = lerp(c.w[0], c.w[1], z) * k; u.uA.value[i] = (i > 2 ? 0.82 : 1) * (1 - smooth(c.l * 0.78, c.l, d)); }); u.uW.value[7] = 2.2 * k; u.uW.value[8] = lerp(3, 5, z) * k; u.uA.value[7] = u.uA.value[8] = 1; u.uW.value[BORDER] = 1.1 * k; u.uA.value[BORDER] = 0.9 - 0.9 * smooth(FAR * 0.75, FAR, d); u.uDash.value = 2 ** Math.round(Math.log2(d * 0.028)); u.uPx.value = Math.max(d * 2.6, this.cam.position.y * 2); }
    for (const m of D.meshes) { const q = m.userData; m.visible = on && u.uA.value[[0, 3, 4][q.g]] > 0.01 + (q.g ? 0 : -1) && this.app.terrain.fr.intersectsBox(q.box); }
    if (this.hot) this.hot.visible = on;
    if (on) { this.m = this.app.terrain.m4.elements; if (now >= this.next) { this.next = now + 190; this.pick(W, H, taken); } } else if (this.shown) for (const o of this.items.values()) this.drop(o, now);
    this.shown = on; for (const [k, o] of this.items) { if (o.off && now - o.off > 260) { o.e.style.display = 'none'; this.pool.push(o.e); this.items.delete(k); } else this.move(o, W, H); }
  }
  // точка сцены → экран: x, y и глубина w
  put(x, y, z, W, H, o) { const m = this.m, c = this.cam.position, r = (x - c.x) ** 2 + (z - c.z) ** 2; y -= r / (2 * R_EARTH); const w = m[3] * x + m[7] * y + m[11] * z + m[15]; o[0] = ((m[0] * x + m[4] * y + m[8] * z + m[12]) / w * 0.5 + 0.5) * W; o[1] = (0.5 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w * 0.5) * H; o[2] = w; return o; }
  move(o, W, H) {
    const a = this.put(o.x, o.y, o.z, W, H, [0, 0, 0]); if (a[2] < 1) return; let t = `translate(${a[0].toFixed(1)}px,${a[1].toFixed(1)}px)`;
    if (o.dx !== undefined) { const L = this.app.ctl.p.d * 0.02, b = this.put(o.x + o.dx * L, o.y, o.z + o.dz * L, W, H, [0, 0, 0]); if (b[2] > 1) { let g = Math.atan2(b[1] - a[1], b[0] - a[0]); if (Math.abs(g) > Math.PI / 2 + (o.flip ? -0.08 : 0.08)) { g += Math.PI; o.flip = true; } else o.flip = false; o.g = g; } t += ` rotate(${(o.g || 0).toFixed(3)}rad) translate(-50%,-50%) translateY(${-o.up}px)`; } else t += ' translate(-50%,-50%)';
    o.e.style.transform = t;
  }
  drop(o, now) { if (!o.off) { o.off = now; o.e.style.opacity = 0; } }
  wide(s, z) { const k = z + s; let w = this.sizes.get(k); if (!w) { pen.font = `500 ${z}px ${FONT}`; w = pen.measureText(s).width; this.sizes.set(k, w); } return w; }
  // Раз в 0,2 с решаем, что подписать: показанное держим на месте, пока оно помещается, свободное место отдаём новым подписям
  pick(W, H, taken) {
    const D = this.D, p = this.app.ctl.p, d = p.d, now = performance.now(), left = W > 820 ? 372 : 4, bot = H - (W > 820 ? 130 : 180), dots = [], names = new Map(), keep = new Set(), o3 = [0, 0, 0], cam = this.cam.position; let left_ = this.max;
    // места под панелями, кнопками и легендой заняты
    const free = (x, y, r) => { if (x < left + r || x > W - 6 - r || y < 6 + r || y > bot - r || (y < 62 + r && (W > 820 ? x < 726 + r : this.app.find?.wide || x < 56 + r)) || (x > W - 66 && (y > bot - (W > 820 ? 330 : 400) || y < 64)) || (x > W - 390 && y > bot - (W > 820 ? 46 : 98) - r)) return false; for (let i = 0; i < dots.length; i += 3) { const a = dots[i] - x, b = dots[i + 1] - y, c = dots[i + 2] + r; if (a * a + b * b < c * c) return false; } return true; };
    const line = (x, y, w, g, r, on) => { const n = Math.max(1, Math.ceil(w / (r * 1.6))), c = Math.cos(g), s = Math.sin(g); for (let i = 0; i <= n; i++) { const q = (i / n - 0.5) * Math.max(0, w - r), X = x + c * q, Y = y + s * q; if (on) dots.push(X, Y, r); else if (!free(X, Y, r)) return false; } return true; };
    const far = Math.max(d * 2.1, cam.y * 1.7), show = (k, o, html, cls, size) => { let q = this.items.get(k); keep.add(k); left_--; if (!q) { const e = this.pool.pop() || document.createElement('i'); e.className = cls; e.style.fontSize = size ? size + 'px' : ''; e[cls.startsWith('dis') ? 'innerHTML' : 'textContent'] = html; e.style.display = ''; e.style.opacity = 0; if (!e.parentNode) this.box.append(e); q = { e }; this.items.set(k, q); Object.assign(q, o); this.move(q, W, H); e.offsetWidth; e.style.opacity = 1; } else { Object.assign(q, o); if (q.off) { q.off = 0; q.e.style.opacity = 1; } } };
    for (const t of taken) line(t[0], t[1] + 8, t[2] * 2, 0, 15, true);
    // районы: сперва с долей домов, а кому не хватило места — только название
    if (d > 5200) for (const sub of d < 60000 ? [1, 0] : [0]) for (let i = 0; i < D.dist.length; i++) { if (!sub && keep.has('d1' + i)) continue; const q = D.dist[i], big = W > 820, n = big ? D.names[q.n] : D.names[q.n].replace(/ (район|District|tumani|тумани)$/, ''), old = this.items.get('d' + sub + i), z = big ? 15 : 13, l = Math.max(this.wide(n, z) * 1.06, sub ? this.wide(q.sub, big ? 12 : 11) : 0) + 8; for (const a of old && !old.off ? [[old.x, old.y, old.z], ...q.at] : q.at) { const [x, y, w] = this.put(...a, W, H, o3); if (w < 1 || !line(x, y - 7, l, 0, 10, false) || (sub && !line(x, y + 9, l, 0, 10, false))) continue; line(x, y - 7, l, 0, 11, true); if (sub) line(x, y + 9, l, 0, 11, true); show('d' + sub + i, { x: a[0], y: a[1], z: a[2] }, `<b>${n}</b>${sub ? `<s class="${q.pct ? 'w' : ''}">${q.sub}</s>` : ''}`, 'dis' + (big ? '' : ' sm') , 0); break; } }
    const street = (c, only) => {
      const R = ROAD[c]; if (d > R.t && !only) return; const L = []; this.stamp = (this.stamp || 0) + 1;
      for (const i of only || D.by[c]) { const b = i * 4, bx = Math.max(D.box[b] - p.x, 0, p.x - D.box[b + 2]), bz = Math.max(D.box[b + 1] - p.z, 0, p.z - D.box[b + 3]); if (bx * bx + bz * bz > far * far) continue; const s = this.items.get('s' + i), run = this.trace(i, W, H, left, bot, far); if (run) L.push([s && !s.off ? 1e6 : run.len, i, run, s]); }
      L.sort((a, b) => b[0] - a[0]);
      for (const [, i, run, s] of L) {
        if (left_ <= 0) break; const n = D.name[i], N = D.names[n], w = this.wide(N, R.s) + 6, was = names.get(n); if (run.len < w + 6) continue;
        const o = this.fit(run, w, s && !s.off ? this.put(s.x, s.y, s.z, W, H, [0, 0, 0]) : null, (x, y, g) => (!was || was.every((q) => Math.hypot(q[0] - x, q[1] - y) > 460)) && line(x + Math.sin(g) * 9, y - Math.cos(g) * 9, w, g, 8, false)); if (!o) continue;
        line(o.sx + Math.sin(o.g) * 9, o.sy - Math.cos(o.g) * 9, w, o.g, 9, true); (was || names.set(n, []).get(n)).push([o.sx, o.sy]); const same = s && !s.off && o.kept; show('s' + i, same ? { y: s.h + this.lift(s) } : { x: o.x, y: o.y + this.lift(o), z: o.z, h: o.y, dx: o.dx, dz: o.dz, up: R.s * 0.5 + 4.5 }, N, 'str', R.s);
      }
    };
    if (this.sel) street(0, this.sel); street(0); street(1); if (d < 21000) for (const big of [0, 1]) { if (big && d > 12500) break; for (const old of [1, 0]) for (let i = 0; i < D.areas[0].length; i++) { if (left_ <= 0) break; if (D.areas[1][i] !== big || !!(this.items.get('q' + i) && !this.items.get('q' + i).off) !== !!old) continue; const x = D.areas[2][i], z = D.areas[3][i]; if (Math.abs(x - p.x) > far || Math.abs(z - p.z) > far) continue; const y = this.app.terrain.heightAt(x, z), [X, Y, w] = this.put(x, y, z, W, H, o3), n = D.names[D.areas[0][i]], l = this.wide(n, 12.5) * 1.03 + 10; if (w < 1 || w > far * 1.2 || !line(X, Y, l, 0, 10, false)) continue; line(X, Y, l, 0, 11, true); show('q' + i, { x, y, z }, n, 'qua', 0); } }
    street(2); street(3); street(4); for (const [k, o] of this.items) if (!keep.has(k)) this.drop(o, now);
  }
  lift(o) { const w = this.app.water.probe(o.x, o.z, o.h ?? o.y); return w ? w.depth : 0; }
  // видимая часть улицы ломаной на экране: самый длинный непрерывный кусок
  trace(i, W, H, x0, y1, far) {
    const D = this.D, P = D.p, a = D.off[i], b = D.off[i + 1], A = [0, 0, 0], B = [0, 0, 0]; let best = null, cur = null; const x1 = W - 4, y0 = 4;
    this.put(P[a * 3], P[a * 3 + 1], P[a * 3 + 2], W, H, A);
    for (let k = a; k < b - 1; k++, A.splice(0, 3, ...B)) {
      this.put(P[k * 3 + 3], P[k * 3 + 4], P[k * 3 + 5], W, H, B); if (A[2] < 2 || B[2] < 2 || (A[2] > far * 1.3 && B[2] > far * 1.3)) { cur = null; continue; } // отрезок за спиной или у горизонта
      const dx = B[0] - A[0], dy = B[1] - A[1]; let t0 = 0, t1 = 1; for (const [q, r] of [[-dx, A[0] - x0], [dx, x1 - A[0]], [-dy, A[1] - y0], [dy, y1 - A[1]]]) { if (q === 0) { if (r < 0) t1 = -1; } else if (q < 0) t0 = Math.max(t0, r / q); else t1 = Math.min(t1, r / q); }
      if (t0 >= t1) { cur = null; continue; } if (!cur || t0 > 0) cur = { len: 0, s: [] }; const l = Math.hypot(dx, dy) * (t1 - t0); if (l > 0.01) { cur.s.push([cur.len, l, A[0] + dx * t0, A[1] + dy * t0, A[0] + dx * t1, A[1] + dy * t1, k, t0, t1, A[2], B[2]]); cur.len += l; } if (!best || cur.len > best.len) best = cur; if (t1 < 1) cur = null;
    } return best && best.s.length ? best : null;
  }
  // место, где надпись ложится почти прямо
  fit(run, w, was, ok) {
    const S = run.s, L = run.len, at = (c) => { let i = 0; while (i < S.length - 1 && S[i][0] + S[i][1] < c) i++; const s = S[i], t = clamp((c - s[0]) / s[1], 0, 1); return [lerp(s[2], s[4], t), lerp(s[3], s[5], t), s, t]; }, tries = [0.5, 0.3, 0.7, 0.15, 0.85, 0.4, 0.6].map((q) => clamp(q * L, w / 2, L - w / 2));
    if (was) { let q = 1e9, c = -1; for (const s of S) { const dx = s[4] - s[2], dy = s[5] - s[3], t = clamp(((was[0] - s[2]) * dx + (was[1] - s[3]) * dy) / (dx * dx + dy * dy || 1), 0, 1), e = Math.hypot(s[2] + dx * t - was[0], s[3] + dy * t - was[1]); if (e < q) { q = e; c = s[0] + s[1] * t; } } if (q < 14 && c >= w / 2 - 2 && c <= L - w / 2 + 2) tries.unshift(c); else was = null; }
    for (let i = 0; i < tries.length; i++) {
      const c = tries[i], a = at(c - w / 2), b = at(c + w / 2), m = at(c), q = Math.hypot(b[0] - a[0], b[1] - a[1]); if (q < w * 0.965 || Math.hypot((a[0] + b[0]) / 2 - m[0], (a[1] + b[1]) / 2 - m[1]) > 5) continue;
      let g = Math.atan2(b[1] - a[1], b[0] - a[0]); if (Math.abs(g) > Math.PI / 2) g += g > 0 ? -Math.PI : Math.PI; if (!ok(m[0], m[1], g)) continue; const A = this.world(a), B = this.world(b), M = this.world(m), l = Math.hypot(B[0] - A[0], B[2] - A[2]) || 1; return { sx: m[0], sy: m[1], g, x: M[0], y: M[1], z: M[2], dx: (B[0] - A[0]) / l, dz: (B[2] - A[2]) / l, kept: !!was && i === 0 };
    } return null;
  }
  world([, , s, t]) { const q = lerp(s[7], s[8], t), k = (q / s[10]) / ((1 - q) / s[9] + q / s[10]), P = this.D.p, a = s[6] * 3; return [lerp(P[a], P[a + 3], k), lerp(P[a + 1], P[a + 4], k), lerp(P[a + 2], P[a + 5], k)]; }
  // Адрес точки: ближайшая улица и район
  address(x, z) {
    const D = this.D; if (!D || !this.on || !this.near) return null; const c = this.adr; if (c && c.x === x && c.z === z) return c.v; let v = null; const dis = this.district(x, z);
    if (dis) { let best = 90, n = -1; for (let i = 0; i < D.cls.length; i++) { const b = i * 4; if (D.cls[i] === BORDER || x < D.box[b] - best || x > D.box[b + 2] + best || z < D.box[b + 1] - best || z > D.box[b + 3] + best) continue; for (let k = D.off[i]; k < D.off[i + 1] - 1; k++) { const P = D.p, a = k * 3, dx = P[a + 3] - P[a], dz = P[a + 5] - P[a + 2], t = clamp(((x - P[a]) * dx + (z - P[a + 2]) * dz) / (dx * dx + dz * dz || 1), 0, 1), e = Math.hypot(P[a] + dx * t - x, P[a + 2] + dz * t - z); if (e < best) { best = e; n = D.name[i]; } } } v = { street: n < 0 ? '' : D.names[n], district: D.names[dis.n] }; }
    this.adr = { x, z, v }; return v;
  }
}
