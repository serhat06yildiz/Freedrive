// Trees, bushes and tall grass. A crown is a dark core with a few dozen sprays of leaves around it, cut out of one shared
// picture of sixteen kinds of foliage (painted here when the game starts), so a tree close by has real leaves and still costs
// half the triangles of a lump that only looks like clay. Every kind of tree comes in a few shapes and in three degrees of
// detail; its shadow is thrown by loose flakes, which gives dappled shade.
import * as THREE from 'three';
import { detail } from './look.js';

const hash = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const CELL = { mese: 0, cinar: 1, zeytin: 2, kavak: 3, cam: 4, goknar: 5, servi: 6, maki: 7, zakkum: 8, diken: 9, palmiye: 10, kamis: 11, portakal: 12, ot: 13, katir: 14, kabuk: 15 };

// ---------------------------------------------------------------- the picture
function paint() {
  const S = 256, W = S * 4, c = document.createElement('canvas'); c.width = c.height = W; const g = c.getContext('2d', { willReadFrequently: true }); let q = 90210; const R = () => { q = (q + 0x6D2B79F5) | 0; let t = Math.imul(q ^ (q >>> 15), 1 | q); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const rgb = (h, s, l) => `hsl(${h},${s}%,${l}%)`;
  // one leaf: a pointed oval with a lighter rib and a shaded half
  const leaf = (x, y, a, l, w, h, s, b, rib = 0.12) => { g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = rgb(h, s, b); g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(l * 0.45, -w, l, 0); g.quadraticCurveTo(l * 0.45, w, 0, 0); g.fill(); g.fillStyle = rgb(h, s, b * 0.78); g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(l * 0.45, w, l, 0); g.closePath(); g.fill(); if (rib && l > 9) { g.strokeStyle = rgb(h - 6, s * 0.8, Math.min(90, b * 1.35)); g.lineWidth = Math.max(0.7, w * rib); g.beginPath(); g.moveTo(0, 0); g.lineTo(l * 0.92, 0); g.stroke(); } g.restore(); };
  const cell = (k, f) => { const x = (k % 4) * S, y = (k >> 2) * S; g.save(); g.beginPath(); g.rect(x + 2, y + 2, S - 4, S - 4); g.clip(); g.translate(x + S / 2, y + S / 2); f(); g.restore(); };
  const twig = (x0, y0, x1, y1, w) => { g.strokeStyle = '#4a3a28'; g.lineWidth = w; g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo((x0 + x1) / 2 + (R() - 0.5) * 20, (y0 + y1) / 2, x1, y1); g.stroke(); };
  // a spray: twigs from the middle, leaves from the dark inside to the light outside
  const spray = (n, len, wid, H, Sat, L, out = 0.95, twigs = 7) => () => {
    for (let i = 0; i < twigs; i++) { const a = i / twigs * 6.283 + R(), r = 60 + R() * 45; twig(0, 0, Math.cos(a) * r, Math.sin(a) * r, 3); }
    for (let i = 0; i < n; i++) { const t = i / n, a = R() * 6.283, lob = 0.78 + 0.22 * Math.sin(a * 5 + 1.3), r = Math.sqrt(R()) * 108 * lob, x = Math.cos(a) * r, y = Math.sin(a) * r, l = len * (0.7 + 0.6 * R()); if (r + l * 0.6 > 122) continue; leaf(x, y, a + (R() - 0.5) * 2.2, l, wid * (0.8 + 0.4 * R()), H + (R() - 0.5) * 16, Sat * (0.85 + 0.3 * R()), L * (0.5 + 0.62 * t) * (0.86 + 0.28 * R()) * out); }
  };
  cell(0, spray(330, 24, 9, 88, 38, 30)); cell(1, spray(150, 42, 20, 84, 42, 33)); cell(2, spray(420, 25, 4.2, 82, 16, 43)); cell(3, spray(380, 17, 9, 76, 40, 35));
  cell(12, () => { spray(280, 28, 9, 104, 44, 26)(); for (let i = 0; i < 11; i++) { const a = R() * 6.283, r = 25 + R() * 75, x = Math.cos(a) * r, y = Math.sin(a) * r, k = g.createRadialGradient(x - 2, y - 2, 1, x, y, 7.5); k.addColorStop(0, '#ffc45a'); k.addColorStop(0.6, '#ef8a1c'); k.addColorStop(1, '#a8500c'); g.fillStyle = k; g.beginPath(); g.arc(x, y, 6.5, 0, 7); g.fill(); } });
  // pine: tufts of long needles; fir: flat combs; cypress: tight upright scales
  cell(4, () => { for (let i = 0; i < 9; i++) { const a = R() * 6.283; twig(0, 0, Math.cos(a) * 80, Math.sin(a) * 80, 4); } for (let i = 0; i < 46; i++) { const t = i / 46, a = R() * 6.283, r = Math.sqrt(R()) * 84, x = Math.cos(a) * r, y = Math.sin(a) * r; for (let k = 0; k < 26; k++) { const b = a + (R() - 0.5) * 3.4, l = 24 + R() * 18; g.strokeStyle = rgb(88 + R() * 14, 34, (13 + 21 * t) * (0.8 + 0.4 * R())); g.lineWidth = 1.7; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(b) * l * 0.5, y + Math.sin(b) * l * 0.5 - 3, x + Math.cos(b) * l, y + Math.sin(b) * l); g.stroke(); } } });
  cell(5, () => { for (let i = 0; i < 24; i++) { const t = i / 24, a = (i % 2 ? 1 : -1) * (0.15 + 1.5 * R()) + (R() < 0.5 ? 0 : Math.PI), L = 60 + R() * 55, x0 = (R() - 0.5) * 50, y0 = (R() - 0.5) * 50, dx = Math.cos(a), dy = Math.sin(a); twig(x0, y0, x0 + dx * L, y0 + dy * L, 3); for (let k = 4; k < L; k += 3.4) for (const s of [-1, 1]) { const l = 17 * (1 - k / L * 0.5), b = a + s * 1.05; g.strokeStyle = rgb(118 + R() * 18, 30, (12 + 15 * t + 8 * k / L) * (0.85 + 0.3 * R())); g.lineWidth = 1.5; const x = x0 + dx * k, y = y0 + dy * k; if (Math.hypot(x + Math.cos(b) * l, y + Math.sin(b) * l) > 124) continue; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(b) * l, y + Math.sin(b) * l); g.stroke(); } } });
  cell(6, () => { for (let i = 0; i < 420; i++) { const t = i / 420, x = (R() + R() - 1) * 108, y = (R() - 0.5) * 226, l = 20 + R() * 22; if (Math.abs(x) > 100 * (0.75 + 0.25 * Math.sin(y * 0.06))) continue; leaf(x, y + l / 2, -Math.PI / 2 + (R() - 0.5) * 0.7, l, 5.5, 108 + R() * 16, 30, (11 + 17 * t) * (0.85 + 0.3 * R()), 0); } });
  // macchia: small hard leaves; oleander: slender leaves and pink flowers; thorn cushions of the plateau; broom in flower
  cell(7, spray(640, 13, 5.5, 86, 32, 29, 1, 5));
  cell(8, () => { spray(230, 34, 5.5, 98, 34, 30)(); for (let i = 0; i < 26; i++) { const a = R() * 6.283, r = 25 + R() * 80, x = Math.cos(a) * r, y = Math.sin(a) * r, h = 335 + R() * 14; for (let k = 0; k < 5; k++) { const b = k * 1.257 + a; g.fillStyle = rgb(h, 70, 62 + R() * 16); g.beginPath(); g.ellipse(x + Math.cos(b) * 5, y + Math.sin(b) * 5, 5, 3.6, b, 0, 7); g.fill(); } g.fillStyle = '#ffe9c8'; g.beginPath(); g.arc(x, y, 1.8, 0, 7); g.fill(); } });
  cell(9, () => { for (let i = 0; i < 330; i++) { const t = i / 330, a = R() * 6.283, r = R() * 60, l = 26 + R() * 34; g.strokeStyle = rgb(48 + R() * 26, 26, (24 + 30 * t) * (0.8 + 0.4 * R())); g.lineWidth = 1.3 + R(); const x = Math.cos(a) * r, y = Math.sin(a) * r; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a + (R() - 0.5)) * l, y + Math.sin(a + (R() - 0.5)) * l); g.stroke(); } });
  cell(14, () => { for (let i = 0; i < 200; i++) { const a = -Math.PI / 2 + (R() - 0.5) * 2.4, l = 50 + R() * 70; g.strokeStyle = rgb(94, 34, 20 + R() * 16); g.lineWidth = 2; g.beginPath(); g.moveTo((R() - 0.5) * 60, 60 + R() * 40); g.lineTo(Math.cos(a) * l + (R() - 0.5) * 40, 40 + Math.sin(a) * l); g.stroke(); } for (let i = 0; i < 170; i++) { const a = R() * 6.283, r = Math.sqrt(R()) * 98; g.fillStyle = rgb(50 + R() * 6, 88, 48 + R() * 14); g.beginPath(); g.ellipse(Math.cos(a) * r, Math.sin(a) * r - 8, 5.5, 3.4, R() * 3, 0, 7); g.fill(); } });
  cell(10, () => { g.strokeStyle = '#8a8a4a'; g.lineWidth = 5; g.beginPath(); g.moveTo(-122, 0); g.lineTo(120, 0); g.stroke(); for (let i = 0; i < 74; i++) { const t = i / 74, x = -112 + t * 226, l = 62 * Math.sin(Math.PI * Math.min(1, 0.16 + t * 0.9)) ** 0.7; for (const s of [-1, 1]) leaf(x, 0, s * (1.15 - 0.5 * t), l * (0.9 + 0.2 * R()), 4, 80 + R() * 14, 34, 25 + 14 * R(), 0); } });
  // blades rise from a narrow foot and lean outwards, the outer ones shorter
  const blades = (n, H, Sat, L, tall, head, root, fan) => () => { for (let i = 0; i < n; i++) { const t = i / n, e = (R() + R() - 1) * 1.25, x = e * root, l = tall * (0.5 + 0.5 * R()) * (1 - 0.42 * Math.min(1, e * e)), b = Math.max(-122 - x, Math.min(122 - x, e * fan + (R() - 0.5) * 50)), w = 2.4 + R() * 2.2; g.fillStyle = rgb(H + (R() - 0.5) * 22, Sat, L * (0.55 + 0.55 * t) * (0.85 + 0.3 * R())); g.beginPath(); g.moveTo(x - w, 126); g.quadraticCurveTo(x - w * 0.6 + b * 0.2, 126 - l * 0.6, x + b, 126 - l); g.quadraticCurveTo(x + w * 0.8 + b * 0.25, 126 - l * 0.55, x + w, 126); g.fill(); if (head && R() < 0.5) { g.fillStyle = head; g.beginPath(); g.ellipse(x + b, 126 - l, 3.2, 11, b * 0.006, 0, 7); g.fill(); } } };
  cell(11, blades(96, 76, 34, 40, 238, '#8a6a42', 62, 40)); cell(13, blades(84, 68, 34, 37, 225, null, 44, 74));
  cell(15, () => { g.fillStyle = '#6a5a48'; g.fillRect(-128, -128, 256, 256); for (let i = 0; i < 700; i++) { const x = (R() - 0.5) * 256, y = (R() - 0.5) * 256, l = 14 + R() * 40; g.strokeStyle = R() < 0.6 ? `rgba(40,30,22,${0.2 + R() * 0.4})` : `rgba(168,150,126,${0.12 + R() * 0.25})`; g.lineWidth = 1 + R() * 3; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + (R() - 0.5) * 12, y + l / 2, x + (R() - 0.5) * 8, y + l); g.stroke(); } });
  // where nothing is painted the colour of the leaves goes on unseen, or their edges would turn black
  const im = g.getImageData(0, 0, W, W), d = im.data; for (let k = 0; k < 16; k++) { const x0 = (k % 4) * S, y0 = (k >> 2) * S; let r = 0, e = 0, b = 0, n = 0; for (let y = y0; y < y0 + S; y += 3) for (let x = x0; x < x0 + S; x += 3) { const i = (y * W + x) * 4; if (d[i + 3] > 200) { r += d[i]; e += d[i + 1]; b += d[i + 2]; n++; } } r /= n; e /= n; b /= n; for (let y = y0; y < y0 + S; y++) for (let x = x0; x < x0 + S; x++) { const i = (y * W + x) * 4, a = d[i + 3]; if (a < 160) { const f = a / 160; d[i] = r + (d[i] - r) * f; d[i + 1] = e + (d[i + 1] - e) * f; d[i + 2] = b + (d[i + 2] - b) * f; } } }
  const t = new THREE.DataTexture(new Uint8Array(d.buffer), W, W, THREE.RGBAFormat); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}

let M = null;
export function floraMat() {
  if (M) return M; M = new THREE.MeshLambertMaterial({ map: paint(), vertexColors: true, side: THREE.DoubleSide, alphaTest: 0.45 }); M.alphaToCoverage = true;
  detail(M, { sway: 1, wet: 0.25, snow: 0.5, macro: 0.16, macroScale: 1 / 14, fine: 0.1, fineScale: 1 / 0.9 });
  const prev = M.onBeforeCompile, key = M.customProgramCacheKey();
  M.onBeforeCompile = (sh, r) => {
    prev.call(M, sh, r);
    // a leaf seen from behind is lit like its crown, not from inside; far away the gaps between leaves must not eat the tree
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', 'float faceDirection = 1.; vec3 normal = normalize(vNormal), nonPerturbedNormal = normal;')
      .replace('#include <alphatest_fragment>', '{ vec2 q = fwidth(vMapUv) * 1024.; diffuseColor.a *= 1. + .3 * max(0., .5 * log2(max(1., dot(q, q)))); }\n#include <alphatest_fragment>')
      .replace('#include <lights_fragment_begin>', `#include <lights_fragment_begin>
  #if NUM_DIR_LIGHTS > 0
  { float th = max(0., dot(normalize(-vViewPosition), directionalLights[0].direction)); reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.25, 1.2, .5) * directionalLights[0].color * (pow(th, 4.) * .10 + .035); }      // sun shining through the leaves
  #endif`);
  };
  M.customProgramCacheKey = () => key + '|flora'; return M;
}

// ---------------------------------------------------------------- building
const geo = () => ({ p: [], n: [], u: [], c: [] });
function done(o) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(o.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(o.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(o.u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(o.c, 3)); g.userData.shared = true; return g; }
const UV = (k, u, v) => [(k % 4 + 0.012 + 0.976 * u) / 4, ((k >> 2) + 0.012 + 0.976 * v) / 4];
// a card with its middle at (x, y, z), spanned by two directions; nx.. is the way the crown faces there
function card(o, k, x, y, z, a, b, n, shade, tint, flip) {
  const V = [[-1, -1], [1, -1], [1, 1], [-1, 1]], f = flip ? 1 : 0; for (const i of [0, 1, 2, 0, 2, 3]) { const [s, t] = V[i]; o.p.push(x + a[0] * s + b[0] * t, y + a[1] * s + b[1] * t, z + a[2] * s + b[2] * t); o.n.push(n[0], n[1], n[2]); o.u.push(...UV(k, f ? (1 - s) / 2 : (1 + s) / 2, (1 - t) / 2)); const q = shade * (1 + 0.16 * t); o.c.push(tint[0] * q, tint[1] * q, tint[2] * q); }
}
const norm = (v) => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
function trunk(o, pts, r0, r1, seg, tint = [1, 1, 1]) {      // a bent tube through some points
  for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1], ra = r0 + (r1 - r0) * i / (pts.length - 1), rb = r0 + (r1 - r0) * (i + 1) / (pts.length - 1); for (let s = 0; s < seg; s++) { const t0 = s / seg * 6.283, t1 = (s + 1) / seg * 6.283, P = [[a, ra, t0, 0, 0], [b, rb, t0, 0, 1], [b, rb, t1, 1, 1], [a, ra, t0, 0, 0], [b, rb, t1, 1, 1], [a, ra, t1, 1, 0]]; for (const [c, r, t, u, v] of P) { o.p.push(c[0] + Math.cos(t) * r, c[1], c[2] + Math.sin(t) * r); o.n.push(Math.cos(t), 0.2, Math.sin(t)); o.u.push(...UV(15, 0.1 + 0.4 * u + 0.4 * (s % 2), 0.1 + 0.8 * v)); const q = 0.75 + 0.25 * (i + v) / (pts.length - 1); o.c.push(tint[0] * q, tint[1] * q, tint[2] * q); } } }
}
// the dark inside of a crown: a lumpy solid painted with the densest spot of the leaves
function core(o, k, b, det, shade, tint, seed) {
  const g = new THREE.IcosahedronGeometry(1, det), P = g.attributes.position; for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i), j = 0.84 + 0.3 * hash(Math.round(x * 30) * 1.7 + Math.round(y * 30) * 2.9 + Math.round(z * 30) * 4.3 + seed), l = Math.hypot(x, y, z); o.p.push(b[0] + x * b[3] * j, b[1] + y * b[4] * j, b[2] + z * b[5] * j); o.n.push(x / l, y / l * 0.8 + 0.25, z / l); o.u.push(...UV(k, 0.5 + 0.3 * x + 0.12 * z, 0.5 + 0.3 * y + 0.12 * z)); const q = shade * (0.7 + 0.3 * ss(-1, 0.8, y)); o.c.push(tint[0] * q, tint[1] * q, tint[2] * q); }
}
// blobs: [x, y, z, rx, ry, rz]; n sprays of leaves over all of them, up is how much they lie flat
function crown(o, S, n, size, det, seed) {
  const B = S.blobs, area = B.map((b) => b[3] * b[4] + b[4] * b[5]), sum = area.reduce((a, b) => a + b, 0), y0 = Math.min(...B.map((b) => b[1] - b[4])), y1 = Math.max(...B.map((b) => b[1] + b[4])), t = S.tint || [1, 1, 1];
  if (det >= 0) for (const [i, b] of B.entries()) core(o, S.kc ?? S.k, [b[0], b[1], b[2], b[3] * (S.core ?? 0.72), b[4] * (S.core ?? 0.72), b[5] * (S.core ?? 0.72)], det, 0.62, t, seed + i);
  let e = 0; for (let i = 0; i < n; i++) {
    let r = (i + 0.5) / n * sum, j = 0; while (j < B.length - 1 && r > area[j]) r -= area[j++]; const b = B[j], q = seed + i * 3.77; e += 2.39996; const h = 1 - 2 * hash(q), w = Math.sqrt(1 - h * h), d = [Math.cos(e) * w, h, Math.sin(e) * w], f = 0.74 + 0.26 * hash(q + 0.3), x = b[0] + d[0] * b[3] * f, y = b[1] + d[1] * b[4] * f, z = b[2] + d[2] * b[5] * f;
    const face = norm([d[0] + (hash(q + 1) - 0.5) * 1.5, d[1] * 0.8 + (hash(q + 2) - 0.5) * 1.3 + (S.flat || 0), d[2] + (hash(q + 3) - 0.5) * 1.5]); let a = norm(cross(face, S.upright ? [face[2], 0.05, -face[0]] : [hash(q + 4) - 0.5, 0.2, hash(q + 5) - 0.5])); let c = cross(face, a); if (S.upright) { c = norm([face[0] * 0.15, 1, face[2] * 0.15]); a = norm(cross(c, [face[0], 0, face[2]])); }
    const s = size * (0.78 + 0.44 * hash(q + 6)), sh = (0.72 + 0.28 * ss(y0, y1, y)) * (0.84 + 0.26 * hash(q + 7)) * (0.8 + 0.2 * f), k = S.k2 !== undefined && hash(q + 8) < 0.4 ? S.k2 : S.k;
    card(o, k, x, y, z, [a[0] * s, a[1] * s, a[2] * s], [c[0] * s * (S.tall || 1), c[1] * s * (S.tall || 1), c[2] * s * (S.tall || 1)], norm([d[0], d[1] * 0.8 + 0.35, d[2]]), sh, t, hash(q + 9) < 0.5);
  }
}
// ---------------------------------------------------------------- the kinds
const J = (q, a) => (hash(q) - 0.5) * 2 * a;
const KIND = {
  // red pine of the south: a bare, leaning trunk under loose, rounded tufts
  kizilcam: (v) => { const l = J(v, 0.7), m = J(v + 1, 0.5), B = [[l, 6.9, m, 1.5, 1.0, 1.5]]; for (let i = 0; i < 4; i++) { const a = i * 1.7 + v * 2.1, r = 1.15 + 0.5 * hash(v + i), y = 4.3 + i * 0.55 + J(v * 3 + i, 0.3); B.push([l * y / 7 + Math.cos(a) * r, y, m * y / 7 + Math.sin(a) * r, 1.15, 0.72, 1.15]); } return { k: 4, blobs: B, core: 0.62, n: 44, size: 0.78, flat: 0.5, trunk: [[0, -0.4, 0], [l * 0.35, 2.4, m * 0.35], [l * 0.7, 4.6, m * 0.7], [l, 6.6, m]], r0: 0.23, r1: 0.09, bark: [1.15, 0.82, 0.66] }; },
  // black pine of the plateau's edge: darker, fuller, tiers down to the ground when young, flat-topped when old
  karacam: (v) => { const B = [], H = 7.6; for (let i = 0; i < 5; i++) { const t = i / 4, r = (v % 2 ? 1.75 - 0.95 * t : 1.3 + 0.35 * Math.sin(t * 3)), y = (v % 2 ? 2.1 : 3.4) + t * (v % 2 ? 4.6 : 3.4); B.push([J(v + i, 0.25), y, J(v + i + 9, 0.25), r, 0.95, r]); } return { k: 4, blobs: B, core: 0.66, n: 46, size: 0.82, flat: 0.35, tint: [0.74, 0.84, 0.82], trunk: [[0, -0.4, 0], [J(v, 0.12), H * 0.5, 0], [0, H * 0.86, 0]], r0: 0.22, r1: 0.07 }; },
  // fir and spruce of the wet north: a spire
  goknar: (v) => { const B = []; for (let i = 0; i < 6; i++) { const t = i / 5, r = 1.72 * (1 - t) ** 0.85 + 0.22; B.push([0, 1.5 + t * 7.2, 0, r, 0.85, r]); } return { k: 5, blobs: B, core: 0.7, n: 48, size: 0.82, flat: -0.25, tint: v % 2 ? [0.9, 1, 1] : [1, 1.04, 0.92], trunk: [[0, -0.4, 0], [0, 4, 0], [0, 8.6, 0]], r0: 0.2, r1: 0.05 }; },
  mese: (v) => { const B = [[J(v, 0.3), 4.0, J(v + 2, 0.3), 1.5, 1.2, 1.5]]; for (let i = 0; i < 4; i++) { const a = i * 1.6 + v * 1.3; B.push([Math.cos(a) * 1.25, 3.0 + J(v + i * 3, 0.45), Math.sin(a) * 1.25, 1.1, 0.88, 1.1]); } return { k: 0, blobs: B, core: 0.74, n: 46, size: 0.74, trunk: [[0, -0.4, 0], [J(v, 0.15), 1.4, J(v + 1, 0.15)], [0, 3.2, 0]], r0: 0.28, r1: 0.14 }; },
  cinar: (v) => { const B = [[0, 5.4, 0, 1.8, 1.5, 1.8]]; for (let i = 0; i < 5; i++) { const a = i * 1.3 + v; B.push([Math.cos(a) * 1.7, 3.9 + J(v + i * 2, 0.6), Math.sin(a) * 1.7, 1.35, 1.1, 1.35]); } return { k: 1, blobs: B, core: 0.74, n: 48, size: 0.98, trunk: [[0, -0.4, 0], [J(v, 0.12), 2.1, J(v + 1, 0.12)], [0, 4.4, 0]], r0: 0.34, r1: 0.16, bark: [1.35, 1.32, 1.2] }; },
  // olive: a low, open, silvery crown on a twisted stem
  zeytin: (v) => { const B = []; for (let i = 0; i < 4; i++) { const a = i * 1.62 + v * 1.9, r = i ? 0.95 : 0.1; B.push([Math.cos(a) * r, 2.35 + (i ? J(v + i, 0.3) : 0.55), Math.sin(a) * r, 1.02, 0.78, 1.02]); } return { k: 2, blobs: B, core: 0.6, n: 40, size: 0.66, trunk: [[0, -0.3, 0], [J(v, 0.3), 0.8, J(v + 1, 0.3)], [J(v + 2, 0.2), 1.9, J(v + 3, 0.2)]], r0: 0.27, r1: 0.12, bark: [1.05, 1.02, 0.95] }; },
  portakal: (v) => ({ k: 12, blobs: [[0, 1.9, 0, 1.25, 1.15, 1.25], [J(v, 0.4), 2.5, J(v + 1, 0.4), 0.95, 0.75, 0.95]], core: 0.78, n: 32, size: 0.66, trunk: [[0, -0.3, 0], [0, 1.2, 0]], r0: 0.14, r1: 0.1 }),
  // wild pear, almond: small, ragged, lonely trees of the steppe
  ahlat: (v) => { const B = [[J(v, 0.4), 3.0, J(v + 1, 0.4), 1.1, 0.85, 1.1], [0.8, 2.4, 0.2, 0.85, 0.62, 0.85], [-0.7, 2.5, -0.4, 0.8, 0.6, 0.8]]; return { k: 3, blobs: B, core: 0.6, n: 34, size: 0.62, tint: v % 2 ? [1.06, 0.96, 0.8] : [0.9, 0.96, 0.86], trunk: [[0, -0.3, 0], [J(v + 4, 0.3), 1.1, J(v + 5, 0.3)], [0, 2.4, 0]], r0: 0.18, r1: 0.09 }; },
  sogut: (v) => { const B = [[0, 4.2, 0, 1.5, 1.2, 1.5]]; for (let i = 0; i < 5; i++) { const a = i * 1.26 + v; B.push([Math.cos(a) * 1.5, 2.8, Math.sin(a) * 1.5, 0.9, 1.4, 0.9]); } return { k: 2, blobs: B, core: 0.55, n: 48, size: 0.8, upright: 1, tall: 1.5, tint: [0.92, 1.1, 0.72], trunk: [[0, -0.4, 0], [0.15, 1.8, 0], [0, 3.8, 0]], r0: 0.32, r1: 0.14 }; },
  kavak: (v) => { const B = []; for (let i = 0; i < 5; i++) { const t = i / 4, r = 0.95 * Math.sin(Math.PI * (0.2 + 0.72 * t)) + 0.12; B.push([J(v + i, 0.12), 2.6 + t * 8.2, J(v + i + 5, 0.12), r, 1.35, r]); } return { k: 3, blobs: B, core: 0.68, n: 46, size: 0.72, upright: 1, tall: 1.25, trunk: [[0, -0.4, 0], [0, 5, 0], [0, 10.6, 0]], r0: 0.2, r1: 0.05, bark: [1.5, 1.48, 1.4] }; },
  // spruce and beech of the German uplands, as tall as they stand there: bare stems, crowns that touch
  ladin: (v) => { const B = [], y0 = v ? 2.2 : 5; for (let i = 0; i < 9; i++) { const t = i / 8, r = (v ? 3.5 : 3.0) * (1 - t) ** 0.82 + 0.24; B.push([J(v + i, 0.12), y0 + t * (23 - y0), J(v + i + 4, 0.12), r, 1.75, r]); } return { k: 5, blobs: B, core: 0.62, n: 150, size: 1.36, flat: -0.3, tint: v ? [0.84, 0.94, 0.9] : [0.92, 0.97, 0.88], trunk: [[0, -0.6, 0], [J(v, 0.1), 9, 0], [0, 23, 0]], r0: 0.27, r1: 0.04, bark: [0.86, 0.8, 0.78] }; },
  kayin: (v) => { const B = [[J(v, 0.5), 18.8, J(v + 1, 0.5), 3.5, 4, 3.5]]; for (let i = 0; i < 6; i++) { const a = i * 1.18 + v * 1.7, r = 2.5 + 0.9 * hash(v * 3 + i); B.push([Math.cos(a) * r, (v === 2 ? 7 : 12.5) + 4.4 * hash(v + i * 2), Math.sin(a) * r, 2.5, 2.8, 2.5]); } return { k: 0, blobs: B, core: 0.66, n: 176, size: 1.42, tint: [[1, 1.02, 0.78], [0.9, 0.98, 0.74], [1.1, 1.06, 0.8]][v], trunk: [[0, -0.6, 0], [J(v, 0.3), 6, J(v + 2, 0.3)], [0, 13, 0], [J(v + 1, 0.4), 19, 0]], r0: 0.31, r1: 0.1, bark: [1.18, 1.22, 1.2] }; },
  servi: (v) => { const B = [], H = v % 2 ? 7.8 : 6.6; for (let i = 0; i < 5; i++) { const t = i / 4, r = 0.72 * Math.pow(Math.sin(Math.PI * (0.18 + 0.74 * t)), 0.8); B.push([0, 1.0 + t * (H - 1.4), 0, r, H * 0.16, r]); } return { k: 6, blobs: B, core: 0.8, n: 34, size: 0.56, upright: 1, tall: 1.9, trunk: [[0, -0.3, 0], [0, 1.4, 0]], r0: 0.16, r1: 0.12 }; },
};
const BUSH = { maki: { k: 7, n: 27 }, mavi: { k: 7, n: 25, tint: [0.86, 1.0, 1.06] }, katir: { k: 14, n: 22, k2: 7 }, zakkum: { k: 8, n: 28, high: 1.35 }, diken: { k: 9, n: 20, low: 0.7 }, kocayemis: { k: 0, n: 28, tint: [0.92, 0.94, 0.8] } };

// out: { g: geometry }; v picks one of the shapes
const LIB = new Map();
export function plant(kind, v = 0) {
  const key = kind + v; let r = LIB.get(key); if (r) return r;
  if (kind === 'palmiye') r = palm(v); else if (BUSH[kind]) r = bush(BUSH[kind], v); else if (kind === 'kamis' || kind === 'ot') r = tuft(kind, v);
  else {
    const S = KIND[kind](v), seed = v * 31.7 + S.k * 7, a = geo(); if (S.trunk) trunk(a, S.trunk, S.r0, S.r1, 5, S.bark); crown(a, S, S.n, S.size, 0, seed); r = { g: done(a) };
  }
  LIB.set(key, r); return r;
}
function bush(K, v) {
  const h = (K.high || 1) * (K.low || 1), B = v === 3 ? [[0, 0.34 * h, 0, 0.82, 0.52 * h, 0.82]] : [[0, 0.42 * h, 0, 0.8, 0.6 * h, 0.8], [0.6 * Math.cos(v * 2.2), 0.28 * h, 0.6 * Math.sin(v * 2.2), 0.62, 0.45 * h, 0.62], [-0.55 * Math.cos(v * 1.7 + 1), 0.3 * h, -0.5 * Math.sin(v * 1.7 + 1), 0.58, 0.42 * h, 0.58]].slice(0, v === 2 ? 2 : 3);
  const S = { k: K.k, k2: K.k2, kc: K.k === 14 || K.k === 8 ? 7 : K.k, blobs: B, core: 0.66, tint: K.tint }, s = v * 17.3 + K.k, a = geo(); crown(a, S, K.n, 0.34 * Math.sqrt(h), 0, s); return { g: done(a) };
}
// tall grass and reeds: a few upright cards through one another
function tuft(kind, v) {
  const k = CELL[kind], h = kind === 'kamis' ? 1.5 : 0.52, w = kind === 'kamis' ? 0.95 : 0.55, mk = (n) => { const o = geo(); for (let i = 0; i < n; i++) { const a = i / n * Math.PI + v, r = J(v + i, 0.2); card(o, k, Math.sin(a) * r, h * 0.94, -Math.cos(a) * r, [Math.cos(a) * w, 0, Math.sin(a) * w], [Math.sin(a) * 0.12 * h, h, -Math.cos(a) * 0.12 * h], [0, 1, 0], 0.95, [1, 1, 1], i % 2); } return done(o); };
  return { g: mk(3) };
}
function palm(v) {
  const H = 5.2 + v * 1.1, a = geo(), l = J(v, 0.5), T = [[0, -0.3, 0], [l * 0.3, H * 0.5, 0], [l, H, 0]]; trunk(a, T, 0.24, 0.17, 6, [1.1, 1.0, 0.85]);
  const fr = (o, n, seg) => { for (let i = 0; i < n; i++) { const e = i * 2.39996, up = 0.95 - 1.25 * (i / n), L = 2.5, dx = Math.cos(e), dz = Math.sin(e), pt = (t) => [l + dx * L * t * (0.9 + 0.1 * up), H + 0.1 + L * (up * t - (0.55 + 0.25 * (1 - up)) * t * t), dz * L * t * (0.9 + 0.1 * up)], sx = -dz * 0.62, sz = dx * 0.62; for (let s = 0; s < seg; s++) { const p = pt(s / seg), q = pt((s + 1) / seg), V = [[p, -1, s], [q, -1, s + 1], [q, 1, s + 1], [p, -1, s], [q, 1, s + 1], [p, 1, s]]; for (const [m, e2, t] of V) { o.p.push(m[0] + sx * e2, m[1] - 0.16 * Math.abs(e2), m[2] + sz * e2); o.n.push(dx * 0.3, 0.9, dz * 0.3); o.u.push(...UV(10, 0.02 + 0.96 * t / seg, (1 + e2) / 2)); const c = (0.6 + 0.4 * (t / seg)) * (0.75 + 0.3 * (1 - i / n)); o.c.push(c, c, c); } } } };
  fr(a, 17, 3); return { g: done(a) };
}

// ---------------------------------------------------------------- far away
// From some way off a tree is a picture of itself on two crossed cards: four triangles. The pictures are taken here, once.
const SHOTS = [['kizilcam', 0], ['kizilcam', 1], ['karacam', 0], ['karacam', 1], ['goknar', 0], ['goknar', 1], ['servi', 0], ['servi', 1], ['kavak', 0], ['kavak', 1], ['mese', 0], ['mese', 1], ['mese', 2], ['cinar', 0], ['cinar', 1], ['zeytin', 0], ['zeytin', 1], ['zeytin', 2], ['portakal', 0], ['ahlat', 0], ['ahlat', 1], ['sogut', 0], ['palmiye', 0], ['palmiye', 1], ['maki', 0], ['katir', 0], ['zakkum', 0], ['diken', 0], ['kocayemis', 1], ['kamis', 0], ['mavi', 1], ['ot', 0]];
const BUSHES = 24;          // from this one on they are low things: kept in full only close by, gone sooner
// how tall and how wide a plant is as it was made
export const sizeOf = (id) => box(plant(...SHOTS[id]));
export const ID = {}; SHOTS.forEach(([k, v], i) => { (ID[k] ??= []).push(i); });
let FM = null, shoot = null; const uLod = { value: new THREE.Vector4(0, 0, 60, 26) };
export function floraFar() { return FM; }
export function bakeFar(R) {
  if (FM) return FM; const N = 1024, rt = new THREE.WebGLRenderTarget(N, N, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, samples: 4, colorSpace: THREE.SRGBColorSpace, anisotropy: 2 }), near = floraMat();
  FM = new THREE.MeshLambertMaterial({ map: rt.texture, vertexColors: true, side: THREE.DoubleSide, alphaTest: 0.45 }); FM.alphaToCoverage = true; FM.userData = { ...near.userData };
  FM.onBeforeCompile = (sh, r) => {
    near.onBeforeCompile.call(FM, sh, r); sh.uniforms.uLod = uLod; sh.fragmentShader = sh.fragmentShader.replace('1. + .3 * max', '1. + .16 * max');      // more than that and small ones turn into squares
    // which picture it is travels with the colour of each plant; the ones close to the car are left out here, they stand there in full
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform vec4 uLod;')
      .replace('#include <uv_vertex>', 'float sI = 0.;\n#ifdef USE_INSTANCING_COLOR\n sI = floor(instanceColor.r * .5);\n#endif\n vMapUv = vec2((mod(sI, 8.) * 128. + 2. + 124. * uv.x) / 1024., (floor(sI / 8.) * 256. + 2. + 252. * uv.y) / 1024.);')
      .replace('#include <color_vertex>', 'vColor = vec3(1.) * color;\n#ifdef USE_INSTANCING_COLOR\n vColor *= vec3(instanceColor.r - sI * 2., instanceColor.gb);\n#endif')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
  #ifdef USE_INSTANCING
  { vec2 o = (modelMatrix * vec4(instanceMatrix[3].xyz, 1.)).xz; float b = step(${(BUSHES - 0.5).toFixed(1)}, sI); transformed.y -= b * .1; transformed *= step(mix(uLod.z, uLod.w, b), distance(o, uLod.xy)) * (1. - b * smoothstep(300., 380., distance(o, cameraPosition.xz))); }
  #endif`);
  };
  FM.customProgramCacheKey = () => near.customProgramCacheKey() + 'far';
  const bm = new THREE.MeshBasicMaterial({ map: near.map, vertexColors: true, side: THREE.DoubleSide, alphaTest: 0.4, toneMapped: false });
  shoot = () => {
    // all of them in one go, each drawn into its own field of the sheet
    const sc = new THREE.Scene(), gl = R.getContext(), old = R.getRenderTarget(), au = R.autoClear, cc = R.getClearColor(new THREE.Color()), ca = R.getClearAlpha(), cam = new THREE.OrthographicCamera(-1, 1, 1, 0, -20, 20); R.autoClear = true; R.setClearColor(new THREE.Color(0.075, 0.1, 0.035), 0);
    SHOTS.forEach(([k, v], i) => { const p = plant(k, v), b = box(p), m = new THREE.Mesh(p.g, bm); m.scale.set(1 / b[0], 1 / b[1], 1); m.frustumCulled = false; m.onBeforeRender = () => gl.viewport((i % 8) * 128 + 2, (i >> 3) * 256 + 2, 124, 252); sc.add(m); });
    R.setRenderTarget(rt); R.render(sc, cam); gl.viewport(0, 0, N, N);
    R.setRenderTarget(old); R.autoClear = au; R.setClearColor(cc, ca);
  };
  shoot(); return FM;
}
export const reshoot = () => shoot && shoot();
// The sheet of pictures is full. In the Eifel (ring.js) nobody misses olives and palms: spruce and beech take their places there, and give them back.
const GUEST = { 15: ['kayin', 0], 16: ['kayin', 1], 17: ['kayin', 2], 22: ['ladin', 0], 23: ['ladin', 1] }, HOME = {}; let guests = false; export const EIFEL = { broad: [15, 16, 17], spruce: [22, 23] };
export function eifel(on) { if (on === guests) return; guests = on; for (const i in GUEST) { HOME[i] ??= SHOTS[i]; SHOTS[i] = on ? GUEST[i] : HOME[i]; const p = FLORA?.pool[i]; if (p) { p.m.removeFromParent(); p.m.dispose(); FLORA.pool[i] = undefined; } } if (FLORA) FLORA.key = ''; reshoot(); }
const box = (p) => { if (p.box) return p.box; const P = p.g.attributes.position; let w = 0, h = 0; for (let i = 0; i < P.count; i++) { w = Math.max(w, Math.abs(P.getX(i)), Math.abs(P.getZ(i))); h = Math.max(h, P.getY(i)); } return p.box = [w * 1.01, h * 1.01]; };
let CARDS = null;
function cards() {
  if (CARDS) return CARDS; const o = geo(), idx = [], g = new THREE.BufferGeometry(); let n = 0; for (const a of [0.4, 0.4 + Math.PI / 2]) { const c = Math.cos(a), s = Math.sin(a); for (const [e, t] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) { o.p.push(c * e, t, s * e); o.n.push(...norm([c * e * 0.75 - s * 0.5, 0.35 + 0.4 * t, s * e * 0.75 + c * 0.5])); o.u.push((e + 1) / 2, t); const k = 0.82 + 0.18 * t; o.c.push(k, k, k); } idx.push(n, n + 1, n + 2, n, n + 2, n + 3); n += 4; }
  for (const [k, v, w] of [['position', o.p, 3], ['normal', o.n, 3], ['uv', o.u, 2], ['color', o.c, 3]]) g.setAttribute(k, new THREE.Float32BufferAttribute(v, w)); g.setIndex(idx); g.userData.shared = true; return CARDS = g;
}
// shadows: loose flakes in a unit box, for trees (crown over a stem) and for what is leafy down to the ground
let SHG = null;
function shades() {
  if (SHG) return SHG; const mk = (low) => { const P = []; for (let i = 0; i < 46; i++) { const q = i * 3.3 + low * 50, h = 1 - 2 * hash(q), w = Math.sqrt(1 - h * h), e = i * 2.39996, f = 0.3 + 0.62 * hash(q + 1), y = low ? 0.46 + 0.42 * h * f : 0.68 + 0.27 * h * f, k = low ? 1 - 0.5 * Math.max(0, y - 0.3) : 1, x = Math.cos(e) * w * f * 0.86 * k, z = Math.sin(e) * w * f * 0.86 * k; for (let j = 0; j < 3; j++) { const a = e + j * 2.094 + hash(q + 3), r = 0.21 + 0.17 * hash(q + 2); P.push(x + Math.cos(a) * r, y + (hash(q + 4 + j) - 0.5) * 0.14, z + Math.sin(a) * r); } }
    for (const a of [0, 2.09, 4.19]) { const c = Math.cos(a) * 0.07, s = Math.sin(a) * 0.07, d = Math.cos(a + 2.09) * 0.07, e = Math.sin(a + 2.09) * 0.07; P.push(c, 0, s, d, 0, e, d, 0.6, e, c, 0, s, d, 0.6, e, c, 0.6, s); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.userData.shared = true; return g; };
  return SHG = [mk(0), mk(1)];
}
const LOW = new Set(['goknar', 'servi', 'kavak', ...Object.keys(BUSH), 'kamis', 'ot']);
let FLORA = null;
// A builder that puts up houses or car parks notes the trees it wants on its bucket; when the bucket is emptied into a group
// they become one mesh there. Heights in metres.
export function sprout(B, kind, x, y, z, h, q = 0, tint = 1, m = null) { const L = ID[kind], i = L[Math.floor(hash(q + 1.7) * L.length) % L.length], v = new THREE.Vector3(x, y, z); if (m) v.applyMatrix4(m); const t = tint.length ? tint : [tint, tint, tint]; (B.fl ??= []).push([i, v.x, v.y, v.z, h / box(plant(...SHOTS[i]))[1], 1, hash(q) * 6.283, t[0], t[1], t[2]]); }
export function settle(B, grp) {
  const L = B.fl; B.fl = null; if (!L || !FLORA) return; grp.updateMatrix(); const M = grp.matrix, v = new THREE.Vector3(), a = Math.atan2(M.elements[8], M.elements[0]); for (const e of L) { v.set(e[1], e[2], e[3]).applyMatrix4(M); e[1] = v.x; e[2] = v.y; e[3] = v.z; e[6] += a; }
  const im = FLORA.group(L); im.matrix.copy(M).invert(); grp.add(im);
}

// Everything that grows, in one place. Each square of land (or piece of road) hands in its list and gets one mesh back, on
// which all of it stands as pictures; the plants around the car are taken out of the lists every few metres and drawn in full.
// An entry: [which picture, x, y, z, size, stretch upwards, turned by, r, g, b].
const m4 = new THREE.Matrix4(), qt = new THREE.Quaternion(), vp = new THREE.Vector3(), vs = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
export class Flora {
  constructor(parent, SHADOW) { FLORA = this; this.parent = parent; this.sm = SHADOW; this.sets = new Set(); this.pool = []; this.shp = null; this.key = ''; this.r = [60, 26]; this.dx = 0; }
  group(list) {
    if (!list.length) return null; const n = list.length, im = new THREE.InstancedMesh(cards(), FM, n), D = new Float32Array(n * 10); let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, y0 = 1e9, y1 = -1e9; const C = im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3), A = im.instanceMatrix.array;
    for (let i = 0; i < n; i++) { const e = list[i]; D.set(e, i * 10); const [w, h] = box(plant(...SHOTS[e[0]])), c = Math.cos(e[6]), s = Math.sin(e[6]), sx = w * e[4], sy = h * e[4] * e[5], o = i * 16; A[o] = c * sx; A[o + 2] = -s * sx; A[o + 5] = sy; A[o + 8] = s * sx; A[o + 10] = c * sx; A[o + 12] = e[1]; A[o + 13] = e[2]; A[o + 14] = e[3]; A[o + 15] = 1; C.array[i * 3] = e[0] * 2 + Math.min(1.95, e[7]); C.array[i * 3 + 1] = e[8]; C.array[i * 3 + 2] = e[9]; x0 = Math.min(x0, e[1]); x1 = Math.max(x1, e[1]); z0 = Math.min(z0, e[3]); z1 = Math.max(z1, e[3]); y0 = Math.min(y0, e[2]); y1 = Math.max(y1, e[2]); }
    im.boundingSphere = new THREE.Sphere(new THREE.Vector3((x0 + x1) / 2, (y0 + y1) / 2 + 3, (z0 + z1) / 2), Math.hypot(x1 - x0, z1 - z0, y1 - y0) / 2 + 9); im.castShadow = false; im.receiveShadow = true; im.matrixAutoUpdate = false; im.userData.flora = { D, n, x0, x1, z0, z1 }; im.userData.box = new THREE.Box3(new THREE.Vector3(x0 - 3, y0, z0 - 3), new THREE.Vector3(x1 + 3, y1 + 10, z1 + 3)); this.sets.add(im); this.key = ''; return im;
  }
  drop(im) { this.sets.delete(im); im.dispose(); this.key = ''; }
  shift() { this.key = ''; }
  _pool(i) { let p = this.pool[i]; if (!p) { const g = plant(...SHOTS[i]).g, cap = i < BUSHES ? 220 : 360, m = new THREE.InstancedMesh(g, floraMat(), cap); m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3); m.frustumCulled = false; m.castShadow = false; m.receiveShadow = true; m.matrixAutoUpdate = false; m.count = 0; m.visible = false; this.parent.add(m); p = this.pool[i] = { m, cap, n: 0 }; } return p; }
  _shade(k) { this.shp ??= [null, null]; let m = this.shp[k]; if (!m) { m = this.shp[k] = new THREE.InstancedMesh(shades()[k], this.sm, 1000); m.frustumCulled = false; m.castShadow = true; m.matrixAutoUpdate = false; m.count = 0; this.parent.add(m); m.n = 0; } return m; }
  // x, z: the car; sh: the disc that the sun's shadows cover, or null
  update(x, z, sh, far = 1) {
    const key = Math.round(x / 4) + ',' + Math.round(z / 4) + ',' + (sh ? Math.round(sh.x / 6) + '.' + Math.round(sh.z / 6) : '') + far + ',' + this.sets.size; if (key === this.key) return; this.key = key; x = Math.round(x / 4) * 4; z = Math.round(z / 4) * 4;
    const RT = 60 * far, RB = 26 * far; uLod.value.set(x, z, RT, RB); for (const p of this.pool) if (p) p.n = 0; const S = sh ? [this._shade(0), this._shade(1)] : null; if (S) S[0].n = S[1].n = 0; const sr = sh ? sh.r + 4 : 0;
    for (const im of this.sets) {
      if (!im.parent) { this.sets.delete(im); continue; } const F = im.userData.flora, ox = im.matrixWorld.elements[12], oz = im.matrixWorld.elements[14], dx = Math.max(0, F.x0 + ox - x, x - F.x1 - ox), dz = Math.max(0, F.z0 + oz - z, z - F.z1 - oz), inn = dx * dx + dz * dz < RT * RT, ix = sh ? Math.max(0, F.x0 + ox - sh.x, sh.x - F.x1 - ox) : 0, iz = sh ? Math.max(0, F.z0 + oz - sh.z, sh.z - F.z1 - oz) : 0, ins = sh && ix * ix + iz * iz < sr * sr; if (!inn && !ins) continue; const D = F.D;
      for (let i = 0, o = 0; i < F.n; i++, o += 10) {
        const X = D[o + 1] + ox, Z = D[o + 3] + oz, id = D[o], a = X - x, b = Z - z, R = id < BUSHES ? RT : RB;
        if (inn && a * a + b * b < R * R) { const p = this._pool(id); if (p.n < p.cap) { const c = Math.cos(D[o + 6]), s = Math.sin(D[o + 6]), k = D[o + 4], A = p.m.instanceMatrix.array, e = p.n * 16; A[e] = c * k; A[e + 1] = 0; A[e + 2] = -s * k; A[e + 3] = 0; A[e + 4] = 0; A[e + 5] = k * D[o + 5]; A[e + 6] = 0; A[e + 7] = 0; A[e + 8] = s * k; A[e + 9] = 0; A[e + 10] = c * k; A[e + 11] = 0; A[e + 12] = X; A[e + 13] = D[o + 2]; A[e + 14] = Z; A[e + 15] = 1; p.m.instanceColor.array.set([D[o + 7], D[o + 8], D[o + 9]], p.n * 3); p.n++; } }
        if (ins) { const u = X - sh.x, v = Z - sh.z; if (u * u + v * v < sr * sr) { const t = SHOTS[id], m = S[LOW.has(t[0]) ? 1 : 0]; if (m.n < 1000) { const [w, h] = box(plant(t[0], t[1])), k = D[o + 4], A = m.instanceMatrix.array, e = m.n * 16, c = Math.cos(D[o + 6]) * w * k, s = Math.sin(D[o + 6]) * w * k; A[e] = c; A[e + 2] = -s; A[e + 5] = h * k * D[o + 5]; A[e + 8] = s; A[e + 10] = c; A[e + 12] = X; A[e + 13] = D[o + 2]; A[e + 14] = Z; A[e + 15] = 1; m.n++; } } }
      }
    }
    for (const p of this.pool) if (p) { p.m.count = p.n; p.m.visible = p.n > 0; if (p.n) for (const a of [p.m.instanceMatrix, p.m.instanceColor]) { a.clearUpdateRanges(); a.addUpdateRange(0, p.n * a.itemSize); a.needsUpdate = true; } }
    if (this.shp) for (const m of this.shp) if (m) { m.count = S ? m.n : 0; m.visible = m.count > 0; if (m.count) { m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, m.count * 16); m.instanceMatrix.needsUpdate = true; } }
  }
}

// ---------------------------------------------------------------- which plants grow where
// weights per climate [Mediterranean, humid north, dry plateau]; the last two numbers let whole districts prefer one or the other
const MIX = {
  pine: [['kizilcam', 0.85, 0, 0.12, 0.6], ['karacam', 0.2, 0.4, 0.95, -0.5], ['goknar', 0, 0.75, 0.05, 0.4]],
  broad: [['mese', 0.38, 0.55, 0.34, 0.7], ['zeytin', 0.42, 0, 0, -0.8], ['cinar', 0.1, 0.32, 0.06, 0.3], ['ahlat', 0.12, 0.08, 0.5, -0.4], ['sogut', 0.02, 0.06, 0.1, 0.9]],
  street: [['cinar', 0.4, 0.55, 0.42, 0.5], ['mese', 0.2, 0.35, 0.34, -0.5], ['portakal', 0.22, 0, 0, 0.4], ['ahlat', 0.05, 0.05, 0.2, -0.3], ['goknar', 0, 0.06, 0.05, 0], ['servi', 0.08, 0, 0.02, 0]],
  cyp: [['servi', 1, 1, 1, 0]], pop: [['kavak', 1, 1, 1, 0]],
  bush: [['maki', 0.42, 0.34, 0.05, 0.4], ['mavi', 0.2, 0.05, 0.22, -0.5], ['kocayemis', 0.2, 0.55, 0.04, 0.5], ['katir', 0.13, 0.06, 0.05, 0.9], ['diken', 0.06, 0, 0.64, -0.6]],
};
// r: Route.clim's result, g: its slowly changing number for plants, h and v: two random numbers
export function choose(slot, r, g, h, v) {
  const T = MIX[slot], d = Math.max(0, 1 - r.med - r.wet); let sum = 0; const W = choose.w ??= []; for (let i = 0; i < T.length; i++) { const t = T[i], w = (t[1] * r.med + t[2] * r.wet + t[3] * d) * Math.exp(t[4] * g * 2.2); W[i] = w; sum += w; } h *= sum; let i = 0; while (i < T.length - 1 && (h -= W[i]) > 0) i++; const L = ID[T[i][0]]; return L[Math.floor(v * L.length) % L.length];
}
