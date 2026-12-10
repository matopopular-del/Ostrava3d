import * as THREE from 'three';
import { M, terrainH, nearestRoadPoint } from './map.js';
import { makeLamp } from './models.js';
import { softDot } from './textures.js';

// Příběhové mise – místa jsou skutečná, souřadnice z OpenStreetMap
export const MISSIONS = [
  { name: 'První šichta', giver: 'masarykovo', who: 'Strejda Lojza',
    intro: 'Synku, vitaj v Ostravě! Potřebuju odvézt papíry na Novou radnici. Sežeň si nějaké auto – dojdi k němu a zmáčkni NASTOUPIT.',
    steps: [{ t: 'car', text: 'Sežeň si auto' }, { t: 'go', at: 'radnice', text: 'Odvez papíry k Nové radnici', time: 140, car: true }],
    done: 'Fajne! Tady máš pětikilo.', reward: 500 },
  { name: 'Noc na Stodolní', giver: 'radnice', who: 'Strejda Lojza',
    intro: 'Můj synovec Pepa zase kalí na Stodolní. Vyzvedni ho a hoď ho na hlavní nádraží, ať mu neujede vlak do Prahy.',
    steps: [{ t: 'go', at: 'stodolni', text: 'Vyzvedni Pepu na Stodolní', car: true }, { t: 'say', text: 'Pepa: Ty vole, kámo, jedem! Za dvě a půl minuty mi to jede!' }, { t: 'go', at: 'hlnadrazi', text: 'Odvez Pepu na hlavní nádraží', time: 150, car: true }],
    done: 'Pepa: Stihli jsme to, kamarád. Díky moc!', reward: 800 },
  { name: 'Vítkovické železo', giver: 'hlnadrazi', who: 'Pepa',
    intro: 'Kamoš z Vítkovic má balík pro jednoho chlapa ve Foru Nová Karolina. Zajeď pod Bolt Tower do Dolní oblasti a dovez to. Rychle!',
    steps: [{ t: 'go', at: 'pec', text: 'Vyzvedni balík u Vysoké pece (Bolt Tower)', car: true }, { t: 'go', at: 'karolina', text: 'Doruč balík k Foru Nová Karolina', time: 120, car: true }],
    done: 'Hotovo. Ani jsem se neptal, co v tom bylo.', reward: 1000 },
  { name: 'Výlet na Haldu', giver: 'karolina', who: 'Jarmila',
    intro: 'Slíbils mi západ slunce z Haldy Ema! Vyzvedni mě u Slezskoostravského hradu a vyvez nás nahoru. Halda pořád doutná, tak opatrně.',
    steps: [{ t: 'go', at: 'hrad', text: 'Vyzvedni Jarmilu u Slezskoostravského hradu', car: true }, { t: 'go', at: 'halda', text: 'Vyjeď na vrchol Haldy Ema', time: 160, car: true, r: 40, nosnap: true }],
    done: 'Jarmila: Jaký výhled! Celá Ostrava jak na dlani.', reward: 1200 },
  { name: 'Fízli za zadkem', giver: 'katedrala', who: 'Lojza',
    intro: 'Někdo nás udal. Fízli po tobě jdou – setřes je a pak se schovej u stadionu Bazaly. Pomůže i lakovna (fialová ikona).',
    steps: [{ t: 'wanted', n: 2 }, { t: 'lose', text: 'Setřes policii' }, { t: 'go', at: 'bazaly', text: 'Schovej se u stadionu Bazaly' }],
    done: 'Čistá práce. Baník by na tebe byl hrdý.', reward: 1500 },
  { name: 'Porubský sprint', giver: 'oblouk', who: 'Šimon z VŠB',
    intro: 'Vsadil jsem se, že objedeš Porubu rychleji než trolejbus. Oblouk → Hlavní třída → VŠB → zpátky k Oblouku. Každý úsek má limit!',
    steps: [{ t: 'car', text: 'Sežeň si auto' }, { t: 'go', at: 'hlavnitrida', text: 'Checkpoint 1: Hlavní třída', time: 45, car: true }, { t: 'go', at: 'vsb', text: 'Checkpoint 2: VŠB', time: 60, car: true }, { t: 'go', at: 'oblouk', text: 'Cíl: Oblouk', time: 60, car: true }],
    done: 'Šimon: Neuvěřitelné! Sázku jsem vyhrál.', reward: 2000 },
  { name: 'Hokejový expres', giver: 'arena', who: 'Kustod',
    intro: 'Hokejistům zůstala výstroj tady v aréně a zápas začíná za chvíli! Hoď ji k Městskému stadionu ve Vítkovicích a pak do Gongu.',
    steps: [{ t: 'car', text: 'Sežeň si auto' }, { t: 'go', at: 'stadion', text: 'Doruč výstroj k Městskému stadionu', time: 120, car: true }, { t: 'go', at: 'gong', text: 'Poslední taška do Gongu', time: 90, car: true }],
    done: 'Kustod: Zachránils sezónu!', reward: 1500 },
  { name: 'Velké finále', giver: 'pivovar', who: 'Strejda Lojza',
    intro: 'Poslední kšeft, synku. Policie ví všechno. Prosviští Ostravou k Nové radnici, setřes je a skonči tam, kde to všechno začalo – na Haldě.',
    steps: [{ t: 'car', text: 'Sežeň si auto' }, { t: 'wanted', n: 3 }, { t: 'go', at: 'radnice', text: 'Dojeď k Nové radnici', time: 200, car: true }, { t: 'lose', text: 'Setřes policii' }, { t: 'go', at: 'halda', text: 'Vyjeď na vrchol Haldy Ema', r: 40, nosnap: true }],
    done: 'Strejda Lojza: Teď je Ostrava tvoje. Šťastný Fajront!', reward: 5000 },
];

export class Missions {
  constructor(game, save) {
    this.game = game; this.idx = save.mission || 0; this.active = null; this.step = 0; this.timer = null; this.cool = 0;
    const N = M.meta.named;
    this.loc = {};
    for (const [k, v] of Object.entries(N)) {
      const rp = nearestRoadPoint(v.x, v.z, 5);
      this.loc[k] = rp && Math.hypot(rp.x - v.x, rp.z - v.z) < 160 ? { x: rp.x, z: rp.z, n: v.n, raw: v } : { x: v.x, z: v.z, n: v.n, raw: v };
    }
    this.loc.halda = { x: M.halda.x, z: M.halda.z, n: 'Halda Ema' };
    // 3D značky
    this.beamMat = new THREE.MeshBasicMaterial({ color: 0xffd23d, transparent: true, opacity: 0.35, depthWrite: false });
    this.beam = new THREE.Mesh(new THREE.CylinderGeometry(3, 3, 60, 18, 1, true), this.beamMat); this.beam.visible = false; game.scene.add(this.beam);
    this.giverMat = new THREE.MeshBasicMaterial({ color: 0x3df0ff, transparent: true, opacity: 0.35, depthWrite: false });
    this.giverBeam = new THREE.Mesh(new THREE.CylinderGeometry(2, 2, 40, 14, 1, true), this.giverMat); game.scene.add(this.giverBeam);
    // kahany
    this.collected = new Set(save.lamps || []);
    this.lamps = this.makeLampSpots().map((p, i) => ({ ...p, id: i }));
    this.lampMeshes = new Map();
    this.glow = softDot();
    // lakovny
    this.shops = [[-1300, -1250], [-8300, 1000], [-1900, 2550], [900, -250], [-4200, 1500]].map(([x, z]) => { const r = nearestRoadPoint(x, z, 4); return { x: r.x, z: r.z }; });
    this.shopMat = new THREE.MeshBasicMaterial({ color: 0xd04cff, transparent: true, opacity: 0.3, depthWrite: false });
    for (const s of this.shops) { const m = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 4.5, 3, 20, 1, true), this.shopMat); m.position.set(s.x, terrainH(s.x, s.z) + 1.5, s.z); game.scene.add(m); }
  }
  makeLampSpots() {
    const out = []; const N = M.meta.named;
    const keys = ['masarykovo', 'radnice', 'katedrala', 'karolina', 'trojhali', 'gong', 'vst', 'pec', 'stodolni', 'hrad', 'bazaly', 'komenskeho', 'hlnadrazi', 'oblouk', 'vsb', 'arena', 'stadion', 'pivovar', 'zoo', 'policie'];
    for (const k of keys) if (N[k]) { const r = nearestRoadPoint(N[k].x + 25, N[k].z + 25, 7); if (r) out.push({ x: r.x + 3, z: r.z + 3, n: N[k].n }); }
    for (const p of M.meta.pois) if (p.t === 'headframe' || p.t === 'view') { const r = nearestRoadPoint(p.x, p.z, 7); if (r && Math.hypot(r.x - p.x, r.z - p.z) < 200) out.push({ x: r.x + 2, z: r.z + 2, n: p.n || 'Těžní věž' }); }
    out.push({ x: M.halda.x + 15, z: M.halda.z + 10, n: 'Halda Ema' });
    return out.slice(0, 30);
  }
  get target() {
    if (this.active) { const s = this.active.steps[this.step]; if (s && s.t === 'go') return { ...this.loc[s.at], kind: 'target', r: s.r || 12 }; return null; }
    const m = MISSIONS[this.idx]; if (!m) return null; return { ...this.loc[m.giver], kind: 'giver', r: 7 };
  }
  start() {
    const m = MISSIONS[this.idx]; this.active = m; this.step = 0; this.game.hud.dialog(m.who, m.intro); this.game.audio.tone([440, 660], 0.15, 'triangle', 0.12); this.enterStep();
  }
  enterStep() {
    const s = this.active.steps[this.step];
    if (!s) return this.complete();
    this.timer = s.time ?? null;
    if (s.t === 'wanted') { this.game.police.set(Math.max(this.game.police.level, s.n)); this.step++; return this.enterStep(); }
    if (s.t === 'say') { this.game.hud.dialog('', s.text); this.step++; return this.enterStep(); }
    this.game.hud.objective(s.text);
  }
  complete() {
    const m = this.active; this.game.hud.dialog(m.who, m.done); this.game.hud.big('MISE SPLNĚNA', `+${m.reward} Kč`);
    this.game.addMoney(m.reward); this.game.audio.success(); this.active = null; this.timer = null; this.idx++; this.cool = 3;
    this.game.hud.objective(MISSIONS[this.idx] ? `Další kšeft: ${MISSIONS[this.idx].who} – ${this.loc[MISSIONS[this.idx].giver]?.n || ''}` : 'Příběh dokončen! Sbírej kahany a prozkoumej Ostravu.');
    this.game.save();
  }
  fail(why) {
    if (!this.active) return;
    this.game.hud.big('MISE NESPLNĚNA', why); this.game.audio.fail(); this.active = null; this.timer = null; this.cool = 4;
    this.game.hud.objective(`Zkus to znovu: ${MISSIONS[this.idx].who} – ${this.loc[MISSIONS[this.idx].giver]?.n || ''}`);
  }
  update(dt) {
    const g = this.game, P = g.player; this.cool -= dt;
    const t = this.target, now = performance.now() / 1000;
    if (t) {
      const b = t.kind === 'giver' ? this.giverBeam : this.beam; const o = t.kind === 'giver' ? this.beam : this.giverBeam;
      b.visible = true; o.visible = false; b.position.set(t.x, terrainH(t.x, t.z) + 30, t.z); b.material.opacity = 0.25 + Math.sin(now * 3) * 0.1;
      b.scale.set(t.r / 3, 1, t.r / 3);
    } else { this.beam.visible = false; this.giverBeam.visible = false; }
    if (!this.active) {
      if (t && this.cool <= 0 && Math.hypot(P.x - t.x, P.z - t.z) < t.r + (P.vehicle ? 4 : 0)) this.start();
    } else {
      const s = this.active.steps[this.step];
      if (this.timer !== null) { this.timer -= dt; if (this.timer <= 0) return this.fail('Došel čas!'); }
      if (s.t === 'car' && P.vehicle) { this.step++; this.enterStep(); }
      else if (s.t === 'lose' && g.police.level === 0) { this.step++; this.enterStep(); g.audio.pickup(); }
      else if (s.t === 'go') {
        const L = this.loc[s.at]; const d = Math.hypot(P.x - L.x, P.z - L.z);
        if (s.car && !P.vehicle) g.hud.objective(s.text + ' (potřebuješ auto)'); else g.hud.objective(s.text);
        if (d < (s.r || 12) && (!s.car || P.vehicle)) { this.step++; g.audio.pickup(); this.enterStep(); }
      }
    }
    g.hud.timer(this.timer);
    // kahany – vykreslujeme jen v okolí
    for (const L of this.lamps) {
      if (this.collected.has(L.id)) continue;
      const d = Math.hypot(P.x - L.x, P.z - L.z);
      let m = this.lampMeshes.get(L.id);
      if (d < 220 && !m) { m = makeLamp(); const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glow, color: 0xffc040, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); sp.scale.set(4, 4, 1); sp.position.y = 0.8; m.add(sp); g.scene.add(m); this.lampMeshes.set(L.id, m); }
      if (m && d > 260) { g.scene.remove(m); this.lampMeshes.delete(L.id); m = null; }
      if (m) { m.position.set(L.x, terrainH(L.x, L.z) + 0.4 + Math.sin(now * 2 + L.id) * 0.2, L.z); m.rotation.y = now * 1.5; }
      if (d < 2.6) {
        this.collected.add(L.id); if (m) { g.scene.remove(m); this.lampMeshes.delete(L.id); }
        g.addMoney(250); g.audio.pickup(); g.hud.big('HORNICKÝ KAHAN', `${this.collected.size} / ${this.lamps.length} · ${L.n} · +250 Kč`); g.save();
      }
    }
    // lakovny
    for (const s of this.shops) {
      if (!P.vehicle || Math.hypot(P.x - s.x, P.z - s.z) > 5 || P.vehicle.speed > 6) continue;
      if (this.shopCool > now) continue; this.shopCool = now + 6;
      const v = P.vehicle;
      if (g.police.level > 0) {
        if (g.money < 300) { g.hud.toast('Lakovna: Přeštříkání stojí 300 Kč. Nemáš dost.'); continue; }
        g.addMoney(-300); g.police.set(0); g.hud.big('PŘEŠTŘÍKÁNO', 'Policie tě ztratila · −300 Kč');
        const nc = [0xc8102e, 0x1d4fa8, 0x2f6b3a, 0xd9a41a, 0x1b1b1d, 0xe8e2d0][Math.floor(Math.random() * 6)];
        v.mesh.children[0].geometry.attributes.color.array.forEach((_, i, a) => { if (i % 3 === 0 && Math.abs(a[i] - a[i + 1]) + Math.abs(a[i + 1] - a[i + 2]) > 0.05) { const c = new THREE.Color(nc); a[i] = c.r; a[i + 1] = c.g; a[i + 2] = c.b; } });
        v.mesh.children[0].geometry.attributes.color.needsUpdate = true;
      } else if (v.health < 100) { if (g.money >= 100) { g.addMoney(-100); g.hud.toast('Lakovna: auto opraveno za 100 Kč.'); } else continue; }
      else { g.hud.toast('Lakovna U Fanka: Přijeď, až tě budou honit fízli.'); continue; }
      v.health = 100; v.dead = false; g.audio.success();
    }
  }
}

// ---------- POLICIE ----------
export class Police {
  constructor(game) { this.game = game; this.level = 0; this.evade = 0; this.spawnT = 0; this.bustT = 0; }
  add(n) { const old = this.level; this.level = Math.min(5, this.level + n); this.evade = 0; if (this.level > old) this.game.hud.stars(this.level, false); }
  set(n) { this.level = n; this.evade = 0; this.game.hud.stars(n, false); if (!n) this.release(); }
  cops() { return this.game.traffic.cars.filter(c => c.role === 'police' && c.ai && c.ai.mode === 'chase'); }
  release() { for (const c of this.cops()) { c.ai.dead = true; c.ai.mode = 'drive'; c.sirenOn = false; c.keep = false; } }
  update(dt) {
    const g = this.game, P = g.player;
    const cops = this.cops();
    let nearest = 1e9; for (const c of cops) nearest = Math.min(nearest, Math.hypot(c.x - P.x, c.z - P.z));
    g.audio.siren(cops.length ? Math.max(0, 1 - nearest / 220) : 0);
    if (!this.level) return;
    this.spawnT -= dt;
    const want = Math.min(7, 1 + Math.ceil(this.level * 1.3));
    if (this.spawnT <= 0 && cops.length < want) { this.spawnT = 2.2; g.traffic.spawnPolice(P.x, P.z); }
    // únik
    const seen = nearest < 70 + this.level * 15;
    if (!seen) { this.evade += dt; const need = 7 + this.level * 2.5; g.hud.stars(this.level, true); if (this.evade > need) { this.level--; this.evade = 0; g.hud.stars(this.level, false); if (!this.level) { this.release(); g.hud.toast('Policie tě ztratila.'); } } }
    else { this.evade = 0; g.hud.stars(this.level, false); }
    // zatčení
    const sp = P.vehicle ? P.vehicle.speed : P.speed;
    if (nearest < (P.vehicle ? 6.5 : 5) && sp < (P.vehicle ? 1.8 : 2.5)) { this.bustT += dt; if (this.bustT > (P.vehicle ? 2.5 : 1.2)) { this.bustT = 0; g.busted(); } } else this.bustT = Math.max(0, this.bustT - dt);
  }
}
