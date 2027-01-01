// Villages, towns and cities on the canyon road that you can drive into. The main road becomes a high street; every
// 48 m a cross street leads in through 2 (village), 3 (town) or 4 (city) rows of blocks with streets between them.
// Blocks hold shops, apartments, detached houses with gardens, farms with barns and cows, mosques, a hospital, a
// school, a supermarket, parks, and in some towns a square with a clock tower in front of the town hall. People are
// drawn by the shared instanced crowd (life.js). The street grid and its collision boxes live in canyon.js.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { UB, USW, UA, UBK, UA0, UDEP, UROW } from './canyon.js';
import { detail } from './look.js';
import { settle, sprout } from './flora.js';
import { paving } from './ground.js';
import { boxOf, dress, mosque, ship, mats as houseMats } from './houses.js';
import { poly, crate, pitched } from './roofs.js';
import { shopfront } from './shopfront.js';
import { scenicMats } from './scenic.js';

const hsh = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
export const SHOPS = ['CORNER SHOP', 'BAKERY', 'BARBER', 'PHARMACY', 'BUTCHER', 'GREENGROCER', 'DINER', 'COFFEE HOUSE', 'TAILOR', 'HAIRDRESSER', 'HARDWARE', 'KIOSK',
  'PATISSERIE', 'TEA ROOM', 'ESTATE AGENT', 'STATIONERY', 'OFF-LICENCE', 'CAR PARTS', 'GLASSWARE', 'DELI', 'DÖNER', 'PIZZERIA', 'PHONES', 'JEWELLER',
  'FLORIST', 'FISHMONGER', 'CAFE', 'HOTEL', 'BANK', 'INSURANCE', 'DENTIST', 'VET', 'OPTICIAN', 'SHOES', 'CLOTHING', 'PHOTOS',
  'FURNITURE', 'APPLIANCES', 'SHOE REPAIR', 'TYRES', 'KEBAB', 'DESSERTS', 'NUTS & DRIED FRUIT', 'TOYS', 'GREENGROCER', 'BAKERY', 'PHARMACY', 'CORNER SHOP'];
const OWNERS = ['STAR', 'BROTHERS', 'PLANE TREE', 'RIVIERA', 'TRUSTY', 'FALCON', 'CENTRAL', 'LIGHTNING', 'OLD TOWN', 'NEW', 'CORNER', 'PLENTY'];
const SIGN_BG = ['#7e2128', '#1d3d5f', '#2b5238', '#b89a3a', '#9c5427', '#46324f', '#232426', '#2b5a61', '#d8d3c6', '#3a332c'];


function canvas(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return c; }
function tex(c, rep = true) { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; }

const M = {};
export function mats(cy) {
  if (M.ready) return M;
  M.ready = true;
  M.shop = shopfront();
  // sign atlas: one row per shop name
  const R = SHOPS.length;
  M.signCanvas = canvas(1024, 64 * R, (g) => {
    for (let i = 0; i < R; i++) {
      const y = i * 64, bg = SIGN_BG[i % SIGN_BG.length];
      g.fillStyle = bg; g.fillRect(0, y, 1024, 64);
      { const l = g.createLinearGradient(0, y, 0, y + 64); l.addColorStop(0, 'rgba(255,255,255,.12)'); l.addColorStop(0.5, 'rgba(0,0,0,0)'); l.addColorStop(1, 'rgba(0,0,0,.24)'); g.fillStyle = l; g.fillRect(0, y, 1024, 64); g.fillStyle = 'rgba(0,0,0,.4)'; g.fillRect(0, y, 1024, 3); g.fillRect(0, y + 61, 1024, 3); } const dk = bg === '#b89a3a' || bg === '#d8d3c6'; g.fillStyle = dk ? '#2a2622' : '#ece7dc'; g.font = '800 40px "Helvetica Neue", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      const name = (i % 3 === 0 ? OWNERS[i % OWNERS.length] + ' ' : '') + SHOPS[i];
      g.fillText(name, 512, y + 34);
      if (SHOPS[i] === 'PHARMACY') { g.fillStyle = '#fff'; g.fillRect(60, y + 8, 48, 48); g.fillStyle = '#d0202a'; g.font = '900 44px Arial'; g.fillText('E', 84, y + 34); }
    }
  });
  const st = tex(M.signCanvas, false);
  M.sign = new THREE.MeshStandardMaterial({ map: st, emissiveMap: st, emissive: 0xffffff, emissiveIntensity: 0.3, roughness: 0.5 });

  M.plain = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });

  M.pave = new THREE.MeshLambertMaterial({ color: 0x9c978f });
  M.curb = new THREE.MeshStandardMaterial({ color: 0xb9b5ad, roughness: 0.9 });

  M.dome = new THREE.MeshStandardMaterial({ color: 0x77848c, metalness: 0.55, roughness: 0.4, envMap: cy.env });
  M.white = new THREE.MeshStandardMaterial({ color: 0xd6d2c8, roughness: 0.85 });
  M.skin = new THREE.MeshLambertMaterial({ color: 0xc89a78 });
  M.pants = [0x2b3340, 0x3d3a34, 0x1f2a44, 0x4a4a4a].map((c) => new THREE.MeshLambertMaterial({ color: c }));
  M.shirts = [0xb03a2e, 0x2e6fb0, 0x3f8f4f, 0xd8d2c4, 0x6b4a8a, 0xe0a030, 0x333333, 0xc06080].map((c) => new THREE.MeshLambertMaterial({ color: c }));
  // weathering: no two walls, pavements or roofs the same shade

  detail(M.plain, { macro: 0.12, macroScale: 1 / 16, fine: 0.05, fineScale: 1 / 1.3 });
  detail(M.white, { macro: 0.1, macroScale: 1 / 12, fine: 0.05 });
  detail(M.pave, { macro: 0.14, macroScale: 1 / 14, fine: 0.09, fineScale: 1 / 0.6 }); paving(M.pave);
  detail(M.curb, { macro: 0.1, fine: 0.08, fineScale: 1 / 0.5 });
  cy.registerMats?.([M.shop, M.sign, M.plain, M.pave, M.curb, M.dome, M.white, M.skin, ...M.pants, ...M.shirts]);
  return M;
}

// merge buckets that keep vertex colours (every geometry gets one)
class CB {
  constructor() { this.m = new Map(); }
  add(mat, g, col = [1, 1, 1]) {
    g = g.index ? g.toNonIndexed() : g;
    const n = g.attributes.position.count, c = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.set(col, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n * 2), 2));
    for (const a of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(a)) g.deleteAttribute(a);
    if (!this.m.has(mat)) this.m.set(mat, []); this.m.get(mat).push(g);
  }
  flush(grp, shadow = true) { settle(this, grp); for (const [mat, list] of this.m) { const mesh = new THREE.Mesh(mergeGeometries(list), mat); mesh.castShadow = shadow; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; grp.add(mesh); } this.m.clear(); }
}

// a box in road coordinates: centre at (s, d) on the road surface, w along the road, dep across, h tall, from y0 up
function roadBox(cy, s, d, w, dep, h, y0 = 0) {
  const p = cy.at(s, d), g = new THREE.BoxGeometry(dep, h, w);
  return { g, p, place() { g.rotateY(p[3]); g.translate(p[0], p[1] + y0 + h / 2, p[2]); return g; } };
}
// a flat quad strip in road coordinates (streets, pavements): rows every 2 m from s0 to s1 between d0 and d1
function flatStrip(cy, s0, s1, d0Fn, d1Fn, y) {
  const pos = [], uv = [], idx = []; let n = 0;
  for (let s = s0; ; s = Math.min(s1, s + 2)) {
    for (const d of [d0Fn(s), d1Fn(s)]) { const p = cy.at(s, d); pos.push(p[0], p[1] + y, p[2]); uv.push(d / 15.8, s / 24); }
    if (n > 0) { const a = (n - 1) * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    n++; if (s >= s1) break;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}

// ---------------------------------------------------------------- houses
// They are the same ones that stand in the streets of the real map (houses.js): deep windows with rooms behind them, balconies, shop windows, tiled
// roofs with eaves one can look under. K: what they are written into, kind by kind; ship() makes one mesh of each kind.
class Yard {
  constructor(g) { this.K = new Map(); this.L = { cars: [], bush: [[], [], [], []] }; this.buf = (k) => { let b = this.K.get(k); if (!b) this.K.set(k, b = { p: [], u: [], c: [], i: [], n: 0 }); return b; }; this.region = ['ic', 'ak', 'ic', 'ka'][Math.floor(hsh(Math.floor(g / 46) * 3.3 + 1) * 4)]; this.nb = hsh(Math.floor(g / 3) * 1.9 + 4); }
}
const PLOT = { way: () => 5, taken: () => true };      // (a garden: bushes against the wall, no room for cars)
// w metres along the road, dep across; up: how high the ground lies there over the road; o.part, o.last: its place in a closed row
function place(cy, s, dc, w, dep, up) {
  const p = cy.at(s, dc), fx = Math.sin(p[3]), fz = Math.cos(p[3]), lx = Math.cos(p[3]), lz = -Math.sin(p[3]), at = (a, v) => [p[0] + fx * a + lx * v, p[2] + fz * a + lz * v], t = [0, 0, 0, 0];
  const Q = [at(-w / 2, dep / 2), at(w / 2, dep / 2), at(w / 2, -dep / 2), at(-w / 2, -dep / 2)], gr = (x, z) => cy.at(s + (x - p[0]) * fx + (z - p[2]) * fz, dc, t)[1] + up; let lo = 1e9, hi = -1e9; for (const c of Q) { const y = gr(c[0], c[1]); lo = Math.min(lo, y); hi = Math.max(hi, y); }
  return { p, Q, gr, lo, y0: lo + (hi - lo) * 0.7 + 0.08, at, f: [fx, fz], l: [lx, lz] };
}
const FH = { okul: 3.6, ofis: 3.5, dukkan: 3.75, avm: 5.2 };
function erect(Y, cy, s, dc, sg, w, dep, type, fl, seed, { shops = 0, up = 0.13, part, last, garden = false } = {}) {
  const { p, Q, gr, lo, y0, l } = place(cy, s, dc, w, dep, up), fh = FH[type] || 3.05, H = fl * fh + (type === 'apt' && fl > 2 ? 0.4 : 0);
  dress(Y.buf, { P: Q, box: boxOf(Q), cx: p[0], cz: p[2], r: Math.hypot(w, dep) / 2, area: w * dep, type, fl, fh, H, seed: hsh(seed + 0.7), part, last }, Q, y0, lo, { front: { nx: -sg * l[0], nz: -sg * l[1], big: !!shops }, shops, nb: Y.nb, region: Y.region, SIGNS: SHOPS.length, dist: -dep / 2, board: null, ads: null, biz: null, tenants: null, gr, place: garden ? PLOT : null, L: Y.L });
  return y0 + H;
}
// everything in a yard goes onto the group o; what is small is not drawn from far off (canyon.js, update)
function* hand(cy, Y, o) {
  const H = houseMats(cy), near = o.userData.nearby = []; for (const [geo, mt, how] of yield* ship(cy, Y.K, { shop: [M.shop, { near: 420 }], sign: [M.sign, { near: 260 }], pan: [H.pan, { shadow: true }], rib: [H.rib, { shadow: true }] })) { const q = new THREE.Mesh(geo, mt); q.castShadow = !!how.shadow; q.receiveShadow = true; q.matrixAutoUpdate = false; q.renderOrder = how.order || 0; if (how.near) near.push([q, how.near]); o.add(q); yield; }
}
// the houses and towers behind a town (canyon.js says where): [s, d, along the road, across, type, storeys, number]
export function* rear(cy, grp, list) {
  if (!list.length) return; mats(cy); const Y = new Yard(list[0][6]), o = new THREE.Group(), p = cy.at(list[0][0], list[0][1]); for (const [s, d, w, dep, type, fl, q] of list) { erect(Y, cy, s, d, Math.sign(d), w, dep, type, fl, q, { up: -0.1, garden: type === 'villa' }); yield; }
  const B = new CB(); Y.L.bush.forEach((l, i) => { for (const b of l) sprout(B, ['maki', 'zakkum', 'mavi', 'katir'][i], b[0], b[1], b[2], b[3] * 1.9, b[4], [0.9, 0.9, 0.9]); }); B.flush(o); yield* hand(cy, Y, o); o.userData.c = [p[0], p[2]]; grp.add(o);
}
// a barn: boards on a stone foot under a roof of old tiles, a big door, small windows high up
function barn(Y, cy, s, dc, sg, w, dep, seed) {
  const { Q, gr, lo, y0, f, l } = place(cy, s, dc, w, dep, 0.05), wood = [[0.15, 0.105, 0.07], [0.19, 0.165, 0.13], [0.135, 0.06, 0.045]][Math.floor(hsh(seed) * 3)], H = 3.9, n = [-sg * l[0], -sg * l[1]]; void gr;
  for (let i = 0; i < 4; i++) { const a = Q[i], e = Q[(i + 1) % 4], L = Math.hypot(e[0] - a[0], e[1] - a[1]), nx = (e[1] - a[1]) / L, nz = -(e[0] - a[0]) / L, V = (ya, yb, o) => [[a[0] + nx * o, ya, a[1] + nz * o], [e[0] + nx * o, ya, e[1] + nz * o], [e[0] + nx * o, yb, e[1] + nz * o], [a[0] + nx * o, yb, a[1] + nz * o]]; poly(Y.buf, 'plain', V(lo - 1, y0 + 0.8, 0.05), [0.3, 0.28, 0.245], [nx, 0, nz]); poly(Y.buf, 'rib', V(y0 + 0.8, y0 + H, 0), wood, [nx, 0, nz], [[0, 0], [L / 5, 0], [L / 5, 1], [0, 1]]); }
  const o = [(Q[0][0] + Q[2][0]) / 2 + n[0] * dep / 2, (Q[0][1] + Q[2][1]) / 2 + n[1] * dep / 2]; crate(Y.buf, 'plain', o, f, n, 1.9, 0.07, y0 - 0.1, y0 + 3.3, wood.map((v) => v * 0.62)); for (const a of [-1.9, 0, 1.9]) crate(Y.buf, 'plain', [o[0] + f[0] * a, o[1] + f[1] * a], f, n, 0.07, 0.11, y0 - 0.1, y0 + 3.3, wood.map((v) => v * 1.6));
  pitched(Y.buf, Q, y0 + H, { seed: hsh(seed + 2), gable: true, run: 0.52, out: 0.5, end: 0.4, rise: 3, tint: [0.8, 0.8, 0.82], wall: wood, sheet: -1, trim: wood.map((v) => v * 0.8), under: [0.3, 0.24, 0.18] });
}
// ---------------------------------------------------------------- more materials and painted signs
const X = {};
function extra(cy) {
  if (X.ready) return X;
  X.ready = true;
  const noise = (base, n, a) => canvas(128, 128, (g) => { g.fillStyle = base; g.fillRect(0, 0, 128, 128); for (let i = 0; i < n; i++) { g.fillStyle = `rgba(0,0,0,${Math.random() * a})`; g.fillRect(Math.random() * 128, Math.random() * 128, 2 + Math.random() * 3, 2 + Math.random() * 3); } });
  X.stone = new THREE.MeshStandardMaterial({ map: tex(canvas(128, 128, (g) => { g.fillStyle = '#b9b2a4'; g.fillRect(0, 0, 128, 128); g.strokeStyle = 'rgba(70,60,50,0.35)'; g.lineWidth = 2; for (let y = 0; y <= 128; y += 32) { g.beginPath(); g.moveTo(0, y); g.lineTo(128, y); g.stroke(); for (let x = (y / 32) % 2 ? 16 : 0; x <= 128; x += 32) { g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 32); g.stroke(); } } })), roughness: 0.9 });
  X.wood = new THREE.MeshStandardMaterial({ color: 0x5f5040, roughness: 0.95 });

  X.hay = new THREE.MeshStandardMaterial({ color: 0xd2b25a, roughness: 1 });
  X.leaf = new THREE.MeshLambertMaterial({ color: 0x3f6a2e }); X.trunk = new THREE.MeshLambertMaterial({ color: 0x5a4330 });

  X.metal = new THREE.MeshStandardMaterial({ color: 0x8d949b, metalness: 0.6, roughness: 0.45, envMap: cy.env });
  X.water = new THREE.MeshStandardMaterial({ color: 0x4f86a8, roughness: 0.1, metalness: 0.3, envMap: cy.env });
  // clock face (time of the player's own clock), Turkish flag, institution signs
  X.clockC = canvas(256, 256, () => {}); X.clockT = tex(X.clockC, false); drawClock();
  X.flagT = tex(canvas(300, 200, (g) => {
    g.fillStyle = '#e30a17'; g.fillRect(0, 0, 300, 200);
    g.fillStyle = '#fff'; g.beginPath(); g.arc(100, 100, 50, 0, 7); g.fill(); g.fillStyle = '#e30a17'; g.beginPath(); g.arc(112.5, 100, 40, 0, 7); g.fill();
    g.fillStyle = '#fff'; g.beginPath(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 10 : 25, a = -Math.PI / 2 + i * Math.PI / 5; g.lineTo(165 + 25 * 0.0 + Math.cos(a) * r, 100 + Math.sin(a) * r); } g.closePath(); g.fill();
  }), false);
  const board = (txt, bg, fg = '#fff', w = 1024, extraDraw) => tex(canvas(w, 128, (g) => { g.fillStyle = bg; g.fillRect(0, 0, w, 128); g.fillStyle = fg; g.font = '800 64px "Helvetica Neue", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, w / 2 + (extraDraw ? 50 : 0), 68); if (extraDraw) extraDraw(g); }), false);
  const hBox = (g) => { g.fillStyle = '#fff'; g.fillRect(24, 14, 100, 100); g.fillStyle = '#1c4f9e'; g.font = '900 86px Arial'; g.textAlign = 'center'; g.fillText('H', 74, 70); };
  X.signs = {
    hospital: board('CITY HOSPITAL', '#1c4f9e', '#fff', 1024, hBox),
    school: board('PRIMARY SCHOOL', '#e8e2d2', '#2a2a2a'),
    market: board('SUPERMARKET', '#c8102e'),
    townhall: board('TOWN HALL', '#e8e2d2', '#1a1a1a'),
    hbig: tex(canvas(128, 128, (g) => { g.fillStyle = '#1c4f9e'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#fff'; g.font = '900 104px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('H', 64, 70); }), false),
  };
  const sm = (t) => new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 0.4, roughness: 0.5 });
  X.signMat = Object.fromEntries(Object.entries(X.signs).map(([k, t]) => [k, sm(t)]));
  X.clockMat = new THREE.MeshStandardMaterial({ map: X.clockT, emissiveMap: X.clockT, emissive: 0xffffff, emissiveIntensity: 0.6 });
  X.flagMat = new THREE.MeshStandardMaterial({ map: X.flagT, side: THREE.DoubleSide, roughness: 0.8 });
  detail(X.stone, { macro: 0.12, fine: 0.05 });
  detail(X.leaf, { macro: 0.15, macroScale: 1 / 6, fine: 0.12, fineScale: 1 / 0.7 });
  // street-lamp light on the ground: softer than the open road's, the shop windows light the street too
  X.pool = cy.mats.pool.clone(); X.pool.opacity = 0.35; X.pool.side = THREE.DoubleSide;
  cy.registerMats?.([X.pool, X.stone, X.wood, X.hay, X.leaf, X.trunk, X.metal, X.water, X.clockMat, X.flagMat, ...Object.values(X.signMat)]);
  return X;
}
let clockMin = -1;
function drawClock() {
  const d = new Date(), mi = d.getHours() * 60 + d.getMinutes();
  if (mi === clockMin) return; clockMin = mi;
  const g = X.clockC.getContext('2d');
  g.fillStyle = '#f3efe4'; g.beginPath(); g.arc(128, 128, 124, 0, 7); g.fill();
  g.strokeStyle = '#2a2622'; g.lineWidth = 8; g.beginPath(); g.arc(128, 128, 118, 0, 7); g.stroke();
  g.fillStyle = '#2a2622'; g.font = '700 30px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const roman = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
  for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6 - Math.PI / 2; g.fillText(roman[i], 128 + Math.cos(a) * 92, 128 + Math.sin(a) * 92); }
  const hand = (a, l, w) => { g.lineWidth = w; g.lineCap = 'round'; g.beginPath(); g.moveTo(128, 128); g.lineTo(128 + Math.cos(a) * l, 128 + Math.sin(a) * l); g.stroke(); };
  hand(((mi / 60) % 12) * Math.PI / 6 - Math.PI / 2, 58, 10); hand((mi % 60) * Math.PI / 30 - Math.PI / 2, 86, 6);
  g.beginPath(); g.arc(128, 128, 8, 0, 7); g.fill();
  X.clockT.needsUpdate = true;
}

// ---------------------------------------------------------------- small props
function tree(B, cy, s, d, sc = 1, yOff = 0) {
  const p = cy.at(s, d), q = s * 0.37 + d; sprout(B, ['cinar', 'mese', 'cinar', 'portakal'][Math.floor(hsh(Math.floor(s / 90) + 3) * 4)], p[0], p[1] + yOff - 0.05, p[2], 5.4 * sc, q, 0.9 + 0.2 * hsh(q + 4));
}
function bench(B, cy, s, d, yaw) {
  const p = cy.at(s, d), g1 = new THREE.BoxGeometry(1.6, 0.06, 0.45), g2 = new THREE.BoxGeometry(1.6, 0.4, 0.06);
  g1.translate(0, 0.45, 0); g2.translate(0, 0.7, -0.2);
  for (const g of [g1, g2]) { g.rotateY(p[3] + yaw); g.translate(p[0], p[1], p[2]); B.add(X.wood, g); }
  for (const x of [-0.7, 0.7]) { const l = new THREE.BoxGeometry(0.06, 0.45, 0.4); l.translate(x, 0.22, 0); l.rotateY(p[3] + yaw); l.translate(p[0], p[1], p[2]); B.add(X.metal, l); }
}
// a fence along a band edge (lateral a) from s0 to s1, with posts every 2.5 m
function fence(B, cy, sg, e, s0, s1, a, wood) {
  const mat = wood ? X.wood : X.metal;
  for (let s = s0; s < s1 - 0.1; s += 2.5) { const k = roadBox(cy, s, sg * (e(s) + a), 0.08, 0.08, 1.1, 0); B.add(mat, k.place()); }
  for (const y of [0.45, 0.95]) { const len = s1 - s0, r = roadBox(cy, (s0 + s1) / 2, sg * (e((s0 + s1) / 2) + a), len, 0.05, 0.07, y); B.add(mat, r.place()); }
}
function fenceAcross(B, cy, sg, e, s, a0, a1, wood) {
  const mat = wood ? X.wood : X.metal, dc = sg * (e(s) + (a0 + a1) / 2);
  for (const y of [0.45, 0.95]) { const r = roadBox(cy, s, dc, 0.05, a1 - a0, 0.07, y); B.add(mat, r.place()); }
  for (let a = a0; a <= a1; a += 2.5) { const k = roadBox(cy, s, sg * (e(s) + a), 0.08, 0.08, 1.1, 0); B.add(mat, k.place()); }
}
function cow(B, cy, s, d, yaw, seed) {
  const p = cy.at(s, d), m4 = new THREE.Matrix4().compose(new THREE.Vector3(p[0], p[1], p[2]), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, p[3] + yaw, 0)), new THREE.Vector3(1, 1, 1));
  const spots = hsh(seed) < 0.5, body = new THREE.BoxGeometry(0.75, 0.75, 1.7); body.translate(0, 1.05, 0); B.add(M.plain, body.applyMatrix4(m4), spots ? [0.92, 0.9, 0.86] : [0.45, 0.3, 0.2]);
  const head = new THREE.BoxGeometry(0.42, 0.45, 0.55); head.translate(0, 1.15, 1.05); B.add(M.plain, head.applyMatrix4(m4), spots ? [0.2, 0.18, 0.16] : [0.4, 0.27, 0.18]);
  for (const [x, z] of [[-0.25, 0.6], [0.25, 0.6], [-0.25, -0.6], [0.25, -0.6]]) { const l = new THREE.BoxGeometry(0.14, 0.7, 0.14); l.translate(x, 0.35, z); B.add(M.plain, l.applyMatrix4(m4), [0.25, 0.2, 0.18]); }
}

// ---------------------------------------------------------------- settlements
// lawns and lanes are made of the same ground as the land around them (ground.js tells grass from earth by the colour)
const GRASS = [0.172, 0.2, 0.092], EARTH = [0.34, 0.285, 0.215];
// all cells (48 m) that start inside [s0, s1), both sides of the road
export function* buildTown(cy, grp, s0, s1) {
  for (const sg of [-1, 1]) {
    const off = sg > 0 ? 24 : 0;
    for (let g = Math.ceil((s0 - off) / UB); g * UB + off < s1; g++) {
      const c0 = g * UB + off, U = cy.urbCell(c0 + USW + 1, sg);
      if (!U) continue;
      mats(cy); extra(cy);
      yield* cell(cy, grp, c0, sg, g, U); yield 'cell';
    }
  }
}

function* cell(cy, grp, c0, sg, g, U) {
  const { N, kind } = U, city = kind === 'city', village = kind === 'village', m = M;
  const B = new CB(), Y = new Yard(g), paths = [];
  const e = (s) => cy.lyK(Math.round(s / 2) + cy.k0).eL, D = (s, a) => sg * (e(s) + a);
  const statics = grp.userData.statics || (grp.userData.statics = []), ticks = grp.userData.ticks || (grp.userData.ticks = []);
  const seed = g * 13.7 + (sg > 0 ? 5.1 : 0);
  const pair = (a0, a1) => (sg > 0 ? [(s) => D(s, a0), (s) => D(s, a1)] : [(s) => D(s, a1), (s) => D(s, a0)]);
  const strip = (mat, sa, sb, a0, a1, y) => { const [d0, d1] = pair(a0, a1), g = mat === GRASS || mat === EARTH; B.add(g ? cy.mats.gravel : mat, flatStrip(cy, sa, sb, d0, d1, y), g ? mat : undefined); };
  const road = village ? EARTH : cy.mats.road, lastFront = UA0 + (N - 1) * UROW, types = [];
  for (let k = 0; k < N; k++) types.push(cy.btype(g, sg, k, N, kind));
  // streets: the cross street through every row to the last one, and the streets between the rows
  strip(road, c0, c0 + USW, 0, lastFront, 0.033);
  for (let k = 0; k < N - 1; k++) strip(road, c0 + USW, c0 + UB, UA0 + k * UROW + UDEP, UA0 + (k + 1) * UROW, 0.033);
  // pavements: along the high street (a verge in a village) and in front of / behind the rows
  if (types[0] !== 'square') {
    if (village) strip(GRASS, c0 + USW, c0 + UB, 0.05, UA0, 0.04);
    else {
      strip(m.pave, c0 + USW + 0.6, c0 + UB, 0.05, UA0, 0.13);
      for (let s = c0 + USW + 0.6; s < c0 + UB - 1; s += 4) { const k = roadBox(cy, s + 2, D(s + 2, 0.1), 4, 0.2, 0.14, 0); B.add(m.curb, k.place()); }
      paths.push([c0 + USW + 1.5, c0 + UB - 1.5, 1.0, 2.8, true]);
    }
  }
  if (!village) for (let k = 1; k < N; k++) {
    const d0 = UA0 + k * UROW, sa = k === N - 1 ? c0 : c0 + USW;
    strip(m.pave, sa, c0 + UB, d0 - 1.6, d0, 0.13); paths.push([sa + 1, c0 + UB - 1, d0 - 1.4, d0 - 0.3, false]);
    if (k < N - 1) { strip(m.pave, c0 + USW, c0 + UB, d0 + UDEP, d0 + UDEP + 1.6, 0.13); }
  }
  if (!village) strip(m.pave, c0 + USW, c0 + UB, UA0 + UDEP, UA0 + UDEP + 1.6, 0.13);
  // blocks
  for (let k = 0; k < N; k++) {
    yield 'block';
    const t = types[k], d0 = UA0 + k * UROW, d1 = d0 + UDEP, sa = k === N - 1 ? c0 : c0 + USW, sb = c0 + UB, L = sb - sa, sm = (sa + sb) / 2;
    const dc = (s) => sg * (e(s) + (d0 + d1) / 2), sd = seed + k * 31.3;

    if (t === 'shops' || t === 'apts') {
      const ws = L > 40 ? [16, 16, 16] : hsh(sd) < 0.5 ? [13, 13, 13] : hsh(sd + 1) < 0.5 ? [10, 15, 14] : [19, 20];
      let s = sa;
      for (let i = 0; i < ws.length; i++) {
        const w = ws[i], q = sd + i * 3.3, shop = t === 'shops' || (city && hsh(q + 9) < 0.45), low = !city && hsh(q + 8) < (village ? 1 : 0.16), type = low ? 'dukkan' : city && !shop && hsh(q + 8) < 0.2 ? 'ofis' : 'apt';
        const fl = low ? 1 + Math.floor(hsh(q) * 1.6) : city ? (type === 'ofis' ? 5 + Math.floor(hsh(q) * 6) : t === 'apts' ? 5 + Math.floor(hsh(q) * 8) : 4 + Math.floor(hsh(q) * 5)) : 3 + Math.floor(hsh(q) * 2.6);
        erect(Y, cy, s + w / 2, dc(s + w / 2), sg, w - (village ? 1.6 : 0.02), UDEP - (i % 2 ? 0.5 : 0), type, fl, q, { shops: shop ? 2 : 0, part: village ? undefined : i, last: i === ws.length - 1 }); yield 'house';
        // a greengrocer puts its crates out on the pavement
        if (shop && hsh(q + 3) < 0.09) for (let c = -2; c <= 2; c++) {
          const cr = roadBox(cy, s + w / 2 + c * 0.9, sg * (e(s) + d0 - 0.6), 0.8, 0.55, 0.35, 0.13);
          B.add(m.plain, cr.place(), [[0.5, 0.13, 0.07], [0.6, 0.34, 0.08], [0.22, 0.34, 0.11], [0.56, 0.48, 0.14], [0.32, 0.09, 0.15]][(c + 2 + Math.floor(sd)) % 5]);
        }
        s += w;
      }
    } else if (t === 'houses' || t === 'farm') {
      strip(GRASS, sa + 0.2, sb - 0.2, d0 + 0.2, d1 - 0.2, 0.05);
      fence(B, cy, sg, e, sa + 0.3, sb - 0.3, d0 + 0.2, village); fence(B, cy, sg, e, sa + 0.3, sb - 0.3, d1 - 0.2, village);
      fenceAcross(B, cy, sg, e, sa + 0.3, d0 + 0.2, d1 - 0.2, village); fenceAcross(B, cy, sg, e, sb - 0.3, d0 + 0.2, d1 - 0.2, village);
      if (t === 'houses') {
        const n = L > 40 ? 3 : 2;
        for (let i = 0; i < n; i++) {
          const q = sd + i * 5.1, w = 8 + hsh(q) * 3, s = sa + (i + 0.5) * L / n;
          erect(Y, cy, s, dc(s) + sg * (hsh(q + 1) - 0.5) * 1.5, sg, w, 7.5 + hsh(q + 6) * 0.9, 'villa', 1 + Math.floor(hsh(q + 2) * 1.8), q, { up: 0.05, garden: true }); yield 'house';
          tree(B, cy, s + w / 2 + 2, sg * (e(s) + d0 + 2.2), 0.75 + hsh(q + 5) * 0.3, 0.05);
        }
      } else {
        // farm: a farmhouse, a barn with a gabled roof, hay bales and a few cows in the yard
        const sh = sa + 8, w = 9;
        erect(Y, cy, sh, dc(sh), sg, w, 7.8, 'villa', 1 + Math.floor(hsh(sd) * 1.6), sd + 3, { up: 0.05, garden: true }); yield 'house';
        const sbn = sb - 10, bc = dc(sbn); barn(Y, cy, sbn, bc, sg, 12.5, 8.4, sd + 5);
        for (let i = 0; i < 4; i++) { const hp = cy.at(sbn - 9 - (i % 2) * 1.6, bc + sg * (i < 2 ? -2 : 2)), hb = new THREE.CylinderGeometry(0.7, 0.7, 1.2, 14); hb.rotateZ(Math.PI / 2); hb.rotateY(hp[3]); hb.translate(hp[0], hp[1] + 0.7, hp[2]); B.add(X.hay, hb); }
        for (let i = 0; i < 3; i++) cow(B, cy, sa + 18 + i * 4.5, sg * (e(sa) + d0 + 3 + (i % 2) * 3), hsh(sd + i) * 6, sd + i);
      }
    } else if (t === 'mosque') {
      strip(m.pave, sa + 0.2, sb - 0.2, d0 + 0.2, d1 - 0.2, 0.06);
      const big = L > 40, c = place(cy, sm, dc(sm), big ? 20 : 17, 11, 0.06); mosque(Y.buf, c.Q, c.p[0], c.p[2], big ? 5 : 4.7, big ? 220 : 190, c.y0, c.lo - 1.2, { gr: c.gr, face: [-sg * c.l[0], -sg * c.l[1]], two: !village && hsh(sd + 4) < 0.5, seed: hsh(sd) }); yield 'house';
      for (const ss of [sa + 0.5, sb - 0.5]) { const w = place(cy, ss, dc(ss), 0.4, UDEP - 0.4, 0.06), o = [w.p[0], w.p[2]]; crate(Y.buf, 'plain', o, w.f, w.l, 0.18, (UDEP - 0.4) / 2, w.lo - 0.5, w.y0 + 1.35, [0.5, 0.465, 0.395]); crate(Y.buf, 'plain', o, w.f, w.l, 0.25, (UDEP - 0.2) / 2, w.y0 + 1.35, w.y0 + 1.48, [0.42, 0.39, 0.335], true); }
      paths.push([sa + 2, sb - 2, d0 + 1.2, d0 + 2.4, false]);
    } else if (t === 'hospital' || t === 'school' || t === 'market' || t === 'townhall') {
      strip(m.pave, sa + 0.2, sb - 0.2, d0 + 0.2, d1 - 0.2, 0.06);
      const w = t === 'market' ? L - 4 : t === 'school' ? Math.min(28, L - 8) : L - 5, sC = t === 'school' ? sa + w / 2 + 1 : sm;
      const floors = t === 'hospital' ? (city ? 6 : 4) : t === 'school' ? 3 : t === 'townhall' ? 3 : 0;
      const roof = erect(Y, cy, sC, dc(sC), sg, w, UDEP - 1, t === 'market' ? 'avm' : 'okul', Math.max(1, floors), sd + 7, { up: 0.06 }); yield 'house';
      // the name board over the entrance, facing the street
      const face = (s2, a, pw, ph, y, mat) => { const p = cy.at(s2, sg * (e(s2) + a)), gg = new THREE.PlaneGeometry(pw, ph); gg.rotateY(p[3] - sg * Math.PI / 2); gg.translate(p[0], p[1] + y, p[2]); B.add(mat, gg); };
      const top = (t === 'market' ? 4.25 : floors * 3.6 - 0.75);
      face(sC, d0 + 0.45 - 0.08, Math.min(12, w - 2), 1.5, top, X.signMat[t]);
      if (t === 'hospital') { const p = cy.at(sC + w / 2 - 3, dc(sC)), hb = new THREE.BoxGeometry(3, 3, 0.2); hb.rotateY(p[3] - sg * Math.PI / 2); hb.translate(p[0], roof + 2.2, p[2]); B.add(X.signMat.hbig, hb); }
      if (t === 'townhall') { for (let c = -2; c <= 2; c++) { const q = cy.at(sC + c * 3, sg * (e(sC) + d0 - 0.9)), cl = new THREE.CylinderGeometry(0.26, 0.31, 6.3, 12); cl.translate(q[0], q[1] + 3.1, q[2]); B.add(m.white, cl); } const pt = place(cy, sC, sg * (e(sC) + d0 - 0.3), 13.4, 1.9, 0.06); crate(Y.buf, 'plain', [pt.p[0], pt.p[2]], pt.f, pt.l, 6.7, 0.95, pt.y0 + 6.1, pt.y0 + 6.75, [0.68, 0.65, 0.58], true); }
      if (t === 'school' || t === 'townhall') {
        const fs = t === 'school' ? sb - 6 : sC, fa = t === 'school' ? d0 + 2 : d0 + 1, q = cy.at(fs, sg * (e(fs) + fa)), pole = new THREE.CylinderGeometry(0.06, 0.08, t === 'school' ? 9 : floors * 3.6 + 6, 8);
        const ph = t === 'school' ? 9 : floors * 3.6 + 6; pole.translate(q[0], q[1] + ph / 2, q[2]); B.add(X.metal, pole);
        const fl = new THREE.PlaneGeometry(1.8, 1.2); fl.translate(0.92, 0, 0); fl.rotateY(q[3] + Math.PI / 2); fl.translate(q[0], q[1] + ph - 0.7, q[2]); B.add(X.flagMat, fl);
        statics.push({ x: q[0], z: q[2], r: 0.2, name: 'Flagpole' });
      }
      if (t === 'school') paths.push([sb - 12, sb - 2, d0 + 1.5, d1 - 1.5, false]);
    } else if (t === 'park') {
      strip(GRASS, sa + 0.2, sb - 0.2, d0 + 0.2, d1 - 0.2, 0.05);
      strip(m.pave, sa + 0.2, sb - 0.2, (d0 + d1) / 2 - 1, (d0 + d1) / 2 + 1, 0.07);
      for (let i = 0; i < 6; i++) { const s = sa + 4 + i * (L - 8) / 5, a = i % 2 ? d0 + 2 : d1 - 2; tree(B, cy, s, sg * (e(s) + a), 0.8 + hsh(sd + i) * 0.4, 0.05); const p = cy.at(s, sg * (e(s) + a)); statics.push({ x: p[0], z: p[2], r: 0.35, name: 'Tree' }); }
      for (let i = 0; i < 3; i++) bench(B, cy, sa + 8 + i * 10, sg * (e(sa) + (d0 + d1) / 2 + 1.6), sg > 0 ? Math.PI : 0);
      // a swing frame
      { const s = sb - 7, p = cy.at(s, dc(s)); for (const z of [-1.4, 1.4]) for (const x of [-0.8, 0.8]) { const l = new THREE.CylinderGeometry(0.05, 0.05, 2.6, 6); l.rotateX(x > 0 ? 0.3 : -0.3); l.translate(x * 0.6, 1.25, z); l.rotateY(p[3]); l.translate(p[0], p[1], p[2]); B.add(X.metal, l); }
        const top = new THREE.CylinderGeometry(0.05, 0.05, 2.9, 6); top.rotateX(Math.PI / 2); top.translate(0, 2.45, 0); top.rotateY(p[3]); top.translate(p[0], p[1], p[2]); B.add(X.metal, top); }
      paths.push([sa + 2, sb - 2, (d0 + d1) / 2 - 0.6, (d0 + d1) / 2 + 0.6, false]);
    } else if (t === 'square') {
      // town square: stone paving, a clock tower in the middle, benches, trees in planters, a fountain
      strip(m.pave, sa, sb, 0.05, d1, 0.09);
      const sC = sm, ac = (d0 + d1) / 2 - 2, p = cy.at(sC, sg * (e(sC) + ac));
      const shaft = new THREE.BoxGeometry(3.6, 15, 3.6), su = shaft.attributes.uv; for (let i = 0; i < su.count; i++) su.setXY(i, su.getX(i) * 1.2, su.getY(i) * 5); shaft.translate(0, 7.5, 0); shaft.rotateY(p[3]); shaft.translate(p[0], p[1], p[2]); B.add(scenicMats(cy).ashlar, shaft, [0.62, 0.63, 0.64]);
      { const t = [Math.sin(p[3]), Math.cos(p[3])], n = [t[1], -t[0]], o = [p[0], p[2]], y = p[1], ST = [0.5, 0.465, 0.4], at = (a, b) => [o[0] + t[0] * a + n[0] * b, o[1] + t[1] * a + n[1] * b], K = (q, a, b, y0, y1, c, f) => crate(Y.buf, 'plain', q, t, n, a, b, y + y0, y + y1, c, f);
        K(o, 2.35, 2.35, -0.3, 0.45, ST.map((v) => v * 0.8)); K(o, 2.05, 2.05, 0.45, 1.5, ST); for (const [h, w, th] of [[5.4, 1.95, 0.22], [10.4, 1.98, 0.26], [14.7, 2.1, 0.3], [15, 2.32, 0.32]]) K(o, w, w, h, h + th, ST.map((v) => v * 1.08), true); for (const a of [-1, 1]) for (const b of [-1, 1]) K(at(a * 1.66, b * 1.66), 0.26, 0.26, 1.5, 14.7, ST);
        for (let f = 0; f < 4; f++) { const w = f % 2 ? [t[0] * (f - 2), t[1] * (f - 2)] : [n[0] * (f - 1), n[1] * (f - 1)], u = [-w[1], w[0]], arch = (hw, a, b, c, out) => { const V = [[-hw, a], [hw, a], [hw, b - hw]]; for (let i = 1; i < 6; i++) V.push([Math.cos(i * Math.PI / 6) * hw, b - hw + Math.sin(i * Math.PI / 6) * hw]); V.push([-hw, b - hw]); poly(Y.buf, 'plain', V.map(([e, h]) => [o[0] + u[0] * e + w[0] * (1.8 + out), y + h, o[1] + u[1] * e + w[1] * (1.8 + out)]), c, [w[0], 0, w[1]]); }; arch(0.62, 2.6, 4.9, ST.map((v) => v * 1.08), 0.02); arch(0.44, 2.75, 4.7, [0.04, 0.045, 0.055], 0.04); arch(0.5, 6.6, 9.8, ST.map((v) => v * 1.08), 0.02); arch(0.34, 6.75, 9.6, [0.04, 0.045, 0.055], 0.04); }
        pitched(Y.buf, [at(-2, -2), at(2, -2), at(2, 2), at(-2, 2)], y + 15.3, { seed: hsh(sd + 1), run: 1.5, out: 0.4, rise: 3.4, trim: ST, under: [0.3, 0.27, 0.22] }); K(o, 0.05, 0.05, 18, 20.2, [0.45, 0.36, 0.14]); }
      for (let f = 0; f < 4; f++) { const cf = new THREE.CircleGeometry(1.25, 28); cf.translate(0, 12.6, 1.82); cf.rotateY(p[3] + f * Math.PI / 2); cf.translate(p[0], p[1], p[2]); B.add(X.clockMat, cf); }
      statics.push({ x: p[0], z: p[2], r: 2.6, name: 'Clock tower' });
      const fp = cy.at(sC - 12, sg * (e(sC) + ac)), fb = new THREE.CylinderGeometry(2.2, 2.4, 0.6, 20); fb.translate(fp[0], fp[1] + 0.3, fp[2]); B.add(X.stone, fb);
      const fw = new THREE.CylinderGeometry(2.0, 2.0, 0.05, 20); fw.translate(fp[0], fp[1] + 0.58, fp[2]); B.add(X.water, fw);
      const fc = new THREE.CylinderGeometry(0.25, 0.35, 1.6, 10); fc.translate(fp[0], fp[1] + 1.1, fp[2]); B.add(X.stone, fc);
      statics.push({ x: fp[0], z: fp[2], r: 2.4, name: 'Fountain' });
      for (const [ds, a] of [[-6, ac - 4], [6, ac - 4], [-6, ac + 4], [6, ac + 4], [14, ac]]) {
        const s = sC + ds, q = cy.at(s, sg * (e(s) + a)), pl = new THREE.BoxGeometry(1.6, 0.6, 1.6); pl.translate(0, 0.3, 0); pl.rotateY(q[3]); pl.translate(q[0], q[1], q[2]); B.add(X.stone, pl);
        tree(B, cy, s, sg * (e(s) + a), 0.75, 0.6); statics.push({ x: q[0], z: q[2], r: 1.0, name: 'Planter' });
      }
      for (let i = 0; i < 4; i++) bench(B, cy, sa + 5 + i * 9.5, sg * (e(sa) + d1 - 1.2), sg > 0 ? Math.PI : 0);
      paths.push([sa + 3, sb - 3, 3, 5, false], [sa + 3, sb - 3, d1 - 3, d1 - 2, false]);
    }
  }
  yield 'lamps';
  // street lamps on the high street (towns and cities) and one per inner street
  const lamp = (sl, a, armTo) => {
    const a0 = cy.at(sl, D(sl, a)), b2 = cy.at(sl, D(sl, armTo));
    const pole = new THREE.BoxGeometry(0.16, 7.5, 0.16); pole.translate(a0[0], a0[1] + 3.75, a0[2]); B.add(m.plain, pole, [0.35, 0.37, 0.4]);
    const arm = new THREE.BoxGeometry(0.1, 0.1, Math.abs(armTo - a) + 0.1); arm.rotateY(a0[3] + Math.PI / 2); arm.translate((a0[0] + b2[0]) / 2, a0[1] + 7.5, (a0[2] + b2[2]) / 2); B.add(m.plain, arm, [0.35, 0.37, 0.4]);
    const hd = new THREE.BoxGeometry(0.3, 0.12, 0.6); hd.rotateY(a0[3]); hd.translate(b2[0], b2[1] + 7.42, b2[2]); B.add(cy.mats.lampHead, hd);
    // the light patch follows the ground (a flat plane would cut into a sloping street and show hard edges)
    { const sa = Math.sign(armTo) || 1, dc0 = D(sl, armTo), pos = [], uv = [], idx = [], n = 5;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        const ss = sl - 5 + 10 * i / (n - 1), dd = dc0 - 5 + 10 * j / (n - 1), q = cy.at(ss, dd);
        pos.push(q[0], q[1] + 0.15, q[2]); uv.push(j / (n - 1), i / (n - 1));
        if (i && j) { const v = i * n + j; idx.push(v - n - 1, v - 1, v - n, v - n, v - 1, v); }
      }
      const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); pg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); pg.setIndex(idx); pg.computeVertexNormals();
      B.add(X.pool, pg); }
    statics.push({ x: a0[0], z: a0[2], r: 0.25, name: 'Pole' });
  };
  if (!village && types[0] !== 'square') for (const ds of [USW + 6, USW + 27]) lamp(c0 + ds, 0.6, -2.2);
  for (let k = 0; k < N - 1; k++) { const a = UA0 + k * UROW + UDEP + 0.5; lamp(c0 + USW + 20, a, a + 2.5); }
  yield 'flush';
  Y.L.bush.forEach((l, i) => { for (const b of l) sprout(B, ['maki', 'zakkum', 'mavi', 'katir'][i], b[0], b[1], b[2], b[3] * 1.9, b[4], [0.9, 0.9, 0.9]); });
  const o = new THREE.Group(); B.flush(o); yield 'flushed';
  for (const _ of hand(cy, Y, o)) yield 'shipped';
  const cc = cy.at(c0 + UB / 2, sg * (e(c0) + lastFront / 2)); o.userData.c = [cc[0], cc[2]];
  grp.add(o);
  // parked cars along the streets between the rows
  for (let k = 0; k < N - 1; k++) for (let j = 0; j < 2; j++) {
    const q = seed + k * 7 + j * 3; if (hsh(q) < 0.35) continue;
    const sp = c0 + USW + 6 + j * 18 + hsh(q + 1) * 6, ap = UA0 + (k + 1) * UROW - 2.3, idx = Math.floor(hsh(q + 2) * 60) * 12 + [0, 2, 4, 6, 8, 10, 11][Math.floor(hsh(q + 3) * 7)];
    Promise.resolve(cy.make ? cy.make(idx) : null).then((ob) => {
      if (!ob || !grp.parent) return; ob.lights?.(false);
      const pg = new THREE.Group(); pg.userData.parked = true;
      const p = cy.at(sp, D(sp, ap)); pg.position.set(p[0], p[1], p[2]); pg.rotation.y = p[3] + (hsh(q + 4) < 0.5 ? 0 : Math.PI);
      pg.add(ob.root); ob.root.position.set(0, 0.02, 0); ob.root.rotation.set(0, 0, 0); pg.userData.c = [p[0], p[2]];
      grp.add(pg);
      for (const [off2, r] of ob.circles || [[1.2, 1.05], [-1.2, 1.05]]) statics.push({ x: p[0] + Math.sin(pg.rotation.y) * off2, z: p[2] + Math.cos(pg.rotation.y) * off2, r, name: 'Parked car' });
    });
  }
  // people: walking the pavements, the park, the square; they step aside for a car coming onto the pavement
  const crowd = cy.crowd; if (!crowd) return;
  const slots = grp.userData.crowd || (grp.userData.crowd = []), peds = [];
  const per = village ? 1 : 2;
  paths.forEach((pa, pi) => {
    const n = pa[4] ? per + 1 : per;
    for (let i = 0; i < n; i++) {
      const q = { id: -1, seed: seed * 3.1 + pi * 7 + i, pa, t: hsh(seed + pi + i * 1.7), dir: hsh(seed + i + pi) < 0.5 ? 1 : -1, v: 0.9 + hsh(seed + i * 2.3 + pi) * 0.6, lat: pa[2] + (pa[3] - pa[2]) * hsh(seed + i * 3.9 + pi), dodge: 0, wait: hsh(seed + i) * 3, ph: hsh(i + pi) * 6 };
      peds.push(q); slots.push(q);
    }
  });
  ticks.push((dt, me) => {
    const mx = me ? me.x : 0, mz = me ? me.z : 0;
    for (const q of peds) {
      const [s0, s1, , , main] = q.pa, len = Math.max(1, s1 - s0);
      if (q.wait > 0) q.wait -= dt;
      else { q.t += q.dir * q.v * dt / len; if (q.t > 1 || q.t < 0) { q.dir *= -1; q.t = Math.min(1, Math.max(0, q.t)); q.wait = 0.5 + hsh(q.v * 9 + q.id) * 4; } }
      const s = s0 + len * q.t, pp = cy.at(s, D(s, q.lat + q.dodge)), dx = pp[0] - mx, dz = pp[2] - mz, near = dx * dx + dz * dz;
      // a body is only held while someone is near enough to be seen
      if (near > 140 * 140) { if (q.id >= 0) { crowd.remove(q.id); q.id = -1; } continue; }
      if (q.id < 0 && (q.id = crowd.add(q.seed)) < 0) continue;
      const want = main && near < 16 && me && (me.speed || 0) > 1 ? UA0 - 0.3 - q.lat : 0;
      q.dodge += (want - q.dodge) * Math.min(1, dt * 6);
      const moving = q.wait <= 0; if (moving) q.ph += dt * q.v * 5.6;
      q.x = pp[0]; q.y = pp[1]; q.z = pp[2];
      crowd.pose(q.id, pp[0], pp[1] + 0.12, pp[2], pp[3] + (q.dir > 0 ? 0 : Math.PI), q.ph, moving ? 1 : 0);
    }
    drawClock();
  });
}
export function warm(cy) { mats(cy); extra(cy); houseMats(cy); }
