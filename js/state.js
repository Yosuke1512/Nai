// アプリ全体で共有する状態と、再描画の予約

import { JMA_INITIAL_OFFSET, PREFS_KEY } from './config.js';

// 画面の設定（localStorage に保存する）
export const prefs = {
  period: '7d', minMag: 0, minScale: 0, region: '', foreign: true,
  source: 'prod', notify: false, notifyScale: 30, theme: 'auto',
};

// 受信した地震情報
export const store = { quakes: new Map(), byTime: new Map(), seen: new Set(), seq: 0 };

// WebSocket の接続状態
export const conn = { ws: null, gen: 0, retry: 0, timer: null, opened: false, state: 'connecting', nextAt: 0, msgCount: 0, lastAt: null, peers: null };

// 過去データ（/jma/quake）のページング
export const jma = {};
export function resetJma() {
  Object.assign(jma, { offset: JMA_INITIAL_OFFSET, exhausted: false, busy: false, cooldownUntil: 0 });
}
resetJma();

// 画面の一時的な状態
export const ui = {
  selectedKey: null,
  windowSel: null, // 推移グラフで選んだ時間帯 {from, to, label}
  loading: false,
  now: Date.now(), // 描画時点の基準時刻
  activity: { ok: false, map: new Map() },
  latestInView: null,
};

// 現在のテーマの色（CSS 変数から読み込む）
export const T = {};

export function loadPrefs() {
  try { Object.assign(prefs, JSON.parse(localStorage.getItem(PREFS_KEY) || '{}')); } catch { /* 保存なしで動かす */ }
}
export function savePrefs() {
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch { /* 保存できなくても動作は続ける */ }
}

let renderer = () => {};
let renderQueued = false;
export function setRenderer(fn) {
  renderer = fn;
}
// 状態が変わったら呼ぶ。次のフレームで1回だけ描画する
export function scheduleRender() {
  if (renderQueued) return;
  renderQueued = true;
  requestAnimationFrame(() => {
    renderQueued = false;
    renderer();
  });
}
