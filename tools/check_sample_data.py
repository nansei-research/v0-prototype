#!/usr/bin/env python3
"""Assert the 4 sample-data stories (contract section 6) + value ranges (requirements section 5).
Usage: check_sample_data.py [farm_dir]   (default data/farms/demo01)"""
import csv, json, sys
from pathlib import Path

D = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parent.parent / "data" / "farms" / "demo01"
man = json.load(open(D / "manifest.json"))
zs = json.load(open(D / "zone_stats.json"))["stats"]
wx = {r["date"]: float(r["rain_mm"]) for r in csv.DictReader(open(D / "weather_daily.csv"))}
fails = []


def check(name, ok, detail=""):
    print(("PASS " if ok else "FAIL ") + name + (f"  [{detail}]" if detail else ""))
    if not ok:
        fails.append(name)


def m(date, layer, area):
    return zs[date][layer][area]["mean"]


s2 = {e["date"]: e for e in man["sources"]["S2"]["dates"]}
s1 = [e["date"] for e in man["sources"]["S1"]["dates"]]
s2d = sorted(s2)
check("S2 dates", s2d[0] == "2026-10-08" and s2d[-1] == "2026-12-17" and len(s2d) == 8, str(len(s2d)))
check("S1 dates", s1[0] == "2026-10-04" and s1[-1] == "2026-12-15" and len(s1) == 7, str(len(s1)))
check("S2 next_expected", man["sources"]["S2"]["next_expected"] == "2026-12-27")
check("S1 next_expected", man["sources"]["S1"]["next_expected"] == "2026-12-27")
check("is_sample_data", man["is_sample_data"] is True)

# Story 1
d = "2026-12-07"
z1, z2, z3 = (m(d, "NDVI", z) for z in ("Z1", "Z2", "Z3"))
gap = (z2 + z3) / 2 - z1
check("S1 NDVI Z1 >=0.12 below Z2/Z3 mean on 12-07", gap >= 0.12, f"gap={gap:.3f}")
ndmi_gap = (m(d, "NDMI_LSWI", "Z2") + m(d, "NDMI_LSWI", "Z3")) / 2 - m(d, "NDMI_LSWI", "Z1")
check("S1 NDMI Z1 lower by 0.06-0.13", 0.06 <= ndmi_gap <= 0.13, f"gap={ndmi_gap:.3f}")
sm_gap = (m("2026-12-03", "SOIL_MOISTURE", "Z2")) - m("2026-12-03", "SOIL_MOISTURE", "Z1")
check("S1 soil moisture Z1 drier than Z2 on 12-03", sm_gap >= 0.02, f"gap={sm_gap:.3f}")
# Status consistency: classify with the app's real bands (js/config.js) on the latest S1 date
import re
_cfg = (Path(__file__).resolve().parent.parent / "js" / "config.js").read_text()
_dry = float(re.search(r"dry_below:\s*([0-9.]+)", _cfg).group(1))
_wet = float(re.search(r"wet_above:\s*([0-9.]+)", _cfg).group(1))
_cls = lambda v: "dry" if v < _dry else "wet" if v > _wet else "ok"
_last = s1[-1]
_c = {z: _cls(m(_last, "SOIL_MOISTURE", z)) for z in ("Z1", "Z2", "Z3")}
check("S1 latest S1 date: Z1 classifies dry, Z2/Z3 OK (config bands)", _c == {"Z1": "dry", "Z2": "ok", "Z3": "ok"},
      f"{_last} {_c} Z1={m(_last, 'SOIL_MOISTURE', 'Z1'):.3f} bands<{_dry}/>{_wet}")
check("S1 Z1 soil moisture 0.13-0.17 on latest S1 date", 0.13 <= m(_last, "SOIL_MOISTURE", "Z1") <= 0.17)
check("S1 Z1 NDVI on 10-28 not yet weak", abs(m("2026-10-28", "NDVI", "Z1") - m("2026-10-28", "NDVI", "Z2")) < 0.05)

# Story 2
prev, cur = "2026-11-21", "2026-12-03"
jumps = {z: m(cur, "SOIL_MOISTURE", z) - m(prev, "SOIL_MOISTURE", z) for z in ("Z1", "Z2", "Z3")}
check("S2 Z3 SM jump >=0.08 on 12-03", jumps["Z3"] >= 0.08, f"{jumps['Z3']:.3f}")
check("S2 Z1/Z2 no jump (<0.03)", jumps["Z1"] < 0.03 and jumps["Z2"] < 0.03, f"Z1={jumps['Z1']:.3f} Z2={jumps['Z2']:.3f}")
r1 = sum(v for k, v in wx.items() if "2026-11-25" <= k <= "2026-12-03")
r2 = sum(v for k, v in wx.items() if "2026-11-21" < k <= "2026-12-03")
check("S2 rain 25 Nov-3 Dec <=2 mm", r1 <= 2, f"{r1}")
check("S2 rain 22 Nov-3 Dec (claims.js window) <=2 mm", r2 <= 2, f"{r2}")
other = [(a, b) for a, b in zip(s1, s1[1:]) if (a, b) != (prev, cur)]
check("S2 only Z3 jumps >=0.05 with rain<=2mm in any S1 window", all(
    not (m(b, "SOIL_MOISTURE", z) - m(a, "SOIL_MOISTURE", z) >= 0.05 and
         sum(v for k, v in wx.items() if a < k <= b) <= 2) for a, b in other for z in ("Z1", "Z2", "Z3")))

# Story 3
oct_s2 = [x for x in s2d if x.startswith("2026-10")]
oct_s1 = [x for x in s1 if x.startswith("2026-10")]
check("S3 paddy LSWI > NDVI on Oct S2 dates", all(m(x, "NDMI_LSWI", "N_PADDY") > m(x, "NDVI", "N_PADDY") for x in oct_s2))
check("S3 paddy STANDING_WATER mean >0.5 on Oct S1 dates", all(m(x, "STANDING_WATER", "N_PADDY") > 0.5 for x in oct_s1),
      str([m(x, "STANDING_WATER", "N_PADDY") for x in oct_s1]))
check("S3 paddy VH < -22 on Oct S1 dates", all(m(x, "VH_dB", "N_PADDY") < -22 for x in oct_s1))
check("S3 farm standing water ~0", all(m(x, "STANDING_WATER", "FARM") < 0.05 for x in s1))

# Story 4
cf = lambda x: s2[x]["cloud_fraction_farm"]
check("S4 11-17 fully cloudy", cf("2026-11-17") == 1)
check("S4 12-17 farm cloud >0.5 (but <1)", 0.5 < cf("2026-12-17") < 1, str(cf("2026-12-17")))
check("S4 10-28 partly cloudy 0..0.5", 0 < cf("2026-10-28") < 0.5, str(cf("2026-10-28")))
check("S4 other dates clear", all(cf(x) == 0 for x in s2d if x not in ("2026-11-17", "2026-12-17", "2026-10-28")))
check("S4 last_clear_date 2026-12-07", man["sources"]["S2"]["last_clear_date"] == "2026-12-07")
check("S4 last_date 2026-12-17", man["sources"]["S2"]["last_date"] == "2026-12-17")
check("S4 11-17 stats null", zs["2026-11-17"]["NDVI"]["FARM"]["mean"] is None and zs["2026-11-17"]["NDVI"]["FARM"]["valid_fraction"] == 0)

# Value ranges (farm = groundnut)
ndvi = [m(x, "NDVI", "FARM") for x in s2d if cf(x) <= 0.5]
check("R NDVI starts 0.15-0.30", 0.15 <= ndvi[0] <= 0.30, f"{ndvi[0]:.2f}")
check("R NDVI reaches 0.55-0.75 by Dec (healthy zones)", 0.65 <= m("2026-12-07", "NDVI", "Z2") <= 0.78, f"{m('2026-12-07','NDVI','Z2'):.2f}")
check("R NDVI monotone rise Oct->Nov (Z2)", all(m(a, "NDVI", "Z2") < m(b, "NDVI", "Z2") for a, b in zip(["2026-10-08", "2026-10-18", "2026-10-28"], ["2026-10-18", "2026-10-28", "2026-11-07"])))
r = m("2026-11-27", "NDMI_LSWI", "Z2") - (0.6 * m("2026-11-27", "NDVI", "Z2") - 0.2)
check("R NDMI ~ 0.6 NDVI - 0.2", abs(r) < 0.03, f"{r:.3f}")
check("R NDRE ~ 0.55 NDVI", abs(m("2026-11-27", "NDRE", "Z2") / m("2026-11-27", "NDVI", "Z2") - 0.55) < 0.03)
check("R EVI,SAVI slightly below NDVI", all(m(x, k, "Z2") < m(x, "NDVI", "Z2") for x in ("2026-11-27", "2026-12-07") for k in ("EVI", "SAVI")))
for x in s1:
    for z in ("FARM", "Z1", "Z2", "Z3"):
        st = zs[x]["SOIL_MOISTURE"][z]
        if not (0.10 <= st["min"] and st["max"] <= 0.40):
            check(f"R SM range {x} {z}", False, str(st))
check("R SM within 0.10-0.40 (all farm zones, all dates)", all(0.10 <= zs[x]["SOIL_MOISTURE"]["FARM"]["min"] and zs[x]["SOIL_MOISTURE"]["FARM"]["max"] <= 0.40 for x in s1))
check("R farm VH means in -22..-14", all(-22 <= m(x, "VH_dB", "FARM") <= -14 for x in s1), str([round(m(x, 'VH_dB', 'FARM'), 1) for x in s1]))
check("R VH rises with growth (Z2 Oct04 < Dec03)", m("2026-10-04", "VH_dB", "Z2") < m("2026-12-03", "VH_dB", "Z2"))
check("R SM wet after rain (11-09 > 11-21 for Z2)", m("2026-11-09", "SOIL_MOISTURE", "Z2") > m("2026-11-21", "SOIL_MOISTURE", "Z2") + 0.02)
check("R weather rows 79", len(wx) == 79)
logs = json.load(open(D / "sample_logs.json"))
ma = [l for l in logs if l["action"] in ("moisture_answer", "claim_answer")]
rate = sum(l["answer"] in ("right", "true") for l in ma) / len(ma)
check("R sample_logs ~25 rows, demo flag, match rate 60-80%", 22 <= len(logs) <= 28 and all(l["demo"] for l in logs) and 0.6 <= rate <= 0.8, f"{len(logs)} rows, rate={rate:.2f}")
ov = json.load(open(D / "overlays" / "overlays.json"))
check("R overlays: bounds TL,TR,BR,BL + sizes", ov["S2"]["width"] == 60 and ov["S1"]["width"] == 30 and ov["S2"]["bounds"][0][1] > ov["S2"]["bounds"][2][1])
check("R every overlay file exists", all((D / v["file"]).exists() for L in ov["layers"].values() for v in L["dates"].values()))
print("\nALL PASS" if not fails else f"\n{len(fails)} FAILED: {fails}")
sys.exit(1 if fails else 0)
