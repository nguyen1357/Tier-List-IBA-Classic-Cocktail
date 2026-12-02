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
  try { return new Date(iso).toLocaleString('en-GB', { timeZone: 'Asia/Ho_Chi_Minh' }); } catch { return iso; }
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
  L.push(`**${s.name}** · started ${fmtDate(s.createdAt)} · updated ${fmtDate(s.updatedAt)}${s.finished ? ' · DONE' : ''}`, '');
  L.push(`Ranked ${placed}/${total} · Not tried ${removed} · Left ${total - placed - removed}`, '');
  for (const t of list.tiers) {
    const arr = (s.tiers && s.tiers[t.id]) || [];
    L.push(`## ${t.name} — ${t.sub} (${arr.length})`, '');
    if (!arr.length) L.push('_(empty)_');
    arr.forEach((id, i) => L.push(`${i + 1}. ${label(id)}`));
    L.push('');
  }
  if (removed) {
    L.push(`## Not tried (${removed})`, '');
    s.removed.forEach((id) => L.push(`- ${label(id)}`));
    L.push('');
  }
  const done = new Set([...list.tiers.flatMap((t) => (s.tiers && s.tiers[t.id]) || []), ...(s.removed || [])]);
  const left = active.filter((id) => !done.has(id));
  if (left.length) {
    L.push(`## Unranked (${left.length})`, '');
    left.forEach((id) => L.push(`- ${label(id)}`));
    L.push('');
  }
  const off = all.filter((id) => ex.has(id));
  if (off.length) {
    L.push(`## Left out of this session (${off.length})`, '');
    off.forEach((id) => L.push(`- ${label(id)}`));
    L.push('');
  }
  const ev = s.events || [];
  if (ev.length) {
    L.push(`## Log (${ev.length} actions)`, '');
    for (const e of ev) {
      const c = e.item ? name(e.item) : '';
      let text;
      switch (e.type) {
        case 'start': text = 'Session started'; break;
        case 'draw': text = `Drew ${c}`; break;
        case 'skip-draw': text = `Saved "${name(e.skipped)}" for later, drew ${c}`; break;
        case 'place': text = `${c} → ${tierName(e.tier)}`; break;
        case 'move': text = `Moved ${c}: ${tierName(e.from)} → ${tierName(e.tier)}`; break;
        case 'reorder': text = `Reordered ${c} in ${tierName(e.tier)} (position ${Number(e.index) + 1})`; break;
        case 'remove': text = `Not tried: ${c}`; break;
        case 'restore': text = `${c} back in the queue`; break;
        case 'relisten': text = `${c} back on the bar`; break;
        case 'vote': text = `Vote on ${c}: ${(e.counts || []).map((n, i) => `${list.tiers[i] ? list.tiers[i].name : i + 1} ${n}`).join(' · ')}`; break;
        case 'undo': text = 'Undo'; break;
        case 'rename': text = `Renamed to "${e.name}"`; break;
        case 'edit-labels': text = 'Edited title / tiers'; break;
        case 'delete-item': text = `Removed from the list: ${e.title || c}`; break;
        case 'restore-item': text = `Restored to the list: ${c}`; break;
        case 'draw-mode': text = e.mode === 'group' ? 'Drawing in order by group' : 'Shuffle on'; break;
        case 'group-by': text = `Grouped by ${e.by === 'spirit' ? 'base spirit' : 'IBA category'}`; break;
        case 'pick': text = `Picked ${c}`; break;
        case 'filter': text = `Bar menu: ${e.count} drinks ${e.on ? 'on' : 'off'}`; break;
        case 'finish': text = 'Everything ranked'; break;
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
