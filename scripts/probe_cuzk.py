# Test služeb ČÚZK (DMR 5G, DMP 1G, Ortofoto) – výsledky do data/probe/
import json, os, io, requests, numpy as np
from PIL import Image
os.makedirs('data/probe', exist_ok=True)
log = []
def p(*a):
    s = ' '.join(str(x) for x in a); print(s); log.append(s)
S = requests.Session(); S.headers['User-Agent'] = 'Ostrava3D-build (github actions)'
bbox = '18.2880,49.8335,18.2970,49.8380'  # Masarykovo nám. okolí, lon/lat
services = {
  'dmr5g': ['https://ags.cuzk.gov.cz/arcgis2/rest/services/dmr5g/ImageServer', 'https://ags.cuzk.gov.cz/arcgis/rest/services/3D/dmr5g/ImageServer'],
  'dmp1g': ['https://ags.cuzk.gov.cz/arcgis2/rest/services/dmp1g/ImageServer', 'https://ags.cuzk.gov.cz/arcgis/rest/services/3D/dmp1g/ImageServer', 'https://ags.cuzk.gov.cz/arcgis/rest/services/3D/dmp/ImageServer'],
}
for name, urls in services.items():
    for u in urls:
        try:
            r = S.get(u, params={'f': 'json'}, timeout=60); j = r.json()
            p(name, u, r.status_code, {k: j.get(k) for k in ['name', 'pixelType', 'pixelSizeX', 'maxImageWidth', 'maxImageHeight', 'spatialReference', 'error']})
            r = S.get(u + '/exportImage', params={'bbox': bbox, 'bboxSR': 4326, 'imageSR': 4326, 'size': '650,500', 'format': 'tiff', 'pixelType': 'F32', 'interpolation': 'RSP_BilinearInterpolation', 'f': 'image'}, timeout=120)
            p('  export', r.status_code, r.headers.get('Content-Type'), len(r.content))
            if r.status_code == 200 and 'tif' in (r.headers.get('Content-Type') or ''):
                import tifffile
                a = tifffile.imread(io.BytesIO(r.content)).astype('float32')
                p('  shape', a.shape, 'min', float(np.nanmin(a)), 'max', float(np.nanmax(a)), 'mean', float(np.nanmean(a)))
                np.save(f'data/probe/{name}.npy', a)
                v = (a - np.nanmin(a)) / max(1e-3, float(np.nanmax(a) - np.nanmin(a)))
                Image.fromarray((np.nan_to_num(v) * 255).astype('uint8')).save(f'data/probe/{name}.png')
                break
            else:
                p('  body', r.content[:300])
        except Exception as e:
            p(name, u, 'ERR', repr(e)[:300])
for u in ['https://ags.cuzk.gov.cz/arcgis1/rest/services/ORTOFOTO/MapServer', 'https://ags.cuzk.gov.cz/arcgis1/rest/services/ORTOFOTO_WM/MapServer']:
    try:
        r = S.get(u, params={'f': 'json'}, timeout=60); j = r.json()
        p('orto', u, r.status_code, {k: j.get(k) for k in ['mapName', 'maxImageWidth', 'maxImageHeight', 'spatialReference', 'error']})
        r = S.get(u + '/export', params={'bbox': bbox, 'bboxSR': 4326, 'imageSR': 4326, 'size': '1300,1000', 'format': 'jpg', 'f': 'image'}, timeout=120)
        p('  export', r.status_code, r.headers.get('Content-Type'), len(r.content))
        if r.status_code == 200 and 'image' in (r.headers.get('Content-Type') or ''):
            open('data/probe/orto.jpg', 'wb').write(r.content); break
        else: p('  body', r.content[:300])
    except Exception as e:
        p('orto', u, 'ERR', repr(e)[:300])
open('data/probe/log.txt', 'w').write('\n'.join(log))
