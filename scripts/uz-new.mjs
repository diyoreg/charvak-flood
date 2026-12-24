// Обновлённая узбекская латиница (закон № ЎРҚ-1184 от 21 октября 2026, https://lex.uz/uz/docs/8548754):
// Sh → Ş, Ch → Ç, O‘ → Ö, G‘ → Ğ. Апостроф в словах вроде ma’no остаётся, ng и ts пишутся как раньше.
// node scripts/uz-new.mjs → i18n/uz-new.json и public/data/city/uz-new.bin. Правьте uz.json, а не их.
import fs from 'node:fs'; import { gunzipSync, gzipSync } from 'node:zlib'; import { KEEP } from './uz-cyrl.mjs';
const PAIR = { sh: 'ş', ch: 'ç', 'o‘': 'ö', 'g‘': 'ğ' }, SAFE = new RegExp(KEEP.source + '|Tashkent City', 'gu');
const conv = (s) => s.replace(/sh|ch|[og]‘/gi, (m) => { const c = PAIR[m.toLowerCase()]; return m[0] === m[0].toLowerCase() ? c : c.toUpperCase(); });
export const toNew = (s) => { let o = '', i = 0; for (const m of s.matchAll(SAFE)) { o += conv(s.slice(i, m.index)) + m[0]; i = m.index + m[0].length; } return o + conv(s.slice(i)); };

if (process.argv[1]?.endsWith('uz-new.mjs')) {
  const d = JSON.parse(fs.readFileSync('i18n/uz.json', 'utf8')), fixed = { lang: 'uz-Latn-x-2026', hreflang: 'uz-Latn-UZ', path: 'uz-new/', code: 'ÖZ', own: 'Özbekça', note: 'yangi alifbo', portfolio: d.portfolio };
  const walk = (v) => (typeof v === 'string' ? toNew(v) : Array.isArray(v) ? v.map(walk) : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)])));
  const out = { ...fixed, ...Object.fromEntries(Object.entries(d).filter(([k]) => !(k in fixed)).map(([k, v]) => [k, walk(v)])) };
  fs.writeFileSync('i18n/uz-new.json', JSON.stringify(out, null, 2) + '\n');
  const dir = 'public/data/city/', names = gunzipSync(fs.readFileSync(dir + 'uz.bin')).toString().split('\n').map(toNew), b = gzipSync(names.join('\n'), { level: 9 }); b[9] = 3; fs.writeFileSync(dir + 'uz-new.bin', b);
  const old = [JSON.stringify(out), ...names].join('\n').replace(SAFE, ' ').match(/[\p{L}‘’]*(?:sh|ch|[og]‘)[\p{L}‘’]*/giu); console.log(names.length, 'названий; старых букв осталось:', [...new Set(old || [])].join(' ') || 'нет');
}
