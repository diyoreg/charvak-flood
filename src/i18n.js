// Тексты страницы лежат в ней самой: сборка кладёт в <script id="i18n"> словарь нужного языка
const D = JSON.parse(document.getElementById('i18n').textContent), nf = new Intl.NumberFormat(D.numbers, { maximumFractionDigits: 1 }), nf2 = new Intl.NumberFormat(D.numbers, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const T = D.ui, PLACES = D.places, LABELS = D.labels, num = (v) => nf.format(v), num2 = (v) => nf2.format(v);
export const f = (s, v) => s.replace(/\{(\w+)\}/g, (_, k) => v[k]);
export const ROOT = new URL(document.documentElement.dataset.root, location.href).href;
export const hm = (s) => { const m = Math.floor(s / 60 + 0.01); return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; };
export const words = (s) => { const m = Math.round(s / 60), h = Math.floor(m / 60), r = m % 60; return [h && f(T.h, { h }), (r || !h) && f(T.min, { m: r })].filter(Boolean).join(' '); };
