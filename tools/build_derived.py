#!/usr/bin/env python3
"""RAW -> DERIVED files for one farm folder (contract section 3). Works on real files with the same names.

Usage: build_derived.py <farm_dir> [--demo-logs] [--real]
Reads only: rasters/S2_indices_<date>.tif, rasters/S1_radar_<date>.tif, farm_*.geojson, weather_daily.csv.
Writes: manifest.json, zone_stats.json, overlays/*.png, overlays/overlays.json (+ sample_logs.json with --demo-logs).
"""
import argparse, glob, json, re, sys, uuid
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import numpy as np
import rasterio
from PIL import Image

PALETTES = {
    "moisture": ["#8B5A2B", "#4CAF50", "#1E6FD9"],
    "ndvi": ["#A0522D", "#F2E394", "#1B7F3B"],
    "vh": ["#222222", "#EEEEEE"],
}
LAYER_META = {  # layer: (source, units, palette)
    "SOIL_MOISTURE": ("S1", "index", "moisture"),  # backscatter index, not calibrated soil moisture (19 Dec): no m³/m³ "VH_dB": ("S1", "dB", "vh"), "STANDING_WATER": ("S1", "", "mask_blue"),
    "NDVI": ("S2", "index", "ndvi"), "NDMI_LSWI": ("S2", "index", "ndvi"), "NDRE": ("S2", "index", "ndvi"),
    "EVI": ("S2", "index", "ndvi"), "SAVI": ("S2", "index", "ndvi"), "CLOUD_MASK": ("S2", "", "mask_white"),
    "CI_RE": ("S2", "index", "ndvi"),  # chlorophyll index red-edge (B8A/B05 - 1), optional band from 21 Dec
}
MASKS = {"mask_white": (255, 255, 255), "mask_blue": (0x1E, 0x6F, 0xD9)}
FALLBACK_RANGE = {"SOIL_MOISTURE": (0.10, 0.40), "VH_dB": (-24, -12), "NDVI": (0.1, 0.8), "NDMI_LSWI": (-0.2, 0.3),
                  "NDRE": (0.05, 0.45), "EVI": (0.1, 0.7), "SAVI": (0.1, 0.75), "CI_RE": (0.2, 3.0)}
CADENCE_DEFAULT = {"S2": 10, "S1": 12}


def hexrgb(h):
    h = h.lstrip("#")
    return [int(h[i:i + 2], 16) for i in (0, 2, 4)]


def ramp_rgb(t, stops):
    cols = np.array([hexrgb(s) for s in stops], float)
    pos = np.linspace(0, 1, len(cols))
    return np.stack([np.interp(t, pos, cols[:, k]) for k in range(3)], -1).astype(np.uint8)


def pip(px, py, ring):
    """Ray casting, vectorised. ring = [[lon,lat],...]"""
    inside = np.zeros(px.shape, bool)
    n = len(ring)
    for i in range(n):
        x1, y1 = ring[i]
        x2, y2 = ring[(i + 1) % n]
        if y1 == y2:
            continue
        cond = ((y1 > py) != (y2 > py)) & (px < (x2 - x1) * (py - y1) / (y2 - y1) + x1)
        inside ^= cond
    return inside


def poly_mask(px, py, geom):
    polys = [geom["coordinates"]] if geom["type"] == "Polygon" else geom["coordinates"]
    m = np.zeros(px.shape, bool)
    for p in polys:
        mm = pip(px, py, p[0])
        for hole in p[1:]:
            mm &= ~pip(px, py, hole)
        m |= mm
    return m


def date_of(path):
    return re.search(r"(\d{4}-\d{2}-\d{2})\.tif$", path).group(1)


def r4(x):
    return None if x is None else round(float(x), 4)


def stat(vals, total):
    if total == 0 or vals.size == 0:
        return {"mean": None, "min": None, "max": None, "valid_fraction": 0.0}
    return {"mean": r4(vals.mean()), "min": r4(vals.min()), "max": r4(vals.max()), "valid_fraction": r4(vals.size / total)}


def classify(v, dry=0.18, wet=0.32):
    return "dry" if v < dry else ("wet" if v > wet else "ok")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("farm_dir")
    ap.add_argument("--demo-logs", action="store_true")
    ap.add_argument("--real", action="store_true", help="force is_sample_data=false")
    a = ap.parse_args()
    D = Path(a.farm_dir)
    (D / "overlays").mkdir(exist_ok=True)

    gj_files = sorted(glob.glob(str(D / "farm_*.geojson")))
    if not gj_files:
        sys.exit("no farm_*.geojson found")
    gj = json.load(open(gj_files[0]))
    feats = gj["features"]
    farm_f = next(f for f in feats if f["properties"]["kind"] == "farm")
    zones = [f for f in feats if f["properties"]["kind"] == "zone"]
    neighbours = [f for f in feats if f["properties"]["kind"] == "neighbour"]
    farm_id = farm_f["properties"]["farm_id"]
    is_sample = (not a.real) and bool(farm_f["properties"].get("is_sample_data", False))
    areas = [("FARM", farm_f["geometry"])] + [(z["properties"]["zone_id"], z["geometry"]) for z in zones] + \
            [(n["properties"]["neighbour_id"], n["geometry"]) for n in neighbours]

    src_files = {"S2": sorted(glob.glob(str(D / "rasters" / "S2_indices_*.tif"))),
                 "S1": sorted(glob.glob(str(D / "rasters" / "S1_radar_*.tif")))}
    manifest_src, stats, overlay_layers, overlay_geo = {}, {}, {}, {}
    bbox = None

    for src, files in src_files.items():
        if not files:
            continue
        masks = None
        dates = []
        with rasterio.open(files[0]) as r0:
            bands = [d or f"band{i+1}" for i, d in enumerate(r0.descriptions)]
            W, H, tr = r0.width, r0.height, r0.transform
            b = r0.bounds
            res_m = abs(tr.e) * 110574.0
            pix_m = int(round(res_m / 5.0) * 5) or int(round(res_m))
            bounds = [[b.left, b.top], [b.right, b.top], [b.right, b.bottom], [b.left, b.bottom]]
            if bbox is None:
                bbox = [b.left, b.bottom, b.right, b.top]
            cols, rows = np.meshgrid(np.arange(W) + 0.5, np.arange(H) + 0.5)
            px, py = tr * (cols, rows)
            masks = {aid: poly_mask(px, py, g) for aid, g in areas}
        overlay_geo[src] = {"bounds": bounds, "width": W, "height": H}
        farm_m = masks["FARM"]
        for f in sorted(files):
            dt = date_of(f)
            with rasterio.open(f) as ds:
                arr = ds.read().astype("float64")
                nd = ds.nodata if ds.nodata is not None else -9999.0
            valid = (arr != nd) & np.isfinite(arr)
            entry = {"date": dt, "file": f"rasters/{Path(f).name}"}
            if src == "S2":
                ci = bands.index("CLOUD_MASK")
                cm = np.where(valid[ci], arr[ci], 1.0) > 0.5
                entry["cloud_fraction_farm"] = r4(cm[farm_m].mean()) if farm_m.any() else r4(cm.mean())
                entry["cloud_fraction_grid"] = r4(cm.mean())
            dates.append(entry)
            stats.setdefault(dt, {})
            for bi, bn in enumerate(bands):
                stats[dt][bn] = {}
                for aid, m in masks.items():
                    v = arr[bi][m & valid[bi]]
                    stats[dt][bn][aid] = stat(v, int(m.sum()))
                # overlay PNG
                units, pal = LAYER_META.get(bn, (src, "", "ndvi"))[1:]
                vals = arr[bi]
                vm = valid[bi]
                rgba = np.zeros((H, W, 4), np.uint8)
                if pal.startswith("mask"):
                    one = vm & (vals > 0.5)
                    rgba[one] = (*MASKS[pal], 160)
                    vmin, vmax = 0, 1
                else:
                    inf = vals[vm & farm_m]
                    if inf.size < 3:
                        inf = vals[vm]
                    if inf.size >= 3:
                        vmin, vmax = float(np.percentile(inf, 5)), float(np.percentile(inf, 95))
                    else:
                        vmin, vmax = FALLBACK_RANGE.get(bn, (0, 1))
                    if vmax - vmin < 1e-6:
                        vmax = vmin + 1e-3
                    t = np.clip((vals - vmin) / (vmax - vmin), 0, 1)
                    rgb = ramp_rgb(t, PALETTES[pal])
                    rgba[..., :3] = rgb
                    rgba[..., 3] = np.where(vm, 180, 0)
                rel = f"overlays/{src}_{bn}_{dt}.png"
                Image.fromarray(rgba).save(D / rel)
                L = overlay_layers.setdefault(bn, {"source": src, "units": units, "palette": pal, "dates": {}})
                L["dates"][dt] = {"file": rel, "vmin": round(vmin, 4), "vmax": round(vmax, 4)}
        ds_sorted = sorted(dates, key=lambda e: e["date"])
        dl = [date.fromisoformat(e["date"]) for e in ds_sorted]
        gaps = sorted((dl[i + 1] - dl[i]).days for i in range(len(dl) - 1))
        cadence = int(gaps[len(gaps) // 2]) if gaps else CADENCE_DEFAULT[src]
        info = {"pixel_size_m": pix_m, "cadence_days": cadence, "bands": bands, "dates": ds_sorted,
                "last_date": ds_sorted[-1]["date"]}
        if src == "S2":
            clear = [e["date"] for e in ds_sorted if e["cloud_fraction_farm"] <= 0.5]
            info["last_clear_date"] = clear[-1] if clear else None
        info["next_expected"] = (dl[-1] + timedelta(days=cadence)).isoformat()
        manifest_src[src] = info

    # fill fallback ranges for fully-cloudy dates are handled above (inf.size<3 -> nominal range)
    manifest = {"farm_id": farm_id, "crs": "EPSG:4326", "bbox": bbox, "boundary": Path(gj_files[0]).name,
                "weather": "weather_daily.csv", "zone_stats": "zone_stats.json", "overlays": "overlays/overlays.json",
                "sources": manifest_src, "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
                "is_sample_data": is_sample}
    zone_stats = {"farm_id": farm_id,
                  "zones": [{"zone_id": z["properties"]["zone_id"], "zone_name": z["properties"]["zone_name"]} for z in zones],
                  "areas": [aid for aid, _ in areas], "stats": {k: stats[k] for k in sorted(stats)}}
    ov = dict(overlay_geo)
    ov["layers"] = {k: overlay_layers[k] for k in LAYER_META if k in overlay_layers}
    for k in overlay_layers:
        ov["layers"].setdefault(k, overlay_layers[k])
    for L in ov["layers"].values():
        L["dates"] = dict(sorted(L["dates"].items()))
    (D / "manifest.json").write_text(json.dumps(manifest, indent=2))
    (D / "zone_stats.json").write_text(json.dumps(zone_stats, indent=1))
    (D / "overlays" / "overlays.json").write_text(json.dumps(ov, indent=1))
    print(f"derived files written to {D} ({sum(len(v) for v in src_files.values())} rasters)")
    if a.demo_logs:
        demo_logs(D, farm_id, zone_stats, manifest)


def demo_logs(D, farm_id, zs, manifest):
    """~25 FAKE log rows (contract section 4) for Team view before the Sheet is connected."""
    s1 = [e["date"] for e in manifest["sources"]["S1"]["dates"]]
    s2c = manifest["sources"]["S2"]["last_clear_date"]
    use = s1[-4:]
    users = ["u_demo", "u_demo2", "u_demo3"]
    rows = []

    def add(i, ts, action, zone="", layer="", rd="", shown="", answer="", note="", screen="water", user=None):
        rows.append({"event_id": str(uuid.uuid5(uuid.NAMESPACE_OID, f"demo-{i}")), "ts": ts, "user_id": user or users[i % 3],
                     "farm_id": farm_id, "screen": screen, "action": action, "zone": zone, "layer": layer, "reading_date": rd,
                     "value_shown": shown, "answer": answer, "note": note, "photo_url": "", "app_version": "0.1.0", "demo": True})

    def ts(d, h, m=0):
        return datetime.fromisoformat(d).replace(hour=h, minute=m, tzinfo=timezone.utc).isoformat().replace("+00:00", "Z")

    answers = ["right", "right", "wetter", "right", "right", "drier", "right", "right", "right", "wetter", "right", "drier"]
    i = 0
    for di, d in enumerate(use):
        nxt = (date.fromisoformat(d) + timedelta(days=1)).isoformat()
        for zi, z in enumerate(["Z1", "Z2", "Z3"]):
            v = zs["stats"][d]["SOIL_MOISTURE"][z]["mean"]
            add(i, ts(nxt, 5 + zi, 10 * di), "moisture_answer", z, "SOIL_MOISTURE", d, f"{classify(v)}|{v:.2f}", answers[i])
            i += 1
    claim_notes = [("true", ""), ("true", ""), ("not_true", "waterlogged"), ("true", ""), ("not_true", "other:mulch added"), ("true", "")]
    for k, (ans, note) in enumerate(claim_notes):
        d = s2c or use[-1]
        zone = "Z1" if k != 3 else "Z3"
        v = zs["stats"][d]["NDVI"][zone]["mean"] if d in zs["stats"] and "NDVI" in zs["stats"][d] else 0
        add(i, ts("2026-12-" + f"{9 + k:02d}", 4, 30), "claim_answer", zone, "NDVI", d, f"weaker_zone|{v:.2f}", ans, note, screen="crop")
        i += 1
    for k, (z, meth, rd) in enumerate([("Z1", "meter", "dry, about 11%"), ("Z2", "meter", "ok, about 21%"), ("Z3", "feel", "wet, watered 1 Dec"), ("Z1", "sensor", "dry, about 13%")]):
        add(i, ts("2026-12-" + f"{5 + 3 * k:02d}", 9), "field_check", z, "SOIL_MOISTURE", use[-2] if k < 3 else use[-1], "", "",
            json.dumps({"method": meth, "reading": rd, "checked_by": "team"}), screen="team", user="u_team")
        i += 1
    add(i, ts("2026-12-04", 6), "watered_prompt_answer", "Z3", "SOIL_MOISTURE", use[-2], "watered|0.26", "yes", screen="home"); i += 1
    for k in range(2):
        add(i, ts("2026-12-1" + str(k + 5), 5, 5), "view", screen="home"); i += 1
    rows.sort(key=lambda r: r["ts"])
    (D / "sample_logs.json").write_text(json.dumps(rows, indent=1))
    print(f"sample_logs.json: {len(rows)} rows")


if __name__ == "__main__":
    main()
