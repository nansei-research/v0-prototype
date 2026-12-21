#!/usr/bin/env python3
"""One-band index GeoTIFFs (any projection, e.g. UTM from the pipeline) -> rasters/S2_indices_<date>.tif (contract section 3).

Usage (tools/.venv):
    python tools/import_s2_indices.py data/farms/f01 --date 2026-06-03 --NDVI path/ndvi.tif [--NDMI_LSWI x.tif] [--NDRE x.tif] [--CI_RE x.tif]
        [--cloud path/cloudmask.tif]

- Reprojects to EPSG:4326 on a grid of the same pixel size (nearest neighbour, so squares stay squares, values unchanged).
- Writes the bands that were given, with band descriptions, nodata -9999, plus CLOUD_MASK (from --cloud, else 0 = clear
  wherever any index has a value). The app reads bands by name, so missing indices simply show as "not available".
- Reflectance offset (processing baseline 04.00+) must already be applied by the pipeline; this script does not touch values.
"""
import argparse
from pathlib import Path

import numpy as np
import rasterio
from rasterio.warp import calculate_default_transform, reproject, Resampling

ORDER = ['NDVI', 'NDMI_LSWI', 'NDRE', 'EVI', 'SAVI', 'CI_RE']
ND = -9999.0


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('farm_dir')
    ap.add_argument('--date', required=True)
    for b in ORDER:
        ap.add_argument('--' + b)
    ap.add_argument('--cloud', help='0/1 cloud mask GeoTIFF on the same grid as the first index')
    a = ap.parse_args()
    given = [(b, getattr(a, b)) for b in ORDER if getattr(a, b)]
    if not given:
        ap.error('give at least one index file, e.g. --NDVI ndvi.tif')

    with rasterio.open(given[0][1]) as ref:
        dst_tr, W, H = calculate_default_transform(ref.crs, 'EPSG:4326', ref.width, ref.height, *ref.bounds)
        src_crs, src_tr = ref.crs, ref.transform

    def warp(path, nodata):
        with rasterio.open(path) as r:
            src = r.read(1).astype('float32')
            nd = r.nodata if r.nodata is not None else nodata
            out = np.full((H, W), nodata, 'float32')
            reproject(src, out, src_transform=r.transform, src_crs=r.crs, src_nodata=nd,
                      dst_transform=dst_tr, dst_crs='EPSG:4326', dst_nodata=nodata, resampling=Resampling.nearest)
        return out

    bands, names = [], []
    for b, path in given:
        bands.append(warp(path, ND)); names.append(b)
    any_valid = np.any([x != ND for x in bands], axis=0)
    if a.cloud:
        cm = warp(a.cloud, ND)
        cloud = np.where(cm == ND, ND, (cm > 0.5).astype('float32'))
        for x in bands:
            x[cloud == 1] = ND
    else:
        cloud = np.where(any_valid, 0.0, ND).astype('float32')
    bands.append(cloud); names.append('CLOUD_MASK')

    out = Path(a.farm_dir) / 'rasters' / f'S2_indices_{a.date}.tif'
    out.parent.mkdir(parents=True, exist_ok=True)
    with rasterio.open(out, 'w', driver='GTiff', width=W, height=H, count=len(bands), dtype='float32', crs='EPSG:4326',
                       transform=dst_tr, nodata=ND, compress='lzw') as w:
        for i, (x, n) in enumerate(zip(bands, names), 1):
            w.write(x, i); w.set_band_description(i, n)
    print(f'{out}: {W}x{H} pixels, bands {names}')


if __name__ == '__main__':
    main()
