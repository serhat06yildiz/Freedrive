// What is built of the Nordschleife (ring.js) in pieces of 100 m: the measured surface with its white lines and concrete plates, kerbs, the verge, guard rails, fences, bridges, boards,
// words painted on the road, people behind the fence.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { detail } from './look.js';
import { poured, trackSurface } from './ground.js';
import { landMat } from './route.js';
import { LAP, hash, lin, mod, ss } from './ring.js';

let M = null, words = null;
const cv = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); return c; };
export function ringMats(cy) {
  if (M) return M; const W = { wet: 1, snow: 0.62 };
  M = { road: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0 }), kerb: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62 }), rail: new THREE.MeshStandardMaterial({ color: 0xb4b9bd, metalness: 0.7, roughness: 0.42, envMap: cy.env, side: THREE.DoubleSide }),
    post: new THREE.MeshLambertMaterial({ color: 0x74787b }), paint: new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), concrete: new THREE.MeshLambertMaterial({ color: 0xa3a19b, side: THREE.DoubleSide }),
    fence: new THREE.MeshLambertMaterial({ map: meshTex(), transparent: true, alphaTest: 0.08, side: THREE.DoubleSide, depthWrite: false }), words: new THREE.MeshStandardMaterial({ map: wordTex(), transparent: true, roughness: 0.7, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }) };
  detail(M.road, { ...W, macro: 0.08, macroScale: 1 / 55, fine: 0.05, fineScale: 1 / 2.2, rough: 0.12 }); trackSurface(M.road); detail(M.kerb, { wet: 0.8, snow: 0.6, macro: 0.16, fine: 0.22, fineScale: 1 / 0.6, rough: 0.12 }); detail(M.concrete, { macro: 0.14, fine: 0.06 }); poured(M.concrete); detail(M.words, { wet: 0.9, snow: 1, macro: 0.1, fine: 0.1 });
  return M;
}
export function warmRing(cy) { const m = ringMats(cy); if (!cy._ringWarm) { cy._ringWarm = true; cy.registerMats(Object.values(m)); } }
function meshTex() { const t = new THREE.CanvasTexture(cv(64, 64, (g) => { g.strokeStyle = 'rgba(150,158,160,.95)'; g.lineWidth = 2.6; for (const o of [0, 32]) { g.beginPath(); g.moveTo(o, 0); g.lineTo(o, 64); g.moveTo(0, o); g.lineTo(64, o); g.stroke(); } })); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t; }
// what people write on the road: names, hearts, cheers. 32 pieces on one picture
const TEXT = ['MAX', 'LISA ♥', 'TOBI', 'GREEN HELL', 'NICO', 'SARAH', 'EIFEL', 'VOLLGAS', '♥ ♥ ♥', 'JAN + KIM', 'DRIVEATLAS', 'PAUL', 'GO GO GO', 'HELLO MUM', 'OLE', '20,8 KM', 'LEON', 'RING', 'MIA', '→ → →', 'FAST LANE', 'BEN', 'SEND IT', 'EMMA ♥', 'JONAS', 'HI!', 'LAP 1', 'SAM', 'NO BRAKES', 'FINN', 'THE RING', '☺ ☺'];
function wordTex() {
  let s = 5; const R = () => ((s = (s * 16807) % 2147483647) / 2147483647), C = ['#e9e9e4', '#e9e9e4', '#e9e9e4', '#e6dfa0', '#d79a92', '#9fbfe0', '#e9e9e4', '#e9e9e4'];
  const t = new THREE.CanvasTexture(cv(2048, 1024, (g, W) => {
    TEXT.forEach((q, i) => { const x = (i % 4) * 512, y = (i >> 2) * 128; g.save(); g.beginPath(); g.rect(x + 4, y + 4, 504, 120); g.clip(); g.translate(x + 256, y + 66); g.rotate((R() - 0.5) * 0.05); g.fillStyle = C[Math.floor(R() * C.length)]; g.textAlign = 'center'; g.textBaseline = 'middle'; let f = 104; g.font = `700 ${f}px "Marker Felt", "Chalkboard SE", "Comic Sans MS", "Segoe Print", casual, cursive`; const w = g.measureText(q).width; if (w > 470) g.scale(470 / w, 1); let u = -Math.min(w, w) / 2; g.textAlign = 'left'; for (const c of q) { g.save(); g.translate(u, (R() - 0.5) * 10); g.rotate((R() - 0.5) * 0.09); g.fillText(c, 0, 0); g.restore(); u += g.measureText(c).width; } g.restore(); });
    const im = g.getImageData(0, 0, W, 1024), d = im.data; for (let i = 0; i < d.length; i += 4) if (d[i + 3]) { const px = (i >> 2) % W, py = (i >> 2) / W | 0, n = Math.sin(px * 0.21 + Math.sin(py * 0.13) * 3) * Math.sin(py * 0.27 + Math.sin(px * 0.09) * 2); d[i + 3] *= Math.max(0, Math.min(0.85, 0.5 - 0.42 * n + (R() - 0.5) * 0.8)); } g.putImageData(im, 0, 0);
  })); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
// lists that become one mesh
const buf = () => ({ p: [], n: [], c: [], u: [], e: [], k: [], i: [] });
function mesh(b, m, order = 0, cs = 3) { if (!b.i.length) return null; const g = new THREE.BufferGeometry(), a = (k, v, n) => v.length && g.setAttribute(k, new THREE.Float32BufferAttribute(v, n)); a('position', b.p, 3); a('color', b.c, cs); a('uv', b.u, 2); a('aE', b.e, 2); a('aK', b.k, 3); g.setIndex(b.i); if (b.n.length) a('normal', b.n, 3); else g.computeVertexNormals(); const o = new THREE.Mesh(g, m); o.receiveShadow = true; o.matrixAutoUpdate = false; o.renderOrder = order; return o; }
// a point beside the line: station i (any number), d to the left, h over the measured surface
const at = (r, s, d, h = 0) => { const p = r.side(s, d); return [p[0], r.top(s, d) + h, p[1]]; };
// a box standing along the road
function box(b, r, s, d, w, h, dep, y0, c, base = null) { const p = r.side(s, d), t = r.heading(s), y = (base ?? r.top(s, d)) + y0, f = [Math.sin(t), Math.cos(t)], l = [Math.cos(t), -Math.sin(t)], o = b.p.length / 3; for (const q of [-1, 1]) for (const v of [0, 1]) for (const u of [-1, 1]) { b.p.push(p[0] + f[0] * q * dep / 2 + l[0] * u * w / 2, y + v * h, p[1] + f[1] * q * dep / 2 + l[1] * u * w / 2); if (c) b.c.push(...c); }
  for (const [A, B, C, D] of [[0, 1, 3, 2], [5, 4, 6, 7], [4, 0, 2, 6], [1, 5, 7, 3], [2, 3, 7, 6], [4, 5, 1, 0]]) b.i.push(o + A, o + C, o + B, o + A, o + D, o + C); }
const flat = (b) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3)); if (b.c.length) g.setAttribute('color', new THREE.Float32BufferAttribute(b.c, 3)); g.setIndex(b.i); const q = g.toNonIndexed(); q.computeVertexNormals(); return q; };
const RED = [0.42, 0.04, 0.032], WHITE = [0.68, 0.68, 0.65];

// colour of the ground as the material wants it: brighter than the picture, and how much of it is grass
export function soil(c, out) { const [r, g, b] = c, green = ss(-0.012, 0.016, g - Math.max(r * 0.94, b * 1.02)), v = 2.05; out[0] = r * v * (1 + 0.02 * green); out[1] = g * v * (1 + 0.02 * green); out[2] = b * v * (1 - 0.3 * green); out[3] = 0.1 + 0.9 * green; return out; }

// where one watches: from, to, side (1 left), and there are high fences there
const CROWD = [[14240, 14470, 1], [15005, 15150, 1], [12095, 12205, -1], [16480, 16600, 1], [5060, 5190, -1]];
const FENCE = [[20500, 21150, 1], [20620, 21100, -1], [820, 1330, -1], [5000, 5420, 1], [5000, 5300, -1], [7290, 7420, 1], [7700, 8140, 1], [7700, 8140, -1], [12050, 12240, -1], [13500, 13620, 1], [14200, 14900, 1], [14905, 15260, 1], [15640, 15800, 1], [16360, 17120, 1], [17900, 18000, -1]];
const inside = (L, s, sg) => L.some(([a, b, q]) => q === sg && ((s >= a && s < b) || (s + LAP >= a && s + LAP < b)));

export function* ringSteps(cy, r, grp, s0) {
  const X = ringMats(cy), q = cy.opt.dens > 0.9 ? 2 : cy.opt.dens > 0.5 ? 1 : 0, put = (o, shadow = false) => { if (!o) return; o.castShadow = shadow && !!cy.opt.shadows; grp.add(o); }, K = r.meta.conc || [];
  const conc = (s) => { const v = mod(s); for (const L of K) if (v >= L[0][0] && v <= L[L.length - 1][0]) { let i = 0; while (i < L.length - 2 && L[i + 1][0] < v) i++; const t = (v - L[i][0]) / Math.max(0.001, L[i + 1][0] - L[i][0]); return [L[i][1] + (L[i + 1][1] - L[i][1]) * t, L[i][2] + (L[i + 1][2] - L[i][2]) * t]; } return null; };
  // ---- the asphalt
  {
    const b = buf(), st = q ? 1 : 2, fine = q === 2 || !!conc(s0) || !!conc(s0 + 100) || !!conc(s0 + 50), cs = fine ? 1 : 2, m = 16 / cs + 1; let rows = 0;
    for (let s = s0; s <= s0 + 100; s += st) {
      const i = mod(s), p = mod(s - 1), n = mod(s + 1), t = r.dir[i], sx = Math.sin(t), cx = Math.cos(t), eL = r.eL[i], w = eL + r.eR[i], F = r.sf, x = r.px[i], z = r.pz[i], y = r.hc[i], k = conc(s), hr = i >> 1;
      for (let c = 0; c <= 16; c += cs) {
        const d = eL - w * c / 16, h = F[i * 17 + c] / 500, a = Math.max(0, c - 1), e = Math.min(16, c + 1), gs = (r.hc[n] + F[n * 17 + c] / 500 - r.hc[p] - F[p * 17 + c] / 500) / (2 * r.step), gd = (F[i * 17 + a] - F[i * 17 + e]) / 500 / (w * (e - a) / 16), nx = -gs * sx - gd * cx, nz = -gs * cx + gd * sx, l = Math.hypot(nx, 1, nz);
        b.p.push(x + cx * d, y + h + 0.012, z - sx * d); b.n.push(nx / l, 1 / l, nz / l); const u = Math.min(6.999, Math.max(0, c / 16 * 8 - 0.5)), v = u | 0, T = r.tone, o = LAP / 2, g = (T[v * o + hr] * (1 - u + v) + T[(v + 1) * o + hr] * (u - v)) / 128, a0 = 0.108 * g ** 1.2; b.c.push(a0, a0 * 0.99, a0 * 1.02); b.e.push(w * c / 16, w - w * c / 16); if (k) b.k.push(k[0] - d, d - k[1], s); else b.k.push(-1, -1, s);
      }
      if (rows++) for (let c = 0; c < m - 1; c++) { const a = (rows - 2) * m + c, e = a + m; b.i.push(a, a + 1, e, a + 1, e + 1, e); }
    }
    put(mesh(b, X.road, 2));
  }
  yield 'track';
  // ---- beside it: grass, gravel, run-off, as the pictures from the air show them
  const cc = [0, 0, 0], sc = [0, 0, 0, 0];
  for (const sg of [1, -1]) {
    const b = buf(), V = [0, ...r.vo], m = 9; let rows = 0, up = false;
    for (let s = s0; s <= s0 + 100; s += q ? 1 : 2) {
      const i = mod(s), e = sg > 0 ? r.eL[i] : r.eR[i], R = r.br[i] ? e + 1.3 : r.reach(i, sg), t = r.dir[i], cx = Math.cos(t), sx = Math.sin(t), hr = i >> 1; let lx = 0, lz = 0, ly = 0;
      for (let k = 0; k < 8; k++) {
        const a = Math.min(e + V[k], R), d = sg * a, h = r._row(i, d), x = r.px[i] + cx * d, z = r.pz[i] - sx * d, y = r.hc[i] + h - (k ? 0.012 : 0.03), o = (sg > 0 ? 6 - Math.max(0, k - 1) : 7 + Math.max(0, k - 1)) * 3 * (LAP / 2); lx = x; ly = y; lz = z; b.p.push(x, y, z); for (let j = 0; j < 3; j++) cc[j] = lin[r.col[o + j * (LAP / 2) + hr]]; soil(cc, sc); if (k < 2) { sc[3] *= 0.75; } b.c.push(...sc);
      }
      b.p.push(lx + cx * sg * 0.3, ly - 1.4, lz - sx * sg * 0.3); b.c.push(...sc);
      if (rows++) for (let k = 0; k < m - 1; k++) { const a = (rows - 2) * m + k, c = a + m; if (sg > 0) b.i.push(a, c, a + 1, a + 1, c, c + 1); else b.i.push(a, a + 1, c, a + 1, c + 1, c); } void up;
    }
    put(mesh(b, landMat(cy), 2, 4)); yield 'verge';
  }
  // ---- kerbs: blocks of 2 m, red and white in turn
  {
    const b = buf(), P = [[-0.06, 0.004], [0.08, 0.03], [0.5, 0.055], [0.92, 0.045], [1.06, -0.05]];
    for (const sg of [1, -1]) for (let s = s0; s < s0 + 100; s++) {
      const i = mod(s), f = sg > 0 ? 1 : 2; if (!(r.kb[i] & f)) continue; const c = Math.floor(i / 2) % 2 ? RED : WHITE, o = b.p.length / 3, e0 = sg > 0 ? r.eL[i] : r.eR[i], e1 = sg > 0 ? r.eL[mod(s + 1)] : r.eR[mod(s + 1)], v = 0.85 + 0.3 * hash(i >> 1, sg);
      for (const [S, e] of [[s, e0], [s + 1, e1]]) for (const [a, h] of P) { b.p.push(...at(r, S, sg * (e + a), h)); b.c.push(c[0] * v, c[1] * v, c[2] * v); }
      for (let k = 0; k < 4; k++) { const a = o + k, d = a + 5; if (sg > 0) b.i.push(a, d, a + 1, a + 1, d, d + 1); else b.i.push(a, a + 1, d, a + 1, d + 1, d); }
    }
    put(mesh(b, X.kerb, 1));
  }
  yield 'kerbs';
  // ---- guard rails: two beams one above the other, a post every two metres; behind them, where people stand, a fence
  const steel = buf(), post = buf(), wire = buf(), conB = buf(), paint = buf(), W2 = [[0.3, 0], [0.38, 0.07], [0.45, 0.015], [0.52, 0.07], [0.6, 0], [0.66, 0], [0.74, 0.07], [0.81, 0.015], [0.88, 0.07], [0.96, 0]];
  for (const sg of [1, -1]) {
    let last = -1, lw = -1; const D = (s) => sg * (sg > 0 ? r._v(r.rL, s) : r._v(r.rR, s));
    for (let s = s0; s <= s0 + 100; s += 2) {
      const d = D(s), p = r.side(s, d), y = r.top(s, d), t = r.heading(s), nx = -Math.cos(t) * sg, nz = Math.sin(t) * sg, o = steel.p.length / 3; for (const [h, w] of W2) steel.p.push(p[0] + nx * w, y + h, p[1] + nz * w);
      if (last >= 0) for (let k = 0; k < 9; k++) { if (k === 4) continue; const a = last + k, c = o + k; if (sg > 0) steel.i.push(a, a + 1, c, a + 1, c + 1, c); else steel.i.push(a, c, a + 1, a + 1, c, c + 1); } last = o;
      if (s < s0 + 100 && (q || s % 4 === 0)) box(post, r, s + 1, d + sg * 0.09, 0.08, 1.06, 0.12, -0.12, null);
      if (inside(FENCE, mod(s), sg)) { const f = d + sg * 1.1, a = r.side(s, f), h = r.top(s, f), w = wire.p.length / 3; wire.p.push(a[0], h, a[1], a[0], h + 3, a[1]); wire.u.push(s / 0.2, 0, s / 0.2, 15); if (lw >= 0) wire.i.push(lw, w, lw + 1, lw + 1, w, w + 1); lw = w; if (s % 4 === 0) box(post, r, s, f + sg * 0.05, 0.07, 3.15, 0.07, 0, null); } else lw = -1;
    }
    // bridges: a parapet, and the side of the deck
    { let on = -1; for (let s = s0; s <= s0 + 100; s += 2) { if (!r.br[mod(s)] && !r.br[mod(s + 2)] && !r.br[mod(s - 2)]) { on = -1; continue; } const y = r.elev(s) + r._row(mod(s), sg * ((sg > 0 ? r.eL : r.eR)[mod(s)] + 0.6)), o = conB.p.length / 3; for (const [a, h] of [[0.2, -1.9], [0.2, 0.42], [0.62, 0.42], [0.62, -1.9], [-1.6, -1.9]]) { const p = r.side(s, D(s) + sg * a); conB.p.push(p[0], y + h, p[1]); } if (on >= 0) for (let k = 0; k < 4; k++) { const a = on + k, c = o + k; if (sg > 0) conB.i.push(a, c, a + 1, a + 1, c, c + 1); else conB.i.push(a, a + 1, c, a + 1, c + 1, c); } on = o; } }
    yield 'rail';
  }
  // ---- where the grass is wide: tyres in front of the rail, wrapped in red and white
  for (const sg of [1, -1]) for (let s = s0; s < s0 + 100; s += 2) { const i = mod(s), e = sg > 0 ? r.eL[i] : r.eR[i], w = sg > 0 ? r.rL[i] : r.rR[i], k = r.bend[i] * sg; if (w - e > 6.2 && k < -0.004 && !r.br[i]) box(paint, r, s + 1, sg * (w - 0.45), 0.6, 0.95, 1.96, 0, Math.floor(i / 6) % 2 ? RED : WHITE); }
  // ---- boards: kilometres, marshal posts
  const boards = [];
  for (let s = s0; s < s0 + 100; s++) {
    const i = mod(s); if (i % 1000 === 0) boards.push([s, 1, 0.9, 0.62, String(i / 1000), '#fff', '#111']);
    if (i % 433 === 120) { const sg = i % 866 === 120 ? 1 : -1, d = sg * ((sg > 0 ? r.rL[i] : r.rR[i]) + 1.7), y = r.top(s, d); box(paint, r, s, d, 1.5, 2.3, 1.7, -0.2, [0.62, 0.62, 0.6], y); box(paint, r, s, d, 1.8, 0.14, 2, 2.1, [0.75, 0.2, 0.02], y); box(paint, r, s - 1.3, d - sg * 0.5, 0.5, 0.7, 0.08, 1.7, [0.03, 0.03, 0.03], y); box(post, r, s - 1.3, d - sg * 0.5, 0.07, 1.8, 0.07, 0, null, y); }
  }
  for (const N of r.names) { const d = ((N.s - 26 - s0) % LAP + LAP) % LAP; if (d < 100) boards.push([s0 + d, -1, Math.max(1.8, N.name.length * 0.27), 0.52, N.name, '#ffd200', '#111']); }
  // ---- over the track
  for (const [o, len, h] of r.meta.over) { const d = ((o - s0) % LAP + LAP) % LAP; if (d < 100) overpass(cy, r, s0 + d, len, h, conB, boards); }
  { const d = ((r.meta.gantry - s0) % LAP + LAP) % LAP; if (d < 100) gantry(r, s0 + d, 6.4, paint, boards, 'DÖTTINGER HÖHE'); }
  { const d = ((r.meta.arch - s0) % LAP + LAP) % LAP; if (d < 100) gantry(r, s0 + d, 5.6, paint, boards, 'NORDSCHLEIFE'); }
  put(mesh(steel, X.rail)); for (const [b, m, sh] of [[post, X.post, false], [conB, X.concrete, true], [paint, X.paint, true]]) if (b.i.length) { const o = new THREE.Mesh(flat(b), m); o.receiveShadow = true; o.matrixAutoUpdate = false; put(o, sh); } put(mesh(wire, X.fence, 6)); yield 'merge';
  for (const B of boards) put(board(r, ...B)); yield 'boards';
  // ---- words on the road, most of them where there really are many
  {
    const b = buf(); for (let s = s0; s < s0 + 100; s += 2) for (let k = 0; k < 2; k++) {
      const i = mod(s), g = r.gf[i >> 2] / 700, h = hash(i, k + 3); if (h > (g - 0.05) * 5.5) continue; const t = (((i >> 1) * 11 + k * 17 + (i >> 6) * 5) % 32 + 32) % 32, H = 0.42 + 0.62 * hash(i, k + 5) ** 1.6, W = H * 4 * (0.8 + 0.4 * hash(i, k + 6)), eL = r.eL[i], eR = r.eR[i], d = (k ? 1 : -1) * (0.3 + hash(i, k + 7) * 2.6) + (eL - eR) / 2; if (Math.abs(d) + W / 2 > Math.min(eL, eR) - 0.35) { if (W > eL + eR - 1) continue; } const c = conc(s); if (c && d + W / 2 > c[1] - 0.2) continue; if (d + W / 2 > eL - 0.3 || d - W / 2 < -eR + 0.3) continue;
      const o = b.p.length / 3, long = 1.6; for (let v = 0; v < 3; v++) for (let u = 0; u < 5; u++) { b.p.push(...at(r, s + (v / 2) * H * long, d + W * (0.5 - u / 4), 0.02)); b.u.push((t % 4 + 0.01 + u / 4 * 0.98) / 4, 1 - ((t >> 2) + 1 - v / 2) / 8); } for (let v = 0; v < 2; v++) for (let u = 0; u < 4; u++) { const a = o + v * 5 + u, e = a + 5; b.i.push(a, a + 1, e, a + 1, e + 1, e); }
    } if (b.i.length) put(mesh(b, X.words, 3));
  }
  // ---- people
  if (q) { const P = []; for (const [a, e, sg] of CROWD) for (let s = Math.max(a, mod(s0)); s < Math.min(e, mod(s0) + 100); s += 0.8) { if (hash(s, 11) > 0.55) continue; const S = s - mod(s0) + s0, d = sg * ((sg > 0 ? r._v(r.rL, S) : r._v(r.rR, S)) + 1.9 + 3.6 * hash(s, 12)), p = r.side(S, d); P.push({ x: p[0], z: p[1], y: r.top(S, d), a: r.heading(S) + (sg > 0 ? -1 : 1) * -Math.PI / 2 + Math.PI + (hash(s, 13) - 0.5) * 0.9, seed: Math.floor(s * 10), id: -1 }); } if (P.length) people(cy, grp, P); }
}
function people(cy, grp, P) {
  grp.userData.crowd = P; (grp.userData.ticks ??= []).push((dt, me) => { if (!me) return; for (const p of P) { const on = Math.hypot(p.x - me.x, p.z - me.z) < 105; if (on && p.id < 0) { p.id = cy.crowd.add(p.seed); if (p.id >= 0) cy.crowd.pose(p.id, p.x, p.y, p.z, p.a, hash(p.seed) * 6, 0); } else if (!on && p.id >= 0) { cy.crowd.remove(p.id); p.id = -1; } } });
}
// [s, side, width, height of the plate, text, ground, ink]: on two legs behind the rail; or hung under a bridge (up: metres over the road, face: towards the driver)
function board(r, s, sg, w, h, text, bg, ink, up = 0, d0 = null) {
  const px = 128, W = Math.round(Math.min(2048, w / h * px)), t = new THREE.CanvasTexture(cv(W, px, (g) => { g.fillStyle = bg; g.fillRect(0, 0, W, px); g.strokeStyle = ink; g.lineWidth = up ? 0.01 : 5; if (!up) g.strokeRect(5, 5, W - 10, px - 10); g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `800 ${up ? 92 : 78}px Overpass, Arial, sans-serif`; const m = g.measureText(text).width; g.translate(W / 2, px / 2 + 6); if (m > W - 30) g.scale((W - 30) / m, 1); g.fillText(text, 0, 0); })); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.userData = { c: 1 };
  const i = mod(Math.round(s)), d = d0 ?? sg * ((sg > 0 ? r.rL[i] : r.rR[i]) + 0.75), p = r.side(s, d), y = up ? r.elev(s) + up : r.top(s, d) + 1.15, G = new THREE.PlaneGeometry(w, h); G.rotateY(r.heading(s) + Math.PI + (up ? 0 : sg * 0.18)); G.translate(p[0], y + h / 2, p[1]); const o = new THREE.Mesh(G, new THREE.MeshLambertMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: up ? 0.3 : 0.12 })); o.matrixAutoUpdate = false; o.receiveShadow = true; return o;
}
// a road on its way over the track
function overpass(cy, r, s, len, h, b, boards) {
  const y = Math.max(r.elev(s - len / 2), r.elev(s + len / 2)) + h, i = mod(Math.round(s)), L = r.rL[i] + 1.4, R = r.rR[i] + 1.4; for (const q of [-1, 1]) box(b, r, s + q * (len / 2 - 0.2), 0, L + R + 26, 1, 0.35, 1.05, null, y); box(b, r, s, (L - R) / 2, L + R + 26, 1.05, len, 0, null, y);
  for (const [d, sg] of [[L + 0.5, 1], [-R - 0.5, -1]]) box(b, r, s, d + sg * 2, 4.5, h + 3, len - 0.6, -3, null, y - h); boards.push([s - len / 2 - 0.06, 1, 15, 1.35, 'DRIVEATLAS', '#ffc21c', '#10263a', h + 0.25, (L - R) / 2]);
}
function gantry(r, s, h, b, boards, text) {
  const i = mod(Math.round(s)), L = r.rL[i] + 0.9, R = r.rR[i] + 0.9, y = r.elev(s), G = [0.5, 0.52, 0.53]; for (const d of [L, -R]) for (const q of [-0.45, 0.45]) box(b, r, s + q, d, 0.16, h + 1.4, 0.16, -0.5, G, r.top(s, d)); const top = y + h; for (const q of [-0.45, 0.45]) for (const u of [0, 0.9]) box(b, r, s + q, (L - R) / 2, L + R, 0.12, 0.12, u, G, top); for (let d = -R; d < L; d += 1.1) for (const q of [-0.45, 0.45]) box(b, r, s + q, d, 0.07, 0.9, 0.07, 0, G, top); boards.push([s - 0.6, 1, Math.min(9, L + R - 2), 0.85, text, '#10263a', '#fff', h + 0.05, (L - R) / 2]);
}
void mergeGeometries;
