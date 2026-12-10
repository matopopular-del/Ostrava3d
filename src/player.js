import * as THREE from 'three';
import { terrainH, groundH, spawnH, waterAt, M } from './map.js';
import { makePerson, animatePerson } from './models.js';
import { SAY_JACK, Ped } from './vehicles.js';

const wrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

export class Player {
  constructor(game) {
    this.game = game; this.x = 0; this.z = 0; this.y = 0; this.vy = 0; this.h = 0; this.vehicle = null; this.swim = false; this.speed = 0;
    this.mesh = makePerson(7, { shirt: 0x2a6fd6, pants: 0x23314a }); game.scene.add(this.mesh);
  }
  get vx() { return this.vehicle ? this.vehicle.vx : 0; }
  get vz() { return this.vehicle ? this.vehicle.vz : 0; }
  place(x, z, h = 0) { this.x = x; this.z = z; this.h = h; this.y = spawnH(x, z); this.vy = 0; }
  update(dt, inp, camYaw) {
    const g = this.game;
    if (this.vehicle) {
      const v = this.vehicle;
      const steer = -inp.jx;
      v.physics(dt, { throttle: inp.gas ? 1 : Math.max(0, -inp.jyKey || 0), brake: inp.brake ? 1 : Math.max(0, inp.jyKey || 0), steer, handbrake: inp.hand });
      v.sync(dt);
      this.x = v.x; this.z = v.z; this.speed = v.speed;
      if (v.sink > 1.2) { this.exitCar(true); g.hud.toast('Auto se utopilo v Ostravici! Plav ke břehu.'); }
      return;
    }
    // chůze
    let mx = inp.jx, mz = -inp.jy; const len = Math.hypot(mx, mz);
    this.swim = !!waterAt(this.x, this.z) && this.y < terrainH(this.x, this.z) + (M.T ? 1 : 0.5);
    let sp = 0;
    if (len > 0.12) {
      const ang = camYaw + Math.PI - Math.atan2(mx, mz);
      const target = this.swim ? 2.2 : inp.sprint ? 7.8 : 4.4 * Math.min(1, len * 1.2);
      sp = target; this.h += wrap(ang - this.h) * Math.min(1, dt * 12);
      this.x += Math.sin(ang) * sp * dt; this.z += Math.cos(ang) * sp * dt;
    }
    this.speed = sp;
    const p = { x: this.x, z: this.z }; g.world.collide(p, 0.38, this.y); this.x = p.x; this.z = p.z;
    for (const c of g.traffic.cars) { const dx = this.x - c.x, dz = this.z - c.z, d = Math.hypot(dx, dz), md = c.K.W / 2 + 0.6; if (d < c.K.L / 2 + 0.4) { // obdélník auta
        const fx = Math.sin(c.h), fz = Math.cos(c.h), lf = dx * fx + dz * fz, ll = dx * fz - dz * fx;
        if (Math.abs(lf) < c.K.L / 2 + 0.3 && Math.abs(ll) < md) { const push = md - Math.abs(ll); this.x += fz * push * Math.sign(ll || 1); this.z -= fx * push * Math.sign(ll || 1);
          if (c.speed > 9 && c !== this.vehicle) g.onPlayerHit(c); } } }
    const ground = groundH(this.x, this.z, this.y) - (this.swim ? 1.25 : 0);
    if (inp.jump && this.y <= ground + 0.01 && !this.swim) this.vy = 5.6;
    this.vy -= 18 * dt; this.y += this.vy * dt; if (this.y < ground) { this.y = ground; this.vy = 0; }
    this.mesh.position.set(this.x, this.y, this.z); this.mesh.rotation.y = this.h;
    animatePerson(this.mesh, this.swim ? 1.5 : sp, dt);
  }
  enterCar(c) {
    const g = this.game;
    if (c.ai && c.role !== 'police') { // vytažení řidiče
      const ped = new Ped(g, c.x + Math.cos(c.h) * 2.2, c.z - Math.sin(c.h) * 2.2, c.h + Math.PI);
      ped.state = 'flee'; ped.t = 8; g.traffic.peds.push(ped); ped.say(SAY_JACK[Math.floor(Math.random() * SAY_JACK.length)]);
      g.onCarjack(c);
    } else if (c.role === 'police') { g.police.add(2); g.hud.toast('Ukradls policajtům auto! To se jim nebude líbit.'); }
    c.ai = null; c.npc = false; c.sirenOn = false; c.keep = true;
    this.vehicle = c; this.mesh.visible = false; g.audio.tone([220], 0.08, 'square', 0.08);
  }
  exitCar(force = false) {
    const v = this.vehicle; if (!v) return;
    if (!force && v.speed > 6) return;
    v.keep = false; this.vehicle = null; this.mesh.visible = true;
    const sx = Math.cos(v.h), sz = -Math.sin(v.h);
    this.x = v.x - sx * (v.K.W / 2 + 0.9); this.z = v.z - sz * (v.K.W / 2 + 0.9); this.y = groundH(this.x, this.z, v.y); this.h = v.h;
    const p = { x: this.x, z: this.z }; if (this.game.world.collide(p, 0.4, this.y)) { this.x = v.x + sx * (v.K.W / 2 + 0.9); this.z = v.z + sz * (v.K.W / 2 + 0.9); }
    this.game.audio.engine(false, 0, 0);
  }
}

export class CameraRig {
  constructor(camera) { this.cam = camera; this.yaw = Math.PI; this.pitch = 0.32; this.dist = 6; this.idle = 9; this.pos = new THREE.Vector3(); this.look = new THREE.Vector3(); this.first = true; }
  drag(dx, dy) { this.yaw -= dx * 0.006; this.pitch = Math.max(-0.15, Math.min(1.25, this.pitch + dy * 0.004)); this.idle = 0; }
  update(dt, P, world, shake) {
    this.idle += dt;
    const v = P.vehicle;
    let tx = P.x, tz = P.z, ty = (v ? v.y : P.y) + (v ? 1.6 : 1.55);
    let dist = v ? 7.2 + Math.min(5, v.speed * 0.09) + (v.kind === 'van' ? 1.5 : 0) : 4.6;
    if (v && this.idle > 1.6 && v.speed > 2) { const back = v.vF >= 0 ? v.h + Math.PI : v.h; this.yaw += wrap(back - this.yaw) * Math.min(1, dt * 2.5); this.pitch += (0.26 - this.pitch) * Math.min(1, dt * 1.5); }
    if (!v && this.idle > 3 && P.speed > 3) { const back = P.h + Math.PI; this.yaw += wrap(back - this.yaw) * Math.min(1, dt * 1.2); }
    const cp = Math.cos(this.pitch);
    let cx = tx + Math.sin(this.yaw) * dist * cp, cz = tz + Math.cos(this.yaw) * dist * cp, cy = ty + Math.sin(this.pitch) * dist + 0.4;
    // kamera nesmí do budovy
    const steps = 6; for (let i = 1; i <= steps; i++) { const f = i / steps; const p = { x: tx + (cx - tx) * f, z: tz + (cz - tz) * f }; const ox = p.x, oz = p.z; if (world.collide(p, 0.3)) { if (cy - ty < 14) { cx = tx + (cx - tx) * (f - 0.12); cz = tz + (cz - tz) * (f - 0.12); } break; } void ox; void oz; }
    cy = Math.max(cy, terrainH(cx, cz) + 0.6);
    const k = this.first ? 1 : Math.min(1, dt * (v ? 9 : 12));
    this.pos.lerp(new THREE.Vector3(cx, cy, cz), k); this.look.lerp(new THREE.Vector3(tx, ty, tz), this.first ? 1 : Math.min(1, dt * 14)); this.first = false;
    this.cam.position.copy(this.pos);
    if (shake > 0) this.cam.position.add(new THREE.Vector3((Math.random() - 0.5) * shake * 0.4, (Math.random() - 0.5) * shake * 0.4, 0));
    this.cam.lookAt(this.look);
    const fov = 62 + (v ? Math.min(14, v.speed * 0.3) : 0); if (Math.abs(this.cam.fov - fov) > 0.3) { this.cam.fov += (fov - this.cam.fov) * Math.min(1, dt * 3); this.cam.updateProjectionMatrix(); }
  }
}
