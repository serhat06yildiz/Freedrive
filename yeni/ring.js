// The Nürburgring Nordschleife as it was measured. The surface comes from an airborne laser survey (one cross-section per metre, 17 points from edge to edge), the edges of the
// asphalt, the kerbs, the guard rails and the colours of the ground from aerial pictures, the trees and houses from the same surveys (src/ring_*.py.txt make the files in ring/).
// To the road engine (canyon.js) it is a route that closes on itself: s runs on past the end of the lap and is set back by one lap there (wrap).
import { kept } from './route-data.js';
import { SEA } from './scenic.js';

const VER = 'be6fff';
export const LAP = 20800, CHUNKS = 208;          // stations round the lap (0.9986 m apart; the engine takes them for metres)
const lerp = (a, b, t) => a + (b - a) * t, ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mod = (i) => ((i % LAP) + LAP) % LAP;
const lin = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const hash = (a, b = 0) => { const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x); };

async function unbox(buf) {
  if (typeof DecompressionStream === 'undefined') throw Object.assign(new Error('old browser'), { say: 'This browser is too old for the Nordschleife. Update it and try again.' });
  const b = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(), n = new DataView(b).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))), o = { meta: h.meta }, T = { i2: Int16Array, u2: Uint16Array, u1: Uint8Array };
  for (const [k, [t, at, len]] of Object.entries(h.a)) o[k] = new T[t](b, 4 + n + at, len); return o;
}
const words = (p) => { const n = p.length >> 1, o = new Int16Array(n); for (let i = 0; i < n; i++) o[i] = p[i] | (p[n + i] << 8); return o; };      // low bytes first, then the high ones
// rows are kept as differences along the road, column after column
const cols = (p, m) => { const w = words(p), o = new Int16Array(w.length), n = w.length / m; for (let c = 0; c < m; c++) { let v = 0; for (let i = 0; i < n; i++) o[i * m + c] = v += w[c * n + i]; } return o; };

let FILES = null;
async function files(busy) {
  if (FILES) return FILES; const N = ['track.bin', 'land.bin', 'photo.bin', 'houses.bin'], W = [0.2, 0.4, 0.3, 0.1]; let got = 0; busy?.('Loading the Nordschleife…', 0.05);
  const R = await Promise.all(N.map(async (f, i) => { const b = await kept(new URL(`./ring/${f}?v=${VER}`, import.meta.url).href, 'arrayBuffer', { timeout: 90000 }); got += W[i]; busy?.('Loading the Nordschleife…', 0.05 + 0.55 * got); return b; }));
  const [T, L, H] = await Promise.all([unbox(R[0]), unbox(R[1]), unbox(R[3])]); return (FILES = { T, L, H, photo: R[2] });
}

export class Ring {
  static async open(busy) { const F = await files(busy); busy?.('Laying the track…', 0.66); await new Promise((r) => setTimeout(r, 0)); const w = new Ring(F); await w.photo.near(...w.pos(w.meta.go), 900); w.photo.rest(); return w; }
  constructor({ T, L, H, photo }) {
    const M = this.meta = T.meta, n = LAP; this.ring = true; this.n = n; this.len = LAP; this.ox = this.oz = 0; this.step = M.step; M.go = 19440;      // where one drives off: past the way in at the Döttinger Höhe
    const x = this.px = new Float64Array(n), z = this.pz = new Float64Array(n), y = this.hc = new Float32Array(n); let a = M.x0, b = M.z0, c = M.y0; for (let i = 0; i < n; i++) { x[i] = (a += T.dx[i]) / 1000; z[i] = (b += T.dz[i]) / 1000; y[i] = (c += T.dy[i]) / 1000 + M.low + SEA; }
    const th = this.dir = new Float32Array(n), kp = this.bend = new Float32Array(n); for (let i = 0; i < n; i++) { const p = mod(i - 3), q = mod(i + 3); th[i] = Math.atan2(x[q] - x[p], z[q] - z[p]); } for (let i = 0; i < n; i++) { const d = th[mod(i + 5)] - th[mod(i - 5)]; kp[i] = Math.atan2(Math.sin(d), Math.cos(d)) / 10; }
    this.sf = cols(T.road, 17); this.vg = cols(T.verge, 14); const f = (A, k) => Float32Array.from(A, (v) => v / k); this.eL = f(T.eL, 30); this.eR = f(T.eR, 30); this.rL = f(T.rL, 14); this.rR = f(T.rR, 14); this.apart = f(T.lim, 14); this.kb = T.kb; this.tone = T.tone; this.col = T.col; this.gf = T.gf; this.vo = M.vo;
    this.dem = new Dem(L, M); this.photo = new Photo(L, M, photo); this.wood = L.wood; this.forest = new Forest(L, M); this.houses = new Houses(H, M);
    // ---- what the engine asks of any route
    this.stops = []; this.others = []; this.places = []; this.villages = []; this.tunnels = []; this.bridges = M.bridges; this.lands = [[0, 'DE']]; this.anySea = false; this.seed = 7; this.from = { name: 'Nordschleife' }; this.to = { name: 'Nordschleife' }; this.o = [0, 0, 0, 0, 0, 0]; this.hit = { s: 0, a: 99, w: 8, sea: 0, hole: false, roof: false };
    this.names = M.names.map(([name, s], i, A) => ({ name, s, to: i + 1 < A.length ? A[i + 1][1] : LAP })); this.x = Array.from({ length: LAP / 2 }, (_, i) => x[i * 2]); this.z = Array.from({ length: LAP / 2 }, (_, i) => z[i * 2]);      // (for the map of the lap)
    this.land = { at: (lon, lat) => { const w = this.toWorld([lon, lat]); return this.dem.at(w[0], w[1]) - SEA; } }; this.mown = 0.5; this.wet = 1; this.med = 0; this.away = 0.55; this.tree = 1500; this.g1 = this.g2 = 0.1; this.g3 = 0.35; this.g4 = 0;
    this.cells = new Map(); for (let i = 0; i < n; i += 3) { const k = Math.floor(x[i] / 32) * 4096 + Math.floor(z[i] / 32); let q = this.cells.get(k); if (!q) this.cells.set(k, q = []); q.push(i); }
    this.br = new Uint8Array(n); for (const [p, q] of M.bridges) for (let i = p; i < q; i++) this.br[mod(i)] = 1;
    for (const [A, E] of [[this.rL, this.eL], [this.rR, this.eR]]) for (const [p, q] of M.bridges) for (let i = p - 16; i < q + 16; i++) { const k = mod(i), t = ss(0, 16, i < p ? i - p + 16 : i >= q ? q + 16 - i : 16); A[k] = lerp(A[k], Math.min(A[k], E[k] + 1.35), t); }      // on a bridge the rail stands at its edge
  }
  get title() { return 'Nordschleife'; }
  // ---- the line
  pos(s) { const f = Math.floor(s), t = s - f, i = mod(f), j = (i + 1) % LAP; return [lerp(this.px[i], this.px[j], t), lerp(this.pz[i], this.pz[j], t)]; }
  heading(s) { const f = Math.floor(s), i = mod(f), j = (i + 1) % LAP, d = this.dir[j] - this.dir[i]; return this.dir[i] + Math.atan2(Math.sin(d), Math.cos(d)) * (s - f); }
  curvature(s) { return this.bend[mod(Math.round(s))]; }
  elev(s) { const f = Math.floor(s), i = mod(f); return lerp(this.hc[i], this.hc[(i + 1) % LAP], s - f); }
  side(s, d) { const p = this.pos(s), t = this.heading(s); return [p[0] + Math.cos(t) * d, p[1] - Math.sin(t) * d]; }
  _v(A, s) { const f = Math.floor(s), i = mod(f); return lerp(A[i], A[(i + 1) % LAP], s - f); }
  // two lanes the same way: on the right one drives, on the left one passes
  sec(s, o = {}) {
    for (const k of ['v', 'p', 'mot', 'dv', 'vl', 'vr', 'lot', 'stone', 'l3', 'l4', 'gap', 'mL', 'mR', 'coast', 'snowy', 'lay', 'urb', 'city', 'uW', 'fkO', 'fkSide', 'nar']) o[k] = 0; o.sT = o.sE = o.sR = o.kind = null;
    o.uni = 1; o.n = 2; o.lan = 2; o.mh = -3.5; o.eL = this._v(this.eL, s); o.eR = this._v(this.eR, s); o.e = (o.eL + o.eR) / 2; o.rL = o.hl = this._v(this.rL, s); o.rR = o.hr = this._v(this.rR, s); return o;
  }
  half(s, sg = 0) { return sg > 0 ? this._v(this.rL, s) : sg < 0 ? this._v(this.rR, s) : Math.max(this._v(this.rL, s), this._v(this.rR, s)); }
  lay() { return 0; } uni() { return true; } asph(s) { return (this._v(this.eL, s) + this._v(this.eR, s)) / 2; } urb() { return 0; } soft() { return false; } seaAt() { return 0; } inTunnel() { return null; } onBridge() { return null; } village() { return 0; } villageNear() { return null; } plaza() { return 0; } view() { return null; } lot() { return 0; } medianOpen() { return false; } lift() { return 0; } depth() { return 0; } stopNear() { return null; }
  clim() { return this; } styleAt() { return { style: 0 }; } cover() { return this.o; }
  shift(dx, dz) { this.ox += dx; this.oz += dz; }      // never asked for: the whole of it lies within 3.6 km of its middle
  // the corner one is in, or the next one if it starts right ahead
  corner(s) { s = mod(s); const N = this.names; let i = N.length - 1; while (i > 0 && N[i].s > s) i--; return N[i]; }
  next(s) { s = mod(s); const N = this.names, i = N.findIndex((q) => q.s > s); return i < 0 ? { ...N[0], d: LAP - s } : { ...N[i], d: N[i].s - s }; }

  // ---- heights. d: metres from the middle of the asphalt, to the left positive
  _row(i, d) {      // over one cross-section, against its middle
    const eL = this.eL[i], eR = this.eR[i]; if (d <= eL && d >= -eR) { const f = Math.min(15.999, Math.max(0, (eL - d) / (eL + eR) * 16)), k = f | 0, r = this.sf, o = i * 17 + k; return (r[o] + (r[o + 1] - r[o]) * (f - k)) / 500; }
    const V = this.vo, v = this.vg, left = d > 0, a = Math.min(this.br[i] ? 1 : 99, left ? d - eL : -d - eR); let p = this.sf[i * 17 + (left ? 0 : 16)] / 500, w = 0; for (let k = 0; k < 7; k++) { const h = v[i * 14 + (left ? 6 - k : 7 + k)] / 100; if (a <= V[k]) return p + (h - p) * (a - w) / (V[k] - w); p = h; w = V[k]; } return p;
  }
  top(s, d) { const f = Math.floor(s), t = s - f, i = mod(f), j = (i + 1) % LAP; return lerp(this.hc[i] + this._row(i, d), this.hc[j] + this._row(j, d), t); }
  // how far the measured strip reaches on that side
  reach(i, sg) { if (this.br[i]) return (sg > 0 ? this.rL[i] : this.rR[i]) + 0.4; return Math.min((sg > 0 ? this.eL[i] : this.eR[i]) + 11, this.apart[i] > 15.9 ? 99 : this.apart[i]); }
  _near(x, z) {
    let b = 1e9, bi = -1; const u = Math.floor(x / 32), v = Math.floor(z / 32), X = this.px, Z = this.pz; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const k of this.cells.get((u + i) * 4096 + v + j) || []) { const e = (X[k] - x) ** 2 + (Z[k] - z) ** 2; if (e < b) { b = e; bi = k; } } if (bi < 0) return -1;
    for (const o of [-2, -1, 1, 2]) { const k = mod(bi + o), e = (X[k] - x) ** 2 + (Z[k] - z) ** 2; if (e < b) { b = e; bi = k; } } return bi;
  }
  road(x, z) { const h = this.hit, i = this._near(x, z); if (i < 0) { h.a = 99; h.w = 8; h.i = -1; return 99; } const t = this.dir[i], u = x - this.px[i], v = z - this.pz[i]; h.i = i; h.d = u * Math.cos(t) - v * Math.sin(t); h.s = i + u * Math.sin(t) + v * Math.cos(t); h.a = Math.abs(h.d); h.w = h.d > 0 ? this.rL[i] : this.rR[i]; return h.a; }
  // the ground, for those who draw it or put something on it: under the measured strip it lies a little lower, so that it never shows through
  ground(x, z, res = 0) {
    const a = this.road(x, z), g = this.dem.at(x, z), h = this.hit; h.sea = 0; h.hole = h.roof = false; if (h.i < 0) return g; const R = this.reach(h.i, h.d); if (this.br[h.i]) return a < R + 3 ? Math.min(g, this.hc[h.i] - 1.6) : g;
    if (a < R) { const y = this.top(h.s, h.d); return res ? Math.min(y, Math.max(g, y - 1)) - 0.12 - Math.min(0.9, (R - a) * 0.3) * Math.min(1.6, 0.4 + res * 0.1) : y; }
    return a < R + 6 ? lerp(this.top(h.s, Math.sign(h.d) * R), g, (a - R) / 6) - (res ? 0.05 : 0) : g;
  }
  // under a wheel
  height(cy, x, z) { const L = cy.locate(x, z), i = mod(Math.round(L.s)), a = Math.abs(L.d); if (L.dist2 > 900 || a > this.reach(i, L.d)) return this.ground(x, z); let y = this.top(L.s, L.d) + 0.012; const o = a - (L.d > 0 ? this.eL[i] : this.eR[i]); if (o > 0 && o < 1 && (this.kb[i] & (L.d > 0 ? 1 : 2))) y += 0.045 * ss(0, 0.2, o) * (0.62 + 0.38 * Math.cos(L.s * 6.283 / 0.62)); return y; }
  wall(cy, cx, cz, r) { const L = cy.locate(cx, cz), sg = L.d >= 0 ? 1 : -1, o = Math.abs(L.d) + r - (sg > 0 ? this._v(this.rL, L.s) : this._v(this.rR, L.s)); if (o <= 0 || o > 9) return null; const t = this.heading(L.s); return [-Math.cos(t) * sg, Math.sin(t) * sg, o]; }
  room(L) { return L.d >= 0 ? this._v(this.rL, L.s) - L.d : this._v(this.rR, L.s) + L.d; }

  // ---- maps: degrees from metres by a polynomial, the other way round by asking twice
  toMap(x, z) { const a = -(x + this.ox) / 1000, b = (z + this.oz) / 1000, p = (c) => c[0] + c[1] * a + c[2] * b + c[3] * a * a + c[4] * a * b + c[5] * b * b; return [p(this.meta.lon), p(this.meta.lat)]; }
  toWorld([lon, lat]) { const { lon: A, lat: B } = this.meta; let a = 0, b = 0; for (let k = 0; k < 4; k++) { const m = this.toMap(-a * 1000 - this.ox, b * 1000 - this.oz), u = lon - m[0], v = lat - m[1], D = A[1] * B[2] - A[2] * B[1]; a += (u * B[2] - v * A[2]) / D; b += (v * A[1] - u * B[1]) / D; } return [-a * 1000 - this.ox, b * 1000 - this.oz]; }

  // past the end of the lap the numbers start again; what is built is the same, it only gets its other name
  wrap(cy) {
    const s = cy.sAt(cy.ni), q = s > LAP + 260 ? -1 : s < -260 ? 1 : 0; if (!q) return 0; const D = q * LAP; cy.ni += D / 2; const C = new Map(); for (const [k, g] of cy.chunks) { C.set(k + q * CHUNKS, g); if (g.userData.job) g.userData.job.ci = k + q * CHUNKS; } cy.chunks = C;
    for (const c of cy.traffic) c.s += D; if (cy._meS !== undefined) cy._meS += D; return q;
  }
  // a car's place, counted from where the player is
  close(s, me) { return me + ((s - me + LAP * 1.5) % LAP) - LAP / 2; }
}

// the hills, on a grid of 5 m
class Dem {
  constructor(L, M) { const { nx, nz } = L.meta, w = words(L.h), H = this.H = new Int16Array(nx * nz); for (let j = 0; j < nz; j++) { let row = 0; for (let i = 0; i < nx; i++) { const q = j * nx + i; row += w[q]; H[q] = (j ? H[q - nx] : 0) + row; } } this.nx = nx; this.nz = nz; this.g = L.meta.g; this.M = M; this.y = M.low + SEA; }
  at(x, z) { const u = Math.min(this.nx - 1.001, Math.max(0, (this.M.cx - x) / this.g)), v = Math.min(this.nz - 1.001, Math.max(0, (z + this.M.cz) / this.g)), i = u | 0, j = v | 0, a = u - i, b = v - j, q = j * this.nx + i, H = this.H; return ((H[q] * (1 - a) + H[q + 1] * a) * (1 - b) + (H[q + this.nx] * (1 - a) + H[q + this.nx + 1] * a) * b) / 10 + this.y; }
}

// the colours of the ground, 2 m to the point, in squares of 500 m that are unpacked when they are wanted
class Photo {
  constructor(L, M, b) { this.at = L.meta.tiles; this.w = L.meta.tw; this.h = this.at.length / 2 / this.w; this.M = M; this.b = b; this.T = new Array(this.at.length / 2).fill(null); this.rev = 0; }
  async _load(k) { if (this.T[k]) return; try { const im = await createImageBitmap(new Blob([new Uint8Array(this.b, this.at[k * 2], this.at[k * 2 + 1])], { type: 'image/jpeg' })), c = this.cv ??= Object.assign(document.createElement('canvas'), { width: 252, height: 252 }), g = this.cg ??= c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0); im.close?.(); const d = g.getImageData(0, 0, 252, 252).data, t = new Uint16Array(252 * 252); for (let i = 0; i < t.length; i++) t[i] = (d[i * 4] >> 3) << 11 | (d[i * 4 + 1] >> 2) << 5 | d[i * 4 + 2] >> 3; this.T[k] = t; this.rev++; } catch (e) { console.warn('photo', k, e.message); this.T[k] = new Uint16Array(252 * 252).fill(0x4a87); } }
  _order(x, z) { const u = (this.M.cx - x) / 500, v = (z + this.M.cz) / 500, L = []; for (let j = 0; j < this.h; j++) for (let i = 0; i < this.w; i++) L.push([j * this.w + i, Math.max(0, Math.abs(i + 0.5 - u) - 0.5, Math.abs(j + 0.5 - v) - 0.5) * 500]); return L.sort((a, b) => a[1] - b[1]); }
  async near(x, z, R) { for (const [k, d] of this._order(x, z)) if (d < R) await this._load(k); }
  async rest() { for (const [k] of this._order(0, 0)) if (!this.T[k]) { await this._load(k); await new Promise((r) => setTimeout(r, 12)); } }
  // -> c: linear red, green, blue
  get(x, z, c) {
    const u = Math.min(this.w * 500 - 1, Math.max(0, this.M.cx - x)), v = Math.min(this.h * 500 - 1, Math.max(0, z + this.M.cz)), i = Math.floor(u / 500), j = Math.floor(v / 500), t = this.T[j * this.w + i]; if (!t) { c[0] = 0.06; c[1] = 0.08; c[2] = 0.05; return false; }
    const a = (u - i * 500) / 2, b = (v - j * 500) / 2, p = a | 0, q = b | 0, f = a - p, g = b - q; let R = 0, G = 0, B = 0; for (const [o, w] of [[q * 252 + p, (1 - f) * (1 - g)], [q * 252 + p + 1, f * (1 - g)], [q * 252 + 252 + p, (1 - f) * g], [q * 252 + 253 + p, f * g]]) { const k = t[o]; R += lin[(k >> 11) * 255 / 31 | 0] * w; G += lin[(k >> 5 & 63) * 255 / 63 | 0] * w; B += lin[(k & 31) * 255 / 31 | 0] * w; } c[0] = R; c[1] = G; c[2] = B; return true;
  }
}

// every tree that stands there: where, how tall, needles or leaves
class Forest {
  constructor(L, M) { this.L = L; this.M = M; this.w = L.meta.cw; const c = L.cnt, a = this.a = new Uint32Array(c.length + 1); for (let i = 0; i < c.length; i++) a[i + 1] = a[i] + c[i]; }
  *in(x0, z0, x1, z1) {
    const { L, M } = this, e0 = Math.floor((M.cx - x1) / 200), e1 = Math.floor((M.cx - x0) / 200), n0 = Math.floor((z0 + M.cz) / 200), n1 = Math.floor((z1 + M.cz) / 200);
    for (let n = Math.max(0, n0); n <= Math.min(28, n1); n++) for (let e = Math.max(0, e0); e <= Math.min(this.w - 1, e1); e++) { const c = n * this.w + e; for (let i = this.a[c]; i < this.a[c + 1]; i++) { const x = M.cx - (e * 200 + (L.tx[i] + hash(i, 1)) / 1.28), z = n * 200 + (L.tz[i] + hash(i, 2)) / 1.28 - M.cz; if (x >= x0 && x < x1 && z >= z0 && z < z1) yield [x, z, (L.th[i] & 254) / 5, L.th[i] & 1, i]; } }
  }
}

class Houses {
  constructor(H, M) { const n = H.meta.n, v = words(H.v), m = v.length / 3; this.v = v; this.m = m; this.L = []; let at = 0; for (let i = 0; i < n; i++) { const c = H.c[i]; this.L.push({ x: H.o[i * 3] / 4, y: H.o[i * 3 + 1] / 20 + M.low + SEA, z: H.o[i * 3 + 2] / 4, at, n: c, roof: [lin[H.r[i * 3]], lin[H.r[i * 3 + 1]], lin[H.r[i * 3 + 2]]], id: i }); at += c * 3; } }
  in(x0, z0, x1, z1) { return this.L.filter((h) => h.x >= x0 && h.x < x1 && h.z >= z0 && h.z < z1); }
}
export { lin, hash, mod, ss };
