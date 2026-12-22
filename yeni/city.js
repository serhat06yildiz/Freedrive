// The towns along a route, street by street, from the detailed map tiles (route-data.js, fetchCity). The map gives the
// skeleton: every street, its name, every building's outline and, where someone noted it, its height. What it does not know
// (facades, storeys, roofs, shops, and houses where nobody drew any) is filled in by the kind of place, region by region.
//   City         where it is town, the buildings, what one bumps into, the way back to the route, and the pictures of it
//   StreetCars   parked cars and a little traffic on the streets around the player
import * as THREE from 'three';
import { TX, TY } from './route-data.js';
import { covered } from './sideroads.js';
import { mats as urbanMats, SHOPS } from './urban.js';
import { scenicMats } from './scenic.js';

const ST = 8, G = 24, hash = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, lerp = (a, b, t) => a + (b - a) * t;
const hv = (x, y) => hash(x * 1.31 + y * 57.77), vn = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = ss(0, 1, x - i), v = ss(0, 1, y - j); return lerp(lerp(hv(i, j), hv(i + 1, j), u), lerp(hv(i, j + 1), hv(i + 1, j + 1), u), v); };
export const WALK = 1.9;           // width of a pavement

export class City {
  // positions in here are fixed ones: world x + rt.ox, world z + rt.oz (see Route.shift)
  constructor(rt, raw) {
    this.rt = rt; this.raw = raw; this.W = new Map(); this.cnt = new Map(); this.B = []; this.grid = new Map();
    const abs = (l) => { const p = rt.toWorld(l); return [p[0] + rt.ox, p[1] + rt.oz]; };
    for (const b of raw.buildings) this._add(b.ring.map(abs), b.h, b.y0);
    for (const p of raw.pois) { const [x, z] = abs(p.at); let best = null, bd = 26; for (const b of this.around(x, z, 1)) { const d = this._dist(b, x, z); if (d < bd && b.area > 60) { bd = d; best = b; } } if (best) best.kind = p.kind; }
    raw.names = raw.names.map((n) => ({ name: n.name, line: n.line.map(abs) }));
  }
  _add(P, h, y0 = 0, made = false) {
    const Q = P.filter((p, i) => { const a = P[(i + P.length - 1) % P.length], b = P[(i + 1) % P.length]; return Math.hypot(p[0] - a[0], p[1] - a[1]) > 0.4 && Math.abs((p[0] - a[0]) * (b[1] - p[1]) - (b[0] - p[0]) * (p[1] - a[1])) > 0.35; }); if (Q.length < 3 || Q.length > 60) return null;
    let A = 0, cx = 0, cz = 0; for (let i = 0; i < Q.length; i++) { const a = Q[i], b = Q[(i + 1) % Q.length]; A += a[0] * b[1] - b[0] * a[1]; cx += a[0]; cz += a[1]; } A /= 2; if (Math.abs(A) < 16 || Math.abs(A) > 60000) return null; if (A < 0) Q.reverse(); cx /= Q.length; cz /= Q.length;
    let r = 0; for (const p of Q) r = Math.max(r, Math.hypot(p[0] - cx, p[1] - cz)); const b = { P: Q, cx, cz, r, area: Math.abs(A), h, y0, made, kind: '', seed: hash(cx * 0.37 + cz * 0.71), id: this.B.length }; this.B.push(b);
    const c = Math.floor(cx / 100) * 100003 + Math.floor(cz / 100); this.cnt.set(c, (this.cnt.get(c) || 0) + 1);
    for (let i = Math.floor((cx - r - 2) / G); i <= Math.floor((cx + r + 2) / G); i++) for (let j = Math.floor((cz - r - 2) / G); j <= Math.floor((cz + r + 2) / G); j++) { const k = i * 100003 + j, l = this.grid.get(k); if (l) l.push(b); else this.grid.set(k, [b]); }
    return b;
  }
  *around(X, Z, n = 0) { const i0 = Math.floor(X / G), j0 = Math.floor(Z / G), seen = n ? new Set() : null; for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) for (const b of this.grid.get((i0 + i) * 100003 + j0 + j) || []) { if (seen) { if (seen.has(b)) continue; seen.add(b); } yield b; } }
  // distance from a point to a building's wall, negative inside; the outward direction there in this.nx, this.nz
  _dist(b, X, Z) {
    const P = b.P, n = P.length; let d = 1e18, inn = false;
    for (let i = 0, j = n - 1; i < n; j = i++) { const a = P[j], c = P[i], ux = c[0] - a[0], uz = c[1] - a[1], t = Math.min(1, Math.max(0, ((X - a[0]) * ux + (Z - a[1]) * uz) / (ux * ux + uz * uz + 1e-9))), dx = X - a[0] - ux * t, dz = Z - a[1] - uz * t, q = dx * dx + dz * dz; if (q < d) { d = q; this.nx = dx; this.nz = dz; } if ((c[1] > Z) !== (a[1] > Z) && X < (a[0] - c[0]) * (Z - c[1]) / (a[1] - c[1]) + c[0]) inn = !inn; }
    d = Math.sqrt(d); const k = (inn ? -1 : 1) / (d || 1); this.nx *= k; this.nz *= k; return inn ? -d : d;
  }
  // is there a building within pad metres? (fixed position)
  blocked(X, Z, pad = 0) { for (const b of this.around(X, Z)) if (Math.hypot(b.cx - X, b.cz - Z) < b.r + pad && this._dist(b, X, Z) < pad) return b; return null; }
  // what a round thing of radius r at a world point runs into: [nx, nz, how deep] or null
  hit(x, z, r) { const X = x + this.rt.ox, Z = z + this.rt.oz; let o = null; for (const b of this.around(X, Z)) { if (Math.hypot(b.cx - X, b.cz - Z) > b.r + r) continue; const q = r - this._dist(b, X, Z); if (q > 0 && (!o || q > o[2])) o = [this.nx, this.nz, q]; } return o; }
  inside(X, Z) { const m = this.rt.pl.from([-X, Z]), z = this.raw.z; return this.raw.tiles.has(Math.floor(TX(m[0], z)) + '/' + Math.floor(TY(m[1], z))); }
  // how much of a town it is at a world point, 0..1
  _cell(i, j) { const k = i * 100003 + j; let v = this.W.get(k); if (v === undefined) { const X = (i + 0.5) * 100, Z = (j + 0.5) * 100; v = 0; if (this.inside(X, Z)) v = Math.max(ss(0.3, 0.6, this.rt.cover(X - this.rt.ox, Z - this.rt.oz, this._o ??= new Float32Array(6))[2]), Math.min(1, (this.cnt.get(k) || 0) / 4)); this.W.set(k, v); } return v; }
  w(x, z) { const u = (x + this.rt.ox) / 100 - 0.5, v = (z + this.rt.oz) / 100 - 0.5, i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j; return lerp(lerp(this._cell(i, j), this._cell(i + 1, j), f), lerp(this._cell(i, j + 1), this._cell(i + 1, j + 1), f), g); }

  // ---------------------------------------------------------------- once the streets are laid (sideroads.js)
  finish() {
    const rt = this.rt; this.R = rt.others.filter((r) => r.city); this._names(); this._clear(); this._fill(); this._nav(); this._cells();
  }
  _names() {
    const H = new Map(), C = 40; for (const n of this.raw.names) for (let i = 1; i < n.line.length; i++) { const a = n.line[i - 1], b = n.line[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]), m = Math.max(1, Math.ceil(L / 14)); for (let k = 0; k <= m; k++) { const x = a[0] + (b[0] - a[0]) * k / m, z = a[1] + (b[1] - a[1]) * k / m, q = Math.floor(x / C) * 100003 + Math.floor(z / C), l = H.get(q); const e = [x, z, n.name]; if (l) l.push(e); else H.set(q, [e]); } }
    this.nameAt = (X, Z, far = 12) => { let b = far, o = ''; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const e of H.get((Math.floor(X / C) + i) * 100003 + Math.floor(Z / C) + j) || []) { const d = Math.hypot(e[0] - X, e[1] - Z); if (d < b) { b = d; o = e[2]; } } return o; };
    for (const r of this.R) { const V = {}; for (const f of [0.25, 0.5, 0.75]) { const i = Math.round((r.x.length - 1) * f), n = this.nameAt(r.x[i] + this.rt.ox, r.z[i] + this.rt.oz); if (n) V[n] = (V[n] || 0) + 1; } r.name = Object.keys(V).sort((a, b) => V[b] - V[a])[0] || ''; }
  }
  // a building the streets as laid out here would run through is left out
  _clear() {
    const rt = this.rt, bad = new Set(), test = (x, z, w) => { for (const b of this.around(x + rt.ox, z + rt.oz)) if (!bad.has(b) && Math.hypot(b.cx - x - rt.ox, b.cz - z - rt.oz) < b.r + w && this._dist(b, x + rt.ox, z + rt.oz) < w) bad.add(b); };
    for (const r of this.R) for (let i = 0; i < r.x.length; i++) test(r.x[i], r.z[i], r.hw - 0.3); for (let s = 0; s <= rt.len; s += 6) for (const sg of [1, -1]) { const h = rt.half(s, sg); for (let d = 0; d <= h; d += 4) { const p = rt.side(s, sg * Math.min(h, d)); test(p[0], p[1], 0.6); } }
    if (bad.size) { this.B = this.B.filter((b) => !bad.has(b)); for (const [k, l] of this.grid) if (l.some((b) => bad.has(b))) this.grid.set(k, l.filter((b) => !bad.has(b))); for (const b of bad) { const c = Math.floor(b.cx / 100) * 100003 + Math.floor(b.cz / 100); this.cnt.set(c, this.cnt.get(c) - 1); } } this.dropped = bad.size;
  }
  // town on the map, but hardly a building drawn there: rows of houses along the real streets, of the kind that stands there
  _fill() {
    const rt = this.rt, real = new Map(this.cnt), few = (X, Z) => { let n = 0; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) n += real.get((Math.floor(X / 100) + i) * 100003 + Math.floor(Z / 100) + j) || 0; return n < 7; };
    const clear = (x, z, w, d, th) => { const c = Math.cos(th), s = Math.sin(th); for (const u of [-1, 0, 1]) for (const v of [-1, 0, 1]) { const X = x + s * u * w / 2 + c * v * d / 2, Z = z + c * u * w / 2 - s * v * d / 2; if (this.blocked(X + rt.ox, Z + rt.oz, 2.2)) return false; if (rt.road(X, Z) < rt.hit.w + 2.4) return false; } return true; };
    this.made = 0; for (const r of this.R) { if (r.cls === 'motorway' || r.cls === 'trunk' || r.ramp) continue; for (const sg of [1, -1]) { let next = 6; for (let i = 1; i < r.x.length - 1; i++) {
      const at = i * ST; if (at < next || r.br[i] || this.made > 5000) continue; const X = r.x[i] + rt.ox, Z = r.z[i] + rt.oz; if (!few(X, Z)) { next = at + 30; continue; } if (this.w(r.x[i], r.z[i]) < 0.5) continue;
      const q = hash(X * 0.31 + Z * 0.17 + sg), nb = vn(X / 260, Z / 260), big = nb > 0.45, w = big ? 15 + q * 9 : 10 + q * 5, d = big ? 13 + q * 4 : 9 + q * 3, off = r.hw + WALK + (big ? 4 : 5) + d / 2, th = r.th[i], c = Math.cos(th), s = Math.sin(th), x = r.x[i] + c * off * sg, z = r.z[i] - s * off * sg;
      if (!clear(x, z, w, d, th)) { next = at + 6; continue; } const P = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => [x + rt.ox + s * u * w / 2 + c * v * d / 2, z + rt.oz + c * u * w / 2 - s * v * d / 2]); if (this._add(P, 5, 0, true)) this.made++; next = at + w + (big ? 5 : 7) + q * 8;
    } } }
  }
  // how many storeys, and what stands there, when the map does not say
  kind(b) {
    if (b.fl) return b; const rt = this.rt, x = b.cx - rt.ox, z = b.cz - rt.oz, nb = vn(b.cx / 260 + 7, b.cz / 260), known = b.h && Math.abs(b.h - 5) > 0.01; let c = 0; for (const p of rt.places) if (p.kind === 'city' || p.kind === 'town') { const w = p.w ??= rt.toWorld(p.at); c = Math.max(c, 1 - ss(900, p.kind === 'city' ? 6000 : 1500, Math.hypot(w[0] - x, w[1] - z))); }
    b.fl = known ? Math.max(1, Math.round(b.h / 3.1)) : b.area < 60 ? 1 : b.area < 150 ? 2 + (b.seed < 0.3 ? 1 : 0) + Math.round(c * 2) : b.area < 340 ? 3 + Math.floor(3 * nb + b.seed * 0.8 + c * 2) : b.area < 1000 ? 4 + Math.floor(7 * nb + b.seed * 1.2 + c * 2) : b.area < 2600 ? 3 + Math.floor(3 * b.seed) : 2;
    b.H = b.fl * (b.area > 1000 && b.fl < 4 ? 3.9 : 3.05) + (b.fl > 2 ? 0.4 : 0); b.roof = b.P.length === 4 && b.area < 420 && b.fl < 7 && (b.fl < 3 || b.seed * 7 % 1 < 0.62) ? 'tile' : 'flat'; return b;
  }

  // ---------------------------------------------------------------- the way back
  // Worked out once for all streets: from every spot the distance to the nearest place where one can turn onto the route, and the next spot on the way there
  _nav() {
    const rt = this.rt, R = this.R; let N = 0; for (const r of R) { r.g0 = N; N += r.x.length; } const D = this.D = new Float32Array(N).fill(1e9), nx = this.next = new Int32Array(N).fill(-1), S = this.exit = new Float32Array(N).fill(-1), own = this.of = new Int32Array(N), LN = new Map(), link = (a, b) => { for (const [p, q] of [[a, b], [b, a]]) { const l = LN.get(p); if (!l) LN.set(p, [q]); else if (!l.includes(q)) l.push(q); } };
    R.forEach((r, k) => own.fill(k, r.g0, r.g0 + r.x.length)); const cells = new Map(), C = 12; R.forEach((r) => { for (let i = 0; i < r.x.length; i++) { const k = Math.floor(r.x[i] / C) * 100003 + Math.floor(r.z[i] / C), l = cells.get(k); if (l) l.push(r.g0 + i); else cells.set(k, [r.g0 + i]); } });
    for (const r of R) { const n = r.x.length; for (let i = 0; i < n; i++) { const end = i === 0 || i === n - 1, far = end ? 9.5 : 5.8, best = new Map(); for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) for (const g of cells.get((Math.floor(r.x[i] / C) + u) * 100003 + Math.floor(r.z[i] / C) + v) || []) { const q = R[own[g]]; if (q === r) continue; const j = g - q.g0, d = Math.hypot(q.x[j] - r.x[i], q.z[j] - r.z[i]); if (d > far || Math.abs(q.y[j] - r.y[i]) > 2.4) continue; const b = best.get(q); if (!b || d < b[0]) best.set(q, [d, g]); } for (const [, g] of best.values()) link(r.g0 + i, g); } }
    this.links = LN; const H = [], up = (d, g) => { let i = H.length; H.push([d, g]); while (i) { const p = (i - 1) >> 1; if (H[p][0] <= H[i][0]) break; [H[p], H[i]] = [H[i], H[p]]; i = p; } }, pop = () => { const t = H[0], l = H.pop(); if (H.length) { H[0] = l; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= H.length) break; if (c + 1 < H.length && H[c + 1][0] < H[c][0]) c++; if (H[i][0] <= H[c][0]) break; [H[c], H[i]] = [H[i], H[c]]; i = c; } } return t; };
    const put = (g, d, to, s) => { if (d < D[g]) { D[g] = d; nx[g] = to; S[g] = s; up(d, g); } };
    for (const r of R) { for (const m of r.meet) if (m.how === 'level') put(r.g0 + m.i, m.end && m.side > 0 && rt.lay(rt.divd, m.s) > 0.4 ? 500 : 0, -2, m.s); if (r.tip) put(r.g0 + r.tip.i, 0, -2, r.tip.s); }
    while (H.length) { const [d, g] = pop(); if (d > D[g]) continue; const r = R[own[g]], i = g - r.g0; if (i > 0) put(g - 1, d + ST, g, S[g]); if (i < r.x.length - 1) put(g + 1, d + ST * (r.one ? 6 : 1), g, S[g]); for (const q of LN.get(g) || []) put(q, d + 6, g, S[g]); }
  }
  // from a spot on a street: { d: metres to the route, aim: a world point some way along, s: where one gets back on }
  guide(st, ahead = 26) { if (st.q.r.g0 === undefined) return null; let g = st.q.r.g0 + st.q.i, d = this.D[g]; if (d > 1e8) return null; let k = 0; const s = this.exit[g]; while (k < ahead && this.next[g] >= 0) { g = this.next[g]; k += ST; } const r = this.R[this.of[g]], i = g - r.g0, o = this._gd ??= { aim: [0, 0] }; o.d = d; o.s = s; o.aim[0] = r.x[i]; o.aim[1] = r.z[i]; o.last = this.next[g] < 0; return o; }
  way(st, n = 60) { if (st.q.r.g0 === undefined) return null; let g = st.q.r.g0 + st.q.i; const o = []; for (let k = 0; k < n && g >= 0; k++) { const r = this.R[this.of[g]], i = g - r.g0; o.push([r.x[i], r.z[i]]); g = this.next[g]; } return o; }

  // ---------------------------------------------------------------- what a car or a shoe stands on
  // the street at a world point: { y, t: metres past the edge of the asphalt (negative on it), lat, q } or null; y0: about how high one is, where streets cross over one another
  street(x, z, y0 = null, reach = 2.4) {
    const cx = Math.floor(x / 48), cz = Math.floor(z / 48), C = this.rt.cells2, o = this._st ??= {}; let W = 0, Y = 0; o.t = 1e9; o.q = null;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const q of C.get((cx + i) * 100003 + cz + j) || []) {
      const dx = x - q.x, dz = z - q.z, al = dx * q.sn + dz * q.cs, a = Math.abs(al); if (a > ST * 0.5 + 0.9) continue; const lat = dx * q.cs - dz * q.sn, t = Math.abs(lat) - q.w + 0.7; if (t > (q.br ? 0.5 : reach)) continue;
      const y = q.y + q.sl * al; if (y0 !== null && Math.abs(y - y0) > 2.7) continue; const w = (t < 0 ? 0.02 + Math.min(1, -t / 1.6) : 0.02 * Math.max(0.001, 1 - t / reach)) * Math.max(0.02, 1 - a / (ST * 0.5 + 0.95)); W += w; Y += w * y; if (t < o.t) { o.t = t; o.q = q; o.lat = lat; o.al = al; }
    }
    if (!o.q) return null; o.y = Y / W + 0.12 * ss(0, 0.3, o.t); return o;
  }

  // ---------------------------------------------------------------- pictures: one 200 m square at a time, for RouteLand
  _cells() { const M = this.cell = new Map(), put = (X, Z, k, v) => { const c = Math.floor(X / 200) * 100003 + Math.floor(Z / 200); let o = M.get(c); if (!o) M.set(c, o = { S: [], B: [] }); o[k].push(v); }; const rt = this.rt; for (const r of this.R) for (let i = 0; i < r.x.length - 1; i++) put((r.x[i] + r.x[i + 1]) / 2 + rt.ox, (r.z[i] + r.z[i + 1]) / 2 + rt.oz, 'S', [r, i]); for (const b of this.B) put(b.cx, b.cz, 'B', b); }
  // ax, az: the square's fixed number; L: RouteLand's plant lists (street trees go there). Returns [[geometry, material, { near, shadow, order }], ...]
  *build(cy, ax, az, L) {
    const c = this.cell.get(ax * 100003 + az); if (!c) return []; const rt = this.rt, M = cy.mats, U = urbanMats(cy), T = scenicMats(cy), K = new Map(), buf = (k) => { let b = K.get(k); if (!b) K.set(k, b = { p: [], u: [], c: [], i: [], n: 0 }); return b; };
    // ---- streets
    const P = (r, f, d, h) => { const i = Math.min(r.x.length - 2, Math.max(0, Math.floor(f))), t = f - i, th = r.th[i] + Math.atan2(Math.sin(r.th[i + 1] - r.th[i]), Math.cos(r.th[i + 1] - r.th[i])) * t, a = r.x[i] + (r.x[i + 1] - r.x[i]) * t, b = r.z[i] + (r.z[i + 1] - r.z[i]) * t; return [a + Math.cos(th) * d, r.y[i] + (r.y[i + 1] - r.y[i]) * t + h, b - Math.sin(th) * d]; };
    const strip = (k, r, a, b, prof, uv) => { const B = buf(k), F = [a]; for (let f = Math.floor(a) + 1; f < b; f++) F.push(f); F.push(b); const m = prof.length; F.forEach((f, q) => { for (const [d, h, s = 1] of prof) { const v = P(r, f, d, h); B.p.push(v[0], v[1], v[2]); const e = uv ? uv(f, d) : [d / 5, f * ST / 5]; B.u.push(e[0], e[1]); B.c.push(s, s, s); } if (q) for (let e = 0; e < m - 1; e++) { const o = B.n + (q - 1) * m + e, w = o + m; B.i.push(o, w, o + 1, o + 1, w, w + 1); } }); B.n += F.length * m; };
    let done = 0; for (const [r, i] of c.S) {
      const hw = r.hw, up = 0.012 + (r.id % 7) * 0.003, br = r.br[i] && r.br[i + 1], n = r.x.length; strip('road', r, i, i + 1, [[-hw, up], [hw, up]], (f, d) => [-d / 15.8, f * ST / 24]);
      const free = (f, d) => { const v = P(r, f, d, 0); return !covered(rt, v[0], v[2], v[1], r.id); }, wd = this.w(r.x[i], r.z[i]);
      for (const sg of [1, -1]) {
        if (br) { strip('concrete', r, i, i + 1, sg > 0 ? [[hw + 0.7, -1.3], [hw + 0.7, 0.95], [hw + 0.4, 0.95], [hw + 0.3, 0]] : [[-hw - 0.3, 0], [-hw - 0.4, 0.95], [-hw - 0.7, 0.95], [-hw - 0.7, -1.3]]); continue; }
        // the pavement, two metres at a time, wherever no other street runs; a verge along main roads and ramps
        if (r.cls === 'service') continue; const walk = wd > 0.35 && !r.ramp && r.cls !== 'trunk' && r.cls !== 'motorway'; let a = -1; for (let k = 0; k <= 4; k++) { const ok = k < 4 && free(i + (k + 0.5) / 4, sg * (hw + 0.35)) && free(i + (k + 0.5) / 4, sg * (hw + WALK - 0.2)); if (ok && a < 0) a = k; if (a >= 0 && !ok) {
          const f0 = i + a / 4, f1 = i + k / 4; if (walk) { for (const e of [[[hw - 0.02, 0], [hw + 0.02, 0.13]], [[hw + 0.02, 0.13], [hw + WALK, 0.12]], [[hw + WALK, 0.12], [hw + WALK + 0.15, -0.8]]]) { const q = e.map(([d, h]) => [d * sg, h]); if (sg < 0) q.reverse(); strip('pave', r, f0, f1, q); } } else { const q = [[hw - 0.05, 0, 0.36], [hw + 0.9, -0.03, 0.42], [hw + 2.6, -0.5, 0.36]].map(([d, h, s]) => [d * sg, h, s]); if (sg < 0) q.reverse(); strip('dirt', r, f0, f1, q); } a = -1; } }
      }
      if (br) strip('concrete', r, i, i + 1, [[-hw - 0.7, -1.3], [hw + 0.7, -1.3]]);
      if (!r.one && !r.ramp && hw > 3.9 && i % 2 === 0 && free(i + 0.3, 0)) strip('white', r, i, i + 0.45, [[-0.07, up + 0.02], [0.07, up + 0.02]]);
      if (r.one && !r.ramp && hw > 3.9 && i % 2 === 0) for (const d of hw > 4.6 ? [-hw / 3, hw / 3] : [0]) if (free(i + 0.3, d)) strip('white', r, i, i + 0.45, [[d - 0.07, up + 0.02], [d + 0.07, up + 0.02]]);
      // a zebra crossing before a junction
      if (wd > 0.5 && hw > 3.2 && !r.ramp && !br && (i === 1 || i === n - 3) && n > 8) { const f = i === 1 ? 1.35 : n - 2.75; if (free(f, 0) && free(f + 0.35, 0)) for (let d = -hw + 0.7; d < hw - 0.3; d += 0.95) strip('white', r, f, f + 0.35, [[d - 0.24, up + 0.021], [d + 0.24, up + 0.021]]); }
      // lamps, street trees
      if (wd > 0.4 && !br && r.cls !== 'service') {
        const sg = (i >> 2) % 2 ? 1 : -1; if (i % 4 === 2 && free(i, sg * (hw + 0.6))) { const a = P(r, i, sg * (hw + 0.55), 0), b = P(r, i, sg * (hw - 0.9), 0), y = a[1], box = (k, x, y0, z, sx, sy, sz) => { const B = buf(k); for (const [ux, uz] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) { const X = x + ux * sx, Z = z + uz * sz, vx = uz * sx, vz = -ux * sz; for (const [e, h] of [[-1, 0], [1, 0], [1, sy], [-1, sy]]) { B.p.push(X + vx * e, y0 + h, Z + vz * e); B.u.push(0, 0); B.c.push(1, 1, 1); } B.i.push(B.n, B.n + 1, B.n + 2, B.n, B.n + 2, B.n + 3); B.n += 4; } }; box('post', a[0], y - 0.2, a[2], 0.07, 6.4, 0.07); box('post', (a[0] + b[0]) / 2, y + 6.1, (a[2] + b[2]) / 2, Math.abs(a[0] - b[0]) / 2 + 0.05, 0.1, Math.abs(a[2] - b[2]) / 2 + 0.05); box('lampHead', b[0], y + 6.0, b[2], 0.22, 0.12, 0.22); const B = buf('pool'); for (const [e, h] of [[-5, -5], [5, -5], [5, 5], [-5, 5]]) { B.p.push(b[0] + e, y + 0.17, b[2] + h); B.u.push(e / 10 + 0.5, h / 10 + 0.5); B.c.push(1, 1, 1); } B.i.push(B.n, B.n + 2, B.n + 1, B.n, B.n + 3, B.n + 2); B.n += 4; }
        for (const s2 of [1, -1]) { const h = hash((r.x[i] + rt.ox) * 0.7 + (r.z[i] + rt.oz) * 1.3 + s2); if (h < 0.3 && free(i + 0.5, s2 * (hw + 1.4)) && L) { const p = P(r, i + 0.5, s2 * (hw + 1.35), 0); (h < 0.05 && rt.med > 0.4 ? L.cyp : L.broad).push([p[0], p[1] - 0.05, p[2], 0.42 + h, h * 130, 0.85 + h]); } }
      }
      if (++done % 10 === 0) yield;
    }
    yield;
    // ---- buildings
    const PAL = rt.med > 0.5 ? [[0.95, 0.94, 0.9], [0.93, 0.9, 0.82], [0.9, 0.88, 0.84], [0.95, 0.88, 0.76]] : [[0.86, 0.8, 0.68], [0.9, 0.86, 0.76], [0.78, 0.76, 0.72], [0.88, 0.74, 0.6], [0.84, 0.82, 0.8], [0.76, 0.66, 0.56], [0.9, 0.82, 0.62]];
    for (const b of c.B) {
      this.kind(b); const Q = b.P.map((p) => [p[0] - rt.ox, p[1] - rt.oz]), n = Q.length; let lo = 1e9, hi = -1e9; for (const p of Q) { const y = rt.ground(p[0], p[1], 6); lo = Math.min(lo, y); hi = Math.max(hi, y); } const y0 = lerp(lo, hi, 0.7) + 0.1, y1 = y0 + b.H, dn = lo - 1.2, h = (k) => hash(b.seed * 917.3 + k), nb = Math.floor(vn(b.cx / 170, b.cz / 170) * PAL.length * 0.999), C = PAL[h(1) < 0.45 ? nb : Math.floor(h(2) * PAL.length)], shade = 0.86 + 0.14 * h(3);
      if (b.kind === 'cami') { this._mosque(b, Q, y0, dn, buf); if (++done % 6 === 0) yield; continue; }
      const flat = b.roof === 'flat', par = flat ? 0.8 : 0, st = rt.med > 0.4 && b.fl < 6 ? Math.floor(h(4) * 3) : h(4) < 0.55 ? 2 : 1, W = buf('fac' + st), base = buf('plain'); let main = false; { const q = rt.road(b.cx - rt.ox, b.cz - rt.oz); void q; }
      const near = this._front(b), shop = near && near.big && b.fl > 2 && b.area > 90 && h(5) < 0.75 ? 3.4 : 0; void main; let long = 0, li = 0;
      for (let i = 0; i < n; i++) { const a = Q[i], e = Q[(i + 1) % n], len = Math.hypot(e[0] - a[0], e[1] - a[1]); if (len > long) { long = len; li = i; } if (len < 0.2) continue;
        const nx = (e[1] - a[1]) / len, nz = -(e[0] - a[0]) / len, wall = (B, ya, yb, u0, u1, v0, v1, col, out = 0) => { B.p.push(a[0] + nx * out, ya, a[1] + nz * out, a[0] + nx * out, yb, a[1] + nz * out, e[0] + nx * out, ya, e[1] + nz * out, e[0] + nx * out, yb, e[1] + nz * out); B.u.push(u0, v0, u0, v1, u1, v0, u1, v1); for (let k = 0; k < 4; k++) B.c.push(col[0], col[1], col[2]); B.i.push(B.n, B.n + 1, B.n + 2, B.n + 2, B.n + 1, B.n + 3); B.n += 4; };
        const bays = len < 2.2 ? 0 : Math.max(1, Math.round(len / 3.1)), o = Math.floor(h(20 + i) * 4), low = y0 + shop, k = [C[0] * shade, C[1] * shade, C[2] * shade]; wall(base, dn, y0 + 0.35, 0, 0, 0, 0, [0.42, 0.4, 0.38], 0.02);
        wall(W, low + (shop ? 0 : 0), y1, bays ? o : 0.02, bays ? o + bays : 0.1, 0, bays ? Math.max(1, b.fl - (shop ? 1 : 0)) : 0.1, k); if (par) wall(base, y1, y1 + par, 0, 0, 0, 0, [k[0] * 0.92, k[1] * 0.92, k[2] * 0.92]);
        if (shop) { const f = near.nx * nx + near.nz * nz > 0.6 && len > 5; wall(base, y0, low, 0, 0, 0, 0, [k[0] * 0.75, k[1] * 0.75, k[2] * 0.75]); if (f) { const m = Math.max(1, Math.round(len / 7)); wall(buf('shop'), y0 + 0.15, y0 + 2.7, 0, m * 2, 0, 1, [1, 1, 1], 0.05); for (let q = 0; q < m; q++) { const t0 = (q + 0.06) / m, t1 = (q + 0.94) / m, row = Math.floor(h(40 + i * 7 + q) * SHOPS.length), B = buf('sign'), X = (t) => a[0] + (e[0] - a[0]) * t + nx * 0.12, Z = (t) => a[1] + (e[1] - a[1]) * t + nz * 0.12, v0 = 1 - (row + 1) / SHOPS.length, v1 = 1 - row / SHOPS.length; B.p.push(X(t0), y0 + 2.68, Z(t0), X(t0), y0 + 3.42, Z(t0), X(t1), y0 + 2.68, Z(t1), X(t1), y0 + 3.42, Z(t1)); B.u.push(1, v0, 1, v1, 0, v0, 0, v1); for (let g = 0; g < 4; g++) B.c.push(1, 1, 1); B.i.push(B.n, B.n + 1, B.n + 2, B.n + 2, B.n + 1, B.n + 3); B.n += 4; } } }
        // bays with balconies: one box up the front of each
        if (b.fl > 3 && len > 9 && h(60 + i) < 0.8) { const m = Math.max(1, Math.floor(len / 9)), dp = 1.15, bw = 2.9; for (let q = 0; q < m; q++) { const t = (q + 0.5) / m, X = a[0] + (e[0] - a[0]) * t, Z = a[1] + (e[1] - a[1]) * t, ux = -nz, uz = nx, y2 = y0 + Math.max(shop, 3.05), y3 = y1 - (h(70) < 0.5 ? 0 : 3.05), fl = Math.round((y3 - y2) / 3.05); if (fl < 1) break; const B = buf('fac2'), kk = [k[0] * 0.93, k[1] * 0.93, k[2] * 0.93], c4 = [[-bw / 2, 0], [-bw / 2, dp], [bw / 2, dp], [bw / 2, 0]].map(([s, d]) => [X - ux * s + nx * d, Z - uz * s + nz * d]); for (let g = 0; g < 3; g++) { const p = c4[g], r = c4[g + 1], u = g === 1 ? 1 : 0.05; B.p.push(p[0], y2, p[1], p[0], y3, p[1], r[0], y2, r[1], r[0], y3, r[1]); B.u.push(0, 0, 0, fl, u, 0, u, fl); for (let e2 = 0; e2 < 4; e2++) B.c.push(...kk); B.i.push(B.n, B.n + 1, B.n + 2, B.n + 2, B.n + 1, B.n + 3); B.n += 4; } const E = buf('plain'); for (const [y, f] of [[y3, 0], [y2, 1]]) { for (const p of c4) { E.p.push(p[0], y, p[1]); E.u.push(0, 0); E.c.push(...kk); } if (f) E.i.push(E.n, E.n + 1, E.n + 2, E.n, E.n + 2, E.n + 3); else E.i.push(E.n, E.n + 2, E.n + 1, E.n, E.n + 3, E.n + 2); E.n += 4; } } }
      }
      if (flat) { const B = buf('plain'), V = Q.map((p) => new THREE.Vector2(p[0], p[1])), g = 0.5 + 0.12 * h(6); for (const p of Q) { B.p.push(p[0], y1, p[1]); B.u.push(0, 0); B.c.push(g, g * 0.98, g * 0.95); } for (const f of THREE.ShapeUtils.triangulateShape(V, [])) B.i.push(B.n + f[0], B.n + f[2], B.n + f[1]); B.n += n;
        if (b.fl > 3 && b.area > 120) { const cx = b.cx - rt.ox, cz = b.cz - rt.oz, a = Q[li], e = Q[(li + 1) % n], ux = (e[0] - a[0]) / long, uz = (e[1] - a[1]) / long, c4 = [[-2.4, -1.8], [2.4, -1.8], [2.4, 1.8], [-2.4, 1.8]].map(([s, d]) => [cx + ux * s + uz * d, cz + uz * s - ux * d]); if (this._dist(b, b.cx, b.cz) < -2.5) { for (let i = 0; i < 4; i++) { const p = c4[i], q = c4[(i + 1) % 4]; B.p.push(p[0], y1, p[1], p[0], y1 + 2.7, p[1], q[0], y1, q[1], q[0], y1 + 2.7, q[1]); B.u.push(0, 0, 0, 0, 0, 0, 0, 0); for (let g2 = 0; g2 < 4; g2++) B.c.push(C[0] * 0.8, C[1] * 0.8, C[2] * 0.8); B.i.push(B.n, B.n + 2, B.n + 1, B.n + 2, B.n + 3, B.n + 1); B.n += 4; } for (const p of c4) { B.p.push(p[0], y1 + 2.7, p[1]); B.u.push(0, 0); B.c.push(g, g, g); } B.i.push(B.n, B.n + 1, B.n + 2, B.n, B.n + 2, B.n + 3); B.n += 4; } }
      } else {      // a hipped tile roof over four corners
        const s = Math.hypot(Q[1][0] - Q[0][0], Q[1][1] - Q[0][1]) < Math.hypot(Q[2][0] - Q[1][0], Q[2][1] - Q[1][1]) ? 1 : 0, q = [0, 1, 2, 3].map((k) => Q[(k + s) % 4]), cx = (q[0][0] + q[2][0]) / 2, cz = (q[0][1] + q[2][1]) / 2, E = q.map((p) => { const d = Math.hypot(p[0] - cx, p[1] - cz) || 1; return [p[0] + (p[0] - cx) / d * 0.75, p[1] + (p[1] - cz) / d * 0.75]; }), wd = Math.hypot(q[2][0] - q[1][0], q[2][1] - q[1][1]) / 2, m0 = [(E[3][0] + E[0][0]) / 2, (E[3][1] + E[0][1]) / 2], m1 = [(E[1][0] + E[2][0]) / 2, (E[1][1] + E[2][1]) / 2], ln = Math.hypot(m1[0] - m0[0], m1[1] - m0[1]) || 1, in1 = Math.min(ln * 0.49, wd + 0.6), rh = Math.min(3.2, (wd + 0.6) * 0.46), A = [m0[0] + (m1[0] - m0[0]) / ln * in1, m0[1] + (m1[1] - m0[1]) / ln * in1], Z = [m1[0] - (m1[0] - m0[0]) / ln * in1, m1[1] - (m1[1] - m0[1]) / ln * in1], B = buf('tile'), ye = y1 - 0.12;
        const face = (V) => { const a = V[0], e = V[1], L2 = Math.hypot(e[0] - a[0], e[2] - a[2]) || 1, o = B.n; for (const v of V) { const u = ((v[0] - a[0]) * (e[0] - a[0]) + (v[2] - a[2]) * (e[2] - a[2])) / L2; B.p.push(v[0], v[1], v[2]); B.u.push(u / 3, (v[1] - ye) * 2.4 / 3); B.c.push(1, 1, 1); } for (let k = 1; k < V.length - 1; k++) B.i.push(o, o + k + 1, o + k); B.n += V.length; }, v = (p, y) => [p[0], y, p[1]];
        face([v(E[0], ye), v(E[1], ye), v(Z, ye + rh), v(A, ye + rh)]); face([v(E[1], ye), v(E[2], ye), v(Z, ye + rh)]); face([v(E[2], ye), v(E[3], ye), v(A, ye + rh), v(Z, ye + rh)]); face([v(E[3], ye), v(E[0], ye), v(A, ye + rh)]);
      }
      if (++done % 5 === 0) yield;
    }
    // ---- to the graphics chip
    const MT = { road: [M.road, { order: 2 }], pave: [U.pave, { order: 2, near: 420 }], dirt: [M.gravel, { order: 2, near: 420 }], white: [M.paintW, { order: 3, near: 160 }], concrete: [M.concrete, { shadow: true }], post: [M.post, { near: 260 }], lampHead: [M.lampHead, { near: 420 }], pool: [M.pool, { near: 300 }], fac0: [U.fac[0], { shadow: true }], fac1: [U.fac[1], { shadow: true }], fac2: [U.fac[2], { shadow: true }], plain: [U.plain, { shadow: true }], shop: [U.shop, { near: 420 }], sign: [U.sign, { near: 260 }], tile: [T.tile, {}] }, out = [];
    for (const [k, b] of K) { if (!b.i.length) continue; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(b.u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(k === 'dirt' ? b.c.map((v, i) => v * [1.05, 0.96, 0.8][i % 3]) : b.c, 3)); g.setIndex(b.i); g.computeVertexNormals(); g.computeBoundingSphere(); out.push([g, ...MT[k]]); yield; }
    return out;
  }
  // the street a building faces: its direction from the building, and whether it is one with shops
  _front(b) { if (b.fr !== undefined) return b.fr; const rt = this.rt, x = b.cx - rt.ox, z = b.cz - rt.oz, C = rt.cells2; let d = 45 * 45, o = null; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const q of C.get((Math.floor(x / 48) + i) * 100003 + Math.floor(z / 48) + j) || []) { const e = (q.x - x) ** 2 + (q.z - z) ** 2; if (e < d) { d = e; o = q; } } if (!o) return (b.fr = null); const l = Math.sqrt(d) || 1; return (b.fr = { nx: (o.x - x) / l, nz: (o.z - z) / l, big: ['primary', 'secondary', 'tertiary'].includes(o.r.cls) }); }
  _mosque(b, Q, y0, dn, buf) {
    const rt = this.rt, B = buf('plain'), n = Q.length, H = Math.min(9, 4.5 + Math.sqrt(b.area) * 0.18), w = [0.86, 0.84, 0.78], cx = b.cx - rt.ox, cz = b.cz - rt.oz, quad = (p, q, ya, yb, k = 1) => { B.p.push(p[0], ya, p[1], p[0], yb, p[1], q[0], ya, q[1], q[0], yb, q[1]); B.u.push(0, 0, 0, 0, 0, 0, 0, 0); for (let i = 0; i < 4; i++) B.c.push(w[0] * k, w[1] * k, w[2] * k); B.i.push(B.n, B.n + 1, B.n + 2, B.n + 2, B.n + 1, B.n + 3); B.n += 4; };
    for (let i = 0; i < n; i++) quad(Q[i], Q[(i + 1) % n], dn, y0 + H); const o = B.n; for (const p of Q) { B.p.push(p[0], y0 + H, p[1]); B.u.push(0, 0); B.c.push(0.7, 0.68, 0.62); } for (const f of THREE.ShapeUtils.triangulateShape(Q.map((p) => new THREE.Vector2(p[0], p[1])), [])) B.i.push(o + f[0], o + f[2], o + f[1]); B.n += n;
    const turn = (x, z, prof, seg, col) => { const s = B.n; for (const [r, y] of prof) for (let k = 0; k <= seg; k++) { const a = k / seg * Math.PI * 2; B.p.push(x + Math.cos(a) * r, y, z + Math.sin(a) * r); B.u.push(0, 0); B.c.push(...col); } for (let i = 0; i < prof.length - 1; i++) for (let k = 0; k < seg; k++) { const a = s + i * (seg + 1) + k, e = a + seg + 1; B.i.push(a, e, a + 1, a + 1, e, e + 1); } B.n += prof.length * (seg + 1); };
    const r = Math.min(9, -this._dist(b, b.cx, b.cz) * 0.85), y = y0 + H; if (r > 2) { const D = [[r * 1.04, y], [r * 1.04, y + 1.4]]; turn(cx, cz, D, 16, w); turn(cx, cz, [0, 0.2, 0.4, 0.6, 0.8, 0.95, 1].map((t) => [Math.max(0.02, r * Math.cos(t * Math.PI / 2)), y + 1.4 + r * 0.82 * Math.sin(t * Math.PI / 2)]), 16, [0.42, 0.47, 0.5]); turn(cx, cz, [[0.09, y + 1.3 + r * 0.82], [0.09, y + 2.9 + r * 0.82], [0.01, y + 3 + r * 0.82]], 5, [0.75, 0.6, 0.25]); }
    const p = Q[0], d = Math.hypot(p[0] - cx, p[1] - cz) || 1, mx = p[0] - (p[0] - cx) / d * 1.5, mz = p[1] - (p[1] - cz) / d * 1.5, h = y0 + H + 15 + r * 0.8; turn(mx, mz, [[1.25, y0 - 1], [1.25, y + 1], [0.85, y + 2.4], [0.8, h - 5], [1.45, h - 4.6], [1.45, h - 3.6], [0.72, h - 3.6], [0.7, h]], 10, w); turn(mx, mz, [[0.85, h], [0.02, h + 5.2]], 10, [0.42, 0.47, 0.5]);
  }
  // on the small map: the streets around, and the way back when one has left the route
  draw(g, X, Z, me, R, back) {
    const C = this.rt.cells2, seen = new Set(), k = Math.ceil(R / 48); g.lineCap = 'round'; const by = [[], []]; for (let i = -k; i <= k; i++) for (let j = -k; j <= k; j++) for (const q of C.get((Math.floor(me.x / 48) + i) * 100003 + Math.floor(me.z / 48) + j) || []) if (q.r.city && q.i < q.r.x.length - 1) { const id = q.r.g0 + q.i; if (seen.has(id)) continue; seen.add(id); by[q.r.cls === 'minor' || q.r.cls === 'service' ? 0 : 1].push(q); }
    for (const [L, w, col] of [[by[0], 1.7, 'rgba(235,235,235,.42)'], [by[1], 2.6, 'rgba(235,235,235,.62)']]) { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); for (const q of L) { const r = q.r, i = q.i; g.moveTo(X(r.x[i]), Z(r.z[i])); g.lineTo(X(r.x[i + 1]), Z(r.z[i + 1])); } g.stroke(); }
    if (back) { g.strokeStyle = '#ffb340'; g.lineWidth = 3; g.setLineDash([5, 4]); g.beginPath(); back.forEach((p, i) => (i ? g.lineTo(X(p[0]), Z(p[1])) : g.moveTo(X(p[0]), Z(p[1])))); g.stroke(); g.setLineDash([]); }
  }
}

// ---------------------------------------------------------------- cars in the streets around the player
export class StreetCars {
  constructor(cy, rt, { park = 12, move = 7 } = {}) { this.cy = cy; this.rt = rt; this.g = new THREE.Group(); cy.group.add(this.g); this.P = []; this.M = []; this.np = park; this.nm = move; this.t = 0; this.made = 0; this.col = []; }
  dispose() { this.g.removeFromParent(); this.dead = true; }
  // make room where the player is put down
  clear(x, z) { for (const c of [...this.P, ...this.M]) if (Math.hypot(c.x - x, c.z - z) < 9) { if (c.o) c.o.root.visible = false; c.slot = ''; c.r = null; c.x = 1e9; for (const q of c.col) q.x = 1e9; } }
  shift(dx, dz) { for (const c of [...this.P, ...this.M]) { c.x -= dx; c.z -= dz; if (c.o) { c.o.root.position.x -= dx; c.o.root.position.z -= dz; } for (const q of c.col) { q.x -= dx; q.z -= dz; } } }
  _new(L) { const c = { o: null, x: 1e9, z: 0, col: [], slot: '', r: null }; L.push(c); const k = this.made++, n = (k * 7 % 23) * 12 + [0, 2, 4, 6, 8, 10, 11][k * 3 % 7]; Promise.resolve(this.cy.make(n)).then((o) => { if (this.dead || !o) return; c.o = o; c.col = (o.circles || [[1.2, 1.05], [-1.2, 1.05]]).map(([off, r]) => ({ x: 1e9, z: 1e9, r, off, name: 'Araç' })); o.root.visible = false; this.g.add(o.root); }); return c; }
  _put(c, x, y, z, psi, sl) { c.x = x; c.z = z; c.psi = psi; c.y = y; if (!c.o) return; c.o.root.visible = true; c.o.root.position.set(x, y + 0.02, z); c.o.root.rotation.set(-Math.atan(sl), psi, 0, 'YXZ'); const s = Math.sin(psi), k = Math.cos(psi); for (const q of c.col) { q.x = x + s * q.off; q.z = z + k * q.off; } }
  // me: { x, z, y, speed }; obs: the list of things to bump into this frame
  update(dt, me, obs) {
    const city = this.rt.city, rt = this.rt; if (!this.cy.make) return; const wd = city.w(me.x, me.z); if (wd < 0.05) { for (const c of [...this.P, ...this.M]) { if (c.o) c.o.root.visible = false; c.slot = ''; c.r = null; c.x = 1e9; } return; }
    while (this.P.length < this.np) this._new(this.P); while (this.M.length < this.nm) this._new(this.M);
    if ((this.t -= dt) < 0) { this.t = 0.4;      // which kerbside places around here are taken, the nearest ones first
      const L = [], C = rt.cells2, k = 2; for (let i = -k; i <= k; i++) for (let j = -k; j <= k; j++) for (const q of C.get((Math.floor(me.x / 48) + i) * 100003 + Math.floor(me.z / 48) + j) || []) { const r = q.r, n = r.x && r.x.length; if (!r.city || q.br || r.ramp || r.cls === 'trunk' || r.cls === 'motorway' || q.i < 2 || q.i > n - 3) continue; const h = hash((q.x + rt.ox) * 0.91 + (q.z + rt.oz) * 0.37); if (h > 0.42 * wd) continue; const sg = r.one || h < 0.2 ? -1 : 1, d = Math.hypot(q.x - me.x, q.z - me.z); if (d < 100) L.push([d, r.g0 + q.i, q, sg]); }
      L.sort((a, b) => a[0] - b[0]); const want = new Map(L.slice(0, this.np).map((e) => [e[1], e])), free = []; for (const c of this.P) if (want.has(c.slot)) want.delete(c.slot); else free.push(c); for (const [id, [d, , q, sg]] of want) { const c = free.pop(); if (!c || !c.o) continue; const r = q.r, off = sg * (r.hw - 0.95), x = q.x + q.cs * off, z = q.z - q.sn * off; if (covered(rt, x, z, q.y, r.id) || (d < 40 && this.began)) { free.push(c); continue; } c.slot = id; this._put(c, x, q.y, z, Math.atan2(q.sn, q.cs) + (sg > 0 && !r.one ? Math.PI : 0), q.sl * (sg > 0 && !r.one ? -1 : 1)); } for (const c of free) if (c.o && !want.has(c.slot) && Math.hypot(c.x - me.x, c.z - me.z) > 110) { c.o.root.visible = false; c.slot = ''; c.x = 1e9; for (const q of c.col) q.x = 1e9; } if (this.P.every((c) => c.o)) this.began = true;
    }
    for (const c of this.M) if (c.o) this._drive(c, dt, me);
    for (const c of [...this.P, ...this.M]) if (c.o && c.x < 1e8 && Math.abs(c.x - me.x) < 25 && Math.abs(c.z - me.z) < 25 && Math.abs(c.y - me.y) < 3) for (const q of c.col) obs.push(q);
  }
  _drive(c, dt, me) {
    const rt = this.rt, city = rt.city;
    if (!c.r || Math.hypot(c.x - me.x, c.z - me.z) > 230) { c.r = null; for (let k = 0; k < 5 && !c.r; k++) { const a = Math.random() * 6.283, d = 110 + Math.random() * 90, st = city.street(me.x + Math.sin(a) * d, me.z + Math.cos(a) * d, null, 12); if (!st || !st.q || st.q.r.ramp || st.q.r.cls === 'service' || st.q.r.x.length < 6) continue; c.r = st.q.r; c.f = st.q.i; c.dir = c.r.one || Math.random() < 0.5 ? 1 : -1; c.v = 6; } if (!c.r) { c.o.root.visible = false; c.x = 1e9; for (const q of c.col) q.x = 1e9; return; } }
    const r = c.r, n = r.x.length, lane = (R) => (R.one ? 0 : -Math.min(1.75, R.hw * 0.42)); let want = r.cls === 'minor' ? 7.5 : 12;
    // slower into corners and for whoever is in front
    const sx = Math.sin(c.psi || 0), sz = Math.cos(c.psi || 0), ahead = (x, z, w) => { const dx = x - c.x, dz = z - c.z, f = dx * sx + dz * sz, l = Math.abs(dx * sz - dz * sx); if (f > 0 && f < 17 && l < w) want = Math.min(want, Math.max(0, (f - 6.2) * 0.9)); }; // the route has the right of way: wait at its edge while the player comes, and once on it get across; nobody waits for ever
    const own = (f) => { const i = Math.max(0, Math.min(n - 1, Math.round(f))), o = rt.ownAt2(r.x[i], r.z[i]); return o && Math.abs(o.lat) < rt.half(o.s, o.lat) + 0.4 && Math.abs(rt.elev(o.s) - r.y[i]) < 2.5 ? o : null; }, onIt = c.x < 1e8 && own(c.f), pd = Math.hypot(c.x - me.x, c.z - me.z);
    if (!onIt) for (const k of [0.9, 1.7, 2.4]) { const o = own(c.f + c.dir * k); if (o && Math.hypot(o.s !== undefined ? rt.pos(o.s)[0] - me.x : 99, rt.pos(o.s)[1] - me.z) < 16 + me.speed * 2.6 && me.speed > 0.6) { want = Math.min(want, Math.max(0, (k - 0.75) * ST * 0.6)); break; } }
    if (c.stuck > 5 && pd > 6) c.go = 4; c.go = Math.max(0, (c.go || 0) - dt); if (c.x < 1e8) { if (!(onIt && pd > 6.5) && !(c.go > 0 && pd > 5.4)) ahead(me.x, me.z, 2.1); if (!(c.go > 0)) for (const o of this.M) if (o !== c && o.x < 1e8) ahead(o.x, o.z, 1.6); if (!(c.go > 0)) for (const o of this.P) if (o.x < 1e8) ahead(o.x, o.z, 1.15); }
    const left = (c.dir > 0 ? n - 1 - c.f : c.f) * ST; if (left < 14) want = Math.min(want, 4.5); c.v += Math.max(-7 * dt, Math.min(2.2 * dt, want - c.v)); c.stuck = c.v < 0.3 ? (c.stuck || 0) + dt : 0; if (c.stuck > 14 && Math.hypot(c.x - me.x, c.z - me.z) > 50) { c.r = null; return; }
    c.f += c.dir * c.v * dt / ST;
    if (c.f <= 0 || c.f >= n - 1) {      // the end of this street: on into one that joins it, or round and back
      const g = r.g0 + (c.f <= 0 ? 0 : n - 1), O = (city.links.get(g) || []).map((q) => [city.R[city.of[q]], q]).filter(([R]) => R.cls !== 'trunk' && R.cls !== 'motorway' && !R.ramp), e = O[Math.floor(Math.random() * O.length)]; if (!e) { if (Math.hypot(c.x - me.x, c.z - me.z) > 70) { c.r = null; return; } c.dir = -c.dir; c.f = Math.min(n - 1.01, Math.max(0.01, c.f)); if (r.one) { c.r = null; return; } } else { const [R, q] = e, i = q - R.g0; c.dir = R.one ? 1 : i < 2 ? 1 : i > R.x.length - 3 ? -1 : Math.random() < 0.5 ? 1 : -1; if (R.one && i > R.x.length - 3) { c.r = null; return; } c.r = R; c.f = Math.min(R.x.length - 1.01, Math.max(0.01, i)); c.mix = 1; c.mx = c.x; c.mz = c.z; c.mp = c.psi; }
    } else for (const q of c.f % 1 < 0.08 && Math.random() < 0.06 ? city.links.get(r.g0 + Math.floor(c.f)) || [] : []) { const R = city.R[city.of[q]], i = q - R.g0; if (R.cls === 'trunk' || R.ramp || R.x.length < 6 || i < 0 || (R.one && i > R.x.length - 4)) continue; c.r = R; c.f = Math.min(R.x.length - 1.01, i + 0.01); c.dir = R.one || i < 2 ? 1 : i > R.x.length - 3 ? -1 : Math.random() < 0.5 ? 1 : -1; c.mix = 1; c.mx = c.x; c.mz = c.z; c.mp = c.psi; break; }
    const Q = c.r, i = Math.max(0, Math.min(Q.x.length - 2, Math.floor(c.f))), t = c.f - i, dth = Math.atan2(Math.sin(Q.th[i + 1] - Q.th[i]), Math.cos(Q.th[i + 1] - Q.th[i])), th = Q.th[i] + dth * t, l = lane(Q) * c.dir, sl = (Q.y[i + 1] - Q.y[i]) / ST * c.dir; let x = Q.x[i] + (Q.x[i + 1] - Q.x[i]) * t + Math.cos(th) * l, z = Q.z[i] + (Q.z[i + 1] - Q.z[i]) * t - Math.sin(th) * l, psi = th + (c.dir < 0 ? Math.PI : 0); const y = Q.y[i] + (Q.y[i + 1] - Q.y[i]) * t;
    if (c.mix > 0) { c.mix = Math.max(0, c.mix - dt * Math.max(0.25, c.v / 11)); const k = ss(0, 1, c.mix); c.mx += Math.sin(c.mp) * c.v * dt * k; c.mz += Math.cos(c.mp) * c.v * dt * k; x = lerp(x, c.mx, k); z = lerp(z, c.mz, k); psi += Math.atan2(Math.sin(c.mp - psi), Math.cos(c.mp - psi)) * k; }
    this._put(c, x, y, z, psi, sl);
  }
}
