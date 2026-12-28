// The land around the Nordschleife: hills, woods and houses from the surveys, coloured like the picture from the air. Everything about squares and slices is RouteLand's.
import * as THREE from 'three';
import { RouteLand } from './route.js';
import { EIFEL, ID, sizeOf } from './flora.js';
import { hash, ss } from './ring.js';
import { soil } from './ringroad.js';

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
  // houses: walls with windows, roofs in the colour they have from above
  _homes(x0, z0, x1, z1) {
    const H = this.r.houses, L = H.in(x0, z0, x1, z1); if (!L.length) return []; const p = [], u = [], c = [], q = [], v = [], V = H.v, m = H.m, A = [0, 0, 0], B = [0, 0, 0], C = [0, 0, 0]; void q; void v;
    for (const h of L) {
      const wall = [[0.8, 0.77, 0.69], [0.78, 0.78, 0.76], [0.74, 0.66, 0.52], [0.82, 0.8, 0.74], [0.62, 0.6, 0.57]][Math.floor(hash(h.id, 2) * 5)], base = Math.min(0, this.r.dem.at(h.x, h.z) - h.y);
      for (let t = 0; t < h.n; t++) {
        const o = h.at + t * 3; for (const [P, k] of [[A, 0], [B, 1], [C, 2]]) { P[0] = h.x - V[o + k] / 40; P[1] = h.y + V[m + o + k] / 40; P[2] = h.z + V[2 * m + o + k] / 40; }
        const e = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], f = [C[0] - A[0], C[1] - A[1], C[2] - A[2]], n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], l = Math.hypot(...n) || 1, top = Math.abs(n[1] / l) > 0.3, T = [n[2] / l, -n[0] / l], tl = Math.hypot(...T) || 1;
        for (const P of (top ? n[1] : 1) < 0 ? [A, C, B] : [A, B, C]) { const low = P[1] - h.y < 0.05; p.push(P[0], P[1] + (low && !top ? base - 0.4 : 0), P[2]); if (top) { u.push(0.1, 0.1); const k = 2.1; c.push(h.roof[0] * k + 0.02, h.roof[1] * k + 0.02, h.roof[2] * k + 0.02); } else { u.push((P[0] * T[0] + P[2] * T[1]) / tl / 3, (P[1] - h.y) / 2.9 + 0.02); const s = 0.8 + 0.2 * Math.min(1, (P[1] - h.y) / 3); c.push(wall[0] * s, wall[1] * s, wall[2] * s); } }
      }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.computeVertexNormals(); return [[g, RingLand.wall(this.cy), { shadow: true }]];
  }
  static wall(cy) { let m = RingLand._m; if (!m) { m = RingLand._m = cy.mats.house.clone(); m.side = THREE.DoubleSide; cy.registerMats([m]); } return m; }
}
