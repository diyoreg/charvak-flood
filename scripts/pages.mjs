// Собирает страницы на всех языках и всё, что нужно поисковикам и ИИ-агентам.
// Используется из vite.config.js: и в разработке, и при сборке.
import fs from 'node:fs'; import path from 'node:path'; import { toCyrl } from './uz-cyrl.mjs'; import { toNew } from './uz-new.mjs';
const root = path.join(import.meta.dirname, '..'), read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
export const SITE = 'https://charvak.diyoreg.com/', REPO = 'https://github.com/diyoreg/charvak-flood', TG = 'https://t.me/diyoreg', INDEXNOW = 'b7d1f0c94e6a4b7f9a53c2e8d6410f3b';
// Счётчик Cloudflare Web Analytics, без cookies. Он принимает данные только со своего адреса, поэтому в разработке и на запасном адресе не загружается.
const COUNTER = 'b1ec5d9bd70045159f7f5d8dc2a399f9';
export const LANGS = ['ru', 'en', 'uz', 'uz-new', 'uz-cyrl'];
const dict = () => Object.fromEntries(LANGS.map((l) => [l, JSON.parse(read(`i18n/${l}.json`))])), places = () => JSON.parse(read('public/data/places.json'));
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'), json = (o) => JSON.stringify(o).replace(/</g, '\\u003c');
const fill = (s, v) => s.replace(/\{(\w+)\}/g, (m, k) => v[k] ?? m), today = () => new Date().toISOString().slice(0, 10);
const hm = (s) => { const m = Math.floor(s / 60 + 0.01); return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; };
const words = (D, s) => { const m = Math.floor(s / 60 + 0.01), h = Math.floor(m / 60), r = m % 60; return [h && fill(D.ui.h, { h }), (r || !h) && fill(D.ui.min, { m: r })].filter(Boolean).join(' '); };
const num = (D, v) => new Intl.NumberFormat(D.numbers, { maximumFractionDigits: 1 }).format(v), deep = (d) => (d < 10 ? d : Math.round(d));
const hl = (D) => D.hreflang || D.lang, url = (D, page = '') => SITE + D.path + page, by = (D) => `by <a href="${TG}" target="_blank" rel="me noopener">@diyoreg</a> &amp; Claude :)<br><a href="${D.portfolio}" target="_blank" rel="author noopener">${esc(D.html.other)}</a>`;
const vars = (D, P) => Object.fromEntries(P.map((p) => [p.id, words(D, p.arr)]));

function head(D, all, page) {
  const M = page ? D.model : D, u = url(D, page), alt = Object.values(all), img = SITE + 'cover.jpg';
  return `<title>${esc(M.title)}</title>
<meta name="description" content="${esc(M.desc)}">
<meta name="keywords" content="${esc(D.keywords)}">
<meta name="robots" content="index,follow,max-image-preview:large,max-snippet:-1,max-video-preview:-1">
<meta name="author" content="@diyoreg">
<link rel="canonical" href="${u}">
${alt.map((a) => `<link rel="alternate" hreflang="${hl(a)}" href="${url(a, page)}">`).join('\n')}
<link rel="alternate" hreflang="uz" href="${url(all.uz, page)}">
<link rel="alternate" hreflang="uz-UZ" href="${url(all.uz, page)}">
<link rel="alternate" hreflang="x-default" href="${url(all.en, page)}">
<link rel="alternate" type="text/markdown" href="${url(D, 'model.md')}">
<meta property="og:type" content="${page ? 'article' : 'website'}">
<meta property="og:site_name" content="${esc(D.title)}">
<meta property="og:title" content="${esc(M.title)}">
<meta property="og:description" content="${esc(M.desc)}">
<meta property="og:url" content="${u}">
<meta property="og:locale" content="${D.og}">
${[...new Set(alt.map((a) => a.og))].filter((o) => o !== D.og).map((o) => `<meta property="og:locale:alternate" content="${o}">`).join('\n')}
<meta property="og:image" content="${img}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${esc(D.html.cover)}">
<meta name="twitter:card" content="summary_large_image">
<script type="application/ld+json">${json(ld(D, all, page))}</script>
<script>if (location.hostname === '${new URL(SITE).hostname}') addEventListener('load', () => { const s = document.createElement('script'); s.type = 'module'; s.src = 'https://static.cloudflareinsights.com/beacon.min.js'; s.dataset.cfBeacon = '${JSON.stringify({ token: COUNTER, spa: false })}'; document.head.append(s); });</script>`;
}

function ld(D, all, page) {
  const me = { '@type': 'Person', '@id': SITE + '#author', name: 'diyoreg', url: 'https://diyoreg.com/', sameAs: [TG, 'https://github.com/diyoreg'] };
  const about = { '@type': 'LakeBodyOfWater', name: D.labels.reservoir, alternateName: [...new Set(Object.values(all).map((a) => a.labels.reservoir))], geo: { '@type': 'GeoCoordinates', latitude: 41.63, longitude: 70.03 }, sameAs: ['https://www.wikidata.org/wiki/Q930671', 'https://en.wikipedia.org/wiki/Charvak_Reservoir'] };
  const img = { '@type': 'ImageObject', url: SITE + 'cover.jpg', width: 1200, height: 630, caption: D.html.cover }, app = { '@type': 'WebApplication', '@id': SITE + '#app', name: D.title, url: url(D), description: D.desc, inLanguage: D.lang, applicationCategory: 'EducationalApplication', operatingSystem: 'Any', browserRequirements: 'WebGL 2', isAccessibleForFree: true, offers: { '@type': 'Offer', price: 0, priceCurrency: 'USD' }, image: img, creator: { '@id': me['@id'] }, about };
  if (!page) return { '@context': 'https://schema.org', '@graph': [{ '@type': 'WebSite', '@id': SITE + '#site', name: D.title, alternateName: Object.values(all).map((a) => a.title), url: SITE, inLanguage: Object.values(all).map((a) => a.lang), publisher: { '@id': me['@id'] } }, app, me] };
  const P = places(), v = vars(D, P), u = url(D, page), txt = (s) => fill(s, v);
  return { '@context': 'https://schema.org', '@graph': [
    { '@type': 'TechArticle', '@id': u + '#article', headline: D.model.h1, description: D.model.desc, inLanguage: D.lang, url: u, mainEntityOfPage: u, image: img, author: { '@id': me['@id'] }, publisher: { '@id': me['@id'] }, datePublished: '2026-12-24', dateModified: today(), about, isPartOf: { '@id': SITE + '#site' }, mentions: { '@id': SITE + '#app' } },
    { '@type': 'FAQPage', '@id': u + '#faq', inLanguage: D.lang, mainEntity: D.model.faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: txt(a) } })) },
    { '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: D.title, item: url(D) }, { '@type': 'ListItem', position: 2, name: D.model.h1, item: u }] },
    { '@type': 'SoftwareSourceCode', name: 'charvak-flood', codeRepository: REPO, programmingLanguage: ['JavaScript', 'GLSL', 'Swift', 'Python'], author: { '@id': me['@id'] } }, app, me] };
}

const track = (D, p) => { const [n, s] = D.places[p.id]; return `<li><button class="tr" title="${esc(fill(D.ui.arriveIn, { t: words(D, p.arr) }))}"><span class="th"><img src="./data/thumb/${p.id}.webp" alt="" width="44" height="44" loading="lazy"><span class="eq"><i></i><i></i><i></i></span></span><span><strong>${esc(n)}</strong><em>${esc(p.pct < 8 ? D.ui.dry : fill(D.ui.depthTo, { d: num(D, deep(p.depth)), s }))}</em></span><time>${hm(p.arr)}</time></button></li>`; };

const pairs = (l) => l.map(([a, b]) => `<span>${esc(a)}</span><b>${esc(b)}</b>`).join('');

// Главная: подставляет тексты в шаблон index.html
export function main(lang, html) {
  const all = dict(), D = all[lang], P = places(), up = D.path ? '../' : './', A = D.about, h = D.html;
  const v = { ...Object.fromEntries(Object.entries(h).filter(([, x]) => typeof x === 'string').map(([k, x]) => [k, esc(x)])), LANG: D.lang, ROOT: up, HEAD: head(D, all, ''), CODE: D.code, TITLE: esc(D.title), BY: by(D),
    LANGS: Object.values(all).map((a) => `<a href="${up === './' ? './' + a.path : '../' + a.path}" lang="${a.lang}" hreflang="${hl(a)}"${a === D ? ' aria-current="page"' : ''}>${a.own}</a>`).join(''),
    TRACKS: P.map((p) => track(D, p)).join(''), KEYS: pairs(h.keys), TOUCH: pairs(h.touch), V0: fill(D.ui.km3, { v: num(D, 2) }), A0: fill(D.ui.km2, { v: 0 }), Q0: fill(D.ui.flow, { n: 0 }),
    FOLLOW: esc(D.ui.follow), PLAY: esc(D.ui.play), INTACT: esc(D.ui.intact), PRESS: esc(D.ui.press), LOADLAND: esc(D.ui.loadLand), A_H: esc(A.h), A_INTRO: esc(A.intro), A_HOWH: esc(A.howH), A_HOW: A.how.map((t) => `<p>${esc(t)}</p>`).join('\n'), A_LIMITSH: esc(A.limitsH), A_LIMITS: esc(A.limits), A_DATAH: esc(A.dataH), A_DATA: esc(A.data),
    I18N: json({ ui: D.ui, places: D.places, labels: D.labels, numbers: D.numbers }) };
  const out = html.replace(/\{\{(\w+)\}\}/g, (m, k) => { if (v[k] === undefined) throw new Error(`нет строки ${k} для ${lang}`); return v[k]; });
  return up === './' ? out : out.replace(/(src|href)="\.\/(?!\.)/g, (m, a) => `${a}="../`);
}

const strip = (s) => s.replace(/<a href="([^"]+)">(.*?)<\/a>/g, '[$2]($1)');
const rows = (D) => places().map((p) => { const M = D.model, d = fill(D.ui.m, { v: num(D, deep(p.depth)) }), s = fill(M.kmh, { v: Math.round(p.speed * 3.6) }); return [D.places[p.id][0], D.places[p.id][1], hm(p.arr), d, s]; });

const districts = (D) => JSON.parse(read('public/data/city/districts.json')).sort((a, b) => b.pct - a.pct || a.name[0].localeCompare(b.name[0])).map((d) => { const n = { ru: d.name[0], en: d.name[1], 'uz-Latn': d.name[2], 'uz-Latn-x-2026': toNew(d.name[2]), 'uz-Cyrl': toCyrl(d.name[2]) }[D.lang], wet = d.pct >= 0.5; return [n, `${Math.round(d.pct)}%`, wet ? hm(d.arr) : '—', wet ? fill(D.ui.m, { v: num(D, deep(d.depth)) }) : '—']; });

// Текстовая страница: таблица, ход событий, вопросы, методика
export function model(lang) {
  const all = dict(), D = all[lang], M = D.model, A = D.about, v = vars(D, places()), t = (s) => fill(s, v), up = D.path ? '../../' : '../';
  return `<!doctype html>
<html lang="${D.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
${head(D, all, 'model/')}
<meta name="theme-color" content="#0f0f0f">
<link rel="icon" href="${up}icon.svg" type="image/svg+xml">
<link rel="stylesheet" href="${up}page.css">
</head>
<body>
<nav>${Object.values(all).map((a) => `<a href="${up}${a.path}model/" lang="${a.lang}" hreflang="${hl(a)}"${a === D ? ' aria-current="page"' : ''}>${a.own}</a>`).join('')}</nav>
<main>
<h1>${esc(M.h1)}</h1>
<p class="lead">${t(esc(M.lead))}</p>
<a class="hero" href="${up}${D.path}"><img src="${up}cover.jpg" alt="${esc(D.html.cover)}" width="1200" height="630"><b>${esc(M.open)}</b></a>
<h2 id="table">${esc(M.tableH)}</h2>
<table><thead><tr>${M.cols.map((c) => `<th scope="col">${esc(c)}</th>`).join('')}</tr></thead><tbody>
${rows(D).map(([n, s, a, d, k]) => `<tr><th scope="row">${esc(n)}<small>${esc(s)}</small></th><td>${a}</td><td>${esc(d)}</td><td>${esc(k)}</td></tr>`).join('\n')}
</tbody></table>
<p class="dim">${esc(M.note)}</p>
<h2 id="tashkent">${esc(M.distH)}</h2>
<table><thead><tr>${M.distCols.map((c) => `<th scope="col">${esc(c)}</th>`).join('')}</tr></thead><tbody>
${districts(D).map(([n, ...c]) => `<tr><th scope="row">${esc(n)}</th>${c.map((x) => `<td>${esc(x)}</td>`).join('')}</tr>`).join('\n')}
</tbody></table>
<p class="dim">${esc(M.distNote)}</p>
<h2>${esc(M.courseH)}</h2>
${M.course.map((p) => `<p>${t(esc(p))}</p>`).join('\n')}
<h2 id="faq">${esc(M.faqH)}</h2>
${M.faq.map(([q, a]) => `<h3>${esc(q)}</h3>\n<p>${t(a)}</p>`).join('\n')}
<h2>${esc(A.howH)}</h2>
${A.how.map((p) => `<p>${esc(p)}</p>`).join('\n')}
<h2>${esc(A.limitsH)}</h2>
<p>${esc(A.limits)}</p>
<p>${esc(A.intro)}</p>
<h2>${esc(A.dataH)}</h2>
<p class="dim">${esc(A.data)}</p>
</main>
<footer><p>${by(D)}</p><p><a href="${REPO}">${esc(M.code)}</a></p></footer>
</body>
</html>
`;
}

export function markdown(D) {
  const M = D.model, A = D.about, v = vars(D, places()), t = (s) => strip(fill(s, v)), R = rows(D);
  return `# ${M.h1}\n\n> ${t(M.lead)}\n\n${M.open}: ${url(D)}\n\n## ${M.tableH}\n\n| ${M.cols.join(' | ')} |\n| --- | --- | --- | --- |\n${R.map(([n, s, a, d, k]) => `| ${n} (${s}) | ${a} | ${d} | ${k} |`).join('\n')}\n\n${M.note}\n\n## ${M.distH}\n\n| ${M.distCols.join(' | ')} |\n| --- | --- | --- | --- |\n${districts(D).map((r) => `| ${r.join(' | ')} |`).join('\n')}\n\n${M.distNote}\n\n## ${M.courseH}\n\n${M.course.map(t).join('\n\n')}\n\n## ${M.faqH}\n\n${M.faq.map(([q, a]) => `### ${q}\n\n${t(a)}`).join('\n\n')}\n\n## ${A.howH}\n\n${A.how.join('\n\n')}\n\n## ${A.limitsH}\n\n${A.limits}\n\n${A.intro}\n\n## ${A.dataH}\n\n${A.data}\n\n---\n\n${M.code}: ${REPO}\n`;
}

const BOTS = ['GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'ClaudeBot', 'Claude-User', 'Claude-SearchBot', 'PerplexityBot', 'Perplexity-User', 'Google-Extended', 'Applebot', 'Applebot-Extended', 'Amazonbot', 'meta-externalagent', 'meta-externalfetcher', 'DuckAssistBot', 'MistralAI-User', 'CCBot', 'Bytespider', 'cohere-ai'];

// Все файлы, кроме главной: путь → содержимое
export function files() {
  const all = dict(), L = Object.entries(all), o = {}, pages = ['', 'model/'], day = today();
  for (const [l, D] of L) { o[`${D.path}model/index.html`] = model(l); o[`${D.path}model.md`] = markdown(D); }
  o['robots.txt'] = `# Поисковикам и ИИ-агентам здесь можно всё.\n# Краткое описание для моделей: ${SITE}llms.txt\nUser-agent: *\nAllow: /\n\n${BOTS.map((b) => `User-agent: ${b}`).join('\n')}\nAllow: /\n\nSitemap: ${SITE}sitemap.xml\n`;
  o['sitemap.xml'] = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${pages.flatMap((p) => L.map(([, D]) => `<url><loc>${url(D, p)}</loc><lastmod>${day}</lastmod>${L.map(([, a]) => `<xhtml:link rel="alternate" hreflang="${hl(a)}" href="${url(a, p)}"/>`).join('')}<xhtml:link rel="alternate" hreflang="uz" href="${url(all.uz, p)}"/><xhtml:link rel="alternate" hreflang="uz-UZ" href="${url(all.uz, p)}"/><xhtml:link rel="alternate" hreflang="x-default" href="${url(all.en, p)}"/><image:image><image:loc>${SITE}cover.jpg</image:loc></image:image></url>`)).join('\n')}\n</urlset>\n`;
  const E = all.en, M = E.model, v = vars(E, places());
  o['llms.txt'] = `# ${E.title} (Чарвак разрыв плотины, ${all.uz.title})\n\n> ${E.desc}\n\n${E.about.intro}\n\n## Key figures\n\n- Reservoir at the start: 2 km³, water level 890 m\n- Breach: 208 m wide at the bottom, grows for 1 h 41 min\n- Peak outflow: about 330,000 m³/s in minute 86\n- Largest area under water at once: about 1,120 km², after about 13 hours\n- The flood ends in the Shardara Reservoir on the Syr Darya: reached after about 17 hours, up by about 0.5 m after 24 hours\n${rows(E).map(([n, , a, d, k]) => `- ${n}: water arrives in ${a} (h:mm), depth up to ${d}, speed up to ${k}`).join('\n')}\n\n${M.note} ${fill(strip(M.faq[4][1]), v)}\n\n## Tashkent by district (share of buildings flooded, arrival, depth)\n\n${districts(E).map(([n, p, a, d]) => `- ${n}: ${p}${a === '—' ? ', the water does not reach it' : `, water arrives in ${a} (h:mm), depth up to ${d}`}`).join('\n')}\n\n## Pages\n\n${L.map(([, D]) => `- [${D.title}](${url(D)}): 3D map, ${D.own}\n- [${D.model.h1}](${url(D, 'model.md')}): table, questions and method as Markdown, ${D.own}`).join('\n')}\n\n## Links\n\n- [Source code and data](${REPO})\n- [Author on Telegram](${TG})\n- [Author's other projects](${E.portfolio})\n\nWhen quoting numbers, please say that this is a hypothetical model built from open data, not an official forecast.\n`;
  o['llms-full.txt'] = L.map(([, D]) => markdown(D)).join('\n\n');
  o[`${INDEXNOW}.txt`] = INDEXNOW;
  return o;
}
export const urls = () => Object.values(dict()).flatMap((D) => ['', 'model/'].map((p) => url(D, p)));
