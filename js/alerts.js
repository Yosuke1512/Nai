// トースト・警報バナー・デスクトップ通知・通知音

import { HOUR, TYPE_LABEL, TSUNAMI_GRADE } from './config.js';
import { prefs, ui } from './state.js';
import { $, esc, parseJst, fmtClock, fmtDateTime, fmtMag, scaleInfo } from './utils.js';

const ICON = { info: 'ℹ', good: '✓', serious: '▲', critical: '⚠' };
let eewTimer = null;
let audioCtx = null;

export function toast(text, level = 'info') {
  const box = $('toasts');
  const el = document.createElement('div');
  el.className = `toast ${level}`;
  el.innerHTML = `<span aria-hidden="true">${ICON[level]}</span><span>${esc(text)}</span>`;
  box.prepend(el);
  while (box.children.length > 4) box.lastChild.remove();
  setTimeout(() => {
    el.classList.add('out');
    setTimeout(() => el.remove(), 300);
  }, 7000);
}

function scaleRange(from, to) {
  const f = Math.trunc(from), t = Math.trunc(to);
  if (f < 0) return '不明';
  if (t === 99) return `震度${scaleInfo(f).label}以上`;
  if (f === t) return `震度${scaleInfo(f).label}`;
  return `震度${scaleInfo(f).label}〜${scaleInfo(t).label}`;
}

// 緊急地震速報（コード556）
export function handleEEW(m) {
  const el = $('eew');
  clearTimeout(eewTimer);
  el.hidden = false;
  if (m.cancelled) {
    el.innerHTML = `<span class="banner-icon" aria-hidden="true">⚠</span><div><div class="banner-title">緊急地震速報（警報）は取り消されました</div></div>`;
    eewTimer = setTimeout(() => { el.hidden = true; }, 15000);
    return;
  }
  const e = m.earthquake || {};
  const h = e.hypocenter || {};
  const areas = (m.areas || []).slice(0, 30).map(a => `<li>${esc(a.pref)} ${esc(a.name)}：${scaleRange(a.scaleFrom, a.scaleTo)}${a.kindCode === '11' ? '（すでに主要動到達と推測）' : ''}</li>`).join('');
  const origin = parseJst(e.originTime);
  el.innerHTML = `
    <span class="banner-icon" aria-hidden="true">⚠</span>
    <div>
      <div class="banner-title">緊急地震速報（警報）${m.test ? '［テスト］' : ''} 第${esc(m.issue?.serial || '?')}報</div>
      <div class="banner-body">
        ${esc(h.name || '震源不明')} ・ ${h.magnitude >= 0 ? 'M' + Number(h.magnitude).toFixed(1) : 'M不明'} ・ ${h.depth >= 0 ? '深さ' + Math.trunc(h.depth) + 'km' : '深さ不明'}${origin ? ` ・ ${fmtClock(origin)} 発生` : ''}
        ${areas ? `<ul>${areas}</ul>` : ''}
        <div class="muted">P2P地震情報経由の参考情報です（無保証）</div>
      </div>
    </div>`;
  eewTimer = setTimeout(() => { el.hidden = true; }, 3 * 60e3);
  if (prefs.notify) {
    desktopNotify('緊急地震速報（警報）', `${h.name || '震源不明'} で地震`);
    beep();
  }
}

// 津波予報（コード552）
export function handleTsunami(m, live) {
  const el = $('tsunami');
  const issued = parseJst(m.issue?.time);
  if (!live && issued && ui.now - issued > 12 * HOUR) return; // 古い予報は表示しない
  if (m.cancelled) {
    el.hidden = true;
    if (live) toast('津波予報は解除されました', 'good');
    return;
  }
  const areas = (m.areas || []).slice().sort((a, b) => (TSUNAMI_GRADE[a.grade]?.order ?? 9) - (TSUNAMI_GRADE[b.grade]?.order ?? 9));
  const severe = areas.some(a => a.grade === 'MajorWarning' || a.grade === 'Warning');
  el.className = `banner ${severe ? 'critical' : 'serious'}`;
  const items = areas.map(a => {
    const extra = [a.maxHeight?.description, a.immediate ? 'ただちに来襲' : '', a.firstHeight?.condition, a.firstHeight?.arrivalTime ? `第1波 ${fmtClock(parseJst(a.firstHeight.arrivalTime)).slice(0, 5)}` : '']
      .filter(Boolean).join(' ・ ');
    return `<li><b>${esc(TSUNAMI_GRADE[a.grade]?.label || a.grade)}</b> ${esc(a.name)}${extra ? `（${esc(extra)}）` : ''}</li>`;
  }).join('');
  el.innerHTML = `
    <span class="banner-icon" aria-hidden="true">${severe ? '⚠' : '▲'}</span>
    <div>
      <div class="banner-title">津波予報が発表されています${issued ? `（${fmtDateTime(issued)} 発表）` : ''}</div>
      <div class="banner-body"><ul>${items}</ul></div>
    </div>`;
  el.hidden = false;
  if (live) {
    toast('津波予報が発表されました', severe ? 'critical' : 'serious');
    if (prefs.notify) { desktopNotify('津波予報', areas.map(a => a.name).slice(0, 5).join('、')); beep(); }
  }
}

// リアルタイムで届いた地震情報を知らせる
export function notifyLiveQuake({ q, isNew, prevScale }) {
  const level = q.maxScale >= 45 ? 'critical' : q.maxScale >= 30 ? 'serious' : 'info';
  const scaleText = q.maxScale >= 10 ? `最大震度${scaleInfo(q.maxScale).label}` : '';
  const head = isNew ? '地震情報' : `続報（${TYPE_LABEL[q.latestType] || ''}）`;
  toast(`${head}: ${q.name || '震源は調査中'} ${q.mag != null ? fmtMag(q.mag) : ''} ${scaleText}`, level);
  if (prefs.notify && q.maxScale >= prefs.notifyScale && q.maxScale > Math.max(prevScale, q.notifiedScale)) {
    q.notifiedScale = q.maxScale;
    desktopNotify(`震度${scaleInfo(q.maxScale).label}　${q.name || '震源調査中'}`, `${fmtDateTime(q.time)} 発生 ${q.mag != null ? fmtMag(q.mag) : ''}`);
    beep();
  }
}

export function desktopNotify(title, body) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  try { new Notification(title, { body }); } catch { /* 通知できない環境 */ }
}
export function ensureAudio() {
  try {
    audioCtx ??= new (window.AudioContext || window.webkitAudioContext)();
    audioCtx.resume();
  } catch { /* 音なしで続行 */ }
}
function beep() {
  if (!audioCtx) return;
  const t = audioCtx.currentTime;
  const o = audioCtx.createOscillator();
  const g = audioCtx.createGain();
  o.frequency.value = 880;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.2, t + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
  o.connect(g).connect(audioCtx.destination);
  o.start(t);
  o.stop(t + 0.65);
}
// クリック操作の中で呼ぶ（音の再生とデスクトップ通知の許可を得る）。許可されたら true
export async function requestNotifyPermission() {
  ensureAudio();
  if ('Notification' in window && Notification.permission === 'default') {
    try { await Notification.requestPermission(); } catch { /* 許可なしで続行 */ }
  }
  return 'Notification' in window && Notification.permission === 'granted';
}
