// P2P地震情報 API との通信（履歴の取得と WebSocket）

import { SOURCES, JMA_PAGE_SIZE, JMA_INITIAL_PAGES } from './config.js';
import { prefs, store, conn, jma, ui, scheduleRender } from './state.js';
import { ingestQuake } from './store.js';
import { toast, handleEEW, handleTsunami, notifyLiveQuake } from './alerts.js';

function handleMessage(m, live) {
  const id = m.id || m._id; // REST は id、WebSocket は _id
  if (id) {
    if (store.seen.has(id)) return;
    store.seen.add(id);
  }
  switch (m.code) {
    case 551: {
      const r = ingestQuake(m, live);
      if (r && live) {
        r.q.freshUntil = Date.now() + 10000;
        setTimeout(scheduleRender, 10500); // 一覧のハイライトを消す
        notifyLiveQuake(r);
      }
      scheduleRender();
      break;
    }
    case 552: handleTsunami(m, live); break;
    case 554: if (live) toast('緊急地震速報の発表を検出しました', 'serious'); break;
    case 555: conn.peers = (m.areas || []).reduce((a, x) => a + (x.peer || 0), 0); break;
    case 556: if (live) handleEEW(m); break;
    default: break; // 561 / 9611（地震感知情報）は今は使わない
  }
}

async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) {
    const err = new Error(`HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return res.json();
}

export async function loadInitial() {
  const gen = conn.gen;
  const src = SOURCES[prefs.source];
  ui.loading = true;
  scheduleRender();
  try {
    const [quakes, tsunami] = await Promise.all([
      fetchJson(`${src.history}?codes=551&limit=100`),
      fetchJson(`${src.history}?codes=552&limit=1`).catch(() => []),
    ]);
    if (gen !== conn.gen) return;
    quakes.forEach(m => handleMessage(m, false));
    tsunami.forEach(m => handleMessage(m, false));
    scheduleRender();
    if (src.jma) {
      for (let i = 0; i < JMA_INITIAL_PAGES; i++) {
        if (!(await loadMoreJma(gen))) break;
      }
    }
  } catch (e) {
    if (gen === conn.gen) toast(`履歴の取得に失敗しました（${e.message}）`, 'serious');
  } finally {
    if (gen === conn.gen) {
      ui.loading = false;
      scheduleRender();
    }
  }
}

export async function loadMoreJma(gen = conn.gen) {
  const src = SOURCES[prefs.source];
  if (!src.jma || jma.exhausted || jma.busy || Date.now() < jma.cooldownUntil) return false;
  jma.busy = true;
  scheduleRender();
  try {
    const data = await fetchJson(`${src.jma}?limit=${JMA_PAGE_SIZE}&offset=${jma.offset}&order=-1`);
    if (gen !== conn.gen) return false;
    data.forEach(m => handleMessage(m, false));
    jma.offset += data.length;
    if (data.length < JMA_PAGE_SIZE) jma.exhausted = true;
    return true;
  } catch (e) {
    if (gen !== conn.gen) return false;
    // 制限超過の 429 は CORS ヘッダーなしで返るため、ブラウザでは fetch の TypeError になる
    if (e.status === 429 || e instanceof TypeError) {
      jma.cooldownUntil = Date.now() + 60e3;
      setTimeout(scheduleRender, 60e3);
      toast('過去データを取得できませんでした。アクセス制限（1分あたり10回）にかかった可能性があります。1分ほど待ってから「さらに過去を読み込む」を押してください', 'serious');
    } else {
      toast(`過去データの取得に失敗しました（${e.message}）`, 'serious');
    }
    return false;
  } finally {
    jma.busy = false;
    scheduleRender();
  }
}

// 再接続時に、切断中に取りこぼした情報を補う
async function backfill() {
  const gen = conn.gen;
  try {
    const data = await fetchJson(`${SOURCES[prefs.source].history}?codes=551&limit=20`);
    if (gen === conn.gen) data.forEach(m => handleMessage(m, false));
  } catch { /* 次の再接続で再試行 */ }
}

export function connect() {
  clearTimeout(conn.timer);
  const gen = conn.gen;
  let ws;
  try {
    ws = new WebSocket(SOURCES[prefs.source].ws);
  } catch {
    scheduleReconnect();
    return;
  }
  conn.ws = ws;
  setConn('connecting');
  ws.onopen = () => {
    if (gen !== conn.gen) { ws.close(); return; }
    const reconnected = conn.opened;
    conn.opened = true;
    conn.retry = 0;
    setConn('open');
    if (reconnected) backfill();
  };
  ws.onmessage = ev => {
    if (gen !== conn.gen) return;
    let m;
    try { m = JSON.parse(ev.data); } catch { return; }
    conn.msgCount++;
    conn.lastAt = Date.now();
    handleMessage(m, true);
  };
  ws.onclose = () => {
    if (gen !== conn.gen) return;
    conn.ws = null;
    scheduleReconnect();
  };
}
function scheduleReconnect() {
  const delay = Math.min(30000, 1000 * 2 ** conn.retry) + Math.random() * 500;
  conn.retry++;
  if (conn.retry === 3) toast('リアルタイム配信に接続できません。同じIPからの同時接続は2つまでなので、ほかのタブや端末で開いていないか確認してください', 'serious');
  conn.nextAt = Date.now() + delay;
  setConn('waiting');
  conn.timer = setTimeout(connect, delay);
}
// 接続を切り、進行中の取得結果も捨てる（データ源の切り替え用）
export function disconnect() {
  conn.gen++;
  clearTimeout(conn.timer);
  if (conn.ws) {
    conn.ws.onclose = null;
    conn.ws.close();
  }
  conn.ws = null;
  conn.opened = false;
  conn.retry = 0;
}
function setConn(state) {
  conn.state = state;
  scheduleRender();
}
