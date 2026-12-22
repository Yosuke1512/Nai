// 絞り込みと解析（DOM には触らない）

import { DAY, HOUR, JST_OFFSET } from './config.js';
import { prefs, store, ui } from './state.js';
import { jst, fmtDate, fmtDateTime } from './utils.js';

// 期間の基準時刻。サンドボックスは過去データの再配信なので、最後に配信された地震の時刻を「現在」とみなす
export function nowRef() {
  if (prefs.source !== 'sandbox') return Date.now();
  let t = -Infinity;
  for (const q of store.quakes.values()) if (q.time > t) t = q.time;
  return Number.isFinite(t) ? t + 60e3 : Date.now();
}
function periodFrom() {
  switch (prefs.period) {
    case '24h': return ui.now - DAY;
    case '7d': return ui.now - 7 * DAY;
    case '30d': return ui.now - 30 * DAY;
    default: return -Infinity;
  }
}
// 期間・規模・震度・地域・遠地の絞り込み（新しい順）
export function baseFiltered() {
  const from = periodFrom();
  const region = prefs.region.trim();
  const out = [];
  for (const q of store.quakes.values()) {
    if (q.time == null || q.time < from) continue;
    if (!prefs.foreign && q.foreign) continue;
    if (prefs.minMag > 0 && !(q.mag != null && q.mag >= prefs.minMag)) continue;
    if (prefs.minScale > 0 && !(q.maxScale >= prefs.minScale)) continue;
    if (region && !q.name.includes(region)) continue;
    out.push(q);
  }
  out.sort((a, b) => b.time - a.time || b.receivedAt - a.receivedAt);
  return out;
}
export const applyWindow = list => (ui.windowSel ? list.filter(q => q.time >= ui.windowSel.from && q.time < ui.windowSel.to) : list);

// P(X >= k), X ~ Poisson(lambda)
function poissonTail(k, lambda) {
  let term = Math.exp(-lambda);
  let cdf = 0;
  for (let i = 0; i < k; i++) {
    cdf += term;
    term *= lambda / (i + 1);
  }
  return Math.max(0, 1 - cdf);
}
// 地域ごとに「直近24時間の回数」が平常時のペースから見て多すぎないかを判定する
export function computeActivity() {
  const domestic = [];
  let oldest = Infinity;
  for (const q of store.quakes.values()) {
    if (q.foreign || !q.name || q.time == null) continue;
    domestic.push(q);
    if (q.time < oldest) oldest = q.time;
  }
  const baselineDays = (ui.now - DAY - oldest) / DAY;
  if (!domestic.length || baselineDays < 3) return { ok: false, baselineDays, map: new Map() };
  const recent = new Map();
  const base = new Map();
  for (const q of domestic) {
    const m = q.time >= ui.now - DAY ? recent : base;
    m.set(q.name, (m.get(q.name) || 0) + 1);
  }
  const res = new Map();
  for (const [name, k] of recent) {
    const lambda = Math.max((base.get(name) || 0) / baselineDays, 0.05);
    const p = poissonTail(k, lambda);
    res.set(name, { k, lambda, p, flagged: k >= 3 && p < 0.01 });
  }
  return { ok: true, baselineDays, map: res };
}

// グーテンベルク・リヒター則: log10 N(>=M) = a - bM
// Mc は最大曲率法 + 0.2、b値は Aki-Utsu の最尤推定、誤差は Shi & Bolt (1982)
export function computeGR(view) {
  const mags = view.filter(q => !q.foreign && q.mag != null).map(q => Math.round(q.mag * 10) / 10);
  const n = mags.length;
  if (n < 10) return { n, points: [] };
  const freq = new Map();
  for (const m of mags) freq.set(m, (freq.get(m) || 0) + 1);
  const ms = [...freq.keys()].sort((a, b) => a - b);
  const points = [];
  let cum = 0;
  for (let i = ms.length - 1; i >= 0; i--) {
    cum += freq.get(ms[i]);
    points.push({ x: ms[i], y: cum });
  }
  points.reverse();
  let mode = ms[0];
  for (const m of ms) if (freq.get(m) > freq.get(mode)) mode = m;
  const mc = Math.round((mode + 0.2) * 10) / 10;
  const above = mags.filter(m => m >= mc - 1e-9);
  const nc = above.length;
  if (nc < 30) return { n, points, mc, nc, b: null };
  const mean = above.reduce((a, m) => a + m, 0) / nc;
  const b = Math.LOG10E / (mean - (mc - 0.05));
  const sigma = 2.3 * b * b * Math.sqrt(above.reduce((a, m) => a + (m - mean) ** 2, 0) / (nc * (nc - 1)));
  const a = Math.log10(nc) + b * mc;
  const maxM = ms[ms.length - 1];
  return { n, points, mc, nc, b, sigma, fit: [{ x: mc, y: 10 ** (a - b * mc) }, { x: maxM, y: 10 ** (a - b * maxM) }] };
}

function binLabel(t, size) {
  const p = jst(t);
  if (size === HOUR) return `${p.h}時`;
  if (size < DAY) return `${p.mo}/${p.d} ${p.h}時`;
  if (size === DAY) return `${p.mo}/${p.d}`;
  return `${p.mo}/${p.d}〜`;
}
function binRange(t, size) {
  if (size < DAY) return `${fmtDateTime(t)}〜${fmtDateTime(t + size).split(' ')[1]}`;
  const p = jst(t);
  if (size === DAY) return `${p.y}/${p.mo}/${p.d}`;
  return `${p.y}/${p.mo}/${p.d}〜${fmtDate(t + size - 1)}`;
}
// 発生数の推移グラフ用に、期間を時間の区切りで集計する
export function computeBins(base) {
  let size, from, to = ui.now + 1, unit;
  switch (prefs.period) {
    case '24h': size = HOUR; from = ui.now - DAY; unit = '1時間'; break;
    case '7d': size = 6 * HOUR; from = ui.now - 7 * DAY; unit = '6時間'; break;
    case '30d': size = DAY; from = ui.now - 30 * DAY; unit = '1日'; break;
    default: {
      if (!base.length) return { bins: [], unit: '' };
      from = base[base.length - 1].time;
      to = base[0].time + 1;
      size = (to - from) / DAY > 180 ? 7 * DAY : DAY;
      unit = size === DAY ? '1日' : '1週間';
    }
  }
  const start = Math.floor((from + JST_OFFSET) / size) * size - JST_OFFSET; // 日本時間の区切りに揃える
  const n = Math.max(1, Math.ceil((to - start) / size));
  const bins = [];
  for (let i = 0; i < n; i++) {
    const f = start + i * size;
    bins.push({ from: f, to: f + size, count: 0, maxMag: null, label: binLabel(f, size), range: binRange(f, size) });
  }
  for (const q of base) {
    const i = Math.floor((q.time - start) / size);
    if (i < 0 || i >= n) continue;
    const b = bins[i];
    b.count++;
    if (q.mag != null && (b.maxMag == null || q.mag > b.maxMag)) b.maxMag = q.mag;
  }
  return { bins, unit };
}
