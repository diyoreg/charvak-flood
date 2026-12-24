// Небольшой пул воркеров. Вода живёт в отдельном воркере: там состояние (распакованные куски).
const make = () => {
  const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }), wait = new Map(); let id = 0;
  w.onmessage = ({ data }) => { const p = wait.get(data.id); wait.delete(data.id); data.err ? p[1](new Error(data.err)) : p[0](data.res); };
  return { call: (fn, arg) => new Promise((a, b) => { wait.set(++id, [a, b]); w.postMessage({ id, fn, arg }); }), load: () => wait.size };
};
const pool = Array.from({ length: Math.min(3, Math.max(1, (navigator.hardwareConcurrency || 4) - 2)) }, make);
export const run = (fn, arg) => pool.reduce((a, b) => (b.load() < a.load() ? b : a)).call(fn, arg);
export const water = make();
