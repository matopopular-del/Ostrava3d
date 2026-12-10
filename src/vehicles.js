import * as THREE from 'three';
import { M, terrainH, groundH, spawnH, waterAt, edgePoints, findPath, nearestNode } from './map.js';
import { makeCar, makeTramSection, makePantograph, makePerson, animatePerson, CAR_KINDS, CAR_COLORS } from './models.js';

const wrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const KIND_POOL = ['hatch', 'hatch', 'hatch', 'sedan', 'sedan', 'kombi', 'kombi', 'kombi', 'suv', 'van', 'sport'];

// ---------- mřížka uzlů pro rychlé vyhledávání ----------
let nodeGrid = null, tramGrid = null;
function grid(nodes) { const g = new Map(); for (let i = 0; i < nodes.length / 2; i++) { const k = Math.floor(nodes[i * 2] / 200) + ',' + Math.floor(nodes[i * 2 + 1] / 200); if (!g.has(k)) g.set(k, []); g.get(k).push(i); } return g; }
function nodesInRing(G, x, z, r0, r1) {
  const nodes = G === tramGrid ? M.a.tramNodes : M.a.roadNodes; const out = [];
  const c0 = Math.floor((x - r1) / 200), c1 = Math.floor((x + r1) / 200), d0 = Math.floor((z - r1) / 200), d1 = Math.floor((z + r1) / 200);
  for (let i = c0; i <= c1; i++) for (let j = d0; j <= d1; j++) for (const n of G.get(i + ',' + j) || []) { const d = Math.hypot(nodes[n * 2] - x, nodes[n * 2 + 1] - z); if (d >= r0 && d <= r1) out.push(n); }
  return out;
}
function allowedFrom(e, node) { const E = M.a.roadEdges, ow = E[e * 8 + 4]; if (!ow) return true; return ow === 1 ? E[e * 8] === node : E[e * 8 + 1] === node; }
function otherEnd(E, e, node) { return E[e * 8] === node ? E[e * 8 + 1] : E[e * 8]; }
function lanePts(e, from) {
  const E = M.a.roadEdges, pts = edgePoints('road', e, from), ow = E[e * 8 + 4], w = E[e * 8 + 5];
  const off = ow ? 0 : Math.max(1.7, Math.min(w / 4, 3.4));
  if (!off) return pts;
  return pts.map((p, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)]; const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1; return [p[0] + dz / L * off, p[1] - dx / L * off]; });
}

// ---------- VOZIDLO ----------
export class Vehicle {
  constructor(game, kind, color, role = '') {
    this.game = game; this.kind = kind; this.role = role; this.K = CAR_KINDS[kind];
    this.mesh = makeCar(kind, color, role); game.scene.add(this.mesh);
    this.x = 0; this.z = 0; this.y = 0; this.h = 0; this.vx = 0; this.vz = 0; this.vF = 0; this.steer = 0;
    this.health = 100; this.ai = null; this.npc = true; this.dead = false; this.sink = 0; this.stuck = 0; this.color = color;
    this.r = Math.max(this.K.W, this.K.L) * 0.5;
  }
  place(x, z, h) { this.x = x; this.z = z; this.h = h; this.vx = this.vz = this.vF = 0; this.y = spawnH(x, z); this.vy = 0; this.sync(0); }
  get speed() { return Math.hypot(this.vx, this.vz); }
  physics(dt, inp) {
    const K = this.K;
    if (this.dead) { inp = { throttle: 0, brake: 0, steer: 0, handbrake: 1 }; }
    let fx = Math.sin(this.h), fz = Math.cos(this.h), rx = Math.cos(this.h), rz = -Math.sin(this.h);
    let vF = this.vx * fx + this.vz * fz, vL = this.vx * rx + this.vz * rz;
    const thr = inp.throttle || 0, brk = inp.brake || 0;
    const maxS = K.max * (this.health < 30 ? 0.6 : 1) * (this.role === 'police' ? 1.08 : 1);
    if (thr > 0) vF += thr * K.acc * (vF < 0 ? 2.2 : Math.max(0.12, 1 - vF / maxS)) * dt;
    if (brk > 0) { if (vF > 0.8) vF -= brk * 20 * dt; else vF = Math.max(-11, vF - brk * K.acc * 0.7 * dt); }
    if (!thr && !brk) vF -= Math.sign(vF) * Math.min(Math.abs(vF), 2.2 * dt);
    if (inp.handbrake) vF -= Math.sign(vF) * Math.min(Math.abs(vF), 6 * dt);
    vF -= vF * Math.abs(vF) * 0.0006 * dt * 60 * dt;
    // svah
    const hf = groundH(this.x + fx * 2, this.z + fz * 2, this.y), hb = groundH(this.x - fx * 2, this.z - fz * 2, this.y);
    vF -= 9.8 * Math.max(-0.5, Math.min(0.5, (hf - hb) / 4)) * dt;
    this.steer += (clamp(inp.steer || 0, -1, 1) - this.steer) * Math.min(1, dt * 8);
    const ang = this.steer * 0.6 / (1 + Math.abs(vF) * 0.045);
    let yaw = vF * Math.tan(ang) / K.wb; if (inp.handbrake) yaw *= 1.45;
    this.h = wrap(this.h + yaw * dt);
    vL *= Math.exp(-(inp.handbrake ? 1.1 : 8) * dt);
    fx = Math.sin(this.h); fz = Math.cos(this.h); rx = Math.cos(this.h); rz = -Math.sin(this.h);
    this.vx = vF * fx + vL * rx; this.vz = vF * fz + vL * rz; this.vF = vF; this.drift = Math.abs(vL);
    const steps = Math.abs(vF) > 20 ? 2 : 1;
    for (let s = 0; s < steps; s++) {
      this.x += this.vx * dt / steps; this.z += this.vz * dt / steps;
      this.collideWorld();
    }
    // voda
    if (waterAt(this.x, this.z) && this.y < terrainH(this.x, this.z) + (M.T ? 1 : 0.5)) { this.sink += dt; this.vx *= 0.9; this.vz *= 0.9; } else this.sink = Math.max(0, this.sink - dt);
  }
  collideWorld() {
    const K = this.K, fx = Math.sin(this.h), fz = Math.cos(this.h), r = K.W / 2 + 0.12, off = K.L / 2 - r;
    for (const s of [1, -1, 0]) {
      const p = { x: this.x + fx * off * s, z: this.z + fz * off * s }; const ox = p.x, oz = p.z;
      const hit = this.game.world.collide(p, s === 0 ? K.W / 2 + 0.1 : r, this.y);
      if (hit) {
        this.x += p.x - ox; this.z += p.z - oz;
        const vn = this.vx * hit.nx + this.vz * hit.nz;
        if (vn < 0) { this.vx -= 1.35 * vn * hit.nx; this.vz -= 1.35 * vn * hit.nz; this.vx *= 0.8; this.vz *= 0.8; this.impact(-vn); }
      }
    }
  }
  impact(v) {
    if (v > 5) { this.health -= (v - 4) * 2.2; if (this.game.player.vehicle === this) { this.game.audio.crash(Math.min(1, v / 25)); this.game.shake = Math.min(1, v / 20); } }
    if (this.health <= 0 && !this.dead) { this.health = 0; this.dead = true; if (this.game.player.vehicle === this) this.game.hud.toast('Auto je na šrot! Vystup a najdi jiné.'); }
  }
  sync(dt) {
    const m = this.mesh; const gy = groundH(this.x, this.z, this.y);
    if (this.y - gy > 0.7 && dt > 0) { this.vy = (this.vy || 0) - 14 * dt; this.y = Math.max(gy, this.y + this.vy * dt); } else { this.y = gy; this.vy = 0; }
    const yy = this.y - Math.min(1.6, this.sink * 0.8);
    m.position.set(this.x, yy, this.z); m.rotation.y = this.h;
    const fx = Math.sin(this.h), fz = Math.cos(this.h);
    const hf = groundH(this.x + fx * 1.8, this.z + fz * 1.8, this.y), hb = groundH(this.x - fx * 1.8, this.z - fz * 1.8, this.y);
    m.rotation.x = -Math.atan2(hf - hb, 3.6);
    m.rotation.z = clamp(-this.steer * this.vF * 0.0025, -0.06, 0.06);
    for (let i = 0; i < 4; i++) { const w = m.userData.wheels[i]; w.w.rotation.x += this.vF * dt / 0.34; if (i < 2) w.piv.rotation.y = this.steer * 0.5; }
    if (m.userData.siren && this.sirenOn) { const t = (performance.now() / 160) | 0; m.userData.siren[0].color.setHex(t % 2 ? 0x1030ff : 0x05082a); m.userData.siren[1].color.setHex(t % 2 ? 0x05082a : 0x1030ff); }
    if (this.dead && !this.smoked) { this.smoked = true; m.traverse(o => { if (o.material && o.material.vertexColors && o.isMesh) { o.material = o.material.clone(); o.material.color = new THREE.Color(0x444444); } }); }
  }
  dispose() { this.game.scene.remove(this.mesh); }

  // ---------- AI ----------
  startAI(edge, from) {
    this.ai = { mode: 'drive', edge, from, pts: lanePts(edge, from), idx: 1, wait: 0, rev: 0 };
    const p = this.ai.pts; this.place(p[0][0], p[0][1], Math.atan2(p[1][0] - p[0][0], p[1][1] - p[0][1]));
    this.vF = 0;
  }
  nextEdge() {
    const E = M.a.roadEdges, ai = this.ai, node = otherEnd(E, ai.edge, ai.from);
    let opts = M.roadAdj[node].filter(e => e !== ai.edge && allowedFrom(e, node));
    if (!opts.length) opts = M.roadAdj[node].filter(e => allowedFrom(e, node));
    if (!opts.length) { ai.dead = true; return; }
    const cls = E[ai.edge * 8 + 6];
    const e = Math.random() < 0.5 ? (opts.find(o => E[o * 8 + 6] <= cls) ?? pick(opts)) : pick(opts);
    ai.edge = e; ai.from = node; ai.pts = lanePts(e, node); ai.idx = 1;
  }
  aiDrive(dt, obstacles) {
    const ai = this.ai, sp = this.speed;
    if (ai.mode === 'chase') return this.aiChase(dt, obstacles);
    if (ai.dead) return this.physics(dt, { brake: 1 });
    const look = 5 + sp * 0.5;
    while (ai.idx < ai.pts.length - 1 && Math.hypot(ai.pts[ai.idx][0] - this.x, ai.pts[ai.idx][1] - this.z) < look) ai.idx++;
    let t = ai.pts[ai.idx];
    if (ai.idx >= ai.pts.length - 1 && Math.hypot(t[0] - this.x, t[1] - this.z) < 6) { this.nextEdge(); if (ai.dead) return; t = ai.pts[Math.min(1, ai.pts.length - 1)]; }
    const des = Math.atan2(t[0] - this.x, t[1] - this.z), diff = wrap(des - this.h);
    const cls = M.a.roadEdges[ai.edge * 8 + 6];
    let target = [16, 15, 13.5, 12, 10, 6, 6, 5][cls] ?? 9;
    target *= Math.max(0.3, 1 - Math.abs(diff) * 0.9);
    if (this.blocked(obstacles, 7 + sp * 1.3)) target = 0;
    this.physics(dt, { throttle: sp < target ? clamp((target - sp) / 3, 0.2, 1) : 0, brake: sp > target + 1 ? (target === 0 ? 1 : 0.5) : 0, steer: clamp(diff * 2.5, -1, 1) });
    if (sp < 0.3 && target > 2) { this.stuck += dt; if (this.stuck > 6) ai.dead = true; } else this.stuck = 0;
  }
  blocked(obs, dist) {
    const fx = Math.sin(this.h), fz = Math.cos(this.h);
    for (const o of obs) {
      if (o === this) continue;
      const dx = o.x - this.x, dz = o.z - this.z, f = dx * fx + dz * fz; if (f < 0 || f > dist) continue;
      if (Math.abs(dx * fz - dz * fx) < (o.w || 2.2)) return true;
    }
    return false;
  }
  aiChase(dt) {
    const ai = this.ai, P = this.game.player, sp = this.speed;
    const tx0 = P.x, tz0 = P.z, d = Math.hypot(tx0 - this.x, tz0 - this.z);
    ai.repath = (ai.repath || 0) - dt;
    let t;
    if (d < 55) { const pv = P.vehicle; t = [tx0 + (pv ? pv.vx * 0.5 : 0), tz0 + (pv ? pv.vz * 0.5 : 0)]; ai.path = null; }
    else {
      if (!ai.path || ai.repath <= 0) {
        ai.repath = 3;
        const a = nearestNode(this.x, this.z), b = nearestNode(tx0, tz0); const path = findPath(a, b, 2500);
        ai.path = []; if (path) for (const st of path) for (const p of edgePoints('road', st.e, st.from)) ai.path.push(p);
        ai.pi = 0; let bd = 1e9;
        for (let k = 0; k < Math.min(ai.path.length, 40); k++) { const dd = Math.hypot(ai.path[k][0] - this.x, ai.path[k][1] - this.z); if (dd < bd) { bd = dd; ai.pi = k; } }
        if (ai.pi < ai.path.length - 1) { const a = ai.path[ai.pi], b = ai.path[ai.pi + 1]; if ((b[0] - a[0]) * (b[0] - this.x) + (b[1] - a[1]) * (b[1] - this.z) > 0) ai.pi++; }
      }
      while (ai.path && ai.pi < ai.path.length - 1 && Math.hypot(ai.path[ai.pi][0] - this.x, ai.path[ai.pi][1] - this.z) < 7 + sp * 0.4) ai.pi++;
      t = ai.path && ai.path.length ? ai.path[ai.pi] : [tx0, tz0];
    }
    const des = Math.atan2(t[0] - this.x, t[1] - this.z); let diff = wrap(des - this.h);
    if (ai.rev > 0) { ai.rev -= dt; return this.physics(dt, { brake: 1, steer: -Math.sign(diff) }); }
    let target = d < 12 ? Math.max(4, (P.vehicle ? P.vehicle.speed : 0) + 2) : 27;
    target *= Math.max(0.35, 1 - Math.abs(diff) * 0.7);
    if (ai.path && ai.path.length && d >= 55) { // brzdění před zatáčkou
      const brakeD = 12 + sp * 1.6; let acc = Math.hypot(t[0] - this.x, t[1] - this.z), k = ai.pi;
      while (k < ai.path.length - 1 && acc < brakeD) { acc += Math.hypot(ai.path[k + 1][0] - ai.path[k][0], ai.path[k + 1][1] - ai.path[k][1]); k++; }
      const q = ai.path[k]; const turn = Math.abs(wrap(Math.atan2(q[0] - t[0], q[1] - t[1]) - des));
      if (acc > 3 && turn > 0.5) target = Math.min(target, 9 + 12 * (1 - Math.min(1, turn / 2)));
    }
    this.physics(dt, { throttle: sp < target ? 1 : 0, brake: sp > target + 2 ? 0.6 : 0, steer: clamp(diff * 2.8, -1, 1), handbrake: Math.abs(diff) > 1.4 && sp > 12 });
    if (sp < 1 && d > 8) { this.stuck += dt; if (this.stuck > 1.5) { ai.rev = 1.3; this.stuck = 0; ai.stuckN = (ai.stuckN || 0) + 1; ai.repath = 0; } } else this.stuck = 0;
    if (ai.stuckN >= 3 && !this.game.inView(this.x, this.z, 120)) { ai.mode = 'drive'; ai.dead = true; this.sirenOn = false; }
  }
}

// ---------- PROVOZ ----------
export class Traffic {
  constructor(game) { this.game = game; this.cars = []; this.trams = []; this.peds = []; this.t = 0; if (!nodeGrid) { nodeGrid = grid(M.a.roadNodes); tramGrid = grid(M.a.tramNodes); } }
  spawnCar(px, pz, near = false) {
    const nodes = nodesInRing(nodeGrid, px, pz, near ? 20 : 110, near ? 140 : 260); if (!nodes.length) return null;
    for (let tries = 0; tries < 6; tries++) {
      const n = pick(nodes); const opts = M.roadAdj[n].filter(e => allowedFrom(e, n) && M.a.roadEdges[e * 8 + 6] <= 5); if (!opts.length) continue;
      const e = pick(opts); const pts = lanePts(e, n); if (pts.length < 2) continue;
      if (!near && this.game.inView(pts[0][0], pts[0][1], 150)) continue;
      const kind = pick(KIND_POOL), role = Math.random() < 0.07 ? 'taxi' : '';
      const v = new Vehicle(this.game, kind, role === 'taxi' ? 0xffd400 : pick(CAR_COLORS), role);
      v.startAI(e, n); this.cars.push(v); return v;
    }
    return null;
  }
  spawnParked(x, z, h) { const v = new Vehicle(this.game, pick(['hatch', 'kombi', 'sedan']), pick(CAR_COLORS)); v.place(x, z, h); v.npc = false; this.cars.push(v); return v; }
  spawnPolice(px, pz) {
    const nodes = nodesInRing(nodeGrid, px, pz, 110, 220); if (!nodes.length) return null;
    const n = pick(nodes), opts = M.roadAdj[n]; if (!opts.length) return null;
    const v = new Vehicle(this.game, 'kombi', 0xf4f4f4, 'police'); const pts = edgePoints('road', opts[0], n);
    v.place(pts[0][0], pts[0][1], Math.atan2(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]));
    v.ai = { mode: 'chase', rev: 0 }; v.sirenOn = true; this.cars.push(v); return v;
  }
  spawnTram(px, pz) {
    const nodes = nodesInRing(tramGrid, px, pz, 60, 380); if (!nodes.length) return;
    const n = pick(nodes), opts = M.tramAdj[n]; if (!opts.length) return;
    const t = new Tram(this.game, opts[0], n); this.trams.push(t);
  }
  spawnPed(px, pz) {
    const W = this.game.world, S = M.a.segs; const segs = W.segmentsNear(px, pz, 1).filter(i => S[i * 10 + 5] >= 4 && !(S[i * 10 + 6] & 1));
    for (let tries = 0; tries < 8 && segs.length; tries++) {
      const i = pick(segs), o = i * 10, t = Math.random(); const x1 = S[o], z1 = S[o + 1], x2 = S[o + 2], z2 = S[o + 3], w = S[o + 4], cls = S[o + 5];
      const dx = x2 - x1, dz = z2 - z1, L = Math.hypot(dx, dz) || 1, side = Math.random() < 0.5 ? 1 : -1, off = cls >= 7 ? 0 : (w / 2 + 1.3) * side;
      const x = x1 + dx * t - dz / L * off, z = z1 + dz * t + dx / L * off; const d = Math.hypot(x - px, z - pz);
      if (d < 25 || d > 150 || waterAt(x, z)) continue;
      if (this.game.inView(x, z, 60)) continue;
      const p = new Ped(this.game, x, z, Math.atan2(dx * (Math.random() < 0.5 ? 1 : -1), dz)); this.peds.push(p); return;
    }
  }
  update(dt) {
    const g = this.game, P = g.player, px = P.x, pz = P.z, Q = g.opts;
    this.t -= dt;
    const civ = this.cars.filter(c => c.ai && c.ai.mode === 'drive').length;
    if (this.t <= 0) {
      this.t = 0.4;
      if (civ < Q.cars) this.spawnCar(px, pz);
      if (this.trams.length < Q.trams) this.spawnTram(px, pz);
      if (this.peds.length < Q.peds) this.spawnPed(px, pz);
    }
    const obstacles = [...this.cars.map(c => ({ x: c.x, z: c.z, w: 2.2, ref: c })), ...this.peds.filter(p => p.state !== 'down').map(p => ({ x: p.x, z: p.z, w: 1.6 })), { x: px, z: pz, w: P.vehicle ? 2.2 : 1.6 }];
    for (const t of this.trams) for (const s of t.secPos) obstacles.push({ x: s[0], z: s[1], w: 2.6 });
    for (const c of this.cars) {
      if (c === P.vehicle) continue;
      if (c.ai) c.aiDrive(dt, obstacles.filter(o => o.ref !== c && Math.abs(o.x - c.x) < 40 && Math.abs(o.z - c.z) < 40));
      else c.physics(dt, { handbrake: 1 });
      c.sync(dt);
    }
    // vzájemné kolize aut
    const all = this.cars;
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
      const a = all[i], b = all[j], dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz), md = (a.K.W + b.K.W) * 0.5 + 0.6;
      if (d < md && d > 0.01) {
        const nx = dx / d, nz = dz / d, push = (md - d) / 2; a.x -= nx * push; a.z -= nz * push; b.x += nx * push; b.z += nz * push;
        const rv = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz;
        if (rv < 0) { const imp = -rv * 0.6; a.vx -= nx * imp; a.vz -= nz * imp; b.vx += nx * imp; b.vz += nz * imp; a.impact(-rv * 0.8); b.impact(-rv * 0.8); g.onCarHit(a, b, -rv); }
      }
    }
    for (const t of this.trams) t.update(dt, obstacles);
    for (const p of this.peds) p.update(dt);
    // odstranění vzdálených
    const far = (x, z, d) => Math.hypot(x - px, z - pz) > d;
    this.cars = this.cars.filter(c => {
      if (c === P.vehicle || c.keep) return true;
      const remove = far(c.x, c.z, c.role === 'police' ? 420 : 330) || ((c.ai?.dead || c.sink > 3) && !g.inView(c.x, c.z, 300) && far(c.x, c.z, 40));
      if (remove) c.dispose(); return !remove;
    });
    this.trams = this.trams.filter(t => { const r = far(t.secPos[0][0], t.secPos[0][1], 600); if (r) t.dispose(); return !r; });
    this.peds = this.peds.filter(p => { const r = far(p.x, p.z, 180) || p.gone; if (r) p.dispose(); return !r; });
  }
  nearestCar(x, z, maxD) { let b = null, bd = maxD; for (const c of this.cars) { const d = Math.hypot(c.x - x, c.z - z) - c.K.L / 2; if (d < bd && c.sink < 1) { bd = d; b = c; } } return b; }
}

// ---------- TRAMVAJ ----------
export class Tram {
  constructor(game, edge, from) {
    this.game = game; this.route = []; this.cum = []; this.s = 34; this.speed = 0; this.wait = 0; this.lastStop = '';
    this.edge = edge; this.from = from; this.appendEdge(edge, from);
    this.secs = [makeTramSection(true, false), makeTramSection(false, false), makeTramSection(false, true)];
    this.secs[1].add(makePantograph());
    for (const s of this.secs) game.scene.add(s);
    this.secPos = [[0, 0], [0, 0], [0, 0]];
    while (this.total() < 80) if (!this.extend()) break;
    this.place();
  }
  total() { return this.cum.length ? this.cum[this.cum.length - 1] : 0; }
  appendEdge(e, from) {
    const pts = edgePoints('tram', e, from);
    for (const p of pts) {
      const last = this.route[this.route.length - 1];
      if (last && Math.hypot(p[0] - last[0], p[1] - last[1]) < 0.05) continue;
      this.cum.push(last ? this.cum[this.cum.length - 1] + Math.hypot(p[0] - last[0], p[1] - last[1]) : 0); this.route.push(p);
    }
  }
  extend() {
    const E = M.a.tramEdges, node = otherEnd(E, this.edge, this.from);
    const opts = M.tramAdj[node].filter(e => e !== this.edge);
    let e = opts.length ? pick(opts) : this.edge;
    // vyhnout se ostrým otočkám
    if (opts.length > 1) {
      const a = this.route[this.route.length - 2], b = this.route[this.route.length - 1];
      const best = opts.map(o => { const p = edgePoints('tram', o, node); const q = p[Math.min(3, p.length - 1)]; return [Math.abs(wrap(Math.atan2(q[0] - b[0], q[1] - b[1]) - Math.atan2(b[0] - a[0], b[1] - a[1]))), o]; }).sort((x, y) => x[0] - y[0]);
      e = best[0][0] < 1.2 ? (Math.random() < 0.7 ? best[0][1] : (best[1] && best[1][0] < 1.2 ? best[1][1] : best[0][1])) : best[0][1];
    }
    this.edge = e; this.from = node; const before = this.route.length; this.appendEdge(e, node); return this.route.length > before;
  }
  at(d) {
    const c = this.cum; let lo = 0, hi = c.length - 1; if (d <= 0) return this.route[0]; if (d >= c[hi]) return this.route[hi];
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (c[m] <= d) lo = m; else hi = m; }
    const t = (d - c[lo]) / ((c[hi] - c[lo]) || 1), a = this.route[lo], b = this.route[hi];
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  }
  place() {
    const SL = 11;
    for (let k = 0; k < 3; k++) {
      const f = this.at(this.s - k * SL), r = this.at(this.s - (k + 1) * SL);
      const cx = (f[0] + r[0]) / 2, cz = (f[1] + r[1]) / 2, sec = this.secs[k];
      const prev = this.secY ? this.secY[k] : terrainH(cx, cz); const yy = groundH(cx, cz, prev); (this.secY || (this.secY = [0, 0, 0]))[k] = yy;
      sec.position.set(cx, yy + (M.T ? 0.15 : 0.05), cz); sec.rotation.y = Math.atan2(f[0] - r[0], f[1] - r[1]);
      this.secPos[k] = [cx, cz];
    }
  }
  update(dt, obstacles) {
    while (this.total() - this.s < 120) if (!this.extend()) break;
    if (this.s > 400) { // zkrácení trasy
      let k = 0; while (this.cum[k + 1] < this.s - 60) k++;
      const sh = this.cum[k]; this.route.splice(0, k); this.cum.splice(0, k); for (let i = 0; i < this.cum.length; i++) this.cum[i] -= sh; this.s -= sh;
    }
    const front = this.at(this.s), ahead = this.at(this.s + 4);
    const fx = ahead[0] - front[0], fz = ahead[1] - front[1], fl = Math.hypot(fx, fz) || 1;
    let target = 12;
    for (const o of obstacles) { const dx = o.x - front[0], dz = o.z - front[1], f = (dx * fx + dz * fz) / fl; if (f > 0.5 && f < 18 && Math.abs((dx * fz - dz * fx) / fl) < 2.4) { target = 0; if (!this.belled && f < 12) { this.belled = true; this.game.audio.bell(Math.hypot(front[0] - this.game.player.x, front[1] - this.game.player.z)); } } }
    if (target > 0) this.belled = false;
    // zastávky
    if (this.wait > 0) { this.wait -= dt; target = 0; }
    else for (const st of this.game.stopsNear(front[0], front[1])) { if (st.n !== this.lastStop && Math.hypot(st.x - front[0], st.z - front[1]) < 9) { this.lastStop = st.n; this.wait = 6; target = 0; } }
    // zpomalení v obloucích
    const a2 = this.at(this.s + 20); const turn = Math.abs(wrap(Math.atan2(a2[0] - ahead[0], a2[1] - ahead[1]) - Math.atan2(fx, fz)));
    target = Math.min(target, turn > 0.5 ? 6 : 12);
    this.speed += clamp(target - this.speed, -6 * dt, 1.6 * dt);
    this.s += this.speed * dt; this.place();
    // tramvaj odstrkuje auta a hráče
    const P = this.game.player;
    const pushables = [...this.game.traffic.cars.map(c => [c, 1.8]), [P.vehicle ? null : P, 0.5]].filter(q => q[0]);
    for (const [o, r] of pushables) for (const [sx, sz] of this.secPos) {
      const dx = o.x - sx, dz = o.z - sz, d = Math.hypot(dx, dz), md = 3 + r;
      if (d < md && d > 0.01) { o.x += dx / d * (md - d); o.z += dz / d * (md - d); if (o.vx !== undefined) { o.vx *= 0.7; o.vz *= 0.7; } }
    }
  }
  dispose() { for (const s of this.secs) this.game.scene.remove(s); }
}

// ---------- CHODCI ----------
const SAY_HIT = ['Ty vole, šak pozor!', 'Co děláš, chachare?!', 'Dyť mě zabiješ!', 'Ja ci dam!', 'To snad ne, synku!', 'Jaj, moje koleno!', 'Šak se dívej!'];
const SAY_JACK = ['Hej, to je moje auto!', 'Zloděj! Policie!', 'Ty karbaniku!', 'Ja to šak splacam!'];
export class Ped {
  constructor(game, x, z, h) {
    this.game = game; this.x = x; this.z = z; this.h = h; this.state = 'walk'; this.t = 0; this.speed = rnd(1.1, 1.6); this.turnT = rnd(6, 18);
    const miner = Math.random() < 0.06;
    this.mesh = makePerson(Math.random() * 1000, miner ? { shirt: 0x2a2a2a, pants: 0x2a2a2a, helmet: true } : null); game.scene.add(this.mesh);
  }
  update(dt) {
    const g = this.game, P = g.player;
    if (this.state === 'down') {
      this.t -= dt; this.mesh.rotation.x = -Math.PI / 2; this.mesh.position.y = groundH(this.x, this.z, this.y ?? 0) + 0.2;
      if (this.t <= 0) { this.state = 'flee'; this.t = 8; this.mesh.rotation.x = 0; }
      return;
    }
    let sp = this.speed;
    if (this.state === 'flee') { this.t -= dt; sp = 4.2; const dx = this.x - P.x, dz = this.z - P.z; this.h = Math.atan2(dx, dz) + Math.sin(this.t) * 0.3; if (this.t <= 0) this.state = 'walk'; }
    else {
      this.turnT -= dt; if (this.turnT <= 0) { this.turnT = rnd(6, 18); this.h += rnd(-0.6, 0.6); }
      // vyhýbání autu
      for (const c of g.traffic.cars) { const sv = c.speed; if (sv < 6) continue; const dx = this.x - c.x, dz = this.z - c.z, d = Math.hypot(dx, dz); if (d < 10) { const f = (dx * c.vx + dz * c.vz) / (sv * d); if (f > 0.8) { const sx = -c.vz / sv, sz = c.vx / sv, s = (dx * sx + dz * sz) > 0 ? 1 : -1; this.x += sx * s * 6 * dt; this.z += sz * s * 6 * dt; if (Math.random() < dt) this.say(pick(['Jejda!', 'Bacha!', 'Ty magore!'])); } } }
    }
    const nx = this.x + Math.sin(this.h) * sp * dt, nz = this.z + Math.cos(this.h) * sp * dt;
    if (waterAt(nx, nz)) { this.h += Math.PI * 0.7; } else { this.x = nx; this.z = nz; }
    this.y = groundH(this.x, this.z, this.y ?? terrainH(this.x, this.z));
    const p = { x: this.x, z: this.z }; if (g.world.collide(p, 0.4, this.y)) { this.h += rnd(1.2, 2.6); } this.x = p.x; this.z = p.z;
    this.mesh.position.set(this.x, this.y, this.z); this.mesh.rotation.y = this.h;
    animatePerson(this.mesh, sp, dt);
  }
  knock(v) {
    if (this.state === 'down') return;
    this.state = 'down'; this.t = 3.5; this.say(pick(SAY_HIT));
    const s = v.speed || 1; this.x += v.vx / s * 2.5; this.z += v.vz / s * 2.5;
    this.game.onPedHit(this);
  }
  say(txt) { this.game.hud.bubble(this, txt); }
  dispose() { this.game.scene.remove(this.mesh); }
}
export { SAY_JACK };
