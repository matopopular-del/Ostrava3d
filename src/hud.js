import * as THREE from 'three';
import { M } from './map.js';

const $ = (id) => document.getElementById(id);
const GFILL = ['#6f9a4e', '#86a35a', '#4c6b38', '#6e8f55', '#4f9a4a', '#77736a', '#b4aca0', '#4d86b0'];

// ---------- OVLÁDÁNÍ ----------
export class Input {
  constructor() {
    this.keys = new Set(); this.btn = {}; this.edge = {}; this.stick = null; this.cam = null; this.camDX = 0; this.camDY = 0; this.jx = 0; this.jy = 0;
    const ctl = $('ctl');
    const map = { bGas: 'gas', bBrake: 'brake', bHand: 'hand', bAct: 'act', bHorn: 'horn', bPause: 'pause', bMap: 'map' };
    this.pointers = new Map();
    ctl.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      const id = e.target.id && map[e.target.id];
      if (id) { this.btn[id] = true; this.edge[id] = true; e.target.classList.add('on'); this.pointers.set(e.pointerId, { type: 'btn', id, el: e.target }); return; }
      if (e.clientX < innerWidth * 0.45 && !this.stick) {
        this.stick = { id: e.pointerId, ox: e.clientX, oy: e.clientY }; const s = $('stick'); s.style.display = 'block'; s.style.left = (e.clientX - 65) + 'px'; s.style.top = (e.clientY - 65) + 'px';
        this.pointers.set(e.pointerId, { type: 'stick' });
      } else { this.pointers.set(e.pointerId, { type: 'cam', x: e.clientX, y: e.clientY }); }
      try { ctl.setPointerCapture(e.pointerId); } catch {}
    });
    ctl.addEventListener('pointermove', (e) => {
      const p = this.pointers.get(e.pointerId); if (!p) return;
      if (p.type === 'stick') {
        let dx = e.clientX - this.stick.ox, dy = e.clientY - this.stick.oy; const L = Math.hypot(dx, dy), R = 55; if (L > R) { dx *= R / L; dy *= R / L; }
        this.jx = dx / R; this.jy = dy / R; $('knob').style.transform = `translate(${dx}px,${dy}px)`;
      } else if (p.type === 'cam') { this.camDX += e.clientX - p.x; this.camDY += e.clientY - p.y; p.x = e.clientX; p.y = e.clientY; }
    });
    const up = (e) => {
      const p = this.pointers.get(e.pointerId); if (!p) return; this.pointers.delete(e.pointerId);
      if (p.type === 'btn') { this.btn[p.id] = false; p.el.classList.remove('on'); }
      if (p.type === 'stick') { this.stick = null; this.jx = this.jy = 0; $('stick').style.display = 'none'; $('knob').style.transform = ''; }
    };
    ctl.addEventListener('pointerup', up); ctl.addEventListener('pointercancel', up);
    addEventListener('keydown', (e) => { if (!this.keys.has(e.code)) this.edge['k' + e.code] = true; this.keys.add(e.code); if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault(); });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    let mdown = false; addEventListener('mousedown', (e) => { if (e.button === 2 || e.target.id === 'c') mdown = true; }); addEventListener('mouseup', () => mdown = false);
    addEventListener('mousemove', (e) => { if (mdown && !this.pointers.size) { this.camDX += e.movementX; this.camDY += e.movementY; } });
    addEventListener('contextmenu', (e) => e.preventDefault());
  }
  read() {
    const k = this.keys, kd = (c) => k.has(c);
    let kx = (kd('KeyD') || kd('ArrowRight') ? 1 : 0) - (kd('KeyA') || kd('ArrowLeft') ? 1 : 0);
    let ky = (kd('KeyS') || kd('ArrowDown') ? 1 : 0) - (kd('KeyW') || kd('ArrowUp') ? 1 : 0);
    const e = this.edge;
    const out = {
      jx: Math.abs(this.jx) > 0.05 ? this.jx : kx, jy: Math.abs(this.jy) > 0.05 ? this.jy : ky, jyKey: ky,
      gas: !!this.btn.gas || kd('KeyW') || kd('ArrowUp'), brake: !!this.btn.brake || kd('KeyS') || kd('ArrowDown'),
      hand: !!this.btn.hand || kd('Space'), sprint: !!this.btn.gas || kd('ShiftLeft') || kd('ShiftRight'),
      jump: !!e.brake || !!e.kSpace, act: !!e.act || !!e.kKeyF || !!e.kEnter, horn: !!this.btn.horn || kd('KeyH'),
      pause: !!e.pause || !!e.kEscape || !!e.kKeyP, map: !!e.map || !!e.kKeyM, camDX: this.camDX, camDY: this.camDY,
    };
    this.edge = {}; this.camDX = this.camDY = 0; return out;
  }
}

// ---------- KRESLENÍ MAPY ----------
export function drawMap(ctx, W, H, cx, cz, mpp, rot, detail) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#8c9480'; ctx.fillRect(0, 0, W, H);
  ctx.translate(W / 2, H / 2); ctx.rotate(rot); ctx.scale(1 / mpp, 1 / mpp); ctx.translate(-cx, -cz);
  const R = Math.hypot(W, H) / 2 * mpp, CH = M.meta.CH;
  const rows = [];
  for (let i = Math.floor((cx - R) / CH); i <= Math.floor((cx + R) / CH); i++) for (let j = Math.floor((cz - R) / CH); j <= Math.floor((cz + R) / CH); j++) { const r = M.chunkIdx.get(i + ',' + j); if (r) rows.push(r); }
  const G = M.a.gtri;
  for (let kind = 0; kind < 8; kind++) {
    if (kind === 6 && mpp > 6) continue;
    ctx.beginPath();
    for (const r of rows) for (let i = r.g0; i < r.g0 + r.gn; i += 3) { if (G[i * 3 + 2] !== kind) continue; ctx.moveTo(G[i * 3], G[i * 3 + 1]); ctx.lineTo(G[i * 3 + 3], G[i * 3 + 4]); ctx.lineTo(G[i * 3 + 6], G[i * 3 + 7]); }
    ctx.fillStyle = GFILL[kind]; ctx.fill();
  }
  if (detail && mpp < 3.2) {
    const I = M.a.bInfo, RG = M.a.bRing, P = M.a.pts; ctx.beginPath();
    for (const r of rows) for (let b = r.b0; b < r.b0 + r.bn; b++) { const rs = I[b * 12], s = RG[rs * 2], n = RG[rs * 2 + 1]; ctx.moveTo(P[s * 2], P[s * 2 + 1]); for (let q = 1; q < n; q++) ctx.lineTo(P[(s + q) * 2], P[(s + q) * 2 + 1]); ctx.closePath(); }
    ctx.fillStyle = '#9a958c'; ctx.fill(); ctx.strokeStyle = 'rgba(60,55,50,0.6)'; ctx.lineWidth = mpp * 0.6; ctx.stroke();
  }
  const S = M.a.segs; ctx.lineCap = 'round';
  const passes = [[8, '#c9c4b8', 0], [7, '#d8d0c0', 0], [6, '#e8e8e8', 0], [5, '#f2f2f2', 0], [4, '#f6f6f6', 0], [3, '#fff4c0', 0], [2, '#ffe18a', 0], [1, '#ffcf5a', 0], [0, '#f0a040', 0]];
  for (const [cls, col] of passes) {
    if (mpp > 5 && cls >= 6) continue; if (mpp > 12 && cls >= 5) continue;
    ctx.beginPath(); let wsum = 0, wn = 0;
    for (const r of rows) for (let i = r.s0; i < r.s0 + r.sn; i++) { const o = i * 10; if (S[o + 5] !== cls) continue; ctx.moveTo(S[o], S[o + 1]); ctx.lineTo(S[o + 2], S[o + 3]); wsum += S[o + 4]; wn++; }
    if (!wn) continue;
    ctx.strokeStyle = col; ctx.lineWidth = Math.max(wsum / wn * (cls <= 3 ? 1.2 : 1), mpp * (cls <= 3 ? 2.2 : 1.2)); ctx.stroke();
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

// ---------- HUD ----------
export class HUD {
  constructor(game) {
    this.game = game; this.mini = $('mini'); this.mctx = this.mini.getContext('2d'); this.frame = 0; this.lastDistrict = ''; this.bubbles = [];
    this.fm = { x: 0, z: 0, mpp: 8, open: false };
    this.setupFullMap();
  }
  setMoney(n) { $('money').textContent = n.toLocaleString('cs-CZ') + ' Kč'; }
  stars(n, blink) { const el = $('stars'); let s = ''; for (let i = 0; i < 5; i++) s += `<span class="${i < n ? 'on' : 'off'}">★</span>`; if (el.innerHTML !== s) el.innerHTML = n ? s : ''; el.classList.toggle('blink', !!blink && n > 0); }
  objective(t) { if ($('obj').textContent !== t) $('obj').textContent = t || ''; }
  timer(t) { const el = $('timer'); if (t == null) { el.textContent = ''; return; } const s = Math.max(0, Math.ceil(t)); el.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; el.classList.toggle('low', s <= 15); }
  toast(t) { const el = $('toast'); el.textContent = t; el.classList.add('show'); clearTimeout(this._tt); this._tt = setTimeout(() => el.classList.remove('show'), 3200); }
  big(a, b) { const el = $('big'); el.querySelector('b').textContent = a; el.querySelector('span').textContent = b || ''; el.classList.add('show'); clearTimeout(this._bt); this._bt = setTimeout(() => el.classList.remove('show'), 3000); }
  dialog(who, text) { const el = $('dialog'); el.querySelector('b').textContent = who; el.querySelector('span').textContent = text; el.classList.add('show'); clearTimeout(this._dt); this._dt = setTimeout(() => el.classList.remove('show'), 5500 + text.length * 40); }
  district(n) { if (n === this.lastDistrict) return; this.lastDistrict = n; const el = $('district'); el.textContent = n; el.classList.add('show'); clearTimeout(this._di); this._di = setTimeout(() => el.classList.remove('show'), 3500); }
  bubble(obj, text) {
    if (this.bubbles.length > 4) return;
    const el = document.createElement('div'); el.className = 'bubble'; el.textContent = text; $('bubbles').appendChild(el);
    this.bubbles.push({ obj, el, t: 2.6 });
  }
  controls(inCar, nearCar) {
    const set = (id, txt, show = true) => { const el = $(id); if (el.textContent !== txt) el.textContent = txt; el.classList.toggle('hide', !show); };
    if (inCar) { set('bGas', 'PLYN'); set('bBrake', 'BRZDA'); set('bHand', 'RUČNÍ'); set('bAct', 'VYSTOUPIT'); set('bHorn', 'TÚT'); }
    else { set('bGas', 'SPRINT'); set('bBrake', 'SKOK'); set('bHand', '', false); set('bAct', 'NASTOUPIT', nearCar); set('bHorn', '', false); }
  }
  update(dt, cam) {
    const g = this.game, P = g.player; this.frame++;
    const v = P.vehicle;
    $('speed').innerHTML = v ? `${Math.round(v.speed * 3.6)} <small>km/h</small>${v.health < 100 ? ` <small style="color:${v.health < 30 ? '#ff5a4a' : '#ffd23d'}">♥${Math.round(v.health)}</small>` : ''}` : '';
    if (this.frame % 30 === 0) { $('street').textContent = g.world.streetName(P.x, P.z); this.district(g.districtName()); }
    if (this.frame % 3 === 0) this.drawMini(cam);
    // bubliny
    const w = innerWidth, h = innerHeight, vtmp = new THREE.Vector3();
    this.bubbles = this.bubbles.filter(b => {
      b.t -= dt; if (b.t <= 0) { b.el.remove(); return false; }
      const m = b.obj.mesh; vtmp.set(m.position.x, m.position.y + 2.3, m.position.z).project(g.camera);
      if (vtmp.z > 1) { b.el.style.display = 'none'; return true; }
      b.el.style.display = ''; b.el.style.left = ((vtmp.x + 1) / 2 * w) + 'px'; b.el.style.top = ((1 - vtmp.y) / 2 * h) + 'px'; return true;
    });
  }
  drawMini(cam) {
    const g = this.game, P = g.player, c = this.mini, dpr = Math.min(2, devicePixelRatio || 1);
    const W = 150 * dpr; if (c.width !== W) { c.width = c.height = W; }
    const ctx = this.mctx; const mpp = (P.vehicle ? 1.6 + Math.min(1.6, P.vehicle.speed * 0.05) : 1.1) / dpr;
    const rot = cam.yaw; // nahoru = směr pohledu
    drawMap(ctx, W, W, P.x, P.z, mpp, rot, true);
    $('north').style.transform = `translate(-50%,0) rotate(${rot}rad)`; $('north').style.transformOrigin = '50% 73px';
    const toS = (x, z) => { const dx = (x - P.x) / mpp, dz = (z - P.z) / mpp, cs = Math.cos(rot), sn = Math.sin(rot); return [W / 2 + dx * cs - dz * sn, W / 2 + dx * sn + dz * cs]; };
    this.drawMarkers(ctx, toS, W, W, dpr, true);
    // hráč
    ctx.save(); ctx.translate(W / 2, W / 2); ctx.rotate(rot + Math.PI - (P.vehicle ? P.vehicle.h : P.h));
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5 * dpr; ctx.beginPath(); ctx.moveTo(0, -8 * dpr); ctx.lineTo(6 * dpr, 7 * dpr); ctx.lineTo(0, 3 * dpr); ctx.lineTo(-6 * dpr, 7 * dpr); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
  }
  drawMarkers(ctx, toS, W, H, dpr, clampEdge) {
    const g = this.game, mi = g.missions, t = mi.target, now = performance.now();
    const dot = (x, z, col, r, label, edge) => {
      let [sx, sy] = toS(x, z);
      if (edge) { const cx = W / 2, cy = H / 2, dx = sx - cx, dy = sy - cy, d = Math.hypot(dx, dy), R = W / 2 - 9 * dpr; if (d > R) { sx = cx + dx / d * R; sy = cy + dy / d * R; } }
      else if (sx < -20 || sy < -20 || sx > W + 20 || sy > H + 20) return;
      ctx.beginPath(); ctx.arc(sx, sy, r * dpr, 0, 7); ctx.fillStyle = col; ctx.fill(); ctx.lineWidth = 2 * dpr; ctx.strokeStyle = '#000'; ctx.stroke();
      if (label) { ctx.fillStyle = '#000'; ctx.font = `900 ${10 * dpr}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(label, sx, sy + 0.5); }
    };
    for (const s of mi.shops) dot(s.x, s.z, '#d04cff', 5, '', false);
    for (const L of mi.lamps) if (!mi.collected.has(L.id) && Math.hypot(L.x - g.player.x, L.z - g.player.z) < 160) dot(L.x, L.z, '#ffb020', 3.5, '', false);
    for (const c of g.police.cops()) dot(c.x, c.z, (now / 200 | 0) % 2 ? '#2050ff' : '#ff3030', 4, '', false);
    if (t) dot(t.x, t.z, t.kind === 'giver' ? '#3df0ff' : '#ffd23d', 7, t.kind === 'giver' ? 'M' : '', clampEdge);
  }
  setupFullMap() {
    const c = $('fm'), ctx = c.getContext('2d'); const st = this.fm; let pts = new Map(), pinch = 0;
    const redraw = () => {
      const dpr = Math.min(2, devicePixelRatio || 1); c.width = innerWidth * dpr; c.height = innerHeight * dpr;
      drawMap(ctx, c.width, c.height, st.x, st.z, st.mpp / dpr, 0, st.mpp < 3.2);
      const toS = (x, z) => [c.width / 2 + (x - st.x) / st.mpp * dpr, c.height / 2 + (z - st.z) / st.mpp * dpr];
      ctx.font = `800 ${12 * dpr}px system-ui`; ctx.textAlign = 'center';
      for (const p of M.meta.places) { if (p.t === 'city') continue; const [x, y] = toS(p.x, p.z); ctx.lineWidth = 3 * dpr; ctx.strokeStyle = 'rgba(0,0,0,.7)'; ctx.strokeText(p.n, x, y); ctx.fillStyle = '#fff'; ctx.fillText(p.n, x, y); }
      this.drawMarkers(ctx, toS, c.width, c.height, dpr * 1.3, false);
      const P = this.game.player, [px, py] = toS(P.x, P.z); ctx.beginPath(); ctx.arc(px, py, 8 * dpr, 0, 7); ctx.fillStyle = '#2a6fd6'; ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 3 * dpr; ctx.stroke();
    };
    this.fm.redraw = redraw;
    c.addEventListener('pointerdown', (e) => { pts.set(e.pointerId, [e.clientX, e.clientY]); c.setPointerCapture(e.pointerId); });
    c.addEventListener('pointermove', (e) => {
      if (!pts.has(e.pointerId)) return; const old = pts.get(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]);
      if (pts.size === 1) { st.x -= (e.clientX - old[0]) * st.mpp; st.z -= (e.clientY - old[1]) * st.mpp; }
      else if (pts.size === 2) { const [a, b] = [...pts.values()]; const d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) st.mpp = Math.max(0.8, Math.min(24, st.mpp * pinch / d)); pinch = d; }
      cancelAnimationFrame(this._raf); this._raf = requestAnimationFrame(redraw);
    });
    const up = (e) => { pts.delete(e.pointerId); if (pts.size < 2) pinch = 0; };
    c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
    c.addEventListener('wheel', (e) => { st.mpp = Math.max(0.8, Math.min(24, st.mpp * (e.deltaY > 0 ? 1.15 : 0.87))); redraw(); }, { passive: true });
    $('fmClose').addEventListener('click', () => this.closeMap());
  }
  openMap() { const P = this.game.player; Object.assign(this.fm, { x: P.x, z: P.z, mpp: 4, open: true }); $('fullmap').classList.add('show'); this.fm.redraw(); }
  closeMap() { this.fm.open = false; $('fullmap').classList.remove('show'); }
}
