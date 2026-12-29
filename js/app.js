// 香香的健康手帳 — 主程式
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import {
  getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult,
  onAuthStateChanged, signOut,
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager,
  doc, collection, setDoc, updateDoc, deleteDoc, onSnapshot, getDoc, getDocs, writeBatch,
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import { firebaseConfig } from './firebase-config.js';
import * as L from './logic.js';
import { createZip, readZip, textOf } from './zip.js';

// ====================================================================
// Firebase
// ====================================================================
const fbApp = initializeApp(firebaseConfig);
const auth = getAuth(fbApp);
let db;
try {
  db = initializeFirestore(fbApp, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
} catch (e) {
  console.warn('離線快取無法啟用', e);
  db = initializeFirestore(fbApp, {});
}

// ====================================================================
// 狀態
// ====================================================================
const S = {
  user: null,
  cat: {},
  settings: {},
  records: [],
  products: [],
  batches: [],
  tab: 'home',
  logFilter: 'all',
  logDays: 60,
  showEmptyProducts: false,
  weightRange: 'n4',
  sheetKind: null,
  loaded: { cat: false, settings: false, records: false, products: false, batches: false },
};
const unsubs = [];
const photoCache = new Map();

const cfg = () => ({ ...L.DEFAULTS, ...pickNums(S.settings, ['canOpenDays', 'dryOpenDays', 'filterDays']) });
function pickNums(o, keys) {
  const r = {};
  for (const k of keys) if (Number(o[k]) > 0) r[k] = Number(o[k]);
  return r;
}
const catName = () => (S.cat.name || '香香').trim();

// 金色線條圖示
const ICON_PATHS = {
  bowl: '<path d="M3 12h18a9 6 0 0 1-18 0z"/><path d="M7 20h10"/><circle cx="8.5" cy="9" r="1.1"/><circle cx="12" cy="7.6" r="1.1"/><circle cx="15.5" cy="9" r="1.1"/>',
  scale: '<rect x="3.5" y="3.5" width="17" height="17" rx="4"/><path d="M7.5 9.5a5.5 5.5 0 0 1 9 0"/><path d="M12 10l1.8-2.4"/><path d="M8 16h8"/>',
  drop: '<path d="M12 3.5c3 4 6 7.2 6 10.5a6 6 0 0 1-12 0c0-3.3 3-6.5 6-10.5z"/><path d="M9.2 14.5a3 3 0 0 0 2.3 2.6"/>',
  poop: '<path d="M7 20h10a3 3 0 0 0 .6-5.9A2.6 2.6 0 0 0 15 10.5h-.4A2.5 2.5 0 0 0 12 6.5c0-1 .5-2 1.5-3-2.5.2-4.5 1.6-4.5 4a2.5 2.5 0 0 0-1.6 3.1A2.6 2.6 0 0 0 6.4 14.1 3 3 0 0 0 7 20z"/>',
  fish: '<path d="M3 12c3-4.2 8-5.2 12-3l4.5-3v12L15 15c-4 2.2-9 1.2-12-3z"/><circle cx="8" cy="11.2" r=".9" fill="currentColor"/>',
  syringe: '<path d="M17 3l4 4M19 5l-9.5 9.5-3-3L16 2"/><path d="M6.5 11.5L3 15l2 2 3.5-3.5M3 21l2-2"/><path d="M10 8l1.5 1.5M12.5 5.5L14 7"/>',
  steth: '<path d="M6 3v5a4 4 0 0 0 8 0V3"/><path d="M10 12v3a5 5 0 0 0 10 0v-2"/><circle cx="20" cy="11" r="2"/>',
  note: '<path d="M5 3.5h10l4 4v13H5z"/><path d="M15 3.5v4h4M8 12h8M8 15.5h8M8 8.5h4"/>',
  broom: '<path d="M20 3l-7.5 7.5"/><path d="M10 10.5l3.5 3.5-2 6.5L3 12l7-1.5z"/><path d="M6 15l2.5 2.5"/>',
  home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>',
  history: '<path d="M3.5 12a8.5 8.5 0 1 0 2.5-6"/><path d="M3 4v4h4"/><path d="M12 8v4l3 2"/>',
  jar: '<rect x="5" y="7" width="14" height="13.5" rx="3"/><path d="M7 3.5h10V7H7z"/><circle cx="12" cy="14.3" r="1.5"/><circle cx="9.6" cy="12" r=".8"/><circle cx="14.4" cy="12" r=".8"/>',
  dots: '<circle cx="5" cy="12" r="1.4" fill="currentColor"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/><circle cx="19" cy="12" r="1.4" fill="currentColor"/>',
  camera: '<path d="M4 8h3l1.5-2.5h7L17 8h3v11H4z"/><circle cx="12" cy="13.5" r="3.5"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  trend: '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 8h.01"/>',
  can: '<ellipse cx="12" cy="6" rx="7" ry="2.5"/><path d="M5 6v12c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5V6"/><path d="M5 10.5c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5"/>',
  bag: '<path d="M6 4h12l1 4v12a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V8z"/><path d="M5 8h14"/><circle cx="12" cy="14" r="2.5"/>',
  cat: '<path d="M5 20v-8L4 5l4 3h8l4-3-1 7v8z"/><circle cx="9.5" cy="13" r=".9" fill="currentColor"/><circle cx="14.5" cy="13" r=".9" fill="currentColor"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/>',
  box: '<path d="M3.5 7.5L12 3l8.5 4.5v9L12 21l-8.5-4.5z"/><path d="M3.5 7.5L12 12l8.5-4.5M12 12v9"/>',
  refresh: '<path d="M20 12a8 8 0 1 1-2.3-5.7"/><path d="M20 4v4h-4"/>',
  logout: '<path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4"/><path d="M10 16l-4-4 4-4M6 12h10"/>',
};
const ICON = (k) => `<svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON_PATHS[k] || ''}</svg>`;
const PAW = '<svg class="paw" viewBox="0 0 64 64" aria-hidden="true"><g fill="currentColor"><ellipse cx="32" cy="42" rx="14" ry="12"/><ellipse cx="14" cy="27" rx="6.5" ry="8.5" transform="rotate(-20 14 27)"/><ellipse cx="25" cy="16" rx="6.5" ry="9"/><ellipse cx="39" cy="16" rx="6.5" ry="9"/><ellipse cx="50" cy="27" rx="6.5" ry="8.5" transform="rotate(20 50 27)"/></g></svg>';

const TYPES = {
  weight: { label: '體重', icon: 'scale' },
  food: { label: '主食', icon: 'bowl' },
  water: { label: '飲水', icon: 'drop' },
  treat: { label: '零食肉品', icon: 'fish' },
  litter: { label: '排泄', icon: 'poop' },
  prevent: { label: '疫苗', icon: 'syringe' },
  vet: { label: '看診用藥', icon: 'steth' },
  symptom: { label: '症狀備註', icon: 'note' },
  can: { label: '開罐與丟棄', icon: 'can' },
  chore: { label: '家務', icon: 'broom' },
};
const SYMPTOM_TAGS = ['嘔吐', '吐毛球', '食慾差', '精神差', '腹瀉', '便秘', '打噴嚏', '咳嗽', '眼睛分泌物', '搔癢', '其他'];
const STOOL = ['正常', '偏軟', '稀便', '偏硬', '帶血'];
const CLUMP = ['小', '中', '大'];

// ====================================================================
// 工具
// ====================================================================
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const nowTime = () => { const d = new Date(); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const num = (v) => { const n = parseFloat(String(v).replace(',', '.')); return Number.isFinite(n) ? n : null; };
const WEEK = ['日', '一', '二', '三', '四', '五', '六'];
function fmtDate(s, withWeek = true) {
  if (!s) return '';
  const d = L.parseDate(s);
  const t = L.todayStr();
  const base = `${d.getMonth() + 1}/${d.getDate()}`;
  if (s === t) return `今天 ${base}`;
  if (s === L.addDays(t, -1)) return `昨天 ${base}`;
  const y = d.getFullYear() !== new Date().getFullYear() ? `${d.getFullYear()}/` : '';
  return withWeek ? `${y}${base}（${WEEK[d.getDay()]}）` : `${y}${base}`;
}
function relDays(s) {
  const d = L.diffDays(L.todayStr(), s);
  if (d === 0) return '今天';
  if (d > 0) return `${d} 天後`;
  return `${-d} 天前`;
}

function toast(msg, ms = 2400, action = null) {
  const t = $('#toast');
  t.textContent = msg;
  if (action) {
    const b = document.createElement('button');
    b.className = 'toast-act';
    b.textContent = action.label;
    b.onclick = () => { t.classList.add('hidden'); action.fn(); };
    t.append(b);
  }
  t.classList.remove('hidden');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.add('hidden'), ms);
}

// ---- 雲端寫入（不等待：離線也能立刻反映在畫面上）----
const P = () => ['users', S.user.uid];
const dref = (colName, id) => doc(db, ...P(), colName, id);
const cref = (colName) => collection(db, ...P(), colName);
function onWriteError(e) {
  console.error(e);
  if (e && e.code === 'permission-denied') toast('沒有寫入權限，請確認登入的帳號', 4000);
  else toast('儲存失敗：' + (e && e.message ? e.message : e), 4000);
}
const put = (c, id, data) => setDoc(dref(c, id), clean(data)).catch(onWriteError);
const patch = (c, id, data) => updateDoc(dref(c, id), clean(data)).catch(onWriteError);
const del = (c, id) => deleteDoc(dref(c, id)).catch(onWriteError);
function clean(o) { return JSON.parse(JSON.stringify(o, (k, v) => (v === undefined ? null : v))); }

// ====================================================================
// 照片：壓縮後存在資料庫（photos 集合）
// ====================================================================
async function compressImage(file, maxSide = 1024, quality = 0.72) {
  const img = await loadImage(file);
  const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
  const w = Math.round(img.width * scale), h = Math.round(img.height * scale);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  c.getContext('2d').drawImage(img, 0, 0, w, h);
  let q = quality, url = c.toDataURL('image/jpeg', q);
  while (url.length > 700000 && q > 0.35) { q -= 0.1; url = c.toDataURL('image/jpeg', q); }
  return url;
}
function loadImage(file) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); res(img); };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('讀不到這張照片')); };
    img.src = url;
  });
}
function savePhoto(dataUrl) {
  const id = newId();
  photoCache.set(id, dataUrl);
  put('photos', id, { data: dataUrl, createdAt: Date.now() });
  return id;
}
async function getPhoto(id) {
  if (photoCache.has(id)) return photoCache.get(id);
  try {
    const s = await getDoc(dref('photos', id));
    const d = s.exists() ? s.data().data : '';
    if (d) photoCache.set(id, d);
    return d;
  } catch { return ''; }
}
function hydratePhotos(root = document) {
  for (const el of $$('img[data-photo]', root)) {
    const id = el.dataset.photo;
    if (!id || el.dataset.done) continue;
    el.dataset.done = '1';
    getPhoto(id).then((u) => { if (u) el.src = u; });
  }
}
const photoImg = (id, cls = 'ph') => `<img class="${cls}" data-photo="${esc(id)}" alt="">`;

/** 照片挑選元件：回傳 { html, mount(el), ids() } */
function photoPicker(initial = [], max = 4) {
  let ids = [...initial];
  const added = new Set(); // 這次新加的照片，移除時直接刪掉
  const key = 'pp' + newId();
  const render = (box) => {
    box.innerHTML = ids.map((id) => `<div class="ph-wrap">${photoImg(id)}<button type="button" class="x" data-rm="${esc(id)}">✕</button></div>`).join('')
      + (ids.length < max ? `<label class="add">＋<input type="file" accept="image/*" multiple hidden></label>` : '');
    hydratePhotos(box);
    box.querySelectorAll('[data-rm]').forEach((b) => b.onclick = () => {
      const rid = b.dataset.rm;
      ids = ids.filter((x) => x !== rid);
      if (added.has(rid)) { del('photos', rid); photoCache.delete(rid); }
      render(box);
    });
    const inp = box.querySelector('input[type=file]');
    if (inp) inp.onchange = async () => {
      const files = [...inp.files].slice(0, max - ids.length);
      for (const f of files) {
        try { const pid = savePhoto(await compressImage(f)); ids.push(pid); added.add(pid); } catch (e) { toast(e.message); }
      }
      render(box);
    };
  };
  return {
    html: `<div class="photos" id="${key}"></div>`,
    mount: (root) => render(root.querySelector('#' + key)),
    ids: () => ids,
  };
}

// ====================================================================
// 抽屜與對話框
// ====================================================================
let sheetOnClose = null;
function openSheet(title, body, { foot = '', onMount } = {}) {
  S.sheetKind = null;
  const el = $('#sheet');
  el.innerHTML = `<div class="grab"></div><div class="sheet-head"><h2>${esc(title)}</h2><button class="btn ghost" data-close>關閉</button></div>
    <div class="sheet-body">${body}</div>${foot ? `<div class="sheet-foot">${foot}</div>` : ''}`;
  $('#sheetWrap').classList.remove('hidden');
  el.scrollTop = 0;
  el.querySelector('[data-close]').onclick = closeSheet;
  hydratePhotos(el);
  if (onMount) onMount(el);
  return el;
}
function closeSheet() {
  $('#sheetWrap').classList.add('hidden');
  $('#sheet').innerHTML = '';
  S.sheetKind = null;
  if (sheetOnClose) { const f = sheetOnClose; sheetOnClose = null; f(); }
}
$('#sheetWrap').addEventListener('click', (e) => { if (e.target.id === 'sheetWrap') closeSheet(); });

function confirmDialog(msg, { ok = '確定', cancel = '取消', danger = false } = {}) {
  return new Promise((res) => {
    const d = $('#dialog');
    d.innerHTML = `<p>${esc(msg)}</p><div class="row end"><button class="btn" data-c>${esc(cancel)}</button><button class="btn ${danger ? 'danger' : 'primary'}" data-o>${esc(ok)}</button></div>`;
    $('#dialogWrap').classList.remove('hidden');
    const done = (v) => { $('#dialogWrap').classList.add('hidden'); res(v); };
    d.querySelector('[data-c]').onclick = () => done(false);
    d.querySelector('[data-o]').onclick = () => done(true);
  });
}

// 分段按鈕
function seg(name, options, value) {
  return `<div class="seg" data-seg="${name}">${options.map(([v, t]) => `<button type="button" data-v="${esc(v)}" class="${v === value ? 'on' : ''}">${esc(t)}</button>`).join('')}</div>`;
}
function bindSeg(root, name, onChange) {
  const box = root.querySelector(`[data-seg="${name}"]`);
  box.querySelectorAll('button').forEach((b) => b.onclick = () => {
    box.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
    onChange && onChange(b.dataset.v);
  });
  return () => box.querySelector('.on')?.dataset.v;
}
// 標籤（可複選）
function chips(name, options, selected = [], cls = '') {
  return `<div class="row wrap" data-chips="${name}">${options.map((o) => `<button type="button" class="chip ${cls} ${selected.includes(o) ? 'on' : ''}" data-v="${esc(o)}">${esc(o)}</button>`).join('')}</div>`;
}
function bindChips(root, name, single = false) {
  const box = root.querySelector(`[data-chips="${name}"]`);
  box.querySelectorAll('button').forEach((b) => b.onclick = () => {
    if (single) box.querySelectorAll('button').forEach((x) => x !== b && x.classList.remove('on'));
    b.classList.toggle('on');
  });
  return () => [...box.querySelectorAll('.on')].map((b) => b.dataset.v);
}
const val = (root, sel) => root.querySelector(sel)?.value?.trim() ?? '';

// ====================================================================
// 登入
// ====================================================================
const provider = new GoogleAuthProvider();
provider.setCustomParameters({ prompt: 'select_account' });

$('#btnLogin').onclick = async () => {
  $('#loginMsg').textContent = '';
  try {
    await signInWithPopup(auth, provider);
  } catch (e) {
    if (['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment', 'auth/cancelled-popup-request'].includes(e.code)) {
      try { await signInWithRedirect(auth, provider); } catch (e2) { $('#loginMsg').textContent = '登入失敗：' + e2.message; }
    } else if (e.code === 'auth/popup-closed-by-user') {
      // 使用者自己關掉
    } else if (e.code === 'auth/unauthorized-domain') {
      $('#loginMsg').textContent = '這個網址還沒加到 Firebase 的「授權網域」，請照上線步驟第 5 步設定。';
    } else if (e.code === 'auth/network-request-failed') {
      $('#loginMsg').textContent = '第一次登入需要網路，請連上網路再試一次。';
    } else {
      $('#loginMsg').textContent = '登入失敗：' + (e.message || e.code);
    }
  }
};
getRedirectResult(auth).catch((e) => { $('#loginMsg').textContent = '登入失敗：' + (e.message || e.code); });

onAuthStateChanged(auth, (user) => {
  unsubs.splice(0).forEach((u) => u());
  S.user = user;
  $('#splash').classList.add('hidden');
  if (!user) {
    $('#login').classList.remove('hidden');
    $('#view').classList.add('hidden');
    $('#tabs').classList.add('hidden');
    return;
  }
  $('#login').classList.add('hidden');
  $('#view').classList.remove('hidden');
  $('#tabs').classList.remove('hidden');
  Object.keys(S.loaded).forEach((k) => (S.loaded[k] = false));
  subscribe();
  render();
});

function onReadError(e) {
  console.error(e);
  if (e.code === 'permission-denied') {
    $('#view').innerHTML = `<div class="card"><h2>這個帳號沒有使用權限</h2><p class="muted">目前登入的是 ${esc(S.user?.email)}。資料庫只開放給你設定的那個 Google 帳號。</p><button class="btn primary" id="btnOut">換一個帳號</button></div>`;
    $('#btnOut').onclick = () => signOut(auth);
  } else toast('讀取失敗：' + e.message, 4000);
}

function subscribe() {
  unsubs.push(onSnapshot(dref('meta', 'cat'), (s) => { S.cat = s.data() || {}; S.loaded.cat = true; schedule(); }, onReadError));
  unsubs.push(onSnapshot(dref('meta', 'settings'), (s) => { S.settings = s.data() || {}; S.loaded.settings = true; schedule(); }, onReadError));
  for (const c of ['records', 'products', 'batches']) {
    unsubs.push(onSnapshot(cref(c), (snap) => {
      S[c] = snap.docs.map((d) => ({ ...d.data(), id: d.id }));
      S.loaded[c] = true;
      schedule();
    }, onReadError));
  }
}

let renderQueued = false;
function schedule() {
  if (renderQueued) return;
  renderQueued = true;
  requestAnimationFrame(() => { renderQueued = false; render(); });
}

// ====================================================================
// 分頁
// ====================================================================
$('#tabs').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-tab]');
  if (!b) return;
  goTab(b.dataset.tab);
});
function goTab(tab) {
  S.tab = tab;
  $$('#tabs button').forEach((x) => x.classList.toggle('active', x.dataset.tab === tab));
  window.scrollTo(0, 0);
  render();
}

function render() {
  if (!S.user) return;
  const v = $('#view');
  if (!Object.values(S.loaded).every(Boolean)) { v.innerHTML = '<div class="empty">載入中…</div>'; return; }
  // 第一次登入：先填目前資料
  if (S.obStep || (!S.cat.setupDone && !S.obSkipped)) { renderOnboarding(); return; }
  $('#tabs').classList.remove('hidden');
  const fn = { home: renderHome, log: renderLog, stock: renderStock, summary: renderSummary, more: renderMore }[S.tab];
  v.innerHTML = fn();
  hydratePhotos(v);
  // 「紀錄今天」視窗開著時，資料變了就跟著更新
  if (S.sheetKind === 'today') { const b = $('#sheet .sheet-body'); if (b) b.innerHTML = todayHTML(); }
}

// 事件委派：畫面和底部視窗上帶 data-act 的元素
function handleAct(el) {
  const act = el.dataset.act, id = el.dataset.id;
  const actions = {
    quick: () => openRecordForm(id),
    today: openTodaySheet,
    litter: toggleLitter,
    water: () => setWater(el.dataset.v === '1'),
    waterUndo: undoWater,
    filter: openFilterForm,
    range: () => { const order = ['n4', 'm3', 'y1']; S.weightRange = order[(order.indexOf(S.weightRange) + 1) % order.length]; render(); },
    rec: () => openRecordView(id),
    filterLog: () => { S.logFilter = id; S.logDays = 60; render(); },
    more: () => { S.logDays += 60; render(); },
    goStock: () => { closeSheet(); goTab('stock'); },
    addAI: openAIAdd,
    addManual: () => openProductForm({}),
    product: () => openProductForm(S.products.find((p) => p.id === id)),
    openCan: () => openCanNow(S.batches.find((b) => b.id === id)),
    eatRest: () => eatRest(S.batches.find((b) => b.id === id)),
    tossCan: () => tossCan(S.batches.find((b) => b.id === id)),
    addBatch: () => openBatchAdd(S.products.find((p) => p.id === id)),
    batch: () => openBatchEdit(S.batches.find((b) => b.id === id)),
    toggleEmpty: () => { S.showEmptyProducts = !S.showEmptyProducts; render(); },
    catProfile: openCatForm,
    redoSetup: () => { S.obStep = 1; S.obRendered = 0; render(); },
    settings: openSettingsForm,
    backup: doBackup,
    restore: pickRestore,
    logout: async () => { if (await confirmDialog('確定要登出嗎？')) signOut(auth); },
    editCat: openCatForm,
  };
  actions[act] && actions[act]();
}
// 首頁頭像：點一下直接換照片
$('#view').addEventListener('change', async (e) => {
  if (e.target.id !== 'avatarInput' || !e.target.files[0]) return;
  try {
    const url = await compressImage(e.target.files[0], 512, 0.8);
    const old = S.cat.photo;
    const id = savePhoto(url);
    put('meta', 'cat', { ...S.cat, photo: id });
    if (old && old !== id) del('photos', old);
    toast('已更換照片');
  } catch (err) { toast(err.message); }
});
for (const sel of ['#view', '#sheet']) {
  $(sel).addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]');
    if (el && $(sel).contains(el)) handleAct(el);
  });
}

// ====================================================================
// 第一次登入：填寫目前資料（4 步）
// ====================================================================
const OB_TITLES = ['', '香香的基本檔案', '目前體重', '疫苗與濾芯', '家裡的罐頭和飼料'];
let obPicker = null, obBcs = 0, obGetSex = null, obGetNeut = null;

function renderOnboarding() {
  if (!S.obStep) S.obStep = 1;
  const step = S.obStep;
  $('#tabs').classList.add('hidden');
  // 1～3 步正在填表時，不要因為資料更新而重畫（會清掉輸入中的內容）
  if (S.obRendered === step && step < 4) return;
  S.obRendered = step;
  const v = $('#view');
  const c = S.cat;
  const t = L.todayStr();
  const dots = [1, 2, 3, 4].map((n) => `<span class="ob-dot ${n === step ? 'on' : n < step ? 'done' : ''}"></span>`).join('');
  let body = '';
  if (step === 1) {
    obPicker = photoPicker(c.photo ? [c.photo] : [], 1);
    body = `
      <p class="muted">先認識一下香香，之後都可以在「更多 → 香香的檔案」修改。</p>
      <div class="field"><div class="lbl">大頭照</div>${obPicker.html}</div>
      <div class="field"><label>名字</label><input type="text" id="oName" value="${esc(c.name || '香香')}"></div>
      <div class="two">
        <div class="field"><label>生日</label><input type="date" id="oBirth" value="${esc(c.birth || '')}"></div>
        <div class="field"><label>品種</label><input type="text" id="oBreed" value="${esc(c.breed || '')}" placeholder="例如：蘇格蘭折耳貓"></div>
      </div>
      <div class="field"><div class="lbl">性別</div>${seg('osex', [['female', '母'], ['male', '公']], c.sex || '')}</div>
      <div class="field"><div class="lbl">結紮</div>${seg('oneut', [['yes', '已結紮'], ['no', '未結紮']], c.neutered === true ? 'yes' : c.neutered === false ? 'no' : '')}
        <div class="hint">會用來估算飼料每天的建議量。</div></div>
      <div class="field"><label>晶片號碼</label><input type="text" id="oChip" inputmode="numeric" value="${esc(c.chip || '')}" placeholder="可以不填"></div>
      <div class="field"><label>過敏或慢性病</label><textarea id="oCond" placeholder="沒有就留空">${esc(c.conditions || '')}</textarea></div>
      <div class="two">
        <div class="field"><label>常去的獸醫院</label><input type="text" id="oVet" value="${esc(c.vet || '')}"></div>
        <div class="field"><label>上一回獸醫診</label><input type="month" id="oLastVet" value="${esc(c.lastVet || '')}"></div>
      </div>`;
  } else if (step === 2) {
    const lastW = L.sortedByTime(S.records.filter((r) => r.type === 'weight' && r.data.kg > 0)).pop();
    obBcs = 0;
    body = `
      <p class="muted">記下現在的體重，首頁的體重趨勢和飼料的到期預估就會開始運作。</p>
      <div class="field"><label>目前體重</label><div class="unit-in"><input type="number" inputmode="decimal" step="0.01" id="oKg" placeholder="${lastW ? lastW.data.kg : '例如 4.2'}"><span class="u">公斤</span></div>
        ${lastW ? `<div class="hint">上次記錄：${lastW.data.kg} 公斤（${fmtDate(lastW.date, false)}），不用重記可以直接下一步。</div>` : ''}</div>
      <div class="field"><div class="lbl">體態評分（可以不填）</div>
        <div class="bcs">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button type="button" data-b="${n}" class="${n === 5 ? 'ideal' : ''}">${n}</button>`).join('')}</div>
        <div class="bcs-scale"><span>瘦</span><span>理想 5</span><span>胖</span></div>
        <div class="bcs-desc" id="oBcsDesc">點選分數會顯示說明；不確定可以不填。</div>
        <details class="guide"><summary>怎麼評分？</summary><ul>
          <li>摸肋骨：輕輕摸胸口兩側，理想是摸得到、上面有一層薄薄的脂肪</li>
          <li>從上面看：肋骨後面應該看得到腰線</li>
          <li>從側面看：肚子應該微微往上收，不會下垂</li>
          <li>不確定的話，看診時請獸醫幫忙評分最準</li>
        </ul></details>
      </div>`;
  } else if (step === 3) {
    const s = cfg();
    body = `
      <p class="muted">填了之後，快到期時「紀錄今天」就會提醒你。不記得可以先略過。</p>
      <h3>上次打的疫苗</h3>
      <div id="oVacs">${vacRow(0)}</div>
      <button type="button" class="btn ghost small" id="oAddVac">＋ 再加一種疫苗</button>
      <h3>飲水機濾芯</h3>
      <div class="two">
        <div class="field"><label>上次更換日</label><input type="date" id="oFilter"></div>
        <div class="field"><label>下次更換日</label><input type="date" id="oFilterNext"></div>
      </div>
      <div class="hint" style="margin-top:-8px">預設${s.filterDays > 0 ? ` ${s.filterDays} 天後` : '更換後 1 個月'}，可以自己改。</div>`;
  } else {
    const list = [...S.products].sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
    body = `
      <p class="muted">把家裡現有的罐頭和飼料加進來，吃的時候會自動扣庫存，快過期也會提醒。可以一次加很多種，也可以之後再到「食物庫存」補。</p>
      <div class="row" style="margin:6px 0 16px">
        <button class="btn primary grow" data-act="addAI">📷 拍照新增</button>
        <button class="btn" data-act="addManual">手動新增</button>
      </div>
      ${list.length ? `<div class="card" style="padding:4px 14px">${list.map((p) => {
        const bs = S.batches.filter((b) => b.productId === p.id);
        const qty = p.kind === 'can' ? L.fmtQty(bs.reduce((a, b) => a + L.canUnits(b), 0) / L.CAN_UNITS, 'can') : `${bs.length} 包`;
        return `<div class="item" data-act="product" data-id="${p.id}"><div class="ic">${ICON(p.kind === 'can' ? 'can' : 'bag')}</div><div class="tx"><b>${esc(p.name)}</b><div class="small muted">${p.kind === 'can' ? '罐頭' : '飼料'} · ${qty || '0'}</div></div></div>`;
      }).join('')}</div>` : '<div class="empty">還沒有加任何罐頭或飼料</div>'}`;
  }
  v.innerHTML = `
    <div class="ob">
      <div class="ob-head">
        <div class="ob-dots">${dots}</div>
        <span class="small muted">第 ${step} / 4 步</span>
      </div>
      <h1>${OB_TITLES[step]}</h1>
      ${body}
      <div class="ob-foot">
        ${step > 1 ? '<button class="btn" id="obBack">上一步</button>' : '<button class="btn ghost" id="obSkip">稍後再填</button>'}
        <button class="btn primary grow" id="obNext">${step === 4 ? '完成，開始使用' : step === 3 ? '儲存，下一步' : '下一步'}</button>
      </div>
    </div>`;
  hydratePhotos(v);
  if (step === 1) { obPicker.mount(v); obGetSex = bindSeg(v, 'osex'); obGetNeut = bindSeg(v, 'oneut'); }
  if (step === 2) {
    v.querySelectorAll('.bcs button').forEach((b) => b.onclick = () => {
      const n = +b.dataset.b; obBcs = obBcs === n ? 0 : n;
      v.querySelectorAll('.bcs button').forEach((x) => x.classList.toggle('on', +x.dataset.b === obBcs));
      $('#oBcsDesc', v).textContent = obBcs ? `${obBcs} 分：${L.BCS_DESC[obBcs]}` : '點選分數會顯示說明；不確定可以不填。';
    });
  }
  if (step === 3) {
    let n = 1;
    const bindVac = (row) => {
      let touched = false;
      const d = row.querySelector('.vDate'), nx = row.querySelector('.vNext');
      nx.oninput = () => (touched = true);
      d.onchange = () => { if (!touched && d.value) nx.value = L.suggestNextDate('vaccine', d.value); };
    };
    v.querySelectorAll('.vac-row').forEach(bindVac);
    $('#oAddVac', v).onclick = () => { $('#oVacs', v).insertAdjacentHTML('beforeend', vacRow(n++)); bindVac($('#oVacs', v).lastElementChild); };
    let ft = false;
    $('#oFilterNext', v).oninput = () => (ft = true);
    $('#oFilter', v).onchange = () => { const f = $('#oFilter', v).value; if (!ft && f) $('#oFilterNext', v).value = L.filterNextDate(f, cfg()); };
  }
  if ($('#obSkip', v)) $('#obSkip', v).onclick = () => { S.obSkipped = true; S.obStep = 0; S.obRendered = 0; render(); toast('之後可以在「更多 → 重新填寫目前資料」補填'); };
  if ($('#obBack', v)) $('#obBack', v).onclick = () => { S.obStep = step - 1; render(); window.scrollTo(0, 0); };
  $('#obNext', v).onclick = () => { if (obSave(step, v) === false) return; if (step === 4) { finishOnboarding(); return; } S.obStep = step + 1; render(); window.scrollTo(0, 0); };
}

function vacRow(i) {
  return `<div class="vac-row card" style="padding:12px 14px 2px">
    <div class="field"><label>疫苗名稱</label><input type="text" class="vName" placeholder="例如：三合一、狂犬病"></div>
    <div class="two">
      <div class="field"><label>施打日</label><input type="date" class="vDate"></div>
      <div class="field"><label>下次施打日</label><input type="date" class="vNext"></div>
    </div></div>`;
}

function obSave(step, v) {
  const t = L.todayStr();
  if (step === 1) {
    const old = S.cat.photo;
    const photo = obPicker.ids()[0] || '';
    const n = obGetNeut();
    put('meta', 'cat', {
      ...S.cat,
      name: val(v, '#oName') || '香香', birth: $('#oBirth', v).value || '', breed: val(v, '#oBreed'),
      sex: obGetSex() || '', neutered: n === 'yes' ? true : n === 'no' ? false : null,
      chip: val(v, '#oChip'), conditions: val(v, '#oCond'), vet: val(v, '#oVet'), lastVet: $('#oLastVet', v).value || '', photo,
    });
    if (old && old !== photo) del('photos', old);
  }
  if (step === 2) {
    const kg = num(val(v, '#oKg'));
    if (kg != null && (kg <= 0 || kg > 30)) { toast('體重看起來不太對，請再確認'); return false; }
    if (kg) put('records', newId(), { type: 'weight', date: t, time: nowTime(), ts: Date.now(), data: obBcs ? { kg, bcs: obBcs } : { kg }, photos: [] });
  }
  if (step === 3) {
    const noDate = $$('.vac-row', v).find((row) => row.querySelector('.vName').value.trim() && !row.querySelector('.vDate').value);
    if (noDate) { toast(`請填「${noDate.querySelector('.vName').value.trim()}」的施打日；不記得的話先清空名稱，之後再補`, 4000); return false; }
    v.querySelectorAll('.vac-row').forEach((row) => {
      const name = row.querySelector('.vName').value.trim();
      const date = row.querySelector('.vDate').value;
      const next = row.querySelector('.vNext').value;
      if (!date) return;
      put('records', newId(), { type: 'prevent', date, time: '', ts: Date.now(), data: { kind: 'vaccine', name, nextDate: next || L.suggestNextDate('vaccine', date), note: '' }, photos: [] });
    });
    const f = $('#oFilter', v).value;
    if (f) put('records', newId(), { type: 'chore', date: f, time: '', ts: Date.now(), data: { task: 'filter', nextDate: $('#oFilterNext', v).value || L.filterNextDate(f, cfg()) } });
  }
}

function finishOnboarding() {
  put('meta', 'cat', { ...S.cat, setupDone: true });
  S.cat.setupDone = true;
  S.obStep = 0; S.obRendered = 0;
  goTab('home');
  toast('設定完成，開始記錄吧！', 3000);
}

// ====================================================================
// 首頁
// ====================================================================
const RANGE_LABEL = { n4: '最近 4 次', m3: '近 3 個月', y1: '近 1 年' };

function todayState() {
  const t = L.todayStr();
  const chores = S.records.filter((r) => r.type === 'chore');
  const litterToday = chores.find((r) => r.data.task === 'litter' && r.date === t);
  const waterToday = L.sortedByTime(chores.filter((r) => r.data.task === 'water' && r.date === t)).pop();
  const lastWater = L.sortedByTime(chores.filter((r) => r.data.task === 'water' && r.data.changed)).pop();
  const lastFilter = L.sortedByTime(chores.filter((r) => r.data.task === 'filter')).pop();
  const reminders = L.buildReminders({ cat: S.cat, products: S.products, batches: S.batches, records: S.records, today: t, time: nowTime(), settings: cfg() });
  const count = (litterToday ? 0 : 1) + (waterToday ? 0 : 1) + reminders.length;
  return { t, litterToday, waterToday, lastWater, lastFilter, reminders, count };
}

function chartSVG(ws, { labelAll = false } = {}) {
  if (ws.length < 2) return `<p class="muted">${ws.length ? `目前體重 ${ws[0].data.kg} 公斤，再多記幾次就會出現曲線。` : '還沒有體重紀錄。'}</p>`;
  const W = 520, H = labelAll ? 230 : 190, pl = labelAll ? 40 : 40, pr = labelAll ? 40 : 14, pt = labelAll ? 58 : 14, pb = 22;
  const kgf = (k) => (Number.isInteger(k) ? k.toFixed(1) : String(k));
  const t0 = L.parseDate(ws[0].date).getTime(), t1 = L.parseDate(ws[ws.length - 1].date).getTime();
  const ks = ws.map((r) => r.data.kg);
  let lo = Math.min(...ks), hi = Math.max(...ks);
  const padv = Math.max(0.2, (hi - lo) * 0.2); lo -= padv; hi += padv;
  const x = (r) => pl + (t1 === t0 ? (W - pl - pr) / 2 : ((L.parseDate(r.date).getTime() - t0) / (t1 - t0)) * (W - pl - pr));
  const y = (k) => pt + (1 - (k - lo) / (hi - lo)) * (H - pt - pb);
  const pts = ws.map((r) => [x(r), y(r.data.kg)]);
  const line = pts.map((p) => p.map((v) => v.toFixed(1)).join(',')).join(' ');
  const area = `M${pts[0][0].toFixed(1)},${H - pb} L${pts.map((p) => p.map((v) => v.toFixed(1)).join(',')).join(' L')} L${pts[pts.length - 1][0].toFixed(1)},${H - pb} Z`;
  const gid = 'g' + newId();
  const grid = [0.2, 0.5, 0.8].map((f) => { const yy = pt + f * (H - pt - pb); return `<line x1="${pl}" x2="${W - pr}" y1="${yy}" y2="${yy}" stroke="rgba(232,190,140,0.18)" stroke-dasharray="4 5"/>`; }).join('');
  const t = L.todayStr();
  const dl = (d) => d === t ? '今日' : `${d.slice(5, 7)}/${d.slice(8)}`;
  let labels = '';
  if (labelAll) {
    labels = ws.map((r, i) => `<line x1="${pts[i][0]}" x2="${pts[i][0]}" y1="${pts[i][1]}" y2="${H - pb}" stroke="rgba(232,190,140,0.14)" stroke-dasharray="3 4"/>
      <text x="${pts[i][0]}" y="${pts[i][1] - 30}" text-anchor="middle" font-size="22" fill="#f3e4cf">${kgf(r.data.kg)} kg</text>
      <text x="${pts[i][0]}" y="${pts[i][1] - 12}" text-anchor="middle" font-size="15" fill="#b6a088">(${dl(r.date)})</text>`).join('');
  } else {
    labels = [0.2, 0.8].map((f) => { const k = hi - (hi - lo) * ((f * (H - pt - pb)) / (H - pt - pb)); return `<text x="${pl - 6}" y="${pt + f * (H - pt - pb) + 4}" text-anchor="end" font-size="14" fill="#b6a088">${k.toFixed(1)}</text>`; }).join('')
      + `<text x="${pl}" y="${H - 4}" font-size="14" fill="#b6a088">${ws[0].date}</text><text x="${W - pr}" y="${H - 4}" font-size="14" fill="#b6a088" text-anchor="end">${ws[ws.length - 1].date}</text>`;
  }
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="體重變化圖">
    <defs><linearGradient id="${gid}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#f1c98a" stop-opacity="0.32"/><stop offset="1" stop-color="#f1c98a" stop-opacity="0"/></linearGradient></defs>
    ${grid}
    <path d="${area}" fill="url(#${gid})"/>
    <polyline points="${line}" fill="none" stroke="#f3cf92" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round" style="filter:drop-shadow(0 0 4px rgba(255,190,110,.7))"/>
    ${labels}
    ${pts.map((p, i) => `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="${labelAll ? 5 : 3.5}" fill="#f6dba8" style="filter:drop-shadow(0 0 5px rgba(255,190,110,.9))"><title>${ws[i].date}：${ws[i].data.kg} 公斤</title></circle>`).join('')}
  </svg>`;
}

function renderHome() {
  const c = S.cat;
  const t = L.todayStr();
  const allW = L.sortedByTime(S.records.filter((r) => r.type === 'weight' && r.data.kg > 0));
  const w = allW.length ? allW[allW.length - 1].data.kg : 0;
  let ws = allW;
  if (S.weightRange === 'n4') ws = allW.slice(-4);
  else if (S.weightRange === 'm3') ws = allW.filter((r) => r.date >= L.addMonths(t, -3));
  else ws = allW.filter((r) => r.date >= L.addMonths(t, -12));
  const status = L.weightStatus(S.records);
  const { count } = todayState();
  const icon = status.level === 'ok' ? 'trend' : 'info';
  const lvl = status.level === 'danger' ? 'danger' : status.level === 'warn' ? 'warn' : '';

  return `
  <div class="profile">
    <label class="avatar-pick" title="點一下換照片">
      ${c.photo ? photoImg(c.photo, 'avatar') : '<img class="avatar" src="icons/cat-face.jpg" alt="">'}
      <span class="cam">${ICON('camera')}</span>
      <input type="file" accept="image/*" id="avatarInput" hidden>
    </label>
    <div class="profile-line" data-act="editCat"><span class="name">${esc(catName())}</span><span class="kg">${w ? `${w} kg` : '體重未記'}</span></div>
  </div>
  <img class="home-art" src="icons/login-art.jpg" alt="">
  <div class="today-wrap">
    <button class="today-btn" data-act="today">紀錄今天 ${ICON('note')}${count ? `<span class="badge-dot">${count}</span>` : ''}</button>
  </div>
  ${openCansHTML()}

  <div class="card">
    <div class="trend-head">
      <h2>體重趨勢</h2>
      <button class="range-btn" data-act="range">${RANGE_LABEL[S.weightRange]} ${ICON('calendar')}</button>
    </div>
    ${chartSVG(ws, { labelAll: ws.length <= 6 })}
    <div class="trend-msg ${lvl}">${ICON(icon)}<span>${esc(status.text)}</span></div>
  </div>

  <div class="section-title">快速紀錄</div>
  <div class="quick">
    ${['food', 'weight', 'water', 'litter', 'treat', 'prevent', 'vet', 'symptom'].map((k) => `<button data-act="quick" data-id="${k}">${ICON(TYPES[k].icon)}${TYPES[k].label}</button>`).join('')}
  </div>`;
}

// 首頁：開封的罐頭（最急的排前面）
const OPEN_BADGE = { expired: 'danger', today: 'warn', soon: 'info', ok: '' };
function openCansHTML() {
  const now = { date: L.todayStr(), time: nowTime() };
  const list = S.batches.filter((b) => b.half).map((b) => ({ b, p: S.products.find((x) => x.id === b.productId), o: L.openCanStatus(b, cfg(), now) }))
    .filter((x) => x.p).sort((x, y) => (x.o.date || '9999').localeCompare(y.o.date || '9999') || x.o.time.localeCompare(y.o.time));
  return list.map(({ b, p, o }) => `<div class="card open-can">
    <div class="open-can-head"><span class="ic">${ICON('can')}</span><div class="grow"><b>${esc(p.name)}</b>
      <div class="small">剩${esc(L.unitsText(L.openUnits(b)))} · <span class="lv-${o.level}">${esc(o.text)}</span></div></div></div>
    ${openCanButtons(b, o)}</div>`).join('');
}
function openCanButtons(b, o) {
  const late = o.level === 'expired';
  return `<div class="can-acts"><button class="btn ${late ? '' : 'primary'}" data-act="eatRest" data-id="${b.id}">吃掉</button><button class="btn ${late ? 'danger' : ''}" data-act="tossCan" data-id="${b.id}">丟掉</button></div>`;
}

function todayHTML() {
  const { t, litterToday, waterToday, lastWater, lastFilter, reminders } = todayState();
  const waterDays = lastWater ? L.diffDays(lastWater.date, t) : null;
  const waterSince = waterDays == null ? '還沒有換水紀錄' : waterDays === 0 ? '今天換過了' : `距上次換水 ${waterDays} 天`;
  const waterCtl = waterToday
    ? `<span class="badge ${waterToday.data.changed ? 'ok' : ''}">${waterToday.data.changed ? '有換 ✓' : '今天沒換'}</span> <button class="btn ghost small" data-act="waterUndo">改</button>`
    : `<button class="btn small primary" data-act="water" data-v="1">有換</button><button class="btn small" data-act="water" data-v="0">沒換</button>`;
  const filterNext = lastFilter?.data.nextDate;
  const filterText = filterNext ? `下次更換：${fmtDate(filterNext, false)}（${relDays(filterNext)}）` : '還沒有換濾芯紀錄';
  return `
    <h3 style="margin-top:0">今天的待辦</h3>
    <div class="card" style="padding:4px 14px">
      <div class="todo">
        <button class="check ${litterToday ? 'on' : 'late'}" data-act="litter" aria-label="清貓砂">${litterToday ? '✓' : ''}</button>
        <div class="label"><b>清貓砂</b><span class="small ${litterToday ? 'muted' : 'error'}">${litterToday ? `今天清好了${litterToday.data.stool ? `・便便${esc(litterToday.data.stool)}` : ''}` : '今天還沒清喔'}</span></div>
      </div>
      <div class="todo">
        <div class="label"><b>今天有換水嗎？</b><span class="small muted">${waterSince}</span></div>
        <div class="row">${waterCtl}</div>
      </div>
      <div class="todo">
        <div class="label"><b>飲水機濾芯</b><span class="small muted">${filterText}</span></div>
        <button class="btn small" data-act="filter">換好了</button>
      </div>
    </div>
    <h3>提醒</h3>
    ${reminders.length ? reminders.map((r) => `<div class="rem ${r.level} ${r.tab ? 'clickable' : ''}" ${r.tab === 'stock' ? 'data-act="goStock"' : ''}><span>${r.level === 'danger' ? '❗' : r.level === 'warn' ? '⚠️' : 'ℹ️'}</span><span>${esc(r.text)}</span></div>`).join('')
      : '<div class="muted">目前沒有需要注意的事 🎉</div>'}`;
}

function openTodaySheet() {
  openSheet('紀錄今天', todayHTML());
  S.sheetKind = 'today';
}

function toggleLitter() {
  const back = S.sheetKind === 'today';
  const t = L.todayStr();
  const r = S.records.find((x) => x.type === 'chore' && x.data.task === 'litter' && x.date === t);
  if (r) {
    // 取消打勾：連同那次記下的便便一起刪掉
    if (r.data.linkedId) del('records', r.data.linkedId);
    del('records', r.id);
    return;
  }
  openSheet('清貓砂', `
    <p class="muted" style="margin-top:0">今天的便便是？</p>
    <div class="stool-pick">
      <button data-s="正常"><span>💩</span>正常</button>
      <button data-s="超小"><span>🫘</span>超小</button>
      <button data-s="稀"><span>💧</span>稀</button>
    </div>
    <button class="btn ghost block" data-s="" style="margin-top:12px">沒有便便，只打勾</button>`, {
    onMount: (el) => {
      el.querySelectorAll('[data-s]').forEach((b) => b.onclick = () => {
        const stool = b.dataset.s;
        const time = nowTime();
        let linkedId = '';
        if (stool) {
          linkedId = newId();
          put('records', linkedId, { type: 'litter', date: t, time, ts: Date.now(), data: { parts: ['便'], clump: '', stool, note: '' }, photos: [] });
        }
        put('records', newId(), { type: 'chore', date: t, time, ts: Date.now(), data: { task: 'litter', stool, linkedId } });
        if (back) openTodaySheet(); else closeSheet();
        toast(stool ? `已清貓砂，便便${stool}` : '已清貓砂');
      });
    },
  });
}
function setWater(changed) {
  put('records', newId(), { type: 'chore', date: L.todayStr(), time: nowTime(), ts: Date.now(), data: { task: 'water', changed } });
}
function undoWater() {
  const t = L.todayStr();
  S.records.filter((x) => x.type === 'chore' && x.data.task === 'water' && x.date === t).forEach((r) => del('records', r.id));
}
function openFilterForm() {
  const back = S.sheetKind === 'today';
  const t = L.todayStr();
  const s = cfg();
  openSheet('換濾芯', `
    <div class="two">
      <div class="field"><label>更換日期</label><input type="date" id="fDate" value="${t}"></div>
      <div class="field"><label>下次更換日</label><input type="date" id="fNext" value="${L.filterNextDate(t, s)}"></div>
    </div>
    <div class="hint">預設${s.filterDays > 0 ? ` ${s.filterDays} 天後` : '更換後 1 個月'}，可以自己改。</div>`, {
    foot: '<button class="btn primary" id="fSave">儲存</button>',
    onMount: (el) => {
      let touched = false;
      $('#fNext', el).oninput = () => (touched = true);
      $('#fDate', el).onchange = () => { if (!touched && $('#fDate', el).value) $('#fNext', el).value = L.filterNextDate($('#fDate', el).value, s); };
      $('#fSave', el).onclick = () => {
        const date = $('#fDate', el).value || t;
        put('records', newId(), { type: 'chore', date, time: nowTime(), ts: Date.now(), data: { task: 'filter', nextDate: $('#fNext', el).value || '' } });
        if (back) openTodaySheet(); else closeSheet();
        toast('已記錄換濾芯');
      };
    },
  });
}

// ====================================================================
// 紀錄表單
// ====================================================================
function productLabel(p) {
  const bs = S.batches.filter((b) => b.productId === p.id);
  if (p.kind === 'can') {
    return `${p.name}（剩 ${L.fmtQty(bs.reduce((a, b) => a + L.canUnits(b), 0) / L.CAN_UNITS, 'can')}）`;
  }
  const g = bs.reduce((a, b) => a + (b.grams || 0), 0);
  return `${p.name}（剩 ${Math.round(g)} 公克）`;
}

function openRecordForm(type, rec = null) {
  const r = rec || { type, date: L.todayStr(), time: nowTime(), data: {}, photos: [] };
  const d = r.data || {};
  const title = (rec ? '編輯' : '記錄') + TYPES[type].label;
  const dateTime = `<div class="two"><div class="field"><label>日期</label><input type="date" id="rDate" value="${esc(r.date)}"></div><div class="field"><label>時間</label><input type="time" id="rTime" value="${esc(r.time || '')}"></div></div>`;
  const note = `<div class="field"><label>備註</label><textarea id="rNote" placeholder="可以不填">${esc(d.note || '')}</textarea></div>`;
  let body = '', collect, mount = () => {};
  let picker = null;

  if (type === 'weight') {
    const last = L.latestWeight(S.records);
    let bcs = d.bcs || 0;
    body = `<div class="field"><label>體重</label><div class="unit-in"><input type="number" inputmode="decimal" step="0.01" id="kg" value="${esc(d.kg ?? '')}" placeholder="${last || '例如 4.2'}"><span class="u">公斤</span></div></div>
      <div class="field"><div class="lbl">體態評分（可以不填）</div>
        <div class="bcs">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button type="button" data-b="${n}" class="${n === 5 ? 'ideal' : ''} ${n === bcs ? 'on' : ''}">${n}</button>`).join('')}</div>
        <div class="bcs-scale"><span>瘦</span><span>理想 5</span><span>胖</span></div>
        <div class="bcs-desc" id="bcsDesc"></div>
        <details class="guide"><summary>怎麼評分？</summary><ul>
          <li>摸肋骨：輕輕摸胸口兩側，理想是摸得到、上面有一層薄薄的脂肪</li>
          <li>從上面看：肋骨後面應該看得到腰線</li>
          <li>從側面看：肚子應該微微往上收，不會下垂</li>
          <li>不確定的話，看診時請獸醫幫忙評分最準</li>
        </ul></details>
      </div>${dateTime}${note}`;
    mount = (el) => {
      const desc = () => { $('#bcsDesc', el).textContent = bcs ? `${bcs} 分：${L.BCS_DESC[bcs]}` : '點選分數會顯示說明；不確定可以不填。'; };
      el.querySelectorAll('.bcs button').forEach((b) => b.onclick = () => {
        const n = +b.dataset.b;
        bcs = bcs === n ? 0 : n;
        el.querySelectorAll('.bcs button').forEach((x) => x.classList.toggle('on', +x.dataset.b === bcs));
        desc();
      });
      desc();
      if (!rec) setTimeout(() => $('#kg', el).focus(), 200);
    };
    collect = (el) => {
      const kg = num(val(el, '#kg'));
      if (!kg || kg <= 0 || kg > 30) { toast('請輸入體重（公斤）'); return null; }
      return bcs ? { kg, bcs } : { kg };
    };
  }

  if (type === 'food') {
    const lastFood = L.sortedByTime(S.records.filter((x) => x.type === 'food' && x.data.productId)).pop();
    let kind = d.kind || (lastFood ? lastFood.data.kind : 'can');
    body = `
      <div class="field">${seg('kind', [['can', '罐頭'], ['dry', '飼料']], kind)}</div>
      <div class="field"><label>吃哪一種</label><select id="prod"></select><div class="hint" id="prodHint"></div></div>
      <div id="canAmt"><div class="field"><div class="lbl">份量</div><div id="amtBox"></div><div class="hint" id="canHint"></div></div>
        <div class="field"><div class="lbl">吃完了嗎</div>${seg('ate', Object.entries(L.ATE).map(([k, v]) => [k, v.label]), 'all')}<div class="hint" id="ateHint"></div></div></div>
      <div class="field hidden" id="dryAmt"><label>吃了多少</label><div class="unit-in"><input type="number" inputmode="decimal" id="grams" placeholder="可以不填"><span class="u">公克</span></div></div>
      <div class="hint" id="kcalHint" style="margin:-6px 0 12px"></div>
      ${dateTime}${note}`;
    let amt = 'whole', getAte;
    const prodNow = (el) => S.products.find((x) => x.id === $('#prod', el).value);
    const canBatches = (p) => (p ? L.orderBatches(S.batches.filter((b) => b.productId === p.id), 'can') : []);
    const openNow = (el) => canBatches(prodNow(el)).find((b) => b.half);
    const unitsNow = (el) => (amt === 'rest' ? L.openUnits(openNow(el) || {}) : 0) || L.amountUnits(amt);
    mount = (el) => {
      // 份量選項：有開封的罐頭時多一個「剩下的」，預設和上次同一款一樣
      const drawAmt = () => {
        const p = prodNow(el), open = openNow(el);
        const lastAmt = p && L.sortedByTime(S.records.filter((x) => x.type === 'food' && x.data.productId === p.id)).pop()?.data.amount;
        amt = L.CAN_AMOUNTS[lastAmt] ? lastAmt : open ? 'rest' : 'whole';
        $('#amtBox', el).innerHTML = seg('amt', [...(open ? [['rest', '剩下的']] : []), ['whole', '整罐'], ['half', '半罐'], ['third', '1/3'], ['quarter', '1/4']], amt);
        bindSeg(el, 'amt', (v) => { amt = v; upd(); });
      };
      const fill = () => {
        const list = S.products.filter((p) => p.kind === kind).sort((a, b) => a.name.localeCompare(b.name, 'zh-Hant'));
        const lastSame = L.sortedByTime(S.records.filter((x) => x.type === 'food' && x.data.kind === kind && x.data.productId)).pop();
        const sel = $('#prod', el);
        sel.innerHTML = list.map((p) => `<option value="${p.id}">${esc(productLabel(p))}</option>`).join('') + `<option value="">其他（不扣庫存）</option>`;
        if (lastSame && list.some((p) => p.id === lastSame.data.productId)) sel.value = lastSame.data.productId;
        $('#prodHint', el).textContent = list.length ? '' : `還沒有${kind === 'can' ? '罐頭' : '飼料'}清單，可以到「罐頭飼料」新增。`;
        $('#canAmt', el).classList.toggle('hidden', kind !== 'can');
        $('#dryAmt', el).classList.toggle('hidden', kind !== 'dry');
        if (kind === 'dry') {
          const g = lastSame?.data.grams;
          $('#grams', el).value = g ? g : '';
        }
        drawAmt();
        upd();
      };
      const upd = () => {
        const p = S.products.find((x) => x.id === $('#prod', el).value);
        let k = 0;
        if (p && kind === 'can') k = (p.kcal || L.DEFAULTS.canKcalEst) * (unitsNow(el) / L.CAN_UNITS) * L.ATE[getAte()].k;
        if (p && kind === 'dry') k = ((p.kcal || L.DEFAULTS.dryKcalEst) * (num($('#grams', el).value) || 0)) / 100;
        if (kind === 'can') {
          const open = openNow(el), has = canBatches(p).length;
          $('#canHint', el).textContent = open
            ? `會先吃開封的${L.unitsText(L.openUnits(open))}（${L.openCanStatus(open, cfg(), { date: L.todayStr(), time: nowTime() }).text}）${unitsNow(el) > L.openUnits(open) ? '，不夠的再開新罐' : ''}`
            : has ? '會開一罐新的，剩下的會記成開封的罐頭' : '';
          $('#ateHint', el).textContent = { some: '熱量先估一半，碗裡剩的當作丟掉。要收回冰箱的話，份量請選實際倒出來的量。', little: '不計熱量，碗裡剩的當作丟掉。' }[getAte()] || '';
        }
        $('#kcalHint', el).textContent = k ? `約 ${Math.round(k)} 大卡${p.kcalEst ? '（熱量是估算值）' : ''}` : '';
      };
      bindSeg(el, 'kind', (v) => { kind = v; fill(); });
      getAte = bindSeg(el, 'ate', upd);
      $('#prod', el).onchange = () => { drawAmt(); upd(); };
      $('#grams', el).oninput = upd;
      fill();
    };
    collect = (el) => {
      const productId = $('#prod', el).value;
      const out = { kind, productId };
      if (kind === 'can') { out.amount = amt; out.units = unitsNow(el); out.ate = getAte(); }
      else { const g = num($('#grams', el).value); out.grams = g && g > 0 ? g : 0; }
      if (productId && kind === 'dry' && !out.grams) { toast('請輸入吃了幾公克，才能扣庫存'); return null; }
      return out;
    };
  }

  if (type === 'water') {
    body = `<div class="field"><label>喝了多少</label><div class="unit-in"><input type="number" inputmode="decimal" id="ml" value="${esc(d.ml ?? '')}" placeholder="可以不填"><span class="u">毫升</span></div></div>${dateTime}${note}`;
    collect = (el) => ({ ml: num(val(el, '#ml')) });
  }

  if (type === 'treat') {
    const names = [...new Set(S.records.filter((x) => x.type === 'treat' && x.data.name).map((x) => x.data.name))].slice(-12);
    body = `<div class="field"><label>吃了什麼</label><input type="text" id="tName" list="treatList" value="${esc(d.name || '')}" placeholder="例如：雞胸肉、肉泥"><datalist id="treatList">${names.map((n) => `<option value="${esc(n)}">`).join('')}</datalist></div>
      <div class="field"><label>份量</label><div class="unit-in"><input type="number" inputmode="decimal" id="tG" value="${esc(d.grams ?? '')}" placeholder="可以不填"><span class="u">公克</span></div></div>${dateTime}${note}`;
    collect = (el) => ({ name: val(el, '#tName'), grams: num(val(el, '#tG')) });
  }

  if (type === 'litter') {
    const parts = d.parts || ['尿', '便'];
    // 清貓砂快速紀錄的「超小／稀」不在一般選項裡，編輯時要補上才不會遺失
    const stools = d.stool && !STOOL.includes(d.stool) ? [...STOOL, d.stool] : STOOL;
    body = `<div class="field"><div class="lbl">有什麼</div>${chips('parts', ['尿', '便'], parts)}</div>
      <div class="field"><div class="lbl">尿塊大小</div>${chips('clump', CLUMP, d.clump ? [d.clump] : [])}</div>
      <div class="field"><div class="lbl">便便狀態</div>${chips('stool', stools, d.stool ? [d.stool] : [])}</div>
      ${dateTime}${note}`;
    let gp, gc, gs;
    mount = (el) => { gp = bindChips(el, 'parts'); gc = bindChips(el, 'clump', true); gs = bindChips(el, 'stool', true); };
    collect = () => ({ parts: gp(), clump: gc()[0] || '', stool: gs()[0] || '' });
  }

  if (type === 'prevent') {
    // 只記疫苗（驅蟲已移除）
    body = `<div class="field"><label>疫苗名稱</label><input type="text" id="pName" value="${esc(d.name || '')}" placeholder="例如：三合一、狂犬病"></div>
      ${dateTime}
      <div class="field"><label>下次施打日</label><input type="date" id="pNext" value="${esc(d.nextDate || L.suggestNextDate('vaccine', r.date))}"><div class="hint">預設 1 年後（依疫苗種類可能是 1 到 3 年），實際以獸醫建議為準。</div></div>
      ${note}`;
    let touched = !!rec;
    mount = (el) => {
      $('#pNext', el).oninput = () => (touched = true);
      $('#rDate', el).addEventListener('change', () => { if (!touched) $('#pNext', el).value = L.suggestNextDate('vaccine', $('#rDate', el).value || L.todayStr()); });
    };
    collect = (el) => ({ kind: 'vaccine', name: val(el, '#pName'), nextDate: $('#pNext', el).value || '' });
  }

  if (type === 'vet') {
    const kind = d.kind || 'visit';
    body = `<div class="field">${seg('vk', [['visit', '看診'], ['med', '用藥']], kind)}</div>
      <div id="vVisit">
        <div class="field"><label>醫院</label><input type="text" id="vClinic" value="${esc(d.clinic ?? S.cat.vet ?? '')}"></div>
        <div class="field"><label>看診原因</label><input type="text" id="vReason" value="${esc(d.reason || '')}" placeholder="例如：健康檢查、嘔吐"></div>
        <div class="field"><label>醫生說了什麼／診斷</label><textarea id="vDiag">${esc(d.diagnosis || '')}</textarea></div>
        <div class="field"><label>回診日（沒有就不填）</label><input type="date" id="vNext" value="${esc(d.nextDate || '')}"></div>
      </div>
      <div id="vMed">
        <div class="field"><label>藥名</label><input type="text" id="mDrug" value="${esc(d.drug || '')}"></div>
        <div class="two">
          <div class="field"><label>劑量</label><input type="text" id="mDose" value="${esc(d.dose || '')}" placeholder="例如：1/4 顆"></div>
          <div class="field"><label>頻率</label><input type="text" id="mFreq" value="${esc(d.freq || '')}" placeholder="例如：一天兩次"></div>
        </div>
        <div class="field"><label>吃到哪一天</label><input type="date" id="mEnd" value="${esc(d.endDate || '')}"><div class="hint">快吃完時首頁會提醒你。</div></div>
      </div>
      ${dateTime}${note}`;
    let getK;
    picker = photoPicker(r.photos || []);
    body += `<div class="field"><div class="lbl">照片（藥袋、報告…）</div>${picker.html}</div>`;
    mount = (el) => {
      const sw = (k) => { $('#vVisit', el).classList.toggle('hidden', k !== 'visit'); $('#vMed', el).classList.toggle('hidden', k !== 'med'); };
      getK = bindSeg(el, 'vk', sw);
      sw(kind);
    };
    collect = (el) => {
      const k = getK();
      if (k === 'visit') return { kind: k, clinic: val(el, '#vClinic'), reason: val(el, '#vReason'), diagnosis: val(el, '#vDiag'), nextDate: $('#vNext', el).value || '' };
      return { kind: k, drug: val(el, '#mDrug'), dose: val(el, '#mDose'), freq: val(el, '#mFreq'), endDate: $('#mEnd', el).value || '' };
    };
  }

  if (type === 'symptom') {
    picker = photoPicker(r.photos || []);
    body = `<div class="field"><div class="lbl">狀況</div>${chips('tags', SYMPTOM_TAGS, d.tags || [], 'pinkon')}</div>
      ${note.replace('可以不填', '描述一下狀況，可以不填')}
      <div class="field"><div class="lbl">照片</div>${picker.html}</div>
      ${dateTime}`;
    let gt;
    mount = (el) => { gt = bindChips(el, 'tags'); };
    collect = () => ({ tags: gt() });
  }

  openSheet(title, body, {
    foot: `${rec ? '<button class="btn" id="rDel">刪除</button>' : ''}<button class="btn primary" id="rSave">儲存</button>`,
    onMount: (el) => {
      mount(el);
      if (picker) picker.mount(el);
      if (rec) $('#rDel', el).onclick = () => deleteRecord(rec);
      $('#rSave', el).onclick = () => {
        const data = collect(el);
        if (!data) return;
        const n = $('#rNote', el);
        if (n) data.note = n.value.trim();
        const date = $('#rDate', el)?.value || L.todayStr();
        const time = $('#rTime', el)?.value || '';
        const id = rec ? rec.id : newId();
        const recDoc = { type, date, time, ts: rec?.ts || Date.now(), data, photos: picker ? picker.ids() : (r.photos || []) };
        if (type === 'food' && !rec) applyFood(recDoc);
        put('records', id, recDoc);
        closeSheet();
        toast(rec ? '已更新' : `已記錄${TYPES[type].label}`);
      };
    },
  });
}

/** 飲食：算熱量、扣庫存 */
function applyFood(doc, only = null) {
  const d = doc.data;
  const p = S.products.find((x) => x.id === d.productId);
  if (!p) { d.productId = ''; return; }
  d.name = p.name;
  d.kcalEst = !!p.kcalEst;
  const bs = only || S.batches.filter((b) => b.productId === p.id);
  let res;
  if (p.kind === 'can') {
    d.kcal = Math.round((p.kcal || L.DEFAULTS.canKcalEst) * (L.foodUnits(d) / L.CAN_UNITS) * (L.ATE[d.ate] || L.ATE.all).k);
    if (d.ate === 'some') d.kcalEst = true;
    res = L.deductCan(bs, L.foodUnits(d), doc.date, doc.time);
    d.opened = res.opened;
  } else {
    d.kcal = Math.round(((p.kcal || L.DEFAULTS.dryKcalEst) * d.grams) / 100);
    res = L.deductDry(bs, d.grams, doc.date);
  }
  for (const [bid, pt] of Object.entries(res.patches)) patch('batches', bid, pt);
  d.deductions = res.deductions;
  if (res.short > 0) setTimeout(() => toast(`${p.name}的庫存不夠，已經扣到 0，記得補登批次`, 4000), 300);
}

// ---- 開封的罐頭：開罐、吃掉、丟掉（都可以復原）----
function saveCanRecord(rec, msg) {
  const { id, ...data } = rec;
  put('records', id, data);
  toast(msg, 6000, { label: '復原', fn: () => { removeRecord(rec); toast('已復原'); } });
}
const canRec = (type, data) => ({ id: newId(), type, date: L.todayStr(), time: nowTime(), ts: Date.now(), data, photos: [] });

function openCanNow(b) {
  const p = b && S.products.find((x) => x.id === b.productId);
  if (!p) return;
  const rec = canRec('can', { action: 'open', productId: p.id, name: p.name, batchId: b.id });
  const pt = L.openCan(b, rec.date, rec.time);
  if (!pt) return;
  patch('batches', b.id, pt);
  saveCanRecord(rec, '已記錄開罐');
}
function eatRest(b) {
  const p = b && S.products.find((x) => x.id === b.productId);
  if (!p || !b.half) return;
  const rec = canRec('food', { kind: 'can', productId: p.id, amount: 'rest', units: L.openUnits(b), ate: 'all', note: '' });
  applyFood(rec, [b]);
  saveCanRecord(rec, `已記錄吃了${L.unitsText(rec.data.units)}`);
}
function tossCan(b) {
  const p = b && S.products.find((x) => x.id === b.productId);
  if (!p || !b.half) return;
  const units = L.openUnits(b);
  const res = L.deductCan([b], units, L.todayStr(), nowTime());
  patch('batches', b.id, res.patches[b.id]);
  saveCanRecord(canRec('can', { action: 'toss', productId: p.id, name: p.name, units, deductions: res.deductions }), `已記錄丟掉${L.unitsText(units)}`);
}

/** 刪掉紀錄，並把它動過的庫存還原 */
function removeRecord(rec) {
  const d = rec.data;
  if (d.deductions?.length) {
    const byId = Object.fromEntries(S.batches.map((b) => [b.id, b]));
    const pts = L.restoreDeductions(byId, d.deductions, rec.date, rec.time);
    for (const [bid, pt] of Object.entries(pts)) patch('batches', bid, pt);
  }
  if (rec.type === 'can' && d.action === 'open') {
    const b = S.batches.find((x) => x.id === d.batchId);
    const pt = b && L.undoOpenCan(b);
    if (pt) patch('batches', b.id, pt);
  }
  for (const pid of rec.photos || []) del('photos', pid);
  if (rec.type === 'chore' && d.linkedId) del('records', d.linkedId);
  del('records', rec.id);
}

async function deleteRecord(rec) {
  if (!(await confirmDialog('確定要刪除這筆紀錄嗎？', { ok: '刪除', danger: true }))) return;
  removeRecord(rec);
  closeSheet();
  toast('已刪除' + (rec.data.deductions?.length ? '，庫存已加回去' : ''));
}

// ====================================================================
// 紀錄列表
// ====================================================================
function recordSummary(r) {
  const d = r.data || {};
  switch (r.type) {
    case 'weight': return `${d.kg} 公斤${d.bcs ? ` · 體態 ${d.bcs}/9` : ''}`;
    case 'food': {
      const amt = d.kind === 'can' ? L.unitsText(L.foodUnits(d)) : d.grams ? `${d.grams} 公克` : '';
      return [d.name || (d.kind === 'can' ? '罐頭' : '飼料'), amt, d.ate && d.ate !== 'all' ? L.ATE[d.ate]?.label : '', d.opened ? '開新罐' : '', d.kcal ? `${d.kcal} 大卡${d.kcalEst ? '（估）' : ''}` : ''].filter(Boolean).join(' · ');
    }
    case 'can': return [d.action === 'open' ? '開罐' : '丟掉', d.name, d.units ? L.unitsText(d.units) : ''].filter(Boolean).join(' · ');
    case 'water': return d.ml ? `${d.ml} 毫升` : '喝水';
    case 'treat': return [d.name || '零食', d.grams ? `${d.grams} 公克` : ''].filter(Boolean).join(' · ');
    case 'litter': return [(d.parts || []).join('、') || '排泄', d.clump ? `尿塊${d.clump}` : '', d.stool ? `便便${d.stool}` : ''].filter(Boolean).join(' · ');
    case 'prevent': return [L.KIND_LABEL[d.kind], d.name, d.nextDate ? `下次 ${fmtDate(d.nextDate, false)}` : ''].filter(Boolean).join(' · ');
    case 'vet': return d.kind === 'med'
      ? ['用藥', d.drug, d.dose, d.freq].filter(Boolean).join(' · ')
      : ['看診', d.clinic, d.reason].filter(Boolean).join(' · ');
    case 'symptom': return [(d.tags || []).join('、'), d.note].filter(Boolean).join(' · ') || '症狀';
    case 'chore':
      if (d.task === 'litter') return d.stool ? `清貓砂・便便${d.stool}` : '清貓砂';
      if (d.task === 'water') return d.changed ? '換水' : '今天沒換水';
      if (d.task === 'filter') return `換濾芯${d.nextDate ? ` · 下次 ${fmtDate(d.nextDate, false)}` : ''}`;
      return '家務';
    default: return '';
  }
}

function renderLog() {
  const f = S.logFilter;
  const since = L.addDays(L.todayStr(), -S.logDays);
  let list = S.records.filter((r) => (f === 'all' ? r.type !== 'chore' : r.type === f));
  const older = list.some((r) => r.date < since);
  list = list.filter((r) => r.date >= since);
  list = L.sortedByTime(list).reverse();
  const groups = {};
  for (const r of list) (groups[r.date] ||= []).push(r);
  const filters = [['all', '全部'], ...Object.entries(TYPES).map(([k, v]) => [k, v.label])];
  return `
  <div class="page-title"><h1>紀錄</h1></div>
  <div class="chips">${filters.map(([k, t]) => `<button class="chip ${f === k ? 'on' : ''}" data-act="filterLog" data-id="${k}">${t}</button>`).join('')}</div>
  ${list.length ? Object.entries(groups).map(([date, rs]) => `
    <div class="day-title">${fmtDate(date)}</div>
    <div class="card" style="padding:6px 14px">
      ${rs.map((r) => `<div class="item" data-act="rec" data-id="${r.id}">
        <div class="ic">${ICON(TYPES[r.type]?.icon)}</div>
        <div class="tx"><b>${TYPES[r.type]?.label || ''}</b><div class="small muted">${esc(recordSummary(r))}</div></div>
        <div class="tm">${esc(r.time || '')}${r.photos?.length ? ' 📷' : ''}</div></div>`).join('')}
    </div>`).join('') : '<div class="empty">這段時間還沒有紀錄</div>'}
  ${older ? '<button class="btn block" data-act="more">顯示更早的紀錄</button>' : ''}`;
}

function openRecordView(id) {
  const r = S.records.find((x) => x.id === id);
  if (!r) return;
  if (r.type === 'food' || r.type === 'chore' || r.type === 'can') {
    // 飲食會動到庫存、家務很單純：只提供刪除
    const d = r.data || {};
    openSheet(TYPES[r.type].label, `
      <p><b>${esc(recordSummary(r))}</b></p>
      <p class="muted">${fmtDate(r.date)} ${esc(r.time || '')}</p>
      ${d.note ? `<p>${esc(d.note)}</p>` : ''}
      ${r.type === 'food' ? '<p class="hint">飲食紀錄會連動庫存，要修改請刪除後重新記錄（刪除時庫存會自動加回去）。</p>' : ''}
      ${r.type === 'can' ? `<p class="hint">${d.action === 'open' ? '刪除時，如果這罐還沒吃過，會放回未開封的庫存。' : '刪除時，丟掉的份量會加回庫存。'}</p>` : ''}`, {
      foot: '<button class="btn danger" id="dDel">刪除</button>',
      onMount: (el) => { $('#dDel', el).onclick = () => deleteRecord(r); },
    });
    return;
  }
  openRecordForm(r.type, r);
}

// ====================================================================
// 罐頭與飼料
// ====================================================================
function renderStock() {
  const s = cfg();
  const proj = L.projectBatches({
    products: S.products, batches: S.batches, records: S.records, today: L.todayStr(), settings: s,
    weightKg: L.latestWeight(S.records), neutered: !!S.cat.neutered,
  });
  const projBy = Object.fromEntries(proj.map((p) => [p.batchId, p]));
  const prods = [...S.products].sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name, 'zh-Hant') : a.kind === 'can' ? -1 : 1));
  const hasStock = (p) => S.batches.some((b) => b.productId === p.id && L.batchHasStock(b, p.kind));
  const withStock = prods.filter(hasStock), empty = prods.filter((p) => !hasStock(p));
  const noWeight = !L.latestWeight(S.records) && S.products.some((p) => p.kind === 'dry');

  const card = (p) => {
    const bs = L.orderBatches(S.batches.filter((b) => b.productId === p.id), p.kind);
    const unit = p.kind === 'can' ? '大卡／罐' : '大卡／100 公克';
    let total;
    if (p.kind === 'can') total = L.fmtQty(bs.reduce((a, b) => a + L.canUnits(b), 0) / L.CAN_UNITS, 'can');
    else total = `${bs.length} 包 · 共 ${Math.round(bs.reduce((a, b) => a + b.grams, 0))} 公克`;
    return `<div class="card">
      <div class="prod-head" data-act="product" data-id="${p.id}">
        ${p.photos?.[0] ? photoImg(p.photos[0], 'thumb') : `<div class="thumb">${ICON(p.kind === 'can' ? 'can' : 'bag')}</div>`}
        <div class="grow">
          <b>${esc(p.name)}</b> <span class="badge">${p.kind === 'can' ? '罐頭' : '飼料'}</span>
          <div class="small muted">${p.kcal ? `${p.kcal} ${unit}` : '熱量未填'} ${p.kcalEst ? '<span class="badge est">估算</span>' : ''}</div>
          <div class="small">${bs.length ? `庫存：${total}` : '沒有庫存'}</div>
        </div>
      </div>
      ${bs.map((b) => batchRow(p, b, projBy[b.id], s)).join('')}
      <button class="btn small ghost" data-act="addBatch" data-id="${p.id}" style="margin-top:6px">＋ 新增一批</button>
    </div>`;
  };

  return `
  <div class="page-title"><h1>食物庫存</h1></div>
  <div class="row" style="margin-bottom:14px">
    <button class="btn primary grow" data-act="addAI">📷 拍照新增</button>
    <button class="btn" data-act="addManual">手動新增</button>
  </div>
  ${noWeight ? '<div class="rem warn"><span>⚠️</span><span>還沒有體重紀錄，飼料的到期預估要先有體重才能算。</span></div>' : ''}
  ${withStock.length ? withStock.map(card).join('') : '<div class="empty">還沒有庫存。拍包裝照片就能快速新增 📷</div>'}
  ${empty.length ? `<button class="btn block" data-act="toggleEmpty">${S.showEmptyProducts ? '收起' : '顯示'}沒有庫存的品項（${empty.length}）</button>
    ${S.showEmptyProducts ? `<div style="margin-top:14px">${empty.map(card).join('')}</div>` : ''}` : ''}`;
}

function batchRow(p, b, pr, s) {
  let left, acts = '', openLine = '';
  const parts = [];
  if (p.kind === 'can') {
    left = b.count > 0 || !b.half ? `${b.count || 0} 罐未開` : '沒有未開的';
    if (b.half) {
      const o = L.openCanStatus(b, s, { date: L.todayStr(), time: nowTime() });
      openLine = `<div class="open-line"><b>開封的${esc(L.unitsText(L.openUnits(b)))}</b><span class="lv-${o.level}">${esc(o.text)}</span></div>`;
      acts = openCanButtons(b, o);
    } else if (b.count > 0) acts = `<div class="can-acts"><button class="btn" data-act="openCan" data-id="${b.id}">開一罐</button></div>`;
  } else {
    left = `${Math.round(b.grams)} 公克${b.netWeight && b.grams < b.netWeight ? ` / ${b.netWeight}` : ''}`;
    if (b.openedAt) parts.push(`${fmtDate(b.openedAt, false)} 開封，${fmtDate(L.dryDeadline(b, s), false)} 前吃完`);
    else parts.push('未開封');
  }
  parts.unshift(b.expiry ? `到期 ${b.expiry}` : '沒填到期日');
  let badge = '';
  if (pr) {
    if (pr.status === 'expired') badge = '<span class="badge danger">已過期</span>';
    else if (pr.status === 'waste') badge = `<span class="badge warn">約${pr.waste === 0.5 && p.kind === 'can' ? '' : ' '}${L.fmtQty(pr.waste, p.kind)}會吃不完</span>`;
    else if (pr.status === 'soon') badge = `<span class="badge info">${pr.daysLeft === 0 ? '今天' : pr.daysLeft + ' 天後'}到期</span>`;
    if (pr.finishDate && pr.status !== 'expired') parts.push(`預計 ${fmtDate(pr.finishDate, false)} 吃完`);
  }
  return `<div class="batch" data-act="batch" data-id="${b.id}">
    <div class="row"><b>${left}</b>${badge}</div>
    <div class="small muted">${parts.map(esc).join(' · ')}</div>${openLine}${acts}</div>`;
}

// ---- 拍照新增 ----
function openAIAdd() {
  const key = S.settings.geminiKey;
  const files = [];
  openSheet('拍照新增', `
    ${key ? '' : '<div class="rem warn"><span>⚠️</span><span>還沒設定 Gemini 金鑰，請到「更多 → 設定」貼上。也可以直接手動填寫。</span></div>'}
    <p class="muted small">拍 1 到 3 張包裝照片（正面品名、營養標示、到期日），AI 會自動填好資料，你確認後再存。</p>
    <div class="photos" id="aiPhotos"></div>
    <p id="aiMsg" class="small muted"></p>`, {
    foot: '<button class="btn" id="aiManual">手動填寫</button><button class="btn primary" id="aiGo" disabled>開始辨識</button>',
    onMount: (el) => {
      const box = $('#aiPhotos', el);
      const draw = () => {
        box.innerHTML = files.map((f, i) => `<div class="ph-wrap"><img class="ph" src="${f.small}"><button class="x" data-i="${i}">✕</button></div>`).join('')
          + (files.length < 3 ? '<label class="add">＋<input type="file" accept="image/*" multiple hidden></label>' : '');
        box.querySelectorAll('[data-i]').forEach((b) => b.onclick = () => { files.splice(+b.dataset.i, 1); draw(); });
        const inp = box.querySelector('input');
        if (inp) inp.onchange = async () => {
          for (const f of [...inp.files].slice(0, 3 - files.length)) {
            try { files.push({ small: await compressImage(f, 1024), big: await compressImage(f, 1600, 0.8) }); } catch (e) { toast(e.message); }
          }
          draw();
        };
        $('#aiGo', el).disabled = !files.length || !key;
      };
      draw();
      $('#aiManual', el).onclick = () => {
        const photos = files.map((f) => savePhoto(f.small));
        openProductForm({ photos }, { isNew: true });
      };
      $('#aiGo', el).onclick = async () => {
        if (!navigator.onLine) { toast('辨識需要網路'); return; }
        $('#aiGo', el).disabled = true;
        $('#aiMsg', el).textContent = '辨識中，大約 5 到 15 秒…';
        try {
          const info = await recognizePackage(files.map((f) => f.big));
          const photos = files.map((f) => savePhoto(f.small));
          openProductForm({ ...info, photos }, { isNew: true, fromAI: true });
        } catch (e) {
          console.error(e);
          $('#aiMsg', el).textContent = '辨識失敗：' + e.message + '。可以改用「手動填寫」。';
          $('#aiGo', el).disabled = false;
        }
      };
    },
  });
}

async function recognizePackage(dataUrls) {
  const key = S.settings.geminiKey;
  const model = (S.settings.geminiModel || 'gemini-flash-latest').trim();
  const prompt = `你會看到 1 到 3 張貓咪罐頭或飼料的包裝照片。請讀出包裝上的資訊，只回傳一個 JSON 物件，欄位如下（讀不到就填 null，不要猜）：
{
  "name": "品名（品牌＋口味，保留包裝上的原文，若有中文就用中文）",
  "kind": "can（罐頭、餐包、主食罐）或 dry（乾飼料）",
  "kcal_per_100g": 每 100 公克的熱量（大卡），
  "kcal_per_kg": 每公斤的熱量（大卡），
  "kcal_per_package": 每罐／每包的熱量（大卡），
  "net_weight_g": 每罐或每包的淨重（公克，若寫 kg 請換算成公克），
  "expiry": "到期日，格式 YYYY-MM-DD；若只有年月，用該月最後一天",
  "count": 照片中看得出的罐數（例如一箱 24 罐），看不出就 null
}`;
  const parts = [{ text: prompt }, ...dataUrls.map((u) => ({ inline_data: { mime_type: 'image/jpeg', data: u.split(',')[1] } }))];
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ contents: [{ parts }], generationConfig: { responseMimeType: 'application/json', temperature: 0 } }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const m = json.error?.message || res.statusText;
    if (res.status === 400 && /API key/i.test(m)) throw new Error('Gemini 金鑰不正確');
    if (res.status === 429) throw new Error('今天的免費額度用完了，或太頻繁，請稍後再試');
    if (res.status === 404) throw new Error(`找不到模型「${model}」，請到設定改模型名稱`);
    throw new Error(m);
  }
  const text = json.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
  let o;
  try { o = JSON.parse(text.replace(/^```json|```$/g, '').trim()); } catch { throw new Error('AI 回傳的格式看不懂'); }
  if (Array.isArray(o)) o = o[0] || {};
  const kind = o.kind === 'dry' ? 'dry' : 'can';
  const net = num(o.net_weight_g);
  let kcal = null;
  if (kind === 'can') {
    kcal = num(o.kcal_per_package) || (num(o.kcal_per_100g) && net ? (num(o.kcal_per_100g) * net) / 100 : null);
  } else {
    kcal = num(o.kcal_per_100g) || (num(o.kcal_per_kg) ? num(o.kcal_per_kg) / 10 : null);
  }
  const expiry = /^\d{4}-\d{2}-\d{2}$/.test(o.expiry || '') ? o.expiry : '';
  return {
    name: (o.name || '').trim(), kind,
    kcal: kcal ? Math.round(kcal * 10) / 10 : null,
    netWeight: net || null, expiry, qty: num(o.count) || null,
  };
}

const normName = (s) => (s || '').toLowerCase().replace(/[\s　・·\-_()（）【】\[\]]/g, '');
function findSimilar(name) {
  const n = normName(name);
  if (!n) return null;
  return S.products.find((p) => { const m = normName(p.name); return m === n || (m.length > 3 && n.includes(m)) || (n.length > 3 && m.includes(n)); }) || null;
}

/** 品項表單：新增（含第一批）或編輯 */
function openProductForm(p = {}, { isNew = !p.id, fromAI = false } = {}) {
  const editing = !!p.id;
  let kind = p.kind || 'can';
  const picker = photoPicker(p.photos || [], 3);
  const similar = isNew && p.name ? findSimilar(p.name) : null;
  const est = !p.kcal;
  openSheet(editing ? '編輯品項' : '新增品項', `
    ${fromAI ? '<div class="rem info"><span>✨</span><span>AI 已經填好了，請檢查一下再存。</span></div>' : ''}
    ${similar ? `<div class="rem warn" id="simBox"><span>💡</span><span>清單裡已經有「${esc(similar.name)}」，要直接加成它的新批次嗎？
      <span class="row" style="margin-top:6px"><button class="btn small primary" id="simYes">加成新批次</button><button class="btn small" id="simNo">建立新品項</button></span></span></div>` : ''}
    <div class="field">${seg('pkind', [['can', '罐頭'], ['dry', '飼料']], kind)}</div>
    <div class="field"><label>品名</label><input type="text" id="pName" value="${esc(p.name || '')}"></div>
    <div class="two">
      <div class="field"><label id="kcalLbl"></label><input type="number" inputmode="decimal" id="pKcal" value="${esc(p.kcal ?? '')}"></div>
      <div class="field"><label id="netLbl"></label><div class="unit-in"><input type="number" inputmode="decimal" id="pNet" value="${esc(p.netWeight ?? '')}"><span class="u">公克</span></div></div>
    </div>
    <label class="checkline" style="margin:-4px 0 14px"><input type="checkbox" id="pEst" ${p.kcalEst || (isNew && est) ? 'checked' : ''}> 熱量是估算值 <span class="hint" id="estHint"></span></label>
    ${isNew ? `<h3>這一批</h3>
    <div class="two">
      <div class="field"><label>到期日</label><input type="date" id="bExp" value="${esc(p.expiry || '')}"></div>
      <div class="field"><label id="qtyLbl"></label><input type="number" inputmode="numeric" id="bQty" value="${esc(p.qty ?? 1)}" min="1"></div>
    </div>` : ''}
    <div class="field"><div class="lbl">包裝照片</div>${picker.html}</div>`, {
    foot: `${editing ? '<button class="btn" id="pDel">刪除品項</button>' : ''}<button class="btn primary" id="pSave">儲存</button>`,
    onMount: (el) => {
      picker.mount(el);
      const lbl = () => {
        $('#kcalLbl', el).textContent = kind === 'can' ? '熱量（大卡／罐）' : '熱量（大卡／100 公克）';
        $('#netLbl', el).textContent = kind === 'can' ? '每罐淨重' : '每包淨重';
        if ($('#qtyLbl', el)) $('#qtyLbl', el).textContent = kind === 'can' ? '幾罐' : '幾包';
        $('#estHint', el).textContent = `（讀不到時用 ${kind === 'can' ? '80 大卡／罐' : '380 大卡／100 公克'}）`;
        if ($('#pEst', el).checked && !editing && (!p.kcal)) $('#pKcal', el).value = kind === 'can' ? L.DEFAULTS.canKcalEst : L.DEFAULTS.dryKcalEst;
      };
      bindSeg(el, 'pkind', (v) => { kind = v; lbl(); });
      $('#pKcal', el).oninput = () => { $('#pEst', el).checked = false; };
      lbl();
      if (similar) {
        $('#simYes', el).onclick = () => {
          openBatchAdd(similar, { expiry: val(el, '#bExp'), qty: num(val(el, '#bQty')) || 1, netWeight: num(val(el, '#pNet')) });
        };
        $('#simNo', el).onclick = () => $('#simBox', el).remove();
      }
      if (editing) $('#pDel', el).onclick = async () => {
        const n = S.batches.filter((b) => b.productId === p.id).length;
        if (!(await confirmDialog(`確定要刪除「${p.name}」和它底下 ${n} 個批次嗎？\n過去的飲食紀錄會保留。`, { ok: '刪除', danger: true }))) return;
        S.batches.filter((b) => b.productId === p.id).forEach((b) => del('batches', b.id));
        (p.photos || []).forEach((id) => del('photos', id));
        del('products', p.id);
        closeSheet(); toast('已刪除');
      };
      $('#pSave', el).onclick = () => {
        const name = val(el, '#pName');
        if (!name) { toast('請填品名'); return; }
        let kcal = num(val(el, '#pKcal'));
        let kcalEst = $('#pEst', el).checked;
        if (!kcal) { kcal = kind === 'can' ? L.DEFAULTS.canKcalEst : L.DEFAULTS.dryKcalEst; kcalEst = true; }
        const netWeight = num(val(el, '#pNet'));
        const id = p.id || newId();
        const prod = { name, kind, kcal, kcalEst, netWeight: netWeight || null, photos: picker.ids(), createdAt: p.createdAt || Date.now() };
        if (kind === 'dry' && isNew && !netWeight) { toast('飼料請填每包淨重，才能算庫存'); return; }
        put('products', id, prod);
        if (isNew) {
          createBatches(prod, id, { expiry: $('#bExp', el).value, qty: num(val(el, '#bQty')) || 1, netWeight });
        }
        closeSheet(); toast(isNew ? '已新增' : '已更新');
      };
    },
  });
}

/** 建立批次：罐頭一批多罐；飼料每一包一個批次 */
function createBatches(prod, productId, { expiry = '', qty = 1, netWeight }) {
  const now = Date.now();
  if (prod.kind === 'can') {
    put('batches', newId(), { productId, count: Math.max(0, Math.round(qty)), half: false, halfOpenedAt: '', expiry: expiry || '', createdAt: now });
  } else {
    const g = netWeight || prod.netWeight || 0;
    for (let i = 0; i < Math.max(1, Math.round(qty)); i++) {
      put('batches', newId(), { productId, grams: g, netWeight: g, openedAt: '', expiry: expiry || '', createdAt: now + i });
    }
  }
}

function openBatchAdd(p, pre = {}) {
  if (!p) return;
  openSheet(`新增一批：${p.name}`, `
    <div class="two">
      <div class="field"><label>到期日</label><input type="date" id="bExp" value="${esc(pre.expiry || '')}"></div>
      <div class="field"><label>${p.kind === 'can' ? '幾罐' : '幾包'}</label><input type="number" inputmode="numeric" id="bQty" value="${esc(pre.qty || 1)}"></div>
    </div>
    ${p.kind === 'dry' ? `<div class="field"><label>每包淨重</label><div class="unit-in"><input type="number" inputmode="decimal" id="bNet" value="${esc(pre.netWeight || p.netWeight || '')}"><span class="u">公克</span></div></div>` : ''}
    ${p.kind === 'dry' ? '<div class="hint">每一包會分開記，各自有開封日。</div>' : ''}`, {
    foot: '<button class="btn primary" id="bSave">儲存</button>',
    onMount: (el) => {
      $('#bSave', el).onclick = () => {
        const net = p.kind === 'dry' ? num(val(el, '#bNet')) : null;
        if (p.kind === 'dry' && !net) { toast('請填每包淨重'); return; }
        createBatches(p, p.id, { expiry: $('#bExp', el).value, qty: num(val(el, '#bQty')) || 1, netWeight: net });
        closeSheet(); toast('已新增批次');
      };
    },
  });
}

function openBatchEdit(b) {
  if (!b) return;
  const p = S.products.find((x) => x.id === b.productId) || { kind: 'can', name: '' };
  const s = cfg();
  const body = p.kind === 'can' ? `
    <div class="two">
      <div class="field"><label>還有幾罐（未開）</label><input type="number" inputmode="numeric" id="bCount" value="${b.count || 0}"></div>
      <div class="field"><label>到期日</label><input type="date" id="bExp" value="${esc(b.expiry || '')}"></div>
    </div>
    <div class="field"><label>開封的那罐還剩</label><select id="bOpenU"><option value="0">沒有開封的</option>${[...new Set([3, 4, 6, 8, 9, 12, L.openUnits(b)])].filter(Boolean).sort((x, y) => x - y).map((u) => `<option value="${u}" ${u === L.openUnits(b) ? 'selected' : ''}>${u === 12 ? '整罐（還沒吃）' : L.unitsText(u)}</option>`).join('')}</select></div>
    <div class="two">
      <div class="field"><label>開封日期</label><input type="date" id="bHalfAt" value="${esc(b.halfOpenedAt || '')}"></div>
      <div class="field"><label>開封時間</label><input type="time" id="bHalfTm" value="${esc(b.halfOpenedTime || '')}"></div>
    </div>
    <div class="hint" style="margin-top:-8px">開封後 ${s.canOpenDays} 天內吃完；日期留空會用現在的時間。</div>`
    : `
    <div class="two">
      <div class="field"><label>剩下</label><div class="unit-in"><input type="number" inputmode="decimal" id="bGrams" value="${Math.round(b.grams || 0)}"><span class="u">公克</span></div></div>
      <div class="field"><label>到期日</label><input type="date" id="bExp" value="${esc(b.expiry || '')}"></div>
    </div>
    <div class="field"><label>開封日（${Math.round(s.dryOpenDays / 7)} 週內吃完，沒開就留空）</label><input type="date" id="bOpen" value="${esc(b.openedAt || '')}"></div>`;
  openSheet(`批次：${p.name}`, body, {
    foot: '<button class="btn" id="bDel">刪除</button><button class="btn primary" id="bSave">儲存</button>',
    onMount: (el) => {
      $('#bDel', el).onclick = async () => {
        if (!(await confirmDialog('確定要刪除這一批嗎？', { ok: '刪除', danger: true }))) return;
        del('batches', b.id); closeSheet(); toast('已刪除');
      };
      $('#bSave', el).onclick = () => {
        if (p.kind === 'can') {
          const openU = Number($('#bOpenU', el).value), half = openU > 0, at = $('#bHalfAt', el).value;
          patch('batches', b.id, {
            count: Math.max(0, Math.round(num(val(el, '#bCount')) || 0)),
            expiry: $('#bExp', el).value || '',
            half, openU, halfOpenedAt: half ? at || L.todayStr() : '',
            halfOpenedTime: half ? (at ? $('#bHalfTm', el).value : nowTime()) : '',
          });
        } else {
          patch('batches', b.id, { grams: Math.max(0, num(val(el, '#bGrams')) || 0), expiry: $('#bExp', el).value || '', openedAt: $('#bOpen', el).value || '' });
        }
        closeSheet(); toast('已更新');
      };
    },
  });
}

// ====================================================================
// 獸醫摘要
// ====================================================================
function renderSummary() {
  const c = S.cat;
  const t = L.todayStr();
  const ws = L.sortedByTime(S.records.filter((r) => r.type === 'weight' && r.data.kg > 0)).filter((r) => r.date >= L.addDays(t, -365));
  const lastW = ws[ws.length - 1];
  const lastB = L.sortedByTime(S.records.filter((r) => r.type === 'weight' && r.data.bcs)).pop();
  const symp = L.sortedByTime(S.records.filter((r) => r.type === 'symptom' && r.date >= L.addDays(t, -30))).reverse();
  const meds = L.sortedByTime(S.records.filter((r) => r.type === 'vet' && r.data.kind === 'med' && r.date >= L.addDays(t, -90))).reverse();
  const visits = L.sortedByTime(S.records.filter((r) => r.type === 'vet' && r.data.kind === 'visit')).reverse().slice(0, 3);
  const prev = L.sortedByTime(S.records.filter((r) => r.type === 'prevent' && r.data.kind === 'vaccine'));
  const latestBy = {};
  for (const r of prev) latestBy['v:' + (r.data.name || '')] = r;
  const vomit30 = symp.filter((r) => (r.data.tags || []).some((x) => x.includes('吐'))).length;
  const stool7 = S.records.filter((r) => r.type === 'litter' && r.date >= L.addDays(t, -6) && r.data.stool && r.data.stool !== '正常');
  const sex = { male: '公', female: '母' }[c.sex] || '';

  return `
  <div class="page-title"><h1>獸醫</h1><span class="small muted">${fmtDate(t, false)}</span></div>
  <div class="card">
    <div class="row" style="gap:14px;margin-bottom:12px">
      ${c.photo ? photoImg(c.photo, 'avatar') : '<img class="avatar" src="icons/cat-face.jpg" alt="">'}
      <div><h2 style="margin:0">${esc(catName())}</h2><div class="muted">${[sex, c.breed, L.ageText(c.birth)].filter(Boolean).map(esc).join(' · ')}</div></div>
    </div>
    <dl class="kv">
      <dt>生日</dt><dd>${esc(c.birth || '—')}</dd>
      <dt>結紮</dt><dd>${c.neutered ? '已結紮' : c.neutered === false ? '未結紮' : '—'}</dd>
      <dt>目前體重</dt><dd>${lastW ? `${lastW.data.kg} 公斤（${fmtDate(lastW.date, false)}）` : '—'}</dd>
      <dt>體態評分</dt><dd>${lastB ? `${lastB.data.bcs}/9（${fmtDate(lastB.date, false)}）` : '—'}</dd>
      <dt>上一回看診</dt><dd>${esc(c.lastVet ? c.lastVet.replace('-', '/') : '—')}</dd>
      <dt>晶片號碼</dt><dd>${esc(c.chip || '—')}</dd>
      <dt>過敏／慢性病</dt><dd>${esc(c.conditions || '無')}</dd>
      <dt>常去醫院</dt><dd>${esc(c.vet || '—')}</dd>
    </dl>
  </div>
  <div class="card"><h2>體重變化（近一年）</h2>${chartSVG(ws)}</div>
  <div class="card">
    <h2>最近 30 天的症狀</h2>
    ${vomit30 || stool7.length ? `<p class="small muted">近 30 天嘔吐相關 ${vomit30} 次${stool7.length ? `；近 7 天便便異常 ${stool7.length} 次（${[...new Set(stool7.map((r) => r.data.stool))].join('、')}）` : ''}</p>` : ''}
    ${symp.length ? `<ul class="list-plain">${symp.map((r) => `<li><b>${fmtDate(r.date, false)}</b> ${esc((r.data.tags || []).join('、'))}${r.data.note ? `：${esc(r.data.note)}` : ''}${r.photos?.length ? `<div class="photos" style="margin-top:6px">${r.photos.map((id) => photoImg(id)).join('')}</div>` : ''}</li>`).join('')}</ul>` : '<p class="muted">沒有紀錄</p>'}
  </div>
  <div class="card">
    <h2>用藥（近 3 個月）</h2>
    ${meds.length ? `<ul class="list-plain">${meds.map((r) => { const d = r.data; const on = d.endDate && d.endDate >= t; return `<li>${on ? '<span class="badge ok">使用中</span> ' : ''}<b>${esc(d.drug || '藥')}</b> ${esc([d.dose, d.freq].filter(Boolean).join('，'))}<div class="small muted">${fmtDate(r.date, false)} 開始${d.endDate ? `，吃到 ${fmtDate(d.endDate, false)}` : ''}${d.note ? `｜${esc(d.note)}` : ''}</div></li>`; }).join('')}</ul>` : '<p class="muted">沒有紀錄</p>'}
  </div>
  <div class="card">
    <h2>疫苗</h2>
    ${Object.keys(latestBy).length ? `<ul class="list-plain">${Object.values(latestBy).map((r) => `<li><b>${L.KIND_LABEL[r.data.kind]}${r.data.name ? `（${esc(r.data.name)}）` : ''}</b><div class="small muted">上次 ${r.date}${r.data.nextDate ? `，下次 ${r.data.nextDate}` : ''}</div></li>`).join('')}</ul>` : '<p class="muted">沒有紀錄</p>'}
  </div>
  <div class="card">
    <h2>最近看診</h2>
    ${visits.length ? `<ul class="list-plain">${visits.map((r) => `<li><b>${r.date}</b> ${esc(r.data.clinic || '')} ${esc(r.data.reason || '')}${r.data.diagnosis ? `<div class="small muted">${esc(r.data.diagnosis)}</div>` : ''}</li>`).join('')}</ul>` : '<p class="muted">沒有紀錄</p>'}
  </div>`;
}

// ====================================================================
// 更多：貓咪檔案、設定、備份
// ====================================================================
function renderMore() {
  return `
  <div class="page-title"><h1>更多</h1></div>
  <div class="card" style="padding:4px 16px">
    <div class="menu-item" data-act="catProfile"><div class="ic">${ICON('cat')}</div><div class="grow"><b>${esc(catName())}的檔案</b><span class="small muted">名字、照片、生日、結紮、晶片…</span></div><span class="muted">›</span></div>
    <div class="menu-item" data-act="redoSetup"><div class="ic">${ICON('note')}</div><div class="grow"><b>重新填寫目前資料</b><span class="small muted">再走一次第一次登入的設定步驟</span></div><span class="muted">›</span></div>
    <div class="menu-item" data-act="settings"><div class="ic">${ICON('gear')}</div><div class="grow"><b>設定</b><span class="small muted">Gemini 金鑰、開封期限、濾芯週期</span></div><span class="muted">›</span></div>
  </div>
  <div class="card" style="padding:4px 16px">
    <div class="menu-item" data-act="backup"><div class="ic">${ICON('box')}</div><div class="grow"><b>下載備份</b><span class="small muted">所有紀錄和照片打包成一個壓縮檔</span></div><span class="muted">›</span></div>
    <div class="menu-item" data-act="restore"><div class="ic">${ICON('refresh')}</div><div class="grow"><b>從備份還原</b><span class="small muted">會把目前的資料整份換掉</span></div><span class="muted">›</span></div>
  </div>
  <div class="card" style="padding:4px 16px">
    <div class="menu-item" data-act="logout"><div class="ic">${ICON('logout')}</div><div class="grow"><b>登出</b><span class="small muted">${esc(S.user?.email || '')}</span></div></div>
  </div>
  <p class="small muted" style="text-align:center">香香的健康手帳 v1.9</p>`;
}

function openCatForm() {
  const c = S.cat;
  const picker = photoPicker(c.photo ? [c.photo] : [], 1);
  openSheet(`${catName()}的檔案`, `
    <div class="field"><div class="lbl">大頭照</div>${picker.html}</div>
    <div class="field"><label>名字</label><input type="text" id="cName" value="${esc(c.name || '香香')}"></div>
    <div class="two">
      <div class="field"><label>生日</label><input type="date" id="cBirth" value="${esc(c.birth || '')}"></div>
      <div class="field"><label>品種</label><input type="text" id="cBreed" value="${esc(c.breed || '')}"></div>
    </div>
    <div class="field"><div class="lbl">性別</div>${seg('sex', [['female', '母'], ['male', '公']], c.sex || '')}</div>
    <div class="field"><div class="lbl">結紮</div>${seg('neut', [['yes', '已結紮'], ['no', '未結紮']], c.neutered === true ? 'yes' : c.neutered === false ? 'no' : '')}
      <div class="hint">會影響飼料每天建議量的估算（結紮 ×1.2、未結紮 ×1.4）。</div></div>
    <div class="field"><label>晶片號碼</label><input type="text" id="cChip" inputmode="numeric" value="${esc(c.chip || '')}"></div>
    <div class="field"><label>過敏或慢性病</label><textarea id="cCond" placeholder="沒有就留空">${esc(c.conditions || '')}</textarea></div>
    <div class="field"><label>常去的獸醫院</label><input type="text" id="cVet" value="${esc(c.vet || '')}"></div>
    <div class="field"><label>上一回獸醫診（年／月）</label><input type="month" id="cLastVet" value="${esc(c.lastVet || '')}"><div class="hint">會顯示在「獸醫」頁。</div></div>`, {
    foot: '<button class="btn primary" id="cSave">儲存</button>',
    onMount: (el) => {
      picker.mount(el);
      const gs = bindSeg(el, 'sex');
      const gn = bindSeg(el, 'neut');
      $('#cSave', el).onclick = () => {
        const old = c.photo;
        const photo = picker.ids()[0] || '';
        const n = gn();
        put('meta', 'cat', {
          ...S.cat, // 保留表單以外的欄位（例如 setupDone）
          name: val(el, '#cName') || '香香', birth: $('#cBirth', el).value || '', breed: val(el, '#cBreed'),
          sex: gs() || '', neutered: n === 'yes' ? true : n === 'no' ? false : null,
          chip: val(el, '#cChip'), conditions: val(el, '#cCond'), vet: val(el, '#cVet'), photo,
          lastVet: $('#cLastVet', el).value || '',
        });
        if (old && old !== photo) del('photos', old);
        closeSheet(); toast('已儲存');
      };
    },
  });
}

function openSettingsForm() {
  const s = S.settings, d = L.DEFAULTS;
  openSheet('設定', `
    <h3 style="margin-top:0">拍照辨識（Gemini）</h3>
    <div class="field"><label>Gemini API 金鑰</label><input type="password" id="sKey" value="${esc(s.geminiKey || '')}" placeholder="貼上 AIza 開頭的金鑰" autocomplete="off"></div>
    <div class="field"><label>模型名稱</label><input type="text" id="sModel" value="${esc(s.geminiModel || 'gemini-flash-latest')}"><div class="hint">通常不用改。如果辨識時出現「找不到模型」，再換成 Google AI Studio 上列出的模型名稱。</div></div>
    <h3>期限與週期</h3>
    <div class="two">
      <div class="field"><label>罐頭開封後（天）</label><input type="number" inputmode="numeric" id="sCan" value="${esc(s.canOpenDays || d.canOpenDays)}"></div>
      <div class="field"><label>飼料開封後（天）</label><input type="number" inputmode="numeric" id="sDry" value="${esc(s.dryOpenDays || d.dryOpenDays)}"></div>
    </div>
    <div class="field"><label>濾芯更換週期（天）</label><input type="number" inputmode="numeric" id="sFilter" value="${esc(s.filterDays || '')}" placeholder="留空＝預設更換後 1 個月"></div>`, {
    foot: '<button class="btn primary" id="sSave">儲存</button>',
    onMount: (el) => {
      $('#sSave', el).onclick = () => {
        put('meta', 'settings', {
          ...S.settings,
          geminiKey: val(el, '#sKey'), geminiModel: val(el, '#sModel') || 'gemini-flash-latest',
          canOpenDays: num(val(el, '#sCan')) || d.canOpenDays,
          dryOpenDays: num(val(el, '#sDry')) || d.dryOpenDays,
          filterDays: num(val(el, '#sFilter')) || 0,
        });
        closeSheet(); toast('已儲存');
      };
    },
  });
}

// ---- 備份 ----
function dataUrlToBytes(u) {
  const b = atob(u.split(',')[1] || '');
  const out = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i);
  return out;
}
function bytesToDataUrl(u8) {
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return 'data:image/jpeg;base64,' + btoa(s);
}

async function doBackup() {
  if (!navigator.onLine && !(await confirmDialog('目前離線，備份裡可能缺少這台裝置沒看過的照片。還是要下載嗎？', { ok: '下載' }))) return;
  toast('正在打包…');
  try {
    const snap = await getDocs(cref('photos'));
    const files = [];
    const photoIds = [];
    snap.forEach((d) => {
      const u = d.data().data;
      if (u) { files.push({ name: `photos/${d.id}.jpg`, data: dataUrlToBytes(u) }); photoIds.push(d.id); }
    });
    const { geminiKey, ...settings } = S.settings;
    const data = {
      app: 'xiangxiang-health', version: 1, exportedAt: new Date().toISOString(),
      cat: S.cat, settings, records: S.records, products: S.products, batches: S.batches, photoIds,
    };
    files.unshift({ name: 'data.json', data: JSON.stringify(data, null, 1) });
    const zip = createZip(files);
    const blob = new Blob([zip], { type: 'application/zip' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `香香備份-${L.todayStr()}.zip`;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
    toast(`備份完成：${S.records.length} 筆紀錄、${photoIds.length} 張照片`, 3500);
  } catch (e) {
    console.error(e);
    toast('備份失敗：' + e.message, 4000);
  }
}

function pickRestore() {
  const inp = document.createElement('input');
  inp.type = 'file';
  inp.accept = '.zip,application/zip';
  inp.onchange = async () => {
    const f = inp.files[0];
    if (!f) return;
    try {
      const files = await readZip(new Uint8Array(await f.arrayBuffer()));
      const main = files.find((x) => x.name === 'data.json');
      if (!main) throw new Error('裡面找不到 data.json');
      const data = JSON.parse(textOf(main.data));
      if (data.app !== 'xiangxiang-health') throw new Error('這不是香香手帳的備份檔');
      const msg = `⚠️ 還原會把目前所有資料整份換成備份裡的內容。\n\n備份時間：${new Date(data.exportedAt).toLocaleString('zh-TW')}\n內容：${data.records.length} 筆紀錄、${data.products.length} 個品項、${(data.photoIds || []).length} 張照片\n\n備份之後才新記的資料會不見，確定要還原嗎？`;
      if (!(await confirmDialog(msg, { ok: '確定還原', danger: true }))) return;
      if (!navigator.onLine) { toast('還原需要網路，請連上網路再試'); return; }
      await restoreAll(data, files);
    } catch (e) {
      console.error(e);
      toast('還原失敗：' + e.message, 4500);
    }
  };
  inp.click();
}

async function restoreAll(data, files) {
  toast('正在還原，請不要關閉頁面…', 60000);
  const sets = [];
  const strip = (o) => { const { id, ...rest } = o; return rest; };
  for (const c of ['records', 'products', 'batches']) for (const o of data[c] || []) sets.push(['set', c, o.id, strip(o)]);
  for (const f of files) {
    const m = f.name.match(/^photos\/(.+)\.jpg$/);
    if (m) { const u = bytesToDataUrl(f.data); photoCache.set(m[1], u); sets.push(['set', 'photos', m[1], { data: u, createdAt: Date.now() }]); }
  }
  const keep = new Set(sets.map((o) => o[1] + '/' + o[2]));
  const dels = [];
  for (const c of ['records', 'products', 'batches', 'photos']) {
    const snap = await getDocs(cref(c));
    snap.forEach((d) => { if (!keep.has(c + '/' + d.id)) dels.push(['del', c, d.id]); });
  }
  // 先寫入備份、最後才刪除多餘的：中途斷線也不會少資料，重做一次即可
  const ops = [...sets];
  ops.push(['set', 'meta', 'cat', data.cat || {}]);
  ops.push(['set', 'meta', 'settings', { ...(data.settings || {}), geminiKey: S.settings.geminiKey || '' }]);
  ops.push(...dels);
  // 照片文件較大，每批少放一點
  let batch = writeBatch(db), n = 0, size = 0;
  for (const op of ops) {
    if (op[0] === 'del') batch.delete(dref(op[1], op[2]));
    else batch.set(dref(op[1], op[2]), clean(op[3]));
    n++;
    size += op[1] === 'photos' && op[0] === 'set' ? op[3].data.length : 500;
    if (n >= 400 || size > 7_000_000) { await batch.commit(); batch = writeBatch(db); n = 0; size = 0; }
  }
  if (n) await batch.commit();
  toast('還原完成 ✓', 3000);
}

// ====================================================================
// 離線提示與 Service Worker
// ====================================================================
function updateOnline() { $('#offline').classList.toggle('hidden', navigator.onLine); }
window.addEventListener('online', updateOnline);
window.addEventListener('offline', updateOnline);
updateOnline();

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch((e) => console.warn('SW', e)));
}

// 跨日時重新整理首頁的待辦
let lastDay = L.todayStr();
setInterval(() => { const t = L.todayStr(); if (t !== lastDay) { lastDay = t; render(); } }, 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });
