// Узбекская кириллица получается из латиницы: node scripts/uz-cyrl.mjs → i18n/uz-cyrl.json
// Правьте i18n/uz.json и списки ниже, а не сам uz-cyrl.json.
import fs from 'node:fs';

// Остаётся латиницей: имена собственные, лицензии, теги и адреса, подстановки {t}
export const KEEP = /<[^>]+>|\{\w+\}|https?:\/\/\S+|Copernicus|Sentinel|OpenStreetMap|Overture Maps Foundation|WorldCover|ETOPO|NOAA|NASA|Blue Marble|Airbus Defence and Space GmbH|Froehlich|DLR e\.V\.|GLO|DEM|ESA|ODbL|CC BY 4\.0|WebGL|Ctrl|3D|(?<![\p{L}‘’])H(?![\p{L}‘’])/gu;
// Слова, где простая замена букв даёт неверное написание (начало слова → кириллица)
const WORDS = { relyef: 'рельеф', modeli: 'модели', modelda: 'моделда', model: 'модель', iyul: 'июль', 'e’lon': 'эълон', kanalizatsiya: 'канализация', panel: 'панел', ssenariy: 'сценарий' };
const UNITS = { m: 'м', km: 'км', s: 'с' };
const PAIR = { 'yo‘': 'йў', 'o‘': 'ў', 'g‘': 'ғ', sh: 'ш', ch: 'ч', yo: 'ё', yu: 'ю', ya: 'я', ye: 'е' };
const ONE = { a: 'а', b: 'б', d: 'д', e: 'е', f: 'ф', g: 'г', h: 'ҳ', i: 'и', j: 'ж', k: 'к', l: 'л', m: 'м', n: 'н', o: 'о', p: 'п', q: 'қ', r: 'р', s: 'с', t: 'т', u: 'у', v: 'в', x: 'х', y: 'й', z: 'з', '’': 'ъ', c: 'к', w: 'в' };
const cap = (s, up) => (up ? s[0].toUpperCase() + s.slice(1) : s);
const letters = (w) => { let o = ''; for (let i = 0; i < w.length;) { const l = w.toLowerCase(); let k = [3, 2].find((n) => PAIR[l.slice(i, i + n)]); if (k) { o += cap(PAIR[l.slice(i, i + k)], w[i] !== l[i]); i += k; continue; } let c = ONE[l[i]]; if (l[i] === 'e' && (i === 0 || /[aeiou‘]/.test(l[i - 1]))) c = 'э'; o += c ? cap(c, w[i] !== l[i]) : w[i]; i++; } return o; };
const word = (w) => { const l = w.toLowerCase(); for (const [a, b] of Object.entries(WORDS)) if (l.startsWith(a)) return cap(b, w[0] !== l[0]) + letters(w.slice(a.length)); return letters(w); };
export const toCyrl = (s) => { let o = '', i = 0; const conv = (t) => t.replace(/(?<=\{v\} |\{d\} |\{h\} |\{a\} |\d )(km|m)(?=[²³/]|[^\p{L}‘’]|$)|(?<=\/)s(?![\p{L}‘’])|[\p{L}‘’]+/gu, (w) => UNITS[w] || word(w)); for (const m of s.matchAll(KEEP)) { o += conv2(s, i, m.index, conv) + m[0]; i = m.index + m[0].length; } return o + conv2(s, i, s.length, conv); };
// единицы после подстановки: «{v} m» режется на куски, поэтому смотрим на соседний символ
function conv2(s, a, b, conv) { let t = s.slice(a, b); if (a && s[a - 1] === '}') t = t.replace(/^ (km|m)(?=[²³/]|[^\p{L}‘’]|$)/u, (_, u) => ' ' + UNITS[u]); return conv(t); }

if (process.argv[1]?.endsWith('uz-cyrl.mjs')) {
  const d = JSON.parse(fs.readFileSync('i18n/uz.json', 'utf8')), fixed = { lang: 'uz-Cyrl', path: 'uz-cyrl/', code: 'ЎЗ', own: 'Ўзбекча', og: 'uz_UZ', numbers: 'ru-RU', portfolio: d.portfolio };
  const walk = (v) => (typeof v === 'string' ? toCyrl(v) : Array.isArray(v) ? v.map(walk) : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)])));
  const out = Object.fromEntries(Object.entries(d).map(([k, v]) => [k, fixed[k] ?? walk(v)]));
  fs.writeFileSync('i18n/uz-cyrl.json', JSON.stringify(out, null, 2) + '\n');
  const left = JSON.stringify(out).replace(KEEP, ' ').replace(/"[^"]*":/g, ' ').match(/[A-Za-z]{2,}/g); console.log('готово, латиницы осталось:', [...new Set(left || [])].join(' ') || 'нет');
}
