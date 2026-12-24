// Поиск не зависит от письма: «Чиланзар», «Chilonzor», «Çilonzor» и «чилонзор» приводятся к одному виду
const M = { а: 'a', б: 'b', в: 'v', г: 'g', ғ: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'j', з: 'z', и: 'i', й: 'y', к: 'k', қ: 'k', л: 'l', м: 'm', н: 'n', о: 'o', ў: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ҳ: 'h', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sh', ъ: '', ы: 'i', ь: '', э: 'e', ю: 'yu', я: 'ya', ş: 'sh', ç: 'ch', q: 'k', x: 'h', w: 'v' };
export const fold = (s) => s.toLowerCase().normalize('NFC').replace(/[‘’ʻʼ'`´]/g, '').replace(/[а-яёўқғҳşçqxw]/g, (c) => M[c] ?? c).normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/c(?!h)/g, 'ts').replace(/kh/g, 'h').replace(/gh/g, 'g').replace(/dzh|dj/g, 'j').replace(/zh/g, 'j').replace(/([a-z])(?=\d)|(\d)(?=[a-z])/g, '$1$2 ').replace(/[^a-z0-9]+/g, ' ').replace(/([a-z])\1+/g, '$1').replace(/iy(?= |$)/g, 'i').trim();
// Все написания одного названия: « слово слово … ». «Ё» набирают и как «е»
export const key = (names) => ` ${[...new Set(names.flatMap((n) => (n.includes('ё') ? [n, n.replace(/ё/g, 'е')] : [n]).flatMap((s) => fold(s).split(' '))))].join(' ')} `, soft = (k) => ` ${k.trim().split(' ').map(rough).join(' ')} `;
// Грубый вид для второй попытки: «о» и «а», «е» и «и» путают чаще всего
export const rough = (s) => s.replace(/y/g, '').replace(/o/g, 'a').replace(/e/g, 'i').replace(/([a-z])\1+/g, '$1');
// Слова «улица», «район» и подобные помогают, но не обязательны
const KIND = new Set('ul ulitsa street str st kocha kochasi kochasida prospekt prospekti prosp pr avenue ave shoh proezd otish passage tupik berk dead end tor lane pereulok per rayon tuman tumani district mahalya mahala mahalasi mahalla kvartal daha dahasi masiv masivi mikrorayon mkr gorod shahar shahri dom uy kv y ya i chi yuli yoli yul yol'.split(' '));
// Расстояние от запроса до начала слова: сколько букв надо исправить
const typo = (q, w, max) => { let p = Array.from({ length: w.length + 1 }, (_, i) => i); for (let i = 1; i <= q.length; i++) { const c = [i]; let m = i; for (let j = 1; j <= w.length; j++) m = Math.min(m, c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (q[i - 1] !== w[j - 1]))); if (m > max) return 9; p = c; } return Math.min(...p.slice(Math.max(0, q.length - max))); };

// keys — названия в виде « слово слово … », возвращает [номер, штраф] от лучших к худшим
export function seek(keys, roughs, text) {
  const all = fold(text).split(' ').filter(Boolean); if (!all.length) return { hits: [] }; const main = all.filter((t) => !KIND.has(t)), base = main.length ? main : all;
  const pass = (T) => {
    const out = []; keys.forEach((k, i) => { let s = 0; for (const t of T) { if (k.includes(` ${t} `)) continue; if (k.includes(' ' + t)) { s += /\d/.test(t) ? 30 : 1; continue; } s = -1; break; } if (s >= 0) { for (const t of all) if (KIND.has(t) && !T.includes(t) && !k.includes(' ' + t)) s += 0.4; out.push([i, s]); } });
    const R = T.map((t) => (/\d/.test(t) ? t : rough(t))).filter(Boolean); if (R.length && R.every((t) => t.length > 1 || /\d/.test(t))) { const have = new Set(out.map((o) => o[0])); roughs.forEach((k, i) => { if (!have.has(i) && R.every((t) => k.includes(/\d/.test(t) ? ` ${t} ` : ' ' + t))) out.push([i, 4 + (R.every((t) => k.includes(` ${t} `)) ? 0 : 1)]); }); }
    if (!out.length) keys.forEach((k, i) => { if (T.every((t) => k.includes(t))) out.push([i, 7]); });
    if (!out.length && R.some((t) => t.length > 3)) roughs.forEach((k, i) => { const W = k.trim().split(' '); let s = 0; for (const t of R) { const max = t.length > 6 ? 2 : t.length > 3 ? 1 : 0; let b = 9; for (const w of W) { b = Math.min(b, max ? typo(t, w, max) : w.startsWith(t) ? 0 : 9); if (!b) break; } if (b > max) return; s += b; } out.push([i, 10 + s * 3]); });
    return out;
  };
  let hits = pass(base), house = false; const words = base.filter((t, i) => !/^\d+$/.test(t) && !(t.length === 1 && /^\d+$/.test(base[i - 1] || '')));
  // «Лутфкор 25»: домов на карте нет, ищем саму улицу
  if (!hits.length && words.length && words.length < base.length) { hits = pass(words); house = hits.length > 0; } return { hits, house };
}
