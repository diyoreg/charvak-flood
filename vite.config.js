import { defineConfig } from 'vite';
import fs from 'node:fs'; import path from 'node:path'; import { createHash } from 'node:crypto';
import { LANGS, main, files } from './scripts/pages.mjs';

// Отпечаток содержимого в имени каждой папки и файла внутри data/: water/ → water-1a2b3c4d/, water.json → water-5e6f7a8b.json
const names = () => Object.fromEntries(fs.readdirSync('public/data').filter((n) => n[0] !== '.').map((n) => {
  const h = createHash('sha256'), p = path.join('public/data', n), dir = fs.statSync(p).isDirectory();
  for (const f of dir ? fs.readdirSync(p, { recursive: true }).sort() : ['']) { const q = path.join(p, f); if (fs.statSync(q).isFile() && !/(^|\/)\./.test(f)) h.update(f + '\0').update(fs.readFileSync(q)); }
  const e = path.extname(n), x = h.digest('hex').slice(0, 8); return [n, dir ? `${n}-${x}` : `${n.slice(0, -e.length)}-${x}${e}`];
}));
let NAMES = {}, out = 'dist'; const V = Date.now();

// index.html — шаблон. Из него получаются страницы на всех языках: /, /en/, /uz/ и другие, остальное добавляет files()
const dir = (l) => (l === 'ru' ? '' : l + '/'), MIME = { html: 'text/html', md: 'text/markdown', txt: 'text/plain', xml: 'application/xml' };
const pages = {
  name: 'pages', enforce: 'post',
  config: (_, { command }) => { if (command === 'build') NAMES = names(); return { define: { __DATA__: JSON.stringify(NAMES) } }; },
  configResolved(c) { out = c.build.outDir; },
  closeBundle() { for (const [a, b] of Object.entries(NAMES)) if (fs.existsSync(`${out}/data/${a}`)) fs.renameSync(`${out}/data/${a}`, `${out}/data/${b}`); },
  configureServer(s) {
    s.middlewares.use(async (q, r, n) => {
      const p = decodeURI(q.url.split('?')[0]).slice(1), l = LANGS.find((l) => p === dir(l)), f = p.endsWith('/') ? p + 'index.html' : p;
      try {
        if (l) { const { readFileSync } = await import('node:fs'); r.setHeader('Content-Type', 'text/html; charset=utf-8'); return r.end(await s.transformIndexHtml(q.url, main(l, readFileSync('index.html', 'utf8')))); }
        if (/\.(html|md|txt|xml)$/.test(f)) { const a = files(); if (a[f]) { r.setHeader('Content-Type', MIME[f.split('.').pop()] + '; charset=utf-8'); return r.end(a[f]); } }
      } catch (e) { return n(e); }
      n();
    });
  },
  generateBundle: { order: 'post', handler(_, bundle) {
    const t = bundle['index.html'].source; delete bundle['index.html'];
    for (const l of LANGS) this.emitFile({ type: 'asset', fileName: dir(l) + 'index.html', source: main(l, t).replace('data-v=""', `data-v="${V}"`).replaceAll('data/thumb/', `data/${NAMES.thumb}/`) });
    this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ v: V }) });
    for (const [f, c] of Object.entries(files())) this.emitFile({ type: 'asset', fileName: f, source: c });
  } },
};
export default defineConfig({ base: './', plugins: [pages], worker: { format: 'es' }, build: { target: 'es2022', chunkSizeWarningLimit: 900 } });
