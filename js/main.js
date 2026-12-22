// エントリーポイント: 描画のとりまとめ、画面操作の登録、起動

import { SOURCES } from './config.js';
import { prefs, store, conn, ui, T, loadPrefs, savePrefs, setRenderer, scheduleRender, resetJma } from './state.js';
import { $, scaleInfo } from './utils.js';
import { resetStore } from './store.js';
import { nowRef, computeActivity, baseFiltered, applyWindow } from './analysis.js';
import { loadInitial, loadMoreJma, connect, disconnect } from './api.js';
import { toast, ensureAudio, requestNotifyPermission } from './alerts.js';
import { initMap, renderMap, flyToQuake } from './map.js';
import { initCharts, applyChartTheme, renderTimeline, renderScatter, renderGR } from './charts.js';
import {
  renderConn, renderKpis, updateElapsed, renderList, renderDetail, renderRanking,
  renderWindowChip, renderRegionList, renderMore, scrollListTo,
} from './views.js';

function render() {
  ui.now = nowRef();
  ui.activity = computeActivity();
  const base = baseFiltered();
  const view = applyWindow(base);
  if (ui.selectedKey && !store.quakes.has(ui.selectedKey)) ui.selectedKey = null;
  renderKpis(view);
  renderMap(view);
  renderList(view);
  renderDetail();
  renderTimeline(base);
  renderRanking(view);
  renderScatter(view);
  renderGR(view);
  renderWindowChip();
  renderRegionList();
  renderMore();
  renderConn();
}

function select(key, { fly = false } = {}) {
  ui.selectedKey = key;
  const q = store.quakes.get(key);
  if (fly && q) flyToQuake(q);
  scheduleRender();
  requestAnimationFrame(() => scrollListTo(key));
}
function clearSelection() {
  ui.selectedKey = null;
  scheduleRender();
}

function switchSource(source) {
  prefs.source = source;
  savePrefs();
  disconnect();
  resetStore();
  resetJma();
  ui.selectedKey = null;
  ui.windowSel = null;
  conn.msgCount = 0;
  conn.lastAt = null;
  conn.peers = null;
  $('eew').hidden = true;
  $('tsunami').hidden = true;
  $('sandbox-note').hidden = source !== 'sandbox';
  loadInitial();
  connect();
}

async function toggleNotify() {
  if (prefs.notify) {
    prefs.notify = false;
    savePrefs();
    syncControls();
    return;
  }
  const granted = await requestNotifyPermission();
  prefs.notify = true;
  savePrefs();
  syncControls();
  toast(granted ? `震度${scaleInfo(prefs.notifyScale).label}以上で通知します` : 'デスクトップ通知が許可されていないため、画面内の表示と音だけで知らせます', granted ? 'good' : 'info');
}

// 設定値をフォーム部品に反映する
function syncControls() {
  document.querySelectorAll('#period button').forEach(b => b.setAttribute('aria-checked', String(b.dataset.v === prefs.period)));
  $('min-mag').value = prefs.minMag;
  $('min-mag-out').textContent = prefs.minMag > 0 ? `M${prefs.minMag.toFixed(1)}以上` : '指定なし';
  $('min-scale').value = String(prefs.minScale);
  $('region').value = prefs.region;
  $('foreign').checked = prefs.foreign;
  $('source').value = prefs.source;
  $('notify-scale').value = String(prefs.notifyScale);
  $('notify-btn').setAttribute('aria-pressed', String(prefs.notify));
  $('notify-btn').textContent = prefs.notify ? '通知オン' : '通知オフ';
  $('sandbox-note').hidden = prefs.source !== 'sandbox';
}

function readTokens() {
  const cs = getComputedStyle(document.documentElement);
  const g = n => cs.getPropertyValue(n).trim();
  Object.assign(T, {
    surface: g('--surface'), ink1: g('--ink-1'), ink2: g('--ink-2'), muted: g('--muted'),
    grid: g('--grid'), axis: g('--axis'), s1: g('--series-1'), s2: g('--series-2'), markerStroke: g('--marker-stroke'),
  });
}
function applyTheme() {
  const root = document.documentElement;
  if (prefs.theme === 'auto') delete root.dataset.theme;
  else root.dataset.theme = prefs.theme;
  $('theme-btn').textContent = `表示: ${{ auto: '自動', light: 'ライト', dark: 'ダーク' }[prefs.theme]}`;
  readTokens();
  applyChartTheme();
  scheduleRender();
}

function wire() {
  $('period').addEventListener('click', e => {
    const b = e.target.closest('button[data-v]');
    if (!b) return;
    prefs.period = b.dataset.v;
    ui.windowSel = null;
    savePrefs(); syncControls(); scheduleRender();
  });
  $('min-mag').addEventListener('input', e => {
    prefs.minMag = Number(e.target.value);
    savePrefs(); syncControls(); scheduleRender();
  });
  $('min-scale').addEventListener('change', e => {
    prefs.minScale = Number(e.target.value);
    savePrefs(); scheduleRender();
  });
  $('region').addEventListener('input', e => {
    prefs.region = e.target.value;
    savePrefs(); scheduleRender();
  });
  $('foreign').addEventListener('change', e => {
    prefs.foreign = e.target.checked;
    savePrefs(); scheduleRender();
  });
  $('window-chip').addEventListener('click', () => { ui.windowSel = null; scheduleRender(); });
  $('list').addEventListener('click', e => {
    const row = e.target.closest('.row');
    if (!row) return;
    if (row.dataset.key === ui.selectedKey) clearSelection();
    else select(row.dataset.key, { fly: true });
  });
  $('detail').addEventListener('click', e => { if (e.target.closest('#detail-close')) clearSelection(); });
  $('rank').addEventListener('click', e => {
    const row = e.target.closest('.rank-row');
    if (!row) return;
    prefs.region = prefs.region === row.dataset.region ? '' : row.dataset.region;
    savePrefs(); syncControls(); scheduleRender();
  });
  $('more-btn').addEventListener('click', () => loadMoreJma());
  $('source').addEventListener('change', e => switchSource(e.target.value));
  $('notify-btn').addEventListener('click', toggleNotify);
  $('notify-scale').addEventListener('change', e => { prefs.notifyScale = Number(e.target.value); savePrefs(); });
  $('theme-btn').addEventListener('click', () => {
    prefs.theme = { auto: 'light', light: 'dark', dark: 'auto' }[prefs.theme] || 'auto';
    savePrefs(); applyTheme();
  });
  document.querySelectorAll('.table-btn').forEach(b => b.addEventListener('click', () => {
    const on = $(b.dataset.card).classList.toggle('show-table');
    b.setAttribute('aria-pressed', String(on));
    b.textContent = on ? 'グラフ' : '表';
    scheduleRender();
  }));
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && ui.selectedKey) clearSelection(); });
  // 通知オンのまま再読み込みした場合、最初の操作で音を鳴らせるようにする
  document.addEventListener('pointerdown', () => { if (prefs.notify) ensureAudio(); }, { once: true });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);
}

// ===== 起動 =====
loadPrefs();
if (!SOURCES[prefs.source]) prefs.source = 'prod';
setRenderer(render);
applyTheme();
syncControls();
initMap($('map'), { onSelect: key => select(key) });
initCharts({ onSelect: key => select(key, { fly: true }) });
wire();
loadInitial();
connect();
setInterval(() => { updateElapsed(); renderConn(); }, 1000);
setInterval(scheduleRender, 60e3); // 期間の窓を時間とともに進める
