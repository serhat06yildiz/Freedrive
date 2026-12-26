// A drivable road made by itself from live map data (route-data.js). Nothing in here knows any particular place:
//   Route      the centre line, its heights, widths, tunnels, bridges and villages, and the shape of the ground around it
//   RouteLand  the ground, sea and everything that grows or stands on it, built in square pieces around the car
// World axes: x = west, z = north (so that +d, the left of travel, matches the rest of the game), y = height, sea at SEA.
import { dropSheet } from './signs.js';
import { placeViews, viewDepth } from './views.js';
import * as THREE from 'three';
import { plane, resample, onRoad } from './route-data.js';
import { SEA, scenicMats, scenicGeos, seaMaterial, smooth } from './scenic.js';
import { SHADOW_ONLY } from './look.js';
import { groundMaterial } from './ground.js';
import { fronts } from './facade.js';
import { boxOf, dress, ship } from './houses.js';
import { warmYard, park } from './yard.js';
import { Flora, choose, ID } from './flora.js';
import { medianGaps, layLines, judge, layHeights, sideCells, rise } from './sideroads.js';
import { peelWide } from './peel.js';
import { City } from './city.js';
import { climate, styleOf, atHome, STYLE } from './styles.js';
import { untangle, terraces, between, under as holdUp, walled, folded } from './hairpin.js';

export const STEP = 25600;        // the world is re-centred in steps of this size: a whole number of ground squares and plant cells
const RAMPS = /^(motorway|trunk|primary|secondary|tertiary)$/, LS = 20, DS = 2, NS = 8;            // metres between road samples; between the nodes the ground looks at
const GRADE = 0.085, TURN = 12.5;  // steepest road, tightest bend
const hash = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const h2 = (x, y) => hash(x * 1.31 + y * 57.77);
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
function vn(x, y) { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g); return lerp(lerp(h2(i, j), h2(i + 1, j), u), lerp(h2(i, j + 1), h2(i + 1, j + 1), u), v) * 2 - 1; }
function gauss(A, sig) {
  const r = Math.ceil(sig * 2.6), W = []; for (let k = -r; k <= r; k++) W.push(Math.exp(-k * k / (2 * sig * sig)));
  return Float64Array.from(A, (_, i) => { let s = 0, w = 0; for (let k = -r; k <= r; k++) { const j = Math.min(A.length - 1, Math.max(0, i + k)); s += A[j] * W[k + r]; w += W[k + r]; } return s / w; });
}
const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// The map line has corners no car can take. Something that cannot turn tighter than R metres is driven along it (always
// aiming a little ahead, further ahead when it has to swing wide), and its trail is the road.
function track(P, R, near = 11) {
  const n = P.length, out = [P[0].slice()], end = P[n - 1]; let x = P[0][0], z = P[0][1], th = Math.atan2(P[Math.min(n - 1, 3)][0] - x, P[Math.min(n - 1, 3)][1] - z), j = 1, k = 0, L = near;
  for (let it = 0; it < n * 6; it++) {
    while (j < n - 1 && Math.hypot(P[j][0] - x, P[j][1] - z) < L) j++;
    const dx = P[j][0] - x, dz = P[j][1] - z, d = Math.max(4, Math.hypot(dx, dz)); if (j >= n - 1 && d < L + 1) break;
    const a = wrapA(Math.atan2(dx, dz) - th), w = Math.max(-1 / R, Math.min(1 / R, Math.abs(a) > Math.PI / 2 ? Math.sign(a) : 2 * Math.sin(a) / d));
    L = Math.max(near, Math.min(2.3 * R, Math.abs(w) > 0.99 / R ? L + 0.7 : L - 0.5)); k += Math.max(-0.012, Math.min(0.012, w - k)); th += k; x += Math.sin(th); z += Math.cos(th); out.push([x, z]);
  }
  if (Math.hypot(out[out.length - 1][0] - end[0], out[out.length - 1][1] - end[1]) > 3) { const q = out[out.length - 1]; for (let i = 1; i <= 4; i++) out.push([q[0] + Math.sin(th) * i * 3, q[1] + Math.cos(th) * i * 3]); }
  return out;
}

export class Route {
  // from, to: { name, at }; shape, land, map as fetched; seed: everything that is not on the map
  constructor({ from, to, shape, land, map, stops = null, seed = 1 }) {
    this.from = from; this.to = to; this.seed = seed; this.land = land; this.map = map; this.ox = this.oz = 0;
    const c = shape.coords, mid = c[Math.floor(c.length / 2)]; this.pl = plane(mid[0], mid[1]);
    this.city = map?.city ? new City(this, map.city) : null; this._line(c); this._lanes(shape); this._ends(); this._kinds(shape); this.others = layLines(this, [...(map?.side || []), ...(map?.city?.lines || [])]); this.ways = Array.from({ length: Math.floor(this.len / 20) + 2 }, (_, i) => this._way(Math.min(this.len, i * 20))); this._lg = null; this.gaps = medianGaps(this, map?.city?.lines || []); this._heights(); this._features(); this._stops(stops); layHeights(this); this._index(); terraces(this);
    if (this.city) { this.city.finish(); this.city.raw.lines = this.city.raw.names = this.city.raw.buildings = null; }
    this.title = from.name + ' to ' + to.name;
  }
  // What the country is like at a place: humid north, Mediterranean or dry plateau, and four slowly changing numbers (-1..1)
  // that decide which soil, which rock, how green and which plants. A long road leads through all of it.
  clim(x, z) {
    const m = this.toMap(x, z), X = x + this.ox, Z = z + this.oz; this.wet = ss(40.35, 41.05, m[1] + 0.06 * vn(X / 9000, Z / 9000)) * ss(30, 31.4, m[0]); this.med = (1 - this.wet) * Math.max(1 - ss(37.35, 37.95, m[1] + 0.1 * vn(X / 8000 + 5, Z / 8000)), (1 - ss(27.8, 28.8, m[0]))); climate(m[0], m[1], this);
    this.g1 = Math.max(-1, Math.min(1, 1.35 * vn(X / 7400 + this.seed % 7, Z / 7400))); this.g2 = Math.max(-1, Math.min(1, 1.35 * vn(X / 5300 + 11, Z / 5300 + this.seed % 5))); this.g3 = Math.max(-1, Math.min(1, 1.3 * vn(X / 4100 + 23, Z / 4100))); this.g4 = Math.max(-1, Math.min(1, 1.3 * vn(X / 2700 + 41, Z / 2700))); return this;
  }
  // how people build at a place (styles.js); worked out once for every 400 m
  styleAt(x, z) { const k = Math.round((x + this.ox) / 400) * 100003 + Math.round((z + this.oz) / 400), C = this._sty ??= new Map(); let v = C.get(k); if (v) return v; const m = this.toMap(x, z), r = this.clim(x, z), region = r.med > 0.5 ? 'ak' : r.wet > 0.5 ? 'ka' : 'ic'; this.road(x, z); let cc = ''; for (const [a, c] of this.lands || []) if (a <= this.hit.s || !cc) cc = c; v = { style: styleOf(cc, m[0], m[1], this.land.at(m[0], m[1]) ?? 0, region), home: atHome(cc, m[0], m[1]) }; C.set(k, v); return v; }
  toMap(x, z) { return this.pl.from([-(x + this.ox), z + this.oz]); }                                // world -> [lon, lat]
  toWorld(ll) { const p = this.pl.to(ll); return [-p[0] - this.ox, p[1] - this.oz]; }
  // Numbers on the graphics chip are only exact to a few millimetres within ~20 km of zero, so on a long road the zero
  // point follows the car. ox, oz: where it lies now; everything random about the land is asked for by the fixed position.
  shift(dx, dz) { this.ox += dx; this.oz += dz; for (let i = 0; i < this.n; i++) { this.x[i] -= dx; this.z[i] -= dz; } for (const r of this.others) for (let i = 0; i < r.x.length; i++) { r.x[i] -= dx; r.z[i] -= dz; } for (const p of this.places) p.w = undefined; this._index(); }

  // ---------------------------------------------------------------- the line: map points -> a road one can steer along
  _line(coords) {
    const U = resample(coords.map((c) => { const p = this.pl.to(c); return [-p[0], p[1]]; }), 4), gx = gauss(U.map((p) => p[0]), 3), gz = gauss(U.map((p) => p[1]), 3), G = resample(U.map((_, i) => [gx[i], gz[i]]), 2), u = untangle(resample(track(G, TURN), DS), G);
    this.folds = u.K.map(([a, b]) => [a * DS, b * DS]); this._set(u.K.length ? resample(u.P, DS) : u.P);
  }
  // where it ends among streets, one drives on into them: the road stops at a whole hundred metres and the town's own street takes over
  _ends() {
    this.openA = !!this.city && this.city.w(this.x[0], this.z[0]) > 0.3; this.openB = !!this.city && this.n > 400 && this.city.w(this.x[this.n - 1], this.z[this.n - 1]) > 0.3;
    if (this.openB) { const m = Math.floor((this.n - 1) / 50) * 50 + 1; for (const k of ['x', 'z', 'th', 'kap']) this[k] = this[k].slice(0, m); this.n = m; this.len = (m - 1) * DS; }
  }
  // cut: samples after which the line steps sideways (the seams of an interchange, _lanes)
  _set(P, cut = null) {
    this.sk = cut && cut.length ? new Set(cut) : null; const K = this.sk, m = P.length; this.n = m; this.len = (m - 1) * DS;
    this.x = Float64Array.from(P, (p) => p[0]); this.z = Float64Array.from(P, (p) => p[1]); const th = new Float64Array(m);
    for (let i = 0; i < m; i++) { const a = K && K.has(i - 1) ? i : Math.max(0, i - 1), b = K && K.has(i) ? i : Math.min(m - 1, i + 1), t = Math.atan2(this.x[b] - this.x[a], this.z[b] - this.z[a]); th[i] = i ? th[i - 1] + wrapA(t - th[i - 1]) : t; }
    this.th = gauss(th, 1); this.kap = Float32Array.from(this.th, (_, i) => (this.th[Math.min(m - 1, i + 1)] - this.th[Math.max(0, i - 1)]) / (Math.min(m - 1, i + 1) - Math.max(0, i - 1)) / DS);
  }
  at(arr, s) { const f = s / DS, i = Math.min(this.n - 2, Math.max(0, Math.floor(f))), t = Math.min(1, Math.max(0, f - i)); if (this.sk && this.sk.has(i)) return arr[t < 0.5 ? i : i + 1]; return arr[i] + (arr[i + 1] - arr[i]) * t; }
  heading(s) { return this.at(this.th, s); }
  curvature(s) { return s < 0 || s > this.len ? 0 : this.at(this.kap, s); }
  elev(s) { return this.at(this.y, s); }
  // beyond either end the road runs straight on
  pos(s) { const c = Math.min(this.len, Math.max(0, s)), o = s - c, t = this.heading(c); return [this.at(this.x, c) + Math.sin(t) * o, this.at(this.z, c) + Math.cos(t) * o]; }

  // ---------------------------------------------------------------- motorway, main road, ramp, toll road
  // s of the spot on the road nearest to a map point (looked for within `win` metres of s0, or anywhere); its distance and side
  near(at, s0 = null, win = 0) {
    const w = this.toWorld(at), i0 = s0 === null ? 0 : Math.max(0, Math.floor((s0 - win) / DS)), i1 = s0 === null ? this.n - 1 : Math.min(this.n - 1, Math.ceil((s0 + win) / DS)); let b = 1e18, k = i0;
    const try1 = (i) => { const d = (this.x[i] - w[0]) ** 2 + (this.z[i] - w[1]) ** 2; if (d < b) { b = d; k = i; } }; for (let i = i0; i <= i1; i += 8) try1(i); const c = k; for (let i = Math.max(0, c - 8); i <= Math.min(this.n - 1, c + 8); i++) try1(i);
    const t = this.th[k]; return { s: k * DS, d: Math.sqrt(b), side: (w[0] - this.x[k]) * Math.cos(t) - (w[1] - this.z[k]) * Math.sin(t) > 0 ? 1 : -1 };
  }
  // What kind of road it is, and how wide. Every 20 m the way on the map it runs on is looked up: its class, its direction, a ramp or
  // not, and the number of lanes: counted by someone for the map (route-data.js, fetchLanes), told by the router at junctions, or what
  // a road of that class has. A one-way main road is one half of a divided road: it is laid out with both halves, and moved over so
  // that the lanes one drives on lie where they really are.
  _lanes(shape) {
    const N = Math.floor(this.len / LS) + 2, C = 60, G = new Map(), P = [], c0 = this.city?.raw.lines || [], src = [...(this.map?.side || []), ...c0, ...(shape.osm || [])], S = shape.spans0 = [];
    const cum = shape.total || this.len, K = shape.kinds || []; K.forEach((k, i) => S.push([k.d / cum * this.len, (i < K.length - 1 ? K[i + 1].d : cum) / cum * this.len, k]));
    for (const w of src) { const L = w.line.map((l) => this.pl.to(l)); for (let i = 1; i < L.length; i++) { let [ax, ay] = L[i - 1]; const [bx, by] = L[i], l = Math.hypot(bx - ax, by - ay); if (l < 0.3) continue; const ux = (bx - ax) / l, uy = (by - ay) / l; for (let t = 0; t < l; t += 45) { const e = { w, ax: ax + ux * t, ay: ay + uy * t, ux, uy, l: Math.min(45, l - t) }, k = Math.floor((e.ax + ux * e.l / 2) / C) * 100003 + Math.floor((e.ay + uy * e.l / 2) / C), g = G.get(k); if (g) g.push(e); else G.set(k, [e]); } } }
    const RANK = { motorway: 5, trunk: 4, primary: 3, secondary: 2, tertiary: 1 };
    for (let i = 0; i < N; i++) {      // map points: x east, y north
      const s = Math.min(this.len, i * LS), p = this.pos(s), t = this.heading(s), x = -p[0], y = p[1], hx = -Math.sin(t), hy = Math.cos(t); let b = 17, o = null, bo = 15, q = null, opp = 1e9, bt = 4, ot = null; const par = []; const cx = Math.floor(x / C), cy = Math.floor(y / C);
      for (let u = -2; u <= 2; u++) for (let v = -2; v <= 2; v++) for (const e of G.get((cx + u) * 100003 + cy + v) || []) { const dx = x - e.ax, dy = y - e.ay, f = dx * e.ux + dy * e.uy; if (f < -4 || f > e.l + 4) continue; const lat = dx * e.uy - dy * e.ux, d = Math.abs(lat); let dot = hx * e.ux + hy * e.uy; if (e.w.back) dot = -dot; if (Math.abs(dot) < 0.88) continue; const fits = !e.w.one || dot > 0; if (fits && d < b) { b = d; o = e; } if (fits && d < bt && e.w.tun !== undefined) { bt = d; ot = e.w; } if (fits && e.w.n && d < bo) { bo = d; q = e; q.f = dot > 0; } if (e.w.one && dot < 0 && !e.w.ramp) { const fx = e.ax + e.ux * f - x, fy = e.ay + e.uy * f - y, left = hx * fy - hy * fx; if (left > 4 && left < 75) opp = Math.min(opp, left); } else if (e.w.one && dot > 0.9 && !e.w.ramp && RANK[e.w.cls]) { const fx = e.ax + e.ux * f - x, fy = e.ay + e.uy * f - y, left = hx * fy - hy * fx; if (left > 5 && left < 45) par.push([left, RANK[e.w.cls]]); } }
      const w = q && bo < b + 5 ? q.w : o && o.w, r = o && o.w; P.push(w ? { cls: r.cls || w.cls, ramp: !!r.ramp, one: !!(r.one || w.one), n: w.n ? (q.f ? w.n : w.m) : 0, opp, up: ot ? !!(ot.br || ot.tun) : !!(r.br || r.tun), nt: ot && !ot.tun ? 1 : 0, nb: ot && !ot.br ? 1 : 0, side: !!((r.one || w.one) && !r.ramp && par.some(([l, k]) => l < opp - 3 && k >= (RANK[r.cls || w.cls] || 0))) } : null);
    }
    // what is not on the map for a moment is what it was before; one odd reading between two that agree is not believed
    for (let i = 0, l = null, a = 0; i < N; i++) { if (P[i]) { l = P[i]; a = i; } else if (l && i - a < 12) P[i] = { ...l, n: 0, ramp: false, side: false, guess: true }; } for (let i = N - 1, l = null; i >= 0; i--) if (P[i]) l = P[i]; else P[i] = l ? { ...l, n: 0, guess: true } : { cls: '', one: false, n: 0, opp: 1e9, guess: true };
    const big = { motorway: 1, trunk: 1, primary: 1 }, ramp = new Uint8Array(N); for (const [a, b, k] of S) if (k.ramp) for (let i = Math.floor(a / LS); i <= Math.min(N - 1, b / LS); i++) { ramp[i] = 1; if (P[i].guess) P[i] = { cls: 'trunk', ramp: true, one: true, n: 0, opp: 1e9 }; }      // the router knows it for a ramp where the map shows nothing
    // the road beside a main road, with that one's lanes going the same way between it and the oncoming ones, is no half of a divided road but a branch of it: treated as a ramp
    { const S0 = Uint8Array.from(P, (p) => (p.side ? 1 : 0)); for (const [a, b] of [[60, 60]]) { for (let i = 0; i < N;) { let j = i; while (j < N && S0[j] === S0[i]) j++; if (!S0[i] && i > 0 && j < N && (j - i) * LS <= a) S0.fill(1, i, j); i = j; } for (let i = 0; i < N;) { let j = i; while (j < N && S0[j] === S0[i]) j++; if (S0[i] && (j - i) * LS < b) S0.fill(0, i, j); i = j; } } P.forEach((p, i) => { P[i] = { ...p, side: !!S0[i] && !p.ramp }; }); }
    let D = P.map((p) => (p.one && !p.ramp && !p.side && (big[p.cls] || p.opp < 60) ? 1 : 0)), U = P.map((p, i) => (p.one && !D[i] ? 1 : 0)), M = P.map((p) => (p.cls === 'motorway' && !p.ramp ? 1 : 0)); for (const [a, b, k] of S) if (k.mot && !k.ramp) for (let i = Math.max(0, Math.round(a / LS)); i <= Math.min(N - 1, b / LS); i++) M[i] = D[i] = 1;
    const runs = (A) => { const o = []; for (let i = 0; i < N;) { let j = i; while (j < N && A[j] === A[i]) j++; o.push([i, j, A[i]]); i = j; } return o; }, close = (A, gap, min, no = null) => { for (const [a, b, v] of runs(A)) if (!v && a > 0 && b < N && b - a <= gap / LS && !(no && A.slice(a, b).some((_, k) => no[a + k]))) A.fill(1, a, b); for (const [a, b, v] of runs(A)) if (v && b - a < min / LS && a > 0 && b < N) A.fill(0, a, b); };
    const rampy = P.map((p, i) => p.ramp || p.side || ramp[i]); close(rampy, 60, 60); close(D, 300, 140, rampy); close(M, 300, 600, rampy); U = U.map((v, i) => (v && !D[i] ? 1 : 0)); close(U, 60, 80); for (let i = 0; i < N; i++) if (D[i]) U[i] = 0;
    // lanes one way
    const town = (i) => !!this.map && [-260, 0, 260].some((d) => { const p = this.side(Math.min(this.len, i * LS), d); return (this.city && this.city.w(p[0], p[1]) > 0.4) || this.cover(p[0], p[1], this._lo ??= new Float32Array(6))[2] > 0.4; }), told = (shape.lanes || []).map((q) => [q.d / cum * this.len / LS, q.n]), near = (i) => { const v = told.filter((q) => q[0] > i - 8 && q[0] < i + 60).map((q) => q[1]).sort((a, b) => a - b); return v.length ? Math.min(4, v[v.length >> 1]) : 0; };
    let L = P.map((p, i) => { if (D[i]) return p.n && !p.ramp ? Math.min(4, p.n) : Math.max(M[i] ? 3 : p.cls === 'trunk' && town(i) ? 3 : 2, near(i)); if (U[i]) return Math.min(2, Math.max(1, (p.n || 1) / 2)); return p.n ? Math.min(3, p.n) : 1; });
    const L0 = L.slice();
    // the same road does not change its width every few metres: the value most of the 400 m around it have
    L = L.map((v, i) => { const h = {}; for (let k = -10; k <= 10; k++) { const j = i + k; if (j >= 0 && j < N && D[j] === D[i] && U[j] === U[i]) h[L[j]] = (h[L[j]] || 0) + (P[j].n ? 2 : 1); } return +Object.keys(h).sort((a, b) => h[b] - h[a] || b - a)[0]; });
    // turning off at a junction: no road is three lanes wide round a street corner
    const corner = (i0, i1, a, b) => { const A = new Float64Array(i1 - i0); for (let i = i0; i < i1; i++) { let k = 0; for (let s = i * LS - 26; s <= i * LS + 26; s += 4) if (s >= a && s <= b) k = Math.max(k, Math.abs(this.curvature(s))); A[i - i0] = ss(1 / 60, 1 / 34, k); } return gauss(A, 0.9).map((v) => Math.min(1, v * 1.25)); }, co = corner(0, N, -1e9, 1e9);
    const rz = P.map((p, i) => (p.guess ? ramp[i] : p.ramp || p.side ? 1 : 0)); close(rz, 60, 60); const Z = this._seamsAt(N, P, rz, D, U, M, L, G, C, co, L0); if (Z.length > 1) for (const z of Z) { const a = z.a && !z.a.out, b = z.b && z.b.out; if (a || b) co.set(corner(z.i0, z.i1, a ? z.s0 + 10 : -1e9, b ? z.s1 - 10 : 1e9), z.i0); }      // (the big road one leaves does not turn: only the ramp does)
    const sm = (A, g) => { if (Z.length < 2) return gauss(A, g); const o = new Float64Array(N); for (const z of Z) o.set(gauss(A.slice(z.i0, z.i1), g), z.i0); return o; }; let lan = sm(L, 2.6).map((v, i) => 1 + (v - 1) * (1 - co[i])), div = sm(D.map((v, i) => (v && !M[i] ? 1 : 0)), 2.2).map((v, i) => ss(0.3, 0.75, v) * (1 - co[i])), mot = sm(M, 2.6).map((v, i) => ss(0.3, 0.8, v) * (1 - co[i])), uni = sm(U, 1.4).map((v) => ss(0.3, 0.7, v)); const off = sm(L.map((v, i) => (D[i] ? (M[i] ? 1.6 : 1.1) + v * 1.75 : 0)), 4).map((v, i) => v * (1 - co[i]));
    // over to its own side; distances along the road change a little with it. Where the road leaves or joins a bigger one by a ramp it steps over from
    // the middle of the one to the middle of the other at once: the bigger one goes on in full width (sideroads.js), the ramp peels off its outer lanes
    let opp = Float64Array.from(P, (_, i) => { const v = []; for (let k = -3; k <= 3; k++) if (P[i + k] && P[i + k].opp < 75) v.push(P[i + k].opp); return v.length > 2 ? v.sort((a, b) => a - b)[v.length >> 1] : NaN; });      // how far off the other carriageway lies on the map
    this._lg = [G, C]; this.upA = P.map((p) => (p.up ? 1 : 0)); this.noT = P.map((p) => (p.nt && !p.guess ? 1 : 0)); this.noB = P.map((p) => (p.nb && !p.guess ? 1 : 0));      // (surely no tunnel here, surely no bridge: one beside him belongs to the road there)
    const rampA = Float64Array.from({ length: N }, (_, i) => (rz[i] ? 1 : 0)); if (Z.length > 1) {
      for (const z of Z) for (const q of [z.a, z.b]) if (q && q.out === (q === z.a)) { const T = Math.min(130, (z.i1 - z.i0) * LS * 0.45); for (let i = z.i0; i < z.i1; i++) off[i] -= q.side * q.o * (1 - ss(0, T, Math.abs(i * LS - q.s))); }
      const get = (A, s, z) => { const f = Math.min(z.i1 - 1.001, Math.max(z.i0, s / LS)), i = Math.min(Math.floor(f), z.i1 - 2); return lerp(A[i], A[i + 1], f - i); }, W = [], cut = [], map = []; for (const z of Z) { const Q = [], at = [0], i0 = Math.ceil(z.s0 / DS), i1 = Math.min(this.n - 1, Math.ceil(z.s1 / DS) - 1); for (let i = i0; i <= i1; i++) { const d = get(off, i * DS, z), t = this.th[i]; Q.push([this.x[i] + Math.cos(t) * d, this.z[i] - Math.sin(t) * d]); const k = Q.length - 1; if (k) at.push(at[k - 1] + Math.hypot(Q[k][0] - Q[k - 1][0], Q[k][1] - Q[k - 1][1])); } const R = resample(Q, DS), n0 = W.length; for (const p of R) W.push(p); map.push({ z, n0, n1: W.length, at, i0 }); if (z.b) cut.push(W.length - 1); }
      const m = Math.floor((W.length - 1) * DS / LS) + 2, old = Array.from({ length: m }, (_, i) => { const s = i * LS, q = map.find((o) => s <= (o.n1 - 0.5) * DS) || map[map.length - 1], u = Math.max(0, Math.min(q.at[q.at.length - 1], s - q.n0 * DS)); let k = 0; while (k < q.at.length - 2 && q.at[k + 1] < u) k++; return [q.z, (q.i0 + k + (u - q.at[k]) / Math.max(1e-6, q.at[k + 1] - q.at[k])) * DS]; }), re = (A) => Float64Array.from(old, ([z, s]) => get(A, s, z));
      lan = re(lan); div = re(div); mot = re(mot); uni = re(uni); opp = re(opp); this.upA = re(this.upA); this.noT = re(this.noT); this.noB = re(this.noB); this.rampA = re(rampA); this._set(W, cut); this.seams = cut.map((e, k) => ({ ...Z[k].b, s: (e + 0.5) * DS })); this.sg = new Map(this.seams.map((q) => [Math.floor(q.s / LS), q.s]));
    } else if (off.some((v) => v > 0.5)) {
      const get = (A, s) => { const f = Math.min(N - 1.001, Math.max(0, s / LS)), i = Math.floor(f); return lerp(A[i], A[i + 1], f - i); }, Q = [], at = [0]; for (let i = 0; i < this.n; i++) { const d = get(off, i * DS), t = this.th[i]; Q.push([this.x[i] + Math.cos(t) * d, this.z[i] - Math.sin(t) * d]); if (i) at.push(at[i - 1] + Math.hypot(Q[i][0] - Q[i - 1][0], Q[i][1] - Q[i - 1][1])); }
      this._set(resample(Q, DS)); const m = Math.floor(this.len / LS) + 2; let k = 0; const old = Array.from({ length: m }, (_, i) => { const s = Math.min(at[at.length - 1], i * LS); while (k < at.length - 2 && at[k + 1] < s) k++; return (k + (s - at[k]) / Math.max(1e-6, at[k + 1] - at[k])) * DS; }), re = (A) => Float64Array.from(old, (s) => get(A, s)); lan = re(lan); div = re(div); mot = re(mot); uni = re(uni); opp = re(opp); this.upA = re(this.upA); this.noT = re(this.noT); this.noB = re(this.noB);
    }
    this.oppA = opp; this.lan = lan; this.divd = div; this.motw = mot; this.uniw = uni; for (const [a, b] of this.folds) for (let i = Math.max(0, Math.floor(a / LS) - 2); i <= Math.min(N - 1, b / LS + 2); i++) { lan[i] = 1; div[i] = mot[i] = 0; }      // nobody builds a wide road in hairpins
    this.wide = Float64Array.from(lan, (v) => Math.min(1, Math.max(0, v - 1)));
  }
  // Where the road turns off a bigger one onto a ramp, or comes off a ramp onto one, while that road itself goes on: the pieces between, [{ i0, i1 (grid), s0, s1, ramp,
  // a, b: the seams at its two ends }]. A seam: { out: onto the ramp, side: where the big road lies, seen from the ramp (+1 left), o: how far over the ramp starts, n: lanes, kind, mot }
  _seamsAt(N, P, rampy, D, U, M, L, G, C, co, L0) {
    const Z = [{ i0: 0, s0: 0 }], half = (n, m = 0) => 0.9 + 3.6 * Math.min(1, n) + 3.4 * Math.min(1, Math.max(0, n - 1)) + 3.5 * Math.max(0, n - 2) + 1.6 * m, flank = (p, t, cls, not = null) => {      // (not: there runs the road itself) how far to the left of a point such a road runs in this direction
      const x = -p[0], y = p[1], hx = -Math.sin(t), hy = Math.cos(t), cx = Math.floor(x / C), cy = Math.floor(y / C); let b = 45, o = 0; for (let u = -2; u <= 2; u++) for (let v = -2; v <= 2; v++) for (const e of G.get((cx + u) * 100003 + cy + v) || []) { if (e.w.ramp || (cls && e.w.cls !== cls)) continue; const f = (x - e.ax) * e.ux + (y - e.ay) * e.uy; if (f < -6 || f > e.l + 6) continue; let dot = hx * e.ux + hy * e.uy; if (e.w.back) dot = -dot; if (e.w.one ? dot < 0.8 : Math.abs(dot) < 0.8) continue; const lat = (e.ax + e.ux * f - x) * Math.cos(t) * -1 + (e.ay + e.uy * f - y) * -Math.sin(t); if (not !== null && Math.abs(lat - not) < 1.8) continue; if (Math.abs(lat) < b) { b = Math.abs(lat); o = lat; } } return b < 45 ? o : null; };
    for (let i = 4; i < N - 4; i++) {
      if (!!rampy[i] === !!rampy[i - 1]) continue; const out = !!rampy[i], d = out ? 1 : -1; if (!U[(out ? i : i - 1) + d]) continue;
      // back along the ramp to the spot where it really parts from the big road: the map may tell the two apart only further on
      const by = !!P[(out ? i : i - 1) + d]?.side; let b = i, cls = P[(out ? i - 1 : i) - 2 * d]?.cls, ok = false, tight = false; { let c = 0; for (let k = -30; k <= 30; k += 10) c = Math.max(c, Math.abs(this.curvature(i * LS + k))); if (c > 1 / 38) { if (c > 1 / 14 || !P[(out ? i : i - 1) + d]?.ramp) continue; tight = true; } } for (let k = 0; k < 14 && cls; k++, b -= d) { const s = (b - 0.5) * LS; if (s < 60 || s > this.len - 60) break; const v = flank(this.pos(s), this.heading(s), cls, by ? 0 : null); if (v === null ? by : Math.abs(v) < 2.6) { ok = true; break; } } if (!ok) continue;
      const r = out ? b : b - 1, m = out ? b - 1 : b, s = (b - 0.5) * LS; if (tight) { const a = this.heading(s - d * 8); if (Math.abs(wrapA(this.heading(s + d * 8) - a)) > 0.42 || Math.abs(wrapA(this.heading(s - d * 30) - a)) > 0.2) continue; }      // (the loop of a cloverleaf begins along the road; a street corner does not)
      if (U[m - 2 * d] || !P[m - 2 * d]?.cls) continue; let far = null; const t0 = this.heading(s - d * 12), p0 = this.pos(s), sn = Math.sin(t0), cs = Math.cos(t0); for (const k of [60, 90, 40]) { if (!rampy[Math.round((s + d * k) / LS)] && k > 60) continue; const e = [p0[0] + sn * d * k, p0[1] + cs * d * k], w = this.pos(s + d * k), lr = (w[0] - e[0]) * cs - (w[1] - e[1]) * sn, v = flank(e, t0, cls, by ? lr : null); if (v !== null && Math.abs(v - lr) > 1.5) { far = v - lr; break; } } if (far === null) continue;
      const l = Z[Z.length - 1]; if (b - l.i0 < 4) continue; for (let k = Math.min(b, i); k < Math.max(b, i); k++) { rampy[k] = 1; U[k] = 1; D[k] = M[k] = 0; L[k] = L[(out ? i : i - 1) + d]; } const n = L[m - 3 * d] ?? L[m], div = D[m - 2 * d], mot = M[m - 2 * d], hr = half(1 + ((L[r + 2 * d] ?? L[r]) - 1) * (1 - Math.max(co[r + 2 * d] ?? 0, co[r + d] ?? 0))), hm = div ? 1.75 * n + 0.9 + 1.6 * mot : half(n); const q = { out, s, side: Math.sign(far), n, kind: div ? 'd' : 't', mot, o: Math.max(0, hm - hr), cls }; l.i1 = b; l.s1 = s; l.b = q; l.ramp = !out; Z.push({ i0: b, s0: s, a: q, ramp: out }); if (b > i) i = b;
    }
    const l = Z[Z.length - 1]; l.i1 = N; l.s1 = this.len + 1; l.ramp ??= false;
    // The same between two one-way roads: he comes round a loop onto one that has been running there all along, or turns off it, and it goes straight on
    const other = (p, t, far, min, dt) => { const x = -p[0], y = p[1], hx = -Math.sin(t), hy = Math.cos(t), cx = Math.floor(x / C), cy = Math.floor(y / C); let b = far, o = null; for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) for (const e of G.get((cx + u) * 100003 + cy + v) || []) { if (!e.w.one || !RAMPS.test(e.w.cls)) continue; const f = (x - e.ax) * e.ux + (y - e.ay) * e.uy; if (f < -4 || f > e.l + 4) continue; let dot = hx * e.ux + hy * e.uy; if (e.w.back) dot = -dot; if (dot < dt) continue; const lat = (e.ax + e.ux * f - x) * Math.cos(t) * -1 + (e.ay + e.uy * f - y) * -Math.sin(t); if (Math.abs(lat) < min) continue; if (Math.abs(lat) < b) { b = Math.abs(lat); o = [lat, e.w]; } } return o; };
    for (const d of [-1, 1]) for (let i = 5; i < N - 5; i++) {      // d: on which side of the seam the branch lies, -1: he joins
      if (!U[i] || !U[i - 1] || !U[i + 1]) continue; const s = i * LS, t0 = this.heading(s - d * 16), p0 = this.pos(s); let far = null; if (Math.abs(wrapA(this.heading(s) - t0)) > 0.2 || s - d * 50 < 0 || s - d * 50 > this.len || Math.abs(wrapA(this.heading(s - d * 50) - t0)) > 0.16) continue; const on = P[Math.round((s - d * 24) / LS)];
      for (const k of [60, 45]) { const q = s + d * k; if (q < 30 || q > this.len - 30 || Math.abs(wrapA(this.heading(q) - t0)) < 0.28) continue; const e = [p0[0] + Math.sin(t0) * d * k, p0[1] + Math.cos(t0) * d * k], w = this.pos(q), lr = (w[0] - e[0]) * Math.cos(t0) - (w[1] - e[1]) * Math.sin(t0), v = other(e, t0, 9, 0, 0.95); if (v && Math.abs(v[0] - lr) > 5 && (!on || on.guess || (v[1].cls === on.cls && !!v[1].ramp === on.ramp))) { far = [v[0] - lr, v[1]]; break; } }
      if (!far) continue; let e = s - d * 24; for (let k = 0; k < 22 && !(other(this.pos(e), this.heading(e), 9, 1.8, 0.85)); k++) e += d * 4;      // to where the two lines part
      const b = d < 0 ? Math.ceil(e / LS + 0.5) : Math.floor(e / LS + 0.5), sm = (b - 0.5) * LS, z = Z.find((q) => b >= q.i0 + 4 && b <= q.i1 - 4); if (!z || Math.abs(wrapA(this.heading(sm + d * 8) - this.heading(sm - d * 8))) > 0.42) continue;
      const most = (a, c) => { const h = {}; for (let k = Math.max(z.i0, a); k < Math.min(z.i1, c); k++) h[L0[k]] = (h[L0[k]] || 0) + 1; return +(Object.keys(h).sort((p, q) => h[q] - h[p])[0] || 1); }, nb = d < 0 ? most(b - 7, b - 1) : most(b + 1, b + 7), nm = d < 0 ? most(b, b + 12) : most(b - 12, b); if (nm < nb) continue;
      for (let k = Math.max(z.i0, d < 0 ? b - 11 : b); k < Math.min(z.i1, d < 0 ? b : b + 11); k++) L[k] = nb; for (let k = Math.max(z.i0, d < 0 ? b : b - 11); k < Math.min(z.i1, d < 0 ? b + 11 : b); k++) L[k] = nm;
      const hm = half(nm), hr = half(nb), q = { out: d > 0, s: sm, side: Math.sign(far[0]), n: nm > 1.75 ? 4 : nm > 1.25 ? 3 : 2, kind: 'u', mot: 0, o: Math.max(0, hm - hr), cls: far[1].cls, ramp: !!far[1].ramp, hw: hm - 0.15 }, n = Z.indexOf(z); Z.splice(n, 1, { ...z, i1: b, s1: sm, b: q }, { ...z, i0: b, s0: sm, a: q }); i = Math.max(i, b + 3);
    }
    return Z;
  }
  // lanes counted for the map on the way that runs through a world point in the direction from a to b; 0: nobody has counted
  lanesAt(p, b, a) {
    const [G, C] = this._lg || []; if (!G) return 0; const x = -(p[0] + this.ox), y = p[1] + this.oz, hx = -(b[0] - a[0]), hy = b[1] - a[1], l = Math.hypot(hx, hy) || 1, cx = Math.floor(x / C), cy = Math.floor(y / C); let d = 5, n = 0;
    for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) for (const e of G.get((cx + u) * 100003 + cy + v) || []) { if (!e.w.n) continue; const f = (x - e.ax) * e.ux + (y - e.ay) * e.uy; if (f < -3 || f > e.l + 3) continue; let dot = (hx * e.ux + hy * e.uy) / l; const o = Math.abs((x - e.ax) * e.uy - (y - e.ay) * e.ux); if (Math.abs(dot) < 0.9 || o >= d) continue; d = o; n = e.w.one || dot > 0 ? e.w.n : e.w.m || e.w.n; } return n;
  }
  // the road on the map one drives on at s, in one's own direction: { cls, ramp, v (km/h, Infinity: no limit, 0: not mapped) } or null; looked up once, every 20 m
  wayAt(s) { return this.ways[Math.max(0, Math.min(this.ways.length - 1, Math.round(s / 20)))]; }
  _way(s) {
    const [G, C] = this._lg || []; if (!G) return null; const p = this.pos(s), t = this.heading(s), x = -(p[0] + this.ox), y = p[1] + this.oz, hx = -Math.sin(t), hy = Math.cos(t), cx = Math.floor(x / C), cy = Math.floor(y / C); let d = 15, dv = 11, o = null, v = 0;
    for (let u = -1; u <= 1; u++) for (let k = -1; k <= 1; k++) for (const e of G.get((cx + u) * 100003 + cy + k) || []) { const f = (x - e.ax) * e.ux + (y - e.ay) * e.uy; if (f < -4 || f > e.l + 4) continue; let dot = hx * e.ux + hy * e.uy; if (e.w.back) dot = -dot; if (Math.abs(dot) < 0.9 || (e.w.one && dot < 0)) continue; const l = Math.abs((x - e.ax) * e.uy - (y - e.ay) * e.ux); if (l < d) { d = l; o = e.w; } const q = e.w.one || dot > 0 ? e.w.v : e.w.w; if (q && l < dv) { dv = l; v = q; } }
    return o ? { cls: o.cls, ramp: !!o.ramp, v: dv < d + 4 ? (v < 0 ? Infinity : v) : 0 } : null;
  }
  _kinds(shape) {
    this.xy10 = Array.from({ length: Math.floor((this.n - 1) / 5) + 1 }, (_, i) => [-this.x[i * 5], this.z[i * 5]]);      // the line every 10 m, as map points
    const K = shape.kinds || [], fr = this.len / (shape.total || this.len), at = K.map((k) => this.near(k.at, k.d * fr, 900).s);
    this.spans = K.map((k, i) => ({ s0: i ? at[i] : 0, s1: i < K.length - 1 ? at[i + 1] : this.len, mot: k.mot, toll: k.toll, ramp: k.ramp, tunnel: k.tunnel }));
  }
  // half the width of the asphalt at s, before villages and toll plazas have their say
  asph(s) { const l = this.lay(this.lan, s), m = this.lay(this.motw, s); return Math.max(1.6 * m, 1.1 * this.lay(this.divd, s)) + 0.9 + 3.6 * Math.min(1, l) + 3.4 * Math.min(1, Math.max(0, l - 1)) + 3.5 * Math.max(0, l - 2) + 1.6 * m; }
  uni(s) { return this.lay(this.uniw, s) > 0.5; }        // one-way: a ramp, a one-way street
  lay(A, s) { const f = Math.min(A.length - 1.001, Math.max(0, s / LS)), i = Math.floor(f), c = this.sg && this.sg.get(i); if (c !== undefined) return s < c ? A[i] : A[i + 1] ?? A[i]; return lerp(A[i], A[i + 1] ?? A[i], f - i); }

  // ---------------------------------------------------------------- where the road passes over itself (interchanges)
  _crossings() {
    const G = new Map(), st = 4, n = Math.floor((this.n - 1) / st), P = (i) => [this.x[i * st], this.z[i * st]], out = [];
    for (let i = 0; i < n; i++) {
      const a = P(i), b = P(i + 1), cx = Math.floor(a[0] / 32), cz = Math.floor(a[1] / 32);
      for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) for (const j of G.get((cx + u) * 100003 + cz + v) || []) {
        if (i - j < 14) continue; const c = P(j), d = P(j + 1), rx = b[0] - a[0], rz = b[1] - a[1], qx = d[0] - c[0], qz = d[1] - c[1], D = rx * qz - rz * qx; if (Math.abs(D) < 1e-6) continue;
        const t = ((c[0] - a[0]) * qz - (c[1] - a[1]) * qx) / D, w = ((c[0] - a[0]) * rz - (c[1] - a[1]) * rx) / D; if (t < 0 || t >= 1 || w < 0 || w >= 1) continue;
        const e = { a: (j + w) * st * DS, b: (i + t) * st * DS, sin: Math.abs(D) / (Math.hypot(rx, rz) * Math.hypot(qx, qz)) }; if (!out.some((o) => Math.abs(o.a - e.a) < 60 && Math.abs(o.b - e.b) < 60)) out.push(e);
      }
      const k = cx * 100003 + cz, L = G.get(k); if (L) L.push(i); else G.set(k, [i]);
    }
    return out;
  }
  // ---------------------------------------------------------------- heights
  // The land's picture has ~30 m pixels: on a hillside it says little about a 9 m wide road. The road therefore gets the
  // smoothest line near the land's height that no real road would exceed in steepness; tunnels and bridges are spanned.
  _heights() {
    const xy = this.xy10, M = this.map, mine = (L, A) => L.filter(([a, b]) => { for (let s = a; s <= b; s += 5) if (this.lay(A, s) < 0.95) return true; return false; });
    this.tunnels = M ? mine(onRoad(M.tunnels.map((t) => t.line), xy, 10, this.pl, 30).filter(([a, b]) => b - a > 40), this.noT) : [];
    for (const q of this.spans) if (q.tunnel && q.s1 - q.s0 > 60 && !this.tunnels.some(([a, b]) => b > q.s0 - 30 && a < q.s1 + 30)) this.tunnels.push([q.s0, q.s1]);
    this.tunnels.sort((a, b) => a[0] - b[0]);
    const decks = M ? mine(onRoad(M.bridges.map((t) => t.line), xy, 10, this.pl, 30), this.noB) : []; this.bridges = decks.filter(([a, b]) => b - a > 50);
    const N = Math.ceil(this.len / NS) + 1, H = new Float64Array(N); let last = 0; this.under = []; this.snk = null;
    for (let i = 0; i < N; i++) { const p = this.pos(Math.min(this.len, i * NS)), v = this.land.at(...this.toMap(p[0], p[1])); H[i] = last = v ?? last; }
    const span = (L) => { for (const [a, b] of L) { const i = Math.max(0, Math.floor(a / NS) - 2), j = Math.min(N - 1, Math.ceil(b / NS) + 2); for (let k = i; k <= j; k++) H[k] = lerp(H[i], H[j], (k - i) / Math.max(1, j - i)); } };
    this._underpasses(H, N, decks); span(this.tunnels); span(this.bridges);
    let h = Float64Array.from(H, (_, i) => { const w = []; for (let k = -8; k <= 8; k++) w.push(H[Math.min(N - 1, Math.max(0, i + k))]); return w.sort((a, b) => a - b)[8]; });
    const lo = h.slice(), hi = h.slice(), g = GRADE * NS;
    for (let i = 1; i < N; i++) { lo[i] = Math.min(lo[i], lo[i - 1] + g); hi[i] = Math.max(hi[i], hi[i - 1] - g); } for (let i = N - 2; i >= 0; i--) { lo[i] = Math.min(lo[i], lo[i + 1] + g); hi[i] = Math.max(hi[i], hi[i + 1] - g); }
    h = gauss(h.map((_, i) => (lo[i] + hi[i]) / 2), 6);
    // where it meets itself, one passes over the other: lifted and lowered in long, gentle waves until a lorry fits between
    const at = (s) => { const f = Math.min(N - 1.001, s / NS), k = Math.floor(f); return lerp(h[k], h[k + 1], f - k); }, X = this.crossings = this._crossings(), in1 = (L, s, p) => L.some(([a, b]) => s > a - p && s < b + p);
    for (const c of X) { const va = in1(decks, c.a, 25) - in1(this.tunnels, c.a, 10), vb = in1(decks, c.b, 25) - in1(this.tunnels, c.b, 10), up = va !== vb ? va > vb : at(c.a) > at(c.b) + 1.5; c.over = up ? c.a : c.b; c.under = up ? c.b : c.a; }
    const wave = (s, dh, W) => { for (let k = Math.max(0, Math.ceil((s - W) / NS)); k <= Math.min(N - 1, (s + W) / NS); k++) { const u = Math.cos((k * NS - s) / W * Math.PI / 2); h[k] += dh * u * u; } };
    for (let it = 0; it < 60; it++) { let bad = false; for (const c of X) { const e = 6.4 - (at(c.over) - at(c.under)); if (e < 0.05) continue; bad = true; const W = Math.max(60, Math.min(190, (c.b - c.a) * 0.46)), low = at(c.under) > 8 && !(this.city && this.urb(c.under) > 0.4) ? 0.4 : 0; wave(c.over, e * (1 - low), W); if (low) wave(c.under, -e * low, W); } if (!bad) break; }
    for (const c of X) { const w = this.asph(c.under) + 2.4, d = Math.min(46, (w + 3) / Math.max(0.35, c.sin)); this.bridges.push([c.over - d, c.over + d]); }
    // the other roads of an interchange: where one passes below, this one is lifted most of the way
    judge(this, decks); const U = []; for (const r of this.others) for (const m of r.meet) if (m.how === 'under') U.push({ s: m.s, d: Math.min(40, (r.hw + 3.5) / m.sin) });
    this._viaducts(U, decks, h, N);
    for (let it = 0; it < 12; it++) for (const u of U) { if (u.up) continue; const p = this.pos(u.s), g = this.land.at(...this.toMap(p[0], p[1])) ?? at(u.s), e = Math.min(4.2, g + 4.2 - at(u.s)); if (e > 0.1 && !X.some((c) => Math.abs(c.under - u.s) < 220)) wave(u.s, e, 200); }
    for (const u of U) this.bridges.push([u.s - u.d, u.s + u.d]);
    this.bridges.sort((a, b) => a[0] - b[0]); { const B = []; for (const b of this.bridges) { const l = B[B.length - 1]; if (l && b[0] - l[1] < 24) l[1] = Math.max(l[1], b[1]); else B.push([b[0], b[1]]); } this.bridges = B; }
    this.y = Float32Array.from({ length: this.n }, (_, i) => { const f = i * DS / NS, k = Math.min(N - 2, Math.floor(f)), t = f - k; return Math.max(3.2, lerp(h[k], h[k + 1], t)) + SEA - this.depth(i * DS); });
    // a ramp lies in one plane with the big road for as long as the two run side by side; only then does it begin to climb or to drop
    for (const q of this.seams || []) {
      const d = q.out ? 1 : -1, i = Math.max(0, Math.min(this.n - 1, Math.round(q.s / DS))), Y = this.y, at = (u) => Y[Math.max(0, Math.min(this.n - 1, i + d * Math.round(u / DS)))]; let far = 165; for (const z of this.seams) if (z !== q && (z.s - q.s) * d > 0) far = Math.min(far, Math.abs(z.s - q.s) - 44); far = Math.min(far, d > 0 ? this.len - q.s : q.s); if (far < 70) continue;
      const y0 = at(-2), m = Math.max(-0.05, Math.min(0.05, (y0 - at(-22)) / 20)), A = 36, D = []; q.m = m; for (let u = 2; u < far; u += DS) D.push((y0 + m * u - at(u)) * (1 - ss(A, far, u))); if (Math.max(...D.slice(0, A / DS).map(Math.abs)) < 0.12 || D.some((v) => Math.abs(v) > 6)) continue; D.forEach((v, k) => { const j = i + d * (k + 1); if (j >= 0 && j < this.n) Y[j] += v; });
    }
    this.y = Float32Array.from(gauss(this.y, 3));
    let top = -1e9; for (const v of this.y) top = Math.max(top, v - SEA); this.top = top;
  }

  // A main road that passes over a junction in a town: the streets below stay where they are, and it climbs all of the way itself, on a bridge with a ramp at each end.
  // What parts from it before the bridge has to have parted before the ramp begins (Peel.part): that branch stays down
  _viaducts(U, decks, h, N) {
    this.lf = null; if (!this.city) return; const T = U.filter((u) => this.urb(u.s) > 0.35).sort((a, b) => a.s - b.s), V = [];
    for (const u of T) { u.up = true; const p = this.pos(u.s), g = this.land.at(...this.toMap(p[0], p[1])); let a = u.s - u.d, b = u.s + u.d; for (const [x, y] of decks) if (y > a - 20 && x < b + 20) { a = Math.min(a, x); b = Math.max(b, y); } const l = V[V.length - 1]; if (l && a - l.b < 130) { l.b = Math.max(l.b, b); if (g !== null) l.g.push([u.s, g]); } else V.push({ a, b, g: g === null ? [] : [[u.s, g]] }); }
    const at = (s) => { const f = Math.max(0, Math.min(N - 1.001, s / NS)), k = Math.floor(f); return lerp(h[k], h[k + 1], f - k); };
    for (const v of V) {
      let e = 0; for (const [s, g] of v.g) e = Math.max(e, g + 6.7 - at(s)); if (e < 0.1) continue; let l = 175, r = 175; for (const p of this.peels || []) { if (p.s < v.a) l = Math.min(l, v.a - (p.q > 0 ? Math.min(v.a, p.part) : p.b)); if (p.s > v.b) r = Math.min(r, (p.q < 0 ? Math.max(v.b, p.part) : p.a) - v.b); }
      for (const q of this.others) for (const m of q.meet) if (m.how === 'level' && q.cls !== 'service') { if (m.s < v.a) l = Math.min(l, v.a - m.s - 8); if (m.s > v.b) r = Math.min(r, m.s - v.b - 8); }
      const o = V[V.indexOf(v) - 1], n = V[V.indexOf(v) + 1]; if (o) l = Math.min(l, (v.a - o.b) / 2); if (n) r = Math.min(r, (n.a - v.b) / 2); l = Math.max(80, Math.min(l, v.a)); r = Math.max(80, Math.min(r, this.len - v.b)); const lf = this.lf ||= new Float32Array(N); for (let k = 0; k < N; k++) { const s = k * NS, z = e * (s < v.a ? ss(v.a - l, v.a, s) : s > v.b ? 1 - ss(v.b, v.b + r, s) : 1); h[k] += z; lf[k] += z; }
    }
  }
  // how far the road has been lifted above the land for a bridge in a town, and the height the streets around have there
  lift(s) { const A = this.lf; if (!A || s < 0 || s > this.len) return 0; const f = Math.min(A.length - 1.001, s / NS), i = Math.floor(f); return lerp(A[i], A[i + 1], f - i); }
  level(s) { return this.elev(s) + this.depth(s) - this.lift(s); }

  // A tunnel in a town is mostly no tunnel through a hill but a road that dives under a junction: it sinks into an open trench, runs beneath the
  // streets above, which stay where they are, and comes up again. this.under: those, [from, to]; depth(s): how far below the streets the road lies
  _underpasses(H, N, decks) {
    if (!this.city || !this.tunnels.length) return; const D = 6.3, K = new Float32Array(N), T = this.tunnels, free = (s, dir) => { let r = 118; for (const [a, b] of decks) { if (dir < 0 && b < s) r = Math.min(r, s - b - 8); if (dir > 0 && a > s) r = Math.min(r, a - s - 8); } for (const p of this.peels || []) if (dir < 0 ? p.s < s && p.q > 0 && p.part < s : p.s > s && p.q < 0 && p.part > s) r = Math.max(76, Math.min(r, Math.abs(s - p.part))); return Math.min(r, dir < 0 ? s - 12 : this.len - s - 12); };
    this.tunnels = T.filter((t) => {
      const [a, b] = t; let u = 0; for (let s = a - 60; s <= b + 60; s += 20) u = Math.max(u, this.urb(Math.max(0, Math.min(this.len, s)))); if (u < 0.35) return true;
      const i = Math.max(0, Math.floor(a / NS) - 2), j = Math.min(N - 1, Math.ceil(b / NS) + 2); let up = 0; for (let k = i; k <= j; k++) up = Math.max(up, H[k] - lerp(H[i], H[j], (k - i) / Math.max(1, j - i))); if (up > 13) return true;      // a real hill
      const r0 = free(a, -1), r1 = free(b, 1); if (r0 < 40 || r1 < 40) return false; for (let k = 0; k < N; k++) { const s = k * NS, q = s < a - 6 ? 1 - ss(0, r0, a - 6 - s) : s > b + 6 ? 1 - ss(0, r1, s - b - 6) : 1; if (q > K[k]) K[k] = q; } this.under.push(t); return true;
    });
    if (this.under.length) this.snk = gauss(K, 1.1).map((v) => v * D);
  }
  depth(s) { const A = this.snk; if (!A || s < 0 || s > this.len) return 0; const f = Math.min(A.length - 1.001, s / NS), i = Math.floor(f); return lerp(A[i], A[i + 1], f - i); }
  isUnder(t) { return !!t && this.under.includes(t); }
  // in the open part of such a trench: between walls, with the town above on either side
  trench(s) { return this.snk && this.depth(s) > 0.4 && !this.inTunnel(s); }

  // ---------------------------------------------------------------- what the road passes: width, sea, villages
  _features() {
    const L = this.len, o = new Float32Array(6), N = Math.ceil(L / 100) + 1, sea = new Float64Array(N); this.o = o;
    for (let i = 0; i < N; i++) { let v = 0; for (const d of [-900, -600, -350, -150, 150, 350, 600, 900]) v += this.cover(...this.side(i * 100, d), o)[0]; sea[i] = v / 8; }
    this.sea = Float32Array.from(gauss(sea, 5), (v) => ss(0.015, 0.12, v)); this.anySea = this.sea.some((v) => v > 0);
    // settlements: every named place near the road gives its name to a sign; where the ground allows it, houses line the road
    const P = []; for (const p of this.map ? this.map.places : []) {
      const w = this.toWorld(p.at); let b = 1e9, s = 0; for (let i = 0; i < this.n; i += 20) { const d = (this.x[i] - w[0]) ** 2 + (this.z[i] - w[1]) ** 2; if (d < b) { b = d; s = i * DS; } }
      b = Math.sqrt(b); if (b < ({ city: 5000, town: 2200, suburb: 500, village: 750, hamlet: 260 }[p.kind] || 0)) P.push({ ...p, s, d: b, name: p.name.replace(/\s*\(.*\)$/, '') });
    }
    P.sort((a, b) => a.s - b.s); const rank = { city: 0, town: 1, village: 2, suburb: 3, hamlet: 4 }; this.places = [];
    for (const p of P) { const q = this.places[this.places.length - 1]; if (q && p.s - q.s < 900) { if (rank[p.kind] < rank[q.kind] || (p.kind === q.kind && p.d < q.d)) this.places[this.places.length - 1] = p; } else this.places.push(p); }
    this.villages = []; let style = Math.floor(hash(this.seed * 3.7) * 4);
    const flat = (s) => { const y = this.elev(s) - SEA; let e = 0; for (const d of [-32, -16, 16, 32]) e += Math.abs((this.land.at(...this.toMap(...this.side(s, d))) ?? y) - y); return e / 4; };
    for (const p of this.places) {
      if (p.kind === 'hamlet' || p.s < 60 || p.s > L - 60 || (this.city && [-300, 0, 300].some((o1) => this.urb(p.s + o1) > 0.3))) continue; const half = p.kind === 'village' ? 170 : p.kind === 'suburb' ? 200 : 270; let best = null;
      for (let o1 = -400; o1 <= 400; o1 += 40) {
        const c0 = p.s + o1, a = c0 - half, b = c0 + half; if (a < 60 || b > L - 60) continue; let k = 0, f = 0, n = 0, t = 0;
        for (let s = a; s <= b; s += 20) { k = Math.max(k, Math.abs(this.curvature(s))); f += flat(s); t += this.cover(...this.side(s, 40), o)[2] + this.cover(...this.side(s, -40), o)[2]; n++; }
        f /= n; if (k > 1 / 95 || f > 7 || this.lay(this.motw, a - 100) + this.lay(this.motw, c0) + this.lay(this.motw, b + 100) > 0.01 || [...this.tunnels, ...this.bridges].some(([x, y]) => y > a - 60 && x < b + 60)) continue;
        const sc = f + Math.abs(o1) / 120 - t / n * 4; if (!best || sc < best.sc) best = { sc, a, b };
      }
      let abroad = false; const q = this.villages[this.villages.length - 1]; if (!best || (q && best.a - 120 < q.s1 + 250)) continue;
      // houses of the region: timbered towns inland, stone terraces by the Mediterranean, log houses high up and in the wet north
      { const m = this.toMap(...this.pos((best.a + best.b) / 2)), hot = 1 - ss(37.4, 37.9, m[1]), wet = ss(40.4, 41, m[1]) * ss(30, 31.4, m[0]), high = ss(700, 1200, this.elev(p.s) - SEA), W = [0, 1 - 0.55 * wet - 0.3 * hot, 0.12 + 1.1 * high + 0.8 * wet, 0.12 + 1.1 * hot]; W[style] *= 0.35; const far = styleOf('', m[0], m[1], this.elev(p.s) - SEA, ''); let h = hash(p.s * 0.13 + this.seed) * (W[1] + W[2] + W[3]); for (style = 1; style < 3 && (h -= W[style]) > 0;) style++; if (far) style = far === 'alp' || far === 'isk' ? 2 : 0; abroad = !!far; }
      this.villages.push({ kind: 'stone', s0: best.a - 120, s1: best.b + 120, style, abroad, snow: false, id: this.seed * 0.17 + this.villages.length * 1.37 + 5, name: p.name });
    }
    // what grows here: the wet north, the Mediterranean coast lands, the dry plateau
    { const p = this.pos(L / 2); this.clim(p[0], p[1]); }
  }
  // ---------------------------------------------------------------- toll plazas, rest areas, filling stations
  _stops(found) {
    const pe = (a, b) => (this.peels || []).some((p) => p.sg < 0 && p.b > a && p.a < b);      // no yard across an extra lane
    const meets = this.others.flatMap((r) => r.meet.filter((m) => m.how !== 'free').map((m) => m.s)), L = this.len, S = this.stops = [], block = [...this.tunnels, ...this.bridges], hit = (a, b) => block.some(([x, y]) => y > a && x < b) || this.villages.some((v) => v.s1 > a && v.s0 < b) || S.some((q) => q.s + q.r > a && q.s - q.r < b) || this.crossings.some((c) => (c.a > a && c.a < b) || (c.b > a && c.b < b)) || meets.some((m) => m > a && m < b) || (this.seams || []).some((q) => q.s > a - 50 && q.s < b + 50) || pe(a, b), streets = this.others.flatMap((r) => (r.city ? r.meet.filter((m) => m.how === 'level').map((m) => ({ s: m.s, side: m.end ? m.side : 0, big: /^(trunk|primary|secondary|tertiary)$/.test(r.cls) })) : [])).sort((p, q) => p.s - q.s), towny = new Set(streets.map((m) => m.s));
    // the free spot nearest to where it really is; r: half its length, kr / kl: sharpest bend to the right / left it stands
    const spot = (s, r, reach, kr, kl = kr) => { let best = null; for (let o = 0; o <= reach && best === null; o += 20) for (const q of o ? [s - o, s + o] : [s]) { if (q - r < 40 || q + r > L - 40 || hit(q - r, q + r)) continue; let ok = true; for (let u = q - r; u <= q + r && ok; u += 15) { const k = this.curvature(u); if (-k > kr || k > kl) ok = false; } if (ok) { best = q; break; } } return best; };
    const add = (kind, s, name) => { let r = { toll: 170, rest: 185, fuel: 85, gantry: 12 }[kind]; let q = kind === 'gantry' ? (hit(s - 12, s + 12) ? null : s) : spot(s, r, { toll: 420, rest: 700, fuel: 260 }[kind], kind === 'toll' ? 1 / 260 : kind === 'rest' ? 1 / 200 : 1 / 130, kind === 'toll' ? 1 / 260 : 1 / 110); if (q === null && kind === 'toll') { r = 90; q = spot(s, r, 520, 1 / 110); } if (q === null) return false; S.push({ kind, s: q, r, name: (name || '').slice(0, 34) }); return true; };
    // A filling station in a town stands between the side streets, wherever there are so many of them that no place is left without: a small lane on its
    // own side is closed for it, a real street is not, and what lies across the road does not matter. Its yard is smaller, too.
    const hard = meets.filter((m) => !towny.has(m)), station = (s, name) => {
      const small = this.urb(s) > 0.35, r = small ? 58 : 85; let best = null; for (let q = s - 280; q <= s + 280; q += 10) {
        if (q - r < 40 || q + r > L - 40 || block.some(([x, y]) => y > q - r && x < q + r) || this.villages.some((v) => v.s1 > q - r && v.s0 < q + r) || S.some((e) => e.s + e.r > q - r && e.s - e.r < q + r) || this.crossings.some((c) => (c.a > q - r && c.a < q + r) || (c.b > q - r && c.b < q + r)) || hard.some((m) => m > q - r && m < q + r) || (this.seams || []).some((e) => e.s > q - r - 50 && e.s < q + r + 50) || pe(q - r, q + r) || (this.snk && Math.max(this.depth(q - r), this.depth(q), this.depth(q + r)) > 0.1)) continue;
        let c = Math.abs(q - s); for (const m of streets) if (m.side <= 0 && Math.abs(m.s - q) < r + 6) c += m.big ? 900 : Math.abs(m.s - q) < r - 14 ? 130 : 60; if (c > 860 || (best && c >= best.c)) continue; let k = 0; for (let u = q - r; u <= q + r; u += 15) k = Math.max(k, Math.abs(this.curvature(u))); if (k > 1 / (small ? 90 : 120)) continue; best = { c, s: q };
      } if (!best) return false; S.push({ kind: 'fuel', s: best.s, r, small, name: (name || '').slice(0, 34) }); return true;
    };
    const near = (found || []).map((f) => ({ ...f, ...this.near(f.at) })), mot = (s) => this.lay(this.motw, s) > 0.5, clear = (kinds, s, gap) => !S.some((q) => kinds.includes(q.kind) && Math.abs(q.s - s) < gap);
    // one station is often on the map twice, its roof without a name and the place itself with one: the nearest name on that side of the road is meant
    const called = (f, r) => f.name || near.filter((q) => (q.kind === 'fuel' || q.kind === 'rest') && q.name && q.side === f.side && Math.abs(q.s - f.s) < r).sort((a, b) => Math.abs(a.s - f.s) - Math.abs(b.s - f.s))[0]?.name || '';
    // toll plazas: a row of booths across the road
    const T = near.filter((f) => f.kind === 'toll' && f.d < 48).sort((a, b) => a.s - b.s), rows = []; for (const f of T) { const r = rows[rows.length - 1]; if (r && f.s - r[r.length - 1].s < 260) r.push(f); else rows.push([f]); }
    for (const r of rows) add('toll', r[Math.floor(r.length / 2)].s, r.find((f) => f.name)?.name);
    for (const f of near.filter((q) => q.kind === 'gantry' && q.d < 40).sort((a, b) => a.s - b.s)) if (clear(['gantry', 'toll'], f.s, 700)) add('gantry', f.s);
    // a toll road with no booth on the map near its beginning or end still has to be entered and left
    const Z = []; for (const q of this.spans) if (q.toll) { const l = Z[Z.length - 1]; if (l && q.s0 - l[1] < 2500) l[1] = q.s1; else Z.push([q.s0, q.s1]); }
    for (const [a, b] of Z) if (b - a > 4000) for (const s of [a + 260, b - 260]) if ((s < 700 || s > L - 700 ? found : true) && clear(['toll', 'gantry'], s, 7000)) add('toll', s);
    // rest areas (on a motorway every filling station is part of one); those on the far carriageway of a divided road belong to the others
    const R = near.filter((f) => (f.kind === 'rest' || (f.kind === 'fuel' && mot(f.s))) && f.d < 400 && (f.side < 0 || !(mot(f.s) || this.lay(this.divd, f.s) > 0.5))).sort((a, b) => a.s - b.s || (a.kind === 'rest' ? -1 : 1));
    for (const f of R) if (clear(['rest'], f.s, 1500)) add('rest', f.s, R.find((q) => q.kind === 'rest' && q.name && Math.abs(q.s - f.s) < 700)?.name || called(f, 600));
    for (const f of near.filter((q) => q.kind === 'fuel' && !mot(q.s) && q.d < 160).sort((a, b) => a.d - b.d)) if ((f.side < 0 || this.lay(this.divd, f.s) < 0.5) && clear(['fuel', 'rest'], f.s, this.urb(f.s) > 0.35 ? 600 : 1300)) station(f.s, called(f, 260));
    // nothing known about stops at all: at sensible distances
    if (!found) for (let s = 14000; s < L - 6000; s += mot(s) ? 34000 : 19000) mot(s) ? add('rest', s) : station(s, '');
    S.sort((a, b) => a.s - b.s); this.stopsKnown = !!found;
    S.push(...placeViews(this, (a, b) => hit(a, b) || this.others.some((r) => r.meet.some((m) => m.s > a - 40 && m.s < b + 40)))); S.sort((a, b) => a.s - b.s);
  }
  stopNear(s, pad = 0) { const S = this.stops; let a = 0, b = S.length; while (a < b) { const m = (a + b) >> 1; if (S[m].s + S[m].r + pad < s) a = m + 1; else b = m; } const q = S[a]; return q && s > q.s - q.r - pad ? q : null; }
  plaza(s) { const q = this.stopNear(s); return q && q.kind === 'toll' ? 1 - ss(30, q.r - 4, Math.abs(s - q.s)) : 0; }
  view(s) { const q = this.stopNear(s); return q && q.kind === 'view' ? q : null; }
  lot(s) { const q = this.stopNear(s); if (!q) return 0; const d = Math.abs(s - q.s); return q.kind === 'rest' ? 40 * (1 - ss(85, 175, d)) : q.kind === 'fuel' ? (q.small ? 17.5 * (1 - ss(24, 54, d)) : 25 * (1 - ss(34, 80, d))) : 0; }
  // is the median open here, for a street that crosses or a place to turn round?
  medianOpen(s) {
    const G = (this._mo ??= (() => { const O = []; for (const g of this.gaps || []) { if (this.lay(this.motw, g.s) > 0.3 || this.inTunnel(g.s, 14) || this.depth(g.s) > 0.3 || [...this.bridges].some(([a, b]) => g.s > a - 14 && g.s < b + 14) || this.lot(g.s) > 1) continue; const l = O[O.length - 1]; if (l && g.s - g.w < l[1] + 9) l[1] = Math.max(l[1], g.s + g.w); else O.push([g.s - g.w, g.s + g.w]); } return O; })()); let a = 0, b = G.length; while (a < b) { const m = (a + b) >> 1; if (G[m][1] < s) a = m + 1; else b = m; } return !!G[a] && s >= G[a][0];
  }
  // everything about the cross-section at s; el/er: edge of the asphalt, hl/hr: the barrier, left and right
  sec(s, o = {}) {
    o.v = this.village(s); o.p = this.plaza(s); o.mot = this.lay(this.motw, s); o.nar = (1 - this.lay(this.wide, s)) * (1 - ss(0, 0.5, o.p)); o.dv = this.lay(this.divd, s) * (1 - ss(0, 0.05, o.v)) * (1 - ss(0, 0.3, o.p)); o.lot = this.lot(s);
    o.mh = Math.max(1.6 * o.mot, 1.1 * o.dv, 1.6 * ss(0, 0.4, o.p)); o.lan = this.lay(this.lan, s); let e = o.mh + 7.9 - 3.4 * o.nar + (3.5 * Math.max(0, o.lan - 2) + 1.6 * o.mot) * (1 - o.p); e += (o.mh + 22.5 - e) * o.p; o.e = e; o.hl = e + 0.95 + 3.6 * o.v; o.hr = o.hl + o.lot; const w = this.view(s), d = w ? viewDepth(w, s) : 0; o.vl = d && w.side > 0 ? d : 0; o.vr = d && w.side < 0 ? d : 0; if (this.pkW?.size) { o.vl = Math.max(o.vl, peelWide(this, s, 1)); o.vr = Math.max(o.vr, peelWide(this, s, -1)); } o.hl += o.vl; o.hr += o.vr; return o;
  }
  side(s, d) { const p = this.pos(s), t = this.heading(s); return [p[0] + Math.cos(t) * d, p[1] - Math.sin(t) * d]; }
  cover(x, z, o = this.o) { if (!this.map) return o.fill(0); const m = this.toMap(x, z); return this.map.cover(m[0], m[1], o); }
  seaAt(s) { const f = Math.min(this.sea.length - 1.001, Math.max(0, s / 100)), i = Math.floor(f); return lerp(this.sea[i], this.sea[i + 1] ?? this.sea[i], f - i); }
  village(s) { for (const v of this.villages) if (s > v.s0 && s < v.s1) return Math.min(ss(v.s0, v.s0 + 90, s), 1 - ss(v.s1 - 90, v.s1, s)); return 0; }
  villageNear(s, pad) { for (const v of this.villages) if (s > v.s0 - pad && s < v.s1 + pad) return v; return null; }
  inTunnel(s, pad = 0) { for (const t of this.tunnels) if (s > t[0] - pad && s < t[1] + pad) return t; return null; }
  onBridge(s) { for (const t of this.bridges) if (s > t[0] - 4 && s < t[1] + 4) return t; return null; }
  // how much of a town street it is at s (0..1), from the detailed map; soft: with a pavement instead of a barrier, one may drive off it anywhere
  urb(s) { if (!this.city) return 0; const U = this._u ??= new Map(), k = Math.round(s / 20); let v = U.get(k); if (v === undefined) U.set(k, v = this.city.w(...this.pos(k * 20))); return v; }
  soft(s) { return this.city && this.urb(s) > 0.45 && this.depth(s) < 0.15 && this.lay(this.motw, s) < 0.1 && !this.inTunnel(s, 12) && !this.onBridge(s) && this.plaza(s) < 0.05 && this.village(s) < 0.05; }
  half(s, sg = 0) { const o = this.sec(s, this._sec ??= {}); return sg > 0 ? o.hl : o.hr; }           // centre line to the barrier (left, right; 0: the wider one)

  // ---------------------------------------------------------------- the ground
  _index() {      // road nodes by 48 m cell, so that any point finds the road next to it at once
    const N = this.openB ? Math.floor(this.len / NS) + 1 : Math.ceil((this.len + 400) / NS); this.hit = { a: 1e9, s: 0, hole: false, sea: 0 }; this.cells = new Map(); this.node = []; this.cells2 = sideCells(this); this._own = null;
    for (let i = this.openA ? 0 : -Math.ceil(400 / NS); i < N; i++) {
      const s = i * NS, p = this.pos(s), t = this.heading(s), v = this.village(s), q = { s, x: p[0], z: p[1], sn: Math.sin(t), cs: Math.cos(t), y: this.elev(s), wl: this.half(s, 1), wr: this.half(s, -1), flat: 24 * v, br: !!this.onBridge(s), fold: folded(this, s, 30) };
      const put = (x, z) => { const k = Math.floor(x / 48) * 100003 + Math.floor(z / 48), c = this.cells.get(k); if (!c) this.cells.set(k, [q]); else if (c[c.length - 1] !== q) c.push(q); };
      this.node.push(q); put(p[0], p[1]); if (q.wr > 20) for (const d of [-30, -58]) put(p[0] + q.cs * d, p[1] - q.sn * d);      // a rest area reaches far to the right: found from there too
    }
  }
  // the nearest spot of this road within ~50 m of a point: { s, lat (+ left) }
  ownAt2(x, z) { const cx = Math.floor(x / 48), cz = Math.floor(z / 48); let b = 1e18, o = null; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const q of this.cells.get((cx + i) * 100003 + cz + j) || []) { const d = (q.x - x) ** 2 + (q.z - z) ** 2; if (d < b) { b = d; o = q; } } return o && { s: o.s + (x - o.x) * o.sn + (z - o.z) * o.cs, lat: (x - o.x) * o.cs - (z - o.z) * o.sn }; }
  // distance to the nearest road (this.hit.a) and that spot's s
  road(x, z, list = null) {
    const cx = Math.floor(x / 48), cz = Math.floor(z / 48), hair = this.folds.length > 0; let b = 1e9, bs = 0; if (list) { list.length = 0; this._bo = null; }      // hair: outside a hairpin the strips across the road fan out, and no place may fall between them
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const c = this.cells.get((cx + i) * 100003 + cz + j); if (!c) continue;
      for (const q of c) { const dx = x - q.x, dz = z - q.z; let al = dx * q.sn + dz * q.cs; if (al < -NS * 0.51 || al > NS * 0.51) { if (Math.abs(al) > NS * 1.6) { if (!hair || Math.abs(al) > 0.7 * Math.abs(dx * q.cs - dz * q.sn)) continue; } if (hair) al = al > 0 ? NS / 2 : -NS / 2; } const a = Math.hypot(dx - q.sn * Math.max(-NS / 2, Math.min(NS / 2, al)), dz - q.cs * Math.max(-NS / 2, Math.min(NS / 2, al)));
        const left = dx * q.cs - dz * q.sn > 0, w = left ? q.wl : q.wr; if (list && a < w + 56) list.push([a, q, al, w]); if (a < b) { b = a; bs = q.s + Math.max(-NS / 2, Math.min(NS / 2, al)); this.hit.w = w; } } }
    // the other roads around it: only what grows and the fineness of the ground ask for them here
    if (this.cells2.size) for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const q of this.cells2.get((cx + i) * 100003 + cz + j) || []) {
      const dx = x - q.x, dz = z - q.z, al = dx * q.sn + dz * q.cs; if (q.tn) { if (list && Math.abs(al) < 4.7) (this._bo ??= []).push([Math.abs(dx * q.cs - dz * q.sn), q, al]); continue; } if (Math.abs(al) > NS * 1.6) continue; const a = Math.hypot(dx - q.sn * Math.max(-4, Math.min(4, al)), dz - q.cs * Math.max(-4, Math.min(4, al))); if (list && a < q.w + 44) list.push([a, q, al, q.w]); if (a - q.w < b - this.hit.w) { b = a; this.hit.w = q.w; }
    }
    this.hit.a = b; this.hit.s = bs; return b;
  }
  // height of the ground: the real land, cut into and banked up where a road needs it. res: spacing of the grid that asks
  ground(x, z, res = 4) {
    const o = this.o, m = this.toMap(x, z); let h = this.land.at(m[0], m[1]); if (this.map) this.map.cover(m[0], m[1], o); else { o.fill(0); o[1] = ss(0.05, 0.4, vn((x + this.ox) / 310, (z + this.oz) / 310) + 0.35 * this.wet - 0.1); }      // no map: woods by guess
    const sea = o[0]; h = h ?? 0;
    if (sea > 0.02) { const w = ss(0.35, 0.62, sea); h = lerp(Math.max(h, 0.7), -1.6 - 9 * ss(0.55, 1, sea), w); } else h = Math.max(h, 0.7);
    this.hit.sea = sea; this.hit.hole = this.hit.roof = false;
    const L = this._l ??= [], a0 = this.road(x, z, L), rough = Math.min(1, a0 / 40) * (1 - ss(0.1, 0.4, sea)) * (1 - 0.7 * o[2] - 0.6 * o[3]);
    h += SEA; if (rough > 0.02) { const X = x + this.ox, Z = z + this.oz; h += (vn(X / 37, Z / 37) * 1.5 + vn(X / 11, Z / 11) * 0.55) * rough; }
    this._dug = 1e9; const town = this.city && L.length ? this.city.w(x, z) : 0; if (town > 0.02 && !L.some((e) => (e[1].br && e[0] < e[3] + 30) || (e[1].id === undefined && this.inTunnel(e[1].s, 12) && !this.isUnder(this.inTunnel(e[1].s, 12))))) {
      // town: level with the streets, easing over from one to the next, instead of a bank and a cutting along each
      let W = 0, Y = 0, t0 = 1e9, un = 1e9; for (const [a, q, al, w] of L) { const dep = q.id === undefined ? this.depth(q.s + al) : 0, y = q.id !== undefined ? q.y + q.sl * Math.max(-6, Math.min(6, al)) - q.ra : q.s < 0 || q.s > this.len ? q.y : this.y[Math.max(0, Math.min(this.n - 1, Math.round((q.s + al) / DS)))] + dep - (this.upS ? rise(this, q.s + al) : 0), t = Math.max(0, a - w - 1.5), k = 1 / (1 + t) ** 3; if (q.id === undefined && ((q.s < 0 && this.openA) || (q.s > this.len && this.openB))) continue; W += k; Y += k * y; t0 = Math.min(t0, t); if (dep > 0.4) { if (this.trench(q.s + al)) this._pit(a, w, res, y - dep); else if (a < w + res + 1) this.hit.roof = true; continue; } if (a < w + 1.6 + res * 0.5) un = Math.min(un, y - 0.3 - Math.max(0, res - 2) * 0.1); }
      if (W) { const f = lerp(Y / W - 0.06, h, ss(8, 40, t0)), k = town * (1 - ss(16, 44, t0)); if (this._dug < 1e8) un = Math.min(un, this._dug); if (k > 0.98) return this._bo ? this._bury(Math.min(f, un), res) : Math.min(f, un); if (k > 0.02) this._soft = [f, un, k]; else this._soft = null; } else this._soft = null;
    } else this._soft = null;
    if (L.length) {
      // the road may pass several times (hairpins): the nearest spot of every pass shapes the ground
      L.sort((p, q) => p[0] - q[0]); const seen = this._sn ??= []; seen.length = 0;
      for (const e of L) if (!seen.some((o) => o[1].id === e[1].id && Math.abs(o[1].s - e[1].s) < (e[1].fold ? 38 : 90))) seen.push(e);
      const fold = this.terr && seen.some((e) => e[1].fold); if (seen.length > 1 && !(town > 0.3)) h = between(this, seen, x, z, h, res);
      // first what is banked up, then what is cut away: where one passes under the other, the lower road stays open
      for (const cut of [false, true]) for (const [a, q, al, w] of seen) {
        if (q.id !== undefined) {      // one of the other roads
          const y = q.y + q.sl * al - (q.br ? 0 : q.ra), t = Math.max(0, a - w), c = Math.max(0, a - w - 0.8 - res * 0.3), far = Math.max(0, t - 26) ** 2 * 0.6, under = y - 0.5 - Math.max(0, res - 4) * 0.09;
          if (q.br) { if (cut) h = Math.min(h, y - 2 + t * 1.5 + far); } else if (!cut) h = Math.max(h, (t > 0 ? y - 0.6 : under) - t * 0.7 - far); else h = Math.min(h, (c > 0 ? y - 0.35 : under) + c * 1.5 + far);
          continue;
        }
        const s = q.s + al, i = Math.max(0, Math.min(this.n - 1, Math.round(s / DS))), dep = this.depth(s), y = (s < 0 || s > this.len ? q.y : this.y[i]) + dep - (this.upS && !q.br ? rise(this, s) : 0), W = w + 0.5 + q.flat, tun = this.inTunnel(s), vault = w > 7 ? 13 : 10.6;
        if (dep > 0.4) { if (cut && !tun) this._pit(a, w, res, y - dep); if (tun) { if (a < w + res + 1) this.hit.roof = true; continue; } }
        if (tun) {
          if (cut) { if (a < w + 2 + res) h = Math.max(h, y + vault - 3); } else if (a < w + 9 + res) h = Math.min(Math.max(h, y + vault), y + vault + Math.max(0, Math.min(s - tun[0], tun[1] - s) - 7) * 1.7);       // over the vault, rising from the portal
          continue;
        }
        const t = Math.max(0, a - W), far = Math.max(0, t - 34) ** 2 * 0.6, under = y - 0.42 - Math.max(0, res - 4) * 0.09;
        if (q.br) { if (cut) h = Math.min(h, y - 2.2 + t * 1.5 + far); continue; }
        if (!cut) { const o = fold && t > 0 ? walled(this, s, (x - q.x) * q.cs - (z - q.z) * q.sn > 0 ? 1 : -1) : null; h = Math.max(h, (t > 0 ? y - 0.6 : under) - t * 0.78 - far - (o ? o.f * Math.max(0, y - o.y) : 0)); continue; }
        if (q.flat > 1 && a < W + 3 && a > w - 3.6) h = lerp(h, y - 0.12, 1 - ss(W - 9, W + 3, a));       // village ground is level with the street
        const c = Math.max(0, a - W - 0.9 - res * 0.3);                            // the foot of a cut stands clear of the asphalt
        h = Math.min(h, (c > 0 ? y - 0.3 : under) + c * 1.5 + far);
        if (a < w + (fold ? 0.52 : 0.4) && dep < 0.4) h = fold ? holdUp(this, s, (x - q.x) * q.cs - (z - q.z) * q.sn, w, under, res) : under;      // right beneath the asphalt, whatever a neighbour dug or heaped
        if (a < w + Math.max(4, res) && this.inTunnel(s, Math.max(9, res * 1.6))) this.hit.hole = true;      // nothing hangs in the mouth of a tunnel
      }
    }
    if (L.length && this.terr && this._sn[0]?.[1].fold) for (const [a, q, al, w] of this._sn) if (q.id === undefined && !q.br && a < w + 1.4 + res * 0.3 && !this.inTunnel(q.s + al)) h = Math.min(h, this.elev(Math.max(0, Math.min(this.len, q.s + al))) - (a < w + 0.4 ? 0.42 : 0.3));      // the lower leg stays open
    if (this._soft) h = Math.min(lerp(h, this._soft[0], this._soft[2]), this._soft[1]); if (this._dug < 1e8) h = Math.min(h, this._dug);
    return this._bo ? this._bury(h, res) : h;
  }
  // free roam: the hill lies over a tunnel, and nothing hangs in its mouth
  _bury(h, res) {
    for (const [a, q, al] of this._bo) {
      const y = q.y + q.sl * al; if (a < q.w + 9 + res) h = Math.min(Math.max(h, y + 6.3), y + 6.3 + Math.max(0, q.pd - 7) * 1.7); else continue; if (a < q.w + res + 2) this.hit.roof = true;
      if (q.pd < Math.max(9, res * 1.6) && a < q.w + Math.max(3, res)) this.hit.hole = true;
    }
    return h;
  }
  // the trench of an underpass: near by the ground is left out there (walls and pavements stand round it, routeside.js), further off it is dug
  _pit(a, w, res, y) { if (a > w + Math.min(3, 1 + res * 0.5)) return; if (res <= 8) this.hit.hole = true; else this._dug = Math.min(this._dug, y - 0.6); }
}

// ================================================================= the land around the car
const Q = 16;                    // squares per side of a piece
// what stands on the fields of each climate: stubble, fallow earth, young and ripe corn, beet, sunflower, meadow, orchard floor
const FIELDS = {
  med: [[0.5, 0.43, 0.2], [0.24, 0.35, 0.1], [0.4, 0.25, 0.15], [0.3, 0.38, 0.12], [0.56, 0.47, 0.25], [0.2, 0.31, 0.09], [0.46, 0.33, 0.21], [0.35, 0.36, 0.15]],
  wet: [[0.2, 0.36, 0.09], [0.26, 0.4, 0.11], [0.3, 0.23, 0.15], [0.18, 0.32, 0.08], [0.42, 0.42, 0.18], [0.23, 0.36, 0.12], [0.3, 0.39, 0.12], [0.36, 0.29, 0.18]],
  dry: [[0.62, 0.53, 0.27], [0.44, 0.32, 0.2], [0.55, 0.49, 0.27], [0.27, 0.37, 0.12], [0.67, 0.57, 0.31], [0.5, 0.39, 0.25], [0.36, 0.4, 0.16], [0.58, 0.45, 0.22]],
};
// the patchwork of the plains: which field a point lies in, and how far (m) it is from that field's edge
function field(x, z) { const u = (x * 0.9 + z * 0.43) / 64, v = (z * 0.9 - x * 0.43) / 46, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j; field.id = h2(i, j); return Math.min(a, 1 - a) * 64 < Math.min(b, 1 - b) * 46 ? Math.min(a, 1 - a) * 64 : Math.min(b, 1 - b) * 46; }
// The ground: soil and grass on what lies flat, rock wherever it is steep. One material for all of it.
let landM = null;
export function landMat() { return landM ??= groundMaterial(); }
export class RouteLand {
  constructor(cy, route) {
    this.cy = cy; this.r = route; this.g = new THREE.Group(); cy.group.add(this.g); this.nodes = new Map(); this.cells = new Map(); this.jobs = []; this.X = scenicMats(cy); this.first = true;
    this.mat = landMat(cy); this.flora = cy.flora; { route._sty = null; let far = false; for (let s = 0; s <= route.len && !far; s += 2500) far = !!STYLE[route.styleAt(...route.pos(s)).style]; fronts(far); warmYard().then((G) => { this.shapes = G; }); }
  }
  dispose() { for (const n of this.nodes.values()) this._drop(n); for (const c of this.cells.values()) this._dropCell(c); this.g.removeFromParent(); }
  _drop(n) { for (const m of [n.mesh, n.water]) if (m) { this.g.remove(m); m.geometry.dispose(); } }
  _dropCell(c) { c.dead = true; for (const m of c.meshes) { this.g.remove(m); if (m.userData.flora) { this.flora.drop(m); continue; } dropSheet(m.material); if (m.isInstancedMesh) m.dispose(); else m.geometry.dispose(); } }

  // the zero point has moved: what is built moves with it
  shift(dx, dz) {
    const N = new Map(), C = new Map(), mv = (m) => { if (!m) return; m.position.x -= dx; m.position.z -= dz; m.updateMatrix(); m.matrixWorldNeedsUpdate = true; };
    for (const n of this.nodes.values()) { mv(n.mesh); mv(n.water); n.w = [n.w[0] - dx, n.w[1] - dz, n.w[2], n.w[3], n.w[4]]; N.set(n.w[0] + ',' + n.w[1] + ',' + n.w[2], n); }
    for (const c of this.cells.values()) { c.meshes.forEach(mv); c.i -= dx / 200; c.j -= dz / 200; c.ox = (c.ox ?? 0) + dx; c.oz = (c.oz ?? 0) + dz; C.set(c.i + ',' + c.j, c); }
    this.nodes = N; this.cells = C; this._nr = null; this.key = this.lodKey = '';
  }
  // which squares are wanted: small ones near the car and along the road, large ones far away
  _want(x, z, R) {
    const out = [], split = (cx, cz, size) => {
      const d = Math.hypot(Math.max(0, Math.abs(x - cx) - size / 2), Math.max(0, Math.abs(z - cz) - size / 2)); if (d > R) return;
      let cut = size > 512 || (size > 128 && d < size * 0.95); if (!cut && size === 128 && d < 230) cut = this._nearRoad(cx, cz, size);
      if (cut) { const h = size / 4; for (const i of [-h, h]) for (const j of [-h, h]) split(cx + i, cz + j, size / 2); } else out.push([cx, cz, size, d]);
    };
    const S = 1024, i0 = Math.floor((x - R) / S), i1 = Math.floor((x + R) / S), j0 = Math.floor((z - R) / S), j1 = Math.floor((z + R) / S);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) split((i + 0.5) * S, (j + 0.5) * S, S);
    return out.sort((a, b) => a[3] - b[3]);
  }
  _nearRoad(cx, cz, size) { const k = cx + ',' + cz + ',' + size, C = this._nr ??= new Map(); let v = C.get(k); if (v === undefined) { v = false; for (let i = -1; i <= 1 && !v; i++) for (let j = -1; j <= 1 && !v; j++) v = this.r.road(cx + i * size / 3, cz + j * size / 3) < this.r.hit.w + 38; C.set(k, v); } return v; }

  *_piece(cx, cz, size) {
    const r = this.r, st = size / Q, n = Q + 3, H = new Float32Array(n * n), S = new Float32Array(n * n), A = new Float32Array(n * n), hole = new Uint8Array(n * n), C = new Float32Array(n * n * 3), K = new Float32Array(n * n), x0 = cx - size / 2 - st, z0 = cz - size / 2 - st; let wet = false, lake = false, lo = 1e9;
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) { const q = j * n + i, x = x0 + i * st, z = z0 + j * st; H[q] = r.ground(x, z, st); S[q] = r.hit.sea; A[q] = r.hit.a; hole[q] = r.hit.hole ? 1 : r.hit.roof ? 2 : 0; lo = Math.min(lo, H[q]); if (r.hit.sea > 0.05 && H[q] < SEA + 0.4) wet = true; C.set([r.o[1], r.o[2], r.o[3] + r.o[4] * 2], q * 3); if (r.o[5] > 0.25) { K[q] = r.o[5]; const k = 2.4 * ss(0.35, 0.72, r.o[5]) * ss(11, 19, A[q]); if (k > 0) { H[q] -= k; lake = true; } if (r.o[5] > 0.5 && A[q] > 14) C[q * 3] = -1; } }
      if (j % 5 === 4) yield;
    }
    const m = Q + 1, pos = new Float32Array((m * m + 4 * m) * 3), nor = new Float32Array(pos.length), col = new Float32Array(pos.length / 3 * 4), idx = [], c = [0, 0, 0, 0];
    for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) {
      const q = (j + 1) * n + i + 1, v = j * m + i, x = x0 + (i + 1) * st, z = z0 + (j + 1) * st, nx = (H[q - 1] - H[q + 1]) / (2 * st), nz = (H[q - n] - H[q + n]) / (2 * st), l = Math.hypot(nx, 1, nz);
      pos.set([x, H[q], z], v * 3); nor.set([nx / l, 1 / l, nz / l], v * 3); this._tint(x, z, H[q], 1 / l, S[q], C[q * 3], C[q * 3 + 1], C[q * 3 + 2], A[q], c); col.set(c, v * 4);
    }
    for (let j = 0; j < Q; j++) for (let i = 0; i < Q; i++) {
      const v = j * m + i, q = (j + 1) * n + i + 1; if (hole[q] === 1 || hole[q + 1] === 1 || hole[q + n] === 1 || hole[q + n + 1] === 1) continue;
      if ((i + j) & 1) idx.push(v, v + m, v + 1, v + 1, v + m, v + m + 1); else idx.push(v, v + m, v + m + 1, v, v + m + 1, v + 1);
    }
    // a skirt hides the seam to a neighbour of another size
    let k = m * m; const at = (v) => hole[(Math.floor(v / m) + 1) * n + v % m + 1], open = (v) => at(v) === 1, edge = (f) => { for (let i = 0; i < m; i++) { const v = f(i), w = k + i; for (let e = 0; e < 3; e++) { pos[w * 3 + e] = pos[v * 3 + e]; nor[w * 3 + e] = nor[v * 3 + e]; } for (let e = 0; e < 4; e++) col[w * 4 + e] = col[v * 4 + e]; pos[w * 3 + 1] -= at(v) === 2 ? 0.7 : st * 0.55 + 0.5; if (i && !open(v) && !open(f(i - 1))) { const a = f(i - 1); idx.push(a, w - 1, v, v, w - 1, w, a, v, w - 1, v, w, w - 1); } } k += m; };
    edge((i) => i); edge((i) => Q * m + i); edge((i) => i * m); edge((i) => i * m + Q);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 4)); g.setIndex(idx); g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, this.mat); mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; mesh.renderOrder = 3; const out = { mesh, water: null };
    if (wet || lake) {     // shallow water that knows how deep it is
      const P = [], D = [], I = []; if (wet) for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) { const v = j * m + i; P.push(pos[v * 3], SEA, pos[v * 3 + 2]); D.push((SEA - pos[v * 3 + 1]) * 1.15); if (i && j) I.push(v - m - 1, v - 1, v - m, v - m, v - 1, v); }
      if (lake) {  // lakes and rivers lie where the map has them, a hand below their banks
        const at = new Int32Array(m * m).fill(-1), vx = (i, j) => { const v = j * m + i; if (at[v] < 0) { const q = (j + 1) * n + i + 1, k = 2.4 * ss(0.35, 0.72, K[q]) * ss(11, 19, A[q]), y = H[q] + k - 0.35; at[v] = P.length / 3; P.push(pos[v * 3], y, pos[v * 3 + 2]); D.push((k - 0.35) * 5); } return at[v]; };
        for (let j = 1; j < m; j++) for (let i = 1; i < m; i++) { const q = (j + 1) * n + i + 1; if (Math.max(K[q], K[q - 1], K[q - n], K[q - n - 1]) < 0.35 || Math.max(S[q], S[q - n - 1]) > 0.3) continue; const a = vx(i - 1, j - 1), b = vx(i - 1, j), c = vx(i, j - 1), d = vx(i, j); I.push(a, b, c, c, b, d); }
      }
      const w = new THREE.BufferGeometry(); w.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); w.setAttribute('aD', new THREE.Float32BufferAttribute(D, 1)); w.setIndex(I); w.computeBoundingSphere(); out.water = new THREE.Mesh(w, seaMaterial()); out.water.matrixAutoUpdate = false; out.water.userData.noTod = true;
    }
    return out;
  }
  // colour of the ground from what the map says, how steep it is and how high. The fourth number tells the material how much
  // of it is under grass (0..1); above 1 it is a field, with rows.
  _tint(x, z, y, up, sea, wood, town, farm, a, c) {
    const r = this.r.clim(x, z); x += r.ox; z += r.oz; const n = vn(x / 60, z / 60) * 0.5 + 0.5, n2 = vn(x / 17, z / 17) * 0.5 + 0.5, real = y - SEA, med = r.med, wet = r.wet, dry = 1 - Math.min(1, med + wet), green = Math.max(-1, Math.min(1, r.g3 + 0.7 * vn(x / 900, z / 900))), mix = (R, G, B, t) => { c[0] += (R - c[0]) * t; c[1] += (G - c[1]) * t; c[2] += (B - c[2]) * t; };
    c[0] = 0.42 * med + 0.27 * wet + 0.56 * dry; c[1] = 0.41 * med + 0.38 * wet + 0.49 * dry; c[2] = 0.2 * med + 0.13 * wet + 0.27 * dry;
    mix(0.25 * med + 0.18 * wet + 0.45 * dry, 0.33 * med + 0.34 * wet + 0.43 * dry, 0.12 * med + 0.09 * wet + 0.2 * dry, n);
    if (green > 0) mix(c[0] * 0.72, c[1] * 0.98, c[2] * 0.7, green * 0.75); else mix(c[0] * 1.2 + 0.05, c[1] * 1.04 + 0.02, c[2] * 0.95, -green * 0.75);      // fresh green or dried to straw
    let cov = Math.min(1, 0.76 * med + 0.98 * wet + 0.6 * dry + 0.24 * green + 0.3 * (n - 0.5)); c[3] = cov;
    if (wood < 0) { c[0] = 0.09; c[1] = 0.19; c[2] = 0.2; c[3] = 0; return; }                // a river or lake seen from the road
    mix(0.22, 0.25, 0.11, wood * 0.8); mix(0.5, 0.47, 0.38, town * 0.45); cov += (0.9 - cov) * wood * 0.6 - cov * town * 0.4;
    const wild = Math.max(farm, ss(0.985, 0.996, up) * 0.9 * ss(-1.15, -0.55, r.g4 + 0.45 * green)); let fl = 0;
    if (farm > 0.05 || (up > 0.985 && real < r.tree - 600 && wood < 0.2 && town < 0.3 && a > 20)) {
      field(x, z); const q = field.id, F = FIELDS, k = Math.floor(q * 97) % 8, A = F.med[k], B = F.wet[k], D = F.dry[k]; fl = wild; const v = 0.88 + 0.24 * ((q * 731) % 1);
      mix((A[0] * med + B[0] * wet + D[0] * dry) * v, (A[1] * med + B[1] * wet + D[1] * dry) * v, (A[2] * med + B[2] * wet + D[2] * dry) * v, wild);
    }
    const sd = 0.1 * wet * r.away, rock = ss(0.9 - sd, 0.72 - sd, up) + 0.35 * ss(0.62, 0.9, n2) * (1 - farm) * (1 - town); { const b = 0.8 + 0.3 * (vn(y / 2.1 + n * 3, (x + z) / 90) * 0.5 + 0.5) + 0.1 * n2; mix((0.6 * med + 0.42 * wet + 0.58 * dry) * b, (0.57 * med + 0.41 * wet + 0.5 * dry) * b, (0.51 * med + 0.37 * wet + 0.4 * dry) * b, Math.min(1, rock)); cov *= 1 - 0.8 * Math.min(1, rock); }
    if (r.city) { const w = r.city.w(x - r.ox, z - r.oz); if (w > 0.03) { const lawn = r.city.land(x, z, 0) > 0.5, g = lawn ? 1 : ss(0.36, 0.5, n2 * 0.55 + n * 0.45), dry = 1 - Math.min(1, r.med * 0.4 + r.wet); mix(lerp(0.5, 0.25 + 0.06 * dry, g), lerp(0.47, 0.345 + 0.02 * n2, g), lerp(0.41, 0.14, g), w * 0.85); cov = lerp(cov, lawn ? 1 : 0.15 + 0.7 * g, w * 0.9); fl *= 1 - w; } }
    { const k = ss(r.tree, r.tree + 600, real) * 0.7; mix(0.62, 0.62, 0.62, k); cov *= 1 - k; }
    if (r.away > 0 && real > r.tree + 500) { const k = ss(r.tree + 620, r.tree + 980, real + 150 * n - 75) * ss(0.55, 0.85, up) * r.away; mix(0.86, 0.89, 0.94, k); cov *= 1 - k; }
    if (a < 16) { const k = (1 - ss(6, 13, a)) * 0.55; mix(0.46, 0.42, 0.35, k); cov *= 1 - k * 1.1; fl *= 1 - k; }                  // earth moved for the road
    if (sea > 0.01 && real < 5) { const w = (1 - ss(1.6, 5, real + n2 * 2)); if (real < 0.4) mix(0.34, 0.31, 0.24, w); else mix(0.76, 0.69, 0.55, w); cov *= 1 - w; fl *= 1 - w; }
    cov = Math.min(1, Math.max(0, cov)); c[3] = fl > 0.02 ? cov + (1 + fl - cov) * ss(0.02, 0.5, fl) : cov;
  }

  // ---------------------------------------------------------------- trees, scrub, rocks and houses in 200 m squares
  *_plants(ix, iz) {
    const S = 200, r = this.r, ax = ix + r.ox / S, az = iz + r.oz / S, L = { pine: [], broad: [], cyp: [], pop: [], bush: [[], [], [], []], rock: [[], [], [], [], []], street: [], flora: [], cars: [] }, wall = new Map(), dens = this.cy.opt.dens ?? 1, N = Math.round(620 * dens), o = r.o, ct = r.city && r.city.inside((ax + 0.5) * S, (az + 0.5) * S) ? r.city : null, city = r.city ? yield* r.city.build(this.cy, Math.round(ax), Math.round(az), L) : null, rv = Math.floor(hash(ax * 3.1 + az * 7.7) * 5); let town = 0;
    for (let i = 0; i < N; i++) {
      if (i % 24 === 23) yield; const q = ax * 91.7 + az * 13.3 + i * 1.618 + r.seed, x = (ix + hash(q)) * S, z = (iz + hash(q + 0.37)) * S, y = r.ground(x, z), a = r.hit.a, sea = r.hit.sea, wood = o[1], tw = o[2], farm = o[3], h = hash(q + 0.71), real = y - SEA; r.clim(x, z);
      if (real < 1.2 || sea > 0.3 || o[5] > 0.35) continue; const near = r.hit.w; if (a < near + 3.2) continue; if (a < near + 26 && r.village(r.hit.s) > 0.02) continue; if (r.inTunnel(r.hit.s, 12) && a < near + 8) continue;
      if (r.city) { const cw = r.city.w(x, z); const lawn = cw > 0.1 && r.city.land(x + r.ox, z + r.oz, 0) > 0.5; if (cw > 0.1 && (hash(q + 0.83) < cw * (lawn ? 0.55 : 0.88) || r.city.blocked(x + r.ox, z + r.oz, 2.6))) continue; if (cw > 0.4) { if (h < 0.5) L.street.push([x, y - 0.2, z, (0.8 + 0.5 * hash(q + 0.9)) * 0.72, h * 40, 0.82 + 0.36 * hash(q + 0.13)]); else if (h < 0.72) L.bush[Math.floor(hash(q + 0.21) * 4)].push([x, y - 0.1, z, 0.7, h * 40, 1.05, 1.05, 1]); continue; } }
      const e = 5, up = 1 / Math.hypot((r.ground(x + e, z) - y) / e, 1, (r.ground(x, z + e) - y) / e); town += tw / N;
      if (up < 0.62) continue; const g = 0.8 + 0.5 * hash(q + 0.9), t = 0.82 + 0.36 * hash(q + 0.13);
      const fir = r.away * ss(r.tree - 1500, r.tree - 900, real);      // high up, and in the far north, the woods are spruce and fir
      if (h < wood * 0.82) { (hash(q + 0.55) < (0.14 + 0.5 * r.wet) * (1 - 0.92 * fir) ? L.broad : L.pine).push([x, y - 0.25, z, g * (1.05 + 0.25 * r.wet), h * 40, t]); continue; }
      if (tw > 0.35) { if (h < 0.12) (hash(q + 0.77) < 0.45 * r.med ? L.cyp : L.broad).push([x, y - 0.2, z, g * 0.85, h * 40, t]); continue; }
      const patch = vn((x + r.ox) / 45, (z + r.oz) / 45) * 0.5 + 0.5, flat = up > 0.985 && real < r.tree - 600;
      if (farm > 0.4 || flat) { const ed = field(x + r.ox, z + r.oz); if (ed < 3.2) { if (h < 0.55) { if (hash(q + 0.31) < 0.3) (hash(field.id * 9 + 1) < 0.2 + 0.45 * (1 - r.med - r.wet) ? L.pop : hash(field.id * 5) < 0.3 * r.med ? L.cyp : L.broad).push([x, y - 0.2, z, g * 0.85, h * 40, t]); else L.bush[Math.floor(hash(q + 0.21) * 4)].push([x, y - 0.1, z, 0.9 + hash(q + 0.44), h * 40, t, t, t]); } continue; } if (h < 0.05 + 0.1 * r.med * (patch > 0.55 ? 1 : 0)) L.broad.push([x, y - 0.2, z, g * 0.9, h * 40, t]); continue; }
      const scrub = (0.62 * r.med + 0.5 * r.wet + 0.1 * (1 - r.med - r.wet)) * (0.35 + patch) * (1 - ss(r.tree - 600, r.tree, real));
      if (h < scrub) { const v = Math.floor(hash(q + 0.21) * 4), k = (0.5 + 0.7 * hash(q + 0.44) ** 2) * (1 + 0.25 * r.med), c = [[0.88, 0.9, 0.92], [1, 1, 1], [1.16, 1.08, 0.96], [0.94, 1, 1.1]][v]; if (hash(q + 0.61) < 0.1) (hash(q + 0.67) < fir ? L.pine : L.broad).push([x, y - 0.2, z, g * 0.7, h * 40, t]); else L.bush[v].push([x, y - 0.1, z, k, h * 40, c[0] * t, c[1] * t, c[2] * t]); }
      else if (h > 0.93 && up < 0.97) { const k = 0.6 + 2.0 * hash(q + 0.5) ** 3; L.rock[(Math.floor(hash(q + 0.3) * 2) + rv) % 5].push([x, y + k * 0.15, z, k, h * 40, 0.42 * t, 0.4 * t, 0.36 * t]); }
    }
    // groves planted in rows, and poplars along the edge of a field: the hand of man is a straight line
    { const D1 = 0.9023, D2 = 0.4311, U0 = 64, V0 = 46, cx = (ax + 0.5) * S, cz = (az + 0.5) * S, cu = (cx * 0.9 + cz * 0.43) / U0, cv = (cz * 0.9 - cx * 0.43) / V0; r.clim(cx - r.ox, cz - r.oz); const med = r.med, wet = r.wet, dry = Math.max(0, 1 - med - wet);
      for (let fi = Math.floor(cu - 2.4); fi <= cu + 2.4; fi++) for (let fj = Math.floor(cv - 3.2); fj <= cv + 3.2; fj++) {
        const id = h2(fi, fj), k = (id * 5381) % 1, gr = 0.3 * med + 0.1 * wet + 0.07 * dry, po = (0.04 * med + 0.06 * wet + 0.1 * dry) * ss(-0.5, 0.7, r.g4); if (k > gr + po) continue; const row = k < gr, kind = (id * 977) % 1, st = row ? 8.5 : 3.6; yield;
        for (let a = 4; a < U0 - 3; a += st) for (let b = row ? 5 : 1.2; b < (row ? V0 - 3 : 2); b += st) {
          const u = (fi * U0 + a) / 0.9949, v = (fj * V0 + b) / 0.9949, X = u * 0.9 - v * 0.43, Z = u * 0.43 + v * 0.9; if (X < ax * S || X >= (ax + 1) * S || Z < az * S || Z >= (az + 1) * S) continue; const x = X - r.ox + (hash(X + Z) - 0.5) * 0.8, z = Z - r.oz + (hash(X - Z) - 0.5) * 0.8, y = r.ground(x, z);
          if (r.hit.a < r.hit.w + 5 || r.hit.sea > 0.2 || o[1] > 0.3 || o[2] > 0.3 || o[5] > 0.3 || y - SEA < 1.5 || y - SEA > (row ? 950 : 1500) || Math.abs(r.ground(x + 5, z) - y) > 1.1 || Math.abs(r.ground(x, z + 5) - y) > 1.1 || (r.city && r.city.w(x, z) > 0.1)) continue;
          const t = 0.88 + 0.24 * hash(X * 1.3 + Z), L1 = ID[!row ? 'kavak' : med > 0.4 ? (kind < 0.62 || y - SEA > 350 ? 'zeytin' : 'portakal') : 'ahlat']; L.flora.push([L1[Math.floor(hash(X * 0.7 - Z) * L1.length)], x, y - 0.15, z, (row ? 0.92 : 1.05) + 0.22 * hash(X + 0.3 * Z), 1, hash(Z) * 6.3, t, t, t]);
        }
      } void D1; void D2; }
    // houses where the map has built-up land (the rows right on the street come from towns.js)
    if (!ct && (town > 0.01 || this._townNear(ix, iz, S))) for (let i = 0; i < 9; i++) for (let j = 0; j < 9; j++) {
      const q = ax * 31.7 + az * 71.3 + i * 3.1 + j * 17.9 + r.seed; if (hash(q) < 0.22) continue; if (j % 2) yield;
      const x = (ix + (i + 0.5 + (hash(q + 0.2) - 0.5) * 0.4) / 9) * S, z = (iz + (j + 0.5 + (hash(q + 0.6) - 0.5) * 0.4) / 9) * S, y = r.ground(x, z), a = r.hit.a, s = r.hit.s, tw = o[2]; if (tw < 0.5 || r.hit.sea > 0.1 || y < SEA + 1.4) continue;
      const v = r.village(s), big = this._cityAt(x, z), w = 8.5 + 4 * hash(q + 0.3), d = 8 + 3 * hash(q + 0.4), near = r.hit.w; if (a < near + 3.5 + w * 0.75 || (v > 0.02 && a < near + 38) || r.inTunnel(s, 20)) continue;
      const e = Math.max(Math.abs(r.ground(x + 6, z) - y), Math.abs(r.ground(x, z + 6) - y)); if (e > 3.6) continue; const fl = big && hash(q + 0.7) < big * 0.75 ? 3 + Math.floor(hash(q + 0.8) * 4) : 1 + Math.floor(hash(q + 0.8) * 2.4), rot = a < 140 ? r.heading(s) : hash(ax * 3.3 + az) * 1.5;
      this._house(wall, L, x, y, z, w, d, fl, rot, q);
    }
    yield; r.clim((ix + 0.5) * S, (iz + 0.5) * S);
    // every plant gets its kind: what the climate allows, with a taste of its own from district to district
    { const G4 = r.g4, F = L.flora; for (const k of ['pine', 'broad', 'street', 'cyp', 'pop']) for (const e of L[k]) { const v = hash(e[4] * 3.7 + e[0]), t = e[5]; F.push([choose(k, r, G4 + 0.5 * (hash(ax * 1.7 + az) - 0.5), hash(e[4] * 1.9 + e[2] * 0.7), v), e[0], e[1], e[2], e[3], 0.86 + 0.28 * hash(e[4]), e[4], t * 1.04, t, t * 0.95]); }
      for (const l of L.bush) for (const e of l) F.push([choose('bush', r, G4, hash(e[4] * 2.3 + e[0] * 0.3), 0), e[0], e[1], e[2], e[3], 0.85 + 0.4 * hash(e[4] + 0.2), e[4], e[5], e[6], e[7]]); }
    if (r.city) r.city.yards.set(Math.round(ax) * 100003 + Math.round(az), L.cars.flatMap((e) => [1.2, -1.2].map((o) => [e[0] + r.ox + Math.sin(e[3]) * o, e[2] + r.oz + Math.cos(e[3]) * o, e[1]])));
    const more = wall.size ? yield* ship(this.cy, wall) : []; return { L, city: [...(city || []), ...more] };
  }
  _townNear(ix, iz, S) { const o = this.r.o; for (const [i, j] of [[0.5, 0.5], [0.2, 0.2], [0.8, 0.2], [0.2, 0.8], [0.8, 0.8]]) if (this.r.cover((ix + i) * S, (iz + j) * S, o)[2] > 0.4) return true; return false; }
  _cityAt(x, z) { let v = 0; for (const p of this.r.places) if (p.kind === 'city' || p.kind === 'town') { const w = p.w ??= this.r.toWorld(p.at), R = p.kind === 'city' ? 5000 : 1300; v = Math.max(v, 1 - ss(R * 0.4, R, Math.hypot(w[0] - x, w[1] - z))); } return v; }
  _house(K, L, x, y, z, w, d, fl, rot, q) {
    // one of the houses nobody drew on the map: built like those in the towns (houses.js)
    const r = this.r, c = Math.cos(rot), n = Math.sin(rot), P = [[-1, -1], [-1, 1], [1, 1], [1, -1]].map(([u, v]) => [x + c * u * w / 2 + n * v * d / 2, z - n * u * w / 2 + c * v * d / 2]); let A = 0; for (let i = 0; i < 4; i++) A += P[i][0] * P[(i + 1) % 4][1] - P[(i + 1) % 4][0] * P[i][1]; if (A < 0) P.reverse();
    const buf = (k) => { let b = K.get(k); if (!b) K.set(k, b = { p: [], u: [], c: [], i: [], n: 0 }); return b; }, X = x + r.ox, Z = z + r.oz; r.road(x, z); const to = r.pos(Math.max(0, Math.min(r.len, r.hit.s))), l = Math.hypot(to[0] - x, to[1] - z) || 1, b = { P, box: boxOf(P), cx: X, cz: Z, r: Math.hypot(w, d) / 2, area: w * d, type: fl > 3 ? 'apt' : 'villa', fl, fh: 3.05, H: fl * 3.05 + 0.1, seed: hash(X * 0.37 + Z * 0.71) }, gr = (a, e) => r.ground(a, e, 4); let lo = 1e9; for (const p of P) lo = Math.min(lo, gr(p[0], p[1]));
    dress(buf, b, P, Math.max(y, lo + 0.3), lo, { front: { nx: (to[0] - x) / l, nz: (to[1] - z) / l, big: false }, shops: false, nb: hash(Math.floor(X / 170) * 7.1 + Math.floor(Z / 170)), region: r.styleAt(x, z).style, SIGNS: 1, dist: -Math.min(w, d) / 2, board: null, ads: null, biz: null, tenants: null, gr, L, place: { way: (a, e) => r.road(a, e) - r.hit.w - 1.5, taken: () => false } }); void q;
  }
  _instances(list, geo, mat, box, shadow, tall) {
    if (!list.length) return null; const im = new THREE.InstancedMesh(geo, mat, list.length), M = this._m ??= new THREE.Matrix4(), q = this._q ??= new THREE.Quaternion(), Y = this._y ??= new THREE.Vector3(0, 1, 0), p = this._p ??= new THREE.Vector3(), s = this._s ??= new THREE.Vector3(), c = this._c ??= new THREE.Color();
    list.forEach((e, i) => { im.setMatrixAt(i, M.compose(p.set(e[0], e[1], e[2]), q.setFromAxisAngle(Y, e[4]), s.set(e[3], e[3] * (tall ? 0.85 + 0.3 * hash(e[4]) : 1), e[3]))); if (e.length > 6) c.setRGB(e[5], e[6], e[7]); else c.setRGB(e[5] * 1.05, e[5], e[5] * 0.95); im.setColorAt(i, c); });
    im.castShadow = false; im.receiveShadow = shadow; im.matrixAutoUpdate = false; im.computeBoundingSphere(); void box; void tall; return im;
  }
  _finishCell(c, { L, city }) {
    const X = this.X, S = scenicGeos(), put = (m, lod) => { if (!m) return; m.userData.lod = lod; c.meshes.push(m); this.g.add(m); };
    put(this.flora.group(L.flora));
    L.rock.forEach((l, v) => { const m = this._instances(l, S.rockFar[v], X.granite, null, true); put(m, m && [S.rockFar[v], S.rockTiny[v], 120, m.count, 420]); });
if (L.cars.length) { const go = () => { if (c.dead || !this.shapes) return; for (const m of park(L.cars.map((e) => [e[0] - (c.ox ?? 0), e[1], e[2] - (c.oz ?? 0), ...e.slice(3)]), this.shapes, this.cy.env)) { m.receiveShadow = false; put(m, m.userData.lod); } this.lodKey = ''; }; if (this.shapes) go(); else warmYard().then((G) => { this.shapes = G; go(); }); }
    for (const [g, m, o] of city || []) { const q = new THREE.Mesh(g, m); q.receiveShadow = m !== this.cy.mats.pool; q.castShadow = false; q.matrixAutoUpdate = false; q.renderOrder = o.order || 0; q.userData.house = !!o.shadow; q.userData.near = o.near; put(q); }
  }

  // ---------------------------------------------------------------- per frame
  update(x, z, view, ms, me) {
    const R = view, t0 = performance.now(), key = Math.round(x / 24) + ',' + Math.round(z / 24) + ',' + Math.round(R / 100) + ',' + (this.r.rev || 0);
    if (key !== this.key) {
      this.key = key; if (this.rev !== this.r.rev) { this.rev = this.r.rev; this._nr = null; } const W = this._want(x, z, R), keep = new Set(); this.want = [];
      for (const w of W) { const k = w[0] + ',' + w[1] + ',' + w[2]; if (this.r.roam) { w[4] = this.r.ready(w[0], w[1], w[2]); if (!w[4]) continue; } keep.add(k); const n = this.nodes.get(k); if (!n || n.w[4] < w[4]) this.want.push([k, w]); }
      this.keep = keep; const S = 200, C = new Set(), V = Math.min(R, 720); this.wantC = [];
      for (let i = Math.floor((x - V) / S); i <= Math.floor((x + V) / S); i++) for (let j = Math.floor((z - V) / S); j <= Math.floor((z + V) / S); j++) { const d = Math.hypot((i + 0.5) * S - x, (j + 0.5) * S - z); if (d > V + 100) continue; const k = i + ',' + j; C.add(k); if (!this.cells.has(k) && (!this.r.roam || this.r.ready((i + 0.5) * S, (j + 0.5) * S, S) === 2)) this.wantC.push([k, i, j, d]); }
      this.wantC.sort((a, b) => a[3] - b[3]); for (const [k, c] of this.cells) if (!C.has(k) && !(Math.hypot((c.i + 0.5) * S - x, (c.j + 0.5) * S - z) < V + 260)) { this._dropCell(c); this.cells.delete(k); }
      this.stale = true;
    }
    // work in small slices, everything at once before the first picture
    const all = this.first; this.first = false;
    while (this.job || this.want.length || this.wantC.length) {
      if (!this.job) {
        if (this.want.length && (all || this.want[0][1][3] < 420 || !this.wantC.length || this.wantC[0][3] > 330)) { const [k, w] = this.want.shift(); const had = this.nodes.get(k); if ((had && !(had.w[4] < w[4])) || !this.keep.has(k)) continue; this.job = { gen: this._piece(w[0], w[1], w[2]), done: (n) => { const old = this.nodes.get(k); if (old) this._drop(old); this.nodes.set(k, { ...n, w }); n.mesh.visible = !!old?.mesh.visible; this.g.add(n.mesh); if (n.water) { n.water.visible = n.mesh.visible; this.g.add(n.water); } this.stale = true; } }; }
        else { const [k, i, j] = this.wantC.shift(); if (this.cells.has(k)) continue; const c = { i, j, meshes: [] }; this.cells.set(k, c); this.job = { gen: this._plants(i, j), done: (o) => { if (this.cells.get(k) === c) this._finishCell(c, o); this.lodKey = ''; } }; }
      }
      const q = this.job.gen.next(); if (q.done) { const d = this.job.done; this.job = null; d(q.value); }
      if (!all && performance.now() - t0 > ms) break;
    }
    // a new set of squares is shown only when it is complete, so there is never a gap
    if (this.stale && !this.want.some(([k, w]) => w[3] < R && !this.nodes.has(k)) && !(this.job && this.want.length)) {
      let ok = true; for (const k of this.keep) if (!this.nodes.has(k)) { ok = false; break; }
      if (ok) { this.stale = false; for (const [k, n] of this.nodes) { if (this.keep.has(k)) { n.mesh.visible = true; if (n.water) n.water.visible = true; } else { this._drop(n); this.nodes.delete(k); } } }
    }
    const lk = Math.round(x / 12) + ',' + Math.round(z / 12) + ',' + this.cells.size;
    if (lk !== this.lodKey) {
      this.lodKey = lk; const sh = this.cy.shade || { x, z, r: 14 };
      for (const c of this.cells.values()) { const d = Math.hypot(Math.max(0, Math.abs((c.i + 0.5) * 200 - x) - 100), Math.max(0, Math.abs((c.j + 0.5) * 200 - z) - 100)), ds = Math.hypot(Math.max(0, Math.abs((c.i + 0.5) * 200 - sh.x) - 100), Math.max(0, Math.abs((c.j + 0.5) * 200 - sh.z) - 100));
        for (const m of c.meshes) { const l = m.userData.lod; if (l) { const g = d < l[2] * 0.35 ? l[0] : l[1]; if (m.geometry !== g) m.geometry = g; m.count = d > 380 ? Math.ceil(l[3] * 0.6) : l[3]; m.visible = !(l[4] && d > l[4]); } if (m.userData.near) m.visible = d < m.userData.near; if (m.userData.sh || m.userData.house) { const on = ds < sh.r + 10; if (m.userData.sh) m.visible = on; m.castShadow = on && this.cy.opt.shadows; } } }
    }
    void me; void smooth;
  }
}
