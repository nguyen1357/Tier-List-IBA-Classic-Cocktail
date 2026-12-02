'use strict';
/* ======================================================================
 * Tier List Cocktail IBA — client
 * ==================================================================== */

/* ---------------- tiny helpers ---------------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}
const api = {
  async req(method, url, body, retry = true) {
    const r = await fetch(url, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await r.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = text; }
    if (r.status === 401 && data && data.needLogin && retry) { // trang có mật khẩu
      await askLogin();
      return this.req(method, url, body, false);
    }
    if (!r.ok) throw new Error((data && data.error) || `HTTP ${r.status}`);
    return data;
  },
  get(u) { return this.req('GET', u); },
  put(u, b) { return this.req('PUT', u, b); },
  del(u) { return this.req('DELETE', u); },
};
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* ignore */ } },
};
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[đĐ]/g, 'd')
  .toLowerCase().replace(/[^a-z0-9%]+/g, '');
const slug = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[đĐ]/g, 'd').toLowerCase()
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'hang';
const fmtTime = (iso) => new Date(iso).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
const fmtDateTime = (iso) => new Date(iso).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' });
const fmtViews = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1).replace('.', ',')} triệu` : n >= 1e3 ? `${Math.round(n / 1e3)}K` : String(n || 0));

/* ---------------- danh mục: dòng IBA & rượu nền ---------------- */
const CATS = {
  unforgettables: { name: 'The Unforgettables', short: 'Unforgettables', vi: 'Những ly bất hủ', color: '#d9a54f' },
  contemporary: { name: 'Contemporary Classics', short: 'Contemporary', vi: 'Kinh điển đương đại', color: '#d9785a' },
  'new-era': { name: 'New Era', short: 'New Era', vi: 'Thời đại mới', color: '#4fb3a9' },
};
const CAT_ORDER = Object.keys(CATS);
const SPIRITS = {
  gin: { label: 'Gin', color: '#7fc39b' },
  vodka: { label: 'Vodka', color: '#b7c8dc' },
  rum: { label: 'Rum', color: '#d98f42' },
  cachaca: { label: 'Cachaça', color: '#b2cf62' },
  whisky: { label: 'Whisky', color: '#c98634' },
  brandy: { label: 'Brandy · Cognac · Pisco', color: '#c0624a' },
  agave: { label: 'Tequila · Mezcal', color: '#83bd6f' },
  wine: { label: 'Vang · Vang sủi', color: '#dc7398' },
  liqueur: { label: 'Amaro · Rượu mùi', color: '#e0584a' },
  mix: { label: 'Pha trộn', color: '#a594d8' },
};
const SPIRIT_ORDER = Object.keys(SPIRITS);
const GROUP_BY = {
  category: { label: 'Dòng IBA', lower: 'dòng IBA', key: (c) => c.category, order: CAT_ORDER, name: (k) => CATS[k].name, sub: (k) => CATS[k].vi, color: (k) => CATS[k].color },
  spirit: { label: 'Rượu nền', lower: 'rượu nền', key: (c) => c.spirit, order: SPIRIT_ORDER, name: (k) => SPIRITS[k].label, sub: () => '', color: (k) => SPIRITS[k].color },
};

/* ---------------- state ---------------- */
let LIST = null;           // tiêu đề + các hạng + ly đã xoá (lưu trên server)
let CATALOG = [];          // 102 ly IBA (public/cocktails.json)
let DRINKS = new Map();    // id -> ly
let ACTIVE = [];           // các ly trong danh sách (đã bỏ ly bị xoá)
let ACTIVE_SET = new Set();
let S = null;              // lần xếp hiện tại
let undoStack = [];
let rolling = false;
let lastTouched = null;
let modalKey = null;

const tierById = (id) => LIST.tiers.find((t) => t.id === id);
const drink = (id) => DRINKS.get(id);
const nameOf = (id) => (DRINKS.get(id) || {}).name || id;

function indexDrinks() {
  DRINKS = new Map(CATALOG.map((c) => [c.id, c]));
  const hidden = new Set(LIST.hidden || []);
  ACTIVE = sortDrinks(CATALOG.filter((c) => !hidden.has(c.id)));
  ACTIVE_SET = new Set(ACTIVE.map((c) => c.id));
}
function sortDrinks(arr) {
  return [...arr].sort((a, b) => (CAT_ORDER.indexOf(a.category) - CAT_ORDER.indexOf(b.category)) || a.name.localeCompare(b.name));
}

function placedSet() {
  const set = new Set();
  for (const t of LIST.tiers) for (const id of S.tiers[t.id]) set.add(id);
  return set;
}
/** Các ly được xếp trong lượt này: bỏ các ly đã tắt trong Quầy bar */
function playDrinks() {
  const ex = new Set((S && S.excluded) || []);
  return ACTIVE.filter((c) => !ex.has(c.id));
}
const inPlay = (id) => ACTIVE_SET.has(id) && !((S && S.excluded) || []).includes(id);
function pendingIds() {
  const placed = placedSet();
  const removed = new Set(S.removed);
  return playDrinks().map((c) => c.id).filter((id) => !placed.has(id) && !removed.has(id) && id !== S.current);
}
function locate(id) {
  for (const t of LIST.tiers) {
    const i = S.tiers[t.id].indexOf(id);
    if (i >= 0) return { zone: 'tier', tier: t.id, index: i };
  }
  if (S.removed.includes(id)) return { zone: 'removed' };
  if (S.current === id) return { zone: 'current' };
  return { zone: 'pending' };
}
function detach(id) {
  for (const t of LIST.tiers) S.tiers[t.id] = S.tiers[t.id].filter((x) => x !== id);
  S.removed = S.removed.filter((x) => x !== id);
  if (S.current === id) S.current = null;
}
function statusLabel(id) {
  const l = locate(id);
  if (l.zone === 'tier') return tierById(l.tier).name;
  if (l.zone === 'removed') return 'Chưa thử';
  if (l.zone === 'current') return 'Trên quầy';
  return 'Chưa xếp';
}

/* ---------------- mutations + undo + log ---------------- */
const snap = () => JSON.stringify({ tiers: S.tiers, removed: S.removed, current: S.current, finished: S.finished, excluded: S.excluded });
function log(e) { S.events.push({ t: new Date().toISOString(), ...e }); }
function commit(event, fn) {
  const before = snap();
  fn();
  if (snap() === before) return false;
  undoStack.push(before);
  if (undoStack.length > 300) undoStack.shift();
  if (event) log(event);
  checkFinished();
  save();
  render();
  return true;
}
function checkFinished() {
  const N = playDrinks().length;
  const done = N > 0 && placedSet().size + S.removed.length === N && !S.current;
  if (done && !S.finished) {
    S.finished = true;
    log({ type: 'finish' });
    setTimeout(() => toast(`🎉 Xếp xong cả ${N} ly!`, 'ok'), 300);
  } else if (!done) S.finished = false;
}
function undo() {
  const prev = undoStack.pop();
  if (!prev) return toast('Không còn gì để hoàn tác');
  Object.assign(S, JSON.parse(prev));
  normalizeSession(S);
  log({ type: 'undo' });
  hidePop();
  save();
  render();
  toast('↶ Đã hoàn tác');
}

function place(id, tierId, index = null) {
  if (!DRINKS.has(id) || !tierById(tierId)) return;
  const from = locate(id);
  let ev;
  if (from.zone === 'tier') ev = from.tier === tierId ? { type: 'reorder', item: id, tier: tierId, index } : { type: 'move', item: id, from: from.tier, tier: tierId };
  else ev = { type: 'place', item: id, tier: tierId, from: from.zone };
  lastTouched = id;
  setTimeout(() => { if (lastTouched === id) lastTouched = null; }, 1300);
  const changed = commit(ev, () => {
    detach(id);
    const arr = S.tiers[tierId];
    const idx = index == null || index > arr.length ? arr.length : Math.max(0, index);
    arr.splice(idx, 0, id);
  });
  if (changed && from.zone === 'current') {
    hidePop();
    toast(`${nameOf(id)} → ${tierById(tierId).name}`);
  }
}
function removeDrink(id) {
  if (!id) return toast('Chưa có ly nào trên quầy', 'warn');
  const from = locate(id);
  if (from.zone === 'current') hidePop();
  commit({ type: 'remove', item: id, from: from.tier || from.zone }, () => { detach(id); S.removed.push(id); });
  toast(`Đã chuyển ${nameOf(id)} vào “Chưa thử”`);
}
function restoreDrink(id) {
  commit({ type: 'restore', item: id }, () => detach(id));
}
function toStage(id) {
  if (rolling) return;
  hidePop();
  const from = locate(id);
  commit({ type: 'relisten', item: id, from: from.tier || from.zone }, () => { detach(id); S.current = id; });
}

/* ---------------- drawing ---------------- */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** Nhóm các ly theo dòng IBA hoặc theo rượu nền */
function drinkGroups(source = playDrinks(), by = S.groupBy) {
  const G = GROUP_BY[by] || GROUP_BY.category;
  const groups = new Map(G.order.map((k) => [k, { key: k, name: G.name(k), sub: G.sub(k), color: G.color(k), drinks: [] }]));
  for (const c of source) { const k = G.key(c); if (groups.has(k)) groups.get(k).drinks.push(c); }
  return [...groups.values()].filter((g) => g.drinks.length);
}
/* Khi tắt ngẫu nhiên: thứ tự các nhóm được trộn (cố định trong một lần xếp), ly trong nhóm theo ABC */
function groupSeqGroups() {
  const groups = drinkGroups();
  const keys = new Set(groups.map((g) => g.key));
  S.groupSeq = S.groupSeq || {};
  let seq = (S.groupSeq[S.groupBy] || []).filter((k) => keys.has(k));
  const missing = groups.map((g) => g.key).filter((k) => !seq.includes(k));
  for (let i = missing.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [missing[i], missing[j]] = [missing[j], missing[i]]; }
  if (missing.length) { seq = [...seq, ...missing]; S.groupSeq[S.groupBy] = seq; }
  const pos = new Map(seq.map((k, i) => [k, i]));
  return groups.sort((a, b) => pos.get(a.key) - pos.get(b.key));
}
const groupOrderIds = () => groupSeqGroups().flatMap((g) => g.drinks.map((c) => c.id));
function setDrawMode(mode) {
  if (!['random', 'group'].includes(mode) || S.drawMode === mode) return;
  S.drawMode = mode;
  store.set('tlc:drawMode', mode);
  log({ type: 'draw-mode', mode });
  save();
  renderProgress();
  renderStage();
  toast(mode === 'group' ? `Tắt ngẫu nhiên: rút lần lượt theo ${GROUP_BY[S.groupBy].lower}` : 'Bật ngẫu nhiên', 'ok');
}
function setGroupBy(by) {
  if (!GROUP_BY[by] || S.groupBy === by) return;
  S.groupBy = by;
  store.set('tlc:groupBy', by);
  log({ type: 'group-by', by });
  save();
  renderStage();
}
/** Ly tiếp theo: theo nhóm (nếu tắt ngẫu nhiên, ly “để sau” xuống cuối) -> ngẫu nhiên */
function nextPick(pool) {
  if (S.drawMode !== 'group') return { pick: null, anim: pool };
  const c = new Set(pool);
  const deferred = new Set(S.deferred);
  const order = [...groupOrderIds().filter((id) => c.has(id) && !deferred.has(id)), ...S.deferred.filter((id) => c.has(id))];
  return { pick: order[0] || pool[0], anim: null };
}

function updateDrawButton() {
  const b = $('#draw-btn');
  if (!b || !S) return;
  const group = S.drawMode === 'group';
  b.textContent = group ? '⏭ Ly tiếp' : '🎲 Rút ly';
  b.title = group ? 'Ly tiếp theo (Space)' : 'Rút ngẫu nhiên một ly (Space)';
  b.classList.toggle('waiting', !!S.current);
  const sh = $('#shuffle-btn');
  sh.classList.toggle('on', !group);
  sh.setAttribute('aria-pressed', String(!group));
  sh.title = !group ? 'Ngẫu nhiên: đang bật (S)' : `Ngẫu nhiên: đang tắt, rút theo ${GROUP_BY[S.groupBy].lower} (S)`;
}
async function draw(skip = false) {
  if (rolling) return;
  if (S.current && !skip) {
    toast('Xếp ly này vào một hạng trước đã', 'warn');
    const st = $('#picker');
    st.classList.remove('nudge'); void st.offsetWidth; st.classList.add('nudge');
    return;
  }
  const pool = pendingIds();
  const prev = S.current;
  if (!pool.length) return toast(skip ? 'Không còn ly nào khác' : 'Hết ly để rút', 'warn');
  hidePop();
  if (skip && prev) S.deferred = [...S.deferred.filter((x) => x !== prev), prev]; // “Để sau”
  const { pick, anim } = nextPick(pool);
  const chosen = pick || anim[Math.floor(Math.random() * anim.length)];
  rolling = true;
  try { await rollAnimation(chosen, anim); } finally { rolling = false; }
  land(chosen, skip, prev);
}
function land(pick, skip, prev) {
  if (!inPlay(pick)) return draw(skip);
  S.deferred = S.deferred.filter((x) => x !== pick);
  commit(skip ? { type: 'skip-draw', item: pick, skipped: prev } : { type: 'draw', item: pick }, () => { S.current = pick; });
}
/** anim = danh sách để quay ngẫu nhiên; null = theo nhóm (hiện nhanh ly tiếp theo) */
async function rollAnimation(pick, anim) {
  const st = $('#stage');
  st.className = 'stage rolling';
  $('#picker').hidden = true;
  const title = h('div', { class: 'roll-title' });
  const img = h('img', { alt: '', draggable: 'false' });
  st.replaceChildren(h('div', { class: 'rolling-wrap' },
    h('div', { class: 'glass-frame shaking' }, img),
    h('div', { style: 'min-width:0' }, h('div', { class: 'roll-kicker' }, anim ? 'BARTENDER ĐANG LẮC…' : 'LY TIẾP THEO'), title)));
  const show = (id) => { const c = drink(id); title.textContent = c.name; img.src = c.image; };
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const delays = !anim || reduce ? [] : [50, 50, 55, 60, 65, 75, 85, 100, 120, 145, 180, 230];
  for (const d of delays) {
    show(anim.length > 1 ? anim[Math.floor(Math.random() * anim.length)] : pick);
    await sleep(d);
  }
  show(pick);
  await sleep(reduce ? 0 : anim ? 200 : 320);
}

/* ---------------- persistence ---------------- */
let saveTimer = null;
let saving = Promise.resolve();
let saveError = false;
function save() {
  S.updatedAt = new Date().toISOString();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flush, 250);
  renderSaveState('Đang lưu…');
}
function flush() {
  clearTimeout(saveTimer);
  saveTimer = null;
  const payload = JSON.parse(JSON.stringify(S));
  saving = saving
    .then(() => api.put(`/api/sessions/${payload.id}`, payload))
    .then(() => { saveError = false; renderSaveState(); })
    .catch((e) => { saveError = true; renderSaveState(); toast(`Không lưu được: ${e.message}`, 'error'); });
  return saving;
}
window.addEventListener('beforeunload', () => {
  if (saveTimer && S) navigator.sendBeacon(`/api/sessions/${S.id}`, new Blob([JSON.stringify(S)], { type: 'application/json' }));
});
async function saveList() {
  try { await api.put(`/api/lists/${LIST.id}`, LIST); } catch (e) { toast(`Không lưu được: ${e.message}`, 'error'); }
}

function blankSession(n) {
  const now = new Date();
  const stamp = now.toISOString().replace(/[-:T]/g, '').slice(0, 14);
  return {
    id: `${LIST.id}-${stamp}-${Math.random().toString(36).slice(2, 6)}`,
    listId: LIST.id,
    name: `Lần xếp #${n}`,
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
    finished: false,
    tiers: Object.fromEntries(LIST.tiers.map((t) => [t.id, []])),
    removed: [],
    current: null,
    drawMode: store.get('tlc:drawMode') === 'group' ? 'group' : 'random',
    groupBy: store.get('tlc:groupBy') === 'spirit' ? 'spirit' : 'category',
    excluded: [],
    deferred: [],
    groupSeq: {},
    events: [],
  };
}
async function newSession() {
  const all = await api.get(`/api/sessions?list=${LIST.id}`).catch(() => []);
  if (S && saveTimer) await flush();
  hidePop();
  S = blankSession(all.length + 1);
  log({ type: 'start' });
  undoStack = [];
  store.set(`tlc:last:${LIST.id}`, S.id);
  await flush();
  render();
  toast(`Bắt đầu ${S.name}`, 'ok');
}
function normalizeSession(s) {
  s.tiers = s.tiers || {};
  s.excluded = [...new Set((s.excluded || []).filter((id) => ACTIVE_SET.has(id)))];
  const ex = new Set(s.excluded);
  const seen = new Set();
  const keep = (id) => ACTIVE_SET.has(id) && !ex.has(id) && !seen.has(id) && seen.add(id);
  for (const t of LIST.tiers) s.tiers[t.id] = (s.tiers[t.id] || []).filter(keep);
  for (const k of Object.keys(s.tiers)) if (!tierById(k)) delete s.tiers[k];
  s.removed = (s.removed || []).filter(keep);
  if (s.current && (!ACTIVE_SET.has(s.current) || ex.has(s.current) || seen.has(s.current))) s.current = null;
  s.drawMode = s.drawMode === 'group' ? 'group' : 'random';
  s.groupBy = s.groupBy === 'spirit' ? 'spirit' : 'category';
  s.deferred = [...new Set((s.deferred || []).filter((id) => ACTIVE_SET.has(id)))];
  s.groupSeq = s.groupSeq && typeof s.groupSeq === 'object' && !Array.isArray(s.groupSeq) ? s.groupSeq : {};
  s.events = s.events || [];
  return s;
}
async function loadSession(id) {
  if (S && saveTimer) await flush();
  hidePop();
  S = normalizeSession(await api.get(`/api/sessions/${id}`));
  undoStack = [];
  store.set(`tlc:last:${LIST.id}`, S.id);
  render();
}

/* ---------------- rendering ---------------- */
function render() {
  renderPicker();
  renderProgress();
  renderBoard();
  if (!rolling) renderStage();
}
function renderHeader() {
  if (inlineEditing()) return;
  $('#eyebrow').textContent = LIST.eyebrow;
  $('#title').textContent = LIST.title;
  $('#desc').textContent = LIST.description;
  document.title = `${LIST.eyebrow} — ${LIST.title}`;
}
function renderProgress() {
  const N = playDrinks().length;
  const off = ACTIVE.length - N;
  const placed = placedSet().size;
  const removed = S.removed.length;
  $('#bar').style.width = `${N ? (placed / N) * 100 : 0}%`;
  $('#progress-text').textContent = `Đã xếp ${placed}/${N} ly${removed ? ` · chưa thử ${removed}` : ''}${off ? ` · tắt ${off} ly` : ''}`;
  $('#remaining').textContent = `Còn ${N - placed - removed}/${N}`;
  $('#session-name').textContent = `${S.name} · ${fmtDateTime(S.createdAt)}${S.finished ? ' · ✅ xong' : ''}`;
}
function renderSaveState(text) {
  const el = $('#save-state');
  el.classList.toggle('err', saveError && !text);
  el.textContent = text || (saveError ? '● Chưa lưu được' : '✓ Đã lưu');
}

const cardView = () => (store.get('tlc:cardView') === 'full' ? 'full' : 'compact');
function setCardView(v) {
  store.set('tlc:cardView', v);
  renderBoard();
}
const spiritDot = (c) => h('span', { class: 'dot', style: `--sc:${SPIRITS[c.spirit].color}`, 'aria-hidden': 'true' });
const catBadge = (c, short = false) => h('span', { class: 'cat-badge', style: `--cc:${CATS[c.category].color}` }, short ? CATS[c.category].short : CATS[c.category].name);
function thumb(c, cls = 'thumb') {
  return h('span', { class: cls }, h('img', { src: c.image, alt: '', loading: 'lazy', draggable: 'false', onerror: (e) => { if (e.target.src !== c.iba.image) e.target.src = c.iba.image; } }));
}
function chip(id, kind = '') {
  const c = drink(id);
  const full = cardView() === 'full' && kind !== 'removed';
  const cls = ['chip', kind, full ? 'full' : '', id === lastTouched ? 'flash' : ''].filter(Boolean).join(' ');
  return h('div', {
    class: cls, draggable: 'true', dataset: { id, pop: id }, tabindex: '0',
    'aria-label': `${c.name}, ${c.base}, ${CATS[c.category].name}`,
  },
  thumb(c),
  h('span', { class: 'chip-text' },
    h('b', {}, c.name),
    h('small', {}, spiritDot(c), c.base),
    full ? h('span', { class: 'chip-meta' }, catBadge(c, true), c.year ? h('span', {}, c.year) : null) : null,
    full ? h('span', { class: 'chip-short' }, c.short) : null));
}
function renderBoard() {
  if (inlineEditing()) return;
  const view = cardView();
  $$('#view-toggle .seg-btn').forEach((b) => b.classList.toggle('on', b.dataset.view === view));
  $('#board-count').textContent = `${ACTIVE.length} ly · 3 dòng IBA`;
  const wrap = $('#tiers');
  wrap.classList.toggle('full', view === 'full');
  wrap.replaceChildren(...LIST.tiers.map((t, i) => {
    const zone = h('div', { class: 'tier-cards', dataset: { tier: t.id, hint: i < 9 ? `Xếp vào đây · ${i + 1}` : 'Xếp vào đây' } }, S.tiers[t.id].map((id) => chip(id)));
    return h('section', { class: 'tier', style: `--c:${t.color};--t:${t.text || '#fff'}` },
      h('div', { class: 'tier-label' },
        h('span', { class: 'tier-num' }, i + 1),
        h('div', { class: 'tier-name', dataset: { edit: 'tier', tier: t.id, prop: 'name' }, title: 'Bấm để sửa tên hạng' }, t.name),
        h('div', { class: 'tier-sub', dataset: { edit: 'tier', tier: t.id, prop: 'sub' }, title: 'Bấm để sửa mô tả hạng' }, t.sub),
        h('button', { type: 'button', class: 'tier-color-btn', dataset: { tier: t.id }, title: 'Đổi màu hạng', 'aria-label': 'Đổi màu hạng' }, '🎨'),
        S.tiers[t.id].length ? h('span', { class: 'tier-count' }, S.tiers[t.id].length) : null),
      zone);
  }), h('button', { type: 'button', class: 'add-tier', onclick: addTierQuick, title: 'Thêm một hạng mới' }, '＋ Thêm hạng'));
  const rz = $('#removed');
  rz.replaceChildren(
    h('span', { class: 'label' }, `Chưa thử / bỏ qua (${S.removed.length})`),
    ...S.removed.map((id) => chip(id, 'removed')),
    ...(S.removed.length ? [] : [h('span', {}, 'Kéo vào đây những ly bạn chưa uống bao giờ')]),
  );
}
/* Dưới quầy: một dòng gợi ý + “Để sau · Chưa thử”. Trên máy tính xếp hạng bằng cách bấm thẳng vào hàng trên bảng
   (hoặc phím số, hoặc kéo thả); trên điện thoại bảng nằm xa nên có thêm hàng nút hạng gọn. */
function renderPicker() {
  const p = $('#picker');
  document.body.classList.toggle('placing', !!(S.current && !rolling));
  if (!S.current || rolling) { p.hidden = true; p.replaceChildren(); return; }
  p.hidden = false;
  const n = Math.min(9, LIST.tiers.length);
  p.replaceChildren(
    h('div', { class: 'picker-head' },
      h('span', { class: 'picker-hint' }, `Bấm vào một hạng trên bảng · phím 1–${n}`),
      h('span', { class: 'picker-more' },
        h('button', { type: 'button', class: 'link-btn', dataset: { act: 'skip' }, title: 'Đưa ly này xuống cuối hàng và rút ly khác (Shift + N)' }, 'Để sau'),
        h('span', { 'aria-hidden': 'true' }, ' · '),
        h('button', { type: 'button', class: 'link-btn', dataset: { act: 'remove' }, title: 'Chưa uống ly này bao giờ / bỏ qua (X)' }, 'Chưa thử'))),
    h('div', { class: 'picker-tiers', style: `--n:${LIST.tiers.length}` }, LIST.tiers.map((t, i) =>
      h('button', { type: 'button', class: 'pick', style: `--c:${t.color};--t:${t.text}`, dataset: { act: 'place', tier: t.id }, title: t.sub },
        h('span', { class: 'pick-name' }, t.name)))));
}
function renderStage() {
  const st = $('#stage');
  renderPicker();
  updateDrawButton();
  if (!S.current) {
    st.className = 'stage empty';
    const group = S.drawMode === 'group';
    st.replaceChildren(S.finished
      ? h('div', { class: 'done' },
        h('div', { class: 'done-title' }, '🥂 Cạn ly!'),
        h('div', { class: 'done-sub' }, `Đã xếp hết ${playDrinks().length} ly`),
        h('button', { type: 'button', class: 'btn primary', dataset: { act: 'export' } }, 'Tải kết quả'))
      : h('div', { class: 'empty-wrap' },
        h('button', { type: 'button', class: 'draw-cta', dataset: { act: 'draw' } },
          h('span', { class: 'draw-cta-icon' }, group ? '🍸' : '🎲'),
          h('span', { class: 'draw-cta-text' }, group ? 'Ly tiếp theo' : 'Rút một ly'),
          h('small', {}, group ? `lần lượt theo ${GROUP_BY[S.groupBy].lower} · hoặc nhấn Space` : 'hoặc nhấn Space')),
        h('button', { type: 'button', class: 'link-btn choose-link', dataset: { act: 'choose' } }, '☰ Chọn ly muốn xếp')));
    return;
  }
  const c = drink(S.current);
  st.className = 'stage revealed';
  const spec = (label, value, cls) => (value ? h('div', { class: `spec-item ${cls || ''}` }, h('dt', {}, label), h('dd', {}, value)) : null);
  const short = h('div', { class: 'drink-short', tabindex: '0', 'aria-label': 'Mô tả ngắn' }, h('p', {}, c.short));
  st.replaceChildren(h('div', { class: 'reveal', draggable: 'true', dataset: { id: c.id } },
    h('div', { class: 'reveal-main' },
      h('div', { class: 'glass-frame' }, h('img', { src: c.image, alt: `Ly ${c.name} (ảnh: IBA)`, draggable: 'false', onerror: (e) => { if (e.target.src !== c.iba.image) e.target.src = c.iba.image; } })),
      h('div', { class: 'reveal-info' },
        h('div', { class: 'reveal-head' },
          catBadge(c),
          h('div', { class: 'drink-title', title: c.name }, c.name)),
        h('div', { class: 'deco-rule', 'aria-hidden': 'true' }, h('i')),
        h('dl', { class: 'spec' },
          spec('Rượu nền', [spiritDot(c), h('span', {}, c.base)], 'spirit'),
          spec('Ra đời', c.year),
          spec('Xuất xứ', c.origin)),
        short)),
    h('div', { class: 'reveal-actions' },
      h('button', { type: 'button', class: 'pill-btn info-btn', id: 'info-btn', dataset: { pop: c.id, popDelay: '60', popClick: '1' }, title: 'Rê chuột vào để xem công thức IBA và câu chuyện (phím I)' }, 'ⓘ Chi tiết & câu chuyện'),
      h('a', { class: 'pill-btn ghost', href: c.iba.url, target: '_blank', rel: 'noopener', draggable: 'false', title: 'Mở trang IBA (O)' }, 'IBA ↗'),
      c.iba.video ? h('a', { class: 'pill-btn ghost', href: c.iba.video, target: '_blank', rel: 'noopener', draggable: 'false', title: 'Video hướng dẫn pha của IBA' }, '▶ Video') : null)));
  watchScrollFade(short);
}
/** Mô tả dài hơn chỗ trống thì cho cuộn và làm mờ mép dưới; cuộn tới cuối thì bỏ mờ */
function watchScrollFade(el) {
  const update = () => {
    el.classList.toggle('more', el.scrollHeight > el.clientHeight + 2);
    el.classList.toggle('end', el.scrollTop + el.clientHeight >= el.scrollHeight - 2);
  };
  el.addEventListener('scroll', update, { passive: true });
  if (window.ResizeObserver) new ResizeObserver(update).observe(el);
  requestAnimationFrame(update);
}

/* ======================================================================
 * Popover thông tin mở rộng: rê chuột (không cần bấm) vào ly để xem.
 * Thiết kế như một khung tin nhắn: ảnh, giới thiệu, công thức IBA, câu chuyện.
 * ==================================================================== */
const pop = $('#pop');
const POP_TOP_LAYER = typeof pop.showPopover === 'function';
if (POP_TOP_LAYER) pop.setAttribute('popover', 'manual'); // nổi trên cả hộp thoại (top layer)
let popId = null;
let popAnchor = null;
let popShowTimer = null;
let popHideTimer = null;
let popPinned = false; // mở bằng bấm/phím: không tự ẩn khi rời chuột

function msg(cls, ...kids) { return h('div', { class: `msg ${cls || ''}` }, ...kids); }
function popContent(c) {
  const ing = c.iba.ingredients.map((x) => {
    const m = /^([\d.,/\s-]+(?:ml|tsp|teaspoons?|bar spoons?|dashes?|drops?|pcs|tablespoons?|cl)?\b)\s*(.*)$/i.exec(x);
    return h('li', {}, m && m[2] ? [h('b', {}, m[1].trim()), ' ', m[2]] : x);
  });
  const fact = (k, v) => (v ? [h('dt', {}, k), h('dd', {}, v)] : null);
  const place = locate(c.id);
  const tier = place.zone === 'tier' ? tierById(place.tier) : null;
  const paragraphs = c.story.split(/\n\s*\n/).map((p) => h('p', {}, p));
  return [
    h('header', { class: 'pop-head' },
      h('span', { class: 'pop-avatar' }, h('img', { src: c.image, alt: '' })),
      h('span', { class: 'pop-who' },
        h('b', {}, c.name),
        h('small', {}, h('span', { class: 'online', style: `--cc:${CATS[c.category].color}` }), `${CATS[c.category].name} · IBA Official Cocktail`)),
      h('button', { type: 'button', class: 'pop-x', title: 'Đóng (Esc)', 'aria-label': 'Đóng', onclick: hidePop }, '✕')),
    h('div', { class: 'pop-thread' },
      h('div', { class: 'msg-day' }, c.year ? `${c.year} · ${c.origin}` : c.origin),
      msg('photo', h('img', { src: c.image, alt: `Ly ${c.name} (ảnh: IBA)` }), h('span', { class: 'photo-cap' }, 'Ảnh: iba-world.com')),
      msg('', h('p', { class: 'lead' }, c.short),
        h('div', { class: 'taste' }, c.taste.split('·').map((t) => h('span', {}, t.trim()))),
        h('dl', { class: 'facts' },
          fact('Dòng IBA', `${CATS[c.category].name} (${CATS[c.category].vi})`),
          fact('Rượu nền', h('span', {}, spiritDot(c), ` ${c.base}`)),
          fact('Ra đời', c.year), fact('Nơi', c.origin), fact('Người tạo', c.creator))),
      msg('recipe',
        h('div', { class: 'msg-title' }, '📋 Công thức IBA'),
        h('ul', { class: 'ing' }, ing),
        h('div', { class: 'msg-sub' }, 'Cách pha'),
        h('ol', { class: 'steps-iba' }, c.iba.method.map((s) => h('li', {}, s))),
        c.iba.garnish ? [h('div', { class: 'msg-sub' }, 'Trang trí'), h('p', {}, c.iba.garnish)] : null,
        c.iba.note ? [h('div', { class: 'msg-sub' }, 'Ghi chú của IBA'), h('p', { class: 'note' }, c.iba.note)] : null,
        h('span', { class: 'msg-src' }, 'Nguyên văn từ iba-world.com')),
      msg('story', h('div', { class: 'msg-title' }, '📖 Câu chuyện đằng sau ly rượu'), paragraphs),
      tier ? msg('mine', 'Mình đang xếp ly này ở hạng ', h('span', { class: 'tag', style: `--c:${tier.color};--t:${tier.text}` }, tier.name)) : null),
    h('footer', { class: 'pop-foot' },
      h('a', { href: c.iba.url, target: '_blank', rel: 'noopener' }, 'Trang IBA ↗'),
      c.iba.video ? h('a', { href: c.iba.video, target: '_blank', rel: 'noopener' }, '▶ Video pha chế') : null,
      c.iba.views ? h('span', { class: 'views' }, `👁 ${fmtViews(c.iba.views)} lượt xem trên IBA`) : null),
  ];
}
function positionPop() {
  if (!popAnchor || !popAnchor.isConnected) return hidePop();
  const r = popAnchor.getBoundingClientRect();
  const vw = document.documentElement.clientWidth;
  const vh = window.innerHeight;
  const W = pop.offsetWidth;
  const H = pop.offsetHeight;
  const gap = 14;
  let side;
  let left;
  let top;
  if (r.right + gap + W <= vw - 10) { side = 'right'; left = r.right + gap; } else if (r.left - gap - W >= 10) { side = 'left'; left = r.left - gap - W; }
  if (side) {
    top = Math.min(Math.max(10, r.top + r.height / 2 - 60), vh - H - 10);
    pop.style.setProperty('--tail-y', `${Math.min(Math.max(18, r.top + r.height / 2 - top), H - 18)}px`);
  } else { // màn hình hẹp: hiện bên dưới / bên trên, không đủ chỗ thì thành tấm trượt từ đáy màn hình
    left = Math.min(Math.max(10, r.left + r.width / 2 - W / 2), vw - W - 10);
    const below = vh - r.bottom - gap - 10;
    const above = r.top - gap - 10;
    if (H <= below) { side = 'bottom'; top = r.bottom + gap; } else if (H <= above) { side = 'top'; top = r.top - gap - H; } else { side = 'sheet'; left = (vw - W) / 2; top = vh - H - 10; }
    pop.style.setProperty('--tail-x', `${Math.min(Math.max(18, r.left + r.width / 2 - left), W - 18)}px`);
  }
  pop.dataset.side = side;
  pop.style.left = `${Math.round(left)}px`;
  pop.style.top = `${Math.round(Math.max(10, top))}px`;
}
function showPop(anchor, id, { pinned = false } = {}) {
  clearTimeout(popShowTimer);
  clearTimeout(popHideTimer);
  const c = drink(id);
  if (!c || rolling || dragId) return;
  if (popId !== id) {
    pop.replaceChildren(...popContent(c));
    pop.scrollTop = 0;
    $('.pop-thread', pop).scrollTop = 0;
  }
  popId = id;
  popAnchor = anchor;
  popPinned = pinned;
  $$('.pop-anchor').forEach((x) => x.classList.remove('pop-anchor'));
  anchor.classList.add('pop-anchor');
  if (!pop.classList.contains('open')) {
    pop.classList.add('open');
    if (POP_TOP_LAYER) { try { pop.showPopover(); } catch { /* đã mở */ } }
  } else if (POP_TOP_LAYER && dlg.open) { // đưa popover lên trên hộp thoại vừa mở
    try { pop.hidePopover(); pop.showPopover(); } catch { /* ignore */ }
  }
  positionPop();
}
function hidePop() {
  clearTimeout(popShowTimer);
  clearTimeout(popHideTimer);
  if (!pop.classList.contains('open')) return;
  pop.classList.remove('open');
  if (POP_TOP_LAYER) { try { pop.hidePopover(); } catch { /* đã đóng */ } }
  $$('.pop-anchor').forEach((x) => x.classList.remove('pop-anchor'));
  popAnchor = null;
  popPinned = false;
}
function hidePopSoon(ms = 260) {
  clearTimeout(popShowTimer);
  if (popPinned) return;
  clearTimeout(popHideTimer);
  popHideTimer = setTimeout(hidePop, ms);
}
const popTarget = (e) => e.target.closest && e.target.closest('[data-pop]');
document.addEventListener('pointerover', (e) => {
  if (e.pointerType === 'touch') return;
  const a = popTarget(e);
  if (!a || a.contains(e.relatedTarget)) return;
  if (popAnchor === a && pop.classList.contains('open')) { clearTimeout(popHideTimer); return; }
  clearTimeout(popShowTimer);
  const delay = Number(a.dataset.popDelay || (pop.classList.contains('open') ? 140 : 380));
  popShowTimer = setTimeout(() => showPop(a, a.dataset.pop), delay);
});
document.addEventListener('pointerout', (e) => {
  if (e.pointerType === 'touch') return;
  const a = popTarget(e);
  if (!a || a.contains(e.relatedTarget)) return;
  clearTimeout(popShowTimer);
  if (popAnchor === a && !pop.contains(e.relatedTarget)) hidePopSoon();
});
pop.addEventListener('pointerenter', () => clearTimeout(popHideTimer));
pop.addEventListener('pointerleave', (e) => { if (!(popAnchor && popAnchor.contains(e.relatedTarget))) hidePopSoon(200); });
// trên điện thoại / bằng bàn phím: bấm nút ⓘ để mở hoặc đóng
document.addEventListener('click', (e) => {
  const a = e.target.closest && e.target.closest('[data-pop-click]');
  if (a) {
    e.preventDefault();
    if (pop.classList.contains('open') && popAnchor === a && popPinned) hidePop(); else showPop(a, a.dataset.pop, { pinned: true });
    return;
  }
  if (pop.classList.contains('open') && popPinned && !pop.contains(e.target)) hidePop();
});
document.addEventListener('focusin', (e) => {
  const a = e.target.matches && e.target.matches('.chip[data-pop]') ? e.target : null;
  if (a && e.target.matches(':focus-visible')) showPop(a, a.dataset.pop);
});
document.addEventListener('focusout', (e) => { if (e.target.matches && e.target.matches('.chip[data-pop]') && popAnchor === e.target) hidePopSoon(); });
window.addEventListener('scroll', (e) => { if (pop.classList.contains('open') && !pop.contains(e.target)) hidePop(); }, true);
window.addEventListener('resize', () => { if (pop.classList.contains('open')) positionPop(); });
function togglePopForCurrent() {
  const b = $('#info-btn');
  if (!b) return toast('Rút một ly trước đã', 'warn');
  if (pop.classList.contains('open') && popAnchor === b) hidePop(); else showPop(b, b.dataset.pop, { pinned: true });
}

/* ---------------- bấm vào một hàng trên bảng để xếp ly đang trên quầy ---------------- */
$('#tiers').addEventListener('click', (e) => {
  if (!S || !S.current || rolling) return;
  const row = e.target.closest('.tier');
  if (!row || e.target.closest('.chip, [data-edit], button, a, .editing')) return;
  const zone = row.querySelector('.tier-cards');
  if (zone) place(S.current, zone.dataset.tier);
});

/* ---------------- drag & drop ---------------- */
let dragId = null;
const marker = h('div', { class: 'drop-marker' });
function dropZoneAt(target) {
  if (target && target.nodeType === 3) target = target.parentElement;
  let zone = target.closest && target.closest('.tier-cards, .removed-zone, #stage');
  if (!zone) {
    const row = target.closest && target.closest('.tier');
    if (row) zone = row.querySelector('.tier-cards');
  }
  return zone;
}
function zoneChips(zone) {
  return $$('.chip', zone).filter((c) => c.dataset.id !== dragId);
}
function insertBefore(zone, x, y) {
  for (const c of zoneChips(zone)) {
    const r = c.getBoundingClientRect();
    if (y < r.top) return c;
    if (y <= r.bottom && x < r.left + r.width / 2) return c;
  }
  return null;
}
document.addEventListener('dragstart', (e) => {
  const el = e.target.closest && e.target.closest('[draggable="true"][data-id]');
  if (!el || rolling) return;
  hidePop();
  dragId = el.dataset.id;
  e.dataTransfer.setData('text/plain', dragId);
  e.dataTransfer.effectAllowed = 'move';
  requestAnimationFrame(() => el.classList.add('dragging'));
});
document.addEventListener('dragend', () => {
  dragId = null;
  marker.remove();
  $$('.dragging').forEach((x) => x.classList.remove('dragging'));
  $$('.drop-hover').forEach((x) => x.classList.remove('drop-hover'));
});
document.addEventListener('dragover', (e) => {
  if (!dragId) return;
  const zone = dropZoneAt(e.target);
  $$('.drop-hover').forEach((x) => { if (x !== zone) x.classList.remove('drop-hover'); });
  if (!zone) { marker.remove(); return; }
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';
  zone.classList.add('drop-hover');
  if (zone.classList.contains('tier-cards')) {
    const before = insertBefore(zone, e.clientX, e.clientY);
    if (marker.nextSibling !== before || marker.parentNode !== zone) zone.insertBefore(marker, before);
  } else marker.remove();
});
document.addEventListener('drop', (e) => {
  if (!dragId) return;
  const zone = dropZoneAt(e.target);
  if (!zone) return;
  e.preventDefault();
  const id = dragId;
  marker.remove();
  if (zone.classList.contains('tier-cards')) {
    const chips = zoneChips(zone);
    const b = insertBefore(zone, e.clientX, e.clientY);
    place(id, zone.dataset.tier, b ? chips.indexOf(b) : chips.length);
  } else if (zone.classList.contains('removed-zone')) {
    if (locate(id).zone !== 'removed') removeDrink(id);
  } else if (zone.id === 'stage') {
    if (S.current !== id) toStage(id);
  }
});
document.addEventListener('contextmenu', (e) => {
  const c = e.target.closest && e.target.closest('.chip[data-id]');
  if (!c) return;
  e.preventDefault();
  toStage(c.dataset.id);
});
$('#stage').addEventListener('dblclick', (e) => {
  if (!S || !S.current || rolling || e.target.closest('button, a')) return;
  window.getSelection().removeAllRanges();
  openChooser();
});
document.addEventListener('dblclick', (e) => {
  const c = e.target.closest && e.target.closest('.chip.removed[data-id]');
  if (c) restoreDrink(c.dataset.id);
});

/* ---------------- modal ---------------- */
const dlg = $('#modal');
function openModal(title, body, { wide = false, onKey = null, onClose = null } = {}) {
  hidePop();
  if (dlg.open) dlg.close();
  $('#modal-title').textContent = title;
  $('#modal-body').replaceChildren(body);
  dlg.classList.toggle('wide', wide);
  modalKey = onKey;
  dlg._onClose = onClose;
  dlg.showModal();
}
function closeModal() { if (dlg.open) dlg.close(); }
dlg.addEventListener('close', () => {
  hidePop();
  const f = dlg._onClose;
  dlg._onClose = null;
  modalKey = null;
  if (f) f();
});
dlg.addEventListener('click', (e) => { if (e.target === dlg) closeModal(); });

function toast(msgText, kind = 'info') {
  const el = h('div', { class: `toast ${kind}` }, msgText);
  $('#toasts').append(el);
  while ($('#toasts').children.length > 4) $('#toasts').firstChild.remove();
  setTimeout(() => el.classList.add('out'), 2800);
  setTimeout(() => el.remove(), 3200);
}
/* ---------- đăng nhập (khi bật APP_PASSWORD) ---------- */
let loginPromise = null;
function askLogin() {
  if (loginPromise) return loginPromise;
  loginPromise = new Promise((resolve) => {
    let ok = false;
    const show = () => {
      const input = h('input', { type: 'password', required: true, autocomplete: 'current-password', placeholder: 'Mật khẩu' });
      const err = h('p', { class: 'warn-text', style: 'grid-column:1/-1;margin:0' });
      const f = h('form', { class: 'form' },
        h('label', { class: 'full' }, 'Trang này có mật khẩu, nhập để tiếp tục', input),
        err,
        h('div', { class: 'row', style: 'grid-column:1/-1;justify-content:flex-end' }, h('button', { type: 'submit', class: 'btn primary' }, 'Vào')));
      f.addEventListener('submit', async (e) => {
        e.preventDefault();
        const r = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: input.value }) });
        if (r.ok) { ok = true; closeModal(); resolve(); } else { err.textContent = 'Sai mật khẩu, thử lại nhé.'; input.select(); }
      });
      openModal('🔒 Đăng nhập', f, { onClose: () => { if (!ok) setTimeout(show, 200); } });
      setTimeout(() => input.focus(), 30);
    };
    show();
  }).finally(() => { loginPromise = null; });
  return loginPromise;
}

/* ---------- Vote ---------- */
function openVote() {
  if (!S.current) return toast('Rút một ly trước đã', 'warn');
  const id = S.current;
  const c = drink(id);
  const counts = LIST.tiers.map(() => 0);
  let dur = Number(store.get('tlc:voteDur')) || 30;
  let left = dur;
  let timer = null;
  const body = h('div', { class: 'vote' });
  const stop = () => { clearInterval(timer); timer = null; };
  const start = () => {
    if (timer) return;
    if (left <= 0) left = dur;
    timer = setInterval(() => { left--; if (left <= 0) { left = 0; stop(); toast('⏱ Hết giờ! Nhấn Enter để chốt', 'ok'); } paint(); }, 1000);
  };
  const winner = () => { const mx = Math.max(...counts); return mx > 0 ? counts.indexOf(mx) : -1; };
  const bump = (i, d) => { counts[i] = Math.max(0, counts[i] + d); paint(); };
  const apply = () => {
    const w = winner();
    if (w < 0) return toast('Chưa có phiếu nào', 'warn');
    log({ type: 'vote', item: id, counts: [...counts], tier: LIST.tiers[w].id });
    closeModal();
    if (S.current === id) place(id, LIST.tiers[w].id);
  };
  function paint() {
    const mx = Math.max(1, ...counts);
    const w = winner();
    const mm = String(Math.floor(left / 60)).padStart(2, '0');
    const ss = String(left % 60).padStart(2, '0');
    body.replaceChildren(
      h('div', { class: 'vote-head' }, thumb(c, 'vote-thumb'), h('div', {}, h('div', { class: 'vote-song' }, c.name), h('div', { class: 'muted' }, `${c.base} · ${CATS[c.category].name}`))),
      h('div', { class: `vote-timer${timer && left <= 5 ? ' urgent' : ''}` }, `${mm}:${ss}`),
      h('div', { class: 'vote-cols', style: `--n:${LIST.tiers.length}` }, LIST.tiers.map((t, i) =>
        h('button', {
          type: 'button',
          class: `vote-col${w === i ? ' win' : ''}`,
          style: `--c:${t.color};--t:${t.text}`,
          onclick: () => bump(i, 1),
          oncontextmenu: (e) => { e.preventDefault(); bump(i, -1); },
        },
        h('div', { class: 'vote-bar-wrap' }, h('div', { class: 'vote-bar', style: `height:${(counts[i] / mx) * 100}%` })),
        h('div', { class: 'vote-count' }, counts[i]),
        h('div', { class: 'vote-name' }, `${i + 1} · ${t.name}`)))),
      h('div', { class: 'vote-actions' },
        h('div', { class: 'row' },
          [15, 30, 60].map((s) => h('button', {
            type: 'button', class: `btn sm${dur === s ? ' primary' : ''}`,
            onclick: () => { dur = s; store.set('tlc:voteDur', String(s)); stop(); left = s; paint(); },
          }, `${s}s`)),
          h('button', { type: 'button', class: 'btn sm', onclick: () => { timer ? stop() : start(); paint(); } }, timer ? '❚❚ Dừng' : '▶ Chạy giờ'),
          h('button', { type: 'button', class: 'btn sm', onclick: () => { stop(); left = dur; counts.fill(0); paint(); } }, '↺ Làm lại')),
        h('button', { type: 'button', class: 'btn primary', onclick: apply }, w >= 0 ? `Chốt → ${LIST.tiers[w].name} (Enter)` : 'Chốt (Enter)')),
      h('p', { class: 'muted' }, `Bấm vào cột (hoặc phím 1–${Math.min(9, LIST.tiers.length)}) để thêm phiếu, chuột phải để bớt. Space chạy / dừng giờ, Enter để chốt.`),
    );
  }
  openModal('⏱ Cả bàn cùng vote', body, {
    onKey: (e) => {
      const dm = /^(Digit|Numpad)(\d)$/.exec(e.code);
      if (dm) { const i = Number(dm[2]) - 1; if (i >= 0 && i < counts.length) { e.preventDefault(); bump(i, e.shiftKey ? -1 : 1); } return; }
      if (e.code === 'Space') { e.preventDefault(); timer ? stop() : start(); paint(); }
      if (e.key === 'Enter') { e.preventDefault(); apply(); }
    },
    onClose: stop,
  });
  paint();
}

/* ---------- Luật ---------- */
function openRules() {
  const steps = [
    ['🎲', 'Bấm Rút ly để bartender lắc ra một ly.'],
    ['ⓘ', 'Rê chuột vào ly (không cần bấm) để xem công thức IBA và câu chuyện.'],
    ['👆', 'Bấm vào một hàng trên bảng (hoặc phím số) để xếp ly.'],
  ];
  const tips = [
    'Rê chuột vào bất kỳ ly nào trên bảng cũng hiện khung thông tin đầy đủ. Trên điện thoại, bấm nút ⓘ.',
    'Chưa uống ly nào bao giờ? Bấm “Chưa thử” (phím X) để để riêng ra.',
    'Tắt nút trộn 🔀 để rút lần lượt theo dòng IBA hoặc theo rượu nền (đổi trong Quầy bar 🍸).',
    'Quầy bar 🍸: bỏ tick dòng, loại rượu nền hoặc từng ly không muốn xếp lượt này.',
    'Nút “Gọn / Đầy đủ” trên bảng: đổi kiểu thẻ, bản đầy đủ có mô tả ngắn.',
    'Kéo thẻ để đổi hạng hoặc đổi thứ tự. Chuột phải vào thẻ để đưa ly lên quầy xem lại.',
    'Bấm vào tiêu đề hoặc tên hạng để sửa chữ.',
  ];
  const keys = [
    ['Space', 'Rút ly · mở / đóng thông tin ly'], ['N', 'Rút ly (Shift + N: để sau)'], [`1 – ${Math.min(9, LIST.tiers.length)}`, 'Xếp vào hạng'], ['X', 'Chưa thử / bỏ qua'], ['Z', 'Hoàn tác'],
    ['I', 'Thông tin ly'], ['O', 'Mở trang IBA'], ['S', 'Bật/tắt ngẫu nhiên'], ['L', 'Chọn ly'], ['F', 'Quầy bar (lọc ly)'], ['V', 'Đổi kiểu thẻ'], ['T', 'Vote'], ['M', 'Menu'],
  ];
  openModal('Cách chơi', h('div', { class: 'rules' },
    h('ol', { class: 'steps' }, steps.map(([icon, text]) => h('li', {}, h('span', { class: 'step-icon' }, icon), text))),
    h('h3', {}, 'Các hạng'),
    h('dl', {}, LIST.tiers.map((t, i) => [
      h('dt', {}, h('span', { class: 'tag', style: `--c:${t.color};--t:${t.text}` }, `${i + 1} · ${t.name}`)),
      h('dd', {}, t.sub)])),
    h('h3', {}, '3 dòng cocktail của IBA'),
    h('dl', {}, CAT_ORDER.map((k) => [
      h('dt', {}, h('span', { class: 'cat-badge', style: `--cc:${CATS[k].color}` }, CATS[k].name)),
      h('dd', {}, `${CATS[k].vi} · ${CATALOG.filter((c) => c.category === k).length} ly`)])),
    h('h3', {}, 'Mẹo'),
    h('ul', { class: 'tips' }, tips.map((t) => h('li', {}, t))),
    h('h3', {}, 'Phím tắt'),
    h('div', { class: 'keys' }, keys.map(([k, d]) => h('div', { class: 'key' }, h('kbd', {}, k), h('span', {}, d)))),
    h('p', { class: 'muted', style: 'margin-top:16px' }, 'Ảnh, công thức, cách pha và trang trí lấy nguyên văn từ iba-world.com. Mô tả, rượu nền và câu chuyện được viết thêm bằng tiếng Việt.')));
}

/* ---------- Menu ---------- */
function openMenu() {
  const item = (title, desc, fn, cls = '') => h('button', { type: 'button', class: `menu-item ${cls}`, onclick: fn }, h('b', {}, title), h('span', {}, desc));
  openModal('Menu', h('div', { class: 'menu-grid' },
    item('🆕 Lần xếp mới', 'Bắt đầu lại từ đầu', () => {
      if (confirm('Bắt đầu lần xếp mới? Lần xếp hiện tại vẫn được lưu.')) { closeModal(); newSession(); }
    }),
    item('🗂 Lịch sử', 'Mở lại các lần xếp trước', openHistory),
    item('🍸 Quầy bar', `Lọc theo dòng, rượu nền · đang ${playDrinks().length}/${ACTIVE.length} ly`, openBarMenu),
    item('☰ Chọn ly', 'Bấm một ly để đưa lên quầy ngay', openChooser),
    item('🗑 Quản lý ly', 'Xoá hoặc khôi phục ly trong danh sách', openManage),
    item('📜 Nhật ký', `${S.events.length} thao tác`, openLog),
    item('🎨 Sửa tiêu đề & hạng', 'Tên, màu, thêm hoặc xoá hạng', () => openLabelEditor()),
    item('✏️ Đổi tên lần xếp', S.name, renameSession),
    item(`🃏 Kiểu thẻ: ${cardView() === 'full' ? 'Đầy đủ' : 'Gọn'}`, 'Bấm để đổi (phím V)', () => { setCardView(cardView() === 'full' ? 'compact' : 'full'); closeModal(); }),
    item('⬇️ Tải kết quả', 'File .md', () => exportSession(S.id)),
    item('💾 Sao lưu', 'File .json', exportJSON),
    item('📥 Khôi phục từ file', 'Nhập file .json', importSessions),
  ));
}
/* ---------- Sửa tiêu đề & các hạng ---------- */
function idealText(hex) {
  const n = parseInt(String(hex).replace('#', ''), 16);
  const r = (n >> 16) & 255; const g = (n >> 8) & 255; const b = n & 255;
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.6 ? '#2a1a0e' : '#ffffff';
}
const TIER_COLORS = ['#b8324a', '#d9692e', '#e0a845', '#8fa86a', '#6d7b86', '#4fb3a9', '#9b7fd1', '#c2577a'];
/* Bảng màu dải: màu đầu cho hạng cao nhất, màu cuối cho hạng thấp nhất */
const PALETTES = [
  { id: 'bar', name: 'Quầy bar', stops: ['#b8324a', '#d9692e', '#e0a845', '#8fa86a', '#6d7b86'] },
  { id: 'negroni', name: 'Negroni', stops: ['#7d1424', '#b3262f', '#dd4d34', '#f08a4b', '#f6c17d'] },
  { id: 'whisky', name: 'Whisky', stops: ['#4f2410', '#7f421c', '#b06d2b', '#d59f58', '#ecd3a1'] },
  { id: 'tiki', name: 'Tiki', stops: ['#e4572e', '#f3a712', '#a8c256', '#29a19c', '#2e5e73'] },
  { id: 'citrus', name: 'Cam chanh', stops: ['#f4c430', '#f5a742', '#e98a4e', '#a9cf54', '#58b368'] },
  { id: 'midnight', name: 'Nửa đêm', stops: ['#d4a5e0', '#a383db', '#7083dc', '#4f9ad6', '#3fb6c4'] },
  { id: 'classic', name: 'Kinh điển', stops: ['#ff7f7f', '#ffbf7f', '#ffdf7f', '#ffff7f', '#bfff7f', '#7fff7f'] },
];
const hexToRgb = (hex) => { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const rgbToHex = (rgb) => `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
function sampleStops(stops, n) {
  if (n <= 1) return [stops[0]];
  return Array.from({ length: n }, (_, i) => {
    const x = (i / (n - 1)) * (stops.length - 1);
    const k = Math.min(Math.floor(x), stops.length - 2);
    const f = x - k;
    const a = hexToRgb(stops[k]); const b = hexToRgb(stops[k + 1]);
    return rgbToHex(a.map((v, j) => v + (b[j] - v) * f));
  });
}
function recolor(tiers, paletteId) {
  const pal = PALETTES.find((x) => x.id === paletteId);
  if (!pal) return tiers;
  sampleStops(pal.stops, tiers.length).forEach((c, i) => { tiers[i].color = c; tiers[i].text = idealText(c); });
  return tiers;
}
function newTier(existing, name = 'HẠNG MỚI') {
  const used = new Set(existing.map((t) => t.id));
  let id = slug(name);
  for (let n = 2; used.has(id); n++) id = `${slug(name)}-${n}`;
  const color = TIER_COLORS.find((c) => !existing.some((t) => t.color === c)) || TIER_COLORS[existing.length % TIER_COLORS.length];
  return { id, name, sub: '', color, text: idealText(color) };
}
function applyTiers(tiers) {
  LIST.tiers = recolor(tiers, LIST.palette);
  normalizeSession(S);
  saveList();
  log({ type: 'edit-labels' });
  checkFinished();
  save();
  renderHeader();
  render();
}
function addTierQuick() {
  if (!S || inlineEditing()) return;
  const t = newTier(LIST.tiers);
  applyTiers([...LIST.tiers, t]);
  const el = $(`.tier-name[data-tier="${t.id}"]`);
  if (el) { el.scrollIntoView({ block: 'nearest' }); startInlineEdit(el); }
}
const GRIP = '<svg width="14" height="20" viewBox="0 0 14 20" aria-hidden="true"><g fill="currentColor"><circle cx="4" cy="4" r="1.8"/><circle cx="10" cy="4" r="1.8"/><circle cx="4" cy="10" r="1.8"/><circle cx="10" cy="10" r="1.8"/><circle cx="4" cy="16" r="1.8"/><circle cx="10" cy="16" r="1.8"/></g></svg>';
function openLabelEditor(focus = null) {
  const draft = {
    eyebrow: LIST.eyebrow, title: LIST.title, description: LIST.description,
    palette: LIST.palette || 'custom',
    tiers: LIST.tiers.map((t) => ({ ...t })),
  };
  const field = (label, value, onInput, { area = false, key = null, max = 200 } = {}) => {
    const input = area
      ? h('textarea', { rows: 3, maxlength: max, dataset: { key: key || '' } }, value)
      : h('input', { type: 'text', value, maxlength: max, dataset: { key: key || '' } });
    input.addEventListener('input', () => onInput(input.value));
    return h('label', { class: 'full' }, label, input);
  };

  const palettes = h('div', { class: 'palette-row' });
  function paintPalettes() {
    const custom = h('button', { type: 'button', class: `palette${draft.palette === 'custom' ? ' on' : ''}`, onclick: () => { draft.palette = 'custom'; paintPalettes(); } },
      h('span', { class: 'palette-bar', style: `background:linear-gradient(90deg,${draft.tiers.map((t) => t.color).join(',') || '#ccc,#ccc'})` }),
      h('span', { class: 'palette-name' }, 'Tự chọn'));
    palettes.replaceChildren(...PALETTES.map((pal) => h('button', {
      type: 'button',
      class: `palette${draft.palette === pal.id ? ' on' : ''}`,
      onclick: () => { draft.palette = pal.id; recolor(draft.tiers, pal.id); paintPalettes(); paintRows(); },
    }, h('span', { class: 'palette-bar', style: `background:linear-gradient(90deg,${pal.stops.join(',')})` }), h('span', { class: 'palette-name' }, pal.name))), custom);
  }

  const list = h('div', { class: 'tier-edit-list' });
  const reorder = (order) => {
    draft.tiers = order;
    recolor(draft.tiers, draft.palette);
    paintRows();
    paintPalettes();
  };
  const removeAt = (i) => {
    if (draft.tiers.length <= 1) return toast('Cần ít nhất 1 hạng', 'warn');
    const t = draft.tiers[i];
    const n = (S.tiers[t.id] || []).length;
    if (n && !confirm(`Xoá hạng ${t.name}? ${n} ly trong hạng này sẽ trở lại quầy.`)) return;
    const next = [...draft.tiers]; next.splice(i, 1);
    reorder(next);
  };
  function refreshDom() {
    const rows = [...list.children];
    const pal = PALETTES.find((x) => x.id === draft.palette);
    const cols = pal ? sampleStops(pal.stops, rows.length) : null;
    rows.forEach((row, pos) => {
      const t = draft.tiers[Number(row.dataset.index)];
      const color = cols ? cols[pos] : t.color;
      const pv = row.querySelector('.edit-preview');
      pv.style.setProperty('--c', color);
      pv.style.setProperty('--t', cols ? idealText(color) : t.text);
      pv.querySelector('.tier-num').textContent = pos + 1;
      row.querySelector('.tier-pos').textContent = `Hạng ${pos + 1}`;
      row.querySelector('input[type=color]').value = color;
    });
  }
  function startDrag(e, row) {
    if (e.button !== undefined && e.button !== 0) return;
    e.preventDefault();
    row.classList.add('dragging');
    list.classList.add('sorting');
    const body = $('#modal-body');
    const onMove = (ev) => {
      const br = body.getBoundingClientRect();
      if (ev.clientY < br.top + 50) body.scrollTop -= 14; else if (ev.clientY > br.bottom - 50) body.scrollTop += 14;
      let before = null;
      for (const r of list.children) {
        if (r === row) continue;
        const rect = r.getBoundingClientRect();
        if (ev.clientY < rect.top + rect.height / 2) { before = r; break; }
      }
      if (before !== row.nextSibling && before !== row) { list.insertBefore(row, before); refreshDom(); }
    };
    const onUp = () => {
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerup', onUp);
      document.removeEventListener('pointercancel', onUp);
      row.classList.remove('dragging');
      list.classList.remove('sorting');
      reorder([...list.children].map((r) => draft.tiers[Number(r.dataset.index)]));
    };
    document.addEventListener('pointermove', onMove);
    document.addEventListener('pointerup', onUp);
    document.addEventListener('pointercancel', onUp);
  }
  function paintRows() {
    list.replaceChildren(...draft.tiers.map((t, i) => {
      const preview = h('div', { class: 'tier-label edit-preview', style: `--c:${t.color};--t:${t.text}` },
        h('span', { class: 'tier-num' }, i + 1), h('div', { class: 'tier-name' }, t.name), h('div', { class: 'tier-sub' }, t.sub));
      const paint = () => {
        preview.style.setProperty('--c', t.color);
        preview.style.setProperty('--t', t.text);
        preview.querySelector('.tier-name').textContent = t.name || '…';
        preview.querySelector('.tier-sub').textContent = t.sub;
      };
      const name = h('input', { type: 'text', value: t.name, maxlength: 30, placeholder: 'Tên hạng', dataset: { key: `tier-${t.id}` } });
      name.addEventListener('input', () => { t.name = name.value; paint(); });
      const sub = h('input', { type: 'text', value: t.sub, maxlength: 80, placeholder: 'Mô tả' });
      sub.addEventListener('input', () => { t.sub = sub.value; paint(); });
      const color = h('input', { type: 'color', value: t.color, title: 'Màu' });
      color.addEventListener('input', () => {
        t.color = color.value; t.text = idealText(color.value); paint();
        draft.palette = 'custom';
        paintPalettes();
      });
      const handle = h('button', { type: 'button', class: 'grip', title: 'Kéo để đổi thứ tự', 'aria-label': `Đổi thứ tự hạng ${t.name}`, html: GRIP });
      const row = h('div', { class: 'tier-edit', dataset: { index: i } }, preview,
        h('div', { class: 'tier-edit-fields' },
          h('label', {}, h('span', { class: 'tier-pos' }, `Hạng ${i + 1}`), name),
          h('label', {}, 'Mô tả', sub)),
        h('div', { class: 'tier-edit-tools' },
          h('label', { class: 'tier-edit-color', title: 'Màu' }, color),
          h('button', { type: 'button', class: 'icon-btn danger', title: 'Xoá hạng', onclick: () => removeAt(i) }, '✕'),
          handle));
      handle.addEventListener('pointerdown', (e) => startDrag(e, row));
      handle.addEventListener('keydown', (e) => {
        const d = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
        const j = i + d;
        if (!d || j < 0 || j >= draft.tiers.length) return;
        e.preventDefault();
        const next = [...draft.tiers];
        [next[i], next[j]] = [next[j], next[i]];
        reorder(next);
        list.children[j].querySelector('.grip').focus();
      });
      return row;
    }));
  }
  paintRows();
  paintPalettes();

  const form = h('form', { class: 'label-editor' },
    h('h3', {}, 'Tiêu đề'),
    h('div', { class: 'form' },
      field('Dòng nhỏ phía trên', draft.eyebrow, (v) => { draft.eyebrow = v; }, { key: 'eyebrow', max: 60 }),
      field('Tiêu đề chính', draft.title, (v) => { draft.title = v; }, { key: 'title', max: 60 }),
      field('Mô tả', draft.description, (v) => { draft.description = v; }, { area: true, key: 'description', max: 400 })),
    h('h3', { style: 'margin-top:18px' }, 'Bảng màu'),
    palettes,
    h('h3', { style: 'margin-top:18px' }, 'Các hạng'),
    list,
    h('button', {
      type: 'button', class: 'btn add-tier-btn',
      onclick: () => {
        reorder([...draft.tiers, newTier(draft.tiers)]);
        const inputs = list.querySelectorAll('input[type=text]');
        const last = inputs[inputs.length - 2];
        if (last) { last.focus(); last.select(); }
      },
    }, '＋ Thêm hạng'),
    h('div', { class: 'row', style: 'justify-content:flex-end;margin-top:12px' },
      h('button', { type: 'button', class: 'btn', onclick: closeModal }, 'Huỷ'),
      h('button', { type: 'submit', class: 'btn primary' }, 'Lưu')));
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!draft.title.trim() || draft.tiers.some((t) => !t.name.trim())) return toast('Tiêu đề và tên hạng không được để trống', 'warn');
    LIST.eyebrow = draft.eyebrow.trim();
    LIST.title = draft.title.trim();
    LIST.description = draft.description.trim();
    LIST.palette = draft.palette;
    applyTiers(draft.tiers.map((t) => ({ ...t, name: t.name.trim(), sub: t.sub.trim() })));
    closeModal();
    toast('✓ Đã lưu', 'ok');
  });
  openModal('Sửa tiêu đề & các hạng', form, { wide: true });
  setTimeout(() => {
    const el = focus && form.querySelector(`[data-key="${focus}"]`);
    if (el) { el.focus(); if (el.select) el.select(); }
  }, 40);
}

/* ---------- Sửa trực tiếp tại chỗ: bấm vào chữ -> gõ -> Enter lưu / Esc huỷ ---------- */
const INLINE_FIELDS = {
  eyebrow: { max: 60, label: 'dòng nhỏ phía trên' },
  title: { max: 60, required: true, label: 'tiêu đề' },
  description: { max: 400, label: 'mô tả' },
  name: { max: 30, required: true, label: 'tên hạng' },
  sub: { max: 80, label: 'mô tả hạng' },
};
function inlineSpec(el) {
  return el.dataset.edit === 'tier' ? INLINE_FIELDS[el.dataset.prop] : INLINE_FIELDS[el.dataset.edit];
}
function readInline(el) {
  if (el.dataset.edit === 'tier') { const t = tierById(el.dataset.tier); return t ? t[el.dataset.prop] || '' : ''; }
  return LIST[el.dataset.edit] || '';
}
function startInlineEdit(el) {
  if (!S || el.isContentEditable || dlg.open) return;
  const spec = inlineSpec(el);
  if (!spec) return;
  const original = readInline(el);
  let cancelled = false;
  el.textContent = original;
  try { el.contentEditable = 'plaintext-only'; } catch { el.contentEditable = 'true'; }
  if (!el.isContentEditable) el.contentEditable = 'true';
  el.classList.add('editing');
  el.spellcheck = false;
  el.focus();
  const range = document.createRange();
  range.selectNodeContents(el);
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
  const onKey = (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') { e.preventDefault(); el.blur(); }
    if (e.key === 'Escape') { e.preventDefault(); cancelled = true; el.blur(); }
  };
  const onPaste = (e) => {
    e.preventDefault();
    const text = (e.clipboardData || window.clipboardData).getData('text').replace(/\s+/g, ' ');
    document.execCommand('insertText', false, text);
  };
  const finish = () => {
    el.removeEventListener('keydown', onKey);
    el.removeEventListener('paste', onPaste);
    el.removeEventListener('blur', finish);
    el.contentEditable = 'false';
    el.removeAttribute('contenteditable');
    el.classList.remove('editing');
    const value = el.textContent.replace(/\s+/g, ' ').trim().slice(0, spec.max);
    if (cancelled || value === original) { el.textContent = original; return; }
    if (!value && spec.required) { el.textContent = original; toast(`Không để trống ${spec.label}`, 'warn'); return; }
    if (el.dataset.edit === 'tier') tierById(el.dataset.tier)[el.dataset.prop] = value;
    else LIST[el.dataset.edit] = value;
    saveList();
    log({ type: 'edit-labels' });
    save();
    renderHeader();
    render();
    toast(`✓ Đã lưu ${spec.label}`, 'ok');
  };
  el.addEventListener('keydown', onKey);
  el.addEventListener('paste', onPaste);
  el.addEventListener('blur', finish);
}
const inlineEditing = () => !!document.querySelector('.editing');
document.addEventListener('click', (e) => {
  const colorBtn = e.target.closest && e.target.closest('.tier-color-btn');
  if (colorBtn) { e.preventDefault(); return openLabelEditor(`tier-${colorBtn.dataset.tier}`); }
  const el = e.target.closest && e.target.closest('[data-edit]');
  if (el && !el.isContentEditable) startInlineEdit(el);
});

function renameSession() {
  const name = prompt('Tên lần xếp:', S.name);
  if (!name || !name.trim() || name.trim() === S.name) return;
  S.name = name.trim();
  log({ type: 'rename', name: S.name });
  save();
  renderProgress();
  closeModal();
}
async function exportSession(id) {
  if (S && S.id === id) await flush();
  const a = h('a', { href: `/api/sessions/${id}/export.md`, download: `${id}.md` });
  document.body.append(a); a.click(); a.remove();
}
function importSessions() {
  closeModal();
  const input = h('input', { type: 'file', accept: '.json,application/json', multiple: true, style: 'display:none' });
  input.addEventListener('change', async () => {
    let ok = 0; let lastId = null;
    for (const file of input.files) {
      try {
        const data = JSON.parse(await file.text());
        const s = data && data.session ? data.session : data;
        if (!s || !s.id || !s.tiers || !s.listId) throw new Error('không phải file lần xếp');
        if (s.listId !== LIST.id) throw new Error(`thuộc danh sách khác (${s.listId})`);
        const exists = await api.get(`/api/sessions/${encodeURIComponent(s.id)}`).then(() => true, () => false);
        if (exists && !confirm(`“${s.name}” đã có ở đây. Ghi đè bằng bản trong file?`)) continue;
        await api.put(`/api/sessions/${encodeURIComponent(s.id)}`, s);
        ok++; lastId = s.id;
      } catch (e) {
        toast(`${file.name}: ${e.message}`, 'error');
      }
    }
    input.remove();
    if (ok) {
      toast(`📥 Đã nhập ${ok} lần xếp`, 'ok');
      if (ok === 1 && lastId) await loadSession(lastId); else openHistory();
    }
  });
  document.body.append(input);
  input.click();
}
function exportJSON() {
  const blob = new Blob([JSON.stringify({ list: LIST, session: S }, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: `${S.id}.json` });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function openHistory() {
  const body = h('div', {}, h('p', { class: 'muted' }, 'Đang tải…'));
  openModal('🗂 Lịch sử các lần xếp', body, { wide: true });
  if (saveTimer) await flush();
  let rows;
  try { rows = await api.get(`/api/sessions?list=${LIST.id}`); } catch (e) { body.replaceChildren(h('p', {}, `Lỗi: ${e.message}`)); return; }
  body.replaceChildren(
    h('div', { class: 'table-wrap' }, h('table', {},
      h('thead', {}, h('tr', {}, ['Lần xếp', 'Bắt đầu', 'Cập nhật', 'Tiến độ', ''].map((x) => h('th', {}, x)))),
      h('tbody', {}, rows.map((r) => h('tr', { class: r.id === S.id ? 'current' : '' },
        h('td', {}, h('b', {}, r.name), r.id === S.id ? ' (đang mở)' : '', r.finished ? ' ✅' : ''),
        h('td', {}, fmtDateTime(r.createdAt)),
        h('td', {}, fmtDateTime(r.updatedAt)),
        h('td', {}, `${r.placed}/${r.total} xếp${r.removed ? ` · ${r.removed} chưa thử` : ''} · ${r.events} thao tác`),
        h('td', {}, h('div', { class: 'row' },
          r.id !== S.id ? h('button', { class: 'btn sm primary', onclick: async () => { closeModal(); await loadSession(r.id); toast(`Đã mở ${r.name}`, 'ok'); } }, 'Mở') : null,
          h('button', { class: 'btn sm', onclick: () => exportSession(r.id) }, 'Xuất .md'),
          r.id !== S.id ? h('button', {
            class: 'btn sm danger',
            onclick: async () => {
              if (!confirm(`Xoá vĩnh viễn “${r.name}” (kèm nhật ký)?`)) return;
              await api.del(`/api/sessions/${r.id}`);
              openHistory();
            },
          }, 'Xoá') : null))))))));
}

function describeEvent(e) {
  const c = e.item ? nameOf(e.item) : '';
  const tn = (id) => (tierById(id) || {}).name || id;
  switch (e.type) {
    case 'start': return 'Bắt đầu lần xếp';
    case 'draw': return `🎲 Rút: ${c}`;
    case 'skip-draw': return `🎲 Để sau “${nameOf(e.skipped)}”, rút: ${c}`;
    case 'place': return `Xếp ${c} → ${tn(e.tier)}`;
    case 'move': return `Chuyển ${c}: ${tn(e.from)} → ${tn(e.tier)}`;
    case 'reorder': return `Đổi thứ tự ${c} trong ${tn(e.tier)}`;
    case 'remove': return `Chưa thử / bỏ qua: ${c}`;
    case 'restore': return `Trả ${c} về quầy`;
    case 'relisten': return `Đưa ${c} lên quầy xem lại`;
    case 'vote': return `⏱ Vote ${c}: ${(e.counts || []).map((n, i) => `${LIST.tiers[i] ? LIST.tiers[i].name : i + 1} ${n}`).join(' · ')}`;
    case 'undo': return '↶ Hoàn tác';
    case 'rename': return `Đổi tên thành “${e.name}”`;
    case 'draw-mode': return e.mode === 'group' ? '🍸 Rút lần lượt theo nhóm' : '🔀 Rút ngẫu nhiên';
    case 'group-by': return `Nhóm theo ${e.by === 'spirit' ? 'rượu nền' : 'dòng IBA'}`;
    case 'pick': return `☰ Chọn ly: ${c}`;
    case 'filter': return `🍸 ${e.on ? 'Bật' : 'Tắt'} ${e.count} ly trong Quầy bar`;
    case 'delete-item': return `🗑 Xoá ly khỏi danh sách: ${e.title || c}`;
    case 'restore-item': return `↩ Đưa ly trở lại danh sách: ${c}`;
    case 'edit-labels': return '🎨 Sửa tiêu đề / các hạng';
    case 'finish': return '🎉 Xếp xong toàn bộ';
    default: return `${e.type} ${c}`;
  }
}
function openLog() {
  openModal(`📜 Nhật ký — ${S.name}`, h('div', {},
    h('p', { class: 'muted' }, `${S.events.length} thao tác`),
    h('ul', { class: 'log-list' }, [...S.events].reverse().map((e) => h('li', {}, h('time', {}, fmtTime(e.t)), h('span', {}, describeEvent(e)))))), { wide: true });
}

/* ---------- Quầy bar: tick / bỏ tick dòng, rượu nền, từng ly trong lượt này ---------- */
function statusTagEl(id) {
  if (!inPlay(id)) return h('span', { class: 'tag off' }, 'Không xếp');
  const l = locate(id);
  const t = l.zone === 'tier' ? tierById(l.tier) : null;
  return h('span', { class: 'tag', style: t ? `--c:${t.color};--t:${t.text}` : '' }, statusLabel(id));
}
/** Bật (include=true) hoặc tắt các ly trong lượt này. Tắt ly đã xếp thì hỏi lại rồi gỡ khỏi bảng. */
function setInPlay(ids, include) {
  const ex = new Set(S.excluded);
  const target = ids.filter((id) => (include ? ex.has(id) : !ex.has(id)));
  if (!target.length) return true;
  if (!include) {
    const placedN = target.filter((id) => locate(id).zone === 'tier').length;
    if (placedN && !confirm(`${placedN} ly đã xếp sẽ bị gỡ khỏi bảng. Tiếp tục?`)) return false;
  }
  commit({ type: 'filter', on: include, count: target.length }, () => {
    target.forEach((id) => { if (include) ex.delete(id); else { ex.add(id); detach(id); } });
    S.excluded = [...ex];
  });
  return true;
}
function openBarMenu() {
  const body = h('div', { class: 'chooser' });
  const open = new Set();
  function triBox(ids, ex, title) {
    const onN = ids.filter((id) => !ex.has(id)).length;
    const cb = h('input', { type: 'checkbox', title });
    cb.checked = onN === ids.length;
    cb.indeterminate = onN > 0 && onN < ids.length;
    cb.addEventListener('click', (e) => e.stopPropagation());
    cb.addEventListener('change', () => { setInPlay(ids, cb.checked); paint(); });
    return { cb, onN };
  }
  function groupEl(g, ex) {
    const ids = g.drinks.map((x) => x.id);
    const { cb, onN } = triBox(ids, ex, 'Xếp cả nhóm');
    const done = ids.filter((id) => locate(id).zone === 'tier').length;
    const info = [onN === ids.length ? `${ids.length} ly` : `${onN}/${ids.length} ly`, g.sub, done ? `đã xếp ${done}` : null].filter(Boolean).join(' · ');
    const isOpen = open.has(g.key);
    const head = h('div', {
      class: 'grp-head expandable',
      title: isOpen ? 'Bấm để thu gọn' : 'Bấm để xem các ly',
      onclick: () => { if (isOpen) open.delete(g.key); else open.add(g.key); paint(); },
    },
    h('span', { class: 'grp-check' }, cb, h('span', { class: 'grp-swatch', style: `--sc:${g.color}` }), h('span', { class: 'grp-text' }, h('b', {}, g.name), h('small', {}, info))),
    h('span', { class: `chev${isOpen ? ' open' : ''}`, 'aria-hidden': 'true' }, '›'));
    const rows = isOpen ? h('div', { class: 'grp-songs' }, g.drinks.map((x) => {
      const c = h('input', { type: 'checkbox' });
      c.checked = !ex.has(x.id);
      c.addEventListener('change', () => { setInPlay([x.id], c.checked); paint(); });
      return h('label', { class: `song-row${ex.has(x.id) ? ' off' : ''}`, dataset: { pop: x.id } }, c, thumb(x, 'row-thumb'),
        h('span', { class: 'song-name' }, h('b', {}, x.name), h('small', {}, S.groupBy === 'spirit' ? CATS[x.category].name : x.base)), statusTagEl(x.id));
    })) : null;
    return h('div', { class: `grp${onN ? '' : ' off'}` }, head, rows);
  }
  function quickRow(ex) {
    const other = S.groupBy === 'spirit' ? 'category' : 'spirit';
    const G = GROUP_BY[other];
    return h('div', { class: 'quick-row' },
      h('span', { class: 'quick-label' }, `Lọc nhanh theo ${G.lower}:`),
      G.order.map((k) => {
        const ids = ACTIVE.filter((c) => G.key(c) === k).map((c) => c.id);
        if (!ids.length) return null;
        const onN = ids.filter((id) => !ex.has(id)).length;
        const state = onN === ids.length ? 'on' : onN ? 'some' : 'off';
        return h('button', {
          type: 'button', class: `quick-chip ${state}`, style: `--sc:${G.color(k)}`,
          title: state === 'off' ? 'Bấm để bật lại' : 'Bấm để tắt cả nhóm này',
          onclick: () => { setInPlay(ids, state === 'off'); paint(); },
        }, h('span', { class: 'dot', style: `--sc:${G.color(k)}` }), G.name(k), h('small', {}, onN === ids.length ? ids.length : `${onN}/${ids.length}`));
      }));
  }
  function paint() {
    const ex = new Set(S.excluded);
    const on = ACTIVE.length - ex.size;
    body.replaceChildren(
      h('div', { class: 'chooser-top' },
        h('span', { class: 'chooser-sum' }, h('b', {}, `${on}/${ACTIVE.length}`), ' ly sẽ được xếp'),
        h('div', { class: 'seg', role: 'group', 'aria-label': 'Nhóm theo' },
          Object.entries(GROUP_BY).map(([k, G]) => h('button', { type: 'button', class: `seg-btn${S.groupBy === k ? ' on' : ''}`, onclick: () => { setGroupBy(k); paint(); } }, `Nhóm theo ${G.lower}`))),
        h('div', { class: 'row' },
          h('button', { type: 'button', class: 'btn sm', onclick: () => { setInPlay(ACTIVE.map((x) => x.id), true); paint(); } }, 'Chọn tất cả'),
          h('button', { type: 'button', class: 'btn sm', onclick: () => { setInPlay(ACTIVE.map((x) => x.id), false); paint(); } }, 'Bỏ chọn tất cả'))),
      quickRow(ex),
      h('div', { class: 'chooser-list' }, drinkGroups(ACTIVE).map((g) => groupEl(g, ex))),
      h('div', { class: 'chooser-foot' },
        h('span', {}, S.drawMode === 'group' ? `Đang rút lần lượt theo ${GROUP_BY[S.groupBy].lower} (thứ tự nhóm ngẫu nhiên)` : 'Bỏ tick những ly không muốn xếp lượt này'),
        h('button', { type: 'button', class: 'btn primary', onclick: closeModal }, 'Xong')));
  }
  openModal('🍸 Quầy bar', body, { wide: true });
  paint();
}

/* ---------- Chọn ly: danh sách, bấm là đưa lên quầy ---------- */
function pickDrink(id) {
  closeModal();
  if (!inPlay(id) || S.current === id || rolling) return;
  const from = locate(id);
  const prev = S.current;
  commit({ type: 'pick', item: id, replaced: prev || undefined, from: from.tier || from.zone }, () => { detach(id); S.current = id; });
  S.deferred = S.deferred.filter((x) => x !== id);
  if (prev) toast(`“${nameOf(prev)}” đã trở về hàng chờ`);
}
function openChooser() {
  const q = h('input', { type: 'search', placeholder: 'Tìm tên ly, rượu nền, nguyên liệu…', class: 'pl-search' });
  const count = h('span', { class: 'muted' });
  const list = h('div', { class: 'pl-list', role: 'list' });
  function paint() {
    const term = norm(q.value);
    const rows = drinkGroups(playDrinks(), 'category').flatMap((g) => g.drinks)
      .filter((x) => !term || norm(`${x.name} ${x.base} ${SPIRITS[x.spirit].label} ${CATS[x.category].name} ${x.iba.ingredients.join(' ')}`).includes(term));
    count.textContent = `${rows.length} ly`;
    list.replaceChildren(...rows.map((x, i) => {
      const cur = S.current === x.id;
      return h('button', {
        type: 'button', role: 'listitem',
        class: `pl-row${cur ? ' current' : ''}${locate(x.id).zone === 'tier' ? ' done' : ''}`,
        dataset: { pop: x.id },
        onclick: () => pickDrink(x.id),
      },
      h('span', { class: 'pl-no' }, cur ? '🍸' : i + 1),
      thumb(x, 'pl-art'),
      h('span', { class: 'pl-main' }, h('b', {}, x.name), h('small', {}, spiritDot(x), x.base)),
      h('span', { class: 'pl-album' }, catBadge(x, true)),
      h('span', { class: 'pl-year' }, x.year || ''),
      h('span', { class: 'pl-status' }, statusTagEl(x.id)));
    }));
  }
  q.addEventListener('input', paint);
  openModal('Chọn ly để xếp', h('div', { class: 'playlist' }, h('div', { class: 'pl-top' }, q, count), list), { wide: true });
  paint();
  const cur = list.querySelector('.pl-row.current');
  if (cur) cur.scrollIntoView({ block: 'center' });
  setTimeout(() => q.focus(), 30);
}

/* ---------- Quản lý ly: xoá khỏi danh sách / khôi phục ---------- */
function deleteDrink(id) {
  const c = drink(id);
  if (!c) return false;
  const where = locate(id);
  const note = where.zone === 'tier' ? ` Ly đang ở hạng ${tierById(where.tier).name} sẽ bị gỡ khỏi bảng.` : '';
  if (!confirm(`Xoá “${c.name}” khỏi danh sách?${note} (Có thể khôi phục lại sau.)`)) return false;
  LIST.hidden = [...new Set([...(LIST.hidden || []), id])];
  indexDrinks();
  normalizeSession(S);
  saveList();
  log({ type: 'delete-item', item: id, title: c.name });
  checkFinished();
  save();
  render();
  toast(`Đã xoá “${c.name}”`, 'ok');
  return true;
}
function undeleteDrink(id) {
  LIST.hidden = (LIST.hidden || []).filter((x) => x !== id);
  indexDrinks();
  saveList();
  log({ type: 'restore-item', item: id });
  checkFinished();
  save();
  render();
  toast(`Đã đưa “${nameOf(id)}” trở lại danh sách`, 'ok');
}
function openManage() {
  const q = h('input', { type: 'search', placeholder: 'Tìm ly, rượu nền, dòng…', style: 'flex:1;min-width:200px' });
  const count = h('span', { class: 'muted' });
  const tbody = h('tbody');
  const hiddenBox = h('div');
  function paint() {
    const term = norm(q.value);
    count.textContent = `${ACTIVE.length}/${CATALOG.length} ly trong danh sách`;
    tbody.replaceChildren(...ACTIVE.filter((c) => !term || norm(`${c.name} ${c.base} ${CATS[c.category].name}`).includes(term)).map((c) => {
      const l = locate(c.id);
      const t = l.zone === 'tier' ? tierById(l.tier) : null;
      return h('tr', { class: S.current === c.id ? 'current' : '' },
        h('td', {}, h('span', { class: 'cell-drink', dataset: { pop: c.id } }, thumb(c, 'row-thumb'), h('b', {}, c.name))),
        h('td', {}, catBadge(c, true)),
        h('td', {}, spiritDot(c), ' ', c.base),
        h('td', {}, h('span', { class: 'tag', style: t ? `--c:${t.color};--t:${t.text}` : '' }, inPlay(c.id) ? statusLabel(c.id) : 'Không xếp')),
        h('td', {}, h('a', { class: 'pill-link', href: c.iba.url, target: '_blank', rel: 'noopener' }, 'IBA ↗')),
        h('td', { class: 'actions-cell' },
          l.zone === 'removed' ? h('button', { type: 'button', class: 'btn sm', onclick: () => { restoreDrink(c.id); paint(); } }, 'Trả về') : null,
          S.current !== c.id && inPlay(c.id) ? h('button', { type: 'button', class: 'btn sm', title: 'Đưa lên quầy', onclick: () => { closeModal(); toStage(c.id); } }, 'Lên quầy') : null,
          h('button', { type: 'button', class: 'btn sm danger', onclick: () => { if (deleteDrink(c.id)) paint(); } }, 'Xoá')));
    }));
    const hidden = CATALOG.filter((c) => !ACTIVE_SET.has(c.id));
    hiddenBox.replaceChildren(...(hidden.length ? [
      h('h3', { style: 'margin-top:18px' }, `Đã xoá khỏi danh sách (${hidden.length})`),
      h('div', { class: 'hidden-list' }, hidden.map((c) => h('span', { class: 'hidden-item' }, thumb(c, 'row-thumb'), c.name,
        h('button', { type: 'button', class: 'btn sm', onclick: () => { undeleteDrink(c.id); paint(); } }, 'Khôi phục')))),
    ] : []));
  }
  q.addEventListener('input', paint);
  openModal('Quản lý ly', h('div', {},
    h('div', { class: 'row', style: 'margin-bottom:10px' }, q, count),
    h('div', { class: 'table-wrap' }, h('table', { class: 'songs-table' },
      h('thead', {}, h('tr', {}, ['Ly', 'Dòng', 'Rượu nền', 'Trạng thái', 'IBA', ''].map((x) => h('th', {}, x)))),
      tbody)),
    hiddenBox), { wide: true });
  paint();
}

/* ---------------- keyboard & buttons ---------------- */
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && pop.classList.contains('open')) { e.preventDefault(); hidePop(); return; }
  if (dlg.open) {
    if (modalKey && !e.target.matches('input, textarea, select')) modalKey(e);
    return;
  }
  if (e.target.matches('input, textarea, select') || e.target.isContentEditable || !S) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); return; }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  // Space: chưa có ly -> rút ly; đang có ly -> mở / đóng khung thông tin
  if (e.code === 'Space') {
    e.preventDefault();
    if (e.repeat) return;
    if (S.current && !e.shiftKey) togglePopForCurrent(); else draw(e.shiftKey);
    return;
  }
  const dm = /^(Digit|Numpad)(\d)$/.exec(e.code);
  if (dm) {
    const t = LIST.tiers[Number(dm[2]) - 1];
    if (!t || rolling) return;
    if (S.current) place(S.current, t.id);
    else toast('Rút một ly trước đã', 'warn');
    return;
  }
  if (rolling) return;
  switch (e.key.toLowerCase()) {
    case 'x': removeDrink(S.current); break;
    case 'z': undo(); break;
    case 't': openVote(); break;
    case 'c': openRules(); break;
    case 'm': openMenu(); break;
    case 'i': togglePopForCurrent(); break;
    case 'o': if (S.current) window.open(drink(S.current).iba.url, '_blank', 'noopener'); break;
    case 'e': e.preventDefault(); openLabelEditor(); break;
    case 'l': e.preventDefault(); openChooser(); break;
    case 'f': e.preventDefault(); openBarMenu(); break;
    case 'v': setCardView(cardView() === 'full' ? 'compact' : 'full'); break;
    case 's': setDrawMode(S.drawMode === 'group' ? 'random' : 'group'); break;
    case 'n': draw(e.shiftKey); break;
    default:
  }
});
$('.draw-card').addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (!b || !S) return;
  b.blur();
  const act = b.dataset.act;
  if (act === 'place') { if (S.current) place(S.current, b.dataset.tier); return; }
  const actions = {
    draw: () => draw(false),
    skip: () => draw(true),
    remove: () => removeDrink(S.current),
    vote: openVote,
    bar: openBarMenu,
    rules: openRules,
    undo,
    menu: openMenu,
    export: () => exportSession(S.id),
    choose: openChooser,
    shuffle: () => setDrawMode(S.drawMode === 'group' ? 'random' : 'group'),
  };
  if (actions[act]) actions[act]();
});
$('#session-name').addEventListener('click', renameSession);
$('#view-toggle').addEventListener('click', (e) => {
  const b = e.target.closest('[data-view]');
  if (b) setCardView(b.dataset.view);
});

/* ---------------- boot ---------------- */
(async function init() {
  try {
    const listId = new URLSearchParams(location.search).get('list') || 'iba-cocktails';
    const [list, catalog] = await Promise.all([
      api.get(`/api/lists/${encodeURIComponent(listId)}`),
      fetch('/cocktails.json').then((r) => { if (!r.ok) throw new Error(`cocktails.json HTTP ${r.status}`); return r.json(); }),
    ]);
    LIST = list;
    LIST.hidden = LIST.hidden || [];
    CATALOG = catalog.cocktails;
    indexDrinks();
    renderHeader();
    const sessions = await api.get(`/api/sessions?list=${LIST.id}`).catch(() => []);
    const last = store.get(`tlc:last:${LIST.id}`);
    const pick = sessions.find((s) => s.id === last) || sessions.find((s) => !s.finished) || null;
    if (pick) await loadSession(pick.id);
    else await newSession();
    renderSaveState();
  } catch (e) {
    console.error(e);
    document.body.append(h('div', { class: 'toast error', style: 'position:fixed;top:20px;left:50%;transform:translateX(-50%)' },
      `Không tải được dữ liệu: ${e.message}. Nếu chạy local: bạn đã chạy “node server.js” chưa?`));
  }
})();
