// Rozřeže ortofoto ČÚZK na textury terénu po chuncích 200×200 m (assets/orto/cx_cz.webp)
// a vrátí funkci pro odběr barvy (barvy střech). Ortofoto © ČÚZK, CC BY 4.0
import fs from 'node:fs';
import sharp from 'sharp';

export const LON0 = 18.2925, LAT0 = 49.8357;
export const KX = Math.cos(LAT0 * Math.PI / 180) * 111320, KZ = 110574;
const SRC = 'data/cuzk';

export async function loadOrto() {
  if (!fs.existsSync(`${SRC}/meta.json`)) return null;
  const meta = JSON.parse(fs.readFileSync(`${SRC}/meta.json`, 'utf8'));
  const tiles = [];
  for (const t of meta.orto) {
    const { data, info } = await sharp(`${SRC}/orto/${t.file}`).raw().toBuffer({ resolveWithObject: true });
    const [xmin, ymin, xmax, ymax] = t.extent;
    tiles.push({ ...t, data, W: info.width, H: info.height, ch: info.channels, xmin, ymin, xmax, ymax, center: t.tag === 'center' });
  }
  tiles.sort((a, b) => (b.center ? 1 : 0) - (a.center ? 1 : 0)); // centrum (ostřejší) má přednost
  // vzorek barvy v lokálních souřadnicích (x východ, z jih), bilineárně
  const sample = (x, z, out, centerOnly = false) => {
    const lon = LON0 + x / KX, lat = LAT0 - z / KZ;
    for (const t of tiles) {
      if (centerOnly && !t.center) continue;
      if (lon < t.xmin || lon >= t.xmax || lat <= t.ymin || lat > t.ymax) continue;
      const fx = (lon - t.xmin) / (t.xmax - t.xmin) * t.W - 0.5, fy = (t.ymax - lat) / (t.ymax - t.ymin) * t.H - 0.5;
      const x0 = Math.max(0, Math.min(t.W - 2, Math.floor(fx))), y0 = Math.max(0, Math.min(t.H - 2, Math.floor(fy))), ax = Math.min(1, Math.max(0, fx - x0)), ay = Math.min(1, Math.max(0, fy - y0));
      const i00 = (y0 * t.W + x0) * t.ch, i10 = i00 + t.ch, i01 = i00 + t.W * t.ch, i11 = i01 + t.ch, d = t.data;
      for (let c = 0; c < 3; c++) out[c] = (d[i00 + c] * (1 - ax) + d[i10 + c] * ax) * (1 - ay) + (d[i01 + c] * (1 - ax) + d[i11 + c] * ax) * ay;
      return true;
    }
    return false;
  };
  const inCenter = (x, z) => { const lon = LON0 + x / KX, lat = LAT0 - z / KZ; return tiles.some(t => t.center && lon >= t.xmin && lon < t.xmax && lat > t.ymin && lat <= t.ymax); };
  return { sample, inCenter, tiles };
}

export async function buildOrtoChunks(orto, chunkKeys, CH, outDir) {
  fs.mkdirSync(outDir, { recursive: true });
  const have = [];
  const px = [0, 0, 0];
  let n = 0, bytes = 0;
  for (const k of chunkKeys) {
    const [cx, cz] = k.split(',').map(Number);
    const x0 = cx * CH, z0 = cz * CH;
    const hi = orto.inCenter(x0 + CH / 2, z0 + CH / 2);
    const S = hi ? 512 : 256;
    const buf = Buffer.alloc(S * S * 3); let ok = 0;
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
      const x = x0 + (i + 0.5) / S * CH, z = z0 + (j + 0.5) / S * CH;
      if (orto.sample(x, z, px)) { ok++; const o = (j * S + i) * 3; buf[o] = px[0]; buf[o + 1] = px[1]; buf[o + 2] = px[2]; }
    }
    if (ok < S * S * 0.5) continue;
    const out = await sharp(buf, { raw: { width: S, height: S, channels: 3 } }).webp({ quality: hi ? 70 : 66, effort: 4 }).toBuffer();
    fs.writeFileSync(`${outDir}/${cx}_${cz}.webp`, out); have.push(k); n++; bytes += out.length;
  }
  console.log('ortofoto chunků:', n, (bytes / 1e6).toFixed(1), 'MB');
  return have;
}
