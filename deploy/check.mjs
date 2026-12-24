// node deploy/check.mjs before|after — защита от старого кэша у посетителей.
// before: файлы из assets/, data/ и fonts/ браузер хранит год, значит, под прежним именем должно лежать прежнее содержимое.
// after: ждём, пока новая версия разойдётся по серверам, и сверяем то, что отдаёт сайт, со сборкой.
import fs from 'node:fs'; import path from 'node:path';
import { SITE } from '../scripts/pages.mjs';
const [, , mode, now = 'dist', was = '.deploy'] = process.argv, site = SITE.replace(/\/$/, ''), wait = (ms) => new Promise((r) => setTimeout(r, ms));
const list = (r, d = '') => (fs.existsSync(path.join(r, d)) ? fs.readdirSync(path.join(r, d), { recursive: true }) : []).map((f) => path.join(d, f)).filter((f) => fs.statSync(path.join(r, f)).isFile() && !/(^|\/)\./.test(f));
const read = (r, f) => fs.readFileSync(path.join(r, f)), fail = (s) => { console.error('СТОП: ' + s); process.exit(1); };

if (mode === 'before') {
  const plain = fs.readdirSync(path.join(now, 'data')).filter((n) => n[0] !== '.' && !/-[0-9a-f]{8}(\.\w+)?$/.test(n)); if (plain.length) fail('в data/ есть имена без отпечатка: ' + plain.join(', '));
  let n = 0; const bad = ['assets', 'data', 'fonts'].flatMap((d) => list(was, d)).filter((f) => fs.existsSync(path.join(now, f)) && ++n && !read(was, f).equals(read(now, f)));
  if (bad.length) fail(`содержимое изменилось, а имя осталось прежним, у посетителей останется старый файл: ${bad.slice(0, 5).join(', ')}${bad.length > 5 ? ` и ещё ${bad.length - 5}` : ''}`);
  console.log(`имена и содержимое сходятся, общих с прошлой версией файлов ${n}`);
} else {
  const { v } = JSON.parse(read(now, 'version.json')), t0 = Date.now(); let ok = 0;
  while (ok < 6) { if (Date.now() - t0 > 360000) fail('новая версия не появилась за 6 минут'); const r = await fetch(`${site}/version.json?${Date.now()}`, { cache: 'no-store' }).then((r) => r.json()).catch(() => ({})); ok = r.v === v ? ok + 1 : 0; await wait(ok ? 1000 : 3000); }
  console.log(`новая версия на месте через ${Math.round((Date.now() - t0) / 1000)} с`);
  // страницы, код и всё, без чего карта не запустится; тайлы и здания — выборочно
  const all = list(now).filter((f) => f !== '_headers'), few = all.filter((f, i) => !/data\/(img|dem|bld)-/.test(f) || i % 40 === 0); let bad = few;
  for (let k = 0; k < 5 && bad.length; k++) { if (k) await wait(8000); const next = [], q = [...bad]; await Promise.all(Array.from({ length: 6 }, async () => { for (let f; (f = q.pop());) { const r = await fetch(`${site}/${f.replace(/(^|\/)index\.html$/, '$1')}`).catch(() => null); if (!r?.ok || !Buffer.from(await r.arrayBuffer()).equals(read(now, f))) next.push(f); } })); bad = next; }
  if (bad.length) fail(`сайт отдаёт не то, что в сборке: ${bad.slice(0, 8).join(', ')} (всего ${bad.length})`);
  console.log(`проверено файлов: ${few.length}, всё совпадает`);
}
