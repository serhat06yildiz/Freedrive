// Motorway furniture for the canyon road: road signs (green motorway signs, blue state-road signs), the HGS toll
// plaza with booth screens and lifting barriers, and rest areas (fuel, market, small mosque, parked cars, people).
// Everything is placed through the Canyon's centre line (cy.at / cy.yAt) and the shared layout() of canyon.js.
import * as THREE from 'three';
import { sprout, settle } from './flora.js';
import { Kit, canopy, looks, shop } from './station.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { scenicMats } from './scenic.js';

const GREEN = '#0d6b3c', BLUE = '#1c4f9e';
// The pictures of signs are kept for the next sign of the same kind, but only the last few dozen: a long road has hundreds.
const texCache = new Map(), KEEP = 56;
export function canvasTex(key, w, h, draw) {
  const old = texCache.get(key); if (old) { texCache.delete(key); texCache.set(key, old); return old; }
  if (texCache.size >= KEEP) { const [k, t] = texCache.entries().next().value; texCache.delete(k); matCache.get(t)?.dispose(); matCache.delete(t); t.dispose(); }
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  texCache.set(key, t);
  return t;
}
const FONT = (px, w = 700) => `${w} ${px}px Overpass, "Helvetica Neue", Arial, sans-serif`;
function rounded(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
function panel(g, w, h, bg) {
  g.fillStyle = '#e9ecef'; rounded(g, 0, 0, w, h, 26); g.fill();
  g.fillStyle = bg; rounded(g, 9, 9, w - 18, h - 18, 20); g.fill();
  g.strokeStyle = '#fff'; g.lineWidth = 7; rounded(g, 22, 22, w - 44, h - 44, 14); g.stroke();
}
// motorway pictogram: two carriageways passing over a bridge
function motorwayIcon(g, x, y, s, crossed) {
  g.save(); g.translate(x, y); g.scale(s, s); g.fillStyle = '#fff';
  g.beginPath(); g.moveTo(-40, 50); g.lineTo(-12, -40); g.lineTo(-4, -40); g.lineTo(-14, 50); g.fill();
  g.beginPath(); g.moveTo(40, 50); g.lineTo(12, -40); g.lineTo(4, -40); g.lineTo(14, 50); g.fill();
  g.fillRect(-50, -6, 100, 12); g.fillRect(-46, 6, 8, 20); g.fillRect(38, 6, 8, 20);
  if (crossed) { g.strokeStyle = '#d0202a'; g.lineWidth = 12; g.beginPath(); g.moveTo(-52, 52); g.lineTo(52, -48); g.stroke(); }
  g.restore();
}
export function fuelIcon(g, x, y, s) {
  g.save(); g.translate(x, y); g.scale(s, s); g.fillStyle = '#fff';
  g.fillRect(-22, -36, 34, 72); g.fillStyle = BLUE; g.fillRect(-15, -28, 20, 18); g.fillStyle = '#fff';
  g.fillRect(12, -20, 14, 6); g.fillRect(22, -20, 6, 40); g.fillRect(14, 16, 14, 6);
  g.restore();
}
export function cutleryIcon(g, x, y, s) {
  g.save(); g.translate(x, y); g.scale(s, s); g.fillStyle = '#fff';
  for (const dx of [-26, -18, -10]) g.fillRect(dx, -38, 4, 26);
  g.fillRect(-26, -14, 20, 6); g.fillRect(-19, -10, 6, 48);
  g.beginPath(); g.ellipse(16, -16, 9, 22, 0, 0, 7); g.fill(); g.fillRect(13, 0, 6, 38);
  g.restore();
}
// [lines], colour; lines: [text, size, y]
export function signTex(key, w, h, bg, draw) { return canvasTex('sign:' + key, w, h, (g) => { panel(g, w, h, bg); draw(g, w, h); }); }
export const text = (g, t, x, y, px, align = 'center', col = '#fff', wgt = 700, room = 0) => { g.fillStyle = col; g.font = FONT(px, wgt); if (room) { const m = g.measureText(t).width; if (m > room) g.font = FONT(px * room / m, wgt); } g.textAlign = align; g.textBaseline = 'middle'; g.fillText(t, x, y); };

export const SIGNS = {
  toll: (dist) => signTex('toll' + dist, 768, 384, GREEN, (g, w, h) => {
    text(g, 'TOLL', w / 2 - 40, 120, 104);
    g.fillStyle = '#fff'; rounded(g, w - 210, 70, 150, 100, 14); g.fill(); text(g, 'TAG', w - 135, 121, 58, 'center', GREEN, 800);
    text(g, dist, w / 2, 268, 124);
  }),
  tollGantry: () => signTex('tollgantry', 1536, 320, GREEN, (g, w, h) => {
    text(g, 'TOLL  200 m', w / 2, 100, 96);
    for (let i = 0; i < 3; i++) { const x = w * (0.22 + i * 0.28); g.fillStyle = '#fff'; rounded(g, x - 105, 170, 210, 100, 14); g.fill(); text(g, 'TAG', x, 222, 64, 'center', GREEN, 800); g.beginPath(); g.moveTo(x - 22, 286); g.lineTo(x + 22, 286); g.lineTo(x, 306); g.fill(); }
  }),
  // fork: left destination with a left arrow, right destination with a right arrow
  fork: (N, wide) => signTex('fork' + N.left + N.right + wide, wide ? 1536 : 768, wide ? 320 : 384, BLUE, (g, w, h) => {
    const arrow = (x, y, sz, dir) => { g.save(); g.translate(x, y); g.scale(dir * sz, sz); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(-40, 0); g.lineTo(0, -30); g.lineTo(0, -12); g.lineTo(40, -12); g.lineTo(40, 12); g.lineTo(0, 12); g.lineTo(0, 30); g.closePath(); g.fill(); g.restore(); };
    if (wide) {
      arrow(110, h / 2, 1.6, 1); text(g, N.left.toLocaleUpperCase('tr'), 200, h / 2 - 34, 78, 'left', '#fff', 700, w / 2 - 225); text(g, N.kmL + ' km', 200, h / 2 + 50, 60, 'left');
      arrow(w - 110, h / 2, 1.6, -1); text(g, N.right.toLocaleUpperCase('tr'), w - 200, h / 2 - 34, 78, 'right', '#fff', 700, w / 2 - 225); text(g, N.kmR + ' km', w - 200, h / 2 + 50, 60, 'right');
      g.fillStyle = '#fff'; g.fillRect(w / 2 - 4, 40, 8, h - 80);
    } else {
      arrow(90, 120, 1.1, 1); text(g, N.left.toLocaleUpperCase('tr'), 160, 120, 64, 'left', '#fff', 700, w - 320); text(g, String(N.kmL), w - 60, 120, 58, 'right');
      arrow(90, 268, 1.1, -1); text(g, N.right.toLocaleUpperCase('tr'), 160, 268, 64, 'left', '#fff', 700, w - 320); text(g, String(N.kmR), w - 60, 268, 58, 'right');
      g.fillStyle = '#fff'; g.fillRect(40, h / 2 - 3, w - 80, 6);
    }
  }),
  motorway: () => signTex('mw', 512, 512, GREEN, (g, w, h) => { motorwayIcon(g, w / 2, 210, 2.2, false); text(g, 'MOTORWAY', w / 2, 415, 72); }),
  motorwayEnd: (dist) => signTex('mwend' + dist, 640, 512, GREEN, (g, w, h) => { motorwayIcon(g, w / 2, 190, 1.9, true); text(g, 'MOTORWAY ENDS', w / 2, 370, 60); if (dist) text(g, dist, w / 2, 450, 62); }),
  rest: (dist, green) => signTex('rest' + dist + green, 768, 420, green ? GREEN : BLUE, (g, w, h) => {
    text(g, 'REST AREA', w / 2, 92, 74);
    g.fillStyle = '#fff'; for (let i = 0; i < 3; i++) { rounded(g, 120 + i * 190, 150, 150, 150, 16); g.stroke(); }
    fuelIcon(g, 195, 225, 1.25); cutleryIcon(g, 385, 228, 1.2);
    g.fillStyle = '#fff'; g.font = FONT(64, 800); g.textAlign = 'center'; g.fillText('WC', 575, 228);
    text(g, dist, w / 2, 360, 72);
  }),
  restIn: (green) => signTex('restin' + green, 512, 320, green ? GREEN : BLUE, (g, w, h) => {
    text(g, 'SERVICES', 52, 110, 66, 'left');
    g.save(); g.translate(w - 110, 120); g.rotate(Math.PI * 0.75); g.fillStyle = '#fff'; g.fillRect(-10, -50, 20, 70); g.beginPath(); g.moveTo(-36, -40); g.lineTo(36, -40); g.lineTo(0, -82); g.fill(); g.restore();
    text(g, 'FUEL, SHOP', 52, 232, 44, 'left');
  }),
  fuel: (dist) => signTex('fuel' + dist, 512, 420, BLUE, (g, w, h) => { fuelIcon(g, w / 2, 160, 2.2); text(g, dist, w / 2, 350, 76); }),
  hgsFree: () => signTex('hgsfree', 1536, 320, GREEN, (g, w, h) => { g.fillStyle = '#fff'; rounded(g, 90, 80, 300, 160, 22); g.fill(); text(g, 'TAG', 240, 164, 104, 'center', GREEN, 800); text(g, 'FREE FLOW', w / 2 + 190, 164, 104); }),
  named: (n, dist, green) => signTex('named' + n + dist + green, 768, 420, green ? GREEN : BLUE, (g, w, h) => { fuelIcon(g, 150, 130, 1.35); cutleryIcon(g, 330, 133, 1.3); text(g, 'WC', 520, 133, 84); let p = 66; g.font = FONT(p); while (p > 30 && g.measureText(n).width > w - 70) { p -= 3; g.font = FONT(p); } text(g, n, w / 2, 262, p); text(g, dist, w / 2, 360, 66); }),
  // v: the number, '' for the end of every limit: a white disc with three black stripes
  speed: (v, style = '') => canvasTex('speed' + v + style, 256, 256, (g, w, h) => {
    if (v === '' || style === 'gb') { g.fillStyle = '#fff'; g.beginPath(); g.arc(128, 128, 124, 0, 7); g.fill(); g.save(); g.clip(); g.translate(128, 128); g.rotate(-Math.PI / 4); g.fillStyle = '#15171a'; for (const y of style === 'gb' ? [0] : [-26, 0, 26]) g.fillRect(-140, y - (style === 'gb' ? 21 : 6.5), 280, style === 'gb' ? 42 : 13); g.restore(); g.strokeStyle = style === 'gb' ? '#fff' : '#8d9297'; g.lineWidth = 5; g.beginPath(); g.arc(128, 128, 121, 0, 7); g.stroke(); return; }
    g.fillStyle = style === 'y' ? '#ffcc1f' : '#fff'; g.beginPath(); g.arc(128, 128, 124, 0, 7); g.fill();
    g.strokeStyle = '#d0202a'; g.lineWidth = 28; g.beginPath(); g.arc(128, 128, 110, 0, Math.PI * 2); g.stroke();
    text(g, String(v), 128, 135, v >= 100 ? 102 : 124, 'center', '#0c0d0f', 900);
  }),
  plate: (v, style) => canvasTex('plate' + v + style, 256, 320, (g, w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.strokeStyle = '#111'; g.lineWidth = 7; if (g.roundRect) { g.beginPath(); g.roundRect(12, 12, w - 24, h - 24, 18); g.stroke(); } else g.strokeRect(12, 12, w - 24, h - 24); if (style === 'ca') text(g, 'MAXIMUM', w / 2, 72, 42, 'center', '#111', 800); else { text(g, 'SPEED', w / 2, 58, 52, 'center', '#111', 800); text(g, 'LIMIT', w / 2, 110, 52, 'center', '#111', 800); } text(g, String(v), w / 2, style === 'ca' ? 196 : 222, String(v).length > 2 ? 118 : 140, 'center', '#111', 800); if (style === 'ca') text(g, 'km/h', w / 2, 280, 34, 'center', '#111', 700); }),
};

const matCache = new Map();
export function signMat(tex) {
  if (!matCache.has(tex)) matCache.set(tex, new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.22, roughness: 0.55 }));
  return matCache.get(tex);
}
const M = {};
export function mats(cy) {
  if (M.ready) return M;
  Object.assign(M, {
    ready: true,
    steel: new THREE.MeshStandardMaterial({ color: 0x8d949b, metalness: 0.6, roughness: 0.45, envMap: cy.env }),
    back: new THREE.MeshStandardMaterial({ color: 0x9aa0a6, metalness: 0.4, roughness: 0.6 }),
    white: new THREE.MeshStandardMaterial({ color: 0xd4d4cf, roughness: 0.7 }),
    canopy: new THREE.MeshStandardMaterial({ color: 0xe8ebee, roughness: 0.5, metalness: 0.2 }),
    under: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff4e0, emissiveIntensity: 0.8 }),
    glass: new THREE.MeshStandardMaterial({ color: 0x2c4a5c, roughness: 0.08, metalness: 0.6, envMap: cy.env, transparent: true, opacity: 0.75 }),
    glassLit: new THREE.MeshStandardMaterial({ color: 0x3a5866, roughness: 0.1, metalness: 0.4, envMap: cy.env, emissive: 0xffe2b0, emissiveIntensity: 0.3 }),
    yellow: new THREE.MeshStandardMaterial({ color: 0xf2c200, roughness: 0.6 }),
    black: new THREE.MeshStandardMaterial({ color: 0x1b1b1d, roughness: 0.6 }),
    red: new THREE.MeshStandardMaterial({ color: 0xd0202a, roughness: 0.5 }),
    green: new THREE.MeshStandardMaterial({ color: 0x0d6b3c, roughness: 0.5 }),
    wall: new THREE.MeshStandardMaterial({ color: 0xd9d2c4, roughness: 0.85 }),
    dome: new THREE.MeshStandardMaterial({ color: 0x7c8a93, metalness: 0.5, roughness: 0.4, envMap: cy.env }),
    pump: new THREE.MeshStandardMaterial({ color: 0xe7e9ea, roughness: 0.4 }),
    paint: new THREE.MeshStandardMaterial({ color: 0xcfcfca, roughness: 0.6 }),
    leaf: new THREE.MeshLambertMaterial({ color: 0x3f5f2a }),
    trunk: new THREE.MeshLambertMaterial({ color: 0x5a4330 }),
    skin: new THREE.MeshLambertMaterial({ color: 0xc89a78 }),
    pants: new THREE.MeshLambertMaterial({ color: 0x2b3340 }),
  });
  return M;
}

// a merge bucket per material, flushed into one mesh each
export class Bucket {
  constructor() { this.m = new Map(); }
  add(mat, g) { if (!this.m.has(mat)) this.m.set(mat, []); this.m.get(mat).push(g.index ? g.toNonIndexed() : g); }
  box(mat, w, h, d, x, y, z, ry = 0, rx = 0, rz = 0) { const g = new THREE.BoxGeometry(w, h, d); g.rotateZ(rz); g.rotateX(rx); g.rotateY(ry); g.translate(x, y, z); this.add(mat, g); }
  flush(grp, shadow = true) {
    for (const [mat, list] of this.m) {
      const norm = list.map((g) => { for (const a of Object.keys(g.attributes)) if (a !== 'position' && a !== 'normal' && a !== 'uv') g.deleteAttribute(a); if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); return g; });
      const mesh = new THREE.Mesh(mergeGeometries(norm), mat); mesh.castShadow = shadow; mesh.receiveShadow = true; grp.add(mesh);
    }
    this.m.clear(); settle(this, grp);
  }
}

// ---------------------------------------------------------------- road signs
// One sign: panel facing the traffic coming up the road (+s), standing right of the road
export function roadSign(cy, grp, s, tex, w, h, side = -1, overD = null) {
  const ly = cy.layout(s), rr = side > 0 ? ly.rL : ly.rR, p = cy.at(s, side * (rr + 1.4)), th = p[3];
  const o = new THREE.Group(); o.position.set(p[0], p[1], p[2]); o.rotation.y = th + Math.PI;
  const B = new Bucket(), m = mats(cy), base = 2.2;
  for (const x of w > 3 ? [-w * 0.32, w * 0.32] : [0]) B.box(m.steel, 0.14, base + h, 0.14, x, (base + h) / 2, -0.13);
  B.box(m.back, w, h, 0.08, 0, base + h / 2, 0);
  B.flush(o);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(w, h), signMat(tex)); face.position.set(0, base + h / 2, 0.045); o.add(face);
  o.userData.c = [p[0], p[2]];
  grp.add(o);
}
// style: '' the round sign of most countries, 'y' the same on yellow, 'us' and 'ca' the upright plates of North America, 'gb' a stripe for the general limit
export function speedSign(cy, grp, s, v, style = '', side = -1) {
  const ly = cy.layout(s), k = ly.mot > 0.5 ? 1.5 : ly.dv > 0.5 ? 1.3 : 1.1, p = cy.at(s, side > 0 ? -(ly.mh - 0.9) : -(ly.rR + 1.2)), us = style === 'us' || style === 'ca';
  if (us) { const o = new THREE.Group(); o.position.set(p[0], p[1], p[2]); o.rotation.y = p[3] + Math.PI; const B = new Bucket(); B.box(mats(cy).steel, 0.09, 2 + k, 0.09, 0, 1 + k / 2, -0.08); B.box(mats(cy).back, 0.78 * k, 0.98 * k, 0.03, 0, 2.1 + 0.49 * k, -0.02); B.flush(o); const face = new THREE.Mesh(new THREE.PlaneGeometry(0.78 * k, 0.98 * k), signMat(SIGNS.plate(v, style))); face.position.set(0, 2.1 + 0.49 * k, 0.01); o.add(face); o.userData.c = [p[0], p[2]]; grp.add(o); return; }
  const o = new THREE.Group(); o.position.set(p[0], p[1], p[2]); o.rotation.y = p[3] + Math.PI;
  const B = new Bucket(); B.box(mats(cy).steel, 0.1, 2.15 + 0.5 * k, 0.1, 0, (2.15 + 0.5 * k) / 2, -0.08); B.flush(o);
  const face = new THREE.Mesh(new THREE.CircleGeometry(0.42 * k, 32), signMat(SIGNS.speed(v, style))); face.position.set(0, 2.13 + 0.42 * k, 0.01); o.add(face);
  const bk = new THREE.Mesh(new THREE.CircleGeometry(0.43 * k, 32), mats(cy).back); bk.rotation.y = Math.PI; bk.position.set(0, 2.13 + 0.42 * k, -0.01); o.add(bk);
  o.userData.c = [p[0], p[2]];
  grp.add(o);
}
// overhead gantry over the +s carriageway
export function gantry(cy, grp, s, tex) {
  const ly = cy.layout(s), a = cy.at(s, -0.6), b = cy.at(s, -(ly.rR + 0.8)), th = a[3];
  const o = new THREE.Group(); o.position.set((a[0] + b[0]) / 2, a[1], (a[2] + b[2]) / 2); o.rotation.y = th + Math.PI;
  const span = Math.hypot(b[0] - a[0], b[2] - a[2]), m = mats(cy), B = new Bucket();
  for (const x of [-span / 2, span / 2]) B.box(m.steel, 0.35, 7.4, 0.35, x, 3.7, 0);
  B.box(m.steel, span, 0.4, 0.4, 0, 7.2, 0); B.box(m.steel, span, 0.25, 0.25, 0, 6.1, 0);
  B.flush(o);
  const w = Math.min(span - 1.5, 12), face = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 320 / 1536), signMat(tex));
  face.position.set(0, 6.65, 0.25); o.add(face);
  o.userData.c = [o.position.x, o.position.z];
  grp.add(o);
}

// every sign the road carries between s0 and s1 (motorway approach and end, rest areas)
export function signsIn(cy, s0, s1, grp) {
  const out = [];
  for (const m of cy.motorwaysNear((s0 + s1) / 2)) {
    const [sT, sE] = m;
    out.push([sT - 2000, () => roadSign(cy, grp, sT - 2000, SIGNS.toll('2 km'), 3.6, 1.8)]);
    out.push([sT - 1000, () => roadSign(cy, grp, sT - 1000, SIGNS.toll('1 km'), 3.6, 1.8)]);
    out.push([sT - 500, () => roadSign(cy, grp, sT - 500, SIGNS.toll('500 m'), 3.6, 1.8)]);
    out.push([sT - 200, () => gantry(cy, grp, sT - 200, SIGNS.tollGantry())]);
    out.push([sT + 320, () => roadSign(cy, grp, sT + 320, SIGNS.motorway(), 2.2, 2.2)]);
    out.push([sE - 1000, () => roadSign(cy, grp, sE - 1000, SIGNS.motorwayEnd('1 km'), 2.6, 2.1)]);
    out.push([sE, () => roadSign(cy, grp, sE, SIGNS.motorwayEnd(''), 2.6, 2.1)]);
  }
  for (const sR of cy.restAreasNear((s0 + s1) / 2)) {
    const green = cy.layout(sR).mot > 0.5;
    out.push([sR - 1000, () => roadSign(cy, grp, sR - 1000, SIGNS.rest('1 km', green), 3.4, 1.86)]);
    out.push([sR - 400, () => roadSign(cy, grp, sR - 400, SIGNS.rest('400 m', green), 3.4, 1.86)]);
    out.push([sR - 185, () => roadSign(cy, grp, sR - 185, SIGNS.restIn(green), 2.4, 1.5)]);
  }
  // forks: blue direction signs (state road) 700 m and 250 m before, and a chevron on the gore nose
  for (const f of cy.forksNear((s0 + s1) / 2)) {
    const N = f.names;
    out.push([f.sF - 700, () => roadSign(cy, grp, f.sF - 700, SIGNS.fork(N, false), 3.8, 1.9)]);
    out.push([f.sF - 250, () => gantry(cy, grp, f.sF - 250, SIGNS.fork(N, true))]);
  }
  // where another limit begins, and again every 2.4 km
  for (let s = Math.ceil(s0 / 10) * 10; s < s1; s += 10) { const v = cy.limitAt(s); if ((v !== cy.limitAt(s - 10) || ((s % 2400) + 2400) % 2400 === 0) && v === cy.limitAt(s + 70)) out.push([s, () => speedSign(cy, grp, s, v)]); }
  for (const [s, f] of out) if (s >= s0 && s < s1) f();
}

// ---------------------------------------------------------------- toll plaza
const CLASS = { car: 1, van: 1, minibus: 2, bus: 2, truck: 3, lorry: 4 };
function screenTex(state) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 160;
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  t.userData = { c, state: null };
  drawScreen(t, state);
  return t;
}
function drawScreen(t, state) {
  if (t.userData.state === state) return;
  t.userData.state = state;
  const g = t.userData.c.getContext('2d');
  g.fillStyle = '#05070a'; g.fillRect(0, 0, 256, 160);
  if (state === 'idle') {
    g.fillStyle = '#0d6b3c'; g.fillRect(0, 0, 256, 44); text(g, 'TAG', 128, 24, 34);
    text(g, 'SLOW DOWN', 128, 86, 26, 'center', '#ffd24a');
    text(g, 'LANE OPEN', 128, 128, 22, 'center', '#7dff9a', 600);
  } else {
    const cls = state.split(':')[1];
    text(g, 'VEHICLE CLASS', 128, 24, 24, 'center', '#ffd24a');
    text(g, cls, 128, 76, 64, 'center', '#ffffff', 800);
    g.fillStyle = '#0d6b3c'; g.fillRect(0, 112, 256, 48); text(g, 'PAID ✓  GOOD TRIP', 128, 136, 19);
  }
  t.needsUpdate = true;
}
export function buildPlaza(cy, grp, sT) {
  const ly = cy.layout(sT), mh = ly.mh, E = ly.eL, m = mats(cy);
  const c = cy.at(sT, 0), th = c[3], pitch = Math.atan((cy.yAt(sT + 10) - cy.yAt(sT - 10)) / 20);
  const o = new THREE.Group(); o.position.set(c[0], c[1], c[2]); o.rotation.set(-pitch, th, 0, 'YXZ');
  const B = new Bucket(), L = 10, H = 6.2;
  // canopy: roof, fascia bands and light strips over every lane
  B.box(m.canopy, 2 * E + 1, 1.1, 2 * L + 2, 0, H + 0.55, 0);
  const lanesX = []; for (let j = 0; j < 6; j++) { lanesX.push(-(mh + 1.75 + 3.5 * j)); lanesX.push(mh + 1.75 + 3.5 * j); }
  for (const x of lanesX) B.box(m.under, 0.5, 0.05, 2 * L - 2, x, H - 0.03, 0);
  // islands: central one between the carriageways, then one between every pair of booth lanes
  const islands = [0]; for (let j = 1; j <= 6; j++) { islands.push(-(mh + 3.5 * j)); islands.push(mh + 3.5 * j); }
  const statics = grp.userData.statics || (grp.userData.statics = []);
  for (const x of islands) {
    const wI = x === 0 ? 2 * mh : 0.9;
    B.box(m.white, wI, 0.24, 2 * L, x, 0.12, 0);
    for (const z of [-L, L]) for (let k = 0; k < 4; k++) B.box(k % 2 ? m.black : m.yellow, wI + 0.02, 0.26, 0.25, x, 0.13, z + (z > 0 ? -0.125 - k * 0.25 : 0.125 + k * 0.25));
    for (const z of [-L + 1.2, L - 1.2]) B.box(m.steel, 0.42, H, 0.42, x, H / 2, z);
    if (Math.abs(x) < mh + 3.5 * 6 - 0.1) { B.box(m.glassLit, Math.min(wI, 1.2), 2.4, 2.8, x, 1.44, 0); B.box(m.canopy, Math.min(wI, 1.2) + 0.2, 0.18, 3.0, x, 2.73, 0); }
    for (let z = -L; z <= L; z += 1.5) { const p = cy.at(sT + z, x); statics.push({ x: p[0], z: p[2], r: x === 0 ? mh : 0.47, name: 'Toll booth' }); }
  }
  B.flush(o);
  // fascia: GİŞELER / HGS lane labels, front and back
  const fasc = canvasTex('fascia' + mh.toFixed(2), 2048, 64, (g, w, h) => {
    g.fillStyle = '#0d6b3c'; g.fillRect(0, 0, w, h);
    const X = (x) => (x / (2 * E + 1) + 0.5) * w;
    for (const x of lanesX) { g.fillStyle = '#fff'; rounded(g, X(x) - 30, 10, 60, 44, 6); g.fill(); text(g, 'TAG', X(x), 33, 22, 'center', '#0d6b3c', 800); }
    g.fillStyle = '#0d6b3c'; g.fillRect(X(-mh - 0.2), 0, X(mh + 0.2) - X(-mh - 0.2), h); text(g, 'TOLL', X(0), 33, 34);
  });
  for (const [z, ry] of [[-L - 1.01, Math.PI], [L + 1.01, 0]]) { const f = new THREE.Mesh(new THREE.PlaneGeometry(2 * E + 1, 1.0), signMat(fasc)); f.position.set(0, H + 0.55, z); f.rotation.y = ry; o.add(f); }
  // per lane: a screen on a post before the booth and a barrier arm after it
  const lanes = [];
  for (let j = 0; j < 6; j++) for (const sg of [-1, 1]) {
    const dir = sg < 0 ? 1 : -1, xl = sg * (mh + 1.75 + 3.5 * j), xi = sg * (mh + 3.5 * j);   // xi: the island on the driver's left
    const zS = -dir * 6.5, zA = dir * 3.2;
    const tex = screenTex('idle'), scr = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.56), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.5, 0.1), m.steel);
    const sx = j === 0 ? sg * (mh - 0.45) : xi;
    post.position.set(sx, 0.75, zS); scr.position.set(sx, 1.75, zS - dir * 0.06); scr.rotation.y = dir > 0 ? Math.PI : 0;
    const back = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.66, 0.08), m.black); back.position.set(sx, 1.75, zS);
    o.add(post, scr, back);
    // barrier arm: pivot on the island, the arm reaches across the lane; it lifts about the road direction
    const piv = new THREE.Group(); piv.position.set(j === 0 ? sg * (mh - 0.3) : xi, 1.0, zA);
    const armB = new Bucket(), len = 3.0;
    for (let k = 0; k < 6; k++) armB.box(k % 2 ? m.red : m.white, len / 6, 0.09, 0.09, sg * (len / 12 + k * len / 6), 0, 0);
    armB.flush(piv, false);
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.35, 1.0, 0.35), m.yellow); housing.position.set(piv.position.x, 0.5, zA);
    o.add(piv, housing);
    lanes.push({ dir, x: xl, xi, zA, piv, sg, tex, open: 0, shown: 'idle', hold: 0, billed: false });
  }
  o.userData.c = [c[0], c[2]];
  grp.add(o);
  const plaza = { sT, mh, lanes, o };
  grp.userData.ticks = (grp.userData.ticks || []).concat([(dt, me, meL) => tickPlaza(cy, plaza, dt, me, meL)]);
}
function tickPlaza(cy, P, dt, me, meL) {
  for (const ln of P.lanes) {
    // who is coming down this lane? (the player or traffic), distance to the arm along the direction of travel
    let need = false, who = null;
    const sArm = P.sT + ln.zA;
    if (meL && Math.abs(meL.d - ln.x) < 1.9) {
      const ahead = (sArm - meL.s) * ln.dir, v = me.speed || 0;
      if (ahead > -4 && ahead < Math.max(35, v * 1.6)) { need = true; who = 1; }
      if (ahead > -3 && ahead < 60 && !ln.billed && ahead < 10) { ln.billed = true; cy.onEvent?.('hgs', 1); }
      if (ahead < -20) ln.billed = false;
    } else if (!meL || Math.abs(meL.s - P.sT) > 80) ln.billed = false;
    for (const c of cy.traffic) {
      if (!c.obj || c.dyn || c.dir !== ln.dir || Math.abs(c.lat - ln.x) > 1.9) continue;
      const ahead = (sArm - c.s) * ln.dir;
      if (ahead > -c.len && ahead < 40) { need = true; if (who === null) who = CLASS[c.obj.kind] || 1; }
    }
    if (who !== null) { ln.hold = 6; ln.cls = who; } else ln.hold -= dt;
    drawScreen(ln.tex, ln.hold > 0 ? 'cls:' + (ln.cls || 1) : 'idle');
    ln.open += ((need ? 1 : 0) - ln.open) * Math.min(1, dt * (need ? 5 : 1.5));
    ln.piv.rotation.z = ln.sg * ln.open * 1.45;
  }
}

// ---------------------------------------------------------------- rest area
export function tree(B, m, x, y, z, s = 1) {
  void m; const q = (B.seed ?? 0) + x * 3.1 + z * 1.7 + s * 97; sprout(B, ['mese', 'cinar', 'servi', 'cinar'][Math.floor(q * 7.3) & 3], x, y - 0.1, z, 5.6 * s, q);
}
export function buildRest(cy, grp, sR, name = '') {
  const m = mats(cy), statics = grp.userData.statics || (grp.userData.statics = []), ticks = [];
  const lyC = cy.layout(sR), din = -(lyC.eR + 0.6), dout = -(lyC.rR - 0.6);
  const place = (o, s, d, yaw = 0) => { const p = cy.at(s, d); o.position.set(p[0], p[1], p[2]); o.rotation.y = p[3] + yaw; return p; };
  const B = new Bucket();
  const add = (s, d, yaw, build) => { const o = new THREE.Group(); place(o, s, d, yaw); const b = new Bucket(); build(b); b.flush(o); grp.add(o); o.userData.c = [o.position.x, o.position.z]; return o; };
  const ring = (s, d, w, l, r = 1.0) => {   // rectangle outline as collision circles (w across, l along)
    for (let a = -l / 2; a <= l / 2; a += 1.6) for (const x of [-w / 2, w / 2]) { const p = cy.at(s + a, d + x); statics.push({ x: p[0], z: p[2], r, name: 'Services' }); }
    for (let x = -w / 2; x <= w / 2; x += 1.6) for (const a of [-l / 2, l / 2]) { const p = cy.at(s + a, d + x); statics.push({ x: p[0], z: p[2], r, name: 'Services' }); }
  };
  // fuel station: canopy, columns, two pump islands
  const sF = sR - 50, dF = din - 15, LK = looks(name, sR), at = (s, d) => { const o = new THREE.Group(); place(o, s, d); grp.add(o); o.userData.c = [o.position.x, o.position.z]; return o; };
  canopy(cy, at(sF, dF), LK, 6.5, 12, [-3, 3], [-2.5, 2.5], 4.95);
  for (const x of [-3, 3]) for (const z of [-2.5, 2.5]) { const p = cy.at(sF + z, dF + x); statics.push({ x: p[0], z: p[2], r: 0.7, name: 'Pump' }); }
  for (const x of [-4.5, 4.5]) for (const z of [-8, 8]) { const p = cy.at(sF + z, dF + x); statics.push({ x: p[0], z: p[2], r: 0.35, name: 'Column' }); }
  // market + tea house: glass front facing the road
  const sM = sR + 28, dM = dout + 6;
  shop(cy, at(sM, dM), LK, 10, 28, 4.5, ['SHOP  ·  TEA  ·  RESTAURANT  ·  WC', 'DINER  ·  SHOP  ·  TEA GARDEN', 'RESTAURANT  ·  GIFTS  ·  WC'][LK.h % 3]);
  ring(sM, dM, 10, 28, 0.9);
  // tables under parasols in front of it, playground at the end
  { const o = at(sM, dM + 9.4), k = new Kit(cy, o), wood = [0.42, 0.26, 0.15]; for (let i = 0; i < 5; i++) { const z = -11 + i * 5.2, x = (i % 2) * 1.4 - 0.4; k.box(wood, 1.0, 0.06, 1.0, x, 0.74, z); k.box([0.2, 0.2, 0.21], 0.1, 0.72, 0.1, x, 0.36, z); for (const [e, f] of [[-0.85, 0], [0.85, 0], [0, -0.85], [0, 0.85]]) { k.box(LK.cb, 0.4, 0.05, 0.4, x + e, 0.45, z + f); k.box([0.2, 0.2, 0.21], 0.06, 0.44, 0.06, x + e, 0.22, z + f); } k.post([0.7, 0.7, 0.68], 0.035, 2.5, x, 0, z, 6); const g = new THREE.ConeGeometry(1.5, 0.55, 8, 1, true); g.translate(x, 2.45, z); k.B.add(scenicMats(cy).plain, g, i % 2 ? LK.ca : [0.86, 0.83, 0.75]); }
    k.box([0.75, 0.2, 0.15], 0.1, 2.2, 0.1, 0, 1.1, 17); k.box([0.75, 0.2, 0.15], 0.1, 2.2, 0.1, 0, 1.1, 20); k.box([0.2, 0.4, 0.65], 0.1, 0.1, 3.1, 0, 2.2, 18.5); for (const z of [17.8, 19.2]) { k.box([0.15, 0.15, 0.16], 0.03, 1.5, 0.03, 0, 1.45, z - 0.2); k.box([0.15, 0.15, 0.16], 0.03, 1.5, 0.03, 0, 1.45, z + 0.2); k.box([0.85, 0.65, 0.1], 0.25, 0.05, 0.5, 0, 0.7, z); } k.done(); }
  // a small mosque (mescit) with a dome and a slim minaret
  const sQ = sR + 72, dQ = dout + 6;
  add(sQ, dQ, 0, (b) => {
    b.box(m.wall, 8, 4.2, 8, 0, 2.1, 0);
    const d = new THREE.SphereGeometry(3.2, 18, 9, 0, Math.PI * 2, 0, Math.PI / 2); d.translate(0, 4.2, 0); b.add(m.dome, d);
    const mi = new THREE.CylinderGeometry(0.45, 0.55, 15, 10); mi.translate(3.4, 7.5, 3.4); b.add(m.wall, mi);
    const bal = new THREE.CylinderGeometry(0.85, 0.85, 0.3, 12); bal.translate(3.4, 11.5, 3.4); b.add(m.wall, bal);
    const cap = new THREE.ConeGeometry(0.5, 2.4, 10); cap.translate(3.4, 16.2, 3.4); b.add(m.dome, cap);
  });
  ring(sQ, dQ, 8, 8, 0.9);
  // parking bays (lines) in the middle of the lot, trees along the back
  const bayD = din - 26;
  { const b = new Bucket(), o = new THREE.Group(); place(o, sR + 15, bayD, 0); const c = Math.cos(-o.rotation.y), n = Math.sin(-o.rotation.y); for (let s = sR - 22; s <= sR + 52; s += 2.8) { const p = cy.at(s, bayD), dx = p[0] - o.position.x, dz = p[2] - o.position.z; b.box(m.paint, 5.2, 0.02, 0.12, dx * c + dz * n, 0.05 + p[1] - o.position.y, dz * c - dx * n, p[3] - o.rotation.y); } b.flush(o, false); grp.add(o); }      // all the lines of the bays in one piece
  for (const ds of [-95, -72, -20, 2, 52, 95]) { const o = new THREE.Group(); place(o, sR + ds, dout + 1.5, 0); const b = new Bucket(); tree(b, m, 0, 0, 0, 0.9 + ((ds * 7) % 5) * 0.05); b.flush(o); grp.add(o); const p = cy.at(sR + ds, dout + 1.5); statics.push({ x: p[0], z: p[2], r: 0.4, name: 'Tree' }); }
  // lamps over the aisle
  for (const ds of [-60, -15, 30, 75]) add(sR + ds, din - 20, 0, (b) => { b.box(m.steel, 0.16, 8, 0.16, 0, 4, 0); b.box(m.steel, 0.12, 0.12, 2.2, 0, 8, 0); b.box(cy.mats.lampHead, 0.3, 0.12, 0.6, 0, 7.92, 1.0); b.box(cy.mats.lampHead, 0.3, 0.12, 0.6, 0, 7.92, -1.0); });
  // parked vehicles: cars nose-in at the bays, a lorry and a coach along the exit side
  const spots = [];
  let n = 0;
  for (let s = sR - 20.6; s <= sR + 51; s += 2.8) { n++; if (Math.sin(sR * 0.37 + n * 12.9) > -0.25) spots.push([s, bayD, n % 3 ? Math.PI / 2 : -Math.PI / 2, n * 12 + [0, 2, 4, 6, 8, 10, 11][n % 7]]); }
  spots.splice(9);
  spots.push([sR + 100, din - 9, 0, 12 * 7 + 3], [sR + 118, din - 9, 0, 12 * 9 + 7]);
  for (const [s, d, yaw, idx] of spots) {
    Promise.resolve(cy.make ? cy.make(idx) : null).then((o) => {
      if (!o || !grp.parent) return; o.lights?.(false);
      const g = new THREE.Group(); g.userData.parked = true; place(g, s, d, yaw); g.add(o.root); o.root.position.set(0, 0.02, 0); o.root.rotation.set(0, 0, 0); g.userData.c = [g.position.x, g.position.z];
      for (const w of o.wheels || []) if (w.pivot) w.pivot.rotation.y = 0;
      grp.add(g);
      const th = cy.at(s, d)[3] + yaw;
      for (const [off, r] of o.circles || [[1.2, 1.05], [-1.2, 1.05]]) statics.push({ x: g.position.x + Math.sin(th) * off, z: g.position.z + Math.cos(th) * off, r, name: 'Parked car' });
    });
  }
  // people walking between the cars, the pumps and the shop (drawn by the shared instanced crowd)
  const peds = [], slots = grp.userData.crowd || (grp.userData.crowd = []);
  for (let i = 0; i < 8; i++) {
    if (!cy.crowd) break;
    const a = [sR - 20 + i * 9, bayD - 3], b = i % 3 === 0 ? [sF + (i % 2 ? 4 : -4), dF + 6] : [sM - 10 + i * 2.5, dM + 6.2];
    const q = { id: -1, seed: sR * 0.01 + i, a, b, t: (i * 0.37) % 1, v: 1.1 + (i % 3) * 0.15, back: i % 2 === 0, wait: 0, ph: i };
    peds.push(q); slots.push(q);
  }
  ticks.push((dt, me) => {
    for (const q of peds) {
      const moving = q.wait <= 0;
      if (!moving) q.wait -= dt;
      const [s0, d0] = q.back ? q.b : q.a, [s1, d1] = q.back ? q.a : q.b, L = Math.hypot(s1 - s0, d1 - d0);
      if (moving) { q.t += q.v * dt / L; q.ph += dt * q.v * 5.6; if (q.t >= 1) { q.t = 0; q.back = !q.back; q.wait = 1 + (q.v * 7) % 4; } }
      const s = s0 + (s1 - s0) * q.t, d = d0 + (d1 - d0) * q.t, p = cy.at(s, d);
      if (me && (p[0] - me.x) ** 2 + (p[2] - me.z) ** 2 > 140 * 140) { if (q.id >= 0) { cy.crowd.remove(q.id); q.id = -1; } continue; }
      if (q.id < 0 && (q.id = cy.crowd.add(q.seed)) < 0) continue;
      const ds = s1 - s0, dd = d1 - d0, st = Math.sin(p[3]), ct = Math.cos(p[3]);
      cy.crowd.pose(q.id, p[0], p[1] + 0.04, p[2], Math.atan2(ds * st + dd * ct, ds * ct - dd * st), q.ph, moving ? 1 : 0);
    }
  });
  grp.userData.ticks = (grp.userData.ticks || []).concat(ticks);
}
export function warm(cy) { cy.registerMats?.(Object.values(mats(cy)).flat().filter((m) => m && m.isMaterial)); }
