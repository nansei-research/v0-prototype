// map.js: MapLibre helpers for the Nansei farmer prototype (contract section 5).
// Expects global `maplibregl` (4.7.1). Turf is not required here.

const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
const ATTRIB = '© Esri, Maxar, Earthstar';   // imagery credit; keep all three providers
const GLYPHS = 'https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf';
const FONT = ['Noto Sans Regular'];
const HATCH_IMG = 'nansei-hatch-blue';

// Design-system tokens read at runtime (fallback = the token's hex, so this also works without CSS).
function tok(name, fallback) {
  try {
    const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    if (v) return v;
  } catch (e) { /* no document */ }
  return fallback;
}
const OUTLINE = () => tok('--ns-map-outline', '#FFFFFF');
const HIGHLIGHT = () => tok('--ns-map-highlight', '#DBC7A9');
const HALO = () => tok('--ns-loam', '#221F1B');

export const PALETTES = {
  moisture: ['#8B5A2B', '#4CAF50', '#1E6FD9'],
  ndvi: ['#A0522D', '#F2E394', '#1B7F3B'],
  vh: ['#222222', '#EEEEEE'],
  cloud: ['#FFFFFF'],
  water: ['#1E6FD9'],
};
// layer-name aliases
Object.assign(PALETTES, {
  NDVI: PALETTES.ndvi, NDRE: PALETTES.ndvi, EVI: PALETTES.ndvi, SAVI: PALETTES.ndvi, NDMI_LSWI: PALETTES.ndvi,
  SOIL_MOISTURE: PALETTES.moisture, VH_dB: PALETTES.vh,
  CLOUD_MASK: PALETTES.cloud, STANDING_WATER: PALETTES.water,
});

// farm layer ids; FIRST_FARM_LAYER is the lowest, overlays are inserted beneath it
const FARM_SRC = 'nf-farm';
const FIRST_FARM_LAYER = 'nf-zone-fill';
const FARM_LAYERS = ['nf-zone-fill', 'nf-neigh-line', 'nf-zone-line', 'nf-farm-halo', 'nf-farm-line',
  'nf-zone-hl-halo', 'nf-zone-hl', 'nf-neigh-label', 'nf-zone-label'];

function hasLayer(map, id) { return !!map.getLayer(id); }
function overlayBefore(map) { return hasLayer(map, FIRST_FARM_LAYER) ? FIRST_FARM_LAYER : undefined; }

// ---------------------------------------------------------------- createMap
// pad = pixels kept free around bbox when the map opens.
export function createMap(container, { bbox, interactive = true, pad = interactive ? 36 : 12 } = {}) {
  return new Promise((resolve, reject) => {
    if (typeof maplibregl === 'undefined') { reject(new Error('maplibregl not loaded')); return; }
    const el = typeof container === 'string' ? document.getElementById(container) : container;
    const opts = {
      container: el,
      style: {
        version: 8,
        glyphs: GLYPHS,
        // Esri has no level-19 photo at most farms (grey "Map data not yet available" tiles): stretch level 18 instead
        sources: { sat: { type: 'raster', tiles: [ESRI], tileSize: 256, maxzoom: 18, attribution: ATTRIB } },
        layers: [{ id: 'sat', type: 'raster', source: 'sat' }],
      },
      maxZoom: 19,
      attributionControl: { compact: true },
      interactive,
    };
    if (bbox) {
      opts.bounds = [[bbox[0], bbox[1]], [bbox[2], bbox[3]]];
      opts.fitBoundsOptions = { padding: pad, maxZoom: 19 };
    }
    let map;
    try { map = new maplibregl.Map(opts); } catch (e) { reject(e); return; }
    if (interactive) map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    // scale bar on the map instead of "each square is 20 m" text (19 Dec)
    if (interactive && maplibregl.ScaleControl) map.addControl(new maplibregl.ScaleControl({ maxWidth: 90, unit: 'metric' }), 'bottom-left');
    map._nanseiBbox = bbox || null;
    // start the credit collapsed to a small (i) button; tapping it shows the text
    const collapseAttrib = () => el.querySelectorAll('.maplibregl-ctrl-attrib.maplibregl-compact-show')
      .forEach(a => { a.classList.remove('maplibregl-compact-show'); a.removeAttribute('open'); });
    map.once('load', collapseAttrib); map.once('idle', collapseAttrib);

    // keep the map sized when screens switch (hidden -> visible)
    if (typeof ResizeObserver !== 'undefined') {
      let first = el.clientWidth === 0 || el.clientHeight === 0;
      const ro = new ResizeObserver(() => {
        if (!el.clientWidth || !el.clientHeight) return;
        map.resize();
        if (first && bbox) { // was laid out at 0x0: fit again now that it has a size
          first = false;
          map.fitBounds([[bbox[0], bbox[1]], [bbox[2], bbox[3]]], { padding: pad, maxZoom: 19, duration: 0 });
        }
      });
      ro.observe(el);
      map.on('remove', () => ro.disconnect());
    }
    map.once('load', () => resolve(map));
    map.once('error', (e) => { if (!map.loaded() && !map.isStyleLoaded()) reject(e.error || e); });
  });
}

// ---------------------------------------------------------------- addFarm
// Extra options (builder H): quiet = faint zone lines + thin white farm outline; labels = false hides zone/neighbour names.
export function addFarm(map, geojson, { showNeighbours = true, zoneFill = null, highlightZone = null, quiet = false, labels = true } = {}) {
  FARM_LAYERS.slice().reverse().forEach((id) => { if (hasLayer(map, id)) map.removeLayer(id); });
  if (map.getSource(FARM_SRC)) map.removeSource(FARM_SRC);
  map.addSource(FARM_SRC, { type: 'geojson', data: geojson });

  const isZone = ['==', ['get', 'kind'], 'zone'];
  const isFarm = ['==', ['get', 'kind'], 'farm'];
  const isNeigh = ['==', ['get', 'kind'], 'neighbour'];

  let fillColor = 'rgba(0,0,0,0)';
  if (zoneFill && Object.keys(zoneFill).length) {
    const m = ['match', ['get', 'zone_id']];
    Object.entries(zoneFill).forEach(([k, v]) => m.push(k, v));
    m.push('rgba(0,0,0,0)');
    fillColor = m;
  }
  const poly = (id, filter, paint) => map.addLayer({ id, type: 'fill', source: FARM_SRC, filter, paint });
  const line = (id, filter, paint, layout) => map.addLayer({ id, type: 'line', source: FARM_SRC, filter, paint, layout: layout || {} });

  poly('nf-zone-fill', isZone, { 'fill-color': fillColor, 'fill-opacity': 0.55 });
  if (showNeighbours) {
    line('nf-neigh-line', isNeigh, { 'line-color': OUTLINE(), 'line-width': 1.25, 'line-dasharray': [3, 2], 'line-opacity': 0.9 });
  }
  line('nf-zone-line', isZone, { 'line-color': OUTLINE(), 'line-width': quiet ? 1 : 1.25, 'line-opacity': quiet ? 0.28 : 0.8 });
  line('nf-farm-halo', isFarm, { 'line-color': HALO(), 'line-width': quiet ? 3.5 : 7, 'line-opacity': quiet ? 0.35 : 0.45, 'line-blur': 1 },
    { 'line-join': 'round' });
  line('nf-farm-line', isFarm, { 'line-color': OUTLINE(), 'line-width': quiet ? 1.5 : 3 }, { 'line-join': 'round' });
  line('nf-zone-hl-halo', ['all', isZone, ['==', ['get', 'zone_id'], highlightZone || '__none__']],
    { 'line-color': HALO(), 'line-width': 9, 'line-opacity': 0.55, 'line-blur': 1 }, { 'line-join': 'round' });
  line('nf-zone-hl', ['all', isZone, ['==', ['get', 'zone_id'], highlightZone || '__none__']],
    { 'line-color': HIGHLIGHT(), 'line-width': 5 }, { 'line-join': 'round' });

  const textPaint = { 'text-color': OUTLINE(), 'text-halo-color': HALO(), 'text-halo-width': 1.6 };
  if (showNeighbours && labels) {
    map.addLayer({
      id: 'nf-neigh-label', type: 'symbol', source: FARM_SRC, filter: isNeigh,
      layout: { 'text-field': ['coalesce', ['get', 'name'], ''], 'text-font': FONT, 'text-size': 12, 'text-allow-overlap': false },
      paint: textPaint,
    });
  }
  if (labels) map.addLayer({
    id: 'nf-zone-label', type: 'symbol', source: FARM_SRC, filter: isZone,
    layout: { 'text-field': ['coalesce', ['get', 'zone_name'], ''], 'text-font': FONT, 'text-size': 14, 'text-allow-overlap': true },
    paint: textPaint,
  });
}

// ---------------------------------------------------------------- pixel overlays
export function setPixelOverlay(map, id, { url, bounds, opacity = 0.7 } = {}) {
  const src = map.getSource(id);
  if (src && typeof src.updateImage === 'function') {
    src.updateImage({ url, coordinates: bounds });
    if (hasLayer(map, id)) map.setPaintProperty(id, 'raster-opacity', opacity);
    return;
  }
  map.addSource(id, { type: 'image', url, coordinates: bounds });
  map.addLayer({
    id, type: 'raster', source: id,
    paint: { 'raster-resampling': 'nearest', 'raster-fade-duration': 0, 'raster-opacity': opacity },
  }, overlayBefore(map));
}

export function removeOverlay(map, id) {
  if (hasLayer(map, id)) map.removeLayer(id);
  if (map.getSource(id)) map.removeSource(id);
}

function hatchImageData() {
  const s = 16;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const g = c.getContext('2d');
  g.strokeStyle = tok('--ns-wet', '#3673A1');
  g.lineWidth = 3;
  g.lineCap = 'butt';
  g.beginPath();
  // three segments so the diagonal tiles seamlessly
  g.moveTo(-2, s + 2); g.lineTo(s + 2, -2);
  g.moveTo(-2 - s, s + 2); g.lineTo(s + 2 - s, -2);
  g.moveTo(-2 + s, s + 2); g.lineTo(s + 2 + s, -2);
  g.stroke();
  return g.getImageData(0, 0, s, s);
}

export function addHatch(map, id, geojsonOfPixels) {
  if (!map.hasImage(HATCH_IMG)) map.addImage(HATCH_IMG, hatchImageData(), { pixelRatio: 1 });
  const src = map.getSource(id);
  if (src && typeof src.setData === 'function') { src.setData(geojsonOfPixels); return; }
  map.addSource(id, { type: 'geojson', data: geojsonOfPixels });
  map.addLayer({
    id, type: 'fill', source: id,
    paint: { 'fill-pattern': HATCH_IMG, 'fill-opacity': 0.95, 'fill-antialias': false },
  }, overlayBefore(map));
}

// bounds = [TL, TR, BR, BL] as [lon, lat]. predicate(r,g,b,a) -> bool
export function pixelsToGeoJSON(pngUrl, bounds, width, height, predicate) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const w = width || img.naturalWidth, h = height || img.naturalHeight;
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      const g = c.getContext('2d', { willReadFrequently: true });
      g.imageSmoothingEnabled = false;
      g.drawImage(img, 0, 0, w, h);
      const d = g.getImageData(0, 0, w, h).data;
      const lonW = bounds[0][0], latN = bounds[0][1], lonE = bounds[1][0], latS = bounds[2][1];
      const dx = (lonE - lonW) / w, dy = (latN - latS) / h;
      const features = [];
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4;
          if (!predicate(d[i], d[i + 1], d[i + 2], d[i + 3])) continue;
          const x0 = lonW + x * dx, x1 = x0 + dx, y0 = latN - y * dy, y1 = y0 - dy;
          features.push({
            type: 'Feature', properties: { px: x, py: y },
            geometry: { type: 'Polygon', coordinates: [[[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]] },
          });
        }
      }
      resolve({ type: 'FeatureCollection', features });
    };
    img.onerror = () => reject(new Error('Could not load ' + pngUrl));
    img.src = pngUrl;
  });
}

// ---------------------------------------------------------------- legend
function fmtNum(v) {
  if (v === null || v === undefined || Number.isNaN(v)) return '';
  const a = Math.abs(v);
  return String(a >= 100 ? Math.round(v) : a >= 1 ? +v.toFixed(1) : +v.toFixed(2));
}

// opts: {palette: name | [colors], vmin, vmax, units, labels:['Drier','','Wetter'], title, swatches:[{color,label}]}
export function legendEl({ palette, vmin, vmax, units, labels, title, swatches } = {}) {
  const colors = Array.isArray(palette) ? palette : (PALETTES[palette] || PALETTES.moisture);
  const root = document.createElement('div');
  root.className = 'nf-legend';
  root.style.cssText = 'background:var(--ns-surface,#fff);color:var(--ns-text,#221F1B);border-radius:var(--ns-radius-sm,8px);padding:8px 10px;' +
    'font:500 var(--ns-text-xs,13px)/1.25 var(--ns-font-body,Inter,system-ui,sans-serif);box-shadow:var(--ns-shadow);min-width:150px;max-width:260px;box-sizing:border-box';
  const row = (css) => { const d = document.createElement('div'); d.style.cssText = css; return d; };

  if (title) root.appendChild(Object.assign(row('font-weight:600;margin-bottom:5px'), { textContent: title }));

  const sw = swatches || (colors.length === 1 && !labels ? [{ color: colors[0], label: units || '' }] : null);
  if (sw) {
    sw.forEach((s) => {
      const r = row('display:flex;align-items:center;gap:8px;margin:2px 0');
      const b = row('width:18px;height:18px;border-radius:4px;flex:none;border:1px solid var(--ns-line-strong,#CCC1B5);background:' + s.color);
      r.appendChild(b);
      r.appendChild(Object.assign(document.createElement('span'), { textContent: s.label }));
      root.appendChild(r);
    });
    return root;
  }

  const bar = row('height:12px;border-radius:6px;border:1px solid var(--ns-line-strong,#CCC1B5);background:linear-gradient(to right,' +
    (colors.length === 1 ? colors[0] + ',' + colors[0] : colors.join(',')) + ')');
  root.appendChild(bar);

  if (labels && labels.length) {
    const lr = row('display:flex;justify-content:space-between;margin-top:4px;gap:6px');
    labels.forEach((l, i) => {
      lr.appendChild(Object.assign(document.createElement('span'), {
        textContent: l,
        style: 'flex:1;text-align:' + (i === 0 ? 'left' : i === labels.length - 1 ? 'right' : 'center'),
      }));
    });
    root.appendChild(lr);
  } else {
    const lr = row('display:flex;justify-content:space-between;margin-top:4px');
    lr.appendChild(Object.assign(document.createElement('span'), { textContent: fmtNum(vmin) }));
    lr.appendChild(Object.assign(document.createElement('span'), { textContent: fmtNum(vmax) }));
    root.appendChild(lr);
    if (units) root.appendChild(Object.assign(row('text-align:center;color:var(--ns-text-muted,#74665C);font-size:var(--ns-text-xs,13px)'), { textContent: units }));
  }
  return root;
}

// ---------------------------------------------------------------- tap helpers (builder H)
// Keep the page scrollable over a hero map: one finger scrolls the page, taps still fire map 'click'.
// zoom=true keeps pinch zoom and the +/- buttons.
export function tapOnly(map, { zoom = false } = {}) {
  ['dragPan', 'scrollZoom', 'doubleClickZoom', 'keyboard', 'dragRotate'].forEach(h => { try { map[h].disable(); } catch (e) {} });
  if (!zoom) { try { map.touchZoomRotate.disable(); } catch (e) {} }
  else { try { map.touchZoomRotate.disableRotation(); } catch (e) {} }
}
// Yellow outline around the tapped pixel. ring = closed [[lon,lat],...] or null to clear.
export function setSpot(map, ring) {
  const data = { type: 'FeatureCollection', features: ring ? [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } }] : [] };
  const src = map.getSource('nf-spot');
  if (src) { src.setData(data); return; }
  map.addSource('nf-spot', { type: 'geojson', data });
  map.addLayer({ id: 'nf-spot-halo', type: 'line', source: 'nf-spot', paint: { 'line-color': HALO(), 'line-width': 5, 'line-opacity': 0.6 } });
  map.addLayer({ id: 'nf-spot-line', type: 'line', source: 'nf-spot', paint: { 'line-color': HIGHLIGHT(), 'line-width': 2.5 } });
}
// Re-add the spot layers on top after addFarm() rebuilt the stack.
export function raiseSpot(map) {
  ['nf-spot-halo', 'nf-spot-line'].forEach(id => { if (map.getLayer(id)) map.moveLayer(id); });
}
// Highlight one plot after addFarm() (21 Dec: tapping a plot selects the whole plot). null clears it.
export function highlightZone(map, zoneId) {
  const f = ['all', ['==', ['get', 'kind'], 'zone'], ['==', ['get', 'zone_id'], zoneId || '__none__']];
  ['nf-zone-hl-halo', 'nf-zone-hl'].forEach(id => { if (map.getLayer(id)) { map.setFilter(id, f); map.moveLayer(id); } });
}
// Outline crop patches. lines = array of MultiLineString coordinates (pixels.patchOutline); [] clears.
export function setPatches(map, lines) {
  const data = { type: 'FeatureCollection', features: (lines || []).map(l => ({ type: 'Feature', properties: {}, geometry: { type: 'MultiLineString', coordinates: l } })) };
  const src = map.getSource('nf-patch');
  if (src) { src.setData(data); return; }
  map.addSource('nf-patch', { type: 'geojson', data });
  map.addLayer({ id: 'nf-patch-halo', type: 'line', source: 'nf-patch', paint: { 'line-color': HALO(), 'line-width': 4.5, 'line-opacity': 0.6 } });
  map.addLayer({ id: 'nf-patch-line', type: 'line', source: 'nf-patch', paint: { 'line-color': HIGHLIGHT(), 'line-width': 2.5 } });
}
export function raisePatches(map) { ['nf-patch-halo', 'nf-patch-line'].forEach(id => { if (map.getLayer(id)) map.moveLayer(id); }); }
// Make plot lines easy to see and tap (21 Dec: plots are tapped on Water and compared on Crop).
export function clearPlotLines(map) {
  if (!map.getLayer('nf-zone-line')) return;
  map.setPaintProperty('nf-zone-line', 'line-opacity', 0.9);
  map.setPaintProperty('nf-zone-line', 'line-width', 2);
}
