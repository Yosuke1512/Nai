// 地震情報（コード551）の取り込み

import { store } from './state.js';
import { parseJst } from './utils.js';

export function resetStore() {
  store.quakes.clear();
  store.byTime.clear();
  store.seen.clear();
  store.seq = 0;
}

// 同じ地震について、震度速報 → 震源情報 → 各地の震度と複数の電文が届くので、
// 発生時刻（と震源名）で1件にまとめる。
export function ingestQuake(msg, live) {
  const eq = msg.earthquake;
  if (!eq || !eq.time) return null;
  const hypo = eq.hypocenter || {};
  const name = hypo.name || '';
  const hasHypo = hypo.latitude > -200 && hypo.longitude > -200;
  const issueTime = msg.issue?.time || '';
  const type = msg.issue?.type || 'Other';

  const sameTime = store.byTime.get(eq.time) || [];
  let q = sameTime.find(c => !c.name || !name || c.name === name);
  const isNew = !q;
  if (!q) {
    q = {
      key: `q${++store.seq}`, timeStr: eq.time, time: parseJst(eq.time),
      name: '', lat: null, lon: null, depth: null, mag: null, maxScale: -1,
      domesticTsunami: 'Unknown', foreignTsunami: 'Unknown',
      latestType: type, correct: 'None', issueTime: '', points: [], pointsType: null, comment: '',
      foreign: false, receivedAt: parseJst(msg.time) ?? Date.now(), live: false, freshUntil: 0, notifiedScale: 0,
    };
    store.quakes.set(q.key, q);
    sameTime.push(q);
    store.byTime.set(eq.time, sameTime);
  }
  const prevScale = q.maxScale;
  const newer = issueTime >= q.issueTime; // 発表時刻が新しい電文の内容を優先

  if (type === 'Foreign') q.foreign = true;
  if (name && (!q.name || newer)) q.name = name;
  if (hasHypo && (q.lat == null || newer)) {
    q.lat = hypo.latitude;
    q.lon = hypo.longitude;
    q.depth = hypo.depth >= 0 ? hypo.depth : q.depth;
    q.mag = hypo.magnitude >= 0 ? hypo.magnitude : q.mag;
  }
  if (eq.maxScale >= 10 && (q.maxScale < 10 || newer)) q.maxScale = eq.maxScale;
  const pts = Array.isArray(msg.points) ? msg.points : [];
  if (pts.length && (newer || !q.points.length) && !(type === 'ScalePrompt' && q.pointsType === 'DetailScale')) {
    q.points = pts;
    q.pointsType = type;
  }
  if (eq.domesticTsunami && eq.domesticTsunami !== 'Unknown' && (newer || q.domesticTsunami === 'Unknown')) q.domesticTsunami = eq.domesticTsunami;
  if (eq.foreignTsunami && eq.foreignTsunami !== 'Unknown' && (newer || q.foreignTsunami === 'Unknown')) q.foreignTsunami = eq.foreignTsunami;
  const comment = msg.comments?.freeFormComment;
  if (comment && (newer || !q.comment)) q.comment = comment;
  if (newer) {
    q.issueTime = issueTime;
    q.latestType = type;
    q.correct = msg.issue?.correct || 'None';
  }
  const recv = parseJst(msg.time);
  if (recv != null && recv < q.receivedAt) q.receivedAt = recv;
  if (live) q.live = true;
  return { q, isNew, prevScale };
}
