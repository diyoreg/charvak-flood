import earcut from 'earcut';
import { key, soft } from './fold.js';

let W = null;            // описание сетки воды
let cells = null;        // индексы мокрых ячеек в сетке
let step = null;         // шаг квантования по ячейкам
const chunks = new Map();
const HI = new Uint16Array(2048), LO = new Uint16Array(4097);
const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);
function half(v) {
  if (v === 0) return 0;
  f32[0] = v; const x = u32[0], e = ((x >>> 23) & 255) - 112;
  if (e <= 0) return e < -10 ? 0 : ((x & 0x7fffff) | 0x800000) >> (14 - e);
  return (e << 10) | ((x >>> 13) & 1023);
}
for (let i = 0; i < 2048; i++) HI[i] = half(i);
for (let i = 0; i <= 4096; i++) LO[i] = half(i / 4096);

// Хостинг не сжимает .bin сам, поэтому на сервере под этим именем лежит gzip: узнаём его по первым байтам
const unzip = async (b) => {
  if (b[0] !== 0x1f || b[1] !== 0x8b) return b;
  if (typeof DecompressionStream === 'undefined') return (await import('three/examples/jsm/libs/fflate.module.js')).gunzipSync(b);
  return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
};
// «404» времён выкладки мог осесть в кэше браузера, поэтому повторяем мимо него, а страница тем временем проверит, не вышла ли новая версия
const ask = async (u, n) => { const r = await fetch(u, n ? { cache: 'reload' } : undefined); if (r.ok) return r; postMessage({ bad: u }); throw new Error(u + ' ' + r.status); };
const get = async (u, n = 0) => {
  try { const r = await ask(u, n); return await unzip(new Uint8Array(await r.arrayBuffer())); }
  catch (e) { if (n > 3) throw e; await new Promise((r) => setTimeout(r, 400 * 2 ** n)); return get(u, n + 1); }
};

function dem(buf) {
  const f = new Float32Array(buf.buffer.slice(0, 12)), base = f[0], st = f[1], n = 257, N = n * n;
  const h = new Float32Array(N), v = new Int32Array(N);
  for (let y = 0, k = 0; y < n; y++) for (let x = 0; x < n; x++, k++) {
    const z = buf[12 + k] | (buf[12 + N + k] << 8), r = z & 1 ? -((z + 1) >> 1) : z >> 1;
    v[k] = r + (x && y ? v[k - 1] + v[k - n] - v[k - n - 1] : x ? v[k - 1] : y ? v[k - n] : 0);
    h[k] = v[k] * st;
  }
  return { h, base, max: f[2] };
}
function normals(h, cell) {
  const n = 257, o = new Uint8Array(n * n * 2);
  for (let y = 0, k = 0; y < n; y++) for (let x = 0; x < n; x++, k++) {
    const x0 = x ? 1 : 0, x1 = x < 256 ? 1 : 0, y0 = y ? n : 0, y1 = y < 256 ? n : 0;
    const gx = (h[k + x1] - h[k - x0]) / (cell * (x0 + x1)), gz = (h[k + y1] - h[k - y0]) / (cell * ((y0 + y1) / n));
    const l = 1 / Math.sqrt(1 + gx * gx + gz * gz);
    o[k * 2] = 127.5 - gx * l * 127; o[k * 2 + 1] = 127.5 - gz * l * 127;
  }
  return o;
}

async function chunk(c) {
  if (chunks.has(c)) { const p = chunks.get(c); chunks.delete(c); chunks.set(c, p); return p; }
  const p = (async () => {
    const b = await get(`${W.url}w${c}.bin`), n = W.cells, F = b.length / 2 / n, N = n * F, o = new Uint16Array(N), pred = W.pred[c];
    let k = 0;
    for (let f = 0; f < F; f++) {
      let left = 0;
      for (let i = 0; i < n; i++, k++) {
        const z = b[k] | (b[N + k] << 8); let r = z & 1 ? -((z + 1) >> 1) : z >> 1;
        if (f === 0) { left += r; o[k] = left; }
        else { if (pred) { r += left; left = r; } o[k] = o[k - n] + r; }
      }
    }
    return o;
  })();
  chunks.set(c, p); p.catch(() => chunks.get(c) === p && chunks.delete(c));
  p.catch(() => chunks.delete(c));
  while (chunks.size > W.keep) chunks.delete(chunks.keys().next().value);
  return p;
}
async function frame(f) {
  const c = Math.floor(f / W.chunk), a = await chunk(c), n = W.cells, off = (f - c * W.chunk) * n;
  const out = new Uint16Array(W.ns * W.nc * 2);
  for (let i = 0; i < n; i++) {
    const w = a[off + i] * step[i], h = Math.floor(w), k = cells[i] * 2;
    out[k] = HI[h]; out[k + 1] = LO[((w - h) * 4096) | 0];
  }
  return out;
}

function buildings(b) {
  const dv = new DataView(b.buffer), n = dv.getUint32(0, true), nv = dv.getUint32(4, true), z0 = dv.getFloat32(8, true);
  const u = (o, l) => new Uint16Array(b.buffer.slice(o, o + l * 2));
  let o = 12; const cx = u(o, n); o += n * 2; const cy = u(o, n); o += n * 2; const zb = u(o, n); o += n * 2; const cs = u(o, n); o += n * 2;
  const vv = new Int16Array(b.buffer.slice(o, o + nv * 4)); o += nv * 4; const ht = b.subarray(o, o + n); o += n; const cnt = b.subarray(o, o + n);
  const pos = new Float32Array(nv * 2 * 3), att = new Uint8Array(nv * 2 * 4), col = new Float32Array(nv * 2); const idx = [];
  let v = 0, q = 0;
  for (let i = 0; i < n; i++) {
    const m = cnt[i], x = cx[i] / 20, z = cy[i] / 20, y = zb[i] / 10 - 1.2, hsh = (cx[i] * 31 + cy[i] * 17) & 255, ring = [];
    const c = cs[i] === 65535 ? 1e6 : cs[i];
    for (let k = 0; k < m; k++) {
      const px = x + vv[v + k] / 10, pz = z - vv[v + nv + k] / 10; ring.push(px, pz);
      for (let t = 0; t < 2; t++) {
        const w = q + k + t * m; pos[w * 3] = px; pos[w * 3 + 1] = y; pos[w * 3 + 2] = pz;
        att[w * 4] = t ? ht[i] : 0; att[w * 4 + 1] = hsh; att[w * 4 + 2] = t ? 255 : 0; att[w * 4 + 3] = ht[i]; col[w] = c;
      }
    }
    for (let k = 0; k < m; k++) { const a = q + k, c2 = q + (k + 1) % m; idx.push(a, c2, a + m, c2, c2 + m, a + m); }
    if (m === 4) idx.push(q + m, q + m + 1, q + m + 2, q + m, q + m + 2, q + m + 3);
    else { const t = earcut(ring); for (let k = 0; k < t.length; k += 3) idx.push(q + m + t[k], q + m + t[k + 2], q + m + t[k + 1]); }
    v += m; q += m * 2;
  }
  return { pos, att, col, idx: q > 65535 ? new Uint32Array(idx) : new Uint16Array(idx), z0, n };
}

const api = {
  async dem({ url, cell }) { const d = dem(await get(url)), nrm = normals(d.h, cell); return [{ ...d, nrm }, [d.h.buffer, nrm.buffer]]; },
  async img({ url, green }) {
    const r = await ask(url).catch(() => ask(url, 1));
    const bmp = await createImageBitmap(await r.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    let g = null;
    if (green && typeof OffscreenCanvas !== 'undefined') {
      const c = new OffscreenCanvas(512, 512).getContext('2d', { willReadFrequently: true }); c.drawImage(bmp, 0, 0); const d = c.getImageData(0, 0, 512, 512).data; g = new Uint8Array(d.buffer);
      for (let i = 0; i < g.length; i += 4) { const R = g[i], G = g[i + 1], B = g[i + 2], l = R * 0.3 + G * 0.6 + B * 0.1, v = G - Math.max(R, B); g[i + 3] = l < 122 && v > 3 ? Math.min(240, (v - 1) * 13 * (l < 90 ? 1 : (122 - l) / 32)) : 0; }
    }
    return [{ bmp, green: g }, g ? [bmp, g.buffer] : [bmp]];
  },
  async water({ url, meta, keep }) {
    W = { ...meta, url, keep };
    const [mb, sb, ab, fb, pb, tb] = await Promise.all(['mask.bin', 'step.bin', 'arr.bin', 'flow.bin', 'peak.bin', 'tpeak.bin'].map((n) => get(url + n)));
    cells = new Uint32Array(W.cells); let q = 0;
    for (let i = 0, N = W.ns * W.nc; i < N; i++) if (mb[i >> 3] & (1 << (i & 7))) cells[q++] = i;
    step = Float32Array.from(sb, (s) => 0.04 * 2 ** s);
    const N = W.ans * W.anc, arr = new Uint16Array(N), raw = new Uint16Array(N);
    for (let y = 0, k = 0; y < W.anc; y++) { let p = 0; for (let x = 0; x < W.ans; x++, k++) { p = (p + (ab[k] | (ab[N + k] << 8))) & 0xffff; raw[k] = p === 65535 ? 30000 : p; arr[k] = half(raw[k]); } }
    const M = W.ns * W.nc, flow = new Uint8Array(M * 4);
    for (let k = 0; k < M; k++) for (let c = 0; c < 4; c++) flow[k * 4 + c] = fb[k + c * M];
    // пик: уровень (целая и дробная части) и время, чтобы ил ложился только там, где вода действительно была
    const peak = new Uint16Array(M * 4); let pv = 0;
    for (let i = 0, n = W.cells; i < n; i++) { const z = pb[i] | (pb[n + i] << 8); pv += z & 1 ? -((z + 1) >> 1) : z >> 1; const w = pv * 0.05, h = Math.floor(w), k = cells[i] * 4; peak[k] = HI[h]; peak[k + 1] = LO[((w - h) * 4096) | 0]; peak[k + 2] = half(tb[i] * 100); }
    return [{ arr, raw, flow, peak }, [arr.buffer, raw.buffer, flow.buffer, peak.buffer]];
  },
  async frame({ f }) { const a = await frame(f); return [a, [a.buffer]]; },
  // дальний рельеф: высота и нормаль в половинной точности
  async far({ url, n, step, cell }) {
    const b = await get(url), N = n * n, h = new Int16Array(N), t = new Uint16Array(N * 4), f = new Float32Array(1), u = new Uint32Array(f.buffer);
    const half = (v) => { f[0] = v; const x = u[0], s = (x >>> 16) & 0x8000, e = ((x >>> 23) & 255) - 112; if (e <= 0) return s; return s | (e << 10) | ((x >>> 13) & 1023); };
    for (let y = 0, k = 0; y < n; y++) for (let x = 0; x < n; x++, k++) { const z = b[k] | (b[N + k] << 8), r = z & 1 ? -((z + 1) >> 1) : z >> 1; h[k] = r + (x ? h[k - 1] : 0) + (y ? h[k - n] : 0) - (x && y ? h[k - n - 1] : 0); }
    for (let y = 0, k = 0; y < n; y++) for (let x = 0; x < n; x++, k++) { const l = x ? 1 : 0, r = x < n - 1 ? 1 : 0, a = y ? n : 0, c = y < n - 1 ? n : 0, gx = ((h[k + r] - h[k - l]) * step) / (cell * (l + r)), gz = ((h[k + c] - h[k - a]) * step) / (cell * ((a + c) / n)), m = 1 / Math.sqrt(1 + gx * gx + gz * gz); t[k * 4] = half(h[k] * step); t[k * 4 + 1] = half(-gx * m); t[k * 4 + 2] = half(-gz * m); }
    return [{ h, tex: t }, [h.buffer, t.buffer]];
  },
  async warm({ c }) { await chunk(c); return [true, []]; },
  // Улицы Ташкента: заголовок JSON, дальше координаты по байтам (разности, zigzag). Куски 5 км × (главные, средние, мелкие улицы)
  async city({ url, names }) {
    const [b, t] = await Promise.all([get(url), get(names)]), H = b[0] | (b[1] << 8) | (b[2] << 16), head = JSON.parse(new TextDecoder().decode(b.subarray(4, 4 + H))), n = head.n, p = new Float32Array(n * 3), [nm, cl, cnt] = head.lines, L = nm.length, all = [...cnt, ...head.dist.flatMap((d) => d.ring)], off = new Uint32Array(all.length + 1), box = new Float32Array(L * 4), G = new Map();
    for (let i = 0; i < all.length; i++) off[i + 1] = off[i] + all[i];
    for (let c = 0; c < 3; c++) for (let i = 0, k = 0, o = 4 + H + c * 3 * n; i < all.length; i++) for (let e = off[i + 1], v = 0; k < e; k++) { const z = b[o + k] | (b[o + n + k] << 8) | (b[o + 2 * n + k] << 16); v += z & 1 ? -((z + 1) >> 1) : z >> 1; p[k * 3 + [0, 2, 1][c]] = c === 2 ? v / 5 : v; }
    for (let i = 0; i < L; i++) {
      const B = [1e9, 1e9, -1e9, -1e9], g = cl[i] < 3 || cl[i] === 9 ? 0 : cl[i] - 2;
      for (let k = off[i], s = 0; k < off[i + 1]; k++) {
        const x = p[k * 3], z = p[k * 3 + 2]; B[0] = Math.min(B[0], x); B[1] = Math.min(B[1], z); B[2] = Math.max(B[2], x); B[3] = Math.max(B[3], z); if (k + 1 === off[i + 1]) break;
        const x1 = p[k * 3 + 3], z1 = p[k * 3 + 5], key = `${Math.floor((x + x1) / 10240)},${Math.floor((z + z1) / 10240)},${g}`; let o = G.get(key); if (!o) G.set(key, o = { g, a: [], lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9] });
        for (const j of [k, k + 1]) for (let c = 0; c < 3; c++) { const v = p[j * 3 + c]; if (v < o.lo[c]) o.lo[c] = v; if (v > o.hi[c]) o.hi[c] = v; }
        o.a.push(x, p[k * 3 + 1], z, cl[i], x1, p[k * 3 + 4], z1, s); s += Math.hypot(x1 - x, z1 - z);
      } box.set(B, i * 4);
    }
    const parts = [...G.values()].map((o) => ({ ...o, a: Float32Array.from(o.a) }));
    return [{ p, off, box, parts, name: Uint16Array.from(nm), cls: Uint8Array.from(cl), areas: head.areas, dist: head.dist, names: new TextDecoder().decode(t).split('\n') }, [p.buffer, off.buffer, box.buffer, ...parts.map((o) => o.a.buffer)]];
  },
  // названия на трёх языках для поиска
  async names({ urls }) { const L = await Promise.all(urls.map(async (u) => new TextDecoder().decode(await get(u)).split('\n'))), k = L[0].map((_, i) => key(L.map((a) => a[i]))); return [[k, k.map(soft)], []]; },
  async bld({ url }) { const r = buildings(await get(url)); return [r, [r.pos.buffer, r.att.buffer, r.col.buffer, r.idx.buffer]]; },
};
onmessage = async ({ data: { id, fn, arg } }) => {
  try { const [res, tr] = await api[fn](arg); postMessage({ id, res }, tr); } catch (e) { postMessage({ id, err: String(e) }); }
};
