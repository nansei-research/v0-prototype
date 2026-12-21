#!/usr/bin/env python3
"""KML from Google Maps / Earth + the plot sheet -> data/farms/<farm_id>/farm_<farm_id>.geojson (contract section 3).

Stdlib only. Usage:
    python3 tools/kml_to_farm.py --kml f01.kml --plots plots.csv --farm-id f01 [--name "Farm 1"] [--today 2026-12-21]

KML convention (agreed 19 Dec, one file per farm, shapes only):
    "farm"    the full farm outline (exactly one)
    "plot 1", "plot 2", ...   one polygon per plot, inside the outline
    "pond", "pond 2", ...     ponds: cut out of the farm and the plots (a hole), so they never enter a reading
Plot sheet (CSV export of the Google Sheet tab), one row per plot and change:
    farm_id, plot, crop, sown, water, from
    The row in force for a plot = the latest `from` on or before --today. A crop or sowing change is a new row, not an edit.
Names and phone numbers are never read from or written by this script.

Then run tools/build_derived.py on the farm folder once its rasters are in place.
"""
import argparse, csv, json, re, sys, xml.etree.ElementTree as ET
from datetime import date
from pathlib import Path


def local(tag):
    return tag.rsplit('}', 1)[-1]


def ring(text):
    pts = []
    for tok in (text or '').split():
        parts = tok.split(',')
        if len(parts) >= 2:
            pts.append([round(float(parts[0]), 7), round(float(parts[1]), 7)])
    if len(pts) >= 3 and pts[0] != pts[-1]:
        pts.append(pts[0])
    return pts


def polygons(placemark):
    """All polygons in a placemark as [[outer, hole, ...], ...]."""
    out = []
    for poly in placemark.iter():
        if local(poly.tag) != 'Polygon':
            continue
        rings = []
        for b in poly:
            kind = local(b.tag)
            if kind not in ('outerBoundaryIs', 'innerBoundaryIs'):
                continue
            for c in b.iter():
                if local(c.tag) == 'coordinates':
                    r = ring(c.text)
                    if len(r) >= 4:
                        rings.append((kind, r))
        outer = [r for k, r in rings if k == 'outerBoundaryIs']
        if outer:
            out.append([outer[0]] + [r for k, r in rings if k == 'innerBoundaryIs'])
    return out


def ccw(r):
    a = sum(r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1] for i in range(len(r) - 1))
    return r if a > 0 else r[::-1]


def cw(r):
    return ccw(r)[::-1]


def inside(pt, r):
    x, y, c = pt[0], pt[1], False
    for i in range(len(r) - 1):
        (x1, y1), (x2, y2) = r[i], r[i + 1]
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
            c = not c
    return c


def seg_dist(p, a, b):
    """Distance in degrees (latitude-scaled) from point p to segment ab."""
    import math
    k = math.cos(math.radians(p[1]))
    px, py, ax, ay, bx, by = p[0] * k, p[1], a[0] * k, a[1], b[0] * k, b[1]
    dx, dy = bx - ax, by - ay
    t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy or 1e-30)))
    return math.hypot(px - ax - t * dx, py - ay - t * dy)


OUTSIDE_TOL = 3e-5   # about 3 m: drawing on a phone is not more precise than that


def outside(pt, r):
    return not inside(pt, r) and min(seg_dist(pt, r[i], r[i + 1]) for i in range(len(r) - 1)) > OUTSIDE_TOL


def geometry(polys):
    polys = [[ccw(p[0])] + [cw(h) for h in p[1:]] for p in polys]
    return {'type': 'Polygon', 'coordinates': polys[0]} if len(polys) == 1 else {'type': 'MultiPolygon', 'coordinates': polys}


def slug(name):
    return re.sub(r'[^a-z0-9]+', '-', name.strip().lower()).strip('-') or 'plot'


def sheet_rows(path, farm_id, today):
    """plot name (lower case) -> the row in force today."""
    best = {}
    with open(path, newline='', encoding='utf-8-sig') as f:
        for r in csv.DictReader(f):
            r = {k.strip().lower(): (v or '').strip() for k, v in r.items() if k}
            if r.get('farm_id') != farm_id or not r.get('plot'):
                continue
            frm = r.get('from') or '0000-00-00'
            if frm > today:
                continue
            k = r['plot'].lower()
            if k not in best or frm >= best[k].get('from', ''):
                best[k] = r
    return best


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--kml', required=True)
    ap.add_argument('--plots', help='CSV export of the plot sheet')
    ap.add_argument('--farm-id', required=True)
    ap.add_argument('--name', help='farm display name (default: the farm id; no personal names)')
    ap.add_argument('--today', default=date.today().isoformat())
    ap.add_argument('--out', help='output path (default data/farms/<farm_id>/farm_<farm_id>.geojson)')
    a = ap.parse_args()

    root = ET.parse(a.kml).getroot()
    farm, plots, ponds, skipped = None, [], [], []
    for pm in root.iter():
        if local(pm.tag) != 'Placemark':
            continue
        name = next((c.text or '' for c in pm if local(c.tag) == 'name'), '').strip()
        polys = polygons(pm)
        if not polys:
            skipped.append(name or '(no name)')
            continue
        low = name.lower()
        if low == 'farm':
            if farm is not None:
                sys.exit('Two shapes are named "farm". Keep one full outline.')
            farm = polys
        elif low.startswith('pond'):
            ponds.extend(polys)
        else:
            plots.append((name, polys))
    if farm is None:
        unnamed = [(n, p) for n, p in plots]
        if len(unnamed) == 1:          # a file with a single shape (e.g. drawn before the naming rule): it is the outline
            print(f'No shape named "farm": using the only shape ("{unnamed[0][0] or "no name"}") as the farm outline.')
            farm, plots = unnamed[0][1], []
        else:
            sys.exit('No shape named "farm" (the full farm outline) in ' + a.kml)

    # ponds become holes in the farm and in any plot that contains them
    def cut(polys):
        out = []
        for p in polys:
            holes = [pd[0] for pd in ponds if inside(pd[0][0], p[0])]
            out.append(p + holes)
        return out

    rows = sheet_rows(a.plots, a.farm_id, a.today) if a.plots else {}
    feats, warn = [], []
    mapped = [rows[n.lower()] for n, _ in plots if n.lower() in rows]
    crops = [r.get('crop') for r in mapped if r.get('crop')]
    sowns = sorted(r.get('sown') for r in mapped if r.get('sown'))
    feats.append({'type': 'Feature', 'geometry': geometry(cut(farm)), 'properties': {
        'kind': 'farm', 'farm_id': a.farm_id, 'name': a.name or a.farm_id,
        'crop': max(set(crops), key=crops.count) if crops else '', 'sown_date': sowns[0] if sowns else ''}})
    seen = set()
    for name, polys in plots:
        zid = slug(name)
        if zid in seen:
            sys.exit(f'Two plots are named "{name}". Every plot needs its own name.')
        seen.add(zid)
        if any(outside(pt, farm[0][0]) for p in polys for pt in p[0][:-1]):
            warn.append(f'{name}: part of it lies outside the farm outline')
        r = rows.get(name.lower(), {})
        if a.plots and not r:
            warn.append(f'{name}: no row in the plot sheet for {a.farm_id} (crop and sowing date unknown)')
        feats.append({'type': 'Feature', 'geometry': geometry(cut(polys)), 'properties': {
            'kind': 'zone', 'farm_id': a.farm_id, 'zone_id': zid, 'zone_name': name,
            'crop': r.get('crop', ''), 'sown': r.get('sown', ''), 'water': r.get('water', ''), 'sheet_from': r.get('from', '')}})
    for k in rows:
        if slug(k) not in seen:
            warn.append(f'sheet row "{k}" has no shape with that name in the KML')

    out = Path(a.out or f'data/farms/{a.farm_id}/farm_{a.farm_id}.geojson')
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps({'type': 'FeatureCollection', 'features': feats}, indent=1))
    print(f'{out}: farm outline, {len(plots)} plot(s), {len(ponds)} pond(s) cut out' + (f', ignored (not polygons): {", ".join(skipped)}' if skipped else ''))
    for w in warn:
        print('WARNING', w)


if __name__ == '__main__':
    main()
