// 日時の変換・書式と、表示用の小さな関数

import { JST_OFFSET, SCALE, SCALE_UNKNOWN } from './config.js';

export const $ = id => document.getElementById(id);
export const pad = n => String(n).padStart(2, '0');
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// "2026/12/22 21:01:00.123"（日本時間）→ ミリ秒
export function parseJst(s) {
  const m = /^(\d{4})\/(\d{2})\/(\d{2}) (\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?/.exec(s || '');
  if (!m) return null;
  const ms = m[7] ? Number(m[7].padEnd(3, '0').slice(0, 3)) : 0;
  return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6], ms) - JST_OFFSET;
}
export function jst(t) {
  const d = new Date(t + JST_OFFSET);
  return { y: d.getUTCFullYear(), mo: d.getUTCMonth() + 1, d: d.getUTCDate(), h: d.getUTCHours(), mi: d.getUTCMinutes(), s: d.getUTCSeconds() };
}
export function fmtDateTime(t, { year = false } = {}) {
  const p = jst(t);
  return `${year ? p.y + '/' : ''}${p.mo}/${p.d} ${pad(p.h)}:${pad(p.mi)}`;
}
export const fmtDate = t => { const p = jst(t); return `${p.mo}/${p.d}`; };
export const fmtClock = t => { const p = jst(t); return `${pad(p.h)}:${pad(p.mi)}:${pad(p.s)}`; };
export function fmtElapsed(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 60) return `${s}秒`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}分${pad(s % 60)}秒`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h}時間${pad(m % 60)}分`;
  return `${Math.floor(h / 24)}日${h % 24}時間`;
}
export const fmtMag = m => (m == null ? 'M不明' : `M${m.toFixed(1)}`);
export const depthLabel = d => (d == null ? '深さ不明' : d === 0 ? 'ごく浅い' : `深さ${d}km`);

export const scaleInfo = s => SCALE[s] || SCALE_UNKNOWN;
export function badgeLabel(q) {
  if (q.maxScale >= 10) return scaleInfo(q.maxScale).label;
  return q.foreign ? '遠地' : '−';
}
function luminance(hex) {
  const v = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
}
// 背景色に対してコントラストが高いほうの文字色
function inkOn(hex) {
  const L = luminance(hex);
  return (1.05 / (L + 0.05)) >= ((L + 0.05) / 0.0548) ? '#ffffff' : '#0b0b0b';
}
export function badgeStyle(scale) {
  const c = scaleInfo(scale).color;
  return `background:${c};color:${inkOn(c)}`;
}
export function withAlpha(hex, a) {
  const h = hex.trim();
  if (!/^#[0-9a-f]{6}$/i.test(h)) return h;
  const [r, g, b] = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  return `rgba(${r},${g},${b},${a})`;
}
