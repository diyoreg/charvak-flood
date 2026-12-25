import { run } from './pool.js';
import { data } from './data.js';
import { fold, key, soft, seek } from './fold.js';
import { clamp } from './geo.js';
import { T, PLACES, f, num, words } from './i18n.js';

// Поиск: улицы, кварталы и районы Ташкента, города долины. Названия ищем сразу на всех языках, в каком бы письме их ни набрали.
const $ = (id) => document.getElementById(id), esc = (s) => s.replace(/[<&"]/g, (c) => `&#${c.charCodeAt(0)};`), wait = (ms) => new Promise((r) => setTimeout(r, ms));
const phone = () => innerWidth <= 820;
const short = (s) => s.replace(/ (район|District|tumani|тумани)$/, ''), SIDE = / (proezd|tupik|otish|berk|tor|passage) /, pct = (p) => Math.max(1, Math.round(p * 100)), depth = (d) => num(d < 10 ? +d.toFixed(1) : Math.round(d));

export class Find {
  constructor(app, places, spots) {
    this.app = app; this.city = app.city; this.rows = []; this.cur = -1; this.on = false; const q = $('q'), L = $('rows'); this.sel = null;
    this.extra = [...places.map((p, i) => ({ kind: -0.8, name: p.name, sub: p.pct < 8 ? T.dry : f(T.depthTo, { d: num(p.depth < 10 ? p.depth : Math.round(p.depth)), s: PLACES[p.id][1] }), key: `${p.name} ${p.id}`, go: () => app.goPlace(i) })), ...spots.map((s) => ({ kind: -0.7, name: s.n, sub: '', key: s.n, go: () => this.fly(s.lx, s.lz, 9000) }))];
    q.onfocus = () => { this.open(); if (q.value) requestAnimationFrame(() => q.select()); }; q.onclick = () => { if (!this.on) this.open(); }; q.onblur = (e) => { if (!this.on && e.relatedTarget !== $('wipe')) this.rest(); };
    // клавиатура телефона может прислать остаток слова, когда поиск уже закрыт; стёрли всё — список на телефоне сворачивается
    q.oninput = () => { if (document.activeElement !== q) return this.rest(); clearTimeout(this.t); if (!q.value && this.sel) this.drop(); if (!q.value && phone()) this.hide(); else { if (!this.on) this.open(); this.t = setTimeout(() => this.draw(), 70); } this.shape(); };
    q.onkeydown = (e) => { const k = e.key; if (k === 'ArrowDown' || k === 'ArrowUp') { this.pick(clamp(this.cur + (k === 'ArrowDown' ? 1 : -1), 0, this.rows.length - 1)); e.preventDefault(); } else if (k === 'Escape') { this.close(); e.preventDefault(); } else if (k === 'Tab') this.hide(); };
    $('find').onsubmit = (e) => { e.preventDefault(); clearTimeout(this.t); this.draw(); const r = this.rows[Math.max(0, this.cur)]; if (r && q.value.trim()) this.take(r); };
    // на телефоне крестик сразу сворачивает поиск в кнопку, на компьютере очищает поле
    $('wipe').onclick = () => { q.value = ''; if (this.sel || !phone()) this.drop(); if (phone()) return this.close(); this.shape(); q.focus(); this.open(); };
    L.onclick = (e) => { const r = this.rows[[...L.children].indexOf(e.target.closest('[role=option]'))]; if (r) this.take(r); }; L.onpointerdown = (e) => { if (e.pointerType === 'mouse') e.preventDefault(); };
    addEventListener('pointerdown', (e) => { if ((this.on || document.activeElement === q) && !$('find').contains(e.target) && !$('found').contains(e.target)) this.close(); }); for (const o of [window, window.visualViewport]) o?.addEventListener('resize', () => this.fit());
  }
  // список не должен уходить под клавиатуру телефона и налезать на плеер
  fit() { if (this.on) $('found').style.maxHeight = Math.max(120, Math.min((window.visualViewport?.height || innerHeight) - $('found').offsetTop - 8, phone() ? Math.min(560, $('player').offsetTop - $('found').offsetTop - 8) : innerHeight - 200)) + 'px'; }
  async open() { this.on = true; this.shape(); $('lang').open = false; $('hint').hidden = true; this.app.ui?.chase(false); this.draw(); if (this.keys || this.busy) return; this.busy = true; const l = this.index(); await this.city.need(); for (this.keys = await l; !this.keys; this.keys = await this.index()) await wait(3000); this.busy = false; this.build(); this.draw(); }
  index() { return run('names', { urls: ['ru', 'en', 'uz'].map((l) => data(`city/${l}.bin`)) }).then(([k, r]) => { for (const o of this.extra) { const s = key([o.key]); k.push(s); r.push(soft(s)); } this.rough = r; return k; }).catch(() => null); }
  hide() { this.on = false; clearTimeout(this.t); $('found').hidden = true; $('q').setAttribute('aria-expanded', 'false'); }
  close() { this.hide(); $('q').blur(); this.rest(); }
  // поле закрыто: в нём остаётся только название того, что выделено на карте
  rest() { if (this.sel) $('q').value = this.sel.name; else if (phone()) $('q').value = ''; this.shape(); }
  // на телефоне поиск — круглая кнопка и разворачивается, пока им пользуются или что-то выбрано
  shape() { const q = $('q'); this.wide = this.on || !!this.sel || document.activeElement === q; $('find').classList.toggle('open', this.wide); $('wipe').hidden = !q.value; }
  drop() { this.sel = null; this.city.mark(null); this.app.point(null); }
  // что стоит за каждым названием; улицы с одинаковым именем, но в разных частях города — разные строки
  build() {
    const D = this.city.D, W = this.what = new Map(), put = (n, o) => (W.get(n) || W.set(n, []).get(n)).push(o), S = new Map();
    for (const d of D.dist) put(d.n, d.row = { kind: -1, name: D.names[d.n], sub: d.sub, wet: d.pct > 0, dist: d }); for (let i = 0; i < D.areas[0].length; i++) put(D.areas[0][i], { kind: D.areas[1][i] ? 0.3 : 0, name: D.names[D.areas[0][i]], x: D.areas[2][i], z: D.areas[3][i] });
    for (let i = 0; i < D.cls.length; i++) if (D.cls[i] < 9) { const s = D.names[D.name[i]]; let o = S.get(s); if (!o) S.set(s, o = { lines: [], ids: new Set() }); o.lines.push(i); o.ids.add(D.name[i]); }
    for (const [s, o] of S) for (const n of o.ids) put(n, { all: s }); this.streets = S; this.n = D.names.length;
  }
  parts(s) {
    const o = this.streets.get(s), B = this.city.D.box, C = this.city.D.cls; if (o.rows) return o.rows; const G = [];
    for (const i of o.lines) { const b = i * 4, hit = G.filter((g) => g.some((j) => { const c = j * 4; return Math.max(B[b] - B[c + 2], B[c] - B[b + 2], B[b + 1] - B[c + 3], B[c + 1] - B[b + 3]) < 350; })), g = [i, ...hit.flat()]; for (const h of hit) G.splice(G.indexOf(h), 1); G.push(g); }
    return o.rows = G.map((lines) => ({ kind: 0.1 + Math.min(...lines.map((i) => C[i])) * 0.08, name: s, lines, len: lines.reduce((a, i) => a + Math.hypot(B[i * 4 + 2] - B[i * 4], B[i * 4 + 3] - B[i * 4 + 1]), 0) }));
  }
  // Что будет с улицей: идём по ней через каждые 40 м и смотрим в расчёт
  study(r) {
    if (r.done) return r; r.done = true; const { D } = this.city, W = this.app.water, P = D.p, pts = [];
    if (r.lines) { for (const i of r.lines) for (let k = D.off[i]; k < D.off[i + 1] - 1; k++) { const a = k * 3, L = Math.hypot(P[a + 3] - P[a], P[a + 5] - P[a + 2]), n = Math.max(1, Math.round(L / 40)); for (let j = 0; j < n; j++) { const t = (j + 0.5) / n; pts.push([P[a] + (P[a + 3] - P[a]) * t, P[a + 1] + (P[a + 4] - P[a + 1]) * t, P[a + 2] + (P[a + 5] - P[a + 2]) * t, L / n]); } } }
    else for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) pts.push([r.x + i * 90, 0, r.z + j * 90, 1]);
    const xs = pts.map((p) => p[0]), zs = pts.map((p) => p[2]), x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2; let all = 0, wet = 0; const A = [], H = [], near = new Map();
    pts.forEach(([x, y, z, l], i) => { all += l; const g = r.lines ? y : this.app.terrain.heightAt(x, z), o = W.probe(x, z, g), h = o && o.arrival !== null && !o.init ? W.peak(x, z, g) : 0; if (h > 0.05) { wet += l; A.push(o.arrival); H.push(h); } if (i % Math.ceil(pts.length / 12) === 0) { const d = this.city.district(x, z); if (d) near.set(d, (near.get(d) || 0) + 1); } });
    if (r.lines) { const m = pts.reduce((a, b) => (Math.hypot(b[0] - cx, b[2] - cz) < Math.hypot(a[0] - cx, a[2] - cz) ? b : a)); r.x = m[0]; r.z = m[2]; r.fit = [cx, cz, x1 - x0, z1 - z0]; }
    A.sort((a, b) => a - b); H.sort((a, b) => a - b); r.part = wet < 25 && wet < all * 0.2 ? 0 : wet / all; r.arr = A[Math.floor(A.length * 0.03)]; r.deep = H[Math.floor(H.length * 0.9)] || 0; const N = [...near].sort((a, b) => b[1] - a[1]).map((e) => D.names[e[0].n]); r.sub = N.length > 3 ? N.slice(0, 2).map(short).join(', ') + '…' : N.length > 1 ? N.map(short).join(', ') : N[0] || ''; return r;
  }
  draw() {
    if (!this.on) return; const L = $('rows'), q = $('q').value.trim(); this.cur = -1; let note = ''; this.rows = [];
    if (!this.what) note = T.findLoad; else if (!q) this.rows = this.city.D.dist.map((d) => d.row).sort((a, b) => a.name.localeCompare(b.name));
    else {
      const { hits, house } = seek(this.keys, this.rough, q), side = SIDE.test(` ${fold(q)} `), R = []; if (house) note = T.house;
      const seen = new Set(), add = (r, s, i) => { if (!seen.has(r)) { seen.add(r); R.push([s + r.kind + (r.lines && !side && SIDE.test(this.keys[i]) ? 0.5 : 0), r]); } };
      for (const [i, s] of hits.sort((a, b) => a[1] - b[1]).slice(0, 400)) if (i >= this.n) add(this.extra[i - this.n], s, i); else for (const w of this.what.get(i) || []) if (w.all) for (const r of this.parts(w.all)) add(r, s, i); else add(w, s, i);
      this.rows = R.sort((a, b) => a[0] - b[0] || (/^\d/.test(a[1].name) && a[1].name.localeCompare(b[1].name, undefined, { numeric: true })) || (b[1].len || 0) - (a[1].len || 0)).slice(0, 40).map((r) => r[1]); if (!this.rows.length) note = T.none;
    }
    L.innerHTML = this.rows.map((r, i) => { if (!r.go && !r.dist) this.study(r); const st = r.go || r.dist ? '' : r.part > 0.97 ? ['w', T.stWet] : r.part > 0 ? ['w', f(T.stPart, { p: pct(r.part) })] : ['', T.stDry]; return `<li role="option" id="f${i}" aria-selected="false"><span><strong>${esc(r.name)}</strong>${r.sub ? `<em${r.wet ? ' class="w"' : ''}>${esc(r.sub)}</em>` : ''}</span>${st && `<b class="${st[0]}">${st[1]}</b>`}</li>`; }).join('') + (note ? `<li class="note" role="presentation">${note}</li>` : '');
    $('found').hidden = false; L.scrollTop = 0; $('q').setAttribute('aria-expanded', 'true'); $('q').removeAttribute('aria-activedescendant'); this.fit(); if (q && this.rows.length) this.pick(0);
  }
  pick(i) { const C = $('rows').children; C[this.cur]?.setAttribute('aria-selected', 'false'); this.cur = i; const e = C[i]; if (!e || !this.rows[i]) return; e.setAttribute('aria-selected', 'true'); $('q').setAttribute('aria-activedescendant', e.id); e.scrollIntoView({ block: 'nearest' }); }
  take(r) {
    const { app, city } = this, q = $('q'); q.value = r.name; this.sel = r.go ? null : r; this.close(); city.mark(null); if (r.go) return r.go(); city.on = true;
    if (r.dist) { const d = r.dist, [x, , z] = d.at[0], R = d.rings[0]; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < R.length; i += 3) { x0 = Math.min(x0, R[i]); x1 = Math.max(x1, R[i]); z0 = Math.min(z0, R[i + 2]); z1 = Math.max(z1, R[i + 2]); } city.mark(d.rings, 7); this.view((x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0); app.point(x, z, { at: [r.name], title: d.sub[0].toUpperCase() + d.sub.slice(1), lines: d.pct ? [d.arr && f(T.first, { t: words(d.arr) }), d.depth && f(T.upTo, { d: depth(d.depth) }), T.tap].filter(Boolean) : [] }); return; }
    this.study(r); if (!r.lines) return this.fly(r.x, r.z, 2600, r.name); const { D } = city; city.mark(r.lines.map((i) => D.p.subarray(D.off[i] * 3, D.off[i + 1] * 3)), 8, r.lines); this.view(...r.fit);
    app.point(r.x, r.z, { at: [r.name, r.sub], title: r.part > 0.97 ? T.sumWet : r.part > 0 ? f(T.sumPart, { p: pct(r.part) }) : T.sumDry, lines: r.part > 0 ? [f(T.first, { t: words(r.arr) }), r.deep > 0.05 && f(T.upTo, { d: depth(r.deep) }), T.tap].filter(Boolean) : [] });
  }
  fly(x, z, d, name) { if (this.app.follow) this.app.setFollow(false); this.app.ctl.to({ x, z, d, az: 0, tilt: 0.55 }, 1.6); this.app.point(x, z, null, name); }
  // камера, при которой вся улица помещается между панелями
  view(x, z, w, h) { if (this.app.follow) this.app.setFollow(false); const W = innerWidth, H = innerHeight, big = W > 820, k = 2 * Math.tan(((W < H ? 56 : 42) * Math.PI) / 360) / H, fw = W - (big ? 480 : 120), fh = H - (big ? 230 : 330); this.app.ctl.to({ x, z, d: clamp(Math.max(w / fw, h / fh) / k * 1.12, 1100, 60000), az: 0, tilt: 0.35 }, 1.6); }
}
