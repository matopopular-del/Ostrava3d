# Stáhne data ČÚZK pro Ostravu (otevřená data, CC BY 4.0, © ČÚZK):
#  - DMR 5G (terén) a DMP 1G (povrch) -> data/cuzk/dtm_4m.u16.gz, ndsm_2m.u16.gz
#  - Ortofoto ČR -> data/cuzk/orto/*.jpg (celé město ~1.2 m/px, centrum ~0.5 m/px)
import json, os, io, math, gzip, time, requests, numpy as np, tifffile
from PIL import Image
OUT = 'data/cuzk'; os.makedirs(OUT + '/orto', exist_ok=True)
LON0, LAT0, LON1, LAT1 = 18.140, 49.790, 18.330, 49.865
OLON, OLAT = 18.2925, 49.8357
KX = math.cos(math.radians(OLAT)) * 111320; KZ = 110574
S = requests.Session(); S.headers['User-Agent'] = 'Ostrava3D-build (GitHub Actions; open data)'
AGS = 'https://ags.cuzk.gov.cz'

def export(url, bbox, w, h, params, retries=5):
    q = dict(bbox=','.join(f'{v:.7f}' for v in bbox), bboxSR=4326, imageSR=4326, size=f'{w},{h}', f='json', **params)
    for i in range(retries):
        try:
            j = S.get(url, params=q, timeout=300).json()
            if 'href' not in j: raise RuntimeError(str(j)[:300])
            data = S.get(j['href'], timeout=600).content
            e = j['extent']; return data, [e['xmin'], e['ymin'], e['xmax'], e['ymax']], j.get('width', w), j.get('height', h)
        except Exception as ex:
            print('  opakuji', i, repr(ex)[:200]); time.sleep(10 * (i + 1))
    raise SystemExit('Selhalo stahování ' + url)

def dem(name):
    deg = 2.0 / KZ                       # ~2 m na pixel (v ose z)
    W = math.ceil((LON1 - LON0) / deg); H = math.ceil((LAT1 - LAT0) / deg)
    rows = []; step = 2000; ext = None
    for r0 in range(0, H, step):
        h = min(step, H - r0)
        lat_top = LAT1 - r0 * deg; lat_bot = lat_top - h * deg
        data, e, w2, h2 = export(f'{AGS}/arcgis2/rest/services/{name}/ImageServer/exportImage', [LON0, lat_bot, LON0 + W * deg, lat_top], W, h,
                                 dict(format='tiff', pixelType='F32', interpolation='RSP_BilinearInterpolation', noData=-9999))
        a = tifffile.imread(io.BytesIO(data)).astype('float32'); print(name, 'pruh', r0, a.shape, e)
        a[a < -1000] = np.nan; rows.append(a)
    a = np.vstack(rows); print(name, a.shape, np.nanmin(a), np.nanmax(a))
    return a, dict(lon0=LON0, lat1=LAT1, deg=deg, w=a.shape[1], h=a.shape[0])

dmr, info = dem('dmr5g')
dmp, _ = dem('dmp1g')
fill = np.nanmedian(dmr); dmr = np.where(np.isnan(dmr), fill, dmr); dmp = np.where(np.isnan(dmp), dmr, dmp)
ndsm = np.clip(dmp - dmr, 0, 200)
gzip.open(f'{OUT}/ndsm_2m.u16.gz', 'wb', 6).write(np.round(ndsm * 10).astype('<u2').tobytes())
base = float(np.floor(dmr.min()))
dtm4 = dmr[: dmr.shape[0] // 2 * 2, : dmr.shape[1] // 2 * 2].reshape(dmr.shape[0] // 2, 2, dmr.shape[1] // 2, 2).mean(axis=(1, 3))
gzip.open(f'{OUT}/dtm_4m.u16.gz', 'wb', 6).write(np.round((dtm4 - base) * 10).astype('<u2').tobytes())
meta = dict(ndsm=dict(info, scale=0.1), dtm=dict(lon0=LON0, lat1=LAT1, deg=info['deg'] * 2, w=dtm4.shape[1], h=dtm4.shape[0], scale=0.1, base=base), orto=[])

def orto(tag, lon0, lat0, lon1, lat1, mpp):
    deg = mpp / KZ; W = math.ceil((lon1 - lon0) / deg); H = math.ceil((lat1 - lat0) / deg); T = 4000
    for i in range(math.ceil(W / T)):
        for j in range(math.ceil(H / T)):
            w = min(T, W - i * T); h = min(T, H - j * T)
            b = [lon0 + i * T * deg, lat1 - j * T * deg - h * deg, lon0 + i * T * deg + w * deg, lat1 - j * T * deg]
            data, e, w2, h2 = export(f'{AGS}/arcgis1/rest/services/ORTOFOTO/MapServer/export', b, w, h, dict(format='jpg', transparent='false', dpi=96))
            im = Image.open(io.BytesIO(data)).convert('RGB'); fn = f'{tag}_{i}_{j}.jpg'
            im.save(f'{OUT}/orto/{fn}', quality=86); print('orto', fn, im.size, e)
            meta['orto'].append(dict(file=fn, tag=tag, extent=e, w=im.size[0], h=im.size[1]))

orto('city', LON0, LAT0, LON1, LAT1, 1.2)
c = 2200  # centrum ±2.2 km kolem Masarykova náměstí
orto('center', OLON - c / KX, OLAT - c / KZ, OLON + c / KX, OLAT + c / KZ, 0.5)
json.dump(meta, open(f'{OUT}/meta.json', 'w'), indent=1)
