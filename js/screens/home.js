// F2 Home: greeting, farm + crop, short headline with status chip, non-interactive mini map (tap -> Water),
// tiles Water / Crop / My logs with badges for open questions, and a strip with the last readings.
import { HEADLINE_DELTA, CLAIMS, MOISTURE_BANDS } from '../config.js';
import { weeklyClaim, wateredPrompts, summary } from '../lib/claims.js';
import { latestDate, seriesFor, statsFor, rainBetween, fmtDate } from '../core/data.js';
import { classify } from '../core/moisture.js';
import { getLocalLogs } from '../core/logger.js';
import { icon, chip, esc, zoneLabel } from '../core/ui.js';
import { createMap, addFarm, setPixelOverlay } from '../lib/map.js';
import { moistureLayer } from '../lib/pixels.js';

let liveMap = null;
const addD = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);

function farmBbox(farm, margin) {
  const f = farm.geojson && farm.geojson.features.find(x => x.properties.kind === 'farm');
  if (!f || !window.turf) return farm.manifest.bbox;
  const [a, b, c, d] = turf.bbox(f), dx = (c - a) * margin, dy = (d - b) * margin;
  return [a - dx, b - dy, c + dx, d + dy];
}
// Latest S1 date with farm soil-moisture data.
function moistureDate(farm) {
  const s = seriesFor(farm.zoneStats, 'SOIL_MOISTURE', 'FARM').filter(x => x.mean != null);
  return s.length ? s[s.length - 1].date : null;
}
// Fallback headline from zone means (used when the pixel picture is unavailable): {text(t), status}.
function zoneHeadline(farm, date) {
  const zs = date ? farm.zoneStats.zones.map(z => ({ zone_name: z.zone_name, mean: (statsFor(farm.zoneStats, date, 'SOIL_MOISTURE', z.zone_id) || {}).mean })).filter(z => z.mean != null) : [];
  if (!zs.length) return { text: t => t('hl_none'), status: null };
  if (zs.length > 1) {
    const avg = a => a.reduce((s, z) => s + z.mean, 0) / a.length;
    const sorted = zs.slice().sort((a, b) => a.mean - b.mean), lo = sorted[0], hi = sorted[sorted.length - 1];
    const dLo = avg(zs.filter(z => z !== lo)) - lo.mean, dHi = hi.mean - avg(zs.filter(z => z !== hi));
    if (dLo >= HEADLINE_DELTA && dLo >= dHi) return { text: t => t('headline_drier', { zone: zoneLabel(lo.zone_name) }), status: classify(lo.mean) };
    if (dHi >= HEADLINE_DELTA) return { text: t => t('headline_wetter', { zone: zoneLabel(hi.zone_name) }), status: classify(hi.mean) };
  }
  const cls = new Set(zs.map(z => classify(z.mean)));
  if (cls.size === 1 && cls.has('dry')) return { text: t => t('headline_alldry'), status: 'dry' };
  if (cls.size === 1 && cls.has('wet')) return { text: t => t('headline_allwet'), status: 'wet' };
  return { text: t => t('headline_ok'), status: 'ok' };
}
// Short headline from the pixel summary: "North-east corner looks dry" / "All of your farm looks OK".
function pixelHeadline(sum, t) {
  if (sum.main === 'ok') return t('hl_ok');
  if (sum.dir) return t('hl_' + sum.main + '_where', { where: t('area_' + sum.dir) });
  return t('hl_' + sum.main + '_part', { frac: t('frac_' + sum.frac) });
}

export async function render(el, ctx) {
  const { farm, user, t, navigate } = ctx;
  const m = farm.manifest;
  const s1 = latestDate(m, 'S1'), s2 = latestDate(m, 'S2');
  const next = [m.sources.S1.next_expected, m.sources.S2.next_expected].filter(Boolean).sort()[0];
  const mdate = moistureDate(farm);

  let pix = null, headText = null, status = null;
  if (mdate) {
    try { pix = await moistureLayer(farm, mdate, MOISTURE_BANDS); }
    catch (e) { console.warn('pixels: GeoTIFF path unavailable, home map uses the overlay PNG', e); }
  }
  const ovE = mdate && farm.overlays && farm.overlays.layers && farm.overlays.layers.SOIL_MOISTURE && farm.overlays.layers.SOIL_MOISTURE.dates[mdate];
  if (pix && pix.summary) { headText = pixelHeadline(pix.summary, t); status = pix.summary.main; }
  else { const z = zoneHeadline(farm, mdate); headText = z.text(t); status = z.status; }

  // rain, last 7 days of the weather record; "–" when any of those days has no value
  const wlast = farm.weather.length ? farm.weather[farm.weather.length - 1].date : null;
  let rain7 = null;
  if (wlast) {
    const from = addD(wlast, -7);
    const have = farm.weather.filter(w => w.date > from && w.date <= wlast && w.rain_mm != null).length;
    if (have === 7) rain7 = rainBetween(farm.weather, from, wlast);
  }

  const mine = getLocalLogs().filter(r => r.user_id === user.user_id);
  const answered = new Set(mine.filter(r => r.action === 'moisture_answer' && r.reading_date === mdate).map(r => r.zone));
  const wl = mine.filter(r => r.action === 'watering_log');
  const openPrompts = mdate ? wateredPrompts(farm, wl, CLAIMS).filter(p => p.to_date >= addD(mdate, -30) &&
    !mine.some(r => r.action === 'watered_prompt_answer' && r.zone === p.zone && r.reading_date === p.to_date)).length : 0;
  const open = (mdate ? farm.zoneStats.zones.filter(z => !answered.has(z.zone_id)).length : 0) + openPrompts;
  let claim = null;
  try { claim = weeklyClaim(farm, CLAIMS); } catch (e) { console.error(e); }
  const claimOpen = !!claim && claim.type !== 'no_clear' && !mine.some(r => r.action === 'claim_answer' && r.reading_date === claim.image_date && r.value_shown === summary(claim));
  const lastW = mine.filter(r => r.action === 'watering_log').pop();
  const props = ((farm.geojson && farm.geojson.features.find(f => f.properties.kind === 'farm')) || { properties: {} }).properties;
  const farmName = props.name || farm.info.name || '';
  const crop = props.crop || farm.info.crop || '';
  const cropTxt = crop ? (t('crop_' + crop) !== 'crop_' + crop ? t('crop_' + crop) : crop) : '';
  let lastWhen = null;
  if (lastW) { try { lastWhen = JSON.parse(lastW.note || '{}').when; } catch (e) {} }
  const lastWTxt = lastW ? t(lastW.answer === 'watered' ? 'logs_watered' : 'logs_not_watered', { date: fmtDate(lastWhen || lastW.ts) }) : t('logs_none');
  const cloudyLatest = !!(claim && claim.cloudy_latest);
  const hasMap = !!(pix || ovE);

  const waterText = mdate ? t('tile_water_sub', { date: fmtDate(mdate) }) : t('hl_none');
  const waterBadge = open ? `<span class="ns-badge">${esc(t(open === 1 ? 'badge_one' : 'badge_many', { n: open }))}</span>` : '';
  const waterRow = `<span class="ns-tile__icon app-tile-icon app-tile-icon--water">${icon('drop', 36)}</span>
      <span class="app-tile-text"><b>${esc(t('tile_water'))}</b><span class="sub">${esc(waterText)}</span>${waterBadge}</span>${icon('chevron', 24, 'app-tile-arrow')}`;

  el.innerHTML = `
    <div class="ns-body">
      <div class="app-hl">
        <p class="app-greet">${esc(user.name ? t('greet', { name: user.name }) : t('greet_noname'))}</p>
        <p class="app-farmline">${icon('pin', 20)}<span>${esc(farmName)}${cropTxt ? ' · ' + esc(cropTxt) : ''}</span></p>
        <h1 class="ns-headline">${esc(headText)}</h1>
        ${chip(status)}
      </div>

      ${hasMap ? `<a class="ns-card ns-card--raised app-tile--map" href="#/water" id="tile-water" aria-label="${esc(t('map_open_water'))}">
          <div class="app-mini"><div class="app-mini-map" id="hmap"></div><span class="app-mini-cover"></span></div>
          <div class="app-tile-row">${waterRow}</div></a>`
        : `<a class="ns-card ns-tile" href="#/water" id="tile-water">${waterRow}</a>`}

      <a class="ns-card ns-tile" href="#/crop" id="tile-crop"><span class="ns-tile__icon app-tile-icon app-tile-icon--crop">${icon('leaf', 36)}</span>
        <span class="app-tile-text"><b>${esc(t('tile_crop'))}</b><span class="sub">${esc(claim ? t(claim.text_key, claim.vars && claim.vars.zone ? { ...claim.vars, zone: zoneLabel(claim.vars.zone) } : claim.vars) : t('tile_crop_sub'))}</span>
        ${claimOpen ? `<span class="ns-badge">${esc(t('badge_claim'))}</span>` : ''}</span>${icon('chevron', 24, 'app-tile-arrow')}</a>
      <a class="ns-card ns-tile" href="#/log" id="tile-log"><span class="ns-tile__icon app-tile-icon app-tile-icon--logs">${icon('book', 36)}</span>
        <span class="app-tile-text"><b>${esc(t('tile_logs'))}</b><span class="sub">${esc(lastWTxt)}</span></span>${icon('chevron', 24, 'app-tile-arrow')}</a>

      <button type="button" class="ns-btn ns-btn--secondary" id="home-photo">${icon('camera', 22)} ${esc(t('nav_photo'))}</button>

      <div class="app-strip">
        <div><span>${esc(t('strip_radar'))}</span><b class="ns-num">${esc(fmtDate(s1) || t('dash'))}</b></div>
        <div><span>${esc(t('strip_optical'))}</span><b class="ns-num">${esc(fmtDate(s2) || t('dash'))}${cloudyLatest ? ` <span class="app-hint">(${esc(t('strip_cloudy'))})</span>` : ''}</b></div>
        <div><span>${esc(t('strip_next'))}</span><b class="ns-num">${esc(fmtDate(next) || t('dash'))}</b></div>
        <div><span>${esc(t('strip_rain'))}</span><b class="ns-num">${esc(rain7 == null ? t('dash') : t('mm', { n: rain7 }))}</b></div>
      </div>
      ${m.is_sample_data ? `<p class="app-hint app-center-t">${esc(t('sample_note'))}</p>` : ''}
    </div>`;
  el.querySelector('#home-photo').onclick = () => navigate('photo');
  el.querySelectorAll('a[href^="#/"]').forEach(a => a.addEventListener('click', e => { e.preventDefault(); navigate(a.getAttribute('href').slice(2)); }));

  // non-interactive mini map: farm outline + moisture pixels; tapping the card opens Water
  const mini = el.querySelector('#hmap');
  if (mini) {
    try {
      if (liveMap) { try { liveMap.remove(); } catch (e) {} liveMap = null; }
      const map = liveMap = await createMap(mini, { bbox: farmBbox(farm, 0.18), interactive: false });
      if (pix) setPixelOverlay(map, 'sm', { url: pix.url, bounds: pix.layer.bounds, opacity: 1 });
      else if (ovE) setPixelOverlay(map, 'sm', { url: farm.basePath + ovE.file, bounds: farm.overlays.S1.bounds, opacity: 0.7 });
      addFarm(map, farm.geojson, { showNeighbours: false, quiet: true, labels: false });
    } catch (e) { console.error(e); }
  }
}
