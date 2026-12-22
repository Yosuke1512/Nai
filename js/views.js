// 地図・グラフ以外の画面部品（ヘッダー、KPI、一覧、詳細、ランキングなど）

import { SOURCES, TYPE_LABEL, TSUNAMI_LABEL } from './config.js';
import { prefs, store, conn, jma, ui } from './state.js';
import { $, esc, fmtDateTime, fmtDate, fmtClock, fmtElapsed, fmtMag, depthLabel, scaleInfo, badgeLabel, badgeStyle } from './utils.js';

export function renderConn() {
  const el = $('conn');
  el.dataset.state = conn.state;
  const text = {
    connecting: '接続中…',
    open: 'リアルタイム受信中',
    waiting: `再接続まで ${Math.max(0, Math.ceil((conn.nextAt - Date.now()) / 1000))}秒`,
  }[conn.state] || '切断';
  $('conn-text').textContent = text;
  const parts = [`受信 ${conn.msgCount}件`];
  if (conn.lastAt) parts.push(`最終受信 ${fmtClock(conn.lastAt)}`);
  if (conn.peers != null) parts.push(`P2P接続 ${conn.peers.toLocaleString()}台`);
  $('conn-meta').textContent = parts.join(' ・ ');
}

export function renderKpis(view) {
  ui.latestInView = view[0] || null;
  $('kpi-count').textContent = view.length.toLocaleString();
  $('kpi-count-sub').textContent = `うち震度3以上 ${view.filter(q => q.maxScale >= 30).length}回`;
  let mx = null, ms = null;
  for (const q of view) {
    if (q.mag != null && (!mx || q.mag > mx.mag)) mx = q;
    if (q.maxScale >= 10 && (!ms || q.maxScale > ms.maxScale)) ms = q;
  }
  $('kpi-mag').textContent = mx ? fmtMag(mx.mag) : '—';
  $('kpi-mag-sub').textContent = mx ? `${mx.name} ・ ${fmtDateTime(mx.time)}` : '';
  $('kpi-scale').innerHTML = ms ? `<span class="swatch" style="background:${scaleInfo(ms.maxScale).color}"></span>震度${esc(scaleInfo(ms.maxScale).label)}` : '—';
  $('kpi-scale-sub').textContent = ms ? `${ms.name || '震源調査中'} ・ ${fmtDateTime(ms.time)}` : '';
  $('kpi-elapsed-label').textContent = prefs.source === 'sandbox' ? '最新の配信から' : '最新の地震から';
  updateElapsed();

  const { activity } = ui;
  if (!activity.ok) {
    $('kpi-active').textContent = '—';
    $('kpi-active-sub').textContent = '判定には3日分以上の履歴が必要です';
  } else {
    const flagged = [...activity.map].filter(([, a]) => a.flagged).sort((a, b) => a[1].p - b[1].p);
    $('kpi-active').innerHTML = flagged.length ? `<span class="flag-icon" aria-hidden="true">▲</span>${flagged.length}地域` : 'なし';
    $('kpi-active-sub').textContent = flagged.length ? flagged.slice(0, 3).map(([n, a]) => `${n}（${a.k}回）`).join('、') : '平常時と比べて目立った増加はありません';
  }
}

// 1秒ごとに呼ばれる
export function updateElapsed() {
  const q = ui.latestInView;
  if (!q) {
    $('kpi-elapsed').textContent = '—';
    $('kpi-elapsed-sub').textContent = '';
    return;
  }
  const ref = prefs.source === 'sandbox' ? q.receivedAt : q.time;
  $('kpi-elapsed').textContent = fmtElapsed(Date.now() - ref);
  $('kpi-elapsed-sub').textContent = `${q.name || '震源調査中'} ${q.mag != null ? fmtMag(q.mag) : ''}`;
}

export function renderList(view) {
  const el = $('list');
  $('list-count').textContent = `${view.length.toLocaleString()}件`;
  if (!view.length) {
    el.innerHTML = `<p class="empty">${ui.loading ? '読み込み中…' : '条件に合う地震はありません'}</p>`;
    return;
  }
  const hadFocus = el.contains(document.activeElement) ? document.activeElement.dataset.key : null;
  const now = Date.now();
  el.innerHTML = view.slice(0, 600).map(q => {
    const provisional = q.latestType === 'ScalePrompt' || q.latestType === 'Destination' ? ` ・ ${TYPE_LABEL[q.latestType]}` : '';
    const cls = ['row', q.key === ui.selectedKey ? 'sel' : '', q.freshUntil > now ? 'fresh' : ''].join(' ');
    return `<button type="button" class="${cls}" data-key="${q.key}" aria-pressed="${q.key === ui.selectedKey}">
      <span class="badge" style="${badgeStyle(q.maxScale)}">${esc(badgeLabel(q))}</span>
      <span><span class="row-name">${esc(q.name || '震源は調査中')}</span><span class="row-sub">${fmtDateTime(q.time)} ・ ${depthLabel(q.depth)}${provisional}</span></span>
      <span class="row-mag">${q.mag != null ? fmtMag(q.mag) : '—'}</span>
    </button>`;
  }).join('');
  if (hadFocus) el.querySelector(`.row[data-key="${hadFocus}"]`)?.focus({ preventScroll: true });
}

// 選択した行が一覧の表示範囲に入るようにスクロールする
export function scrollListTo(key) {
  const list = $('list');
  const row = list.querySelector(`.row[data-key="${key}"]`);
  if (!row) return;
  if (row.offsetTop < list.scrollTop || row.offsetTop + row.offsetHeight > list.scrollTop + list.clientHeight) {
    list.scrollTop = row.offsetTop - list.clientHeight / 3;
  }
}

export function renderDetail() {
  const el = $('detail');
  const q = ui.selectedKey ? store.quakes.get(ui.selectedKey) : null;
  if (!q) {
    el.hidden = true;
    el.innerHTML = '';
    return;
  }
  el.hidden = false;
  const groups = new Map();
  for (const p of q.points) {
    if (!groups.has(p.scale)) groups.set(p.scale, []);
    groups.get(p.scale).push(p);
  }
  const groupHtml = [...groups].sort((a, b) => b[0] - a[0]).map(([s, ps]) => {
    const names = ps.slice(0, 40).map(p => esc(p.isArea ? p.addr : `${p.pref} ${p.addr}`)).join('、');
    const more = ps.length > 40 ? ` ほか${ps.length - 40}地点` : '';
    return `<div class="pt-group"><span class="badge sm" style="${badgeStyle(s)}">${esc(scaleInfo(s).label)}</span><span>${names}${more}</span></div>`;
  }).join('');
  const latlon = q.lat != null
    ? `<dt>震央</dt><dd>${q.lat >= 0 ? '北緯' : '南緯'}${Math.abs(q.lat).toFixed(1)}° ${q.lon >= 0 ? '東経' : '西経'}${Math.abs(q.lon).toFixed(1)}°</dd>`
    : '';
  el.innerHTML = `
    <div class="detail-head">
      <span class="badge lg" style="${badgeStyle(q.maxScale)}">${esc(badgeLabel(q))}</span>
      <div>
        <div class="detail-name">${esc(q.name || '震源は調査中')}</div>
        <div class="muted">${fmtDateTime(q.time, { year: true })} 発生</div>
      </div>
      <button type="button" class="icon-btn" id="detail-close" aria-label="選択を解除">✕</button>
    </div>
    <dl class="detail-grid">
      <dt>マグニチュード</dt><dd>${q.mag != null ? fmtMag(q.mag) : '不明'}</dd>
      <dt>深さ</dt><dd>${q.depth == null ? '不明' : q.depth === 0 ? 'ごく浅い' : q.depth + 'km'}</dd>
      <dt>最大震度</dt><dd>${q.maxScale >= 10 ? '震度' + esc(scaleInfo(q.maxScale).label) : '—'}</dd>
      <dt>国内の津波</dt><dd>${esc(TSUNAMI_LABEL[q.domesticTsunami] || q.domesticTsunami)}</dd>
      ${latlon}
      <dt>情報の種類</dt><dd>${esc(TYPE_LABEL[q.latestType] || q.latestType)}${q.correct && q.correct !== 'None' ? '（訂正あり）' : ''}</dd>
    </dl>
    ${q.comment ? `<p class="comment">${esc(q.comment)}</p>` : ''}
    ${groupHtml ? `<h3>各地の震度</h3>${groupHtml}` : ''}`;
}

export function renderRanking(view) {
  const counts = new Map();
  for (const q of view) if (q.name) counts.set(q.name, (counts.get(q.name) || 0) + 1);
  const top = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ja')).slice(0, 10);
  const max = top[0]?.[1] || 1;
  const { activity } = ui;
  $('rank').innerHTML = top.length
    ? top.map(([name, n]) => {
        const a = activity.map.get(name);
        const flag = a?.flagged
          ? `<span class="flag" title="直近24時間 ${a.k}回 / 平常時 1日あたり${a.lambda.toFixed(2)}回">活発</span>`
          : '<span></span>';
        return `<button type="button" class="rank-row${prefs.region === name ? ' active' : ''}" data-region="${esc(name)}" aria-pressed="${prefs.region === name}">
          <span class="rank-name">${esc(name)}</span>
          <span class="rank-bar"><span style="width:${(n / max) * 100}%"></span></span>
          <span class="rank-count">${n}</span>${flag}
        </button>`;
      }).join('')
    : '<p class="empty">データがありません</p>';
  $('rank-hint').textContent = activity.ok
    ? `地域名をクリックすると、その地域に絞り込めます。▲活発 = 直近24時間の回数が、読み込み済みの約${Math.floor(activity.baselineDays)}日分の平常ペースに比べて統計的に多い（ポアソン検定 p<0.01、3回以上）`
    : '地域名をクリックすると、その地域に絞り込めます。';
}

export function renderWindowChip() {
  const chip = $('window-chip');
  chip.hidden = !ui.windowSel;
  if (ui.windowSel) chip.textContent = `${ui.windowSel.label} に絞り込み中 ✕`;
}

let regionListSize = -1;
export function renderRegionList() {
  if (store.quakes.size === regionListSize) return;
  regionListSize = store.quakes.size;
  const counts = new Map();
  for (const q of store.quakes.values()) if (q.name) counts.set(q.name, (counts.get(q.name) || 0) + 1);
  $('region-list').innerHTML = [...counts].sort((a, b) => b[1] - a[1]).map(([n]) => `<option value="${esc(n)}">`).join('');
}

export function renderMore() {
  const btn = $('more-btn');
  const src = SOURCES[prefs.source];
  btn.hidden = !src.jma;
  btn.disabled = jma.busy || jma.exhausted || Date.now() < jma.cooldownUntil;
  btn.textContent = jma.busy ? '読み込み中…' : jma.exhausted ? 'これ以上ありません' : Date.now() < jma.cooldownUntil ? '少し待ってください' : 'さらに過去を読み込む';
  let oldest = Infinity;
  for (const q of store.quakes.values()) if (q.time < oldest) oldest = q.time;
  $('loaded-meta').textContent = store.quakes.size ? `読み込み済み ${store.quakes.size}件（${fmtDate(oldest)}以降）` : '';
}
