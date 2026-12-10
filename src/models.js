import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { tramTexture, policeTexture, textTexture } from './textures.js';

const vcMat = new THREE.MeshLambertMaterial({ vertexColors: true });
const lightMat = new THREE.MeshBasicMaterial({ vertexColors: true });
const tireMat = new THREE.MeshLambertMaterial({ color: 0x1b1b1d });
const tc = new THREE.Color();

function colored(geo, hex) {
  const n = geo.attributes.position.count, c = new Float32Array(n * 3); tc.setHex(hex);
  for (let i = 0; i < n; i++) { c[i * 3] = tc.r; c[i * 3 + 1] = tc.g; c[i * 3 + 2] = tc.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(c, 3));
  if (geo.index) geo = geo.toNonIndexed();
  return geo;
}
function box(w, h, d, x, y, z, hex) { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); return colored(g, hex); }
function cabin(w, h, d, x, y, z, hex, front = 0.62, back = 0.8) {
  const g = new THREE.BoxGeometry(w, h, d); const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) { p.setX(i, p.getX(i) * 0.9); const zz = p.getZ(i); p.setZ(i, zz > 0 ? zz * front : zz * back); }
  g.computeVertexNormals(); g.translate(x, y, z); return colored(g, hex);
}
const wheelGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.24, 12); wheelGeo.rotateZ(Math.PI / 2);
const hubGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.26, 8); hubGeo.rotateZ(Math.PI / 2);
const hubMat = new THREE.MeshLambertMaterial({ color: 0xa8acb0 });

export const CAR_COLORS = [0xc8102e, 0x1d4fa8, 0xf2f2f2, 0x1b1b1d, 0x9aa1a8, 0x2f6b3a, 0xd9a41a, 0x6b1f2a, 0x4a6fa8, 0xe8e2d0, 0x5a5f66, 0xb84a1c, 0x3a8fa0];
export const CAR_KINDS = {
  hatch: { L: 3.95, W: 1.74, H: 0.72, cab: [1.62, 0.5, 2.1, -0.25], wb: 2.45, max: 41, acc: 9 },
  sedan: { L: 4.6, W: 1.8, H: 0.7, cab: [1.66, 0.48, 2.2, -0.15], wb: 2.7, max: 47, acc: 10 },
  kombi: { L: 4.65, W: 1.8, H: 0.72, cab: [1.66, 0.52, 2.9, -0.45], wb: 2.7, max: 45, acc: 9.5, back: 0.98 },
  suv: { L: 4.45, W: 1.85, H: 0.95, cab: [1.7, 0.58, 2.6, -0.35], wb: 2.65, max: 43, acc: 9, lift: 0.18 },
  van: { L: 5.1, W: 1.95, H: 1.0, cab: [1.86, 0.95, 3.7, -0.55], wb: 3.1, max: 35, acc: 6.5, front: 0.9, back: 1 },
  sport: { L: 4.3, W: 1.86, H: 0.6, cab: [1.6, 0.42, 1.8, -0.35], wb: 2.5, max: 60, acc: 14 },
};

export function makeCar(kind = 'hatch', color = 0xc8102e, role = '') {
  const K = CAR_KINDS[kind]; const lift = K.lift || 0;
  const y0 = 0.36 + lift, body = [];
  body.push(box(K.W, K.H, K.L, 0, y0 + K.H / 2, 0, color));
  body.push(box(K.W + 0.04, 0.18, K.L + 0.06, 0, y0 + 0.09, 0, 0x2a2a2c)); // nárazníky/prahy
  const [cw, ch, cl, cz] = K.cab;
  const glass = 0x28343f;
  body.push(cabin(cw, ch, cl, 0, y0 + K.H + ch / 2, cz, glass, K.front ?? 0.62, K.back ?? 0.8));
  body.push(box(cw * 0.86, 0.05, cl * 0.62, 0, y0 + K.H + ch + 0.02, cz - 0.05, role === 'police' ? 0xf4f4f4 : color));
  if (role === 'police') {
    body.push(box(K.W + 0.02, 0.16, K.L * 0.86, 0, y0 + K.H * 0.55, 0, 0xc8e83a));
    body.push(box(K.W + 0.03, 0.14, K.L * 0.86, 0, y0 + K.H * 0.32, 0, 0x1d4fa8));
    body.push(box(1.1, 0.12, 0.32, 0, y0 + K.H + ch + 0.1, cz - 0.05, 0x333333));
  }
  if (role === 'taxi') body.push(box(0.7, 0.22, 0.3, 0, y0 + K.H + ch + 0.14, cz, 0xffd400));
  const geo = mergeGeometries(body); const g = new THREE.Group();
  const bm = new THREE.Mesh(geo, vcMat); g.add(bm);
  const lights = mergeGeometries([
    box(0.34, 0.14, 0.05, -K.W / 2 + 0.28, y0 + K.H * 0.7, K.L / 2 + 0.01, 0xfff2c8), box(0.34, 0.14, 0.05, K.W / 2 - 0.28, y0 + K.H * 0.7, K.L / 2 + 0.01, 0xfff2c8),
    box(0.3, 0.14, 0.05, -K.W / 2 + 0.25, y0 + K.H * 0.72, -K.L / 2 - 0.01, 0xd01010), box(0.3, 0.14, 0.05, K.W / 2 - 0.25, y0 + K.H * 0.72, -K.L / 2 - 0.01, 0xd01010),
  ]);
  g.add(new THREE.Mesh(lights, lightMat));
  const wheels = [];
  for (const [sx, sz] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) {
    const piv = new THREE.Group(); piv.position.set(sx * (K.W / 2 - 0.12), 0.34 + lift * 0.3, sz * K.wb / 2);
    const w = new THREE.Mesh(wheelGeo, tireMat); const hb = new THREE.Mesh(hubGeo, hubMat); w.add(hb); piv.add(w); g.add(piv); wheels.push({ piv, w });
  }
  g.userData = { wheels, kind, K };
  if (role === 'police') {
    const sideMat = new THREE.MeshBasicMaterial({ map: policeTexture(), transparent: false });
    for (const s of [-1, 1]) { const pl = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.6), sideMat); pl.position.set(s * (K.W / 2 + 0.03), y0 + K.H * 0.55, 0); pl.rotation.y = s * Math.PI / 2; g.add(pl); }
    const blue = [new THREE.MeshBasicMaterial({ color: 0x1030ff }), new THREE.MeshBasicMaterial({ color: 0x1030ff })];
    const b1 = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.26), blue[0]); b1.position.set(-0.3, y0 + K.H + ch + 0.2, cz - 0.05);
    const b2 = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.26), blue[1]); b2.position.set(0.3, y0 + K.H + ch + 0.2, cz - 0.05);
    g.add(b1, b2); g.userData.siren = blue;
  }
  if (role === 'taxi') {
    const t = new THREE.Mesh(new THREE.PlaneGeometry(0.66, 0.2), new THREE.MeshBasicMaterial({ map: textTexture('TAXI', { fg: '#111', bg: '#ffd400', font: 'bold 44px sans-serif', w: 128, h: 40 }) }));
    t.position.set(0, y0 + K.H + ch + 0.14, cz + 0.16); g.add(t); const t2 = t.clone(); t2.rotation.y = Math.PI; t2.position.z = cz - 0.16; g.add(t2);
  }
  return g;
}

let tramMats = null;
export function makeTramSection(front, rear) {
  if (!tramMats) { const tt = tramTexture(); const side = new THREE.MeshLambertMaterial({ map: tt }); const white = new THREE.MeshLambertMaterial({ color: 0xf0f2f4 }); const glass = new THREE.MeshLambertMaterial({ color: 0x26323e }); tramMats = { sides: [side, side, white, new THREE.MeshLambertMaterial({ color: 0x3a3e44 }), white, white], glass, white, dark: new THREE.MeshLambertMaterial({ color: 0x30343a }) }; }
  const g = new THREE.Group();
  const L = 10.4;
  const body = new THREE.Mesh(new THREE.BoxGeometry(2.46, 3.2, L), tramMats.sides); body.position.y = 1.95; g.add(body);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.35, L * 0.9), tramMats.white); roof.position.y = 3.7; g.add(roof);
  const skirt = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.4, L - 0.6), tramMats.dark); skirt.position.y = 0.3; g.add(skirt);
  for (const [is, s] of [[front, 1], [rear, -1]]) if (is) {
    const nose = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.9, 0.9), tramMats.white); nose.position.set(0, 1.9, s * (L / 2 + 0.4)); g.add(nose);
    const ws = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.3, 0.1), tramMats.glass); ws.position.set(0, 2.55, s * (L / 2 + 0.86)); g.add(ws);
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(2, 0.12, 0.08), new THREE.MeshBasicMaterial({ color: s > 0 ? 0xfff2c8 : 0xd01010 })); lamp.position.set(0, 1.0, s * (L / 2 + 0.86)); g.add(lamp);
  }
  return g;
}
export function makePantograph() {
  const g = new THREE.Group(); const m = new THREE.MeshLambertMaterial({ color: 0x222222 });
  const a = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.2, 0.08), m); a.position.set(0, 4.8, 0.3); a.rotation.x = 0.5; g.add(a);
  const b = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.06, 0.12), m); b.position.set(0, 5.85, 0.8); g.add(b);
  return g;
}

const SKIN = [0xf1c8a8, 0xe0b090, 0xc89070, 0x9a6a4a, 0xf5d6be];
const SHIRT = [0x2a4f8a, 0xa83232, 0x3a7a3a, 0xe2e2e2, 0x222222, 0xd9a41a, 0x6a3a8a, 0x1b9aa8, 0xf07a2a, 0x7a7a7a];
const PANTS = [0x23314a, 0x2b2b2b, 0x4a4a52, 0x5a4a3a, 0x1d3a6a];
const HAIR = [0x2a1d14, 0x4a3020, 0x8a6a3a, 0xd8c08a, 0x111111, 0x8a8a8a];
const partMats = new Map();
const pm = (hex) => { if (!partMats.has(hex)) partMats.set(hex, new THREE.MeshLambertMaterial({ color: hex })); return partMats.get(hex); };
const gTorso = new THREE.BoxGeometry(0.46, 0.62, 0.26); const gHead = new THREE.BoxGeometry(0.26, 0.3, 0.27); const gHair = new THREE.BoxGeometry(0.28, 0.1, 0.29);
const gLimb = new THREE.BoxGeometry(0.15, 0.82, 0.16); gLimb.translate(0, -0.41, 0);
const gArm = new THREE.BoxGeometry(0.12, 0.66, 0.13); gArm.translate(0, -0.33, 0);

export function makePerson(seed = Math.random() * 1000, outfit = null) {
  const r = (k, arr) => arr[Math.floor(Math.abs(Math.sin(seed * 12.9898 + k * 78.233) * 43758.5453) % 1 * arr.length)];
  const skin = r(1, SKIN), shirt = outfit?.shirt ?? r(2, SHIRT), pants = outfit?.pants ?? r(3, PANTS), hair = r(4, HAIR);
  const g = new THREE.Group();
  const torso = new THREE.Mesh(gTorso, pm(shirt)); torso.position.y = 1.2; g.add(torso);
  const head = new THREE.Mesh(gHead, pm(skin)); head.position.y = 1.68; g.add(head);
  const hairM = new THREE.Mesh(gHair, pm(hair)); hairM.position.y = 1.86; g.add(hairM);
  const legs = [], arms = [];
  for (const s of [-1, 1]) {
    const l = new THREE.Mesh(gLimb, pm(pants)); l.position.set(s * 0.11, 0.9, 0); g.add(l); legs.push(l);
    const a = new THREE.Mesh(gArm, pm(shirt)); a.position.set(s * 0.3, 1.48, 0); g.add(a); arms.push(a);
  }
  if (outfit?.helmet) { const hm = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.33), pm(0xf2c200)); hm.position.y = 1.9; g.add(hm); const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, 0.05), new THREE.MeshBasicMaterial({ color: 0xffffcc })); lamp.position.set(0, 1.9, 0.18); g.add(lamp); }
  g.userData = { legs, arms, phase: 0 };
  return g;
}
export function animatePerson(g, speed, dt) {
  const u = g.userData; u.phase += dt * (2 + speed * 1.6);
  const a = Math.sin(u.phase) * Math.min(0.9, speed * 0.16);
  u.legs[0].rotation.x = a; u.legs[1].rotation.x = -a; u.arms[0].rotation.x = -a * 0.8; u.arms[1].rotation.x = a * 0.8;
}

// sběratelský předmět – hornický kahan
export function makeLamp() {
  const g = new THREE.Group(); const gold = new THREE.MeshLambertMaterial({ color: 0xd9a41a, emissive: 0x6a4a00 });
  const b = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 0.5, 10), gold); b.position.y = 0.25; g.add(b);
  const glassM = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.38, 10), new THREE.MeshBasicMaterial({ color: 0xfff0a0 })); glassM.position.y = 0.69; g.add(glassM);
  const top = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.3, 10), gold); top.position.y = 1.03; g.add(top);
  const hook = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.03, 5, 12), gold); hook.position.y = 1.3; g.add(hook);
  return g;
}
