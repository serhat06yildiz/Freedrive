// The towns along a route, street by street, from the detailed map tiles (route-data.js, fetchCity). The map gives the
// skeleton: every street, its name, every building's outline and, where someone noted it, its height. What it does not know
// (facades, storeys, roofs, shops, and houses where nobody drew any) is filled in by the kind of place, region by region.
//   City         where it is town, the buildings, what one bumps into, the way back to the route, and the pictures of it
//   StreetCars   parked cars and a little traffic on the streets around the player
import * as THREE from 'three';
import { TX, TY } from './route-data.js';
import { covered, deckOpen, under } from './sideroads.js';
import { goreAt, goreOf, hug } from './peel.js';
import { mats as urbanMats, SHOPS } from './urban.js';
import { boxOf, read, parts, dress, church, ship, told, nameBoard, mats as houseMats } from './houses.js';
import { STYLE } from './styles.js';
import { poly } from './roofs.js';
import { claim, landmark, landMats } from './landmarks.js';
import { Crossings } from './crossings.js';
import { scenicMats } from './scenic.js';
import { place, roadside, Sheet, sheetMat } from './signs.js';
import { laneOf } from './roads.js';

const ST = 8, G = 24, hash = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, lerp = (a, b, t) => a + (b - a) * t;
const hv = (x, y) => hash(x * 1.31 + y * 57.77), vn = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = ss(0, 1, x - i), v = ss(0, 1, y - j); return lerp(lerp(hv(i, j), hv(i + 1, j), u), lerp(hv(i, j + 1), hv(i + 1, j + 1), u), v); };
export const WALK = 1.9;           // width of a pavement

export class City {
  // positions in here are fixed ones: world x + rt.ox, world z + rt.oz (see Route.shift)
  constructor(rt, raw) {
    this.rt = rt; this.raw = raw; this.ground = raw.ground || new Map(); this.cov = new Map(); this.kn = new Map(); this.W = new Map(); this.yards = new Map(); this.cnt = new Map(); this.B = []; this.grid = new Map();
    const abs = (l) => { const p = rt.toWorld(l); return [p[0] + rt.ox, p[1] + rt.oz]; };
    for (const b of raw.buildings) { const q = this._add(b.ring.map(abs), b.h, b.y0); if (!q) continue; q.g = b.g || 0; q.ml = !!b.ml; if (b.cls) q.cls = b.cls; if (b.name) q.nm = b.name; }
    // what stands on the map as a sign belongs to the building under it: of several the weightier one, and a supermarket or a shop makes no building of a big one, but many shops do
    const RANK = { market: 1, cami: 2, kilise: 2, ibadet: 2, okul: 3, avm: 4, hastane: 5 }; for (const p of raw.pois) {
      const [x, z] = abs(p.at), wide = p.kind === 'avm' || p.kind === 'hastane'; let best = null, bd = 1e9; for (const b of this.around(x, z, wide ? 3 : 1)) { const d = this._dist(b, x, z); if (d > (wide ? 45 : 26) || b.area < (p.kind === 'cami' || p.kind === 'kilise' || p.kind === 'ibadet' ? 60 : 200)) continue; const c = wide ? Math.max(0, d) - Math.sqrt(b.area) * 0.6 : d; if (c < bd) { bd = c; best = b; } } if (!best) continue;
      if (p.kind === 'dukkan' || p.kind === 'market') best.shops = (best.shops || 0) + 1; if (p.kind === 'dukkan' || (p.kind === 'market' && best.area > 2600) || (RANK[best.kind] || 0) >= RANK[p.kind]) continue; best.kind = p.kind; best.name = (p.name || '').trim().slice(0, 40); }
    for (const b of this.B) if (!b.kind && b.shops > 5 && b.area > 4000) b.kind = 'avm';
    for (const b of this.B) if (!b.kind && b.cls) { if (b.cls === 'mosque') b.kind = 'cami'; else if (/^(church|chapel|cathedral|monastery)$/.test(b.cls)) b.kind = 'kilise'; else if (b.cls === 'hospital' && b.area > 400) b.kind = 'hastane'; else if ((b.cls === 'school' || b.cls === 'university') && b.nm && b.area > 200) b.kind = 'okul'; if (b.kind) b.name = (b.nm || '').slice(0, 40); }
    claim(this, (raw.sights || []).map((q) => { const [x, z] = abs(q.at); return { ...q, x, z }; }), (raw.walls || []).map((w) => ({ h: w.h, line: w.line.map(abs) })));
    this.signals = new Crossings(this, (raw.lights || []).map((q) => [...abs(q.at), q.dir]), (raw.cross || []).map((q) => [...abs(q.at), q.sig]));
    raw.names = raw.names.map((n) => ({ name: n.name, line: n.line.map(abs) })); this.biz = (raw.biz || []).map((z) => { const [x, y] = abs(z.at); return { c: z.c, name: z.name, rank: z.rank, x, z: y }; });
  }
  _add(P, h, y0 = 0, made = false) {
    const Q = P.filter((p, i) => { const a = P[(i + P.length - 1) % P.length], b = P[(i + 1) % P.length]; return Math.hypot(p[0] - a[0], p[1] - a[1]) > 0.4 && Math.abs((p[0] - a[0]) * (b[1] - p[1]) - (b[0] - p[0]) * (p[1] - a[1])) > 0.35; }); if (Q.length < 3 || Q.length > 60) return null;
    let A = 0, cx = 0, cz = 0; for (let i = 0; i < Q.length; i++) { const a = Q[i], b = Q[(i + 1) % Q.length]; A += a[0] * b[1] - b[0] * a[1]; cx += a[0]; cz += a[1]; } A /= 2; if (Math.abs(A) < 16 || Math.abs(A) > 60000) return null; if (A < 0) Q.reverse(); cx /= Q.length; cz /= Q.length;
    const box = boxOf(Q); if (!box || box.w < 3.2 || (box.w < 4.4 && box.l > 24)) return null;      // a wall or a fence, not a house
    let r = 0; for (const p of Q) r = Math.max(r, Math.hypot(p[0] - cx, p[1] - cz)); const b = { box, P: Q, cx, cz, r, area: Math.abs(A), h, y0, made, kind: '', seed: hash(cx * 0.37 + cz * 0.71), id: this.B.length }; this.B.push(b);
    const c = Math.floor(cx / 100) * 100003 + Math.floor(cz / 100); this.cnt.set(c, (this.cnt.get(c) || 0) + 1);
    { const k = Math.floor(cx / 50) * 100003 + Math.floor(cz / 50), o = this.cov.get(k); if (o) { o[0] += b.area; o[1]++; } else this.cov.set(k, [b.area, 1]); if (h && Math.abs(h - 5) > 0.01 && b.area > 60) { const q = Math.floor(cx / 200) * 100003 + Math.floor(cz / 200), l = this.kn.get(q); if (l) l.push(b); else this.kn.set(q, [b]); } }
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
  // where the satellites have looked, an empty place is an empty place: no houses are made up there
  looked(X, Z) { const S = this.raw.seen; if (!S || !S.size) return false; const m = this.rt.pl.from([-X, Z]), z = this.raw.z; return S.has(Math.floor(TX(m[0], z)) + '/' + Math.floor(TY(m[1], z))); }
  inside(X, Z) { const m = this.rt.pl.from([-X, Z]), z = this.raw.z; return this.raw.tiles.has(Math.floor(TX(m[0], z)) + '/' + Math.floor(TY(m[1], z))); }
  // how much of a town it is at a world point, 0..1
  _cell(i, j) { const k = i * 100003 + j; let v = this.W.get(k); if (v === undefined) { const X = (i + 0.5) * 100, Z = (j + 0.5) * 100; v = 0; if (this.inside(X, Z)) v = Math.max(ss(0.3, 0.6, this.rt.cover(X - this.rt.ox, Z - this.rt.oz, this._o ??= new Float32Array(6))[2]), Math.min(1, (this.cnt.get(k) || 0) / 4)); this.W.set(k, v); } return v; }
  w(x, z) { const u = (x + this.rt.ox) / 100 - 0.5, v = (z + this.rt.oz) / 100 - 0.5, i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j; return lerp(lerp(this._cell(i, j), this._cell(i + 1, j), f), lerp(this._cell(i, j + 1), this._cell(i + 1, j + 1), f), g); }

  // ---------------------------------------------------------------- once the streets are laid (sideroads.js)
  finish() {
    const rt = this.rt; this.R = rt.others.filter((r) => r.city); this._names(); this._clear(); this._fill(); this._trade(); this._twins(); this._trust(); this._nav(); this.signals.lay(); this._cells();
  }
  // something solid that is no house: a piece of a town wall, a tower. It is bumped into and drawn, but counts for nothing else
  solid(P, kind, more) {
    let A = 0, cx = 0, cz = 0, r = 0; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; A += a[0] * b[1] - b[0] * a[1]; cx += a[0] / P.length; cz += a[1] / P.length; } if (A < 0) P.reverse(); for (const p of P) r = Math.max(r, Math.hypot(p[0] - cx, p[1] - cz));
    const b = { P, cx, cz, r, area: Math.abs(A / 2), box: boxOf(P), h: 5, y0: 0, kind, solid: true, fl: 1, seed: hash(cx * 0.37 + cz * 0.71), id: this.B.length, ...more }; this.B.push(b); for (let i = Math.floor((cx - r - 2) / G); i <= Math.floor((cx + r + 2) / G); i++) for (let j = Math.floor((cz - r - 2) / G); j <= Math.floor((cz + r + 2) / G); j++) { const k = i * 100003 + j, l = this.grid.get(k); if (l) l.push(b); else this.grid.set(k, [b]); } return b;
  }
  // Blocks of the same outline standing close together were built as one estate: they get one height and one look
  _twins() {
    const G = new Map(), C = 110, L = this.B.filter((b) => !b.kind && !b.made && b.area > 110 && b.area < 1600 && b.box.w > 8); for (const b of L) { const k = Math.floor(b.cx / C) * 100003 + Math.floor(b.cz / C), g = G.get(k); if (g) g.push(b); else G.set(k, [b]); }
    for (const b of L) {
      if (b.tw) continue; const i0 = Math.floor(b.cx / C), j0 = Math.floor(b.cz / C), l = [b]; let p = told(b.h);
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const q of G.get((i0 + i) * 100003 + j0 + j) || []) { if (q === b || q.tw || Math.abs(q.box.w - b.box.w) > 0.7 || Math.abs(q.box.l - b.box.l) > 1.1 || Math.abs(q.area - b.area) > b.area * 0.05 || Math.hypot(q.cx - b.cx, q.cz - b.cz) > C) continue; const r = told(q.h); if (p && r && Math.abs(p.m - r.m) > 1.6) continue; p ||= r; l.push(q); }
      if (l.length > 2) { const o = { B: l, fl: p ? p.fl || Math.max(1, Math.round(p.m / 3.05)) : 0 }; for (const q of l) { q.tw = o; q.gs = b.seed; } }
    }
  }
  // How high the houses round a building are on average, by the satellites' surface model. The ground there: a plane through what the model says of the open
  // places round about, some hundred metres each way. What lies above it is spread over the share that is built on (the outlines, blurred as the model is). [metres, how far off that may be], or null
  _shares() {
    const U = this.share = new Map(), rt = this.rt; for (const b of this.B) { if (b.made || b.solid) continue; const B = b.box, n = Math.max(1, Math.round(B.l / 8)), m = Math.max(1, Math.round(B.w / 8)), P = []; for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const u = (i + 0.5) / n * B.l - B.l / 2, v = (j + 0.5) / m * B.w - B.w / 2, um = (B.u0 + B.u1) / 2 + u, vm = (B.v0 + B.v1) / 2 + v, X = um * B.ux - vm * B.uz, Z = um * B.uz + vm * B.ux; if (n * m < 3 || b.area > 0.85 * B.A || this._dist(b, X, Z) < 1) P.push([X, Z]); } if (!P.length) P.push([b.cx, b.cz]);
      for (const [X, Z] of P) { const q = rt.pl.from([-X, Z]), x = TX(q[0], 14) * 128 - 0.5, y = TY(q[1], 14) * 128 - 0.5, i0 = Math.round(x), j0 = Math.round(y), px = this.px ??= 40075016.7 * Math.cos(q[1] * Math.PI / 180) / 16384 / 128, a = b.area / P.length / (px * px); let w = 0; const K = []; for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) { const e = Math.exp(-((i0 + i - x) ** 2 + (j0 + j - y) ** 2) / 2.42); K.push(e); w += e; } let k = 0; for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) { const I = i0 + i, J = j0 + j, c = (I >> 7) * 65536 + (J >> 7); let t = U.get(c); if (!t) U.set(c, t = new Float32Array(16384)); t[(J & 127) * 128 + (I & 127)] += a * K[k++] / w; } } }
  }
  _seen(b) {
    if (b.sn !== undefined) return b.sn; const up = this.raw.up; b.sn = null; if (!up) return null; if (!this.share) this._shares(); const q = this.rt.pl.from([-b.cx, b.cz]), i0 = Math.round(TX(q[0], 14) * 128 - 0.5), j0 = Math.round(TY(q[1], 14) * 128 - 0.5), V = (i, j) => { const t = this.share.get((i >> 7) * 65536 + (j >> 7)); return t ? t[(j & 127) * 128 + (i & 127)] : 0; }, h0 = up(i0, j0); if (h0 !== h0) return null;
    let W = 0, W2 = 0, x = 0, y = 0, h = 0, xx = 0, xy = 0, yy = 0, xh = 0, yh = 0; const O = []; for (let j = -16; j <= 16; j += 2) for (let i = -16; i <= 16; i += 2) { const v = V(i0 + i, j0 + j) / 0.05, w = Math.exp(-(i * i + j * j) / 98 - v * v); if (w < 1e-4) continue; const z = up(i0 + i, j0 + j) - h0; if (z !== z) continue; W += w; W2 += w * w; x += w * i; y += w * j; h += w * z; xx += w * i * i; xy += w * i * j; yy += w * j * j; xh += w * i * z; yh += w * j * z; O.push(w, i, j, z); }
    if (W < 0.6 || O.length < 40) return null; x /= W; y /= W; h /= W; xx = xx / W - x * x + 0.5; yy = yy / W - y * y + 0.5; xy = xy / W - x * y; xh = xh / W - x * h; yh = yh / W - y * h; const D = xx * yy - xy * xy, a = (xh * yy - yh * xy) / D, c = (yh * xx - xh * xy) / D, G = (i, j) => h + a * (i - x) + c * (j - y); let E = 0; for (let k = 0; k < O.length; k += 4) E += O[k] * (O[k + 3] - G(O[k + 1], O[k + 2])) ** 2; const s2 = E / W, free = Math.max(1.5, W * W / W2), lever = 1 + (x * x * yy + y * y * xx - 2 * x * y * xy) / D;
    let u = 0, v = 0, w = 0; for (let j = -6; j <= 6; j++) for (let i = -6; i <= 6; i++) { const z = up(i0 + i, j0 + j) - h0; if (z !== z) continue; const e = Math.exp(-(i * i + j * j) / 12.5); w += e; u += e * (z - G(i, j)); v += e * V(i0 + i, j0 + j); } if (v / w < 0.03) return null; return (b.sn = [u / v, Math.sqrt(s2 * lever / free + s2 / 9) * w / v]);
  }
  // how far to believe it: against the buildings whose height the map does know
  _trust() {
    this.sure = 0; this.ratio = 1; if (!this.raw.up) return; const K = this.B.filter((b) => b.area > 90 && b.area < 6000 && (told(b.h)?.m || 0) > 5.5), step = Math.max(1, Math.floor(K.length / 260)), S = []; for (let i = 0; i < K.length; i += step) { const v = this._seen(K[i]); if (v && v[0] > 4 && v[1] < v[0] * 0.6) S.push([Math.min(80, told(K[i].h).m), v[0]]); }
    this.sure = 0.8; const N = S.length; if (N > 11) { const R = S.map(([m, v]) => m / v).sort((a, b) => a - b); this.ratio = Math.min(1.8, Math.max(0.6, R[N >> 1])) ** (N / (N + 25)); const mean = (k) => S.reduce((s, q) => s + q[k], 0) / S.length, a = mean(0), b = mean(1); let ab = 0, aa = 0, bb = 0; for (const [m, v] of S) { ab += (m - a) * (v - b); aa += (m - a) ** 2; bb += (v - b) ** 2; } const r = ab / Math.sqrt(aa * bb + 1e-9); this.corr = r; if (Math.sqrt(aa / N) > 4) this.sure = r < 0.15 && N > 70 ? 0.15 : Math.min(1, Math.max(0.5, 0.45 + 0.75 * r)); } this.checked = S.length;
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
    // thin walls slip through between those points: looked at along their own length
    for (const b of this.B) if (b.solid && !bad.has(b)) { const P = b.a ? Array.from({ length: 8 }, (_, i) => [b.a[0] + (b.b[0] - b.a[0]) * i / 7, b.a[1] + (b.b[1] - b.a[1]) * i / 7]) : [[b.cx, b.cz], ...b.P]; if (P.some((p) => this._way(p[0], p[1]) < 1.3)) bad.add(b); }
    if (bad.size) { this.B = this.B.filter((b) => !bad.has(b)); for (const [k, l] of this.grid) if (l.some((b) => bad.has(b))) this.grid.set(k, l.filter((b) => !bad.has(b))); for (const b of bad) if (!b.solid) { const c = Math.floor(b.cx / 100) * 100003 + Math.floor(b.cz / 100); this.cnt.set(c, this.cnt.get(c) - 1); } } this.dropped = bad.size;
  }
  // town on the map, but hardly a building drawn there: rows of houses along the real streets, of the kind that stands there
  _fill() {
    const rt = this.rt, real = new Map(this.cnt), few = (X, Z) => { let n = 0; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) n += real.get((Math.floor(X / 100) + i) * 100003 + Math.floor(Z / 100) + j) || 0; return n < 7; };
    const clear = (x, z, w, d, th) => { const c = Math.cos(th), s = Math.sin(th); for (const u of [-1, 0, 1]) for (const v of [-1, 0, 1]) { const X = x + s * u * w / 2 + c * v * d / 2, Z = z + c * u * w / 2 - s * v * d / 2; if (this.blocked(X + rt.ox, Z + rt.oz, 2.2)) return false; if (rt.road(X, Z) < rt.hit.w + 2.4) return false; } return true; };
    this.made = 0; for (const r of this.R) { if (r.cls === 'motorway' || r.cls === 'trunk' || r.ramp) continue; for (const sg of [1, -1]) { let next = 6; for (let i = 1; i < r.x.length - 1; i++) {
      const at = i * ST; if (at < next || r.br[i] || this.made > 5000) continue; const X = r.x[i] + rt.ox, Z = r.z[i] + rt.oz; if (!few(X, Z) || this.looked(X, Z)) { next = at + 30; continue; } if (this.w(r.x[i], r.z[i]) < 0.5) continue;
      const q = hash(X * 0.31 + Z * 0.17 + sg), nb = vn(X / 260, Z / 260), big = nb > 0.45, w = big ? 15 + q * 9 : 10 + q * 5, d = big ? 13 + q * 4 : 9 + q * 3, off = r.hw + WALK + (big ? 4 : 5) + d / 2, th = r.th[i], c = Math.cos(th), s = Math.sin(th), x = r.x[i] + c * off * sg, z = r.z[i] - s * off * sg;
      if (!clear(x, z, w, d, th)) { next = at + 6; continue; } const P = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => [x + rt.ox + s * u * w / 2 + c * v * d / 2, z + rt.oz + c * u * w / 2 - s * v * d / 2]); if (this._add(P, 5, 0, true)) this.made++; next = at + w + (big ? 5 : 7) + q * 8;
    } } }
  }
  // what the map says the ground is used for at a fixed position: 0 green, 1 school, hospital, 2 works and shops
  land(X, Z, k) { const m = this.rt.pl.from([-X, Z]), z = this.raw.z, u = TX(m[0], z), v = TY(m[1], z), t = this.ground.get(Math.floor(u) + '/' + Math.floor(v)); return t ? t[(Math.floor((v % 1) * 128) * 128 + Math.floor((u % 1) * 128)) * 3 + k] / 255 : 0; }
  // what a building probably is, and how high, from its shape and its surroundings (houses.js)
  kind(b) {
    if (b.fl) return b; const rt = this.rt, i0 = Math.floor(b.cx / 50), j0 = Math.floor(b.cz / 50); let a = 0, n = 0, c = 0; for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) { const o = this.cov.get((i0 + i) * 100003 + j0 + j); if (o) { a += o[0]; n += o[1]; } }
    const known = []; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const q of this.kn.get((Math.floor(b.cx / 200) + i) * 100003 + Math.floor(b.cz / 200) + j) || []) if (q !== b && Math.hypot(q.cx - b.cx, q.cz - b.cz) < 240 && q.area > b.area * 0.5 && q.area < b.area * 2 && Math.abs(q.box.w - b.box.w) < 6) known.push(told(q.h).fl || Math.max(1, Math.round(q.h / 3.05)));
    for (const p of rt.places) if (p.kind === 'city' || p.kind === 'town') { const w = p.w ??= rt.toWorld(p.at); c = Math.max(c, 1 - ss(900, p.kind === 'city' ? 6000 : 1500, Math.hypot(w[0] + rt.ox - b.cx, w[1] + rt.oz - b.cz))); }
    const T = b.tw, same = T ? T.fl : 0; let seen = null; if (this.sure && !same && !told(b.h) && !b.made && b.area > 60) { if (T) { if (T.sn === undefined) { const st = Math.max(1, Math.floor(T.B.length / 9)), V = T.B.filter((_, i) => i % st === 0).map((q) => this._seen(q)).filter(Boolean).sort((x, y) => x[0] - y[0]); T.sn = V[V.length >> 1] || null; } seen = T.sn; } else seen = this._seen(b); }
    if (T && T.g === undefined) { const V = T.B.map((q) => q.g).filter((v) => v > 0).sort((x, y) => x - y); T.g = V.length > 1 ? V[V.length >> 1] : 0; }      // the blocks of an estate are guessed one by one but are all the same
    const q = { same, guess: (T && T.g) || b.g || 0, seen: seen ? seen[0] * this.ratio : 0, off: seen ? seen[1] * this.ratio : 99, sure: this.sure, cover: Math.min(0.8, a / 62500), n, top: { alp: 4, tas: 6, ort: 6, kuz: 4, isk: 5, ame: 4 }[rt.styleAt(b.cx - rt.ox, b.cz - rt.oz).style] || 0, rural: n < 9 && !told(b.h) && this.w(b.cx - rt.ox, b.cz - rt.oz) < 0.3, inn: b.biz?.some((z) => z.c === 'otel'), known, centre: c, works: this.land(b.cx, b.cz, 2), public: this.land(b.cx, b.cz, 1) };
    if (q.guess > 0 && this.raw.up) { read(b, { ...q, guess: 0 }); q.other = b.fl; }      // what the older way says, to be weighed with the newer
    read(b, q); b.parts = parts(b); return b;
  }
  // along the pavement, plot by plot: 0 open, 1 hedge, 2 low wall, 3 wall with a hedge on it
  fence(r, i, sg) {
    if (r.cls === 'trunk' || r.cls === 'motorway' || r.cls === 'primary' || r.ramp || i < 1 || i > r.x.length - 3 || r.br[i] || r.tn?.[i]) return 0; const F = r.fen ??= new Map(), k = i * 2 + (sg > 0 ? 1 : 0); let v = F.get(k); if (v !== undefined) return v; v = 0; const rt = this.rt, X = r.x[i] + rt.ox, Z = r.z[i] + rt.oz, st = vn(X / 95 + 31, Z / 95 + sg * 3.3), gate = hash(X * 0.71 + Z * 0.37 + sg);
    if (st > 0.36 && gate > 0.2) { let ok = true; for (const f of [0, 0.5, 1]) { const x = r.x[i] + (r.x[i + 1] - r.x[i]) * f, z = r.z[i] + (r.z[i + 1] - r.z[i]) * f, d = sg * (r.hw + WALK + 0.55), c = Math.cos(r.th[i]), s = Math.sin(r.th[i]), px = x + c * d, pz = z - s * d; if (this.w(px, pz) < 0.4 || this.blocked(px + rt.ox, pz + rt.oz, 1.3)) { ok = false; break; } const q = this.street(px, pz, r.y[i], 3.4); if (q && q.q.r !== r) { ok = false; break; } const o = rt.ownAt2(px, pz); if (o && Math.abs(o.lat) < rt.half(o.s, o.lat) + 3) { ok = false; break; } } if (ok) v = st < 0.5 ? 1 : st < 0.74 ? 2 : 3; } F.set(k, v); return v;
  }

  // ---------------------------------------------------------------- the way back
  // Worked out once for all streets: from every spot the distance to the nearest place where one can turn onto the route, and the next spot on the way there
  _nav() {
    const rt = this.rt, R = this.R; let N = 0; for (const r of R) { r.g0 = N; N += r.x.length; } const D = this.D = new Float32Array(N).fill(1e9), nx = this.next = new Int32Array(N).fill(-1), S = this.exit = new Float32Array(N).fill(-1), own = this.of = new Int32Array(N), LN = new Map(), link = (a, b) => { for (const [p, q] of [[a, b], [b, a]]) { const l = LN.get(p); if (!l) LN.set(p, [q]); else if (!l.includes(q)) l.push(q); } };
    R.forEach((r, k) => own.fill(k, r.g0, r.g0 + r.x.length)); const cells = new Map(), C = 12; R.forEach((r) => { for (let i = 0; i < r.x.length; i++) { const k = Math.floor(r.x[i] / C) * 100003 + Math.floor(r.z[i] / C), l = cells.get(k); if (l) l.push(r.g0 + i); else cells.set(k, [r.g0 + i]); } });
    for (const r of R) { const n = r.x.length; for (let i = 0; i < n; i++) { const end = i === 0 || i === n - 1, far = end ? 9.5 : 5.8, best = new Map(); for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) for (const g of cells.get((Math.floor(r.x[i] / C) + u) * 100003 + Math.floor(r.z[i] / C) + v) || []) { const q = R[own[g]]; if (q === r) continue; const j = g - q.g0, d = Math.hypot(q.x[j] - r.x[i], q.z[j] - r.z[i]); if (d > far || Math.abs(q.y[j] - r.y[i]) > 2.4) continue; const b = best.get(q); if (!b || d < b[0]) best.set(q, [d, g]); } for (const [, g] of best.values()) link(r.g0 + i, g); } }
    this.links = LN; const H = [], up = (d, g) => { let i = H.length; H.push([d, g]); while (i) { const p = (i - 1) >> 1; if (H[p][0] <= H[i][0]) break; [H[p], H[i]] = [H[i], H[p]]; i = p; } }, pop = () => { const t = H[0], l = H.pop(); if (H.length) { H[0] = l; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= H.length) break; if (c + 1 < H.length && H[c + 1][0] < H[c][0]) c++; if (H[i][0] <= H[c][0]) break; [H[c], H[i]] = [H[i], H[c]]; i = c; } } return t; };
    const put = (g, d, to, s) => { if (d < D[g]) { D[g] = d; nx[g] = to; S[g] = s; up(d, g); } };
    for (const r of R) { for (const m of r.meet) if (m.how === 'level') put(r.g0 + m.i, m.end && m.side > 0 && rt.lay(rt.divd, m.s) > 0.4 && !rt.medianOpen(m.s) ? 500 : 0, -2, m.s); if (r.tip) put(r.g0 + r.tip.i, 0, -2, r.tip.s); if (r.p1 && r.p1.same) put(r.g0 + r.x.length - 1, 0, -2, r.p1.s); if (r.p0 && r.p0.same) put(r.g0, 700, -2, r.p0.s); }      // (where it runs into his road; back out of an exit only if there is nothing else)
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
      const dx = x - q.x, dz = z - q.z, al = dx * q.sn + dz * q.cs, a = Math.abs(al); if (a > ST * 0.5 + 0.9 || (q.tn && y0 === null)) continue; const lat = dx * q.cs - dz * q.sn, t = Math.abs(lat) - q.w + 0.7; if (t > (q.br || q.tn ? 0.5 : reach)) continue;
      const y = q.y + q.sl * al; if (y0 !== null && Math.abs(y - y0) > 2.7) continue; const w = (t < 0 ? 0.02 + Math.min(1, -t / 1.6) : 0.02 * Math.max(0.001, 1 - t / reach)) * Math.max(0.02, 1 - a / (ST * 0.5 + 0.95)); W += w; Y += w * y; if (t < o.t) { o.t = t; o.q = q; o.lat = lat; o.al = al; }
    }
    if (!o.q) return null; o.y = Y / W + 0.12 * ss(0, 0.3, o.t); return o;
  }

  // ---------------------------------------------------------------- businesses, as the map names them (signs.js)
  // Each goes to the building it is in or right beside; by the open road, where nobody drew the building, a small one is put up for it.
  _trade() {
    const seen = new Map(); this.named = 0; this.stalls = 0; for (const z of this.biz.sort((a, b) => a.rank - b.rank)) {
      const L = seen.get(z.name); if (L?.some((q) => Math.hypot(q.x - z.x, q.z - z.z) < 45)) continue; if (L) L.push(z); else seen.set(z.name, [z]);
      let b = null, bd = 20; for (const q of this.around(z.x, z.z, 1)) { if (q.solid || q.kind === 'cami' || q.kind === 'kilise' || q.kind === 'ibadet' || q.kind === 'okul' || q.kind === 'hastane' || q.kind === 'saat' || q.kind === 'muze' || q.kind === 'gar' || q.area < 24 || Math.hypot(q.cx - z.x, q.cz - z.z) > q.r + bd) continue; const d = this._dist(q, z.x, z.z); if (d < bd) { bd = d; b = q; } }
      if (!b && roadside(z.c)) b = this._stall(z); if (!b) continue; if (b.kind === 'avm' && b.name && z.name.includes(b.name)) continue; (b.biz ||= []).push(z); this.named++;
    } this.biz = null;
  }
  // how far the nearest street or the road itself is from a fixed position (its edge, metres); the spot in this.wq
  _way(X, Z) {
    const rt = this.rt, x = X - rt.ox, z = Z - rt.oz, C = rt.cells2, i0 = Math.floor(x / 48), j0 = Math.floor(z / 48); let d = 60, o = null; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const q of C.get((i0 + i) * 100003 + j0 + j) || []) { const dx = x - q.x, dz = z - q.z, al = Math.max(-ST / 2, Math.min(ST / 2, dx * q.sn + dz * q.cs)), e = Math.hypot(dx - q.sn * al, dz - q.cs * al) - q.w + 0.7; if (e < d) { d = e; o = q; } }
    const own = rt.ownAt2(x, z); if (own) { const e = Math.abs(own.lat) - rt.half(own.s, own.lat); if (e < d) { d = e; o = { own: own.s, sg: Math.sign(own.lat) || 1 }; } } this.wq = o; return d;
  }
  // by the open road the name also stands on a post at the roadside, to be read from both directions
  _pole(b, sheet, buf) {
    const rt = this.rt, f = b.fr, z = b.biz.reduce((p, q) => (q.rank < p.rank ? q : p)); if (!f || f.own === undefined || !roadside(z.c)) return; const s = f.own, w = rt.ownAt2(b.cx - rt.ox, b.cz - rt.oz), sg = Math.sign(w.lat) || 1, W = 3.5, H = 1.25, r = sheet.put(z.name, z.c, W, H); if (!r) return;
    for (const o of [0, -14, 14, -24, 24]) { const u = s + o, d = sg * (rt.half(u, sg) + 3.1), p = rt.side(u, d), X = p[0] + rt.ox, Z = p[1] + rt.oz; if (rt.onBridge(u) || rt.inTunnel(u, 6) || this.blocked(X, Z, 2.2) || this.street(p[0], p[1], null, 2.6)) continue; const y = rt.ground(p[0], p[1], 4), e = rt.elev(u), t = rt.heading(u), c = Math.cos(t), n = Math.sin(t); if (y < e - 5 || y > e + 1.6 || rt.hit.sea > 0.2) continue;
      const top = Math.max(y, e) + 5.4, B = buf('ad'), P = buf('post'), at = (k, a, q) => [p[0] + c * k + n * a, q, p[1] - n * k + c * a], quad = (Q, v, uv) => { for (let i = 0; i < 4; i++) { Q.p.push(...v[i]); Q.u.push(...(uv ? uv[i] : [0, 0])); Q.c.push(1, 1, 1); } Q.i.push(Q.n, Q.n + 1, Q.n + 2, Q.n, Q.n + 2, Q.n + 3); Q.n += 4; };
      for (const k of [1, -1]) quad(B, [at(-W / 2 * k, -0.09 * k, top - H), at(W / 2 * k, -0.09 * k, top - H), at(W / 2 * k, -0.09 * k, top), at(-W / 2 * k, -0.09 * k, top)].reverse(), [[r[0], r[1]], [r[2], r[1]], [r[2], r[3]], [r[0], r[3]]].map(([a, q]) => [r[0] + r[2] - a, q]));
      for (const k of [-1, 1]) for (const [dx, da, ex, ea] of [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]]) quad(P, [at(k * 1.2 + dx * 0.07, da * 0.07, y - 0.5), at(k * 1.2 + ex * 0.07, ea * 0.07, y - 0.5), at(k * 1.2 + ex * 0.07, ea * 0.07, top + 0.08), at(k * 1.2 + dx * 0.07, da * 0.07, top + 0.08)]); return; }
  }
  _stall(z) {
    const rt = this.rt; if (this.stalls > 240 || this.w(z.x - rt.ox, z.z - rt.oz) > 0.6) return null; const d0 = this._way(z.x, z.z), q = this.wq; if (!q || d0 > 55 || q.br || (q.own !== undefined && (rt.onBridge(q.own) || rt.inTunnel(q.own, 20)))) return null;
    const s = hash(z.x * 0.13 + z.z * 0.29), w = 12 + s * 7, dp = 8.5 + s * 2, th = q.own !== undefined ? rt.heading(q.own) : Math.atan2(q.sn, q.cs), c = Math.cos(th), n = Math.sin(th), x = z.x - rt.ox, y = z.z - rt.oz, bx = q.own !== undefined ? rt.pos(q.own) : [q.x, q.z], lat = (x - bx[0]) * c - (y - bx[1]) * n, sg = Math.sign(lat) || 1, al = (x - bx[0]) * n + (y - bx[1]) * c;
    for (const far of [6.5, 10, 14, 19]) for (const o of [0, 9, -9, 18, -18]) {
      const D = Math.max(Math.abs(lat), Math.abs(lat) - d0 + far + dp / 2), cx = bx[0] + c * D * sg + n * (al + o), cz = bx[1] - n * D * sg + c * (al + o); let ok = true, lo = 1e9, hi = -1e9;
      for (const u of [-1, 0, 1]) for (const v of [-1, 0, 1]) { const X = cx + n * u * w / 2 + c * v * dp / 2, Z = cz + c * u * w / 2 - n * v * dp / 2; if (this.blocked(X + rt.ox, Z + rt.oz, 2) || this._way(X + rt.ox, Z + rt.oz) < 3.4) { ok = false; break; } const h = rt.ground(X, Z, 4); lo = Math.min(lo, h); hi = Math.max(hi, h); if (rt.hit.sea > 0.1) ok = false; }
      if (!ok || hi - lo > 2.6) continue; const b = this._add([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => [cx + rt.ox + n * u * w / 2 + c * v * dp / 2, cz + rt.oz + c * u * w / 2 - n * v * dp / 2]), 5, 0, true); if (b) { b.kind = 'dukkan'; this.stalls++; } return b;
    } return null;
  }
  // ---------------------------------------------------------------- pictures: one 200 m square at a time, for RouteLand
  _cells() { const M = this.cell = new Map(), put = (X, Z, k, v) => { const c = Math.floor(X / 200) * 100003 + Math.floor(Z / 200); let o = M.get(c); if (!o) M.set(c, o = { S: [], B: [] }); o[k].push(v); }; const rt = this.rt; for (const r of this.R) for (let i = 0; i < r.x.length - 1; i++) put((r.x[i] + r.x[i + 1]) / 2 + rt.ox, (r.z[i] + r.z[i + 1]) / 2 + rt.oz, 'S', [r, i]); for (const b of this.B) put(b.cx, b.cz, 'B', b); }
  // ax, az: the square's fixed number; L: RouteLand's plant lists (street trees go there). Returns [[geometry, material, { near, shadow, order }], ...]
  *build(cy, ax, az, L) {
    const c = this.cell.get(ax * 100003 + az); if (!c) return []; const rt = this.rt, M = cy.mats, U = urbanMats(cy), T = scenicMats(cy), K = new Map(), buf = (k) => { let b = K.get(k); if (!b) K.set(k, b = { p: [], u: [], c: [], i: [], n: 0 }); return b; };
    // ---- streets
    const P = (r, f, d, h) => { const i = Math.min(r.x.length - 2, Math.max(0, Math.floor(f))), t = f - i, th = r.th[i] + Math.atan2(Math.sin(r.th[i + 1] - r.th[i]), Math.cos(r.th[i + 1] - r.th[i])) * t, a = r.x[i] + (r.x[i + 1] - r.x[i]) * t, b = r.z[i] + (r.z[i + 1] - r.z[i]) * t; return [a + Math.cos(th) * d, r.y[i] + (r.y[i + 1] - r.y[i]) * t + h, b - Math.sin(th) * d]; };
    const strip = (k, r, a, b, prof, uv, P1 = P) => { const B = buf(k), F = [a]; for (let f = Math.floor(a) + 1; f < b; f++) F.push(f); F.push(b); const m = prof.length; F.forEach((f, q) => { for (const [d, h, s = 1] of prof) { const v = P1(r, f, d, h); B.p.push(v[0], v[1], v[2]); const e = uv ? uv(f, d) : [d / 5, f * ST / 5]; B.u.push(e[0], e[1]); B.c.push(s, s, s); } if (q) for (let e = 0; e < m - 1; e++) { const o = B.n + (q - 1) * m + e, w = o + m; B.i.push(o, w, o + 1, o + 1, w, w + 1); } }); B.n += F.length * m; };
    // a road that climbs in town stands between walls; at the foot of a bridge the wall runs across, too
    const wall = (r, i, sg, d1) => { for (let k = 0; k < 4; k++) { const f = i + (k + 0.5) / 4, p = P(r, f, sg * (d1 + 0.5), 0); const on = covered(rt, p[0], p[2], p[1], r.id, false, 1.1, 1.3), by = covered(rt, p[0], p[2], p[1], r.id, false, 7), d = by ? r.hw + 0.12 : d1, H = p[1] - rt.ground(p[0], p[2], 4); if (H < 0.35) continue; const top = on ? -0.05 : H > 0.9 ? 0.95 : 0.28, q = [[d, on ? -0.05 : 0.02], [d, top], [d + 0.25, top], [d + 0.25, -H - 0.8]].map(([e, h]) => [e * sg, h]); if (sg < 0) q.reverse(); strip('concrete', r, i + k / 4, i + (k + 1) / 4, q.reverse()); } };
    const face = (r, i) => { const B = buf('concrete'), d = r.hw + 0.7, a = P(r, i, 0, 0), H = a[1] - rt.ground(a[0], a[2], 4) + 0.8; if (H < 1.4) return; for (const s of [1, -1]) { for (const [e, h] of [[-d, -0.1], [d, -0.1], [d, -H], [-d, -H]]) { const v = P(r, i, e * s, h); B.p.push(v[0], v[1], v[2]); B.u.push(e / 5, h / 5); B.c.push(1, 1, 1); } B.i.push(B.n, B.n + 1, B.n + 2, B.n, B.n + 2, B.n + 3); B.n += 4; } };
    // a tunnel (free roam): asphalt, a kerb, a lining with lamps, and at its mouths a wall with the opening in it
    const bore = (r, i) => {
      const hw = r.hw, W = hw + 0.75, H = 5.6, up = 0.012, n = r.x.length; strip('road', r, i, i + 1, [[-hw, up], [hw, up]], (f, d) => [-d / 15.8, f * ST / 24]); if (!r.one && !r.ramp && hw > 3.9 && i % 2 === 0) strip('white', r, i, i + 0.45, [[-0.07, up + 0.02], [0.07, up + 0.02]]);
      strip('concrete', r, i, i + 1, [[-W, -0.3], [-W, H], [W, H], [W, -0.3]]); for (const sg of [1, -1]) { const q = [[hw - 0.02, 0.18], [W, 0.18]].map(([d, h]) => [d * sg, h]); if (sg < 0) q.reverse(); strip('concrete', r, i, i + 1, q); }
      const quad = (k, V) => { const B = buf(k); for (const v of V) { B.p.push(...v); B.u.push(v[0] / 5, v[1] / 5); B.c.push(1, 1, 1); } B.i.push(B.n, B.n + 1, B.n + 2, B.n, B.n + 2, B.n + 3); B.n += 4; };
      { const a = [P(r, i + 0.4, -0.5, H - 0.04), P(r, i + 0.4, 0.5, H - 0.04), P(r, i + 0.6, 0.5, H - 0.04), P(r, i + 0.6, -0.5, H - 0.04)]; quad('lampHead', a); quad('lampHead', a.slice().reverse()); }
      for (const f of [i > 0 && !r.tn[i - 1] ? i : -1, i + 1 < n - 1 && !r.tn[i + 2] ? i + 1 : -1]) if (f >= 0) { const Q = (d0, d1, h0, h1) => quad('concrete', [P(r, f, d0, h0), P(r, f, d1, h0), P(r, f, d1, h1), P(r, f, d0, h1)]), o = W + 9.5; Q(-o, -W, -3, H + 1.6); Q(W, o, -3, H + 1.6); Q(-W, W, H, H + 1.6); }
    };
    let done = 0; for (const [r, i] of c.S) {
      if (r.tn && r.tn[i] && r.tn[i + 1]) { bore(r, i); if (++done % 10 === 0) yield; continue; }
      const hw = r.hw, up = 0.012 + (r.id % 7) * 0.003, br = r.br[i] && r.br[i + 1], n = r.x.length, uvR = (f, d) => [-d / 15.8, f * ST / 24];
      // beside a ramp of his that leaves this road or joins it: on top of the ramp, at its height, and only from the seam on
      const Z = r.sm ? goreOf(rt, r, (r.x[i] + r.x[i + 1]) / 2, (r.z[i] + r.z[i + 1]) / 2, 44) : null, zu = Z && Z[0].n, H = Z ? (q, f, d, h) => { const v = P(q, f, d, 0), o = rt.ownAt2(v[0], v[2]), u = o ? (o.s - Z[0].q.s) * Z[0].dir : 99; v[1] = hug(rt, v[0], v[2], v[1]) + h + 0.042 * (1 - Math.min(1, Math.max(0, (u - zu - 8) / 36))); return v; } : P, zAt = (f) => { const p = P(r, f, 0, 0), o = rt.ownAt2(p[0], p[2]); return o ? [(o.s - Z[0].q.s) * Z[0].dir, o.s] : [99, 0]; };
      if (!Z && r.ramp && !r.nl && (i < 6 || i > n - 8)) { for (let k = 0; k < 4; k++) if (![0, 1].every((e) => [-hw, 0, hw].every((d) => { const v = P(r, i + (k + e) / 4, d, 0); return under(rt, v[0], v[2], v[1], r.id); }))) strip('road', r, i + k / 4, i + (k + 1) / 4, [[-hw, up], [hw, up]], uvR); }
      else if (!Z) strip('road', r, i, i + 1, [[-hw, up], [hw, up]], uvR); else for (let k = 0; k < 4; k++) if (zAt(i + (k + 0.5) / 4)[0] > -3.4) strip('road', r, i + k / 4, i + (k + 1) / 4, [-1, -0.5, 0, 0.5, 1].map((e) => [e * hw, up]), uvR, H);
      const sill = (f) => { if (!Z) return false; const u = zAt(f)[0]; return u > -2.3 && u < 1.3; };      // (where his road steps over there is nothing of it for two metres)
      const free = (f, d) => { const v = P(r, f, d, 0); return !covered(rt, v[0], v[2], v[1], r.id); }, freeO = (f, d) => { const v = P(r, f, d, 0); return !covered(rt, v[0], v[2], v[1], r.id, true); }, wd = this.w(r.x[i], r.z[i]);
      for (const sg of [1, -1]) {
        const wedge = r.peel && sg === (r.pn[i] || r.pn[i + 1]) && Math.min(r.pg[i], r.pg[i + 1]) < 2.7; if (wedge && !br) continue;      // the main road, or the wedge between the two
        if (br) { const J = [0, 1, 2, 3].map((k) => (deckOpen(rt, r, i + (k + 0.5) / 4, sg) && !sill(i + (k + 0.5) / 4)) || (wedge && r.pg[i] + (r.pg[i + 1] - r.pg[i]) * (k + 0.5) / 4 < 2.6)), W = sg > 0 ? [[hw + 0.7, -1.3], [hw + 0.7, 0.95], [hw + 0.4, 0.95], [hw + 0.3, 0]] : [[-hw - 0.3, 0], [-hw - 0.4, 0.95], [-hw - 0.7, 0.95], [-hw - 0.7, -1.3]]; if (!J.includes(true)) strip('concrete', r, i, i + 1, W); else J.forEach((j, k) => { if (!j) strip('concrete', r, i + k / 4, i + (k + 1) / 4, W); }); continue; }      // (none where a ramp leaves or joins on the bridge)
        // the pavement, two metres at a time, wherever no other street runs; a verge along main roads and ramps
        if (r.cls === 'service') continue; const walk = wd > 0.35 && !r.ramp && r.cls !== 'trunk' && r.cls !== 'motorway'; if (r.ra && Math.max(r.ra[i], r.ra[i + 1]) > 0.15) { wall(r, i, sg, walk ? hw + WALK : hw + 0.5); if (r.br[i - 1] && r.br[i] && sg > 0) face(r, i); if (r.br[i + 1] && r.br[i + 2] && sg > 0) face(r, i + 1); } let a = -1; for (let k = 0; k <= 4; k++) { const ok = k < 4 && ((free(i + (k + 0.5) / 4, sg * (hw + 0.35)) && free(i + (k + 0.5) / 4, sg * (hw + WALK - 0.2))) || sill(i + (k + 0.5) / 4)); if (ok && a < 0) a = k; if (a >= 0 && !ok) {
          const f0 = i + a / 4, f1 = i + k / 4; if (walk) { for (const e of [[[hw - 0.02, 0], [hw + 0.02, 0.13]], [[hw + 0.02, 0.13], [hw + WALK, 0.12]], [[hw + WALK, 0.12], [hw + WALK + 0.15, -0.8]]]) { const q = e.map(([d, h]) => [d * sg, h]); if (sg < 0) q.reverse(); strip('pave', r, f0, f1, q); } } else if (wd > 0.3) { for (const e of [[[hw - 0.02, 0], [hw + 0.02, 0.13]], [[hw + 0.02, 0.13], [hw + 0.55, 0.13]], [[hw + 0.55, 0.13], [hw + 0.62, -0.7]]]) { const q = e.map(([d, h]) => [d * sg, h]); if (sg < 0) q.reverse(); strip('pave', r, f0, f1, q); } }      // in town a kerb, no earth
            else { const q = [[hw - 0.05, 0, 0.36], [hw + 0.9, -0.03, 0.42], [hw + 2.6, -0.5, 0.36]].slice(0, free((f0 + f1) / 2, sg * (hw + 3)) ? 3 : 2).map(([d, h, s]) => [d * sg, h, s]); if (sg < 0) q.reverse(); strip('dirt', r, f0, f1, q); } a = -1; } }
      }
      if (br) strip('concrete', r, i, i + 1, [[-hw - 0.7, -1.3], [hw + 0.7, -1.3]]);
      if (r.nb && free(i + 0.3, 0)) {      // more than one lane each way: two lines in the middle, broken ones between the lanes
        const m = (r.nb[0] - r.nb[1]) * r.lw / 2; for (const e of [-0.13, 0.13]) strip('white', r, i, i + 1, [[m + e - 0.06, up + 0.02], [m + e + 0.06, up + 0.02]]); if (i % 2 === 0) for (const [n, sg] of [[r.nb[0], -1], [r.nb[1], 1]]) for (let k = 1; k < n; k++) { const d = m + sg * k * r.lw; if (free(i + 0.3, d)) strip('white', r, i, i + 0.45, [[d - 0.07, up + 0.02], [d + 0.07, up + 0.02]]); }
      } else if (!r.one && !r.ramp && hw > 3.9 && i % 2 === 0 && free(i + 0.3, 0)) strip('white', r, i, i + 0.45, [[-0.07, up + 0.02], [0.07, up + 0.02]]);
      if (r.one && (!r.ramp || r.nl > 1) && hw > 3.9 && i % 2 === 0) for (const d of r.nl > 1 ? Array.from({ length: r.nl - 1 }, (_, k) => (r.lw || 3.5) * (k + 1 - r.nl / 2)) : hw > 4.6 ? [-hw / 3, hw / 3] : [0]) if (Z ? zAt(i)[0] > -2.2 && freeO(i + 0.3, d) : free(i + 0.3, d)) strip('white', r, i, i + 0.45, [[d - 0.07, up + 0.02], [d + 0.07, up + 0.02]], null, H);
      if (r.nl || r.cls === 'trunk' || r.cls === 'motorway') { if (Z) { const G = Z[0], sr = -G.sg * (Math.cos(r.th[i] - rt.heading(Z[2].s)) > 0 ? 1 : -1); for (const sg of [1, -1]) for (let k = 0; k < 4; k++) { const [u, s] = zAt(i + (k + 0.5) / 4), g = sg === sr ? goreAt(rt, s, G.sg) : null, over = g !== null && g < 0, w = over ? 0.14 : 0.08; if (u < -2.2 || (over && k > 1) || !(over || g !== null ? freeO(i + (k + 0.5) / 4, sg * (hw - 0.3)) : free(i + (k + 0.5) / 4, sg * (hw + 0.4)))) continue; strip('white', r, i + k / 4, i + (k + 1) / 4, [[sg * (hw - 0.45) - w, up + 0.02], [sg * (hw - 0.45) + w, up + 0.02]], null, H); } }      // broken along the opening, whole again from the tip of the wedge on
        else for (const sg of [1, -1]) if (free(i + 0.5, sg * (hw - 0.3)) && free(i + 0.5, sg * (hw + 0.4))) strip('white', r, i, i + 1, [[sg * (hw - 0.45) - 0.08, up + 0.02], [sg * (hw - 0.45) + 0.08, up + 0.02]]); if (r.bar && r.one && !br && !free(i + 0.5, hw + 2.4)) strip('concrete', r, i, i + 1, [[hw - 0.07, 0.03], [hw + 0.05, 0.28], [hw + 0.24, 0.82], [hw + 0.46, 0.82], [hw + 0.65, 0.28], [hw + 0.77, 0.03]]); }
      // a zebra crossing before a junction, where the map says nothing of crossings
      if (!this.signals.mapped(r.x[i] + rt.ox, r.z[i] + rt.oz) && wd > 0.5 && hw > 3.2 && !r.ramp && !r.bar && !br && ((i === 1 && !r.p0) || (i === n - 3 && !r.p1)) && n > 8) { const f = i === 1 ? 1.35 : n - 2.75; if (free(f, 0) && free(f + 0.35, 0)) for (let d = -hw + 0.7; d < hw - 0.3; d += 0.95) strip('white', r, f, f + 0.35, [[d - 0.24, up + 0.021], [d + 0.24, up + 0.021]]); }
      // lamps, street trees
      if (wd > 0.4 && !br && r.cls !== 'service') {
        const sg = (i >> 2) % 2 ? 1 : -1; if (i % 4 === 2 && free(i, sg * (hw + 0.6))) { const a = P(r, i, sg * (hw + 0.55), 0), b = P(r, i, sg * (hw - 0.9), 0), y = a[1], box = (k, x, y0, z, sx, sy, sz) => { const B = buf(k); for (const [ux, uz] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) { const X = x + ux * sx, Z = z + uz * sz, vx = uz * sx, vz = -ux * sz; for (const [e, h] of [[-1, 0], [1, 0], [1, sy], [-1, sy]]) { B.p.push(X + vx * e, y0 + h, Z + vz * e); B.u.push(0, 0); B.c.push(1, 1, 1); } B.i.push(B.n, B.n + 1, B.n + 2, B.n, B.n + 2, B.n + 3); B.n += 4; } }; box('post', a[0], y - 0.2, a[2], 0.07, 6.4, 0.07); box('post', (a[0] + b[0]) / 2, y + 6.1, (a[2] + b[2]) / 2, Math.abs(a[0] - b[0]) / 2 + 0.05, 0.1, Math.abs(a[2] - b[2]) / 2 + 0.05); box('lampHead', b[0], y + 6.0, b[2], 0.22, 0.12, 0.22); const B = buf('pool'), q0 = P(r, Math.max(0, i - 1), 0, 0), q1 = P(r, i + 1, 0, 0), l2 = (q1[0] - q0[0]) ** 2 + (q1[2] - q0[2]) ** 2 || 1; for (const [e, h] of [[-5, -5], [5, -5], [5, 5], [-5, 5]]) { B.p.push(b[0] + e, y + 0.2 + (q1[1] - q0[1]) * (e * (q1[0] - q0[0]) + h * (q1[2] - q0[2])) / l2, b[2] + h); B.u.push(e / 10 + 0.5, h / 10 + 0.5); B.c.push(1, 1, 1); } B.i.push(B.n, B.n + 2, B.n + 1, B.n, B.n + 3, B.n + 2); B.n += 4; }
        for (const s2 of [1, -1]) { const h = hash((r.x[i] + rt.ox) * 0.7 + (r.z[i] + rt.oz) * 1.3 + s2); if (h < 0.3 && free(i + 0.5, s2 * (hw + 1.4)) && L) { const p = P(r, i + 0.5, s2 * (hw + 1.35), 0); (h < 0.05 && rt.med > 0.4 ? L.cyp : L.broad).push([p[0], p[1] - 0.05, p[2], 0.42 + h, h * 130, 0.85 + h]); } }
      }
      if (++done % 10 === 0) yield;
    }
    yield;
    { const B = buf('white'), V = (p) => { B.p.push(...p); B.u.push(0, 0); B.c.push(1, 1, 1); }; this.signals.paint(ax * 100003 + az, (a, b, c2, d) => { const up = (b[2] - a[2]) * (d[0] - a[0]) - (b[0] - a[0]) * (d[2] - a[2]) > 0; for (const p of up ? [a, b, c2, d] : [a, d, c2, b]) V(p); B.i.push(B.n, B.n + 1, B.n + 2, B.n, B.n + 2, B.n + 3); B.n += 4; }); }
    // ---- gardens behind the pavements
    const rail = (k, r, i, d0, d1, h0, h1, c, sg0 = 0) => { const B = buf(k), a = Math.min(d0, d1), b = Math.max(d0, d1); for (const [u, v, hu, hv, s] of [[a, a, h0, h1, 0.8], [a, b, h1, h1, 1], [b, b, h1, h0, 0.86]]) { for (const f of [i, i + 1]) for (const [d, h] of [[u, hu], [v, hv]]) { const p = P(r, f, d, h > 0.8 && k === 'leaf' ? h + 0.16 * hash((r.x[f] + rt.ox) * 0.9 + sg0) : h); B.p.push(p[0], p[1], p[2]); B.u.push(f * ST / 2.2, (h + Math.abs(d)) / 1.1); B.c.push(c[0] * s, c[1] * s, c[2] * s); } B.i.push(B.n, B.n + 1, B.n + 2, B.n + 1, B.n + 3, B.n + 2); B.n += 4; } };
    for (const [r, i] of c.S) for (const sg of [1, -1]) { const f = this.fence(r, i, sg); if (!f || (r.ra && Math.max(r.ra[i], r.ra[i + 1]) > 0.15)) continue; const d = r.hw + WALK + 0.35, g = 0.85 + 0.3 * hash(i * 3.1 + r.id), stone = [0.66, 0.62, 0.55], leaf = [0.3 * g, 0.37 * g, 0.2 * g]; if (f === 1) rail('leaf', r, i, sg * d, sg * (d + 0.75), -0.3, 0.85, leaf); else { rail('plain', r, i, sg * d, sg * (d + 0.24), -0.5, f === 2 ? 0.95 : 0.55, stone); if (f === 3) rail('leaf', r, i, sg * (d + 0.26), sg * (d + 0.85), -0.3, 1.15, leaf); else { const iron = hash(r.id * 1.7) < 0.7 ? [0.1, 0.11, 0.12] : [0.5, 0.52, 0.5]; for (const h of [1.12, 1.5]) rail('rayli', r, i, sg * (d + 0.1), sg * (d + 0.14), h, h + 0.045, iron); const c1 = Math.cos(r.th[i]), s1 = Math.sin(r.th[i]); for (let k = 0; k < 18; k++) { const w = k % 6 ? 0.012 : 0.03, a = P(r, i + (k + 0.5) / 18, sg * (d + 0.12), 0), y0 = a[1] + 0.9, y1 = a[1] + (k % 6 ? 1.5 : 1.6), V = [[a[0] - s1 * w, y0, a[2] - c1 * w], [a[0] + s1 * w, y0, a[2] + c1 * w], [a[0] + s1 * w, y1, a[2] + c1 * w], [a[0] - s1 * w, y1, a[2] - c1 * w]]; for (const q of [1, -1]) poly(buf, 'rayli', V, iron, [c1 * q, 0, -s1 * q]); } } } if (++done % 24 === 0) yield; }
    // ---- buildings
    const MT0 = {}, sheet = new Sheet(cy.opt.shadows ? 72 : 52), HM = houseMats(cy), STY = rt.styleAt((ax + 0.5) * 200 - rt.ox, (az + 0.5) * 200 - rt.oz), region = STY.style, gr = (x, z) => rt.ground(x, z, 4), plot = { way: (x, z) => this._way(x + rt.ox, z + rt.oz), taken: (x, z, r) => this.blocked(x + rt.ox, z + rt.oz, r) }; L.cars ??= [];
    for (const b of c.B) {
      this.kind(b); const here = (V) => V.map((p) => [p[0] - rt.ox, p[1] - rt.oz]), level = (Q) => { let lo = 1e9, hi = -1e9; for (const p of Q) { const y = rt.ground(p[0], p[1], 6); lo = Math.min(lo, y); hi = Math.max(hi, y); } return [lerp(lo, hi, 0.7) + 0.1, lo]; };
      if (b.solid || b.kind === 'saat' || b.kind === 'muze' || b.kind === 'gar') { landmark(this, b, cy, buf, MT0); if (++done % 4 === 0) yield; continue; }
      if (b.kind === 'ibadet') b.kind = STY.home ? 'cami' : STYLE[region] ? 'kilise' : ''; if (b.kind === 'kilise') { const Q = here(b.P), [y0, lo] = level(Q); church(buf, b, Q, y0, lo, region, gr); if (++done % 6 === 0) yield; continue; }
      if (b.kind === 'cami') { const Q = here(b.P), [y0, lo] = level(Q); this._mosque(b, Q, y0, lo - 1.2, buf); if (++done % 6 === 0) yield; continue; }
      const front = this._front(b), o = { front, shops: !!(front && front.big && b.area > 90), nb: vn(b.cx / 170, b.cz / 170), region, SIGNS: SHOPS.length, dist: this._dist(b, b.cx, b.cz), board: null, ads: sheet, biz: null, tenants: null, gr, place: plot, L };
      if (b.biz && this.w(b.cx - rt.ox, b.cz - rt.oz) < 0.45) this._pole(b, sheet, buf);
      if (b.biz) { if (b.type === 'avm') o.tenants = b.biz.slice().sort((p, q) => p.rank - q.rank).slice(0, 36); else o.biz = (b.slots ??= place(b, (X, Z) => this._way(X, Z), (X, Z) => this.blocked(X, Z, 0.2))).map((z) => ({ ...z, x: z.x - rt.ox, z: z.z - rt.oz })); }
      if (b.name && (b.kind === 'avm' || b.kind === 'okul' || b.kind === 'hastane')) { const n = Math.floor(b.seed * 5), k = 'ad:' + b.name + n; if (MT0[k] || (MT0[k] = nameBoard(b.name, n))) o.board = k; }
      if (b.parts) b.parts.forEach((q, i) => { const Q = here(q.P), [y0, lo] = level(Q); dress(buf, { ...b, P: q.P, fl: q.fl, H: q.H, part: i, last: i === b.parts.length - 1, area: b.area / b.parts.length }, Q, y0, lo, { ...o, dist: -3 }); }); else { const Q = here(b.P), [y0, lo] = level(Q); dress(buf, b, Q, y0, lo, o); }
      if (++done % 2 === 0) yield;
    }
    if (K.has('ad')) { const B = K.get('ad'), c = yield* sheet.draw(); for (let i = 0; i < B.u.length; i += 2) { B.u[i] /= c.width; B.u[i + 1] = 1 - B.u[i + 1] / c.height; } MT0.ad = sheetMat(U.sign, c); yield; }
    // ---- to the graphics chip
    const MT = { road: [M.road, { order: 2 }], pave: [U.pave, { order: 2, near: 420 }], dirt: [M.gravel, { order: 2, near: 420 }], white: [M.paintW, { order: 3, near: 160 }], concrete: [M.concrete, { shadow: true }], post: [M.post, { near: 260 }], lampHead: [M.lampHead, { near: 420 }], pool: [M.pool, { near: 300 }], tas: [landMats(cy).tas, { shadow: true }], saatyuz: [landMats(cy).saatyuz, { near: 800 }], pan: [HM.pan, { shadow: true }], rib: [HM.rib, { shadow: true }], leaf: [HM.leaf, { near: 260 }], shop: [U.shop, { near: 420 }], sign: [U.sign, { near: 260 }], tile: [T.tile, {}] };
    return yield* ship(cy, K, MT, MT0);
  }
  // the street a building faces: its direction from the building, and whether it is one with shops
  _front(b) { if (b.fr !== undefined) return b.fr; const rt = this.rt, x = b.cx - rt.ox, z = b.cz - rt.oz, C = rt.cells2; const reach = b.r > 30 ? 45 + b.r : 45, m = Math.ceil(reach / 48); let d = reach * reach, o = null; for (let i = -m; i <= m; i++) for (let j = -m; j <= m; j++) for (const q of C.get((Math.floor(x / 48) + i) * 100003 + Math.floor(z / 48) + j) || []) { const e = (q.x - x) ** 2 + (q.z - z) ** 2; if (e < d) { d = e; o = q; } } // the road one travels on counts as well; a mall keeps its door to the side street
    if (!o || b.kind !== 'avm') { const w = rt.ownAt2(x, z); if (w && Math.abs(w.lat) < Math.min(reach + 12, Math.sqrt(d) * (o ? 0.8 : 9) + 6) && rt.lay(rt.motw, w.s) < 0.5 && !rt.onBridge(w.s)) { const t = rt.heading(w.s), k = -(Math.sign(w.lat) || 1); return (b.fr = { nx: Math.cos(t) * k, nz: -Math.sin(t) * k, big: true, own: w.s }); } }
    if (!o) return (b.fr = null); const l = Math.sqrt(d) || 1; return (b.fr = { nx: (o.x - x) / l, nz: (o.z - z) / l, big: ['primary', 'secondary', 'tertiary'].includes(o.r.cls) }); }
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
  _new(L) { const k = this.made++, c = { o: null, x: 1e9, z: 0, col: [], slot: '', r: null, k }; L.push(c); const n = (k * 7 % 23) * 12 + [0, 2, 4, 9, 8, 10, 11][k * 3 % 7]; Promise.resolve(this.cy.make(n)).then((o) => { if (this.dead || !o) return; c.o = o; if (L === this.P) o.lights?.(false); c.col = (o.circles || [[1.2, 1.05], [-1.2, 1.05]]).map(([off, r]) => ({ x: 1e9, z: 1e9, r, off, name: 'Car' })); o.root.visible = false; this.g.add(o.root); }); return c; }
  _put(c, x, y, z, psi, sl) { const go = Math.hypot(x - c.x, z - c.z); if (go > 1e-3 && go < 3 && c.o) { c.roll = (c.roll || 0) + go / 0.34; for (const w of c.o.wheels) w.spin.rotation.x = c.roll; } c.x = x; c.z = z; c.psi = psi; c.y = y; if (!c.o) return; c.o.root.visible = true; c.o.root.position.set(x, y + 0.02, z); c.o.root.rotation.set(-Math.atan(sl), psi, 0, 'YXZ'); const s = Math.sin(psi), k = Math.cos(psi); for (const q of c.col) { q.x = x + s * q.off; q.z = z + k * q.off; } }
  // me: { x, z, y, speed }; obs: the list of things to bump into this frame
  update(dt, me, obs) {
    const city = this.rt.city, rt = this.rt; if (!this.cy.make) return; const wd = city.w(me.x, me.z); if (wd < 0.05) { for (const c of [...this.P, ...this.M]) { if (c.o) c.o.root.visible = false; c.slot = ''; c.r = null; c.x = 1e9; } return; }
    while (this.P.length < this.np) this._new(this.P); while (this.M.length < this.nm) this._new(this.M);
    if ((this.t -= dt) < 0) { this.t = 0.4;      // which kerbside places around here are taken, the nearest ones first
      const L = [], C = rt.cells2, k = 2; for (let i = -k; i <= k; i++) for (let j = -k; j <= k; j++) for (const q of C.get((Math.floor(me.x / 48) + i) * 100003 + Math.floor(me.z / 48) + j) || []) { const r = q.r, n = r.x && r.x.length; if (!r.city || q.br || r.ramp || r.cls === 'trunk' || r.cls === 'motorway' || q.i < 2 || q.i > n - 3 || (this.cy.flow && (r.nb || r.nl || r.hw < 2.9))) continue; const h = hash((q.x + rt.ox) * 0.91 + (q.z + rt.oz) * 0.37); if (h > 0.42 * wd) continue; const sg = r.one || h < 0.2 ? -1 : 1, d = Math.hypot(q.x - me.x, q.z - me.z); if (d < 100) L.push([d, r.g0 + q.i, q, sg]); }
      L.sort((a, b) => a[0] - b[0]); const want = new Map(L.slice(0, this.np).map((e) => [e[1], e])), free = []; for (const c of this.P) if (want.has(c.slot)) want.delete(c.slot); else free.push(c); for (const [id, [d, , q, sg]] of want) { const c = free.pop(); if (!c || !c.o) continue; const r = q.r, off = sg * (r.hw - 0.95), x = q.x + q.cs * off, z = q.z - q.sn * off; if (covered(rt, x, z, q.y, r.id) || (d < 40 && this.began)) { free.push(c); continue; } c.slot = id; c.q = q; c.sg = sg; this._put(c, x, q.y, z, Math.atan2(q.sn, q.cs) + (sg > 0 && !r.one ? Math.PI : 0), q.sl * (sg > 0 && !r.one ? -1 : 1)); } for (const c of free) if (c.o && !want.has(c.slot) && Math.hypot(c.x - me.x, c.z - me.z) > 110) { c.o.root.visible = false; c.slot = ''; c.x = 1e9; for (const q of c.col) q.x = 1e9; } if (this.P.every((c) => c.o)) this.began = true;
    }
    for (const c of this.M) if (c.o) this._drive(c, dt, me);
    { const X = me.x + rt.ox, Z = me.z + rt.oz; for (const [i, j] of [[-15, -15], [15, -15], [-15, 15], [15, 15]].map(([a, b]) => [Math.floor((X + a) / 200), Math.floor((Z + b) / 200)]).filter(([a, b], k, A) => A.findIndex((q) => q[0] === a && q[1] === b) === k)) for (const q of city.yards.get(i * 100003 + j) || []) if (Math.abs(q[0] - X) < 15 && Math.abs(q[1] - Z) < 15 && Math.abs(q[2] - me.y) < 3) obs.push({ x: q[0] - rt.ox, z: q[1] - rt.oz, r: 1.05, off: 0, name: 'Car' }); }
    for (const c of [...this.P, ...this.M]) if (c.o && c.x < 1e8 && Math.abs(c.x - me.x) < 25 && Math.abs(c.z - me.z) < 25 && Math.abs(c.y - me.y) < 3) for (const q of c.col) obs.push(q);
  }
  _main(c, dt, me) {
    const m = c.main, rt = this.rt, pd = Math.hypot(c.x - me.x, c.z - me.z), sx = Math.sin(c.psi), sz = Math.cos(c.psi); let want = 21, near = false; for (const o of [me, ...this.M, ...(this.cy.traffic || [])]) if (o !== c && o.x < 1e8) { const dx = o.x - c.x, dz = o.z - c.z, f = dx * sx + dz * sz, l = Math.abs(dx * sz - dz * sx); if (f > 0 && f < 30 && l < 1.9) want = Math.min(want, Math.max(0, (f - 6.5) * 0.8)); if (f > -11 && f < 9 && l < 3.6) near = true; }
    c.v += Math.max(-7 * dt, Math.min(2.4 * dt, want - c.v)); m.s += m.w * c.v * dt; const mh = Math.max(1.6 * rt.lay(rt.motw, m.s), 1.1 * rt.lay(rt.divd, m.s)), n = Math.max(1, Math.round(rt.lay(rt.lan, m.s))), goal = Math.sign(m.d) * (mh + 3.5 * n - 1.75); if (!near) m.d += Math.max(-0.7 * dt, Math.min(0.7 * dt, goal - m.d));      // (into the lane once there is room beside him)
    if (pd > 210 || m.s < 5 || m.s > rt.len - 5 || (rt.seams || []).some((q) => Math.abs(q.s - m.s) < 6) || rt.plaza(m.s) > 0.02) { c.main = null; c.r = null; return; } const p = rt.side(m.s, m.d), t = rt.heading(m.s) + (m.w < 0 ? Math.PI : 0); this._put(c, p[0], rt.elev(m.s), p[1], c.psi + Math.atan2(Math.sin(t - c.psi), Math.cos(t - c.psi)) * Math.min(1, dt * 4), (rt.elev(m.s + 2) - rt.elev(m.s - 2)) / 4 * m.w);
  }
  _drive(c, dt, me) {
    const rt = this.rt, city = rt.city;
    if (!c.r || Math.hypot(c.x - me.x, c.z - me.z) > 230) { c.r = c.main = null; for (let k = 0; k < 5 && !c.r; k++) { const a = Math.random() * 6.283, d = 110 + Math.random() * 90, st = city.street(me.x + Math.sin(a) * d, me.z + Math.cos(a) * d, null, 12); if (!st || !st.q || st.q.r.ramp || st.q.r.cls === 'service' || st.q.r.x.length < 6) continue; c.r = st.q.r; c.f = st.q.i; c.dir = c.r.one || Math.random() < 0.5 ? 1 : -1; c.v = 6; } if (!c.r) { c.o.root.visible = false; c.x = 1e9; for (const q of c.col) q.x = 1e9; return; } }
    const r = c.r, n = r.x.length, lane = (R) => laneOf(R, c.k, c.dir); if (c.main) { this._main(c, dt, me); return; } let want = r.cls === 'minor' ? 7.5 : r.cls === 'trunk' ? 17 : 12;
    // slower into corners and for whoever is in front
    const sx = Math.sin(c.psi || 0), sz = Math.cos(c.psi || 0), ahead = (x, z, w) => { const dx = x - c.x, dz = z - c.z, f = dx * sx + dz * sz, l = Math.abs(dx * sz - dz * sx); if (f > 0 && f < 17 && l < w) want = Math.min(want, Math.max(0, (f - 6.2) * 0.9)); }; // the route has the right of way: wait at its edge while the player comes, and once on it get across; nobody waits for ever
    const own = (f) => { const i = Math.max(0, Math.min(n - 1, Math.round(f))), o = rt.ownAt2(r.x[i], r.z[i]); return o && Math.abs(o.lat) < rt.half(o.s, o.lat) + 0.4 && Math.abs(rt.elev(o.s) - r.y[i]) < 2.5 ? o : null; }, onIt = c.x < 1e8 && own(c.f), pd = Math.hypot(c.x - me.x, c.z - me.z);
    { const d = city.signals.stopStreet(r, c.f, c.dir, c.v || 0); if (d !== null) { want = Math.min(want, Math.max(0, (d - 2.6) * 0.75)); if (d < 9) c.stuck = 0; } }
    if (!onIt) for (const k of [0.9, 1.7, 2.4]) { const o = own(c.f + c.dir * k); if (o && Math.hypot(o.s !== undefined ? rt.pos(o.s)[0] - me.x : 99, rt.pos(o.s)[1] - me.z) < 16 + me.speed * 2.6 && me.speed > 0.6) { want = Math.min(want, Math.max(0, (k - 0.75) * ST * 0.6)); break; } }
    if (c.stuck > 5 && pd > 6) c.go = 4; c.go = Math.max(0, (c.go || 0) - dt); if (c.x < 1e8) { if (!(onIt && pd > 6.5) && !(c.go > 0 && pd > 5.4)) ahead(me.x, me.z, 2.1); if (!(c.go > 0)) for (const o of this.M) if (o !== c && o.x < 1e8) ahead(o.x, o.z, 1.6); if (!(c.go > 0)) for (const o of this.P) if (o.x < 1e8) ahead(o.x, o.z, 1.15); }
    if (r.p1) for (const o of this.cy.traffic || []) if (o.x < 1e8) ahead(o.x, o.z, 1.7);
    const left = (c.dir > 0 ? n - 1 - c.f : c.f) * ST; if (left < 14 && !r.p1) want = Math.min(want, 4.5); c.v += Math.max(-7 * dt, Math.min(2.2 * dt, want - c.v)); c.stuck = c.v < 0.3 ? (c.stuck || 0) + dt : 0; if (c.stuck > 14 && Math.hypot(c.x - me.x, c.z - me.z) > 50) { c.r = null; return; }
    // nose to nose with him on his road: out of his way, backwards
    if (onIt && c.stuck > 2.5 && pd < 7 && me.speed < 0.8) c.back = 6; if (c.back > 0) { c.back -= dt; c.v = -1.9; if (!onIt && pd > 6.4) { c.back = 0; c.v = 0; } if (c.f - c.dir * 0.05 <= 0 || c.f - c.dir * 0.05 >= n - 1) { c.back = 0; c.v = 0; } }
    c.f += c.dir * c.v * dt / ST;
    if (r.p1 && c.f >= n - 1.05) { const o = rt.ownAt2(c.x, c.z); if (!o) { c.r = null; return; } c.main = { s: o.s, d: o.lat, w: r.p1.same ? 1 : -1 }; this._main(c, dt, me); return; }      // it has run into his road: on along that, in the lane it came to
    if (c.f <= 0 || c.f >= n - 1) {      // the end of this street: on into one that joins it, or round and back
      const g = r.g0 + (c.f <= 0 ? 0 : n - 1), O = (city.links.get(g) || []).map((q) => [city.R[city.of[q]], q]).filter(([R]) => R.cls !== 'trunk' && R.cls !== 'motorway' && !R.ramp), e = O[Math.floor(Math.random() * O.length)]; if (!e) { if (Math.hypot(c.x - me.x, c.z - me.z) > 70) { c.r = null; return; } c.dir = -c.dir; c.f = Math.min(n - 1.01, Math.max(0.01, c.f)); if (r.one) { c.r = null; return; } } else { const [R, q] = e, i = q - R.g0; c.dir = R.one ? 1 : i < 2 ? 1 : i > R.x.length - 3 ? -1 : Math.random() < 0.5 ? 1 : -1; if (R.one && i > R.x.length - 3) { c.r = null; return; } c.r = R; c.f = Math.min(R.x.length - 1.01, Math.max(0.01, i)); c.mix = 1; c.mx = c.x; c.mz = c.z; c.mp = c.psi; }
    } else for (const q of c.f % 1 < 0.08 && Math.random() < 0.06 ? city.links.get(r.g0 + Math.floor(c.f)) || [] : []) { const R = city.R[city.of[q]], i = q - R.g0; if (R.cls === 'trunk' || R.ramp || R.x.length < 6 || i < 0 || (R.one && i > R.x.length - 4)) continue; c.r = R; c.f = Math.min(R.x.length - 1.01, i + 0.01); c.dir = R.one || i < 2 ? 1 : i > R.x.length - 3 ? -1 : Math.random() < 0.5 ? 1 : -1; c.mix = 1; c.mx = c.x; c.mz = c.z; c.mp = c.psi; break; }
    const Q = c.r, i = Math.max(0, Math.min(Q.x.length - 2, Math.floor(c.f))), t = c.f - i, dth = Math.atan2(Math.sin(Q.th[i + 1] - Q.th[i]), Math.cos(Q.th[i + 1] - Q.th[i])), th = Q.th[i] + dth * t, l = lane(Q) * c.dir, sl = (Q.y[i + 1] - Q.y[i]) / ST * c.dir; let x = Q.x[i] + (Q.x[i + 1] - Q.x[i]) * t + Math.cos(th) * l, z = Q.z[i] + (Q.z[i + 1] - Q.z[i]) * t - Math.sin(th) * l, psi = th + (c.dir < 0 ? Math.PI : 0); const y = Q.y[i] + (Q.y[i + 1] - Q.y[i]) * t;
    if (c.mix > 0) { c.mix = Math.max(0, c.mix - dt * Math.max(0.25, c.v / 11)); const k = ss(0, 1, c.mix); c.mx += Math.sin(c.mp) * c.v * dt * k; c.mz += Math.cos(c.mp) * c.v * dt * k; x = lerp(x, c.mx, k); z = lerp(z, c.mz, k); psi += Math.atan2(Math.sin(c.mp - psi), Math.cos(c.mp - psi)) * k; }
    this._put(c, x, y, z, psi, sl);
  }
}

// ---------------------------------------------------------------- people on the pavements near the player
export class Walkers {
  constructor(cy, rt, n = 14) { this.cy = cy; this.rt = rt; this.L = Array.from({ length: n }, (_, i) => ({ id: -1, seed: 40.7 + i * 3.7, r: null })); }
  dispose() { for (const w of this.L) if (w.id >= 0) { this.cy.crowd.remove(w.id); w.id = -1; } }
  shift() { /* they stand on the streets, which move */ }
  update(dt, me) {
    const rt = this.rt, city = rt.city, crowd = this.cy.crowd, on = city.w(me.x, me.z) > 0.25; for (const w of this.L) {
      const gone = w.r && Math.hypot(w.x - me.x, w.z - me.z) > 125; if (!on || gone) { if (w.id >= 0) crowd.remove(w.id); w.id = -1; w.r = null; if (!on) continue; }
      if (!w.r) { if (Math.random() > dt * 3) continue; const a = Math.random() * 6.283, d = 45 + Math.random() * 65, st = city.street(me.x + Math.sin(a) * d, me.z + Math.cos(a) * d, null, 9), r = st && st.q && st.q.r; if (!r || !r.city || r.ramp || r.cls === 'trunk' || r.cls === 'motorway' || r.cls === 'service' || r.x.length < 6 || city.w(r.x[st.q.i], r.z[st.q.i]) < 0.4) continue; w.r = r; w.f = Math.min(r.x.length - 1.2, Math.max(0.2, st.q.i)); w.sg = Math.random() < 0.5 ? 1 : -1; w.dir = Math.random() < 0.5 ? 1 : -1; w.v = 1.05 + Math.random() * 0.55; w.ph = Math.random() * 6; w.off = 0.6 + Math.random() * 0.8; w.wait = 0; w.x = r.x[Math.round(w.f)]; w.z = r.z[Math.round(w.f)]; }
      const r = w.r; if (w.wait > 0) w.wait -= dt; else { w.f += w.dir * w.v * dt / ST; w.ph += dt * w.v * 5.4; if (w.f < 0.3 || w.f > r.x.length - 1.3) { w.dir = -w.dir; w.f = Math.min(r.x.length - 1.31, Math.max(0.31, w.f)); w.wait = Math.random() * 3; } else if (Math.random() < dt * 0.02) w.wait = 2 + Math.random() * 5; }
      const i = Math.max(0, Math.min(r.x.length - 2, Math.floor(w.f))), t = w.f - i, th = r.th[i], d = w.sg * (r.hw + w.off); w.x = r.x[i] + (r.x[i + 1] - r.x[i]) * t + Math.cos(th) * d; w.z = r.z[i] + (r.z[i + 1] - r.z[i]) * t - Math.sin(th) * d; const y = r.y[i] + (r.y[i + 1] - r.y[i]) * t + 0.12, o = rt.ownAt2(w.x, w.z); if (o && Math.abs(o.lat) < rt.half(o.s, o.lat) + 0.5 && w.wait <= 0) { w.dir = -w.dir; w.f += w.dir * 0.35; }
      if (w.id < 0 && (w.id = crowd.add(w.seed)) < 0) { w.r = null; continue; } crowd.pose(w.id, w.x, y, w.z, th + (w.dir < 0 ? Math.PI : 0) + (w.wait > 0 ? w.sg * -1.4 : 0), w.ph, w.wait > 0 ? 0 : 1);
    }
  }
}
