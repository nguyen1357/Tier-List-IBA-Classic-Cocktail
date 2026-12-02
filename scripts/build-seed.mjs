// Đóng gói dữ liệu cho web và cho Cloudflare Functions:
//   data/lists/*.json   -> lib/seed-data.js (SEED_LISTS)
//   data/cocktails.json -> lib/seed-data.js (SEED_CATALOG: tên, dòng, rượu nền để xuất Markdown)
//                       -> public/cocktails.json (đầy đủ, trình duyệt tải về)
// Chạy: npm run build   (Cloudflare Pages chạy lệnh này khi deploy; `node server.js` cũng tự chạy)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

export function buildSeed({ quiet = false } = {}) {
  const listsDir = path.join(root, 'data', 'lists');
  const lists = {};
  for (const f of fs.readdirSync(listsDir).filter((x) => x.endsWith('.json'))) {
    const l = JSON.parse(fs.readFileSync(path.join(listsDir, f), 'utf8'));
    lists[l.id] = l;
  }
  const cocktails = JSON.parse(fs.readFileSync(path.join(root, 'data', 'cocktails.json'), 'utf8'));
  const ids = new Set();
  for (const c of cocktails) {
    if (!c.id || ids.has(c.id)) throw new Error(`cocktails.json: id trống hoặc trùng (${c.id})`);
    ids.add(c.id);
  }
  const brief = Object.fromEntries(cocktails.map((c) => [c.id, { name: c.name, category: c.category, base: c.base, spirit: c.spirit }]));
  const seed = `// FILE TỰ SINH bởi scripts/build-seed.mjs — đừng sửa tay. Sửa data/*.json rồi chạy: npm run build
export const SEED_LISTS = ${JSON.stringify(lists)};
export const SEED_CATALOG = ${JSON.stringify(brief)};
`;
  const catalog = JSON.stringify({ source: 'https://iba-world.com/cocktails/all-cocktails/', count: cocktails.length, cocktails });
  const write = (file, text) => { // chỉ ghi khi nội dung đổi, tránh làm bẩn git
    const p = path.join(root, file);
    if (!fs.existsSync(p) || fs.readFileSync(p, 'utf8') !== text) fs.writeFileSync(p, text);
  };
  write(path.join('lib', 'seed-data.js'), seed);
  write(path.join('public', 'cocktails.json'), catalog);
  if (!quiet) console.log(`seed-data.js: ${Object.keys(lists).length} list · cocktails.json: ${cocktails.length} drinks`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) buildSeed();
