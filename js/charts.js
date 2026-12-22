// グラフ（Chart.js。CDN から読み込んだグローバルの Chart を使う）

import { ui, T, scheduleRender } from './state.js';
import { computeBins, computeGR } from './analysis.js';
import { $, esc, fmtDateTime, fmtMag, depthLabel, scaleInfo, withAlpha } from './utils.js';

const charts = {};
let binsCache = []; // ツールチップとクリック処理で参照する

export function applyChartTheme() {
  Chart.defaults.color = T.ink2;
  Chart.defaults.borderColor = T.grid;
}

export function initCharts({ onSelect }) {
  Chart.defaults.font.family = getComputedStyle(document.body).fontFamily;
  Chart.defaults.font.size = 12;
  const axis = extra => ({
    grid: { color: () => T.grid },
    border: { color: () => T.axis },
    ticks: { color: () => T.muted },
    ...extra,
  });
  const tooltip = { displayColors: false, padding: 10 };
  const pointer = (evt, els) => { evt.native.target.style.cursor = els.length ? 'pointer' : 'default'; };

  charts.timeline = new Chart($('timeline'), {
    type: 'bar',
    data: { labels: [], datasets: [{ label: '発生数', data: [], borderRadius: 4, borderSkipped: 'start', maxBarThickness: 24, categoryPercentage: 0.9, barPercentage: 0.9 }] },
    options: {
      maintainAspectRatio: false,
      animation: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { display: false },
        tooltip: {
          ...tooltip,
          callbacks: {
            title: items => binsCache[items[0].dataIndex]?.range ?? '',
            label: item => {
              const b = binsCache[item.dataIndex];
              return `${b.count}回${b.maxMag != null ? ` ・ 最大 M${b.maxMag.toFixed(1)}` : ''}`;
            },
          },
        },
      },
      scales: {
        x: axis({ grid: { display: false }, ticks: { color: () => T.muted, maxRotation: 0, autoSkip: true, autoSkipPadding: 12 } }),
        y: axis({ beginAtZero: true, ticks: { color: () => T.muted, precision: 0 }, border: { display: false } }),
      },
      onHover: pointer,
      onClick: (_evt, els) => {
        if (!els.length) return;
        const b = binsCache[els[0].index];
        if (!b || !b.count) return;
        ui.windowSel = ui.windowSel && ui.windowSel.from === b.from ? null : { from: b.from, to: b.to, label: b.range };
        scheduleRender();
      },
    },
  });

  charts.scatter = new Chart($('scatter'), {
    type: 'scatter',
    data: {
      datasets: [
        { label: '地震', data: [], pointRadius: 4, pointHoverRadius: 6, borderWidth: 1 },
        { label: '選択中の地震', data: [], pointRadius: 7, pointHoverRadius: 8, borderWidth: 2 },
      ],
    },
    options: {
      maintainAspectRatio: false,
      animation: false,
      interaction: { mode: 'nearest', intersect: false },
      plugins: {
        legend: { display: false, labels: { usePointStyle: true, boxWidth: 8, color: () => T.ink2 } },
        tooltip: {
          ...tooltip,
          callbacks: {
            title: items => items[0].raw.q.name,
            label: item => {
              const q = item.raw.q;
              return [`${fmtDateTime(q.time)} ・ ${fmtMag(q.mag)} ・ ${depthLabel(q.depth)}`, q.maxScale >= 10 ? `最大震度${scaleInfo(q.maxScale).label}` : ''].filter(Boolean);
            },
          },
        },
      },
      scales: {
        x: axis({ title: { display: true, text: 'マグニチュード', color: () => T.muted } }),
        y: axis({ reverse: true, beginAtZero: true, title: { display: true, text: '深さ（km）', color: () => T.muted } }),
      },
      onHover: pointer,
      onClick: (_evt, els) => {
        if (!els.length) return;
        const p = els[0];
        const q = charts.scatter.data.datasets[p.datasetIndex].data[p.index]?.q;
        if (q) onSelect(q.key);
      },
    },
  });

  charts.gr = new Chart($('gr'), {
    type: 'scatter',
    data: {
      datasets: [
        { label: '観測（累積回数）', data: [], pointRadius: 4, pointHoverRadius: 6, borderWidth: 1 },
        { label: '近似直線（Mc以上）', data: [], showLine: true, pointStyle: 'line', pointRadius: 0, pointHoverRadius: 0, borderWidth: 2, fill: false },
      ],
    },
    options: {
      maintainAspectRatio: false,
      animation: false,
      interaction: { mode: 'nearest', intersect: false, axis: 'x' },
      plugins: {
        legend: { display: false, labels: { usePointStyle: true, boxWidth: 8, color: () => T.ink2 } },
        tooltip: {
          ...tooltip,
          filter: item => item.datasetIndex === 0,
          callbacks: {
            title: () => '',
            label: item => `M${item.raw.x.toFixed(1)}以上: ${item.raw.y}回`,
          },
        },
      },
      scales: {
        x: axis({ title: { display: true, text: 'マグニチュード', color: () => T.muted } }),
        y: axis({
          type: 'logarithmic',
          title: { display: true, text: '累積回数 N(≥M)', color: () => T.muted },
          ticks: {
            color: () => T.muted,
            callback: v => {
              const l = Math.log10(v);
              return Math.abs(l - Math.round(l)) < 1e-9 ? Number(v).toLocaleString() : '';
            },
          },
        }),
      },
    },
  });
}

function setEmpty(cardId, empty) {
  const ov = $(cardId).querySelector('.chart-empty');
  if (ov) ov.hidden = !empty;
}
// 「表」表示に切り替えているカードだけ、表を作り直す
function fillTable(cardId, head, rows) {
  const card = $(cardId);
  if (!card.classList.contains('show-table')) return;
  card.querySelector('.table-box').innerHTML = rows.length
    ? `<table><thead><tr>${head.map((h, i) => `<th class="${i ? 'num' : ''}">${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map((c, i) => `<td class="${i ? 'num' : ''}">${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`
    : '<p class="empty">データがありません</p>';
}

export function renderTimeline(base) {
  const { bins, unit } = computeBins(base);
  binsCache = bins;
  if (ui.windowSel && !bins.some(b => b.from === ui.windowSel.from)) ui.windowSel = null;
  const c = charts.timeline;
  c.data.labels = bins.map(b => b.label);
  const ds = c.data.datasets[0];
  ds.data = bins.map(b => b.count);
  ds.backgroundColor = bins.map(b => (ui.windowSel && b.from !== ui.windowSel.from ? withAlpha(T.s1, 0.3) : T.s1));
  ds.hoverBackgroundColor = ds.backgroundColor;
  c.update('none');
  $('timeline-sub').textContent = unit ? `${unit}ごと` : '';
  setEmpty('card-timeline', !base.length);
  fillTable('card-timeline', ['期間', '回数', '最大M'], bins.filter(b => b.count).reverse().map(b => [b.range, b.count, b.maxMag != null ? b.maxMag.toFixed(1) : '—']));
}

export function renderScatter(view) {
  const c = charts.scatter;
  const pts = view.filter(q => q.mag != null && q.depth != null);
  const toPoint = q => ({ x: q.mag, y: q.depth, q });
  const [main, sel] = c.data.datasets;
  main.data = pts.filter(q => q.key !== ui.selectedKey).map(toPoint);
  sel.data = pts.filter(q => q.key === ui.selectedKey).map(toPoint);
  main.backgroundColor = withAlpha(T.s1, 0.7);
  main.borderColor = T.surface;
  sel.backgroundColor = T.s2;
  sel.borderColor = T.surface;
  c.options.plugins.legend.display = sel.data.length > 0;
  c.update('none');
  setEmpty('card-scatter', !pts.length);
}

export function renderGR(view) {
  const r = computeGR(view);
  const c = charts.gr;
  const [obs, fit] = c.data.datasets;
  obs.data = r.points;
  fit.data = r.fit || [];
  obs.backgroundColor = T.s1;
  obs.borderColor = T.surface;
  fit.borderColor = T.s2;
  c.options.plugins.legend.display = !!r.fit;
  c.update('none');
  setEmpty('card-gr', !r.points.length);
  $('gr-stat').innerHTML = r.b != null
    ? `<span><b>b値</b>${r.b.toFixed(2)} ± ${r.sigma.toFixed(2)}</span><span><b>Mc</b>${r.mc.toFixed(1)}</span><span><b>推定に使った件数</b>${r.nc}</span>`
    : `<span class="muted">${r.n < 10 ? 'データが少ないため推定できません' : `Mc（${r.mc.toFixed(1)}）以上が${r.nc}件しかないため、b値を推定できません（30件以上必要）`}</span>`;
  fillTable('card-gr', ['マグニチュード', '累積回数 N(≥M)'], r.points.map(p => [`M${p.x.toFixed(1)}以上`, p.y]));
}
