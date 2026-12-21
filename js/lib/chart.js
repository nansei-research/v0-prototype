// chart.js: dependency-free responsive SVG time-series chart (contract section 5).

const NS = 'http://www.w3.org/2000/svg';
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY = 86400000;

function tok(name, fallback) {
  try { const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim(); if (v) return v; } catch (e) { /* no document */ }
  return fallback;
}
const ms = (iso) => Date.parse(String(iso).slice(0, 10) + 'T00:00:00Z');
const fmt = (t) => { const d = new Date(t); return d.getUTCDate() + ' ' + MON[d.getUTCMonth()]; };

function s(tag, attrs, text) {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  if (text !== undefined) e.textContent = text;
  return e;
}

function niceTicks(lo, hi, n) {
  if (hi - lo < 1e-9) { lo -= 0.5; hi += 0.5; }
  const raw = (hi - lo) / n;
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const f = raw / p;
  const step = (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * p;
  const a = Math.floor(lo / step) * step, b = Math.ceil(hi / step) * step;
  const ticks = [];
  for (let v = a; v <= b + step / 2; v += step) ticks.push(+v.toFixed(10));
  return { ticks, lo: a, hi: b, step };
}

const fmtVal = (v, step) => (step >= 1 ? String(Math.round(v)) : v.toFixed(step >= 0.1 ? 1 : 2));

export function timeSeriesChart(container, options) {
  const el = typeof container === 'string' ? document.getElementById(container) : container;
  let opts = Object.assign({ series: [], rain: [], markers: [], yLabel: '', height: 180, bands: null }, options || {});

  const wrap = document.createElement('div');
  wrap.className = 'nf-chart';
  wrap.style.cssText = 'width:100%;font:500 var(--ns-text-sm,15px) var(--ns-font-body,Inter,system-ui,sans-serif);color:var(--ns-text,#221F1B)';
  const legend = document.createElement('div');
  legend.style.cssText = 'display:flex;flex-wrap:wrap;gap:4px 14px;margin:0 0 4px;font-size:var(--ns-text-sm,15px)';
  const svgHost = document.createElement('div');
  svgHost.style.cssText = 'width:100%';
  wrap.append(legend, svgHost);
  el.appendChild(wrap);

  function legendItem(swatchCss, label) {
    const i = document.createElement('span');
    i.style.cssText = 'display:inline-flex;align-items:center;gap:5px';
    const b = document.createElement('span');
    b.style.cssText = 'display:inline-block;flex:none;' + swatchCss;
    i.append(b, document.createTextNode(label));
    legend.appendChild(i);
  }

  function render() {
    const W = Math.max(240, Math.round(svgHost.clientWidth || el.clientWidth || 340));
    const H = Math.max(120, opts.height);
    const hasRain = (opts.rain || []).length > 0;
    const m = { l: 42, r: hasRain ? 38 : 12, t: 10, b: 26 };
    const pw = W - m.l - m.r, ph = H - m.t - m.b;
    const rainH = hasRain ? Math.round(ph * 0.26) : 0;

    // ---- domains
    const times = [];
    opts.series.forEach((se) => se.points.forEach((p) => times.push(ms(p.date))));
    (opts.rain || []).forEach((r) => times.push(ms(r.date)));
    (opts.markers || []).forEach((k) => times.push(ms(k.date)));
    let t0 = Math.min(...times), t1 = Math.max(...times);
    if (!isFinite(t0)) { t0 = Date.now(); t1 = t0 + DAY; }
    if (t1 - t0 < DAY) t1 = t0 + DAY;
    const vals = [];
    opts.series.forEach((se) => se.points.forEach((p) => { if (p.value !== null && p.value !== undefined && !Number.isNaN(p.value)) vals.push(p.value); }));
    let vlo = vals.length ? Math.min(...vals) : 0, vhi = vals.length ? Math.max(...vals) : 1;
    if (opts.yDomain) { [vlo, vhi] = opts.yDomain; }          // fixed y range (e.g. the 0..1 wetness index)
    else { const pad = (vhi - vlo || 1) * 0.12; vlo -= pad; vhi += pad; }
    const yt = niceTicks(vlo, vhi, Math.max(2, Math.floor(ph / 45)));
    const lineBottom = m.t + ph - rainH; // lines live above the rain strip
    const lineH = lineBottom - m.t;
    const X = (t) => m.l + ((t - t0) / (t1 - t0)) * pw;
    const Y = (v) => m.t + lineH - ((v - yt.lo) / (yt.hi - yt.lo)) * lineH;

    const C = { grid: tok('--ns-line', '#E6DED6'), axis: tok('--ns-line-strong', '#CCC1B5'), text: tok('--ns-text-muted', '#74665C'),
      rain: tok('--ns-data-rain', '#A8C9DB'), rainText: tok('--ns-wet-text', '#325B88'), mark: tok('--ns-text', '#221F1B'), surface: tok('--ns-surface', '#FFFFFF'),
      s0: tok('--ns-chart-1', '#3673A1') };
    const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, width: '100%', role: 'img', 'aria-label': opts.yLabel || 'chart' });
    svg.style.cssText = 'display:block;width:100%;height:auto;overflow:visible';

    // ---- bands
    (opts.bands || []).forEach((b) => {
      const top = Math.max(yt.lo, Math.min(yt.hi, Math.max(b.from, b.to)));
      const bot = Math.max(yt.lo, Math.min(yt.hi, Math.min(b.from, b.to)));
      if (top <= bot) return;
      svg.appendChild(s('rect', { x: m.l, y: Y(top), width: pw, height: Y(bot) - Y(top), fill: b.color, opacity: 0.18 }));
    });

    // ---- y grid + labels
    yt.ticks.forEach((v) => {
      const y = Y(v);
      if (y < m.t - 1 || y > lineBottom + 1) return;
      svg.appendChild(s('line', { x1: m.l, x2: m.l + pw, y1: y, y2: y, stroke: C.grid, 'stroke-width': 1 }));
      svg.appendChild(s('text', { x: m.l - 6, y: y + 4, 'text-anchor': 'end', 'font-size': 13, fill: C.text }, fmtVal(v, yt.step)));
    });

    // ---- rain bars (secondary axis)
    if (hasRain) {
      const rmax = Math.max(1, ...opts.rain.map((r) => r.rain_mm || 0));
      const base = m.t + ph;
      const days = Math.max(1, (t1 - t0) / DAY);
      const bw = Math.max(1.5, Math.min(8, (pw / days) * 0.8));
      svg.appendChild(s('line', { x1: m.l, x2: m.l + pw, y1: base, y2: base, stroke: C.axis, 'stroke-width': 1 }));
      opts.rain.forEach((r) => {
        const v = r.rain_mm || 0;
        if (v <= 0) return;
        const h = (v / rmax) * (rainH - 4);
        const rect = s('rect', { x: X(ms(r.date)) - bw / 2, y: base - h, width: bw, height: h, fill: C.rain });
        rect.appendChild(s('title', {}, `${fmt(ms(r.date))}: ${v} mm rain`));
        svg.appendChild(rect);
      });
      svg.appendChild(s('text', { x: m.l + pw + 4, y: base - rainH + 12, 'font-size': 13, fill: C.rainText }, Math.round(rmax) + ' mm'));
      svg.appendChild(s('text', { x: m.l + pw + 4, y: base, 'font-size': 13, fill: C.rainText }, '0'));
    }

    // ---- x axis labels (spaced to avoid overlap)
    const maxLabels = Math.max(2, Math.floor(pw / 78));
    const spanDays = (t1 - t0) / DAY;
    const nL = Math.min(maxLabels, Math.max(2, Math.floor(spanDays) + 1));
    let lastX = -1e9;
    for (let i = 0; i < nL; i++) {
      const t = Math.round((t0 + ((t1 - t0) * i) / (nL - 1)) / DAY) * DAY;
      const x = X(t);
      if (i > 0 && x - lastX < 60) continue;   // never let two dates touch
      lastX = x;
      const anchor = i === 0 ? 'start' : i === nL - 1 ? 'end' : 'middle';
      svg.appendChild(s('line', { x1: x, x2: x, y1: m.t + ph, y2: m.t + ph + 4, stroke: C.axis }));
      svg.appendChild(s('text', { x, y: H - 6, 'text-anchor': anchor, 'font-size': 13, fill: C.text }, fmt(t)));
    }

    // ---- series
    opts.series.forEach((se) => {
      const pts = se.points.slice().sort((a, b) => ms(a.date) - ms(b.date));
      let d = '', pen = false;
      pts.forEach((p) => {
        if (p.value === null || p.value === undefined || Number.isNaN(p.value)) { pen = false; return; }
        d += (pen ? 'L' : 'M') + X(ms(p.date)).toFixed(1) + ' ' + Y(p.value).toFixed(1);
        pen = true;
      });
      if (d) svg.appendChild(s('path', { d, fill: 'none', stroke: se.color, 'stroke-width': 2.5, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
      pts.forEach((p) => {
        if (p.value === null || p.value === undefined || Number.isNaN(p.value)) return;
        const c = s('circle', { cx: X(ms(p.date)), cy: Y(p.value), r: 3.8, fill: C.surface, stroke: se.color, 'stroke-width': 2 });
        c.appendChild(s('title', {}, `${se.name}, ${fmt(ms(p.date))}: ${+p.value.toFixed(3)}`));
        svg.appendChild(c);
      });
    });

    // ---- markers (triangles at the top, dashed guide)
    (opts.markers || []).forEach((k) => {
      const x = X(ms(k.date)), col = k.color || C.mark;
      svg.appendChild(s('line', { x1: x, x2: x, y1: m.t + 8, y2: m.t + ph, stroke: col, 'stroke-width': 1.5, 'stroke-dasharray': '3 3', opacity: 0.8 }));
      const g = s('g', {});
      g.appendChild(s('path', { d: `M${x - 6} ${m.t - 1} L${x + 6} ${m.t - 1} L${x} ${m.t + 10} Z`, fill: col, stroke: C.surface, 'stroke-width': 1 }));
      g.appendChild(s('circle', { cx: x, cy: m.t + 4, r: 12, fill: 'transparent' })); // bigger tap target
      g.appendChild(s('title', {}, `${fmt(ms(k.date))}: ${k.label}`));
      svg.appendChild(g);
    });

    svgHost.replaceChildren(svg);

    // ---- legend
    legend.replaceChildren();
    opts.series.forEach((se) => legendItem(`width:16px;height:4px;border-radius:2px;background:${se.color}`, se.name));
    if (hasRain) legendItem('width:10px;height:10px;background:var(--ns-data-rain,#A8C9DB)', opts.rainLabel || 'Rain (mm)');
    (opts.markers || []).forEach((k) => legendItem(`width:0;height:0;border-left:6px solid transparent;border-right:6px solid transparent;border-top:10px solid ${k.color || 'var(--ns-text,#221F1B)'}`, `${fmt(ms(k.date))} ${k.label}`));
    if (opts.yLabel) {
      const yl = document.createElement('span');
      yl.style.cssText = 'flex-basis:100%;color:var(--ns-text-muted,#74665C);font-weight:600';
      yl.textContent = opts.yLabel;
      legend.insertBefore(yl, legend.firstChild);
    }
  }

  let lastW = 0;
  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(() => {
      const w = svgHost.clientWidth;
      if (w && Math.abs(w - lastW) > 1) { lastW = w; render(); }
    });
    ro.observe(svgHost);
  }
  render();

  return {
    el: wrap,
    update(next) { opts = Object.assign(opts, next || {}); render(); },
  };
}
