// Načtení mapových dat (OSM → map.bin/map.json) a dotazy nad nimi
export const M = { meta: null, a: {}, chunkIdx: new Map(), roadAdj: null, tramAdj: null };

export async function loadMap(onProgress) {
  const meta = await (await fetch('map.json')).json();
  const res = await fetch('map.bin');
  let buf;
  const total = +res.headers.get('Content-Length') || 0;
  if (res.body && res.body.getReader) {
    const rd = res.body.getReader(); const chunks = []; let got = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; chunks.push(value); got += value.length; onProgress && onProgress(got, total); }
    const u = new Uint8Array(got); let o = 0; for (const c of chunks) { u.set(c, o); o += c.length; } buf = u.buffer;
  } else buf = await res.arrayBuffer();
  const T = { Float32Array, Uint32Array, Uint16Array, Uint8Array };
  for (const [k, v] of Object.entries(meta)) if (v && v.type && v.off !== undefined) M.a[k] = new T[v.type](buf, v.off, v.len);
  M.meta = meta;
  for (const row of meta.chunks) M.chunkIdx.set(row.k, row);
  M.roadAdj = adjacency(M.a.roadNodes, M.a.roadEdges);
  M.tramAdj = adjacency(M.a.tramNodes, M.a.tramEdges);
  M.names = meta.names;
  const hx = meta.named.halda ? meta.named.halda.x : 1605, hz = meta.named.halda ? meta.named.halda.z : -452;
  M.T = meta.terrainInfo || null;
  M.halda = M.T ? { x: hx, z: hz } : { x: hx + 40, z: hz + 60 };
  M.hasOrto = !!(meta.orto && meta.orto.length); M.ortoSet = new Set(meta.orto || []); M.ortoHi = new Set(meta.ortoHi || []);
  // mřížka mostů (pro výšku vozovky na mostě)
  M.bridges = new Map(); const S = M.a.segs;
  for (let i = 0; i < S.length / 10; i++) if (S[i * 10 + 6] & 1) {
    const o = i * 10; for (const [x, z] of [[S[o], S[o + 1]], [S[o + 2], S[o + 3]], [(S[o] + S[o + 2]) / 2, (S[o + 1] + S[o + 3]) / 2]]) {
      const k = Math.floor(x / 25) + ',' + Math.floor(z / 25); let L = M.bridges.get(k); if (!L) M.bridges.set(k, L = []); if (!L.includes(i)) L.push(i);
    }
  }
  return M;
}
function adjacency(nodes, edges) {
  const n = nodes.length / 2, adj = Array.from({ length: n }, () => []);
  for (let i = 0; i < edges.length / 8; i++) { adj[edges[i * 8]].push(i); adj[edges[i * 8 + 1]].push(i); }
  return adj;
}
export const CH = () => M.meta.CH;

// Halda Ema – jediný větší kopec; jinak je Ostrava rovná
export function terrainH(x, z) {
  const T = M.T;
  if (T) {
    let fx = (x - T.x0) / T.dx, fy = (z - T.z0) / T.dz;
    fx = fx < 0 ? 0 : fx > T.w - 1.001 ? T.w - 1.001 : fx; fy = fy < 0 ? 0 : fy > T.h - 1.001 ? T.h - 1.001 : fy;
    const i = fx | 0, j = fy | 0, ax = fx - i, ay = fy - j, k = j * T.w + i, A = M.a.terrain;
    return ((A[k] * (1 - ax) + A[k + 1] * ax) * (1 - ay) + (A[k + T.w] * (1 - ax) + A[k + T.w + 1] * ax) * ay) * T.scale;
  }
  const h = M.halda; if (!h) return 0;
  const dx = x - h.x, dz = z - h.z;
  const u = (dx * 0.8 + dz * 0.6) / 430, v = (-dx * 0.6 + dz * 0.8) / 300;
  const d = Math.sqrt(u * u + v * v);
  if (d >= 1) return 0;
  const s = 0.5 + 0.5 * Math.cos(d * Math.PI);
  return 52 * s * s * (1 + 0.06 * Math.sin(x * 0.03) * Math.cos(z * 0.027)) + 3 * s * Math.sin(x * 0.011 + z * 0.017);
}
// výška povrchu, po kterém se jezdí/chodí: terén, nebo mostovka (pokud je objekt u ní)
export function groundH(x, z, curY = -1e9) {
  let best = terrainH(x, z);
  const L = M.bridges && M.bridges.get(Math.floor(x / 25) + ',' + Math.floor(z / 25)); if (!L) return best;
  const S = M.a.segs;
  for (const i of L) {
    const o = i * 10, x1 = S[o], z1 = S[o + 1], dx = S[o + 2] - x1, dz = S[o + 3] - z1, l2 = dx * dx + dz * dz || 1;
    let t = ((x - x1) * dx + (z - z1) * dz) / l2; if (t < -0.05 || t > 1.05) continue; t = Math.max(0, Math.min(1, t));
    if (Math.hypot(x1 + dx * t - x, z1 + dz * t - z) > S[o + 4] / 2 + 1.2) continue;
    const y = S[o + 8] + (S[o + 9] - S[o + 8]) * t + 0.15;
    if (y > best && y <= curY + 1.6) best = y;
  }
  return best;
}
// výška pro postavení auta/hráče: leží-li bod na mostě (nejbližší silnice je most), vrátí mostovku
export function spawnH(x, z) {
  const T = terrainH(x, z), S = M.a.segs, CHs = M.meta.CH; let bd = 1e9, by = T;
  const cx = Math.floor(x / CHs), cz = Math.floor(z / CHs);
  for (let i = cx - 1; i <= cx + 1; i++) for (let j = cz - 1; j <= cz + 1; j++) { const r = M.chunkIdx.get(i + ',' + j); if (!r) continue;
    for (let k = r.s0; k < r.s0 + r.sn; k++) { const o = k * 10; if (S[o + 5] > 7) continue; const x1 = S[o], z1 = S[o + 1], dx = S[o + 2] - x1, dz = S[o + 3] - z1, l2 = dx * dx + dz * dz || 1;
      let t = ((x - x1) * dx + (z - z1) * dz) / l2; t = Math.max(0, Math.min(1, t)); const d = Math.hypot(x1 + dx * t - x, z1 + dz * t - z) - S[o + 4] / 2;
      if (d < bd) { bd = d; by = (S[o + 6] & 1) && M.T ? S[o + 8] + (S[o + 9] - S[o + 8]) * t + 0.15 : T; } } }
  return bd < 1.5 ? Math.max(T, by) : T;
}
export function onBridge(x, z) { return !!(M.bridges && M.bridges.get(Math.floor(x / 25) + ',' + Math.floor(z / 25))); }
export function waterAt(x, z) {
  const mi = M.meta.maskInfo; const i = Math.floor((x - mi.x0) / mi.res), j = Math.floor((z - mi.z0) / mi.res);
  if (i < 0 || j < 0 || i >= mi.w || j >= mi.h) return false;
  const k = j * mi.w + i; return (M.a.mask[k >> 3] >> (k & 7)) & 1;
}
export function chunkRow(cx, cz) { return M.chunkIdx.get(cx + ',' + cz); }

// nejbližší bod na silniční síti (pro cíle misí)
export function nearestRoadPoint(x, z, maxCls = 4) {
  const E = M.a.roadEdges, P = M.a.roadPts; let best = null, bd = 1e18;
  for (let i = 0; i < E.length / 8; i++) {
    if (E[i * 8 + 6] > maxCls) continue;
    const s = E[i * 8 + 2], n = E[i * 8 + 3];
    for (let k = 0; k < n - 1; k++) {
      const x1 = P[(s + k) * 2], z1 = P[(s + k) * 2 + 1], x2 = P[(s + k + 1) * 2], z2 = P[(s + k + 1) * 2 + 1];
      const dx = x2 - x1, dz = z2 - z1, L = dx * dx + dz * dz || 1;
      let t = ((x - x1) * dx + (z - z1) * dz) / L; t = Math.max(0, Math.min(1, t));
      const px = x1 + dx * t, pz = z1 + dz * t, d = (px - x) ** 2 + (pz - z) ** 2;
      if (d < bd) { bd = d; best = { x: px, z: pz, edge: i, ang: Math.atan2(dx, dz) }; }
    }
  }
  return best;
}
export function nearestNode(x, z, nodes = M.a.roadNodes) {
  let b = -1, bd = 1e18;
  for (let i = 0; i < nodes.length / 2; i++) { const d = (nodes[i * 2] - x) ** 2 + (nodes[i * 2 + 1] - z) ** 2; if (d < bd) { bd = d; b = i; } }
  return b;
}
// A* po silniční síti (policie)
export function findPath(fromNode, toNode, maxIter = 4000) {
  const N = M.a.roadNodes, E = M.a.roadEdges, adj = M.roadAdj;
  const g = new Map([[fromNode, 0]]), came = new Map(), open = [[0, fromNode]];
  const h = (i) => Math.hypot(N[i * 2] - N[toNode * 2], N[i * 2 + 1] - N[toNode * 2 + 1]);
  let it = 0;
  while (open.length && it++ < maxIter) {
    let bi = 0; for (let i = 1; i < open.length; i++) if (open[i][0] < open[bi][0]) bi = i;
    const [, cur] = open.splice(bi, 1)[0];
    if (cur === toNode) break;
    for (const e of adj[cur]) {
      const a = E[e * 8], b = E[e * 8 + 1], nx = a === cur ? b : a;
      const len = edgeLen(e); const ng = g.get(cur) + len;
      if (!g.has(nx) || ng < g.get(nx)) { g.set(nx, ng); came.set(nx, [cur, e]); open.push([ng + h(nx), nx]); }
    }
  }
  if (!came.has(toNode)) return null;
  const path = []; let c = toNode;
  while (c !== fromNode) { const [p, e] = came.get(c); path.push({ e, from: p }); c = p; }
  return path.reverse();
}
const lenCache = new Map();
export function edgeLen(e) {
  if (lenCache.has(e)) return lenCache.get(e);
  const E = M.a.roadEdges, P = M.a.roadPts, s = E[e * 8 + 2], n = E[e * 8 + 3]; let L = 0;
  for (let k = 0; k < n - 1; k++) L += Math.hypot(P[(s + k + 1) * 2] - P[(s + k) * 2], P[(s + k + 1) * 2 + 1] - P[(s + k) * 2 + 1]);
  lenCache.set(e, L); return L;
}
// body hrany ve směru jízdy z uzlu "from"
export function edgePoints(G, e, from) {
  const E = G === 'tram' ? M.a.tramEdges : M.a.roadEdges, P = G === 'tram' ? M.a.tramPts : M.a.roadPts;
  const s = E[e * 8 + 2], n = E[e * 8 + 3]; const pts = [];
  for (let k = 0; k < n; k++) pts.push([P[(s + k) * 2], P[(s + k) * 2 + 1]]);
  if (E[e * 8 + 1] === from && E[e * 8] !== from) pts.reverse();
  return pts;
}
export function placeName(x, z) {
  let best = null, bd = 1e18;
  for (const p of M.meta.places) { if (p.t === 'city') continue; const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < bd) { bd = d; best = p; } }
  return best ? best.n : 'Ostrava';
}
