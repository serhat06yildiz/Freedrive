// The land around the Nordschleife: hills, woods and houses from the surveys, coloured like the picture from the air. Everything about squares and slices is RouteLand's.
import * as THREE from 'three';
import { RouteLand } from './route.js';
import { EIFEL, ID, sizeOf } from './flora.js';
import { hash, ss } from './ring.js';
import { soil } from './ringroad.js';
import { facade } from './facade.js';
import { scenicMats } from './scenic.js';

const { broad: BR, spruce: SP } = EIFEL;
export class RingLand extends RouteLand {
  // near the track the squares are half as large as elsewhere
  _want(x, z, R) { const out = []; for (const w of super._want(x, z, R)) { if (w[2] === 64 && w[3] < 170 && this._nearRoad(w[0], w[1], 64)) { for (const i of [-16, 16]) for (const j of [-16, 16]) out.push([w[0] + i, w[1] + j, 32, Math.hypot(Math.max(0, Math.abs(x - w[0] - i) - 16), Math.max(0, Math.abs(z - w[1] - j) - 16))]); } else out.push(w); } return out.sort((a, b) => a[3] - b[3]); }
  *_piece(cx, cz, size) { this.big = size; return yield* super._piece(cx, cz, size); }      // (far off a wood is as green as its crowns, close by one sees the floor)
  _tint(x, z, y, up, sea, wood, town, farm, a, c) { const k = this._k ??= [0, 0, 0]; this.r.photo.get(x, z, k); soil(k, c); if (this.big > 100) { const w = Math.min(0.94, this._wood(x, z) * 1.5); if (w > 0) { const n = 0.85 + 0.3 * hash(Math.round(x / 9), Math.round(z / 9)); c[0] += (0.05 * n - c[0]) * w; c[1] += (0.082 * n - c[1]) * w; c[2] += (0.034 * n - c[2]) * w; c[3] += (0.9 - c[3]) * w; } } const st = ss(0.86, 0.72, up); if (st > 0) { for (let i = 0; i < 3; i++) c[i] += ([0.24, 0.23, 0.17][i] - c[i]) * st * 0.6; } }
  *_plants(ix, iz) {
    const S = 200, r = this.r, L = { rock: [[], [], [], [], []], flora: [], cars: [] }, F = L.flora, dens = this.cy.opt.dens ?? 1, x0 = ix * S, z0 = iz * S; let n = 0; const keep = dens > 0.9 ? 1 : dens > 0.5 ? 0.86 : 0.62;
    for (const [x, z, h, needle, id] of r.forest.in(x0, z0, x0 + S, z0 + S)) {
      if (++n % 40 === 0) yield; const a = r.road(x, z), q = hash(id, 5); if (a < r.hit.w + 2.2) continue; if (a > 70 && q > keep) continue; const edge = a < 34 || Math.min(this._wood(x, z), this._wood(x + 16, z), this._wood(x - 16, z), this._wood(x, z + 16), this._wood(x, z - 16)) < 0.55, k = needle ? SP[edge ? 1 : 0] : edge && q < 0.85 ? BR[2] : BR[q < 0.5 ? 0 : 1], [, th] = sizeOf(k), y = r.ground(x, z), tall = h < 12 ? 0.8 : 0.94 + 0.12 * q, s = h / th / tall, t = 0.82 + 0.3 * hash(id, 8), g = needle ? [t * 0.9, t * 0.96, t] : [t * (0.9 + 0.22 * hash(id, 6)), t, t * 0.9]; F.push([k, x, y - 0.25, z, s, tall, hash(id, 9) * 6.28, ...g]);
    }
    // what grows at the edge of the wood, behind the rails
    const U = [...ID.maki, ...ID.kocayemis], O = ID.ot; for (let i = 0; i < 90 * dens; i++) { if (i % 30 === 29) yield; const x = x0 + hash(ix * 3.1 + i, iz) * S, z = z0 + hash(iz * 5.7 + i, ix) * S, a = r.road(x, z), w = r.hit.w; if (a > w + 26 || a < w + 1.6) continue; const f = this._wood(x, z); if (hash(i, ix) > f * 1.1 - 0.25) continue; const t = 0.75 + 0.3 * hash(i, 3), low = a < w + 5 && O.length; F.push([low ? O[0] : U[Math.floor(hash(i, 6) * U.length)], x, r.ground(x, z) - 0.12, z, low ? 1.2 + hash(i, 4) : 0.7 + 0.9 * hash(i, 4), 1, hash(i, 5) * 6.28, t * 0.9, t, t * 0.8]); }
    yield; return { L, city: this._homes(x0, z0, x0 + S, z0 + S) };
  }
  _wood(x, z) { const r = this.r, w = r.photo, i = Math.floor((w.M.cx - x) / 10), j = Math.floor((z + w.M.cz) / 10); return i < 0 || j < 0 || i >= 700 || j >= 570 ? 0 : r.wood[j * 700 + i] / 255; }
  // houses: fronts as everywhere else (facade.js), tiled roofs in the colour they have from above
  _homes(x0, z0, x1, z1) {
    const H = this.r.houses, L = H.in(x0, z0, x1, z1); if (!L.length) return []; const W = { p: [], u: [], c: [] }, R = { p: [], u: [], c: [] }, V = H.v, m = H.m, A = [0, 0, 0], B = [0, 0, 0], C = [0, 0, 0], take = (h, t) => { const o = h.at + t * 3; for (const [P, k] of [[A, 0], [B, 1], [C, 2]]) { P[0] = h.x - V[o + k] / 40; P[1] = h.y + V[m + o + k] / 40; P[2] = h.z + V[2 * m + o + k] / 40; } };
    for (const h of L) {
      const wall = [[0.56, 0.535, 0.475], [0.55, 0.55, 0.53], [0.5, 0.445, 0.355], [0.58, 0.565, 0.52], [0.42, 0.405, 0.38], [0.3, 0.17, 0.12]][Math.floor(hash(h.id, 2) * 6)], brick = wall[0] < 0.31, base = Math.min(0, this.r.dem.at(h.x, h.z) - h.y), kind = ((brick ? 7 : hash(h.id, 5) < 0.75 ? 0 : 4) + 1) * 256, num = Math.floor(hash(h.id, 7) * 63) * 64;
      let vol = 0; for (let t = 0; t < h.n; t++) { take(h, t); const [a, b, c] = [A, B, C].map((P) => [P[0] - h.x, P[1] - h.y, P[2] - h.z]); vol += a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0]); } const inside = vol < 0, span = new Map(), plane = () => { const e = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], f = [C[0] - A[0], C[1] - A[1], C[2] - A[2]], n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], l = Math.hypot(...n) || 1, tl = Math.hypot(n[0], n[2]) / l; return { n, l, tl: tl || 1e-6, top: Math.abs(n[1] / l) > 0.3, T: [n[2] / l / (tl || 1), -n[0] / l / (tl || 1)] }; }, at = (q, P) => (P[0] - h.x) * q.T[0] + (P[2] - h.z) * q.T[1], name = (q) => Math.round(Math.atan2(q.n[0], q.n[2]) * 20) * 1000 + Math.round(((A[0] - h.x) * q.n[0] + (A[2] - h.z) * q.n[2]) / q.l * 2);
      for (let t = 0; t < h.n; t++) { take(h, t); const q = plane(); if (q.top) continue; const k = name(q); let s = span.get(k); if (!s) span.set(k, s = [1e9, -1e9]); for (const P of [A, B, C]) { const v = at(q, P); s[0] = Math.min(s[0], v); s[1] = Math.max(s[1], v); } }      // how long each wall is, so that its windows come out even
      for (let t = 0; t < h.n; t++) {
        take(h, t); const q = plane(), K = q.top ? R : W, sp = q.top ? null : span.get(name(q)), len = sp ? sp[1] - sp[0] : 1, bays = len < 2.2 ? 0 : Math.max(1, Math.round(len / 3.1));
        for (const P of (q.top ? q.n[1] < 0 : inside) ? [A, C, B] : [A, B, C]) { const low = P[1] - h.y < 0.05, v = at(q, P); K.p.push(P[0], P[1] + (low && !q.top ? base - 0.4 : 0), P[2]); if (q.top) { K.u.push(v / 3, q.tl < 0.15 ? ((P[0] - h.x) * q.T[1] - (P[2] - h.z) * q.T[0]) / 3 : (P[1] - h.y) / q.tl / 3); const d = (c, k) => Math.min(0.3, c * 0.95) * k * 0.86 + 0.12; K.c.push(d(h.roof[0], 6.1), d(h.roof[1], 17), d(h.roof[2], 32)); } else { if (bays) K.u.push((v - sp[0]) / len * bays + kind, Math.max(0, (P[1] - h.y) / 2.9) + num); else K.u.push(0, 0); K.c.push(...wall); } }
      }
    }
    const mesh = (K, mt) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(K.p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(K.u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(K.c, 3)); g.computeVertexNormals(); return [g, mt, { shadow: true }]; }; return [W.p.length && mesh(W, facade()), R.p.length && mesh(R, scenicMats(this.cy).tile)].filter(Boolean);
  }
}
