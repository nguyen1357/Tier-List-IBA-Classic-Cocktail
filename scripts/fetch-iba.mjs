#!/usr/bin/env node
/*
 * Cập nhật dữ liệu IBA (ảnh, công thức, cách pha, trang trí, lượt xem, video) vào data/cocktails.json.
 * Phần tiếng Việt (rượu nền, mô tả, câu chuyện...) được giữ nguyên.
 *
 *   npm run fetch-iba               cập nhật các ly đã có, báo ly mới / ly bị IBA gỡ
 *   npm run fetch-iba -- --images   tải thêm ảnh còn thiếu vào public/img/cocktails/
 *
 * Ly mới xuất hiện trên IBA sẽ được thêm vào với phần tiếng Việt để trống: hãy tự điền rồi chạy `npm run build`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(ROOT, 'data', 'cocktails.json');
const IMG_DIR = path.join(ROOT, 'public', 'img', 'cocktails');
const BASE = 'https://iba-world.com';
const CATS = { 'the unforgettables': 'unforgettables', 'contemporary classics': 'contemporary', 'new era': 'new-era' };
const withImages = process.argv.includes('--images');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function get(url) {
  for (let i = 0; i < 3; i++) {
    const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (tier-list-cocktail)' } });
    if (r.ok) return r;
    if (r.status === 404) return null;
    await sleep(1000 * (i + 1));
  }
  throw new Error(`Không tải được ${url}`);
}
const decode = (s) => String(s)
  .replace(/<[^>]+>/g, ' ')
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#039;|&apos;/g, "'")
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&hellip;/g, '…');
const clean = (s) => decode(s).replace(/\s+/g, ' ').trim();

function section(html, head) {
  const m = new RegExp(`>${head}</h4>[\\s\\S]*?<div class="elementor-shortcode">([\\s\\S]*?)</div>\\s*</div>\\s*</div>`).exec(html);
  return m ? m[1] : '';
}
const items = (s, tag) => [...s.matchAll(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, 'g'))].map((m) => m[1]).filter((x) => clean(x));

function parseDetail(html) {
  const ing = section(html, 'Ingredients');
  let ingredients = items(ing, 'li').map(clean);
  if (!ingredients.length) ingredients = ing.split(/<br\s*\/?>|\n/).map(clean).filter(Boolean);
  ingredients = ingredients.flatMap((x) => x.split(/(?<=[a-z])(?=\d+ ml )/)).map((x) => x.trim()).filter(Boolean);
  const steps = [];
  const notes = [];
  const meth = section(html, 'Method');
  let paras = items(meth, 'p');
  if (!paras.length) paras = items(meth, 'li');
  if (!paras.length && clean(meth)) paras = [meth];
  for (const p of paras) {
    const [body, ...rest] = decode(p.replace(/<br\s*\/?>/g, '\n')).split(/\b(?:NOTE|Note)\s*:\s*/);
    if (rest.length) notes.push(...rest.join(' ').split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean));
    for (let line of body.split('\n')) {
      line = line.replace(/\s+/g, ' ').trim();
      if (!line) continue;
      if (line.startsWith('*')) { notes.push(line); continue; }
      if (steps.length && !/[.!?)]$/.test(steps[steps.length - 1])) steps[steps.length - 1] += ` ${line}`;
      else steps.push(line);
    }
  }
  const g = section(html, 'Garnish');
  const garnish = items(g, 'p').map(clean).join(' ') || clean(g);
  const views = /fa-eye"><\/i>\s*(\d+) views<\/div>/.exec(html);
  const video = /<a href="([^"]+)" target="_blank"><i class="fa-brands fa-youtube"><\/i> Play Video/.exec(html);
  const img = /src="([^"]+\.(?:webp|jpe?g|png))" class="attachment-medium_large/.exec(html);
  return {
    image: img ? img[1] : null,
    video: video ? video[1] : null,
    views: views ? Number(views[1]) : null,
    ingredients,
    method: steps,
    garnish: /^N\/?A\.?$/i.test(garnish) ? '' : garnish,
    note: notes.join(' '),
  };
}

const data = JSON.parse(fs.readFileSync(DATA, 'utf8'));
const byId = new Map(data.map((c) => [c.id, c]));
const seen = new Map();
for (let page = 1; page < 30; page++) {
  const r = await get(`${BASE}/cocktails/all-cocktails/${page > 1 ? `page/${page}/` : ''}`);
  if (!r) break;
  const html = await r.text();
  const cards = [...html.matchAll(/<div class="cocktail cocktail-\d+"><a href="https:\/\/iba-world\.com\/iba-cocktail\/([^/]+)\/"><picture><img[^>]*src="([^"]+)"[^>]*\/><\/picture><div class="cocktail-content"><h2>([\s\S]*?)<\/h2>[\s\S]*?cocktail-category">(?:<i[^>]*><\/i>)?\s*([\s\S]*?)<\/div>/g)];
  let fresh = 0;
  for (const [, id, image, name, cat] of cards) {
    if (seen.has(id)) continue;
    fresh++;
    seen.set(id, { id, image, name: clean(name).replace(/’/g, "'"), category: CATS[clean(cat).toLowerCase()] || clean(cat) });
  }
  console.log(`Trang ${page}: ${cards.length} ly`);
  if (!fresh) break;
  await sleep(400);
}
if (seen.size < 50) throw new Error(`Chỉ đọc được ${seen.size} ly, có thể IBA đã đổi giao diện. Dừng lại để không ghi đè dữ liệu.`);

let updated = 0;
const added = [];
for (const card of seen.values()) {
  const r = await get(`${BASE}/iba-cocktail/${card.id}/`);
  if (!r) continue;
  const d = parseDetail(await r.text());
  const iba = { url: `${BASE}/iba-cocktail/${card.id}/`, image: d.image || card.image, video: d.video, views: d.views, ingredients: d.ingredients, method: d.method, garnish: d.garnish, note: d.note };
  let c = byId.get(card.id);
  if (!c) {
    c = { id: card.id, name: card.name, category: card.category, base: '', spirit: 'mix', year: '', origin: '', creator: '', taste: '', short: '', story: '', image: `/img/cocktails/${card.id}.webp`, iba };
    data.push(c);
    byId.set(c.id, c);
    added.push(c.name);
  } else {
    c.category = card.category;
    c.iba = iba;
    updated++;
  }
  if (withImages && !fs.existsSync(path.join(IMG_DIR, `${card.id}.webp`)) && iba.image) {
    const img = await get(iba.image);
    if (img) fs.writeFileSync(path.join(IMG_DIR, `${card.id}.webp`), Buffer.from(await img.arrayBuffer()));
  }
  process.stdout.write('.');
  await sleep(250);
}
console.log('');
const gone = data.filter((c) => !seen.has(c.id)).map((c) => c.name);
data.sort((a, b) => a.id.localeCompare(b.id));
fs.writeFileSync(DATA, `${JSON.stringify(data, null, 2)}\n`);
console.log(`Xong: cập nhật ${updated} ly.`);
if (added.length) console.log(`Ly mới (cần điền phần tiếng Việt trong data/cocktails.json): ${added.join(', ')}`);
if (gone.length) console.log(`Không còn thấy trên IBA (vẫn giữ trong dữ liệu): ${gone.join(', ')}`);
if (added.length && !withImages) console.log('Gợi ý: chạy thêm với --images để tải ảnh cho ly mới.');
console.log('Chạy `npm run build` (hoặc khởi động lại `node server.js`) để áp dụng.');
