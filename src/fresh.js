import { ROOT } from './i18n.js';
// Вкладка могла остаться от прошлой версии. Сверяемся с сервером и, если вышла новая, перезагружаемся на том же месте.
const mine = +document.documentElement.dataset.v; let last = 0, keep = null;
export const onFresh = (f) => { keep = f; };
export async function fresh(gap = 5000) {
  const now = Date.now(); if (!mine || now - last < gap) return; last = now;
  try {
    const { v } = await (await fetch(`${ROOT}version.json?${now}`, { cache: 'no-store' })).json(); if (!(v > mine)) return;
    // не больше трёх попыток на версию: пока выкладка идёт, сервер может отвечать вперемешку
    const [w, n, t] = JSON.parse(sessionStorage.getItem('fresh') || '[]'), k = w === v ? n : 0; if (k > 2 || (k && now - t < 12000)) return;
    sessionStorage.setItem('fresh', JSON.stringify([v, k + 1, now])); keep?.(); location.reload();
  } catch { }
}
fresh(0); addEventListener('online', () => fresh()); addEventListener('pageshow', (e) => e.persisted && fresh()); document.addEventListener('visibilitychange', () => document.hidden || fresh());
