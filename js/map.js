// 震源の地図（Leaflet。CDN から読み込んだグローバルの L を使う）

import { DAY, HOUR, LEGEND_SCALES } from './config.js';
import { ui, T } from './state.js';
import { esc, fmtDateTime, fmtMag, scaleInfo, badgeStyle } from './utils.js';

let map;
let markerLayer;
let onSelect = () => {};

export function initMap(el, options) {
  onSelect = options.onSelect;
  map = L.map(el, { preferCanvas: true, worldCopyJump: true, minZoom: 2 })
    .setView([36.5, 137.5], window.innerWidth < 600 ? 4 : 5);
  L.tileLayer('https://cyberjapandata.gsi.go.jp/xyz/pale/{z}/{x}/{y}.png', {
    maxZoom: 18,
    attribution: '<a href="https://maps.gsi.go.jp/development/ichiran.html" target="_blank" rel="noopener">地理院タイル</a>',
  }).addTo(map);
  markerLayer = L.layerGroup().addTo(map);

  const legend = L.control({ position: 'topleft' }); // 地震の少ない大陸側に置く
  legend.onAdd = () => {
    const div = L.DomUtil.create('div', 'map-legend');
    div.innerHTML = `<div>最大震度（色）</div><div class="scale-row">${LEGEND_SCALES.map(s => `<span style="${badgeStyle(s)}">${scaleInfo(s).label}</span>`).join('')}</div><div>円の大きさ = マグニチュード</div>`;
    return div;
  };
  legend.addTo(map);
}

const markerRadius = m => (m == null ? 5 : Math.min(26, Math.max(4, 3 + 0.4 * m * m)));
function quakeTooltip(q) {
  return `<b>${esc(q.name || '震源調査中')}</b><br>${fmtDateTime(q.time)} ・ ${fmtMag(q.mag)} ・ ${q.maxScale >= 10 ? '最大震度' + esc(scaleInfo(q.maxScale).label) : '震度なし'}`;
}

export function renderMap(view) {
  markerLayer.clearLayers();
  const pts = view.filter(q => q.lat != null).sort((a, b) => a.time - b.time); // 新しいものを上に描く
  let selMarker = null;
  for (const q of pts) {
    const age = ui.now - q.time;
    const sel = q.key === ui.selectedKey;
    const mk = L.circleMarker([q.lat, q.lon], {
      radius: markerRadius(q.mag),
      color: sel ? T.ink1 : T.markerStroke,
      weight: sel ? 3 : 1,
      fillColor: scaleInfo(q.maxScale).color,
      fillOpacity: age < HOUR ? 0.95 : age < DAY ? 0.8 : 0.5,
    });
    mk.bindTooltip(quakeTooltip(q), { direction: 'top', offset: [0, -4] });
    mk.on('click', () => onSelect(q.key));
    mk.addTo(markerLayer);
    if (sel) selMarker = mk;
  }
  const newest = pts[pts.length - 1];
  if (newest && ui.now - newest.time < 3 * HOUR) {
    const size = markerRadius(newest.mag) * 2 + 24;
    L.marker([newest.lat, newest.lon], {
      interactive: false, keyboard: false,
      icon: L.divIcon({ className: 'pulse-icon', html: '<span class="pulse"></span>', iconSize: [size, size] }),
    }).addTo(markerLayer);
  }
  selMarker?.bringToFront();
}

export function flyToQuake(q) {
  if (q.lat != null) map.flyTo([q.lat, q.lon], Math.max(map.getZoom(), 6), { duration: 0.6 });
}
