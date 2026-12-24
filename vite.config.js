import { defineConfig } from 'vite';
import { LANGS, main, files } from './scripts/pages.mjs';

// index.html — шаблон. Из него получаются /, /en/, /uz/ и /uz-cyrl/, остальное добавляет files()
const dir = (l) => (l === 'ru' ? '' : l + '/'), MIME = { html: 'text/html', md: 'text/markdown', txt: 'text/plain', xml: 'application/xml' };
const pages = {
  name: 'pages', enforce: 'post',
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
    for (const l of LANGS) this.emitFile({ type: 'asset', fileName: dir(l) + 'index.html', source: main(l, t) });
    for (const [f, c] of Object.entries(files())) this.emitFile({ type: 'asset', fileName: f, source: c });
  } },
};
export default defineConfig({ base: './', plugins: [pages], worker: { format: 'es' }, build: { target: 'es2022', chunkSizeWarningLimit: 900 } });
