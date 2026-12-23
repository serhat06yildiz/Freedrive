// Filling stations. Six sets of colours of our own and three shapes of roof, picked by the station's name, so that one tells
// them apart from afar; everything that needs no light of its own is one coloured mesh.
import * as THREE from 'three';
import { Bucket, scenicMats } from './scenic.js';
import { mats as urbanMats } from './urban.js';
import { mats as signMats, canvasTex, signMat, text, fuelIcon } from './highway.js';
import { sprout } from './flora.js';

const hash = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const SETS = [['#0d6b3c', '#f2c84b'], ['#b3262b', '#f1efe9'], ['#17458f', '#ef8a2c'], ['#0f6f7c', '#f1efe9'], ['#26324a', '#d9382e'], ['#e0a21c', '#26282b']];
const lin = (h) => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
// the look that goes with a name: { a, b: colours, ca, cb: the same for the walls, k: shape, dark: is the first one dark }
export function looks(name, s) { let h = 0; for (const c of name || 'x' + Math.round(s / 50)) h = (h * 31 + c.charCodeAt(0)) % 99991; const i = h % SETS.length, [a, b] = SETS[i]; return { a, b, ca: lin(a), cb: lin(b), k: Math.floor(h / 7) % 3, dark: i !== 5, i, h }; }

const W = [0.82, 0.82, 0.8], G = [0.36, 0.37, 0.38], K = [0.045, 0.047, 0.05], Y = [0.85, 0.6, 0.03], M = [0.5, 0.52, 0.54];
export class Kit {      // boxes and posts in one place: x across, z along the road, y up from the ground
  constructor(cy, o) { this.B = new Bucket(); this.X = scenicMats(cy); this.o = o; }
  box(c, w, h, d, x, y, z, m = this.X.plain) { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); this.B.add(m, g, c); }
  post(c, r, h, x, y, z, n = 10, r2 = r) { const g = new THREE.CylinderGeometry(r2, r, h, n); g.translate(x, y + h / 2, z); this.B.add(this.X.plain, g, c); }
  done(shadow = true) { this.B.flush(this.o, shadow); }
}
// a pump: the body with its colours, the dark display, two hoses with their nozzles
function pump(k, L, x, y, z) {
  k.box(W, 0.62, 1.55, 0.95, x, y + 0.78, z); k.box(L.ca, 0.66, 0.42, 0.99, x, y + 1.72, z); k.box(L.cb, 0.665, 0.07, 0.995, x, y + 1.5, z); k.box(G, 0.7, 0.16, 1.02, x, y + 0.08, z);
  for (const s of [-1, 1]) { k.box(K, 0.02, 0.36, 0.6, x + s * 0.32, y + 1.22, z); for (const e of [-0.36, 0.36]) { k.box(K, 0.1, 0.24, 0.1, x + s * 0.34, y + 0.86, z + e); k.box(K, 0.035, 0.75, 0.035, x + s * 0.37, y + 0.48, z + e * 1.08); } }
}
// the roof over the pumps with its islands. hx, hz: half its size; rows: where the islands run
export function canopy(cy, o, L, hx, hz, rows, pumps, y = 4.75) {
  const k = new Kit(cy, o), S = signMats(cy), c = L.k;
  if (c === 0) { k.box(W, hx * 2, 0.5, hz * 2, 0, y + 0.62, 0); k.box(L.ca, hx * 2 + 0.16, 0.86, hz * 2 + 0.16, 0, y + 0.47, 0); k.box(L.cb, hx * 2 + 0.2, 0.13, hz * 2 + 0.2, 0, y + 0.13, 0); }
  else if (c === 1) { k.box(W, hx * 2 - 0.4, 0.42, hz * 2 - 0.4, 0, y + 0.24, 0); k.box(L.ca, hx * 2 + 0.24, 0.62, hz * 2 + 0.24, 0, y + 0.66, 0); k.box(L.cb, hx * 2 - 0.2, 0.2, hz * 2 - 0.2, 0, y + 1.05, 0); for (const s of [-1, 1]) k.box(L.cb, 0.5, 1.25, hz * 0.7, s * (hx + 0.05), y + 0.62, 0); }
  else { const g = new THREE.BoxGeometry(hx * 2, 0.34, hz * 2, 8, 1, 1), P = g.attributes.position; for (let i = 0; i < P.count; i++) { const t = P.getX(i) / hx; P.setY(i, P.getY(i) + y + 0.35 + 0.75 * t * t); } g.computeVertexNormals(); k.B.add(k.X.plain, g, W); for (const s of [-1, 1]) { k.box(L.ca, 0.34, 0.9, hz * 2 + 0.2, s * hx, y + 1.05, 0); k.box(L.cb, 0.36, 0.13, hz * 2 + 0.22, s * hx, y + 0.62, 0); } for (const s of [-1, 1]) k.box(L.ca, hx * 2, 0.3, 0.16, 0, y + 0.42, s * hz); }
  if (c < 2) k.box([0.9, 0.9, 0.88], hx * 2 - 0.3, 0.04, hz * 2 - 0.3, 0, y + 0.015, 0);
  for (let z = -hz + 2; z < hz - 1; z += 3.6) for (let x = -hx + 1.8; x < hx - 0.8; x += Math.max(2.6, hx * 0.62)) k.box([1, 1, 1], 0.62, 0.05, 0.62, x, y - 0.02 + (c === 2 ? 0.17 + 0.75 * (x / hx) ** 2 : 0), z, S.under);
  const cz = hz * 0.66; for (const x of rows) for (const z of [-cz, cz]) { if (c === 1) { k.post(W, 0.2, y, x, 0, z, 12); k.post(L.ca, 0.24, 1.1, x, 0.15, z, 12); } else { k.box(W, 0.4, y + (c === 2 ? 0.3 : 0), 0.4, x, y / 2, z); k.box(L.ca, 0.46, 1.2, 0.46, x, 0.8, z); } }
  for (const x of rows) {
    const l = hz * 1.5; k.box([0.6, 0.59, 0.57], 1.35, 0.18, l, x, 0.09, 0); for (let i = 0, n = Math.round(l / 0.5); i < n; i++) for (const s of [-1, 1]) k.box(i % 2 ? Y : K, 0.03, 0.14, l / n, x + s * 0.68, 0.09, -l / 2 + (i + 0.5) * l / n);
    for (const z of pumps) pump(k, L, x, 0.18, z); for (const s of [-1, 1]) { k.post(Y, 0.07, 0.95, x - 0.35, 0.15, s * (l / 2 - 0.25), 8); k.post(Y, 0.07, 0.95, x + 0.35, 0.15, s * (l / 2 - 0.25), 8); }
    k.box([0.6, 0.05, 0.04], 0.28, 0.62, 0.24, x, 0.49, pumps[0] - 1.35); k.box(L.ca, 0.42, 0.8, 0.42, x, 0.58, pumps[pumps.length - 1] + 1.4); k.box(K, 0.44, 0.1, 0.44, x, 1.02, pumps[pumps.length - 1] + 1.4);
  }
  k.done(); return k;
}
// the shop: glass front towards the road, things for sale outside. w: depth, l: length
export function shop(cy, o, L, w, l, h, title) {
  const k = new Kit(cy, o), U = urbanMats(cy), v = L.h % 3, wall = [[0.83, 0.79, 0.71], [0.72, 0.72, 0.71], [0.62, 0.45, 0.34]][v];
  k.box(wall, w, h, l, 0, h / 2, 0); k.box(G, w + 0.08, 0.35, l + 0.08, 0, 0.17, 0); k.box(W, w + 0.9, 0.24, l + 0.9, 0.3, h + 0.12, 0); k.box(L.ca, 0.28, 0.95, l + 0.6, w / 2 + 0.62, h - 0.1, 0); k.box(L.cb, 0.3, 0.12, l + 0.62, w / 2 + 0.62, h - 0.62, 0); k.box(W, 0.9, 0.16, l + 0.5, w / 2 + 0.4, h - 0.62, 0);
  { const n = Math.max(2, Math.round((l - 1) / 3.2)), g = new THREE.PlaneGeometry(l - 1, Math.min(2.7, h - 0.95)), u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setX(i, u.getX(i) * n + L.h % 5); g.rotateY(Math.PI / 2); g.translate(w / 2 + 0.03, 0.2 + Math.min(2.7, h - 0.95) / 2, 0); k.B.add(U.shop, g); for (let i = 0; i <= n; i++) k.box(K, 0.1, Math.min(2.7, h - 0.95) + 0.1, 0.1, w / 2 + 0.06, 0.2 + Math.min(2.7, h - 0.95) / 2, -(l - 1) / 2 + i * (l - 1) / n); }
  // on the roof and round the back
  k.box(M, 1.7, 0.9, 1.3, -w * 0.15, h + 0.68, l * 0.22); k.box(M, 1.2, 0.7, 1.0, -w * 0.2, h + 0.58, -l * 0.2); k.post(M, 0.05, 3.2, -w / 2 + 0.4, h, l / 2 - 0.5, 6); for (const z of [-0.3, 0, 0.3]) k.post(M, 0.035, 4.2, -w / 2 - 0.4, 0, -l / 2 + 1 + z, 6);
  // water in stacks, gas bottles in their cage, a drinks machine, a bench
  const f = w / 2 + 0.75; for (let i = 0; i < 3; i++) for (let j = 0; j < 3 - i % 2; j++) k.box(j % 2 ? [0.42, 0.62, 0.78] : [0.5, 0.7, 0.84], 0.55, 0.34, 0.75, f, 0.35 + j * 0.35, -l / 2 + 1.4 + i * 0.82);
  k.box(L.cb, 0.75, 1.85, 0.8, f - 0.1, 0.95, l / 2 - 1.1); k.box(K, 0.02, 1.1, 0.62, f + 0.28, 1.2, l / 2 - 1.1); for (let i = 0; i < 4; i++) k.post([0.75, 0.33, 0.06], 0.16, 0.6, f - 0.1, 0.02, l / 2 - 2.6 - i * 0.38, 8); k.box([0.35, 0.22, 0.13], 0.42, 0.07, 1.7, f + 0.1, 0.46, -l * 0.12); for (const e of [-0.7, 0.7]) k.box(G, 0.36, 0.44, 0.08, f + 0.1, 0.22, -l * 0.12 + e);
  k.done();
  const t = canvasTex('dukkan' + L.i + title, 1024, 72, (g, W2, H2) => { g.fillStyle = L.a; g.fillRect(0, 0, W2, H2); text(g, title, W2 / 2, 38, 42, 'center', L.dark ? '#fff' : '#1c1e20'); }), wd = Math.min(l - 0.4, 11), p = new THREE.Mesh(new THREE.PlaneGeometry(wd, wd * 72 / 1024), signMat(t)); p.position.set(w / 2 + 0.775, h - 0.06, 0); p.rotation.y = Math.PI / 2; o.add(p);
}
// odds and ends of a forecourt: air and water, a lamp or two, trees in tubs
export function extras(cy, o, L, list) { const k = new Kit(cy, o); for (const [kind, x, z] of list) { if (kind === 'hava') { k.box(L.ca, 0.5, 1.3, 0.4, x, 0.65, z); k.box(K, 0.52, 0.3, 0.3, x, 1.05, z); k.box(K, 0.05, 0.9, 0.05, x + 0.3, 0.5, z); } else if (kind === 'lamba') { k.post(M, 0.09, 7, x, 0, z, 8, 0.06); k.box(M, 1.6, 0.09, 0.12, x - 0.7, 7, z); k.box([1, 1, 1], 0.62, 0.1, 0.3, x - 1.3, 6.93, z, cy.mats.lampHead); } else if (kind === 'agac') sprout(k.B, ['cinar', 'mese', 'servi'][L.h % 3], x, -0.1, z, 5.2 + hash(z + L.h) * 1.5, z + L.h); else if (kind === 'saksi') { k.box([0.5, 0.47, 0.42], 0.8, 0.55, 2.2, x, 0.27, z); for (const e of [-0.6, 0.1, 0.7]) sprout(k.B, ['zakkum', 'kocayemis'][L.h % 2], x, 0.42, z + e, 0.95, z + e); } } k.done(); }
export function totemTex(L, name, fit, lines) {
  return canvasTex('totem' + L.i + name, 256, 532, (g, w, h) => { const ink = L.dark ? '#fff' : '#1c1e20'; g.fillStyle = L.a; g.fillRect(0, 0, w, h); g.fillStyle = L.b; g.fillRect(0, 176, w, 9); g.save(); fuelIcon(g, w / 2, 90, 1.7); g.restore(); lines.forEach((x, i) => { g.fillStyle = ink; fit(g, x, w / 2, 226 + i * 44, 40, w - 30, 'center', ink); });
    const P = [['BENZİN', 41 + L.h % 4], ['MOTORİN', 42 + L.h % 5], ['LPG', 21 + L.h % 3]]; P.forEach(([n, v], i) => { const y = 384 + i * 50; g.fillStyle = '#111417'; g.fillRect(12, y - 21, w - 24, 42); text(g, n, 22, y + 1, 24, 'left', '#e8e8e4', 600); text(g, v + ',' + (10 + (L.h * (i + 3)) % 90), w - 22, y + 1, 32, 'right', i === 1 ? '#ffb43a' : '#6ef08a', 700); }); });
}
export function bandTex(L, name, fit) { return canvasTex('sacak' + L.i + name, 1024, 96, (g, w, h) => { const ink = L.dark ? '#fff' : '#1c1e20'; g.fillStyle = L.a; g.fillRect(0, 0, w, h); g.fillStyle = L.b; g.fillRect(0, h - 9, w, 9); fuelIcon(g, 60, 42, 0.72); fit(g, name, w / 2 + 40, 45, 62, w - 190, 'center', ink); }); }
