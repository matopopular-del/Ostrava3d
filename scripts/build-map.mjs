// Převod OSM dat Ostravy (data/osm/*.geojsonseq.gz) do herního formátu
// výstup: app/src/main/assets/map.bin + map.json
// Mapová data © přispěvatelé OpenStreetMap (ODbL)
import fs from 'node:fs';
import zlib from 'node:zlib';
import { ShapeUtils, Vector2 } from 'three';

const SRC = 'data/osm';
const OUT = 'app/src/main/assets';
const LON0 = 18.2925, LAT0 = 49.8357; // Masarykovo náměstí
const KX = Math.cos(LAT0 * Math.PI / 180) * 111320, KZ = 110574;
const CH = 200; // velikost chunku v metrech
const proj = ([lon, lat]) => [(lon - LON0) * KX, -(lat - LAT0) * KZ];

function* read(name) {
  const txt = zlib.gunzipSync(fs.readFileSync(`${SRC}/${name}.geojsonseq.gz`)).toString('utf8');
  for (const line of txt.split('\n')) {
    const l = line.trim().replace(/^\x1e/, '');
    if (l) yield JSON.parse(l);
  }
}
const num = (v) => { if (v == null) return NaN; const m = String(v).replace(',', '.').match(/-?\d+(\.\d+)?/); return m ? parseFloat(m[0]) : NaN; };

// ---------- pomocné geometrie ----------
function area(r) { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j][0] - r[i][0]) * (r[j][1] + r[i][1]); return a / 2; }
function centroid(r) { let x = 0, z = 0; for (const p of r) { x += p[0]; z += p[1]; } return [x / r.length, z / r.length]; }
function simplify(r, tol) { // odstraní téměř kolineární body
  if (r.length < 4) return r;
  let out = r.slice();
  let changed = true;
  while (changed && out.length > 3) {
    changed = false;
    for (let i = 0; i < out.length && out.length > 3; i++) {
      const a = out[(i - 1 + out.length) % out.length], b = out[i], c = out[(i + 1) % out.length];
      const dx = c[0] - a[0], dz = c[1] - a[1], L = Math.hypot(dx, dz);
      const d = L < 1e-6 ? Math.hypot(b[0] - a[0], b[1] - a[1]) : Math.abs((b[0] - a[0]) * dz - (b[1] - a[1]) * dx) / L;
      if (d < tol) { out.splice(i, 1); i--; changed = true; }
    }
  }
  return out;
}
function ringOf(coords) { // GeoJSON ring -> projektovaný bez opakovaného posledního bodu
  const r = coords.map(proj);
  if (r.length > 1 && r[0][0] === r[r.length - 1][0] && r[0][1] === r[r.length - 1][1]) r.pop();
  return r;
}
function pip(x, z, r) { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { if (((r[i][1] > z) !== (r[j][1] > z)) && (x < (r[j][0] - r[i][0]) * (z - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0])) c = !c; } return c; }
function triangulate(outer, holes) {
  const o = outer.map(p => new Vector2(p[0], p[1]));
  const h = holes.map(r => r.map(p => new Vector2(p[0], p[1])));
  try { return ShapeUtils.triangulateShape(o, h); } catch { return []; }
}
function obb(r) { // orientovaný obdélník – pro sedlové střechy
  let best = null;
  for (let i = 0; i < r.length; i++) {
    const a = r[i], b = r[(i + 1) % r.length];
    const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const c = Math.cos(ang), s = Math.sin(ang);
    let mnx = 1e9, mxx = -1e9, mnz = 1e9, mxz = -1e9;
    for (const p of r) { const u = p[0] * c + p[1] * s, v = -p[0] * s + p[1] * c; mnx = Math.min(mnx, u); mxx = Math.max(mxx, u); mnz = Math.min(mnz, v); mxz = Math.max(mxz, v); }
    const A = (mxx - mnx) * (mxz - mnz);
    if (!best || A < best.A) best = { A, ang, mnx, mxx, mnz, mxz };
  }
  return best;
}
const rand = (() => { let s = 1234567; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 100000) / 100000; }; })();
const hash = (n) => { n = (n ^ 61) ^ (n >>> 16); n = n + (n << 3); n = n ^ (n >>> 4); n = Math.imul(n, 0x27d4eb2d); n = n ^ (n >>> 15); return (n >>> 0) / 4294967296; };

const CSS = { white: 0xf2f0ea, black: 0x2a2a2a, grey: 0x8f8f8f, gray: 0x8f8f8f, red: 0xa8432f, brown: 0x7a4e2d, yellow: 0xe3c77a, beige: 0xd8c8a4, blue: 0x5577aa, green: 0x5f8a5a, orange: 0xd98a3d, silver: 0xbfc3c7, maroon: 0x6e2a22, darkgray: 0x555555, darkgrey: 0x555555, lightgrey: 0xcfcfcf, lightgray: 0xcfcfcf, pink: 0xe0b0b8, tan: 0xc9a77c, cream: 0xf0e6c8 };
function parseColor(v) {
  if (!v) return -1;
  v = String(v).trim().toLowerCase();
  if (v[0] === '#') { let h = v.slice(1); if (h.length === 3) h = h.split('').map(c => c + c).join(''); const n = parseInt(h, 16); return isNaN(n) ? -1 : n; }
  return CSS[v] ?? -1;
}

// ---------- BUDOVY ----------
console.time('budovy');
const HOUSE = new Set(['house', 'detached', 'semidetached_house', 'bungalow', 'farm', 'cabin', 'villa', 'terrace']);
const SMALL = new Set(['garage', 'garages', 'shed', 'carport', 'hut', 'kiosk', 'service', 'toilets', 'transformer_tower', 'greenhouse', 'roof']);
const INDUS = new Set(['industrial', 'warehouse', 'manufacture', 'hangar', 'storage_tank', 'silo', 'transportation', 'train_station']);
const OFFICE = new Set(['commercial', 'office', 'retail', 'mall', 'supermarket', 'hotel', 'hospital', 'university', 'college']);
const CHURCH = new Set(['church', 'cathedral', 'chapel']);
const RESID_COL = [0xe8dcc0, 0xd9c79e, 0xefe6d2, 0xcfd8c8, 0xe6c9a8, 0xd7d2c5, 0xf0d9b5, 0xc9b89a, 0xe2d6c4, 0xb9c4c9, 0xdcb8a0, 0xeadfb0];
const PANEL_COL = [0xc8c8c0, 0xd2cfc4, 0xb8bfc4, 0xdcd6c6, 0xc2c9b8, 0xe0d2b8, 0xcdbfa8, 0xb9c3d0];
const INDUS_COL = [0x8a4a36, 0x7a5a48, 0x8c8c86, 0x6e6e6a, 0x9a6448, 0x707c84, 0x5e5550];
const OFFICE_COL = [0x9fb3c2, 0x8aa0b0, 0xc7ccd0, 0x6f8290, 0xb4c0c6, 0xd6d0c4];
const ROOF_PITCH = [0x8a3b28, 0x7a3326, 0x5a3a30, 0x4a4a4c, 0x6b2f24, 0x9a4a30, 0x3e3e42];
const ROOF_FLAT = [0x6c6c6a, 0x5c5c5e, 0x7a7670, 0x4e5052, 0x807a72];
const ROOF_SHAPES = { flat: 0, gabled: 1, hipped: 2, pyramidal: 3, dome: 4, onion: 4, skillion: 0, half_hipped: 2, mansard: 2, gambrel: 1, round: 4, cone: 3 };

const outlines = []; const parts = [];
for (const f of read('buildings')) {
  const g = f.geometry; if (g.type !== 'MultiPolygon') continue;
  const p = f.properties;
  const isPart = p['building:part'] && p['building:part'] !== 'no' && !p.building;
  if (!isPart && (!p.building || p.building === 'no')) continue;
  for (const poly of g.coordinates) {
    let outer = simplify(ringOf(poly[0]), 0.25);
    if (outer.length < 3) continue;
    if (area(outer) < 0) outer.reverse(); // CCW v (x,z)
    const A = Math.abs(area(outer));
    if (A < 4) continue;
    const holes = poly.slice(1).map(r => { let h = simplify(ringOf(r), 0.25); if (area(h) > 0) h.reverse(); return h; }).filter(h => h.length >= 3);
    const rec = { p, outer, holes, A, c: centroid(outer), isPart, id: p['@id'] || 0 };
    (isPart ? parts : outlines).push(rec);
  }
}
// budovy, které mají 3D části – obrys se nevykresluje
{
  const grid = new Map();
  outlines.forEach((o, i) => { const k = Math.floor(o.c[0] / 50) + ',' + Math.floor(o.c[1] / 50); (grid.get(k) || grid.set(k, []).get(k)).push(i); });
  for (const pt of parts) {
    const gx = Math.floor(pt.c[0] / 50), gz = Math.floor(pt.c[1] / 50);
    for (let dx = -3; dx <= 3; dx++) for (let dz = -3; dz <= 3; dz++) for (const i of grid.get((gx + dx) + ',' + (gz + dz)) || []) {
      const o = outlines[i]; if (o.skip) continue;
      if (pip(pt.c[0], pt.c[1], o.outer) && o.A >= pt.A * 0.9) o.skip = true;
    }
  }
}
const blds = [...outlines.filter(o => !o.skip), ...parts];
const B = [];
for (const b of blds) {
  const p = b.p, type = p.building || p['building:part'] || 'yes';
  const lv = num(p['building:levels']), mlv = num(p['building:min_level']);
  let h = num(p.height), minH = num(p.min_height);
  let shape = ROOF_SHAPES[p['roof:shape']] ?? -1;
  let roofH = num(p['roof:height']);
  if (isNaN(roofH) && !isNaN(num(p['roof:levels']))) roofH = num(p['roof:levels']) * 2.6;
  const r = hash(b.id || Math.floor(b.c[0] * 7 + b.c[1] * 13));
  let style = 0; // 0 omítka, 1 panel, 2 průmysl, 3 sklo, 4 bez oken, 5 cihla/kostel
  if (isNaN(h)) {
    if (!isNaN(lv)) h = lv * 3.1 + 0.8 + (isNaN(roofH) ? 0 : roofH);
    else if (HOUSE.has(type)) h = 6.6;
    else if (SMALL.has(type)) h = type === 'roof' ? 4 : 2.9;
    else if (type === 'apartments') h = 13.5;
    else if (INDUS.has(type)) h = 9 + r * 4;
    else if (OFFICE.has(type)) h = 12;
    else if (CHURCH.has(type)) h = 16;
    else h = b.A < 40 ? 3.2 : b.A < 140 ? 6.8 : b.A < 700 ? 10 : 12.5;
  }
  if (isNaN(minH)) minH = !isNaN(mlv) ? mlv * 3.1 : (type === 'roof' ? h - 0.6 : 0);
  h = Math.max(h, minH + 0.5);
  const levels = !isNaN(lv) ? lv : (h - minH) / 3.1;
  // styl fasády
  if (SMALL.has(type)) style = 4;
  else if (INDUS.has(type)) style = 2;
  else if (CHURCH.has(type) || p['building:material'] === 'brick') style = 5;
  else if (OFFICE.has(type) && (h > 15 || r < 0.4)) style = 3;
  else if (type === 'apartments' && levels >= 6) style = 1;
  else if (levels >= 7 && !HOUSE.has(type)) style = 1;
  // výchozí střecha
  const ob = obb(b.outer);
  const w = Math.min(ob.mxx - ob.mnx, ob.mxz - ob.mnz), len = Math.max(ob.mxx - ob.mnx, ob.mxz - ob.mnz);
  const rectish = b.A / ob.A > 0.82 && b.outer.length <= 8 && b.holes.length === 0;
  if (shape < 0) {
    if ((HOUSE.has(type) || (type === 'yes' && b.A < 220 && h < 10)) && b.holes.length === 0 && !SMALL.has(type)) shape = rectish ? (len / w > 1.35 ? 1 : 2) : 3;
    else shape = 0;
  }
  if ((shape === 1 || shape === 2) && !rectish) shape = b.holes.length ? 0 : 3;
  if (shape === 4 && b.holes.length) shape = 0;
  if (shape === 3 && b.holes.length) shape = 0;
  if (shape > 0 && isNaN(roofH)) roofH = shape === 4 ? Math.min(w * 0.5, 25) : Math.min(Math.max(w * 0.38, 1.6), 8);
  if (shape === 0) roofH = 0;
  roofH = Math.min(roofH, (h - minH) * 0.9);
  let wc = parseColor(p['building:colour']), rc = parseColor(p['roof:colour']);
  if (wc < 0) wc = style === 1 ? PANEL_COL[Math.floor(r * PANEL_COL.length)] : style === 2 ? INDUS_COL[Math.floor(r * INDUS_COL.length)] : style === 3 ? OFFICE_COL[Math.floor(r * OFFICE_COL.length)] : style === 5 ? [0xa0553e, 0xd8c8a0, 0xc9b490][Math.floor(r * 3)] : RESID_COL[Math.floor(r * RESID_COL.length)];
  if (rc < 0) rc = shape === 0 ? ROOF_FLAT[Math.floor(hash(b.id + 7) * ROOF_FLAT.length)] : shape === 4 ? 0x4f7f6a : ROOF_PITCH[Math.floor(hash(b.id + 3) * ROOF_PITCH.length)];
  B.push({ ...b, h, minH, roofH, shape, style, wc, rc, ob, ck: chunkKey(b.c[0], b.c[1]) });
}
function chunkKey(x, z) { return [Math.floor(x / CH), Math.floor(z / CH)]; }
console.timeEnd('budovy'); console.log('budov:', B.length, 'části:', parts.length);

// ---------- SILNICE ----------
console.time('silnice');
const RW = { motorway: 22, trunk: 17, primary: 14, secondary: 12, tertiary: 10, unclassified: 7, residential: 7, living_street: 6, service: 4.5, pedestrian: 6, motorway_link: 7, trunk_link: 7, primary_link: 7, secondary_link: 7, tertiary_link: 7, footway: 2.4, cycleway: 2.4 };
const RCLS = { motorway: 0, trunk: 0, primary: 1, secondary: 2, tertiary: 3, unclassified: 4, residential: 4, living_street: 5, service: 6, pedestrian: 7, motorway_link: 4, trunk_link: 4, primary_link: 4, secondary_link: 4, tertiary_link: 4, footway: 8, cycleway: 8 };
const DRIVE = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street', 'motorway_link', 'trunk_link', 'primary_link', 'secondary_link', 'tertiary_link']);
const names = []; const nameIdx = new Map();
const nm = (s) => { if (!s) return 0; if (!nameIdx.has(s)) { nameIdx.set(s, names.length + 1); names.push(s); } return nameIdx.get(s); };
const segs = []; const paved = []; const driveWays = [];
for (const f of read('roads')) {
  const p = f.properties, g = f.geometry, hw = p.highway;
  if (!(hw in RW) || p.tunnel === 'yes' || p.tunnel === 'building_passage' && false) continue;
  if (g.type === 'MultiPolygon') { // pěší zóny a náměstí
    if (hw === 'pedestrian' || hw === 'footway' || hw === 'service') for (const poly of g.coordinates) {
      const o = ringOf(poly[0]); const holes = poly.slice(1).map(ringOf);
      if (o.length >= 3) paved.push({ o, holes, c: centroid(o) });
    }
    continue;
  }
  const lines = g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : [];
  let w = RW[hw];
  const lanes = num(p.lanes);
  if (!isNaN(lanes) && DRIVE.has(hw)) w = Math.max(w * 0.6, Math.min(lanes * 3.4, 26));
  const ow = p.oneway === 'yes' || p.oneway === '1' || p.oneway === 'true' || p.junction === 'roundabout' || hw === 'motorway' ? 1 : p.oneway === '-1' ? -1 : 0;
  if (ow && DRIVE.has(hw) && isNaN(lanes)) w = Math.min(w, hw.startsWith('primary') || hw === 'trunk' ? 9 : 6.5);
  const flags = (p.bridge && p.bridge !== 'no' ? 1 : 0) | (ow ? 2 : 0);
  const ni = nm(p.name);
  for (const ln of lines) {
    const pts = ln.map(proj);
    for (let i = 0; i < pts.length - 1; i++) {
      const [x1, z1] = pts[i], [x2, z2] = pts[i + 1];
      const L = Math.hypot(x2 - x1, z2 - z1); if (L < 0.05) continue;
      const n = Math.ceil(L / CH);
      for (let k = 0; k < n; k++) {
        const a = k / n, b2 = (k + 1) / n;
        segs.push({ x1: x1 + (x2 - x1) * a, z1: z1 + (z2 - z1) * a, x2: x1 + (x2 - x1) * b2, z2: z1 + (z2 - z1) * b2, w, cls: RCLS[hw], flags, ni });
      }
    }
    if (DRIVE.has(hw)) driveWays.push({ ln, ow, w, cls: RCLS[hw], ni });
  }
}
console.timeEnd('silnice'); console.log('úseků silnic:', segs.length, 'ploch:', paved.length);

// ---------- graf pro provoz ----------
function buildGraph(ways) {
  const use = new Map(); const key = c => c[0].toFixed(7) + ',' + c[1].toFixed(7);
  for (const w of ways) w.ln.forEach((c, i) => { const k = key(c); use.set(k, (use.get(k) || 0) + (i === 0 || i === w.ln.length - 1 ? 2 : 1)); });
  const nodes = [], nidx = new Map();
  const node = (c) => { const k = key(c); if (!nidx.has(k)) { nidx.set(k, nodes.length); nodes.push(proj(c)); } return nidx.get(k); };
  const edges = [];
  for (const w of ways) {
    let cur = [w.ln[0]];
    for (let i = 1; i < w.ln.length; i++) {
      cur.push(w.ln[i]);
      if (use.get(key(w.ln[i])) > 1 || i === w.ln.length - 1) {
        const a = node(cur[0]), b = node(cur[cur.length - 1]);
        if (a !== b || cur.length > 2) edges.push({ a, b, pts: cur.map(proj), ow: w.ow, w: w.w, cls: w.cls, ni: w.ni });
        cur = [w.ln[i]];
      }
    }
  }
  return { nodes, edges };
}
const road = buildGraph(driveWays);
console.log('graf silnic:', road.nodes.length, 'uzlů', road.edges.length, 'hran');

// ---------- KOLEJE ----------
const rails = []; const tramWays = [];
for (const f of read('rail')) {
  const p = f.properties, g = f.geometry;
  if (p.tunnel === 'yes') continue;
  const lines = g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : [];
  const tram = p.railway === 'tram' ? 1 : 0;
  const service = p.service ? 1 : 0;
  for (const ln of lines) {
    const pts = ln.map(proj);
    for (let i = 0; i < pts.length - 1; i++) rails.push({ x1: pts[i][0], z1: pts[i][1], x2: pts[i + 1][0], z2: pts[i + 1][1], tram, service });
    if (tram && !service) tramWays.push({ ln, ow: 0, w: 3, cls: 0, ni: 0 });
  }
}
const tram = buildGraph(tramWays);
console.log('kolejí:', rails.length, 'tram graf:', tram.edges.length);

// ---------- VODA ----------
const waterPolys = []; const waterLines = [];
for (const f of read('water')) {
  const p = f.properties, g = f.geometry;
  if (g.type === 'MultiPolygon') { for (const poly of g.coordinates) { const o = ringOf(poly[0]); if (o.length >= 3) waterPolys.push({ o, holes: poly.slice(1).map(ringOf), c: centroid(o) }); } }
  else if (g.type === 'LineString' && p.waterway) waterLines.push({ pts: g.coordinates.map(proj), w: p.waterway === 'river' ? 14 : p.waterway === 'canal' ? 8 : 3, river: p.waterway === 'river' });
}
// ---------- ZELEŇ ----------
const GKIND = { park: 0, garden: 0, grass: 0, meadow: 0, recreation_ground: 0, village_green: 0, grassland: 0, playground: 0, orchard: 1, allotments: 1, forest: 2, wood: 2, scrub: 2, heath: 0, cemetery: 3, pitch: 4, stadium: 4, industrial: 5, railway: 5, brownfield: 5 };
const greens = []; const trees = [];
for (const f of read('green')) {
  const p = f.properties, g = f.geometry; if (g.type !== 'MultiPolygon') continue;
  const t = p.leisure || p.landuse || p.natural; const kind = GKIND[t]; if (kind === undefined) continue;
  for (const poly of g.coordinates) {
    const o = ringOf(poly[0]); if (o.length < 3) continue;
    const holes = poly.slice(1).map(ringOf);
    const A = Math.abs(area(o));
    greens.push({ o, holes, kind, c: centroid(o), A, name: p.name });
    const dens = kind === 2 ? 1 / 140 : kind === 0 && (t === 'park' || t === 'garden') ? 1 / 220 : kind === 3 ? 1 / 160 : kind === 1 ? 1 / 300 : 0;
    if (dens) {
      const n = Math.min(Math.round(A * dens), 6000);
      let mnx = 1e9, mxx = -1e9, mnz = 1e9, mxz = -1e9; for (const q of o) { mnx = Math.min(mnx, q[0]); mxx = Math.max(mxx, q[0]); mnz = Math.min(mnz, q[1]); mxz = Math.max(mxz, q[1]); }
      for (let i = 0, tries = 0; i < n && tries < n * 4; tries++) {
        const x = mnx + rand() * (mxx - mnx), z = mnz + rand() * (mxz - mnz);
        if (pip(x, z, o) && !holes.some(h => pip(x, z, h))) { trees.push([x, z, kind === 2 ? (rand() < 0.35 ? 1 : 0) : (rand() < 0.15 ? 1 : 0), 0.75 + rand() * 0.6]); i++; }
      }
    }
  }
}
// ---------- POI ----------
const pois = []; const places = []; const stops = [];
for (const f of read('pois')) {
  const p = f.properties, g = f.geometry;
  let c = g.type === 'Point' ? g.coordinates : null;
  if (!c && g.type === 'MultiPolygon') { const r = g.coordinates[0][0]; c = [r.reduce((a, q) => a + q[0], 0) / r.length, r.reduce((a, q) => a + q[1], 0) / r.length]; }
  if (!c) continue;
  const [x, z] = proj(c);
  if (p.natural === 'tree') { trees.push([x, z, rand() < 0.3 ? 1 : 0, 0.8 + rand() * 0.5]); continue; }
  if (p.place && ['suburb', 'quarter', 'neighbourhood', 'city', 'village'].includes(p.place) && p.name) places.push({ x: Math.round(x), z: Math.round(z), n: p.name, t: p.place });
  if (p.railway === 'tram_stop' && p.name) stops.push({ x: Math.round(x * 10) / 10, z: Math.round(z * 10) / 10, n: p.name });
  const mm = p.man_made;
  if (mm === 'chimney') pois.push({ t: 'chimney', x, z, h: num(p.height) || 45 });
  else if (mm === 'mineshaft' || (mm === 'tower' && p['tower:type'] === 'headframe')) pois.push({ t: 'headframe', x, z, n: p.name || '', h: num(p.height) || 30 });
  else if (mm === 'tower' && p['tower:type'] === 'communication') pois.push({ t: 'mast', x, z, h: num(p.height) || 40 });
  else if (p.historic === 'memorial' || p.historic === 'monument' || p.historic === 'wayside_cross' || p.historic === 'column') { if (p.name) pois.push({ t: 'monument', x, z, n: p.name, k: p.historic }); }
  else if (p.tourism === 'viewpoint' && p.name) pois.push({ t: 'view', x, z, n: p.name });
}
console.log('stromů:', trees.length, 'zastávek:', stops.length, 'poi:', pois.length);

// ---------- pojmenovaná místa pro mise ----------
const named = {};
function findNamed(key, re, layers) {
  for (const L of layers) for (const f of read(L)) {
    const n = f.properties.name; if (!n || !re.test(n)) continue;
    const g = f.geometry; let r;
    if (g.type === 'MultiPolygon') r = g.coordinates[0][0]; else if (g.type === 'Point') r = [g.coordinates]; else if (g.type === 'LineString') r = g.coordinates; else continue;
    const c = r.reduce((a, q) => [a[0] + q[0] / r.length, a[1] + q[1] / r.length], [0, 0]);
    const [x, z] = proj(c); named[key] = { x: Math.round(x), z: Math.round(z), n }; return;
  }
}
findNamed('radnice', /^Nová radnice$/, ['buildings']);
findNamed('karolina', /^Forum Nová Karolina$/, ['buildings']);
findNamed('gong', /Gong/, ['buildings']);
findNamed('pec', /Vysoká pec/, ['buildings']);
findNamed('vst', /^Velký Svět techniky$/, ['buildings']);
findNamed('katedrala', /Katedrála/, ['buildings']);
findNamed('trojhali', /Trojhalí/, ['buildings']);
findNamed('oblouk', /^Oblouk$/, ['buildings']);
findNamed('vsb', /Rektorát VŠB/, ['buildings']);
findNamed('policie', /Správa moravskoslezského kraje Policie/, ['buildings']);
findNamed('stadion', /Městský stadion/, ['green', 'buildings']);
findNamed('arena', /^Mustang Aréna$/, ['buildings', 'green']);
findNamed('pivovar', /Ostravar/, ['green', 'buildings']);
findNamed('halda', /Halda Ema/, ['pois']);
findNamed('hrad', /Slezskoostravský hrad/, ['green', 'buildings', 'pois']);
findNamed('stodolni', /^Stodolní$/, ['roads']);
findNamed('nadrazni', /^Nádražní$/, ['roads']);
findNamed('hlavnitrida', /^Hlavní třída$/, ['roads']);
findNamed('komenskeho', /^Komenského sady$/, ['green']);
findNamed('dov', /Dolní oblast Vítkovice/, ['green']);
findNamed('zoo', /^Svět vody$/, ['pois']);
findNamed('bazaly', /Bazaly/, ['green', 'buildings']);
if (!named.hrad) { const [x, z] = proj([18.2972, 49.8376]); named.hrad = { x: Math.round(x), z: Math.round(z), n: 'Slezskoostravský hrad' }; }
named.masarykovo = { x: 0, z: 0, n: 'Masarykovo náměstí' };
named.hlnadrazi = { x: Math.round(proj([18.2687, 49.8527])[0]), z: Math.round(proj([18.2687, 49.8527])[1]), n: 'Hlavní nádraží' };
console.log('pojmenovaná místa:', Object.keys(named).join(', '));

// ---------- maska vody (4 m) ----------
let bx0 = 1e9, bx1 = -1e9, bz0 = 1e9, bz1 = -1e9;
for (const s of segs) { bx0 = Math.min(bx0, s.x1); bx1 = Math.max(bx1, s.x1); bz0 = Math.min(bz0, s.z1); bz1 = Math.max(bz1, s.z1); }
bx0 = Math.floor(bx0 / CH) * CH; bz0 = Math.floor(bz0 / CH) * CH; bx1 = Math.ceil(bx1 / CH) * CH; bz1 = Math.ceil(bz1 / CH) * CH;
const MR = 4, MW = Math.ceil((bx1 - bx0) / MR), MH = Math.ceil((bz1 - bz0) / MR);
const mask = new Uint8Array(MW * MH);
function fillTri(a, b, c, v) {
  const xs = [a[0], b[0], c[0]], zs = [a[1], b[1], c[1]];
  const i0 = Math.max(0, Math.floor((Math.min(...xs) - bx0) / MR)), i1 = Math.min(MW - 1, Math.ceil((Math.max(...xs) - bx0) / MR));
  const j0 = Math.max(0, Math.floor((Math.min(...zs) - bz0) / MR)), j1 = Math.min(MH - 1, Math.ceil((Math.max(...zs) - bz0) / MR));
  const tri = [a, b, c];
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const x = bx0 + (i + 0.5) * MR, z = bz0 + (j + 0.5) * MR; if (pip(x, z, tri)) mask[j * MW + i] = v; }
}
const waterTris = [];
for (const w of waterPolys) { const t = triangulate(w.o, w.holes); const all = [...w.o, ...w.holes.flat()]; for (const [a, b, c] of t) { fillTri(all[a], all[b], all[c], 1); } waterTris.push({ all, t, c: w.c }); }
for (const wl of waterLines) for (let i = 0; i < wl.pts.length - 1; i++) {
  const [x1, z1] = wl.pts[i], [x2, z2] = wl.pts[i + 1], L = Math.hypot(x2 - x1, z2 - z1) || 1, nx = -(z2 - z1) / L * wl.w / 2, nz = (x2 - x1) / L * wl.w / 2;
  if (wl.w >= 8) { fillTri([x1 + nx, z1 + nz], [x2 + nx, z2 + nz], [x2 - nx, z2 - nz], 1); fillTri([x1 + nx, z1 + nz], [x2 - nx, z2 - nz], [x1 - nx, z1 - nz], 1); }
}
for (const s of segs) if (s.cls <= 7) { // silnice a mosty nad vodou nejsou voda
  const L = Math.hypot(s.x2 - s.x1, s.z2 - s.z1) || 1, ww = s.w / 2 + 1.5, nx = -(s.z2 - s.z1) / L * ww, nz = (s.x2 - s.x1) / L * ww;
  fillTri([s.x1 + nx, s.z1 + nz], [s.x2 + nx, s.z2 + nz], [s.x2 - nx, s.z2 - nz], 0); fillTri([s.x1 + nx, s.z1 + nz], [s.x2 - nx, s.z2 - nz], [s.x1 - nx, s.z1 - nz], 0);
}
for (const s of segs) if (s.flags & 1) { // mosty pro chodce taky
  const L = Math.hypot(s.x2 - s.x1, s.z2 - s.z1) || 1, ww = s.w / 2 + 1, nx = -(s.z2 - s.z1) / L * ww, nz = (s.x2 - s.x1) / L * ww;
  fillTri([s.x1 + nx, s.z1 + nz], [s.x2 + nx, s.z2 + nz], [s.x2 - nx, s.z2 - nz], 0); fillTri([s.x1 + nx, s.z1 + nz], [s.x2 - nx, s.z2 - nz], [s.x1 - nx, s.z1 - nz], 0);
}
// bitset
const maskBits = new Uint8Array(Math.ceil(MW * MH / 8));
for (let i = 0; i < mask.length; i++) if (mask[i]) maskBits[i >> 3] |= 1 << (i & 7);

// ---------- serializace ----------
const arrays = {}; const meta = {};
function put(name, arr) { arrays[name] = arr; }
// chunky
const chunks = new Map(); const ck = (x, z) => { const k = Math.floor(x / CH) + ',' + Math.floor(z / CH); if (!chunks.has(k)) chunks.set(k, { b: [], s: [], r: [], g: [], w: [], t: [], p: [] }); return chunks.get(k); };
B.forEach((b, i) => ck(b.c[0], b.c[1]).b.push(i));
segs.forEach((s, i) => ck((s.x1 + s.x2) / 2, (s.z1 + s.z2) / 2).s.push(i));
rails.forEach((s, i) => ck((s.x1 + s.x2) / 2, (s.z1 + s.z2) / 2).r.push(i));
trees.forEach((t, i) => ck(t[0], t[1]).t.push(i));
// budovy -> pole
{
  const order = []; const ckeys = [...chunks.keys()];
  const chunkTable = [];
  // budovy
  const bRing = [], bInfo = [], ringPts = [], pts = [], roofIdx = [], bRoofStart = [];
  // stromy, silnice, koleje
  const sArr = [], rArr = [], tArr = [];
  // zeleň/voda/dlažba – trojúhelníky
  const gTri = [], gChunk = new Map();
  const addPolyTris = (o, holes, kind, cx, cz) => {
    const t = triangulate(o, holes); const all = [...o, ...holes.flat()];
    const k = Math.floor(cx / CH) + ',' + Math.floor(cz / CH);
    if (!gChunk.has(k)) gChunk.set(k, []);
    const L = gChunk.get(k);
    for (const tri of t) for (const v of tri) L.push(all[v][0], all[v][1], kind);
  };
  for (const g of greens.sort((a, b) => (a.kind === 5 ? -1 : 0) - (b.kind === 5 ? -1 : 0))) addPolyTris(g.o, g.holes, g.kind, g.c[0], g.c[1]);
  for (const pv of paved) addPolyTris(pv.o, pv.holes, 6, pv.c[0], pv.c[1]);
  for (const w of waterPolys) addPolyTris(w.o, w.holes, 7, w.c[0], w.c[1]);
  for (const wl of waterLines) for (let i = 0; i < wl.pts.length - 1; i++) {
    const [x1, z1] = wl.pts[i], [x2, z2] = wl.pts[i + 1], L = Math.hypot(x2 - x1, z2 - z1) || 1, nx = -(z2 - z1) / L * wl.w / 2, nz = (x2 - x1) / L * wl.w / 2;
    const k = Math.floor((x1 + x2) / 2 / CH) + ',' + Math.floor((z1 + z2) / 2 / CH); if (!gChunk.has(k)) gChunk.set(k, []);
    gChunk.get(k).push(x1 + nx, z1 + nz, 7, x2 + nx, z2 + nz, 7, x2 - nx, z2 - nz, 7, x1 + nx, z1 + nz, 7, x2 - nx, z2 - nz, 7, x1 - nx, z1 - nz, 7);
  }
  for (const k of gChunk.keys()) { const [x, z] = k.split(',').map(Number); ck(x * CH + 1, z * CH + 1); }
  for (const k of chunks.keys()) {
    const c = chunks.get(k); const [cx, cz] = k.split(',').map(Number);
    const row = { k, b0: bInfo.length / 12, bn: c.b.length, s0: sArr.length / 8, sn: c.s.length, r0: rArr.length / 5, rn: c.r.length, t0: tArr.length / 4, tn: c.t.length, g0: gTri.length / 3, gn: 0 };
    for (const i of c.b) {
      const b = B[i];
      const rings = [b.outer, ...b.holes];
      const ptStart = pts.length / 2;
      bInfo.push(bRing.length / 2, rings.length, b.h, b.minH, b.roofH, b.shape, b.style, b.wc, b.rc, b.ob.ang, roofIdx.length, 0);
      for (const r of rings) { bRing.push(pts.length / 2, r.length); for (const q of r) pts.push(q[0], q[1]); }
      if (b.shape === 0 || b.shape === 3 || b.shape === 4) {
        const t = b.shape === 0 ? triangulate(b.outer, b.holes) : [];
        for (const tri of t) roofIdx.push(tri[0], tri[1], tri[2]);
      }
      bInfo[bInfo.length - 1] = roofIdx.length - bInfo[bInfo.length - 2];
      // obb pro sedlové střechy uložíme do roofIdx jako 4 floaty? -> do zvláštního pole
      void ptStart;
    }
    for (const i of c.s) { const s = segs[i]; sArr.push(s.x1, s.z1, s.x2, s.z2, s.w, s.cls, s.flags, s.ni); }
    for (const i of c.r) { const s = rails[i]; rArr.push(s.x1, s.z1, s.x2, s.z2, s.tram | (s.service << 1)); }
    for (const i of c.t) { const t = trees[i]; tArr.push(t[0], t[1], t[2], t[3]); }
    const gl = gChunk.get(k) || []; for (const v of gl) gTri.push(v); row.gn = gl.length / 3;
    chunkTable.push(row);
    order.push(cx, cz);
  }
  put('bInfo', new Float32Array(bInfo)); put('bRing', new Uint32Array(bRing)); put('pts', new Float32Array(pts)); put('roofIdx', new Uint16Array(roofIdx));
  put('segs', new Float32Array(sArr)); put('rails', new Float32Array(rArr)); put('trees', new Float32Array(tArr)); put('gtri', new Float32Array(gTri));
  meta.chunks = chunkTable;
}
// grafy
function packGraph(G, pre) {
  const n = new Float32Array(G.nodes.length * 2); G.nodes.forEach((p, i) => { n[i * 2] = p[0]; n[i * 2 + 1] = p[1]; });
  const e = new Float32Array(G.edges.length * 8); const ep = [];
  G.edges.forEach((ed, i) => { e.set([ed.a, ed.b, ep.length / 2, ed.pts.length, ed.ow, ed.w, ed.cls, ed.ni], i * 8); for (const q of ed.pts) ep.push(q[0], q[1]); });
  put(pre + 'Nodes', n); put(pre + 'Edges', e); put(pre + 'Pts', new Float32Array(ep));
}
packGraph(road, 'road'); packGraph(tram, 'tram');
put('mask', maskBits);

let off = 0; const parts2 = [];
for (const [k, a] of Object.entries(arrays)) {
  const pad = (4 - (off % 4)) % 4; if (pad) { parts2.push(Buffer.alloc(pad)); off += pad; }
  meta[k] = { type: a.constructor.name, off, len: a.length };
  parts2.push(Buffer.from(a.buffer, a.byteOffset, a.byteLength)); off += a.byteLength;
}
meta.CH = CH; meta.bounds = [bx0, bz0, bx1, bz1]; meta.maskInfo = { x0: bx0, z0: bz0, res: MR, w: MW, h: MH };
meta.names = names; meta.places = places; meta.stops = stops; meta.pois = pois.map(p => ({ ...p, x: Math.round(p.x * 10) / 10, z: Math.round(p.z * 10) / 10 })); meta.named = named;
meta.origin = [LON0, LAT0];
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(`${OUT}/map.bin`, Buffer.concat(parts2));
fs.writeFileSync(`${OUT}/map.json`, JSON.stringify(meta));
console.log('map.bin', (off / 1e6).toFixed(1), 'MB, map.json', (fs.statSync(`${OUT}/map.json`).size / 1e6).toFixed(2), 'MB, chunků', meta.chunks.length);
