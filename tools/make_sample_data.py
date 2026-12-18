#!/usr/bin/env python3
"""Generate FAKE raw sample data for demo farm `demo01` (contract section 3, RAW files only),
then call build_derived.py --demo-logs to make the derived files.

Run:  tools/.venv/bin/python tools/make_sample_data.py [out_dir]
Deterministic (fixed seeds). Nothing here is a real farm: location is a fictional spot.
"""
import csv, json, subprocess, sys
from datetime import date, timedelta
from math import cos, sin, radians, exp
from pathlib import Path

import numpy as np
import rasterio
from rasterio.transform import from_bounds

HERE = Path(__file__).resolve().parent
OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else HERE.parent / "data" / "farms" / "demo01"
FARM_ID = "demo01"
LON0, LAT0 = 79.73, 11.91
M_LAT = 110574.0
M_LON = 111320.0 * cos(radians(LAT0))
HALF = 300.0
TH = radians(10)           # fields are rotated 10 degrees from north
C, S = cos(TH), sin(TH)
NODATA = -9999.0
SOWN = date(2026, 10, 1)

S2_DATES = [date(2026, 12, 17) - timedelta(days=10 * i) for i in range(7, -1, -1)]
S1_DATES = [date(2026, 12, 15) - timedelta(days=12 * i) for i in range(6, -1, -1)]
DAYS = [date(2026, 10, 1) + timedelta(days=i) for i in range((date(2026, 12, 18) - date(2026, 10, 1)).days + 1)]

# ---------- geometry (rectangles in rotated field frame u,v, metres) ----------
FARM = (-75, 75, -54, 54)            # 150 x 108 m = 4.0 acres
Z3 = (-75, -25, -54, 54)
Z1 = (-25, 75, 0, 54)
Z2 = (-25, 75, -54, 0)
PADDY = (82, 230, -75, 85)
FALLOW = (-100, 45, 62, 150)
ROAD_H = (-500, 500, -96, -88)
ROAD_V = (-130, -122, -500, 500)
BUILDINGS = [(-115, -100, -84, -70), (140, 153, -122, -108)]
POND = (170.0, -190.0, 20.0)


def xy_to_uv(x, y):
    return x * C + y * S, -x * S + y * C


def uv_to_xy(u, v):
    return u * C - v * S, u * S + v * C


def uv_to_lonlat(u, v):
    x, y = uv_to_xy(u, v)
    return LON0 + x / M_LON, LAT0 + y / M_LAT


def inr(u, v, r):
    return (u >= r[0]) & (u < r[1]) & (v >= r[2]) & (v < r[3])


def grow(r, m):
    return (r[0] - m, r[1] + m, r[2] - m, r[3] + m)


def grid_xy(n):
    step = 2 * HALF / n
    xs = -HALF + (np.arange(n) + 0.5) * step
    ys = HALF - (np.arange(n) + 0.5) * step
    return np.meshgrid(xs, ys)


# ---------- static landscape ----------
_r = np.random.RandomState(7)
N_SEEDS = 45
SEED_UV = _r.uniform(-340, 340, size=(N_SEEDS, 2))
SEED_TYPE = _r.choice(["crop", "young", "bare"], size=N_SEEDS, p=[0.35, 0.3, 0.35])
SEED_OFF = _r.uniform(-0.05, 0.05, N_SEEDS)
SEED_SHIFT = _r.uniform(-12, 12, N_SEEDS)
TREES = [(_r.uniform(-290, 290), _r.uniform(-290, 290), _r.uniform(6, 15)) for _ in range(20)]
TREES += [(float(u), -102.0, 5.0) for u in range(-280, 290, 28)]       # tree row along the road
WAVES = [[(_r.uniform(1 / 350, 1 / 100), _r.uniform(-1 / 350, 1 / 350), _r.uniform(0, 6.28), _r.uniform(0.5, 1))
          for _ in range(5)] for _ in range(3)]


def smooth(x, y, k):
    tot = sum(a for *_, a in WAVES[k])
    return sum(a * np.sin(2 * np.pi * (kx * x + ky * y) + ph) for kx, ky, ph, a in WAVES[k]) / tot


(BG_CROP, BG_YOUNG, BG_BARE, TREE, ROAD, BUILD, POND_C, BUND, CZ1, CZ2, CZ3, CPADDY, CFALLOW) = range(13)
VEG = [BG_CROP, BG_YOUNG, BG_BARE, TREE, BUND, CZ1, CZ2, CZ3, CPADDY, CFALLOW]


class Land:
    def __init__(self, n):
        self.n = n
        X, Y = grid_xy(n)
        self.X, self.Y = X, Y
        u, v = xy_to_uv(X, Y)
        self.u, self.v = u, v
        d2 = (u[..., None] - SEED_UV[:, 0]) ** 2 + (v[..., None] - SEED_UV[:, 1]) ** 2
        cell = d2.argmin(-1)
        self.cell = cell
        cls = np.where(SEED_TYPE[cell] == "crop", BG_CROP, np.where(SEED_TYPE[cell] == "young", BG_YOUNG, BG_BARE))
        for r in (FARM, PADDY, FALLOW):
            cls[inr(u, v, grow(r, 7)) & ~inr(u, v, r)] = BUND
        cls[inr(u, v, FALLOW)] = CFALLOW
        cls[inr(u, v, PADDY)] = CPADDY
        cls[inr(u, v, Z1)] = CZ1
        cls[inr(u, v, Z2)] = CZ2
        cls[inr(u, v, Z3)] = CZ3
        free = np.isin(cls, [BG_CROP, BG_YOUNG, BG_BARE, BUND])
        for (tu, tv, tr) in TREES:
            cls[((u - tu) ** 2 + (v - tv) ** 2 < tr * tr) & free] = TREE
        cls[inr(u, v, ROAD_H) | inr(u, v, ROAD_V)] = ROAD
        for b in BUILDINGS:
            cls[inr(u, v, b)] = BUILD
        cls[(u - POND[0]) ** 2 + (v - POND[1]) ** 2 < POND[2] ** 2] = POND_C
        self.cls = cls
        self.off = SEED_OFF[cell]
        self.shift = SEED_SHIFT[cell]
        self.sf_veg = smooth(X, Y, 0)
        self.sf_sm = smooth(X, Y, 1)
        self.sf_flood = smooth(X, Y, 2)
        self.farm = inr(u, v, FARM)


def sig(x):
    return 1 / (1 + np.exp(-x))


def groundnut(d):
    return 0.18 + 0.54 * sig((d - 26) / 7.0)


def ramp(d, start=42.0, end=67.0):
    t = np.clip((d - start) / (end - start), 0, 1)
    return t * t * (3 - 2 * t)


def paddy_ndvi(d):
    return 0.10 + 0.55 * sig((d - 50) / 12.0)


def flood_frac(d):
    return float(np.clip(1 - (d - 30) / 15.0, 0, 1))


def clean_ndvi(L, d):
    """Noise-free NDVI at day-offset d (days since 1 Oct)."""
    n = np.zeros_like(L.sf_veg)
    c = L.cls
    veg = 0.025 * L.sf_veg
    n[c == CZ1] = groundnut(d) - 0.16 * ramp(d)
    n[c == CZ2] = groundnut(d) + 0.01
    n[c == CZ3] = groundnut(d) - 0.005
    n[c == CPADDY] = paddy_ndvi(d)
    n[c == CFALLOW] = 0.13 + 0.10 * sig((d - 40) / 10.0)
    m = c == BG_CROP
    n[m] = 0.62 + 0.04 * np.sin(d / 20.0)
    m = c == BG_YOUNG
    n[m] = groundnut(d - L.shift[m])
    n[c == BG_BARE] = 0.11 + 0.04 * sig((d - 35) / 8.0)
    n[c == TREE] = 0.80
    n[c == ROAD] = 0.09
    n[c == BUILD] = 0.08
    n[c == POND_C] = -0.08
    n[c == BUND] = 0.30
    bg = np.isin(c, [BG_CROP, BG_YOUNG, BG_BARE])
    n = n + np.where(bg, L.off, 0) + np.where(np.isin(c, VEG), veg, 0)
    return n


# ---------- weather + moisture model ----------
RAIN = {
    (10, 4): 3, (10, 11): 12, (10, 12): 28, (10, 13): 35, (10, 14): 10,
    (10, 22): 15, (10, 23): 40, (10, 24): 18, (10, 30): 6,
    (11, 3): 22, (11, 4): 45, (11, 5): 30, (11, 6): 12, (11, 7): 5,
    (11, 18): 1.2, (11, 29): 0.8,
    (12, 9): 8, (12, 10): 22, (12, 11): 6, (12, 16): 1.5,
}


def make_weather():
    rng = np.random.RandomState(3)
    rows = []
    for d in DAYS:
        rain = float(RAIN.get((d.month, d.day), 0.0))
        k = (d - date(2026, 10, 1)).days
        tmax = 32.5 - 3.0 * k / 78 + rng.normal(0, 0.6) - 0.25 * min(rain, 12)
        tmin = 24.5 - 2.5 * k / 78 + rng.normal(0, 0.5)
        rows.append((d, rain, round(tmax, 1), round(tmin, 1)))
    return rows


def sm_series(rain, floor_fn, tau_fn, irrigation=None, s0=0.22, ceil=0.38):
    s, out = s0, []
    for i, d in enumerate(DAYS):
        fl, tau = floor_fn(i), tau_fn(i)
        s = fl + (s - fl) * exp(-1.0 / tau)
        if rain[i] > 0:
            s += (ceil - s) * (1 - exp(-rain[i] / 22.0))
        if irrigation and d in irrigation:
            s = min(ceil, s + irrigation[d])
        out.append(s)
    return np.array(out)


def profiles(weather):
    rain = [w[1] for w in weather]
    one = lambda v: (lambda i: v)
    prof = {
        "crop": sm_series(rain, one(0.20), one(4.5)),
        "bare": sm_series(rain, one(0.12), one(3.5)),
        "z1": sm_series(rain, lambda i: 0.20 - 0.07 * ramp(i), lambda i: 4.5 - 2.7 * ramp(i)),
        "z3": sm_series(rain, one(0.20), one(4.5), irrigation={date(2026, 12, 1): 0.20}),
    }
    return prof


# ---------- scene synthesis ----------
def farm_mask_for(L):
    return L.farm


def make_s2(L, dt, rng):
    d = (dt - SOWN).days
    base = clean_ndvi(L, d)
    n = L.n
    ndvi = base + rng.normal(0, 0.02, base.shape)
    c = L.cls
    f = flood_frac(d)
    lswi = 0.6 * ndvi - 0.2
    pad = c == CPADDY
    lswi = np.where(pad, f * (ndvi + 0.18) + (1 - f) * lswi, lswi)
    lswi = np.where(c == POND_C, 0.30, lswi) + rng.normal(0, 0.012, base.shape)
    ndre = 0.55 * ndvi + rng.normal(0, 0.01, base.shape)
    evi = 0.85 * ndvi - 0.02 + rng.normal(0, 0.012, base.shape)
    savi = 0.93 * ndvi + rng.normal(0, 0.008, base.shape)
    bands = [ndvi, lswi, ndre, evi, savi]
    cloud = np.zeros(base.shape, bool)
    if dt == date(2026, 11, 17):
        cloud[:] = True
    elif dt in (date(2026, 10, 28), date(2026, 12, 17)):
        target = 0.22 if dt.month == 10 else 0.65
        ph = 1.7 if dt.month == 10 else 4.1
        fld = (np.sin(2 * np.pi * (L.X * 1 / 520 + L.Y * 1 / 900) + ph)
               + 0.6 * np.sin(2 * np.pi * (L.X * -1 / 330 + L.Y * 1 / 410) + ph * 2)
               + 0.15 * rng.normal(size=base.shape))
        thr = np.quantile(fld[L.farm], 1 - target)
        cloud = fld > thr
    out = [np.where(cloud, NODATA, b).astype("float32") for b in bands]
    out.append(cloud.astype("float32"))
    return out


def make_s1(L, dt, rng, prof):
    d = (dt - SOWN).days
    i = d
    base = clean_ndvi(L, d)
    c = L.cls
    f = flood_frac(d)
    crop, bare, z1, z3 = (prof[k][i] for k in ("crop", "bare", "z1", "z3"))
    sm = np.full(base.shape, crop)
    sm[c == CZ1] = z1
    sm[c == CZ3] = z3
    sm[c == CZ2] = crop
    for k in (BG_BARE, CFALLOW, ROAD, BUILD):
        sm[c == k] = bare
    sm = np.where(c == CPADDY, f * 0.40 + (1 - f) * crop, sm)
    sm[c == POND_C] = 0.40
    sm = sm + 0.015 * L.sf_sm + rng.normal(0, 0.02, sm.shape)
    sm = np.clip(sm, 0.10, 0.40)
    vh = -20.5 + 5.5 * (np.clip(base, 0.1, 0.75) - 0.2) / 0.5 + 12 * (sm - 0.2)
    vh = np.where(c == CPADDY, f * -25.5 + (1 - f) * vh, vh)
    vh[c == POND_C] = -27.0
    vh[c == ROAD] = -21.0
    vh[c == BUILD] = -11.0
    vh[c == TREE] = -14.5
    vh = vh + rng.normal(0, 1.0, vh.shape)
    vh = np.clip(vh, -30.0, -10.0)
    sw = (np.where(c == CPADDY, f + 0.5 * 0.5 * L.sf_flood + rng.normal(0, 0.1, sm.shape), 0) > 0.5)
    sw[c == POND_C] = True
    return [sm.astype("float32"), vh.astype("float32"), sw.astype("float32")]


def write_tif(path, arrs, names):
    n = arrs[0].shape[0]
    tr = from_bounds(*BOUNDS, n, n)
    with rasterio.open(path, "w", driver="GTiff", height=n, width=n, count=len(arrs), dtype="float32",
                       crs="EPSG:4326", transform=tr, nodata=NODATA, compress="deflate") as dst:
        for i, a in enumerate(arrs, 1):
            dst.write(a, i)
        dst.descriptions = tuple(names)
        dst.update_tags(SAMPLE_DATA="true")


# bounds of the grid in lon/lat
BOUNDS = (LON0 - HALF / M_LON, LAT0 - HALF / M_LAT, LON0 + HALF / M_LON, LAT0 + HALF / M_LAT)


def ring(rect):
    u0, u1, v0, v1 = rect
    pts = [uv_to_lonlat(u, v) for u, v in ((u0, v0), (u1, v0), (u1, v1), (u0, v1), (u0, v0))]
    return [[[round(a, 7), round(b, 7)] for a, b in pts]]


def write_geojson(path):
    acres = round((FARM[1] - FARM[0]) * (FARM[3] - FARM[2]) / 4046.86, 1)
    feats = [{"type": "Feature", "properties": {"kind": "farm", "farm_id": FARM_ID, "name": "Demo Farm 1",
                                               "crop": "groundnut", "sown_date": "2026-10-01", "acres": acres,
                                               "is_sample_data": True},
              "geometry": {"type": "Polygon", "coordinates": ring(FARM)}}]
    for zid, zname, r in (("Z1", "North-East", Z1), ("Z2", "South", Z2), ("Z3", "West", Z3)):
        feats.append({"type": "Feature", "properties": {"kind": "zone", "farm_id": FARM_ID, "zone_id": zid, "zone_name": zname},
                      "geometry": {"type": "Polygon", "coordinates": ring(r)}})
    feats.append({"type": "Feature", "properties": {"kind": "neighbour", "neighbour_id": "N_PADDY", "name": "Paddy field (neighbour)", "land_use": "paddy"},
                  "geometry": {"type": "Polygon", "coordinates": ring(PADDY)}})
    feats.append({"type": "Feature", "properties": {"kind": "neighbour", "neighbour_id": "N_FALLOW", "name": "Fallow plot (neighbour)", "land_use": "fallow"},
                  "geometry": {"type": "Polygon", "coordinates": ring(FALLOW)}})
    path.write_text(json.dumps({"type": "FeatureCollection", "features": feats}, indent=1))


def main():
    (OUT / "rasters").mkdir(parents=True, exist_ok=True)
    weather = make_weather()
    with open(OUT / "weather_daily.csv", "w", newline="") as fh:
        w = csv.writer(fh)
        w.writerow(["date", "rain_mm", "tmax_c", "tmin_c"])
        for d, r, tx, tn in weather:
            w.writerow([d.isoformat(), r, tx, tn])
    write_geojson(OUT / f"farm_{FARM_ID}.geojson")
    L2, L1 = Land(60), Land(30)
    prof = profiles(weather)
    for dt in S2_DATES:
        rng = np.random.RandomState(1000 + dt.toordinal() % 1000)
        write_tif(OUT / "rasters" / f"S2_indices_{dt}.tif", make_s2(L2, dt, rng),
                  ["NDVI", "NDMI_LSWI", "NDRE", "EVI", "SAVI", "CLOUD_MASK"])
    for dt in S1_DATES:
        rng = np.random.RandomState(2000 + dt.toordinal() % 1000)
        write_tif(OUT / "rasters" / f"S1_radar_{dt}.tif", make_s1(L1, dt, rng, prof),
                  ["SOIL_MOISTURE", "VH_dB", "STANDING_WATER"])
    print(f"raw files written to {OUT}")
    subprocess.check_call([sys.executable, str(HERE / "build_derived.py"), str(OUT), "--demo-logs"])


if __name__ == "__main__":
    main()
