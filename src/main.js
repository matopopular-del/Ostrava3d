import * as THREE from 'three';
import { loadMap, M, terrainH, placeName, nearestRoadPoint } from './map.js';
import { World } from './world.js';
import { Traffic } from './vehicles.js';
import { Player, CameraRig } from './player.js';
import { Missions, Police } from './missions.js';
import { HUD, Input } from './hud.js';
import { Audio } from './audio.js';

const $ = (id) => document.getElementById(id);
const QUAL = {
  low: { pr: 0.75, viewDist: 300, cars: 9, peds: 8, trams: 2, treeDensity: 0.35, buildBudget: 5, aa: false },
  med: { pr: 1, viewDist: 430, cars: 15, peds: 14, trams: 3, treeDensity: 0.7, buildBudget: 7, aa: false },
  high: { pr: 1.6, viewDist: 600, cars: 22, peds: 22, trams: 5, treeDensity: 1, buildBudget: 9, aa: true },
};
const SAVE_KEY = 'ostrava3d-save';
const loadSave = () => { try { return JSON.parse(localStorage.getItem(SAVE_KEY)) || {}; } catch { return {}; } };
const lerpC = (a, b, t) => new THREE.Color(a).lerp(new THREE.Color(b), t);

class Game {
  async init() {
    this.saveData = loadSave();
    const autoQ = (navigator.deviceMemory && navigator.deviceMemory <= 3) || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4) ? 'low' : 'med';
    this.settings = Object.assign({ q: autoQ, snd: true, time: 'cycle' }, this.saveData.settings || {});
    this.opts = { ...QUAL[this.settings.q] };
    this.money = this.saveData.money ?? 200;
    const bar = $('bar').firstElementChild;
    await loadMap((got, total) => { bar.style.width = (total ? got / total * 70 : Math.min(70, got / 2e5)) + '%'; });
    $('ltext').textContent = 'Stavím Ostravu…'; bar.style.width = '75%';
    await new Promise(r => setTimeout(r, 30));

    const canvas = $('c');
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: this.opts.aa, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, this.opts.pr));
    this.renderer.setSize(innerWidth, innerHeight, false);
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(0x9cc0dc, this.opts.viewDist * 0.4, this.opts.viewDist * 0.95);
    this.camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.4, this.opts.viewDist + 60);
    this.hemi = new THREE.HemisphereLight(0xcfe0f0, 0x5a5040, 1.1); this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffffff, 2); this.scene.add(this.sun); this.scene.add(this.sun.target);
    this.head = new THREE.SpotLight(0xfff0d0, 0, 70, 0.55, 0.6, 1.2); this.scene.add(this.head); this.scene.add(this.head.target);
    this.frustum = new THREE.Frustum(); this.pv = new THREE.Matrix4();

    this.world = new World(this.scene, this.opts);
    this.audio = new Audio(); this.audio.setOn(this.settings.snd);
    this.hud = new HUD(this);
    this.input = new Input();
    this.player = new Player(this);
    this.rig = new CameraRig(this.camera);
    // zastávky v mřížce
    this.stopGrid = new Map(); for (const s of M.meta.stops) { const k = Math.floor(s.x / 200) + ',' + Math.floor(s.z / 200); if (!this.stopGrid.has(k)) this.stopGrid.set(k, []); this.stopGrid.get(k).push(s); }
    // start na Masarykově náměstí
    const sp = this.saveData.pos && this.saveData.pos.length === 2 ? this.saveData.pos : [0, 0];
    this.player.place(sp[0], sp[1], 0);
    this.world.loadAround(sp[0], sp[1]);
    { const p = { x: this.player.x, z: this.player.z }; for (let i = 0; i < 20 && this.world.collide(p, 0.5); i++) p.x += 2; this.player.x = p.x; this.player.z = p.z; }
    this.traffic = new Traffic(this);
    this.police = new Police(this);
    this.missions = new Missions(this, this.saveData);
    // zaparkovaná auta u startu
    const rp = nearestRoadPoint(sp[0] + 15, sp[1] + 15, 5);
    if (rp) for (let i = 0; i < 2; i++) { const off = 4 + i * 6; this.traffic.spawnParked(rp.x + Math.sin(rp.ang) * off + Math.cos(rp.ang) * 3, rp.z + Math.cos(rp.ang) * off - Math.sin(rp.ang) * 3, rp.ang); }
    this.hud.setMoney(this.money); this.hud.stars(0);
    const mi = this.missions;
    this.hud.objective(mi.idx < 8 ? `Kšeft: ${['Strejda Lojza', 'Strejda Lojza', 'Pepa', 'Jarmila', 'Lojza', 'Šimon z VŠB', 'Kustod', 'Strejda Lojza'][mi.idx]} – ${mi.target ? mi.target.n : ''} (tyrkysový sloup)` : 'Příběh dokončen! Sbírej kahany a prozkoumej Ostravu.');
    this.hour = { day: 13, dusk: 19.4, night: 23, cycle: 17.6 }[this.settings.time] ?? 17.6;
    this.paused = true; this.shake = 0; this.hornT = 0;
    bar.style.width = '100%';
    this.setupMenu();
    $('loading').style.display = 'none';
    addEventListener('resize', () => this.resize()); this.resize();
    window.onAppBack = () => { if (this.hud.fm.open) this.hud.closeMap(); else if (this.paused) this.resume(); else this.pause(); };
    window.onAppPause = () => { this.pause(); this.audio.suspend(); this.save(); };
    document.addEventListener('visibilitychange', () => { if (document.hidden) window.onAppPause(); });
    this.last = performance.now();
    this.renderer.setAnimationLoop(() => this.loop());
  }
  resize() { this.renderer.setSize(innerWidth, innerHeight, false); this.camera.aspect = innerWidth / innerHeight; this.camera.updateProjectionMatrix(); }
  setupMenu() {
    const show = (id) => { for (const s of ['menu', 'help', 'settings']) $(s).classList.toggle('show', s === id); };
    this.showMenu = show;
    $('mPlay').onclick = () => this.resume();
    $('mMap').onclick = () => this.hud.openMap();
    $('mHelp').onclick = () => show('help');
    $('mSet').onclick = () => { $('sQ').value = this.settings.q; $('sSnd').checked = this.settings.snd; $('sTime').value = this.settings.time; show('settings'); };
    document.querySelectorAll('[data-back]').forEach(b => b.onclick = () => show('menu'));
    $('sQ').onchange = (e) => { this.settings.q = e.target.value; this.save(); };
    $('sSnd').onchange = (e) => { this.settings.snd = e.target.checked; this.audio.setOn(e.target.checked); this.save(); };
    $('sTime').onchange = (e) => { this.settings.time = e.target.value; this.hour = { day: 13, dusk: 19.4, night: 23, cycle: this.hour }[e.target.value]; this.save(); };
    $('sReset').onclick = () => { if ($('sReset').dataset.sure) { localStorage.removeItem(SAVE_KEY); location.reload(); } else { $('sReset').dataset.sure = 1; $('sReset').textContent = 'Opravdu smazat?'; } };
    this.updateStats();
    show('menu');
  }
  updateStats() { $('mStats').textContent = `Splněno misí: ${this.missions.idx}/8 · Kahany: ${this.missions.collected.size}/${this.missions.lamps.length} · ${this.money.toLocaleString('cs-CZ')} Kč`; }
  pause() { if (this.paused) return; this.paused = true; this.updateStats(); $('mPlay').textContent = 'POKRAČOVAT'; this.showMenu('menu'); this.audio.engine(false, 0, 0); this.audio.siren(0); }
  resume() { this.paused = false; this.showMenu(null); this.audio.start(); this.audio.setOn(this.settings.snd); this.last = performance.now(); }
  save() {
    this.saveData = { money: this.money, mission: this.missions?.idx || 0, lamps: [...(this.missions?.collected || [])], settings: this.settings, pos: this.player ? [Math.round(this.player.x), Math.round(this.player.z)] : null };
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(this.saveData)); } catch {}
  }
  addMoney(n) { this.money = Math.max(0, this.money + n); this.hud.setMoney(this.money); }
  inView(x, z, maxD) { const c = this.camera.position; if (Math.hypot(x - c.x, z - c.z) > maxD) return false; return this.frustum.containsPoint(new THREE.Vector3(x, terrainH(x, z) + 1.5, z)); }
  stopsNear(x, z) { return this.stopGrid.get(Math.floor(x / 200) + ',' + Math.floor(z / 200)) || []; }
  districtName() { return placeName(this.player.x, this.player.z); }
  copNear(d) { return this.police.cops().some(c => Math.hypot(c.x - this.player.x, c.z - this.player.z) < d) || this.traffic.cars.some(c => c.role === 'police' && Math.hypot(c.x - this.player.x, c.z - this.player.z) < d); }
  onCarjack() { if (this.copNear(90)) this.police.add(1); else if (Math.random() < 0.3) { this.police.add(1); this.hud.toast('Někdo to viděl a zavolal policii!'); } }
  onPedHit() { if (this.copNear(130) || Math.random() < 0.35) this.police.add(1); }
  onCarHit(a, b, rv) {
    const pv = this.player.vehicle; if (!pv || (a !== pv && b !== pv)) return;
    const o = a === pv ? b : a;
    if (o.role === 'police' && rv > 4 && !(this.lastRam > performance.now() - 3000)) { this.lastRam = performance.now(); this.police.add(1); }
    else if (o.ai && rv > 6 && Math.random() < 0.4) this.hud.bubble({ mesh: o.mesh }, ['Kam to čumíš?!', 'Pojišťovna tě zničí!', 'Ty vole, moje auto!'][Math.floor(Math.random() * 3)]);
  }
  onPlayerHit(c) { if (this.hitT > performance.now()) return; this.hitT = performance.now() + 1500; this.shake = 0.6; this.player.x += c.vx * 0.12; this.player.z += c.vz * 0.12; this.hud.toast('Au! Dívej se kolem sebe.'); }
  busted() {
    const P = this.player; this.hud.big('ZATČEN!', 'Policie si tě odvezla na služebnu'); this.audio.fail();
    const fine = Math.max(100, Math.round(this.money * 0.1)); this.addMoney(-fine); this.hud.toast(`Pokuta ${fine} Kč`);
    this.missions.fail('Zatkli tě.'); this.police.set(0);
    if (P.vehicle) P.exitCar(true);
    const L = this.missions.loc.policie || { x: 0, z: 0 };
    P.place(L.x + 3, L.z + 3); this.world.loadAround(P.x, P.z); this.rig.first = true;
  }
  daylight(dt) {
    if (this.settings.time === 'cycle') this.hour = (this.hour + dt / 40) % 24;
    const h = this.hour, el = Math.sin((h - 6) / 24 * Math.PI * 2), az = (h / 24) * Math.PI * 2;
    const day = THREE.MathUtils.smoothstep(el, -0.12, 0.3);
    const dusk = Math.max(0, 1 - Math.abs(el) / 0.3) * (el > -0.2 ? 1 : 0);
    let sky = lerpC(0x1a2440, 0x9cc0dc, day); sky.lerp(new THREE.Color(0xe8946a), dusk * 0.55);
    this.scene.background = sky; this.scene.fog.color.copy(sky);
    this.sun.intensity = 0.1 + 2.3 * day; this.sun.color.copy(lerpC(0xffffff, 0xffa060, dusk * 0.8));
    this.hemi.intensity = 0.75 + 0.55 * day; this.hemi.color.copy(lerpC(0x8090c8, 0xcfe0f0, day));
    const P = this.player; this.sun.position.set(P.x + Math.cos(az) * 200, Math.max(30, el * 300), P.z + Math.sin(az) * 200); this.sun.target.position.set(P.x, 0, P.z);
    const night = 1 - day; this.world.setNight(night); this.night = night;
  }
  loop() {
    const now = performance.now(); let dt = Math.min(0.05, (now - this.last) / 1000); this.last = now;
    const inp = this.input.read();
    if (inp.map) { if (this.hud.fm.open) this.hud.closeMap(); else this.hud.openMap(); }
    if (inp.pause) { if (this.hud.fm.open) this.hud.closeMap(); else if (this.paused) this.resume(); else this.pause(); }
    if (this.paused || this.hud.fm.open) { this.renderer.render(this.scene, this.camera); return; }
    const P = this.player;
    this.rig.drag(inp.camDX, inp.camDY);
    // nastupování
    const near = P.vehicle ? null : this.traffic.nearestCar(P.x, P.z, 3.2);
    if (inp.act) { if (P.vehicle) P.exitCar(); else if (near) P.enterCar(near); }
    if (inp.horn && P.vehicle && now > this.hornT) { this.hornT = now + 600; this.audio.horn(); for (const p of this.traffic.peds) if (Math.hypot(p.x - P.x, p.z - P.z) < 15 && p.state === 'walk') { p.state = 'flee'; p.t = 4; } }
    P.update(dt, inp, this.rig.yaw);
    // srážky aut s chodci
    for (const c of this.traffic.cars) { const sp = c.speed; if (sp < 4.5) continue;
      for (const p of this.traffic.peds) { if (p.state === 'down') continue; const dx = p.x - c.x, dz = p.z - c.z; if (Math.abs(dx) > 4 || Math.abs(dz) > 4) continue;
        const fx = Math.sin(c.h), fz = Math.cos(c.h), lf = dx * fx + dz * fz, ll = dx * fz - dz * fx;
        if (Math.abs(lf) < c.K.L / 2 + 0.3 && Math.abs(ll) < c.K.W / 2 + 0.35) { if (c === P.vehicle) p.knock(c); else { p.x += fz * Math.sign(ll || 1) * 1.5; p.z -= fx * Math.sign(ll || 1) * 1.5; } } } }
    this.traffic.update(dt);
    this.police.update(dt);
    this.missions.update(dt);
    this.world.update(P.x, P.z, dt);
    this.daylight(dt);
    this.shake = Math.max(0, this.shake - dt * 2);
    this.rig.update(dt, P, this.world, this.shake);
    this.pv.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse); this.frustum.setFromProjectionMatrix(this.pv);
    // světlomety
    const v = P.vehicle;
    if (v && this.night > 0.4) { const fx = Math.sin(v.h), fz = Math.cos(v.h); this.head.intensity = 60 * this.night; this.head.position.set(v.x + fx * 2.2, v.y + 1, v.z + fz * 2.2); this.head.target.position.set(v.x + fx * 20, v.y - 1, v.z + fz * 20); }
    else this.head.intensity = 0;
    this.hud.controls(!!v, !!near);
    this.hud.update(dt, this.rig);
    this.audio.engine(!!v, v ? v.speed : 0, inp.gas ? 1 : 0);
    if ((this.saveT = (this.saveT || 0) + dt) > 20) { this.saveT = 0; this.save(); }
    this.renderer.render(this.scene, this.camera);
  }
}

const game = new Game();
window.__game = game; window.__M = M;
game.init().catch(e => { console.error(e); const l = $('ltext'); if (l) l.textContent = 'Chyba při spuštění: ' + e.message; });
