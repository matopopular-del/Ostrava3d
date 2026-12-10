import * as THREE from 'three';
import { M, terrainH, chunkRow } from './map.js';
const texLoader = new THREE.TextureLoader();
import { facadeTextures, FACADE_SCALE, roadTexture, groundTexture, neonTextures, softDot, textTexture } from './textures.js';

const CELL = 25;
const GCOL = [0x6f9a4e, 0x86a35a, 0x4c6b38, 0x6e8f55, 0x4f9a4a, 0x8a8478, 0xb4aca0, 0x3d5f6e];
const GY = [0.05, 0.05, 0.05, 0.05, 0.06, 0.025, 0.09, 0.07];
const RCOL = [0xffffff, 0xffffff, 0xffffff, 0xffffff, 0xf2f2f2, 0xe8e4dc, 0xd8d8d8, 0xc9bfae, 0xb0aca4];
const tmpC = new THREE.Color();

export class World {
  constructor(scene, opts) {
    this.scene = scene; this.opts = opts;
    this.CH = M.meta.CH;
    this.chunks = new Map(); this.cells = new Map(); this.queue = [];
    const ft = facadeTextures();
    this.wallMats = ft.map((t, i) => new THREE.MeshLambertMaterial({ map: i === 4 ? null : t.map, emissiveMap: t.emissive, emissive: 0xffe2b0, emissiveIntensity: 0, vertexColors: true }));
    this.roofMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.groundMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.waterMat = new THREE.MeshPhongMaterial({ color: 0x4a6f7c, specular: 0x8899aa, shininess: 90, transparent: true, opacity: 0.92 });
    this.roadMat = new THREE.MeshLambertMaterial({ map: roadTexture(), vertexColors: true });
    this.railMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.trunkMat = new THREE.MeshLambertMaterial({ color: 0x5a4030 });
    this.leafMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    this.poleMat = new THREE.MeshLambertMaterial({ color: 0x4a4e52 });
    this.lampHeadMat = new THREE.MeshLambertMaterial({ color: 0x888888, emissive: 0xffd08a, emissiveIntensity: 0 });
    this.wireMat = new THREE.LineBasicMaterial({ color: 0x222222 });
    this.neonMats = neonTextures().map(t => new THREE.MeshBasicMaterial({ map: t, side: THREE.DoubleSide }));
    this.bulbMat = new THREE.PointsMaterial({ map: softDot(), color: 0xffd27a, size: 0.9, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    this.chimMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.steelMat = new THREE.MeshLambertMaterial({ color: 0x3d4247 });
    this.bronzeMat = new THREE.MeshLambertMaterial({ color: 0x4d5a4a });
    this.stoneMat = new THREE.MeshLambertMaterial({ color: 0xb8b0a0 });
    this.signMat = new THREE.MeshLambertMaterial({ map: textTexture('ZASTÁVKA', { fg: '#fff', bg: '#1f5fbf', font: 'bold 34px sans-serif', w: 256, h: 64 }) });
    // sdílené geometrie
    this.gCrown = new THREE.IcosahedronGeometry(2.6, 0); this.gCrown.scale(1, 1.15, 1); this.gCrown.translate(0, 5.2, 0);
    this.gCone = new THREE.ConeGeometry(2.1, 7.5, 7); this.gCone.translate(0, 5.8, 0);
    this.gTrunk = new THREE.CylinderGeometry(0.22, 0.3, 3.2, 5); this.gTrunk.translate(0, 1.6, 0);
    this.gPole = new THREE.CylinderGeometry(0.09, 0.12, 7.5, 5); this.gPole.translate(0, 3.75, 0);
    this.gHead = new THREE.BoxGeometry(1.4, 0.18, 0.45); this.gHead.translate(0.6, 7.45, 0);
    this.gTramPole = new THREE.CylinderGeometry(0.12, 0.16, 7, 6); this.gTramPole.translate(0, 3.5, 0);
    this.gPool = new THREE.PlaneGeometry(13, 13); this.gPool.rotateX(-Math.PI / 2); this.gPool.translate(1.5, 0.3, 0);
    this.poolMat = new THREE.MeshBasicMaterial({ map: softDot(), color: 0xffc070, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
    // POI podle chunků
    this.poiByChunk = new Map();
    for (const p of M.meta.pois) this.bucket(this.poiByChunk, p.x, p.z, p);
    for (const s of M.meta.stops) this.bucket(this.poiByChunk, s.x, s.z, { t: 'stop', ...s });
    this.stodolniNi = M.names.indexOf('Stodolní') + 1;
    // zem
    const gt = groundTexture(); gt.repeat.set(500, 500);
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000), new THREE.MeshLambertMaterial({ map: gt, color: 0xffffff }));
    this.ground.rotation.x = -Math.PI / 2; this.ground.position.y = M.T ? -4 : -0.02; scene.add(this.ground);
    this.terrainMats = new Set(); this.gGroundTex = gt;
    this.buildHalda();
  }
  bucket(map, x, z, v) { const k = Math.floor(x / this.CH) + ',' + Math.floor(z / this.CH); if (!map.has(k)) map.set(k, []); map.get(k).push(v); }

  buildHalda() {
    const h = M.halda; const S = 1000, N = 80;
    if (M.T) { this.smoke = []; const st = softDot(); for (let i = 0; i < 6; i++) { const sx = h.x - 90 + i * 40, sz = h.z - 30 + (i % 2) * 50; for (let k = 0; k < 6; k++) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: st, color: 0xd8d2c8, transparent: true, opacity: 0.25, depthWrite: false })); sp.userData = { x: sx, z: sz, t: k / 6 }; this.scene.add(sp); this.smoke.push(sp); } } return; }
    const g = new THREE.PlaneGeometry(S, S, N, N); g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position, col = []; const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i) + h.x, z = pos.getZ(i) + h.z, y = terrainH(x, z);
      pos.setXYZ(i, x, y > 0.01 ? y : -0.5, z);
      const n = Math.sin(x * 0.07) * Math.cos(z * 0.05) * 0.5 + Math.sin(x * 0.21 + z * 0.13) * 0.3;
      c.setHex(y > 38 ? 0x4a3d33 : 0x4f5e36).lerp(new THREE.Color(0x2e2a26), 0.25 + n * 0.25); col.push(c.r, c.g, c.b);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals();
    this.haldaMesh = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true }));
    this.scene.add(this.haldaMesh);
    // kouřící místa – halda pořád hoří uvnitř
    this.smoke = [];
    const st = softDot();
    for (let i = 0; i < 5; i++) {
      const sx = h.x - 120 + i * 60, sz = h.z - 40 + (i % 2) * 70;
      for (let k = 0; k < 7; k++) {
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: st, color: 0xd8d2c8, transparent: true, opacity: 0.25, depthWrite: false }));
        sp.userData = { x: sx, z: sz, t: k / 7 }; this.scene.add(sp); this.smoke.push(sp);
      }
    }
  }

  // ---------- streamování ----------
  update(px, pz, dt) {
    const CH = this.CH, R = this.opts.viewDist + 120;
    const cx0 = Math.floor((px - R) / CH), cx1 = Math.floor((px + R) / CH), cz0 = Math.floor((pz - R) / CH), cz1 = Math.floor((pz + R) / CH);
    const want = [];
    for (let cx = cx0; cx <= cx1; cx++) for (let cz = cz0; cz <= cz1; cz++) {
      const k = cx + ',' + cz; if (this.chunks.has(k)) continue;
      const d = Math.hypot((cx + 0.5) * CH - px, (cz + 0.5) * CH - pz); if (d > R) continue;
      want.push([d, cx, cz]);
    }
    want.sort((a, b) => a[0] - b[0]);
    const t0 = performance.now();
    for (const [, cx, cz] of want) { this.buildChunk(cx, cz); if (performance.now() - t0 > this.opts.buildBudget) break; }
    for (const [k, c] of this.chunks) if (Math.hypot(c.cx - px, c.cz - pz) > R + 260) this.unload(k);
    this.ground.position.set(Math.round(px / 100) * 100, this.ground.position.y, Math.round(pz / 100) * 100);
    for (const sp of this.smoke) {
      const u = sp.userData; u.t = (u.t + dt * 0.06) % 1;
      const y = terrainH(u.x, u.z) + u.t * 40; sp.position.set(u.x + u.t * 18, y, u.z + Math.sin(u.t * 6) * 4);
      const s = 8 + u.t * 26; sp.scale.set(s, s, 1); sp.material.opacity = 0.32 * Math.sin(u.t * Math.PI);
    }
  }
  loadAround(px, pz) { const b = this.opts.buildBudget; this.opts.buildBudget = 1e9; this.update(px, pz, 0); this.opts.buildBudget = b; }
  unload(k) {
    const c = this.chunks.get(k);
    c.group.traverse(o => { if (o.geometry && !o.userData.shared) o.geometry.dispose(); if (o.userData.ownMat) { if (o.material.map && o.material.map !== this.gGroundTex) o.material.map.dispose(); o.material.dispose(); this.terrainMats.delete(o.material); } });
    this.scene.remove(c.group);
    for (const ck of c.cellKeys) { const L = this.cells.get(ck); if (L) { const f = L.filter(e => e.k !== k); if (f.length) this.cells.set(ck, f); else this.cells.delete(ck); } }
    this.chunks.delete(k);
  }

  buildChunk(cx, cz) {
    const k = cx + ',' + cz, CH = this.CH;
    const group = new THREE.Group();
    const chunk = { group, cx: (cx + 0.5) * CH, cz: (cz + 0.5) * CH, cellKeys: new Set() };
    this.chunks.set(k, chunk);
    const row = chunkRow(cx, cz);
    if (M.T) this.buildTerrain(cx, cz, group);
    if (row) {
      this.buildBuildings(row, group, chunk, k);
      this.buildGround(row, group);
      this.buildRoads(row, group, chunk, k);
      this.buildRails(row, group);
      this.buildTrees(row, group);
    }
    this.buildPois(this.poiByChunk.get(k) || [], group);
    this.scene.add(group);
  }
  buildTerrain(cx, cz, group) {
    const CH = this.CH, N = 20, x0 = cx * CH, z0 = cz * CH, key = cx + ',' + cz;
    const pos = new Float32Array((N + 1) * (N + 1) * 3), uv = new Float32Array((N + 1) * (N + 1) * 2), idx = [];
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
      const x = x0 + i / N * CH, z = z0 + j / N * CH, k = j * (N + 1) + i;
      pos[k * 3] = x; pos[k * 3 + 1] = terrainH(x, z); pos[k * 3 + 2] = z; uv[k * 2] = i / N; uv[k * 2 + 1] = 1 - j / N;
      if (i < N && j < N) { const a = k, b = k + 1, c = k + N + 1, d = k + N + 2; idx.push(a, c, b, b, c, d); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    const mat = new THREE.MeshLambertMaterial({ color: 0x9a978e, emissive: 0xffffff, emissiveIntensity: 0 });
    if (M.ortoSet.has(key)) texLoader.load(`orto/${cx}_${cz}.webp`, (t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; mat.map = t; mat.emissiveMap = t; mat.color.set(0xffffff); mat.needsUpdate = true; });
    else { mat.map = this.gGroundTex; }
    mat.emissiveIntensity = this.groundGlow || 0; this.terrainMats.add(mat);
    const m = new THREE.Mesh(g, mat); m.userData.ownMat = true; group.add(m);
  }
  addCellEdge(chunk, k, x1, z1, x2, z2, ylo = -1e9, yhi = 1e9) {
    const i0 = Math.floor(Math.min(x1, x2) / CELL), i1 = Math.floor(Math.max(x1, x2) / CELL), j0 = Math.floor(Math.min(z1, z2) / CELL), j1 = Math.floor(Math.max(z1, z2) / CELL);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const ck = i + ',' + j; let L = this.cells.get(ck); if (!L) this.cells.set(ck, L = []);
      let e = L.find(q => q.k === k); if (!e) L.push(e = { k, e: [] });
      e.e.push(x1, z1, x2, z2, ylo, yhi); chunk.cellKeys.add(ck);
    }
  }

  buildBuildings(row, group, chunk, key) {
    const I = M.a.bInfo, RG = M.a.bRing, P = M.a.pts, RI = M.a.roofIdx;
    const W = Array.from({ length: 6 }, () => ({ p: [], n: [], u: [], c: [] }));
    const RF = { p: [], n: [], c: [] };
    const col = new THREE.Color(), rcol = new THREE.Color();
    for (let b = row.b0; b < row.b0 + row.bn; b++) {
      const o = b * 12;
      const rs = I[o], rc = I[o + 1], h = I[o + 2], minH = I[o + 3], roofH = I[o + 4], shape = I[o + 5], style = I[o + 6];
      col.setHex(I[o + 7]); rcol.setHex(I[o + 8]); const ang = I[o + 9], ri0 = I[o + 10], rin = I[o + 11];
      const os = RG[rs * 2], on = RG[rs * 2 + 1];
      let cxx = 0, czz = 0; for (let i = 0; i < on; i++) { cxx += P[(os + i) * 2]; czz += P[(os + i) * 2 + 1]; } cxx /= on; czz /= on;
      let base = 1e9; for (let i = 0; i < on; i++) base = Math.min(base, terrainH(P[(os + i) * 2], P[(os + i) * 2 + 1])); base -= M.T ? 0.3 : 0; if (!M.T && base < 0.2) base = 0;
      const wallTop = base + h - (shape > 0 ? roofH : 0), wallBot = base + minH;
      const [sw, sh] = FACADE_SCALE[style]; const tu = 1 / (sw * 4), tv = 1 / (sh * 4);
      const w = W[style];
      const shade = 0.92 + ((b * 2654435761) % 1000) / 1000 * 0.16;
      const cr = Math.min(1, col.r * shade), cg = Math.min(1, col.g * shade), cb = Math.min(1, col.b * shade);
      const pts0 = rs * 2; void pts0;
      const ground = minH < 2.5;
      for (let r = 0; r < rc; r++) {
        const s = RG[(rs + r) * 2], n = RG[(rs + r) * 2 + 1];
        let A = 0; for (let i = 0; i < n; i++) { const j = (i + 1) % n; A += P[(s + i) * 2] * P[(s + j) * 2 + 1] - P[(s + j) * 2] * P[(s + i) * 2 + 1]; }
        const swap = r === 0 ? A > 0 : A < 0;
        let dist = 0;
        for (let i = 0; i < n; i++) {
          const j = (i + 1) % n;
          let ax = P[(s + i) * 2], az = P[(s + i) * 2 + 1], bx = P[(s + j) * 2], bz = P[(s + j) * 2 + 1];
          const L = Math.hypot(bx - ax, bz - az); const u0 = dist * tu, u1 = (dist + L) * tu; dist += L;
          if (ground) this.addCellEdge(chunk, key, ax, az, bx, bz, wallBot - 0.5, base + h);
          let ua = u0, ub = u1;
          if (swap) { [ax, bx] = [bx, ax]; [az, bz] = [bz, az]; [ua, ub] = [u1, u0]; }
          const nx = -(bz - az) / (L || 1), nz = (bx - ax) / (L || 1);
          const v0 = 0, v1 = (wallTop - wallBot) * tv;
          w.p.push(ax, wallBot, az, bx, wallBot, bz, bx, wallTop, bz, ax, wallBot, az, bx, wallTop, bz, ax, wallTop, az);
          for (let q = 0; q < 6; q++) { w.n.push(nx, 0, nz); w.c.push(cr, cg, cb); }
          w.u.push(ua, v0, ub, v0, ub, v1, ua, v0, ub, v1, ua, v1);
        }
      }
      // střechy
      const C = [cxx, wallTop - 2, czz];
      const tri = (ax, ay, az, bx, by, bz, qx, qy, qz, c) => {
        const ux = bx - ax, uy = by - ay, uz = bz - az, vx = qx - ax, vy = qy - ay, vz = qz - az;
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
        const mx = (ax + bx + qx) / 3 - C[0], my = (ay + by + qy) / 3 - C[1], mz = (az + bz + qz) / 3 - C[2];
        if (nx * mx + ny * my + nz * mz < 0) { RF.p.push(ax, ay, az, qx, qy, qz, bx, by, bz); nx = -nx; ny = -ny; nz = -nz; } else RF.p.push(ax, ay, az, bx, by, bz, qx, qy, qz);
        for (let q = 0; q < 3; q++) { RF.n.push(nx, ny, nz); RF.c.push(c.r, c.g, c.b); }
      };
      const px = (i) => P[(os + i) * 2], pz = (i) => P[(os + i) * 2 + 1];
      if (shape === 0) {
        const allPx = [], allPz = [];
        for (let r = 0; r < rc; r++) { const s = RG[(rs + r) * 2], n = RG[(rs + r) * 2 + 1]; for (let i = 0; i < n; i++) { allPx.push(P[(s + i) * 2]); allPz.push(P[(s + i) * 2 + 1]); } }
        for (let t = ri0; t < ri0 + rin; t += 3) { const a = RI[t], b2 = RI[t + 1], c2 = RI[t + 2]; tri(allPx[a], wallTop, allPz[a], allPx[b2], wallTop, allPz[b2], allPx[c2], wallTop, allPz[c2], rcol); }
      } else if (shape === 3) {
        const ay = wallTop + roofH;
        for (let i = 0; i < on; i++) { const j = (i + 1) % on; tri(px(i), wallTop, pz(i), px(j), wallTop, pz(j), cxx, ay, czz, rcol); }
      } else if (shape === 5) { // valba po obvodu: hřeben = obrys posunutý dovnitř
        const yt = wallTop + roofH;
        let per = 0, area = 0; for (let i = 0; i < on; i++) { const j = (i + 1) % on; per += Math.hypot(px(j) - px(i), pz(j) - pz(i)); area += px(i) * pz(j) - px(j) * pz(i); }
        let hper = 0; for (let r = 1; r < rc; r++) { const s = RG[(rs + r) * 2], n = RG[(rs + r) * 2 + 1]; for (let i = 0; i < n; i++) { const j = (i + 1) % n; hper += Math.hypot(P[(s + j) * 2] - P[(s + i) * 2], P[(s + j) * 2 + 1] - P[(s + i) * 2 + 1]); } }
        const d = Math.max(1, Math.min(12, Math.abs(area) / 2 / ((per + hper) / 2 || 1) * 1.0));
        const insets = [];
        for (let r = 0; r < rc; r++) {
          const s = RG[(rs + r) * 2], n = RG[(rs + r) * 2 + 1]; const X = (i) => P[(s + ((i % n) + n) % n) * 2], Z = (i) => P[(s + ((i % n) + n) % n) * 2 + 1];
          let A = 0; for (let i = 0; i < n; i++) A += X(i) * Z(i + 1) - X(i + 1) * Z(i);
          const sign = (r === 0 ? 1 : -1) * (A > 0 ? 1 : -1); // posun směrem do hmoty budovy
          const ins = [];
          for (let i = 0; i < n; i++) {
            let e1x = X(i) - X(i - 1), e1z = Z(i) - Z(i - 1), e2x = X(i + 1) - X(i), e2z = Z(i + 1) - Z(i); const l1 = Math.hypot(e1x, e1z) || 1, l2 = Math.hypot(e2x, e2z) || 1; e1x /= l1; e1z /= l1; e2x /= l2; e2z /= l2;
            let nx = -(e1z + e2z), nz = e1x + e2x; const nl = Math.hypot(nx, nz) || 1; nx /= nl; nz /= nl;
            const cosA = nx * -e2z + nz * e2x; const m = Math.min(2.2, 1 / Math.max(0.3, Math.abs(cosA)));
            ins.push([X(i) + nx * d * m * sign, Z(i) + nz * d * m * sign]);
          }
          for (let i = 0; i < n; i++) { const j = (i + 1) % n; tri(X(i), wallTop, Z(i), X(j), wallTop, Z(j), ins[j][0], yt, ins[j][1], rcol); tri(X(i), wallTop, Z(i), ins[j][0], yt, ins[j][1], ins[i][0], yt, ins[i][1], rcol); }
          insets.push(ins);
        }
        try { // vrchní plocha mezi hřebeny
          const o = insets[0].map(q => new THREE.Vector2(q[0], q[1])), hs = insets.slice(1).map(r => r.map(q => new THREE.Vector2(q[0], q[1])));
          const all = [...insets[0], ...insets.slice(1).flat()];
          for (const [a, b2, c2] of THREE.ShapeUtils.triangulateShape(o, hs)) tri(all[a][0], yt, all[a][1], all[b2][0], yt, all[b2][1], all[c2][0], yt, all[c2][1], rcol);
        } catch (e) { /* nevadí */ }
      } else if (shape === 4) {
        const K = 5; let prev = null;
        for (let kk = 0; kk <= K; kk++) {
          const t = kk / K * Math.PI / 2, sc = Math.cos(t), y = wallTop + roofH * Math.sin(t);
          const ring = []; for (let i = 0; i < on; i++) ring.push([cxx + (px(i) - cxx) * sc, y, czz + (pz(i) - czz) * sc]);
          if (prev) for (let i = 0; i < on; i++) { const j = (i + 1) % on; tri(...prev[i], ...prev[j], ...ring[j], rcol); tri(...prev[i], ...ring[j], ...ring[i], rcol); }
          prev = ring;
        }
      } else {
        const c = Math.cos(ang), s2 = Math.sin(ang);
        let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
        for (let i = 0; i < on; i++) { const u = px(i) * c + pz(i) * s2, v = -px(i) * s2 + pz(i) * c; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
        const ov = 0.35; u0 -= ov; u1 += ov; v0 -= ov; v1 += ov;
        const along = (u1 - u0) >= (v1 - v0);
        const W2 = (u, v, y) => [u * c - v * s2, y, u * s2 + v * c];
        const yt = wallTop + roofH, ye = wallTop - 0.15;
        let L0, L1, S0, S1; if (along) { L0 = u0; L1 = u1; S0 = v0; S1 = v1; } else { L0 = v0; L1 = v1; S0 = u0; S1 = u1; }
        const P2 = (l, sv, y) => along ? W2(l, sv, y) : W2(sv, l, y);
        const sm = (S0 + S1) / 2, half = (S1 - S0) / 2;
        let r0 = L0, r1 = L1; if (shape === 2) { r0 = L0 + half; r1 = L1 - half; if (r0 > r1) r0 = r1 = (L0 + L1) / 2; }
        const a1 = P2(L0, S0, ye), a2 = P2(L1, S0, ye), a3 = P2(L1, S1, ye), a4 = P2(L0, S1, ye), k0 = P2(r0, sm, yt), k1 = P2(r1, sm, yt);
        tri(...a1, ...a2, ...k1, rcol); tri(...a1, ...k1, ...k0, rcol);
        tri(...a3, ...a4, ...k0, rcol); tri(...a3, ...k0, ...k1, rcol);
        const endCol = shape === 1 ? col : rcol;
        tri(...a1, ...k0, ...a4, endCol); tri(...a2, ...a3, ...k1, endCol);
      }
    }
    W.forEach((w, i) => {
      if (!w.p.length) return;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(w.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(w.n, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(w.u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(w.c, 3));
      group.add(new THREE.Mesh(g, this.wallMats[i]));
    });
    if (RF.p.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(RF.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(RF.n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(RF.c, 3));
      group.add(new THREE.Mesh(g, this.roofMat));
    }
  }

  buildGround(row, group) {
    const G = M.a.gtri; const p = [], c = [], wp = [];
    for (let i = row.g0; i < row.g0 + row.gn; i += 3) {
      const kind = G[i * 3 + 2];
      if (M.hasOrto && kind !== 7) continue; // zem je z ortofota, kreslí se jen voda
      const ys = [0, 1, 2].map(q => terrainH(G[(i + q) * 3], G[(i + q) * 3 + 1]));
      if (!M.T && ys[0] + ys[1] + ys[2] > 0.5 && kind !== 6) continue; // na haldě je vlastní terén
      for (let q = 0; q < 3; q++) {
        const x = G[(i + q) * 3], z = G[(i + q) * 3 + 1];
        if (kind === 7) wp.push(x, M.T ? ys[q] + 0.35 : GY[7], z);
        else { p.push(x, GY[kind] + ys[q], z); tmpC.setHex(GCOL[kind]); c.push(tmpC.r, tmpC.g, tmpC.b); }
      }
    }
    const fixWinding = (arr) => { for (let i = 0; i < arr.length; i += 9) { const ux = arr[i + 3] - arr[i], uz = arr[i + 5] - arr[i + 2], vx = arr[i + 6] - arr[i], vz = arr[i + 8] - arr[i + 2]; if (uz * vx - ux * vz < 0) { for (let q = 0; q < 3; q++) { const t = arr[i + 3 + q]; arr[i + 3 + q] = arr[i + 6 + q]; arr[i + 6 + q] = t; } } } };
    if (p.length) {
      fixWinding(p);
      // barvy se při prohození vrcholů neprohazují – všechny tři mají stejnou barvu
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
      const n = new Float32Array(p.length); for (let i = 1; i < n.length; i += 3) n[i] = 1; g.setAttribute('normal', new THREE.BufferAttribute(n, 3));
      group.add(new THREE.Mesh(g, this.groundMat));
    }
    if (wp.length) {
      fixWinding(wp);
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(wp, 3));
      const n = new Float32Array(wp.length); for (let i = 1; i < n.length; i += 3) n[i] = 1; g.setAttribute('normal', new THREE.BufferAttribute(n, 3));
      group.add(new THREE.Mesh(g, this.waterMat));
    }
  }

  buildRoads(row, group, chunk, key) {
    const S = M.a.segs; const p = [], u = [], c = [], n = [];
    const lamps = []; const bridge = []; const neon = []; const bulbs = [];
    const pushV = (x, y, z, uu, vv, col) => { p.push(x, y, z); u.push(uu, vv); c.push(col.r, col.g, col.b); n.push(0, 1, 0); };
    for (let i = row.s0; i < row.s0 + row.sn; i++) {
      const o = i * 10, x1 = S[o], z1 = S[o + 1], x2 = S[o + 2], z2 = S[o + 3], w = S[o + 4], cls = S[o + 5], fl = S[o + 6], ni = S[o + 7];
      if (M.hasOrto && cls >= 6 && !(fl & 1)) continue; // drobné cesty jsou vidět na ortofotu
      const dx = x2 - x1, dz = z2 - z1, L = Math.hypot(dx, dz) || 1, ex = -dz / L * w / 2, ez = dx / L * w / 2;
      const y0 = M.T ? (cls >= 6 ? 0.2 : 0.24 + (7 - cls) * 0.008) : (cls >= 8 ? 0.1 : cls === 7 ? 0.105 : cls === 6 ? 0.11 : 0.12 + (7 - cls) * 0.006);
      const t1 = M.T ? S[o + 8] : terrainH(x1, z1), t2 = M.T ? S[o + 9] : terrainH(x2, z2);
      tmpC.setHex(RCOL[cls]);
      const lined = cls <= 3 && !(fl & 2);
      const ua = lined ? 0.5 : 0.25, ub = lined ? 1 : 0.25, v = L / 8;
      // pozor na orientaci: normála nahoru
      pushV(x1 + ex, y0 + t1, z1 + ez, ua, 0, tmpC); pushV(x2 + ex, y0 + t2, z2 + ez, ua, v, tmpC); pushV(x2 - ex, y0 + t2, z2 - ez, ub, v, tmpC);
      pushV(x1 + ex, y0 + t1, z1 + ez, ua, 0, tmpC); pushV(x2 - ex, y0 + t2, z2 - ez, ub, v, tmpC); pushV(x1 - ex, y0 + t1, z1 - ez, ub, 0, tmpC);
      // kruhové spoje
      for (const [jx, jz, jt] of [[x1, z1, t1], [x2, z2, t2]]) {
        const R2 = w / 2, K = 8;
        for (let q = 0; q < K; q++) {
          const a0 = q / K * Math.PI * 2, a1 = (q + 1) / K * Math.PI * 2;
          pushV(jx, y0 - 0.004 + jt, jz, 0.25, 0, tmpC); pushV(jx + Math.cos(a1) * R2, y0 - 0.004 + jt, jz + Math.sin(a1) * R2, 0.25, 0, tmpC); pushV(jx + Math.cos(a0) * R2, y0 - 0.004 + jt, jz + Math.sin(a0) * R2, 0.25, 0, tmpC);
        }
      }
      // lampy podél hlavních silnic
      if (cls <= 4 && !(fl & 1)) {
        const step = 32; const n0 = Math.floor(L / step);
        for (let q = 0; q <= n0; q++) {
          const t = (q + 0.5) / (n0 + 1); const side = (Math.floor((x1 + z1) * 0.1) + q) % 2 ? 1 : -1;
          const off = (w / 2 + 0.9) * side;
          const lx = x1 + dx * t + (-dz / L) * off, lz = z1 + dz * t + (dx / L) * off;
          lamps.push(lx, lz, Math.atan2(side * dx, side * dz));
        }
      }
      if ((fl & 1) && cls <= 8) bridge.push([x1, z1, x2, z2, w, t1, t2]);
      if (this.stodolniNi && ni === this.stodolniNi) {
        const step = 7; for (let q = 0; q * step < L; q++) {
          const t = q * step / L, side = q % 2 ? 1 : -1;
          const bx = x1 + dx * t + (-dz / L) * (w / 2 + 1.6) * side, bz = z1 + dz * t + (dx / L) * (w / 2 + 1.6) * side;
          neon.push([bx, bz, Math.atan2(dx, dz), (((q * 7 + Math.floor(x1)) % this.neonMats.length) + this.neonMats.length) % this.neonMats.length]);
          if (q % 2 === 0) { const ax = x1 + dx * t + (-dz / L) * (w / 2 + 2), az = z1 + dz * t + (dx / L) * (w / 2 + 2), cx2 = x1 + dx * t - (-dz / L) * (w / 2 + 2), cz2 = z1 + dz * t - (dx / L) * (w / 2 + 2); for (let s = 0; s <= 6; s++) { const f = s / 6; bulbs.push(ax + (cx2 - ax) * f, t1 + 6.2 - Math.sin(f * Math.PI) * 0.7, az + (cz2 - az) * f); } }
        }
      }
    }
    if (p.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
      const m = new THREE.Mesh(g, this.roadMat); group.add(m);
    }
    if (lamps.length) {
      const cnt = lamps.length / 3, poles = new THREE.InstancedMesh(this.gPole, this.poleMat, cnt), heads = new THREE.InstancedMesh(this.gHead, this.lampHeadMat, cnt);
      const mt = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1);
      for (let i = 0; i < cnt; i++) { e.set(0, lamps[i * 3 + 2], 0); q.setFromEuler(e); mt.compose(new THREE.Vector3(lamps[i * 3], terrainH(lamps[i * 3], lamps[i * 3 + 1]), lamps[i * 3 + 1]), q, one); poles.setMatrixAt(i, mt); heads.setMatrixAt(i, mt); }
      const pools = new THREE.InstancedMesh(this.gPool, this.poolMat, cnt);
      for (let i = 0; i < cnt; i++) { poles.getMatrixAt(i, mt); pools.setMatrixAt(i, mt); }
      poles.userData.shared = heads.userData.shared = pools.userData.shared = true; group.add(poles, heads, pools);
    }
    if (bridge.length) { // zábradlí mostů
      const bp = [], bn = [];
      for (const [x1, z1, x2, z2, w, h1, h2] of bridge) {
        const dx = x2 - x1, dz = z2 - z1, L = Math.hypot(dx, dz) || 1, nx = -dz / L, nz = dx / L;
        for (const s of [-1, 1]) {
          const ox = nx * (w / 2 + 0.2) * s, oz = nz * (w / 2 + 0.2) * s;
          const ya0 = M.T ? h1 - 1.1 : 0.1, yb0 = M.T ? h2 - 1.1 : 0.1, ya1 = M.T ? h1 + 1.2 : 1.15, yb1 = M.T ? h2 + 1.2 : 1.15;
          const A = [x1 + ox, z1 + oz], B = [x2 + ox, z2 + oz];
          if (M.T && chunk) this.addCellEdge(chunk, key, A[0], A[1], B[0], B[1], Math.min(h1, h2) - 0.4, Math.max(h1, h2) + 1.2);
          bp.push(A[0], ya0, A[1], B[0], yb0, B[1], B[0], yb1, B[1], A[0], ya0, A[1], B[0], yb1, B[1], A[0], ya1, A[1]);
          bp.push(B[0], yb0, B[1], A[0], ya0, A[1], A[0], ya1, A[1], B[0], yb0, B[1], A[0], ya1, A[1], B[0], yb1, B[1]);
          for (let q = 0; q < 6; q++) bn.push(nx * s, 0, nz * s); for (let q = 0; q < 6; q++) bn.push(-nx * s, 0, -nz * s);
        }
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(bn, 3));
      group.add(new THREE.Mesh(g, this.stoneMat));
    }
    for (const [x, z, a, mi] of neon) {
      const m = new THREE.Mesh(this.neonGeo || (this.neonGeo = new THREE.PlaneGeometry(2.6, 0.66)), this.neonMats[mi]);
      m.userData.shared = true; m.position.set(x, terrainH(x, z) + 3.6 + (mi % 3) * 0.8, z); m.rotation.y = a; group.add(m);
    }
    if (bulbs.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(bulbs, 3)); group.add(new THREE.Points(g, this.bulbMat)); }
  }

  buildRails(row, group) {
    const R = M.a.rails; const p = [], c = [], n = []; const wires = []; const poles = [];
    let Y1 = 0, Y2 = 0;
    const quad = (x1, z1, x2, z2, off, w, y, col) => {
      const dx = x2 - x1, dz = z2 - z1, L = Math.hypot(dx, dz) || 1, nx = -dz / L, nz = dx / L;
      const a = [x1 + nx * (off - w / 2), z1 + nz * (off - w / 2)], b = [x1 + nx * (off + w / 2), z1 + nz * (off + w / 2)], cc = [x2 + nx * (off + w / 2), z2 + nz * (off + w / 2)], d = [x2 + nx * (off - w / 2), z2 + nz * (off - w / 2)];
      const t1 = M.T ? Y1 : terrainH(x1, z1), t2 = M.T ? Y2 : terrainH(x2, z2);
      p.push(a[0], y + t1, a[1], b[0], y + t1, b[1], cc[0], y + t2, cc[1], a[0], y + t1, a[1], cc[0], y + t2, cc[1], d[0], y + t2, d[1]);
      tmpC.setHex(col); for (let q = 0; q < 6; q++) { c.push(tmpC.r, tmpC.g, tmpC.b); n.push(0, 1, 0); }
    };
    for (let i = row.r0; i < row.r0 + row.rn; i++) {
      const o = i * 7, x1 = R[o], z1 = R[o + 1], x2 = R[o + 2], z2 = R[o + 3], tram = R[o + 4] & 1; Y1 = R[o + 5]; Y2 = R[o + 6];
      const lift = M.T ? 0.12 : 0;
      if (!tram) quad(x1, z1, x2, z2, 0, 3.4, 0.08 + lift, 0x77706a);
      quad(x1, z1, x2, z2, -0.72, 0.12, (tram ? 0.145 : 0.2) + lift * 1.5, 0x9a9ea2);
      quad(x1, z1, x2, z2, 0.72, 0.12, (tram ? 0.145 : 0.2) + lift * 1.5, 0x9a9ea2);
      if (tram) {
        const w1 = M.T ? Y1 : 0, w2 = M.T ? Y2 : 0;
        wires.push(x1, w1 + 6.2, z1, x2, w2 + 6.2, z2);
        const L = Math.hypot(x2 - x1, z2 - z1);
        if (((Math.abs(x1 * 13.1 + z1 * 7.3)) % 30) < L) { const dx = x2 - x1, dz = z2 - z1, nx = -dz / (L || 1), nz = dx / (L || 1); poles.push(x1 + nx * 4.2, z1 + nz * 4.2); }
      }
    }
    if (p.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); group.add(new THREE.Mesh(g, this.railMat)); }
    if (wires.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(wires, 3)); group.add(new THREE.LineSegments(g, this.wireMat)); }
    if (poles.length) {
      const im = new THREE.InstancedMesh(this.gTramPole, this.poleMat, poles.length / 2); const mt = new THREE.Matrix4();
      for (let i = 0; i < poles.length / 2; i++) { mt.makeTranslation(poles[i * 2], terrainH(poles[i * 2], poles[i * 2 + 1]) - 0.3, poles[i * 2 + 1]); im.setMatrixAt(i, mt); }
      im.userData.shared = true; group.add(im);
    }
  }

  buildTrees(row, group) {
    const T = M.a.trees; if (!row.tn) return;
    const dens = this.opts.treeDensity; const dec = [], con = [];
    for (let i = row.t0; i < row.t0 + row.tn; i++) { if (dens < 1 && ((i * 2654435761) >>> 0) % 100 >= dens * 100) continue; (T[i * 4 + 2] ? con : dec).push(i); }
    const mt = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), s = new THREE.Vector3(), cc = new THREE.Color();
    const all = [...dec, ...con];
    const trunks = new THREE.InstancedMesh(this.gTrunk, this.trunkMat, all.length);
    const mk = (list, geo, hue) => {
      if (!list.length) return;
      const im = new THREE.InstancedMesh(geo, this.leafMat, list.length);
      list.forEach((i, k) => {
        const x = T[i * 4], z = T[i * 4 + 1], sc = T[i * 4 + 3];
        e.set(0, (i * 1.7) % 6.28, 0); q.setFromEuler(e); v.set(x, terrainH(x, z), z); s.set(sc, sc * (0.85 + (i % 7) * 0.05), sc);
        mt.compose(v, q, s); im.setMatrixAt(k, mt);
        cc.setHSL(hue + ((i * 37) % 100) / 1000, 0.45 + ((i * 13) % 20) / 100, 0.25 + ((i * 7) % 15) / 100); im.setColorAt(k, cc);
      });
      im.userData.shared = true; group.add(im);
    };
    mk(dec, this.gCrown, 0.24); mk(con, this.gCone, 0.33);
    all.forEach((i, k) => { const x = T[i * 4], z = T[i * 4 + 1], sc = T[i * 4 + 3]; mt.makeScale(sc, sc, sc); mt.setPosition(x, terrainH(x, z), z); trunks.setMatrixAt(k, mt); });
    trunks.userData.shared = true; group.add(trunks);
  }

  buildPois(list, group) {
    for (const p of list) {
      const y = terrainH(p.x, p.z);
      if (p.t === 'chimney') {
        const h = p.h, g = new THREE.CylinderGeometry(Math.max(0.8, h * 0.022), Math.max(1.3, h * 0.045), h, 14, 6, true);
        g.translate(0, h / 2, 0); const col = []; const pos = g.attributes.position;
        for (let i = 0; i < pos.count; i++) { const yy = pos.getY(i); const top = yy > h * 0.86; tmpC.setHex(top ? (h > 100 && Math.floor(yy / 4) % 2 ? 0xd23a2a : 0xeeeeee) : 0x8a4a36); col.push(tmpC.r, tmpC.g, tmpC.b); }
        g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        const m = new THREE.Mesh(g, this.chimMat); m.position.set(p.x, y, p.z); group.add(m);
      } else if (p.t === 'headframe') group.add(headframe(p.x, y, p.z, p.h, this.steelMat));
      else if (p.t === 'mast') { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 1.6, p.h, 4, 1, true), this.steelMat); m.position.set(p.x, y + p.h / 2, p.z); group.add(m); }
      else if (p.t === 'monument') {
        const ped = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.6, 1.6), this.stoneMat); ped.position.set(p.x, y + 0.8, p.z);
        const fig = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.45, 2, 8), this.bronzeMat); fig.position.set(p.x, y + 2.6, p.z);
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 6), this.bronzeMat); head.position.set(p.x, y + 3.85, p.z);
        group.add(ped, fig, head);
      } else if (p.t === 'stop') {
        const pole = new THREE.Mesh(this.gStop || (this.gStop = new THREE.CylinderGeometry(0.06, 0.06, 2.8, 5)), this.poleMat); pole.userData.shared = true; pole.position.set(p.x + 2.6, y + 1.4, p.z);
        const sign = new THREE.Mesh(this.gSign || (this.gSign = new THREE.BoxGeometry(0.9, 0.24, 0.05)), this.signMat); sign.userData.shared = true; sign.position.set(p.x + 2.6, y + 2.7, p.z);
        group.add(pole, sign);
      }
    }
  }

  setNight(f) {
    this.groundGlow = (1 - f) * 0.35; for (const m of this.terrainMats) { m.emissiveIntensity = m.map && m.map !== this.gGroundTex ? this.groundGlow : 0; }
    for (const m of this.wallMats) m.emissiveIntensity = f * 0.95;
    this.lampHeadMat.emissiveIntensity = f * 1.4; this.poolMat.opacity = Math.max(0, f - 0.3) * 0.75; this.poolMat.visible = f > 0.3;
    this.bulbMat.opacity = 0.2 + f * 0.8;
    for (const m of this.neonMats) m.color.setScalar(0.55 + f * 0.45);
  }

  // ---------- kolize s budovami ----------
  collide(pos, r, y = null) {
    let hit = null;
    const i0 = Math.floor((pos.x - r) / CELL), i1 = Math.floor((pos.x + r) / CELL), j0 = Math.floor((pos.z - r) / CELL), j1 = Math.floor((pos.z + r) / CELL);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const L = this.cells.get(i + ',' + j); if (!L) continue;
      for (const ent of L) { const E = ent.e;
        for (let k = 0; k < E.length; k += 6) {
          if (y !== null && (y + 1.6 < E[k + 4] || y > E[k + 5])) continue;
          const x1 = E[k], z1 = E[k + 1], dx = E[k + 2] - x1, dz = E[k + 3] - z1, l2 = dx * dx + dz * dz || 1;
          let t = ((pos.x - x1) * dx + (pos.z - z1) * dz) / l2; t = t < 0 ? 0 : t > 1 ? 1 : t;
          const cx = x1 + dx * t, cz = z1 + dz * t; let ox = pos.x - cx, oz = pos.z - cz; const d = Math.hypot(ox, oz);
          if (d < r) {
            if (d < 1e-4) { ox = -dz; oz = dx; } const l = Math.hypot(ox, oz); ox /= l; oz /= l;
            pos.x = cx + ox * r; pos.z = cz + oz * r; hit = hit || { nx: ox, nz: oz };
          }
        }
      }
    }
    return hit;
  }
  // úseky silnic v okolí (nepotřebují načtený chunk)
  segmentsNear(x, z, rad = 1) {
    const out = []; const cx = Math.floor(x / this.CH), cz = Math.floor(z / this.CH);
    for (let i = cx - rad; i <= cx + rad; i++) for (let j = cz - rad; j <= cz + rad; j++) { const row = chunkRow(i, j); if (row) for (let s = row.s0; s < row.s0 + row.sn; s++) out.push(s); }
    return out;
  }
  streetName(x, z) {
    const S = M.a.segs; let best = 0, bd = 22 * 22;
    for (const i of this.segmentsNear(x, z, 0).concat(this.segmentsNear(x, z, 1))) {
      const o = i * 10; if (!S[o + 7] || S[o + 5] > 7) continue;
      const x1 = S[o], z1 = S[o + 1], dx = S[o + 2] - x1, dz = S[o + 3] - z1, l2 = dx * dx + dz * dz || 1;
      let t = ((x - x1) * dx + (z - z1) * dz) / l2; t = Math.max(0, Math.min(1, t));
      const d = (x1 + dx * t - x) ** 2 + (z1 + dz * t - z) ** 2; if (d < bd) { bd = d; best = S[o + 7]; }
    }
    return best ? M.names[best - 1] : '';
  }
}

function headframe(x, y, z, h, mat) { // těžní věž – ocelová příhradová konstrukce s koly
  const g = new THREE.Group(); g.position.set(x, y, z);
  const leg = (ax, az, bx, by, bz) => {
    const a = new THREE.Vector3(ax, 0, az), b = new THREE.Vector3(bx, by, bz), d = b.clone().sub(a), L = d.length();
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.5, L, 0.5), mat); m.position.copy(a).add(b).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); g.add(m);
  };
  for (const sx of [-2.2, 2.2]) for (const sz of [-2.2, 2.2]) leg(sx, sz, sx * 0.55, h, sz * 0.55);
  for (const sx of [-2.2, 2.2]) leg(sx, -9, sx * 0.55, h * 0.92, -0.5);
  for (let k = 1; k < 5; k++) { const yy = h * k / 5, s = 2.2 - (2.2 - 1.2) * k / 5; const r = new THREE.Mesh(new THREE.BoxGeometry(s * 2, 0.3, s * 2), mat); r.position.y = yy; g.add(r); }
  const plat = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.4, 3.4), mat); plat.position.y = h; g.add(plat);
  for (const sx of [-0.8, 0.8]) { const wh = new THREE.Mesh(new THREE.TorusGeometry(2.1, 0.18, 6, 18), mat); wh.position.set(sx, h + 2.1, 0); wh.rotation.y = Math.PI / 2; g.add(wh); }
  const house = new THREE.Mesh(new THREE.BoxGeometry(8, 6, 7), new THREE.MeshLambertMaterial({ color: 0x8a4a36 })); house.position.set(0, 3, -12); g.add(house);
  return g;
}
