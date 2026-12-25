import { clamp } from './geo.js';
import { T, f, num, num2, hm, words } from './i18n.js';
import { data } from './data.js';
import { scroller } from './scroll.js';

const $ = (id) => document.getElementById(id);
const SPEEDS = [1, 60, 300, 900], GFX = ['auto', 'low', 'mid', 'high'];

export class UI {
  constructor(app, places) {
    this.app = app; this.pl = places; this.end = app.water.end; const A = app;
    // список уже есть в HTML, здесь только оживляем
    places.forEach((p, i) => { p.el = $('tracks').children[i].firstElementChild; p.el.onclick = () => { this.sheet(false); A.goPlace(i); }; });
    const radio = (text, title, on) => { const b = document.createElement('button'); b.textContent = text; if (title) b.title = title; b.setAttribute('role', 'radio'); b.onclick = on; return b; };
    $('speed').append(...SPEEDS.map((v, i) => { const b = radio(...T.speeds[i], () => A.setSpeed(v)); b.dataset.v = v; return b; }));
    $('gfx').append(...GFX.map((v, i) => { const b = radio(T.gfx[i], '', () => { localStorage.setItem('gfx', v); A.keep(); const u = new URL(location.href); u.searchParams.delete('gfx'); location.href = u.href; }); b.setAttribute('aria-checked', String(A.gfx === v)); return b; }));
    // при смене языка время и камера остаются на месте
    for (const a of $('lang').querySelectorAll('a')) a.onclick = () => A.keep(); addEventListener('pointerdown', (e) => { if (!$('lang').contains(e.target)) $('lang').open = false; });
    $('play').onclick = () => A.toggle(); $('back').onclick = () => A.seek(A.t - 600); $('fwd').onclick = () => A.seek(A.t + 600); $('zin').onclick = () => A.ctl.zoom(0.5); $('zout').onclick = () => A.ctl.zoom(2); $('compass').onclick = () => A.ctl.to({ az: 0 }, 0.7); $('home').onclick = () => A.home(); $('streets').onclick = () => A.city.toggle();
    $('tilt').onclick = () => A.ctl.to({ tilt: A.ctl.p.tilt > 0.3 ? 0.02 : 1.05 }, 0.8); $('ride').onclick = () => A.setFollow(!A.follow); $('follow').onclick = () => { A.setFollow(!A.follow); if (A.follow) this.sheet(false); }; $('about').onclick = $('about2').onclick = () => { $('info').showModal(); $('info').firstElementChild.scrollTop = 0; }; $('shut').onclick = () => A.point(null); $('info').onclick = (e) => { if (e.target === $('info')) $('info').close(); };
    $('now').onclick = $('hint').onclick = () => { if (innerWidth <= 820) this.sheet(true); }; $('grip').onclick = () => this.sheet(false); $('chase').onclick = () => A.setFollow(true); this.swipe(); $('gl').addEventListener('pointerdown', () => this.sheet(false));
    for (const s of [$('tracks'), $('rows'), $('info').firstElementChild]) scroller(s); $('lang').ontoggle = () => { if ($('lang').open) A.find?.close(); };
    this.bar(); this.hydro(); addEventListener('resize', () => this.hydro());
    addEventListener('keydown', (e) => { if (e.metaKey || e.altKey || $('info').open || e.target.tagName === 'INPUT') return; const c = A.ctl, k = e.code; if (k === 'Space') { if (document.activeElement?.tagName === 'BUTTON') document.activeElement.blur(); A.toggle(); } else if (k === 'ArrowLeft') A.seek(A.t - 600); else if (k === 'ArrowRight') A.seek(A.t + 600); else if (k === 'KeyH') document.body.classList.toggle('bare'); else if (k === 'KeyS') A.city.toggle(); else if (k === 'KeyF' && !e.ctrlKey) { document.body.classList.remove('bare'); this.sheet(false); $('q').focus(); } else if (k === 'KeyN') c.to({ az: 0 }, 0.7); else if (k === 'Equal' || k === 'NumpadAdd') c.zoom(0.7); else if (k === 'Minus' || k === 'NumpadSubtract') c.zoom(1.43); else return; e.preventDefault(); });
  }
  // список городов на телефоне
  sheet(on) { document.body.classList.toggle('sheet', on); $('now').setAttribute('aria-expanded', String(on)); if (on) { this.chase(false); this.app.find?.close(); $('lang').open = false; localStorage.setItem('hint', 9); $('hint').hidden = true; } }
  swipe() {
    const p = $('panel'); let y = null, d = 0; const h = p.querySelector('header'), up = () => { if (y === null) return; y = null; p.style.transition = p.style.transform = ''; if (d > 60) this.sheet(false); d = 0; };
    for (const e of [h, $('grip')]) { e.onpointerdown = (v) => { if (innerWidth <= 820) { y = v.clientY; d = 0; } }; }
    addEventListener('pointermove', (v) => { if (y === null) return; d = Math.max(0, v.clientY - y); p.style.transition = 'none'; p.style.transform = `translateY(${d}px)`; }); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  }
  // При пуске с нуля показываем на телефоне, какой кнопкой следить за волной
  chase(on) { clearTimeout(this.ct); on &&= innerWidth <= 820; $('chase').hidden = !on; if (on) { $('hint').hidden = true; this.ct = setTimeout(() => this.chase(false), 10000); } }
  // показываем до первого открытия списка, но не чаще чем в трёх заходах
  hint() { const n = +(localStorage.getItem('hint') || 0); if (innerWidth > 820 || n > 2) return; localStorage.setItem('hint', n + 1); setTimeout(() => { if (document.body.classList.contains('sheet') || this.app.find?.on || this.app.city.shown || !$('chase').hidden) return; $('hint').hidden = false; setTimeout(() => { $('hint').hidden = true; }, 12000); }, 1400); }
  bar() {
    const b = $('bar'), at = (e) => { const r = b.getBoundingClientRect(); return clamp((e.clientX - r.left) / r.width, 0, 1); }; const tip = (k) => { const t = this.x2t(k), near = this.pl.find((p) => Math.abs(this.t2x(p.arr) - k) < 0.006); $('tip').textContent = near ? `${hm(near.arr)} ${near.name}` : hm(t); $('tip').style.left = clamp(k * 100, 4, 96) + '%'; };
    let was = false; b.onpointerdown = (e) => { b.setPointerCapture(e.pointerId); b.classList.add('drag'); was = this.app.playing; this.app.playing = false; const k = at(e); tip(k); this.app.seek(this.x2t(k)); };
    b.onpointermove = (e) => { const k = at(e); tip(k); if (b.classList.contains('drag')) this.app.seek(this.x2t(k)); }; b.onpointerup = b.onpointercancel = () => { if (b.classList.contains('drag')) { b.classList.remove('drag'); this.app.playing = was; } };
    $('marks').append(...this.pl.map((p) => { const i = document.createElement('b'); i.style.left = this.t2x(p.arr) * 100 + '%'; return i; }));
  }
  // шкала чуть растянута в начале: там самое важное
  t2x(t) { return (t / this.end) ** 0.62; }
  x2t(x) { return x ** (1 / 0.62) * this.end; }
  hydro() { const c = $('hydro'), r = Math.min(2, devicePixelRatio), w = (c.width = c.clientWidth * r), h = (c.height = c.clientHeight * r), g = c.getContext('2d'), W = this.app.water; g.fillStyle = 'rgba(255,255,255,.13)'; g.beginPath(); g.moveTo(0, h); for (let x = 0; x <= w; x += 2) g.lineTo(x, h - (W.at(W.m.Q, Math.min(this.x2t(x / w), this.end - 1)) / W.Qm) ** 0.6 * h); g.lineTo(w, h); g.fill(); }
  speedUi() { for (const b of $('speed').children) b.setAttribute('aria-checked', String(+b.dataset.v === this.app.speed)); }
  followUi() { if (this.app.follow) this.chase(false); for (const b of ['follow', 'ride']) $(b).setAttribute('aria-pressed', String(this.app.follow)); $('follow').textContent = this.app.follow ? T.following : T.follow; }
  cityUi(on) { $('streets').setAttribute('aria-pressed', String(on)); $('key').hidden = !on; if (on) $('hint').hidden = true; }
  tick(t) {
    const A = this.app, W = A.water, p = A.ctl.p, key = `${Math.floor(t / 20)}|${A.playing}|${A.wait}`; $('compass').firstElementChild.style.transform = `rotate(${p.az}rad)`; const td = p.tilt > 0.3 ? '2D' : '3D'; if ($('tilt').textContent !== td) $('tilt').textContent = td;
    const x = this.t2x(t) * 100; $('fill').style.width = $('knob').style.left = x + '%'; if (key === this.key) return; this.key = key; document.body.classList.toggle('playing', A.playing); $('play').setAttribute('aria-label', A.playing ? T.pause : T.play); $('clock').textContent = hm(t); $('bar').setAttribute('aria-valuenow', Math.round(t)); $('bar').setAttribute('aria-valuetext', words(t));
    const q = W.at(W.m.Q, t), v = W.at(W.m.V, t), a = Math.max(0, W.at(W.m.area, t) - W.m.area[0]); $('s-q').textContent = q >= 1e4 ? f(T.flowK, { k: num(Math.round(q / 1e3)), n: num(Math.round(q / 1e3) * 1e3) }) : f(T.flow, { n: num(Math.round(q / 100) * 100) }); $('s-v').textContent = f(T.km3, { v: num2(v) }); $('s-a').textContent = f(T.km2, { v: num(Math.round(a)) });
    let cur = -1; this.pl.forEach((o, i) => { const w = t >= o.arr; if (w) cur = i; o.el.classList.toggle('wet', w); }); this.pl.forEach((o, i) => o.el.classList.toggle('cur', i === cur)); if (cur !== this.cur) { this.cur = cur; if (cur >= 0 && A.playing) this.pl[cur].el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
    const nx = this.pl[cur + 1], c = this.pl[cur], tf = W.m.breach.tf; let H, S; if (t < 1) { H = T.intact; S = T.press; } else if (c && t - c.arr < 700) { H = c.full; S = c.pct < 8 ? T.canals : f(T.entered, { d: num(c.depth), v: Math.round(c.speed * 3.6) }); } else if (t < tf) { H = T.eroding; S = nx ? f(T.nextIn, { n: nx.name, t: words(nx.arr - t) }) : ''; } else if (nx) { H = f(T.wave, { n: nx.full }); S = f(T.waveIn, { t: words(nx.arr - t) }); } else if (t < A.lakeAt) { H = f(T.wave, { n: T.lake }); S = f(T.waveIn, { t: words(A.lakeAt - t) }); } else { H = T.end; S = f(T.endSub, { a: num(Math.round(a)) }); }
    $('n-t').textContent = H; $('n-s').textContent = A.wait ? T.loadFlow : S; const im = data(`thumb/${(c && t - c.arr < 700 ? c : t < tf ? this.pl[0] : nx || c).id}.webp`); if ($('n-img').src !== im) $('n-img').src = im;
  }
  probe(o, x, y) { const e = $('probe'), up = innerWidth > 820 ? 0 : 54, W = innerWidth; if (!o) { e.hidden = true; return; } e.hidden = false; const h = `${(o.at || []).map((l) => `<i>${l.replace(/[<&]/g, (c) => `&#${c.charCodeAt(0)};`)}</i>`).join('')}<b>${o.title}</b>${o.lines.map((l) => `<span>${l}</span>`).join('')}`; if (e._h !== h) { e._h = h; $('p-t').innerHTML = h; e.w = e.offsetWidth / 2 + 8; e.t = e.offsetHeight + 26; } /* на телефоне не заходим на кнопки справа */ e.style.left = clamp(x, e.w, W - e.w - (up && 52)) + 'px'; e.style.top = Math.max(e.t + up, y) + 'px'; }
  progress(k, t) { $('load-b').style.width = k * 100 + '%'; if (t) $('load-t').textContent = t; }
  done() { $('load').classList.add('off'); setTimeout(() => $('load').remove(), 800); this.hint(); }
}
