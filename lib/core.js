/*
 * Logic dùng chung cho server Node (chạy local) và Cloudflare Pages Functions.
 * Không phụ thuộc Node API, chỉ dùng chuẩn Web.
 */
import { SEED_CATALOG } from './seed-data.js';

export const ID_RE = /^[a-z0-9][a-z0-9-]{0,100}$/i;

export const CATEGORIES = {
  unforgettables: 'The Unforgettables',
  contemporary: 'Contemporary Classics',
  'new-era': 'New Era',
};

/** Các ly được tính trong tier list: toàn bộ danh mục IBA trừ những ly đã xoá khỏi list */
export function activeIds(list) {
  const hidden = new Set((list && list.hidden) || []);
  return Object.keys(SEED_CATALOG).filter((id) => !hidden.has(id));
}

/* ---------- Xuất kết quả 1 lần xếp ra Markdown ---------- */
function fmtDate(iso) {
  try { return new Date(iso).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }); } catch { return iso; }
}

export function sessionToMarkdown(s, list) {
  const name = (id) => (SEED_CATALOG[id] ? SEED_CATALOG[id].name : id);
  const label = (id) => {
    const c = SEED_CATALOG[id];
    if (!c) return id;
    return `${c.name} — ${c.base} · ${CATEGORIES[c.category] || c.category}`;
  };
  const tierName = (tid) => (list.tiers.find((t) => t.id === tid) || {}).name || tid;
  const placed = list.tiers.reduce((n, t) => n + ((s.tiers && s.tiers[t.id]) || []).length, 0);
  const removed = (s.removed || []).length;
  const ex = new Set(s.excluded || []);
  const all = activeIds(list);
  const active = all.filter((id) => !ex.has(id));
  const total = active.length;
  const L = [];
  L.push(`# ${list.eyebrow} — ${list.title}`, '');
  L.push(`**${s.name}** · bắt đầu ${fmtDate(s.createdAt)} · cập nhật ${fmtDate(s.updatedAt)}${s.finished ? ' · ✅ ĐÃ XONG' : ''}`, '');
  L.push(`Đã xếp ${placed}/${total} · Chưa thử / bỏ qua ${removed} · Còn lại ${total - placed - removed}`, '');
  for (const t of list.tiers) {
    const arr = (s.tiers && s.tiers[t.id]) || [];
    L.push(`## ${t.name} — ${t.sub} (${arr.length})`, '');
    if (!arr.length) L.push('_(trống)_');
    arr.forEach((id, i) => L.push(`${i + 1}. ${label(id)}`));
    L.push('');
  }
  if (removed) {
    L.push(`## Chưa thử / bỏ qua (${removed})`, '');
    s.removed.forEach((id) => L.push(`- ${label(id)}`));
    L.push('');
  }
  const done = new Set([...list.tiers.flatMap((t) => (s.tiers && s.tiers[t.id]) || []), ...(s.removed || [])]);
  const left = active.filter((id) => !done.has(id));
  if (left.length) {
    L.push(`## Chưa xếp (${left.length})`, '');
    left.forEach((id) => L.push(`- ${label(id)}`));
    L.push('');
  }
  const off = all.filter((id) => ex.has(id));
  if (off.length) {
    L.push(`## Không xếp lượt này (${off.length})`, '');
    off.forEach((id) => L.push(`- ${label(id)}`));
    L.push('');
  }
  const ev = s.events || [];
  if (ev.length) {
    L.push(`## Nhật ký (${ev.length} thao tác)`, '');
    for (const e of ev) {
      const c = e.item ? name(e.item) : '';
      let text;
      switch (e.type) {
        case 'start': text = 'Bắt đầu lần xếp'; break;
        case 'draw': text = `Rút: ${c}`; break;
        case 'skip-draw': text = `Để sau "${name(e.skipped)}", rút: ${c}`; break;
        case 'place': text = `Xếp ${c} → ${tierName(e.tier)}`; break;
        case 'move': text = `Chuyển ${c}: ${tierName(e.from)} → ${tierName(e.tier)}`; break;
        case 'reorder': text = `Đổi thứ tự ${c} trong ${tierName(e.tier)} (vị trí ${Number(e.index) + 1})`; break;
        case 'remove': text = `Chưa thử / bỏ qua: ${c}`; break;
        case 'restore': text = `Trả ${c} về quầy`; break;
        case 'relisten': text = `Đưa ${c} lên quầy xem lại`; break;
        case 'vote': text = `Vote ${c}: ${(e.counts || []).map((n, i) => `${list.tiers[i] ? list.tiers[i].name : i + 1} ${n}`).join(' · ')}`; break;
        case 'undo': text = 'Hoàn tác'; break;
        case 'rename': text = `Đổi tên thành "${e.name}"`; break;
        case 'edit-labels': text = 'Sửa tiêu đề / các hạng'; break;
        case 'delete-item': text = `Xoá ly khỏi danh sách: ${e.title || c}`; break;
        case 'restore-item': text = `Đưa ly trở lại danh sách: ${c}`; break;
        case 'draw-mode': text = e.mode === 'group' ? 'Rút lần lượt theo nhóm' : 'Rút ngẫu nhiên'; break;
        case 'group-by': text = `Nhóm theo ${e.by === 'spirit' ? 'rượu nền' : 'dòng IBA'}`; break;
        case 'pick': text = `Chọn ly: ${c}`; break;
        case 'filter': text = `${e.on ? 'Bật' : 'Tắt'} ${e.count} ly trong Quầy bar`; break;
        case 'finish': text = '🎉 Xếp xong toàn bộ'; break;
        default: text = `${e.type}${c ? `: ${c}` : ''}`;
      }
      L.push(`- \`${fmtDate(e.t)}\` ${text}`);
    }
    L.push('');
  }
  return L.join('\n');
}

export function summarize(s, list) {
  const ex = new Set(s.excluded || []);
  const total = list ? activeIds(list).filter((id) => !ex.has(id)).length : 0;
  const placed = Object.values(s.tiers || {}).reduce((n, a) => n + a.length, 0);
  return {
    id: s.id, listId: s.listId, name: s.name, createdAt: s.createdAt, updatedAt: s.updatedAt,
    finished: !!s.finished, placed, removed: (s.removed || []).length, total, events: (s.events || []).length,
  };
}
