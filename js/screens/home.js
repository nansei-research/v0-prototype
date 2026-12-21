// F2 Home: greeting, farm + crop, short contrast headline and the reading date (no units, no Dry / OK / Wet, 19 Dec), non-interactive mini map (tap -> Water),
// tiles Water / Crop / My logs with badges for open questions, and a strip with the last readings.
import { CLAIMS } from '../config.js';
import '../i18n/water-crop.js';
import '../i18n/fieldcards.js';
import { wateredPrompts } from '../lib/claims.js';
import { waterCards } from './water.js';
import { cropState, openCropCards } from '../lib/cropmaps.js';
import { latestDate, seriesFor, statsFor, rainBetween, fmtDate, upcoming } from '../core/data.js';
import { getLocalLogs } from '../core/logger.js';
import { icon, esc, zoneLabel } from '../core/ui.js';
import { createMap, addFarm, setPixelOverlay } from '../lib/map.js';
import { heatLayer, indexScale, toIndex, HEAT } from '../lib/pixels.js';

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
// Fallback headline from zone means when the pixel picture is unavailable.
function zoneHeadline(farm, date, t) {
  const scale = date ? indexScale(farm.zoneStats, date) : null;
  const zs = date ? farm.zoneStats.zones.map(z => ({ zone_name: z.zone_name, mean: toIndex((statsFor(farm.zoneStats, date, 'SOIL_MOISTURE', z.zone_id) || {}).mean, scale) })).filter(z => z.mean != null) : [];
  if (!zs.length) return t('hl_none');
  const sorted = zs.slice().sort((a, b) => a.mean - b.mean), lo = sorted[0], hi = sorted[sorted.length - 1];
  return zs.length < 2 || hi.mean - lo.mean < HEAT.even ? t('hl_even') : t('hl_driest', { where: zoneLabel(lo.zone_name) });
}
// Short contrast headline from the heat map: "Driest part: North-east corner" / "Soil water is about even across your farm".
function heatHeadline(heat, t) {
  if (heat.even) return t('hl_even');
  if (heat.dryDir) return t('hl_driest', { where: t('area_' + heat.dryDir) });
  return t('hl_driest_patchy');
}

export async function render(el, ctx) {
  const { farm, user, t, navigate } = ctx;
  const m = farm.manifest;
  const s1 = latestDate(m, 'S1'), s2 = latestDate(m, 'S2');
  const next = [(m.sources.S1 || {}).next_expected, (m.sources.S2 || {}).next_expected].map(upcoming).filter(Boolean).sort()[0];   // a farm may have only optical or only radar files
  const mdate = moistureDate(farm);

  let pix = null, headText = null;
  if (mdate) {
    try { pix = await heatLayer(farm, mdate); }
    catch (e) { console.warn('pixels: GeoTIFF path unavailable, home map uses the overlay PNG', e); }
  }
  const ovE = mdate && farm.overlays && farm.overlays.layers && farm.overlays.layers.SOIL_MOISTURE && farm.overlays.layers.SOIL_MOISTURE.dates[mdate];
  headText = pix && pix.heat.stats.count ? heatHeadline(pix.heat, t) : zoneHeadline(farm, mdate, t);

  // rain, last 7 days of the weather record; "–" when any of those days has no value
  const wlast = farm.weather.length ? farm.weather[farm.weather.length - 1].date : null;
  let rain7 = null;
  if (wlast) {
    const from = addD(wlast, -7);
    const have = farm.weather.filter(w => w.date > from && w.date <= wlast && w.rain_mm != null).length;
    if (have === 7) rain7 = rainBetween(farm.weather, from, wlast);
  }

  const mine = getLocalLogs().filter(r => r.user_id === user.user_id);
  // Water badge: the two plot cards not yet answered for this reading + open "looks watered" prompts (21 Dec)
  const cardDone = z => mine.some(r => r.action === 'moisture_answer' && r.reading_date === mdate && r.zone === z && !/"tap"|"spot"/.test(r.note || ''));
  const wl = mine.filter(r => r.action === 'watering_log');
  const openPrompts = mdate ? wateredPrompts(farm, wl, CLAIMS).filter(p => p.to_date >= addD(mdate, -30) &&
    !mine.some(r => r.action === 'watered_prompt_answer' && r.zone === p.zone && r.reading_date === p.to_date)).length : 0;
  const open = (mdate ? waterCards(farm, mdate).filter(z => !cardDone(z.zone_id)).length : 0) + openPrompts;
  let cropSt = null;
  try { cropSt = await cropState(farm); } catch (e) { console.warn('crop maps unavailable', e); }
  const cropOpen = cropSt ? openCropCards(cropSt, mine) : 0;
  const lastW = mine.filter(r => r.action === 'watering_log' && r.answer === 'watered').sort((a, b) => String(a.reading_date || a.ts).localeCompare(String(b.reading_date || b.ts))).pop();
  const props = ((farm.geojson && farm.geojson.features.find(f => f.properties.kind === 'farm')) || { properties: {} }).properties;
  const farmName = props.name || farm.info.name || '';
  const crop = props.crop || farm.info.crop || '';
  const cropTxt = crop ? (t('crop_' + crop) !== 'crop_' + crop ? t('crop_' + crop) : crop) : '';
  let lastWhen = null;
  if (lastW) { try { lastWhen = JSON.parse(lastW.note || '{}').when; } catch (e) {} }
  const lastWTxt = lastW ? t('logs_watered', { date: fmtDate(lastWhen || lastW.ts) }) : t('logs_none');
  const cloudyLatest = !!(cropSt && cropSt.date && s2 && s2 !== cropSt.date);
  const hasMap = !!(pix || ovE);

  const waterText = mdate ? t('tile_water_sub', { date: fmtDate(mdate) }) : t('hl_none');
  const waterBadge = open ? `<span class="ns-badge">${esc(t(open === 1 ? 'fc_badge_q_one' : 'fc_badge_q_many', { n: open }))}</span>` : '';
  const waterRow = `<span class="ns-tile__icon app-tile-icon app-tile-icon--water">${icon('drop', 36)}</span>
      <span class="app-tile-text"><b>${esc(t('tile_water'))}</b><span class="sub">${esc(waterText)}</span>${waterBadge}</span>${icon('chevron', 24, 'app-tile-arrow')}`;

  el.innerHTML = `
    <div class="ns-body">
      <div class="app-hl">
        <p class="app-greet">${esc(user.name ? t('greet', { name: user.name }) : t('greet_noname'))}</p>
        <p class="app-farmline">${icon('pin', 20)}<span>${esc(farmName)}${cropTxt ? ' · ' + esc(cropTxt) : ''}</span></p>
        <h1 class="ns-headline">${esc(headText)}</h1>
        ${mdate ? `<p class="app-range ns-num">${icon('clock', 18)}<span>${esc(t('hl_reading', { date: fmtDate(mdate) }))}</span></p>` : ''}
      </div>

      ${hasMap ? `<a class="ns-card ns-card--raised app-tile--map" href="#/water" id="tile-water" aria-label="${esc(t('map_open_water'))}">
          <div class="app-mini"><div class="app-mini-map" id="hmap"></div><span class="app-mini-cover"></span></div>
          <div class="app-tile-row">${waterRow}</div></a>`
        : `<a class="ns-card ns-tile" href="#/water" id="tile-water">${waterRow}</a>`}

      <a class="ns-card ns-tile" href="#/crop" id="tile-crop"><span class="ns-tile__icon app-tile-icon app-tile-icon--crop">${icon('leaf', 36)}</span>
        <span class="app-tile-text"><b>${esc(t('tile_crop'))}</b><span class="sub">${esc(cropSt && cropSt.date ? t('wc_c_image', { date: fmtDate(cropSt.date) }) : t('wc_c_no_image'))}</span>
        ${cropOpen ? `<span class="ns-badge">${esc(t(cropOpen === 1 ? 'fc_badge_q_one' : 'fc_badge_q_many', { n: cropOpen }))}</span>` : ''}</span>${icon('chevron', 24, 'app-tile-arrow')}</a>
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
