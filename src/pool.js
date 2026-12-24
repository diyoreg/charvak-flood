// Небольшой пул воркеров. Вода живёт в отдельном воркере: там состояние (распакованные куски).
import src from './worker.js?worker&url';
import { fresh } from './fresh.js';

const make = () => {
  const w = new Worker(src, { type: 'module' }), wait = new Map(); let id = 0, live = false;
  w.onerror = () => live || window.again?.(new URL(src, location).href);
  w.onmessage = ({ data }) => { live = true; if (data.bad) return fresh(); const p = wait.get(data.id); wait.delete(data.id); data.err ? p[1](new Error(data.err)) : p[0](data.res); };
  return { call: (fn, arg) => new Promise((a, b) => { wait.set(++id, [a, b]); w.postMessage({ id, fn, arg }); }), load: () => wait.size };
};
const pool = Array.from({ length: Math.min(3, Math.max(1, (navigator.hardwareConcurrency || 4) - 2)) }, make);
export const run = (fn, arg) => pool.reduce((a, b) => (b.load() < a.load() ? b : a)).call(fn, arg);
export const water = make();
