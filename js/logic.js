// 香香的健康手帳 — 純邏輯（不碰畫面、不碰 Firebase），方便測試

export const DEFAULTS = {
  canOpenDays: 2,        // 罐頭開封（半罐）後幾天內吃完
  dryOpenDays: 42,       // 飼料開封後幾天內吃完（6 週）
  canKcalEst: 80,        // 罐頭讀不到熱量時，一罐估 80 大卡
  dryKcalEst: 380,       // 飼料讀不到熱量時，每 100 公克估 380 大卡
  filterDays: 0,         // 濾芯：0 = 預設更換後 1 個月；設定裡填天數則改用天數
  waterWarnDays: 3,      // 超過 3 天沒換水才提醒
  weightDropPct: 5,      // 體重比上次少超過 5% 提醒
  rateWindow: 14,        // 用最近 14 天算吃的速度
  expirySoonDays: 7,     // 到期前 7 天提醒
};

// ---------- 日期 ----------
const pad = (n) => String(n).padStart(2, '0');
export function toDateStr(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
export function todayStr() { return toDateStr(new Date()); }
export function parseDate(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}
export function addDays(s, n) {
  const d = parseDate(s);
  d.setDate(d.getDate() + n);
  return toDateStr(d);
}
export function addMonths(s, n) {
  const d = parseDate(s);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + n);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, last));
  return toDateStr(d);
}
/** b - a，以天計 */
export function diffDays(a, b) {
  return Math.round((parseDate(b) - parseDate(a)) / 86400000);
}
export function minDate(...ds) {
  const v = ds.filter(Boolean).sort();
  return v.length ? v[0] : '';
}

// ---------- 年齡 ----------
export function ageText(birth, today = todayStr()) {
  if (!birth) return '';
  const b = parseDate(birth), t = parseDate(today);
  let months = (t.getFullYear() - b.getFullYear()) * 12 + (t.getMonth() - b.getMonth());
  if (t.getDate() < b.getDate()) months--;
  if (months < 0) return '';
  const y = Math.floor(months / 12), m = months % 12;
  if (y === 0) return `${m} 個月`;
  return m ? `${y} 歲 ${m} 個月` : `${y} 歲`;
}

// ---------- 熱量 ----------
/** 每日熱量需求：70 × 體重^0.75 × 係數（結紮 1.2，未結紮 1.4） */
export function dailyKcalNeed(weightKg, neutered) {
  if (!weightKg || weightKg <= 0) return 0;
  return 70 * Math.pow(weightKg, 0.75) * (neutered ? 1.2 : 1.4);
}

// ---------- 下次日期建議 ----------
export function suggestNextDate(kind, date) {
  if (kind === 'deworm-out') return addMonths(date, 1);
  if (kind === 'deworm-in') return addMonths(date, 3);
  if (kind === 'vaccine') return addMonths(date, 12);
  return '';
}

// ---------- 批次排序與有效期限 ----------
const byExpiry = (a, b) => {
  const ea = a.expiry || '9999-12-31', eb = b.expiry || '9999-12-31';
  if (ea !== eb) return ea < eb ? -1 : 1;
  return (a.createdAt || 0) - (b.createdAt || 0);
};

// 罐頭以 1/12 罐為單位，1/2、1/3、1/4 都能整除
export const CAN_UNITS = 12;
export const CAN_AMOUNTS = { whole: 12, half: 6, third: 4, quarter: 3 };
/** 份量 → 單位；可傳名稱或直接傳單位數 */
export function amountUnits(a) { return typeof a === 'number' && a > 0 ? a : CAN_AMOUNTS[a] || CAN_UNITS; }
/** 開封那罐還剩多少單位（舊資料只有 half，當半罐） */
export function openUnits(b) {
  if (!b.half) return 0;
  const u = Number(b.openU);
  return u > 0 && u <= CAN_UNITS ? u : 6;
}
export function canUnits(b) { return (b.count || 0) * CAN_UNITS + openUnits(b); }
export function unitsText(u) {
  return { 12: '整罐', 9: '3/4 罐', 8: '2/3 罐', 6: '半罐', 4: '1/3 罐', 3: '1/4 罐' }[u] || `約 ${(u / CAN_UNITS).toFixed(1)} 罐`;
}
/** 飲食紀錄吃了幾單位（舊紀錄只有 amount） */
export function foodUnits(d) { return amountUnits(d.units || d.amount); }
/** 沒吃完時熱量打折 */
export const ATE = { all: { label: '吃完', k: 1 }, some: { label: '剩一些', k: 0.5 }, little: { label: '幾乎沒吃', k: 0 } };

export function batchHasStock(b, kind) {
  return kind === 'can' ? canUnits(b) > 0 : (b.grams || 0) > 0;
}

/** 扣庫存順序：已開封的先，再來最早到期 */
export function orderBatches(batches, kind) {
  const list = batches.filter((b) => batchHasStock(b, kind));
  const opened = (b) => (kind === 'can' ? !!b.half : !!b.openedAt);
  return list.sort((a, b) => {
    const oa = opened(a), ob = opened(b);
    if (oa !== ob) return oa ? -1 : 1;
    return byExpiry(a, b);
  });
}

/** 罐頭：開封那罐的期限（日期） */
export function canHalfDeadline(b, s = DEFAULTS) {
  if (!b.half) return '';
  return minDate(b.expiry, b.halfOpenedAt ? addDays(b.halfOpenedAt, s.canOpenDays) : '');
}
/** 開封那罐的狀態。now: { date, time }；level: 'expired' | 'today' | 'soon' | 'ok' */
export function openCanStatus(b, s = DEFAULTS, now = { date: todayStr(), time: '' }) {
  if (!b.half) return null;
  const date = canHalfDeadline(b, s);
  if (!date) return { level: 'ok', date: '', time: '', text: '沒有開封日，請補上' };
  // 期限若是由開封日算出來的，才精準到時間；包裝到期日則到當天結束
  const time = b.halfOpenedAt && addDays(b.halfOpenedAt, s.canOpenDays) === date ? b.halfOpenedTime || '' : '';
  const d = diffDays(now.date, date);
  const md = `${Number(date.slice(5, 7))}/${Number(date.slice(8))}`;
  const t = time ? ` ${time}` : '';
  if (d < 0 || (d === 0 && time && now.time && now.time >= time)) return { level: 'expired', date, time, text: `已經超過期限（${md}${t}）` };
  if (d === 0) return { level: 'today', date, time, text: `今天${t ? `${t} 前` : ''}要吃完` };
  if (d === 1) return { level: 'soon', date, time, text: `明天${t ? `${t} 前` : ''}要吃完` };
  return { level: 'ok', date, time, text: `${md}${t ? `${t} 前` : ''}要吃完` };
}
/** 飼料：包裝期限與開封期限取早的 */
export function dryDeadline(b, s = DEFAULTS) {
  return minDate(b.expiry, b.openedAt ? addDays(b.openedAt, s.dryOpenDays) : '');
}

// ---------- 扣庫存 ----------
/**
 * 罐頭扣庫存。amount: 'whole' | 'half' | 'third' | 'quarter' 或單位數（1/12 罐）
 * 回傳 { patches, deductions: [{batchId, units, …原本開封狀態}], opened: 新開幾罐, short: 不足的單位數 }
 */
export function deductCan(batches, amount, date, time = '') {
  let need = amountUnits(amount), opened = 0;
  const work = orderBatches(batches.map((b) => ({ ...b })), 'can');
  const patches = {}, deductions = [];
  for (const b of work) {
    if (need <= 0) break;
    const prevU = openUnits(b);
    const prev = prevU ? { prevU, openedAt: b.halfOpenedAt || '', openedTime: b.halfOpenedTime || '' } : {}; // 刪除紀錄時要還原
    let left = prevU, count = b.count || 0, at = b.halfOpenedAt || '', tm = b.halfOpenedTime || '', took = 0;
    // 先吃開過的，再開新罐
    while (need > 0 && (left > 0 || count > 0)) {
      if (left === 0) { count--; opened++; left = CAN_UNITS; at = date; tm = time; }
      const take = Math.min(need, left);
      left -= take; need -= take; took += take;
    }
    patches[b.id] = { count, ...openFields(left, at, tm) };
    deductions.push({ batchId: b.id, units: took, ...prev });
  }
  return { patches, deductions, opened, short: need };
}
function openFields(u, at, tm) {
  return u > 0 ? { half: true, openU: u, halfOpenedAt: at || '', halfOpenedTime: tm || '' } : { half: false, openU: 0, halfOpenedAt: '', halfOpenedTime: '' };
}
/** 開一罐但還沒吃 */
export function openCan(b, date, time = '') {
  if (b.half || !(b.count > 0)) return null;
  return { count: b.count - 1, ...openFields(CAN_UNITS, date, time) };
}
/** 取消開罐：還沒吃過才能放回去 */
export function undoOpenCan(b) {
  return openUnits(b) === CAN_UNITS ? { count: (b.count || 0) + 1, ...openFields(0) } : null;
}

/** 飼料扣庫存（公克） */
export function deductDry(batches, grams, date) {
  let need = Math.max(0, Number(grams) || 0);
  const work = orderBatches(batches.map((b) => ({ ...b })), 'dry');
  const patches = {}, deductions = [];
  for (const b of work) {
    if (need <= 0) break;
    const take = Math.min(need, b.grams);
    if (take <= 0) continue;
    const patch = { grams: round1(b.grams - take) };
    if (!b.openedAt) patch.openedAt = date; // 第一次扣就記成今天開封
    need = round1(need - take);
    patches[b.id] = patch;
    deductions.push({ batchId: b.id, grams: take, openedNow: !b.openedAt });
  }
  return { patches, deductions, short: need };
}

/** 刪除飲食紀錄時把庫存加回去（開封日不動，除非是這筆紀錄造成的開封且整包還原） */
export function restoreDeductions(batchesById, deductions, recDate = '', recTime = '') {
  const patches = {};
  for (const d of deductions || []) {
    const b = batchesById[d.batchId];
    if (!b) continue;
    if (d.units != null || d.halves != null) { // halves：舊紀錄以半罐為單位
      const total = canUnits(b) + (d.units ?? d.halves * 6);
      let count = Math.floor(total / CAN_UNITS), left = total % CAN_UNITS;
      if (left === 0 && d.prevU === CAN_UNITS && count > 0) { count--; left = CAN_UNITS; } // 原本就是開了還沒吃的整罐
      const oldAt = d.openedAt || d.halfOpenedAt;
      const [at, tm] = oldAt ? [oldAt, d.openedTime] : b.halfOpenedAt ? [b.halfOpenedAt, b.halfOpenedTime] : [recDate, recTime];
      patches[b.id] = { count, ...openFields(left, at, tm) };
    } else if (d.grams != null) {
      const g = round1((b.grams || 0) + d.grams);
      const p = { grams: g };
      if (d.openedNow && b.netWeight && g >= b.netWeight) p.openedAt = '';
      patches[b.id] = p;
    }
  }
  return patches;
}

function round1(x) { return Math.round(x * 10) / 10; }

// ---------- 吃的速度 ----------
function foodRecords(records) {
  return records.filter((r) => r.type === 'food' && r.data && r.data.productId);
}

/**
 * 計算視窗：最近 14 天（含今天），若最早的紀錄不到 14 天，就用實際天數
 */
function windowSpan(recs, today, win) {
  if (!recs.length) return 0;
  const first = recs.map((r) => r.date).sort()[0];
  return Math.max(1, Math.min(win, diffDays(first, today) + 1));
}

export function canRates(records, products, today, s = DEFAULTS) {
  const kindOf = Object.fromEntries(products.map((p) => [p.id, p.kind]));
  const all = foodRecords(records).filter((r) => kindOf[r.data.productId] === 'can');
  const span = windowSpan(all, today, s.rateWindow);
  const from = addDays(today, -(s.rateWindow - 1));
  const inWin = all.filter((r) => r.date >= from && r.date <= today);
  const per = {};
  let total = 0;
  for (const r of inWin) {
    const q = foodUnits(r.data) / CAN_UNITS;
    per[r.data.productId] = (per[r.data.productId] || 0) + q;
    total += q;
  }
  const overall = span && total ? total / span : 1; // 沒有紀錄先當一天 1 罐
  const rates = {};
  for (const p of products.filter((p) => p.kind === 'can')) {
    rates[p.id] = per[p.id] ? per[p.id] / span : overall;
  }
  return { rates, overall, hasData: total > 0 };
}

/** 最近 14 天平均每天從罐頭吃到的熱量 */
export function avgCanKcal(records, products, today, s = DEFAULTS) {
  const kindOf = Object.fromEntries(products.map((p) => [p.id, p.kind]));
  const all = foodRecords(records).filter((r) => kindOf[r.data.productId] === 'can');
  if (!all.length) return 0;
  const span = windowSpan(all, today, s.rateWindow);
  const from = addDays(today, -(s.rateWindow - 1));
  const sum = all.filter((r) => r.date >= from && r.date <= today)
    .reduce((a, r) => a + (Number(r.data.kcal) || 0), 0);
  return sum / span;
}

export function dryRates(records, products, today, weightKg, neutered, s = DEFAULTS) {
  const need = dailyKcalNeed(weightKg, neutered);
  if (!need) return { rates: {}, needKcal: 0, dryKcal: 0, ok: false };
  const dryKcal = Math.max(0, need - avgCanKcal(records, products, today, s));
  const kindOf = Object.fromEntries(products.map((p) => [p.id, p.kind]));
  const from = addDays(today, -(s.rateWindow - 1));
  const inWin = foodRecords(records).filter((r) => kindOf[r.data.productId] === 'dry' && r.date >= from && r.date <= today);
  const kc = {};
  let tot = 0;
  for (const r of inWin) { const k = Number(r.data.kcal) || 0; kc[r.data.productId] = (kc[r.data.productId] || 0) + k; tot += k; }
  const rates = {};
  for (const p of products.filter((p) => p.kind === 'dry')) {
    const share = tot && kc[p.id] ? kc[p.id] / tot : 1;
    const per100 = p.kcal || s.dryKcalEst;
    rates[p.id] = (dryKcal * share) / (per100 / 100); // 公克/天
  }
  return { rates, needKcal: need, dryKcal, ok: true };
}

// ---------- 到期預估 ----------
/**
 * 依扣庫存順序模擬吃完的時間，算出每一批「吃完前會不會先過期」
 * 回傳 [{batchId, productId, kind, deadline, daysLeft, waste, finishDate, status}]
 * status: 'expired' | 'waste' | 'soon' | 'ok'
 */
export function projectBatches({ products, batches, records, weightKg, neutered, today, settings = DEFAULTS }) {
  const s = settings;
  const out = [];
  const can = canRates(records, products, today, s);
  const dry = dryRates(records, products, today, weightKg, neutered, s);
  for (const p of products) {
    const mine = orderBatches(batches.filter((b) => b.productId === p.id), p.kind);
    if (!mine.length) continue;
    const rate = p.kind === 'can' ? can.rates[p.id] : dry.rates[p.id];
    let cum = 0; // 已經排在前面的量（罐 或 公克）
    for (const b of mine) {
      const res = { batchId: b.id, productId: p.id, kind: p.kind, waste: 0, status: 'ok', unit: p.kind === 'can' ? '罐' : '公克' };
      if (p.kind === 'can') {
        // 這裡只看還沒開的罐頭；開封那罐另外由 openCanStatus 提醒
        let waste = 0;
        cum += openUnits(b) / CAN_UNITS;
        if (b.count > 0) {
          const start = cum; cum += b.count;
          waste += wasteBetween(start, cum, rate, today, b.expiry);
        }
        res.deadline = b.count > 0 ? b.expiry || '' : '';
        res.waste = Math.round(waste * 2) / 2; // 取到半罐
        res.finishDate = rate ? addDays(today, Math.ceil(cum / rate) - 1) : '';
      } else {
        const g = b.grams || 0;
        const start = cum; cum += g;
        let dl = dryDeadline(b, s);
        if (!b.openedAt && rate) {
          // 還沒開的包：預計開封日起算 6 週
          const openDay = addDays(today, Math.floor(start / rate));
          dl = minDate(b.expiry, addDays(openDay, s.dryOpenDays));
        }
        res.deadline = dl;
        res.waste = Math.round(wasteBetween(start, cum, rate, today, dl));
        res.finishDate = rate ? addDays(today, Math.ceil(cum / rate) - 1) : '';
        res.noRate = !dry.ok;
        if (!dry.ok) res.waste = 0; // 沒體重無法算
      }
      res.daysLeft = res.deadline ? diffDays(today, res.deadline) : null;
      if (res.daysLeft != null && res.daysLeft < 0) res.status = 'expired';
      else if (res.waste > 0) res.status = 'waste';
      else if (res.daysLeft != null && res.daysLeft <= s.expirySoonDays) res.status = 'soon';
      out.push(res);
    }
  }
  return out;
}

/** 從 start 吃到 end（累積量），每天吃 rate，期限 deadline（當天還能吃）→ 會浪費多少 */
function wasteBetween(start, end, rate, today, deadline) {
  if (!deadline) return 0;
  const days = diffDays(today, deadline) + 1; // 包含到期當天
  if (days <= 0) return end - start;
  if (!rate) return end - start;
  const canEat = rate * days;
  return Math.max(0, end - Math.max(start, canEat));
}

// ---------- 首頁提醒 ----------
export const KIND_LABEL = {
  vaccine: '疫苗', 'deworm-in': '體內驅蟲', 'deworm-out': '體外驅蟲',
};

export function sortedByTime(records) {
  return [...records].sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')) || (a.ts || 0) - (b.ts || 0));
}

export function latestWeight(records) {
  const w = sortedByTime(records.filter((r) => r.type === 'weight' && r.data && r.data.kg > 0));
  return w.length ? w[w.length - 1].data.kg : 0;
}

export function buildReminders({ cat = {}, products, batches, records, today, time = '', settings = DEFAULTS }) {
  const s = settings;
  const out = [];
  const push = (level, text, key, tab) => out.push({ level, text, key, tab });

  // 換水
  const water = sortedByTime(records.filter((r) => r.type === 'chore' && r.data.task === 'water' && r.data.changed));
  if (water.length) {
    const d = diffDays(water[water.length - 1].date, today);
    if (d > s.waterWarnDays) push('warn', `已經 ${d} 天沒換水了`, 'water');
  }
  // 濾芯
  const filters = sortedByTime(records.filter((r) => r.type === 'chore' && r.data.task === 'filter'));
  if (filters.length) {
    const next = filters[filters.length - 1].data.nextDate;
    if (next) {
      const d = diffDays(today, next);
      if (d < 0) push('danger', `濾芯已經超過更換日 ${-d} 天`, 'filter');
      else if (d === 0) push('warn', '今天該換濾芯了', 'filter');
      else if (d <= 3) push('info', `濾芯 ${d} 天後要換`, 'filter');
    }
  }
  // 疫苗、驅蟲
  const prev = sortedByTime(records.filter((r) => r.type === 'prevent' && r.data && r.data.kind === 'vaccine')); // 只提醒疫苗
  const latestBy = {};
  for (const r of prev) {
    const key = r.data.kind === 'vaccine' ? `vaccine:${(r.data.name || '').trim()}` : r.data.kind;
    latestBy[key] = r;
  }
  for (const r of Object.values(latestBy)) {
    if (!r.data.nextDate) continue;
    const label = KIND_LABEL[r.data.kind] + (r.data.kind === 'vaccine' && r.data.name ? `（${r.data.name}）` : '');
    const d = diffDays(today, r.data.nextDate);
    if (d < 0) push('danger', `${label}已經過期 ${-d} 天`, 'prev-' + r.id);
    else if (d === 0) push('warn', `${label}今天到期`, 'prev-' + r.id);
    else if (d <= 7) push('warn', `${label}還有 ${d} 天到期`, 'prev-' + r.id);
  }
  // 用藥、回診
  for (const r of records.filter((r) => r.type === 'vet' && r.data)) {
    if (r.data.kind === 'med' && r.data.endDate) {
      const d = diffDays(today, r.data.endDate);
      const name = r.data.drug || '藥';
      if (d >= 0 && d <= 3) push('warn', d === 0 ? `${name}今天吃完` : `${name}再 ${d} 天吃完`, 'med-' + r.id);
      else if (d < 0 && d >= -3) push('info', `${name}已經吃完了（${-d} 天前）`, 'med-' + r.id);
    }
    // 回診：目前不提醒（使用者沒有固定回診需求）
  }
  // 體重
  const ws = sortedByTime(records.filter((r) => r.type === 'weight' && r.data && r.data.kg > 0));
  if (ws.length >= 2) {
    const a = ws[ws.length - 2].data.kg, b = ws[ws.length - 1].data.kg;
    const drop = ((a - b) / a) * 100;
    if (drop > s.weightDropPct) push('danger', `體重比上次少了 ${drop.toFixed(1)}%（${a} → ${b} 公斤）`, 'weight');
  }
  // 罐頭飼料
  const proj = projectBatches({
    products, batches, records, today, settings: s,
    weightKg: latestWeight(records), neutered: !!cat.neutered,
  });
  const pname = Object.fromEntries(products.map((p) => [p.id, p.name]));
  // 開封的罐頭：今天到期或已經超過才提醒
  for (const b of batches) {
    if (!b.half || !pname[b.productId]) continue;
    const o = openCanStatus(b, s, { date: today, time });
    const what = `${pname[b.productId]}開封的${unitsText(openUnits(b))}`;
    if (o.level === 'expired') push('danger', `${what}${o.text}，建議丟掉`, 'open-' + b.id, 'stock');
    else if (o.level === 'today') push('warn', `${what}，${o.text}`, 'open-' + b.id, 'stock');
  }
  for (const r of proj) {
    const n = pname[r.productId] || '';
    if (r.status === 'expired') push('danger', `${n}有一批已經過期`, 'batch-' + r.batchId, 'stock');
    else if (r.status === 'waste') push('warn', `${n}預計約${fmtQty(r.waste, r.kind) === '半罐' ? '' : ' '}${fmtQty(r.waste, r.kind)}吃不完就過期（期限 ${r.deadline}）`, 'batch-' + r.batchId, 'stock');
    else if (r.status === 'soon') push('info', `${n}${r.daysLeft === 0 ? '今天' : ` ${r.daysLeft} 天後`}到期`, 'batch-' + r.batchId, 'stock');
  }
  const order = { danger: 0, warn: 1, info: 2 };
  return out.sort((a, b) => order[a.level] - order[b.level]);
}

export function fmtQty(q, kind) {
  if (kind === 'can') {
    const u = Math.round(q * CAN_UNITS), n = Math.floor(u / CAN_UNITS), r = u % CAN_UNITS;
    if (!r) return `${n} 罐`;
    if (!n) return unitsText(r);
    return r === 6 ? `${n} 罐半` : `${n} 罐 ＋ ${unitsText(r)}`;
  }
  return `${Math.round(q)} 公克`;
}

// ---------- 體態評分（WSAVA 9 分制）----------
export const BCS_DESC = {
  1: '非常瘦：肋骨、脊椎、骨盆從遠處就看得到，摸不到脂肪',
  2: '很瘦：肋骨很容易看到，腰線非常明顯，肚子明顯內縮',
  3: '偏瘦：肋骨很容易摸到、只有很薄的脂肪，腰線明顯',
  4: '略瘦：肋骨摸得到、脂肪很少，看得到腰線，肚子微微內縮',
  5: '理想：肋骨摸得到、有一層薄薄的脂肪，從上面看有腰線，肚子沒有下垂',
  6: '略胖：肋骨摸得到但脂肪稍多，腰線不太明顯（年長貓可接受）',
  7: '偏胖：肋骨不好摸到，腰線看不太出來，肚子圓、有脂肪墊',
  8: '肥胖：摸不到肋骨，沒有腰線，肚子明顯圓凸',
  9: '非常肥胖：厚厚的脂肪，臉、四肢、腰背都有脂肪堆積',
};

/** 首頁體重趨勢下面那句話 */
export function weightStatus(records) {
  const ws = sortedByTime(records.filter((r) => r.type === 'weight' && r.data && r.data.kg > 0));
  if (!ws.length) return { level: 'info', text: '還沒有體重紀錄，記一筆就會開始畫趨勢圖' };
  const withBcs = ws.filter((r) => r.data.bcs >= 1 && r.data.bcs <= 9);
  if (withBcs.length) {
    const r = withBcs[withBcs.length - 1];
    const b = r.data.bcs, kg = r.data.kg;
    if (b === 5) return { level: 'ok', text: `體態理想（${b}/9），持續加油！` };
    if (b === 4) return { level: 'ok', text: `體態接近理想（${b}/9），略偏瘦，持續觀察` };
    if (b === 6) return { level: 'warn', text: `體態略高於理想（${b}/9），年長貓可接受，可以和獸醫討論` };
    if (b >= 7) {
      // 每比 5 分多 1 分，體重約多 10～15%（WSAVA / Purina 體態評分系統）
      const hi = kg / (1 + 0.10 * (b - 5));
      const lo = kg / (1 + 0.15 * (b - 5));
      return { level: 'danger', text: `體態偏胖（${b}/9），估算理想體重約 ${lo.toFixed(1)}～${hi.toFixed(1)} 公斤，建議和獸醫討論減重計畫` };
    }
    return { level: 'danger', text: `體態偏瘦（${b}/9），建議請獸醫檢查` };
  }
  if (ws.length >= 2) {
    const a = ws[ws.length - 2].data.kg, c = ws[ws.length - 1].data.kg;
    const d = Math.round((c - a) * 100) / 100;
    const trend = d === 0 ? '和上次一樣' : d > 0 ? `比上次重 ${d} 公斤` : `比上次輕 ${-d} 公斤`;
    return { level: 'info', text: `${trend}。記體重時順便填體態評分，就能判斷是否理想` };
  }
  return { level: 'info', text: '記體重時順便填體態評分，就能判斷是否理想' };
}

/** 濾芯下次更換日：預設 1 個月後；設定裡有填天數就用天數 */
export function filterNextDate(date, s = DEFAULTS) {
  return s.filterDays > 0 ? addDays(date, s.filterDays) : addMonths(date, 1);
}
