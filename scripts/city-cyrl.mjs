// Названия улиц и кварталов Ташкента узбекской кириллицей: node scripts/city-cyrl.mjs → public/data/city/uz-cyrl.bin
import fs from 'node:fs'; import { gunzipSync, gzipSync } from 'node:zlib'; import { toCyrl } from './uz-cyrl.mjs';
const dir = 'public/data/city/', src = gunzipSync(fs.readFileSync(dir + 'uz.bin')).toString().split('\n');
// Квартал «C-4» по-узбекски латиницей — это «Ц-4», остальное переводится по общим правилам
// и фамилии на «-аев» пишутся через «е»
const out = src.map((s) => toCyrl(s.replace(/\bC-?(?=\d)/g, 'Ц-').replace(/\bH\./g, 'Ҳ.')).replace(/(?<=[аоуиўё])э(?=ва?(?![\p{L}]))/gu, 'е'));
const b = gzipSync(out.join('\n'), { level: 9 }); b[9] = 3; fs.writeFileSync(dir + 'uz-cyrl.bin', b);
console.log(out.length, 'названий,', Math.round(b.length / 1e3), 'КБ; с латиницей:', out.filter((s) => /[A-Za-z]/.test(s)).slice(0, 20).join(' | ') || 'нет');
