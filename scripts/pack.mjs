// Сжимает public/data/**/*.bin в gzip под тем же именем, уже сжатые пропускает.
// Хостинг не сжимает .bin сам, а воркер узнаёт gzip по первым байтам и распаковывает.
import fs from 'node:fs/promises'; import path from 'node:path'; import { promisify } from 'node:util'; import zlib from 'node:zlib';
const gz = promisify(zlib.gzip), un = promisify(zlib.gunzip), root = process.argv[2] || 'public/data'; let a = 0, b = 0, n = 0, skip = 0;
const files = (await fs.readdir(root, { recursive: true })).filter((f) => f.endsWith('.bin')).map((f) => path.join(root, f));
const work = async () => { for (let f; (f = files.pop());) {
  const raw = await fs.readFile(f); if (raw[0] === 0x1f && raw[1] === 0x8b) { await un(raw); skip++; continue; }
  const z = await gz(raw, { level: 9 }); if (!(await un(z)).equals(raw)) throw new Error('не сошлось: ' + f); await fs.writeFile(f, z); n++; a += raw.length; b += z.length; } };
await Promise.all(Array.from({ length: 4 }, work)); console.log(`сжато ${n} файлов: ${(a / 1e6).toFixed(1)} → ${(b / 1e6).toFixed(1)} МБ, уже были сжаты ${skip}`);
