import * as THREE from 'three';

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
function tex(c, repeat = true) {
  const t = new THREE.CanvasTexture(c);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
const R = (() => { let s = 99; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; })();
function noise(g, w, h, amt, alpha = 0.08) {
  for (let i = 0; i < w * h * amt; i++) {
    const v = Math.floor(R() * 255);
    g.fillStyle = `rgba(${v},${v},${v},${alpha})`;
    g.fillRect(Math.floor(R() * w), Math.floor(R() * h), 1 + Math.floor(R() * 2), 1);
  }
}

// Fasády: textura pokrývá 4 sloupce oken × 4 patra. Stěny jsou tónované barvou vrcholů.
export const FACADE_SCALE = [ // [šířka sloupce m, výška patra m]
  [3.2, 3.1], [3.6, 2.8], [6, 4.2], [1.8, 3.6], [8, 4], [3.4, 3.6],
];
export function facadeTextures() {
  const out = [];
  for (let style = 0; style < 6; style++) {
    const S = 256, cw = S / 4, fh = S / 4;
    const [c, g] = canvas(S, S), [e, ge] = canvas(S, S);
    g.fillStyle = '#e6e6e6'; g.fillRect(0, 0, S, S);
    ge.fillStyle = '#000'; ge.fillRect(0, 0, S, S);
    noise(g, S, S, 0.6, 0.06);
    for (let fy = 0; fy < 4; fy++) for (let cx = 0; cx < 4; cx++) {
      const x0 = cx * cw, y0 = fy * fh;
      const lit = R() < 0.38, warm = R() < 0.7 ? '#ffd58a' : '#cfe6ff';
      let wx, wy, ww, wh;
      if (style === 0) { // omítnutý činžák
        wx = x0 + cw * 0.28; wy = y0 + fh * 0.22; ww = cw * 0.44; wh = fh * 0.52;
        g.fillStyle = '#f4f4f4'; g.fillRect(wx - 4, wy - 4, ww + 8, wh + 10);
        g.fillStyle = '#c8c8c8'; g.fillRect(wx - 6, wy + wh + 3, ww + 12, 4);
        g.fillStyle = '#3d4855'; g.fillRect(wx, wy, ww, wh);
        g.fillStyle = '#e8e8e8'; g.fillRect(wx + ww / 2 - 1.5, wy, 3, wh); g.fillRect(wx, wy + wh * 0.35, ww, 3);
        g.fillStyle = 'rgba(0,0,0,0.08)'; g.fillRect(x0, y0 + fh - 3, cw, 3);
      } else if (style === 1) { // panelák
        g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(x0, y0, 2, fh); g.fillRect(x0, y0 + fh - 2, cw, 2);
        wx = x0 + cw * 0.12; wy = y0 + fh * 0.25; ww = cw * 0.76; wh = fh * 0.45;
        g.fillStyle = '#ececec'; g.fillRect(wx - 3, wy - 3, ww + 6, wh + 6);
        g.fillStyle = '#36414d'; g.fillRect(wx, wy, ww, wh);
        g.fillStyle = '#dedede'; g.fillRect(wx + ww * 0.33, wy, 3, wh); g.fillRect(wx + ww * 0.66, wy, 3, wh);
        if (cx === 1 || cx === 2) { g.fillStyle = 'rgba(120,120,110,0.55)'; g.fillRect(x0 + 2, y0 + fh * 0.72, cw - 2, fh * 0.26); }
      } else if (style === 2) { // průmysl / hala
        if (fy % 2 === 0) {
          wx = x0 + cw * 0.08; wy = y0 + fh * 0.18; ww = cw * 0.84; wh = fh * 0.6;
          g.fillStyle = '#4a545c'; g.fillRect(wx, wy, ww, wh);
          g.strokeStyle = '#9aa0a4'; g.lineWidth = 2;
          for (let i = 1; i < 6; i++) { g.beginPath(); g.moveTo(wx + ww * i / 6, wy); g.lineTo(wx + ww * i / 6, wy + wh); g.stroke(); }
          for (let i = 1; i < 3; i++) { g.beginPath(); g.moveTo(wx, wy + wh * i / 3); g.lineTo(wx + ww, wy + wh * i / 3); g.stroke(); }
        } else { wx = -1; }
        g.fillStyle = 'rgba(0,0,0,0.12)'; for (let i = 0; i < 8; i++) g.fillRect(x0 + i * cw / 8, y0, 1, fh);
      } else if (style === 3) { // sklo
        g.fillStyle = '#5d7486'; g.fillRect(x0, y0, cw, fh);
        const grd = g.createLinearGradient(x0, y0, x0 + cw, y0 + fh); grd.addColorStop(0, 'rgba(255,255,255,0.25)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = grd; g.fillRect(x0, y0, cw, fh);
        g.fillStyle = '#c9ced2'; g.fillRect(x0, y0, 3, fh); g.fillRect(x0, y0 + fh - 6, cw, 6);
        wx = x0 + 3; wy = y0; ww = cw - 3; wh = fh - 6;
      } else if (style === 4) { // bez oken (garáže, kůlny)
        g.fillStyle = 'rgba(0,0,0,0.1)'; g.fillRect(x0, y0 + fh - 4, cw, 4);
        if (fy === 3) { g.fillStyle = '#9a9a9a'; g.fillRect(x0 + cw * 0.15, y0 + fh * 0.2, cw * 0.7, fh * 0.8); g.fillStyle = 'rgba(0,0,0,0.15)'; for (let i = 0; i < 8; i++) g.fillRect(x0 + cw * 0.15, y0 + fh * 0.2 + i * fh * 0.1, cw * 0.7, 2); }
        wx = -1;
      } else { // cihla / kostel – cihly + obloukové okno
        g.fillStyle = 'rgba(0,0,0,0.13)';
        for (let by = 0; by < fh; by += 6) for (let bx = (by / 6) % 2 ? 0 : 7; bx < cw; bx += 14) g.fillRect(x0 + bx, y0 + by, 1, 6);
        for (let by = 0; by < fh; by += 6) g.fillRect(x0, y0 + by, cw, 1);
        wx = x0 + cw * 0.3; wy = y0 + fh * 0.25; ww = cw * 0.4; wh = fh * 0.55;
        g.fillStyle = '#f0e8d8'; g.beginPath(); g.moveTo(wx - 3, wy + wh + 3); g.lineTo(wx - 3, wy + ww / 2); g.arc(wx + ww / 2, wy + ww / 2, ww / 2 + 3, Math.PI, 0); g.lineTo(wx + ww + 3, wy + wh + 3); g.fill();
        g.fillStyle = '#3a4048'; g.beginPath(); g.moveTo(wx, wy + wh); g.lineTo(wx, wy + ww / 2); g.arc(wx + ww / 2, wy + ww / 2, ww / 2, Math.PI, 0); g.lineTo(wx + ww, wy + wh); g.fill();
      }
      if (wx >= 0 && lit && style !== 4) { ge.fillStyle = warm; ge.fillRect(wx, wy, ww, wh); }
    }
    const t = tex(c), te = tex(e);
    te.colorSpace = THREE.SRGBColorSpace;
    out.push({ map: t, emissive: te });
  }
  return out;
}

// Silnice: u 0–0.5 čistý asfalt, u 0.5–1 asfalt se středovou a krajovými čarami; v se opakuje po 8 m
export function roadTexture() {
  const W = 128, H = 128; const [c, g] = canvas(W, H);
  g.fillStyle = '#5a5c60'; g.fillRect(0, 0, W, H); noise(g, W, H, 3, 0.12);
  g.fillStyle = 'rgba(0,0,0,0.12)'; for (let i = 0; i < 6; i++) g.fillRect(R() * W, 0, 2, H);
  g.fillStyle = '#e8e8e0';
  g.fillRect(W * 0.75 - 2, 0, 4, H * 0.5); // přerušovaná středová čára
  g.fillRect(W * 0.515, 0, 2, H); g.fillRect(W * 0.985 - 2, 0, 2, H);
  const t = tex(c); t.wrapS = THREE.ClampToEdgeWrapping; return t;
}
export function groundTexture() {
  const S = 256; const [c, g] = canvas(S, S);
  g.fillStyle = '#9a978e'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 5000; i++) { const v = R(); g.fillStyle = v < 0.35 ? 'rgba(80,78,72,0.18)' : v < 0.7 ? 'rgba(180,176,166,0.2)' : v < 0.9 ? 'rgba(110,125,85,0.22)' : 'rgba(120,105,85,0.2)'; g.fillRect(R() * S, R() * S, 1 + R() * 3, 1 + R() * 3); }
  g.strokeStyle = 'rgba(70,68,62,0.18)'; g.lineWidth = 1; for (let i = 0; i <= S; i += 32) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, S); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(S, i); g.stroke(); }
  return tex(c);
}
export function softDot() {
  const S = 64; const [c, g] = canvas(S, S);
  const grd = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.4, 'rgba(255,255,255,0.5)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, S, S);
  return tex(c, false);
}
export function textTexture(text, { fg = '#fff', bg = 'rgba(0,0,0,0)', font = 'bold 48px sans-serif', w = 256, h = 64, glow = null } = {}) {
  const [c, g] = canvas(w, h);
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
  if (glow) { g.shadowColor = glow; g.shadowBlur = 14; }
  g.fillStyle = fg; g.fillText(text, w / 2, h / 2 + 2);
  if (glow) g.fillText(text, w / 2, h / 2 + 2);
  return tex(c, false);
}
export function neonTextures() {
  const list = [['BAR', '#ff3d8b'], ['PUB', '#38e0ff'], ['KLUB', '#b65cff'], ['PIVO', '#ffd13b'], ['STODOLNÍ', '#ff5a3d'], ['DISKO', '#3dff8a'], ['ROCK', '#ff3d3d'], ['COCKTAILS', '#38e0ff'], ['IRISH', '#3dff6a'], ['KARAOKE', '#ff8a3d']];
  return list.map(([t, col]) => textTexture(t, { fg: '#fff', bg: '#101014', glow: col, font: `bold ${t.length > 6 ? 34 : 46}px sans-serif`, w: 256, h: 64 }));
}
export function tramTexture() {
  const [c, g] = canvas(512, 64);
  g.fillStyle = '#f2f4f6'; g.fillRect(0, 0, 512, 64);
  g.fillStyle = '#1f5fbf'; g.fillRect(0, 44, 512, 20);
  g.fillStyle = '#7ec8ff'; g.fillRect(0, 40, 512, 4);
  g.fillStyle = '#2a3440'; for (let i = 0; i < 6; i++) g.fillRect(20 + i * 82, 6, 62, 30);
  g.fillStyle = '#1f5fbf'; g.font = 'bold 18px sans-serif'; g.fillText('DPO', 450, 60);
  return tex(c, false);
}
export function policeTexture() {
  const [c, g] = canvas(256, 64);
  g.fillStyle = '#eef0f2'; g.fillRect(0, 0, 256, 64);
  g.fillStyle = '#c8e83a'; g.fillRect(0, 20, 256, 12);
  g.fillStyle = '#1d4fa8'; g.fillRect(0, 32, 256, 12);
  g.fillStyle = '#1d4fa8'; g.font = 'bold 18px sans-serif'; g.textAlign = 'center'; g.fillText('POLICIE', 128, 16);
  return tex(c, false);
}
