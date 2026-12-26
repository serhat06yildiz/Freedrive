// Free roam: the roads of one square of the map (squares.js), laid out so that a square made now fits the ones that were made earlier.
//   layRoads   the lines of a square -> roads with a point every 8 m. Depends on nothing but the square itself
//   level      their heights: near the land, no steeper than need be, bridges and tunnels spanned. The squares around it are
//              looked at as well, and where one of them is there already its roads stay exactly as they are
// Positions are world ones (see Route.shift); a road is what city.js calls a street: { cls, ramp, one, hw, x, z, th, y, br, tn, ... }
import { SEA } from './scenic.js';
import { HW } from './sideroads.js';

export const ST = 8;
const CLEAR = 6.6;                             // metres from one road's surface to the one above it
const ROUND = { motorway: 3, trunk: 3, primary: 3, secondary: 3, tertiary: 2 };                     // how far corners are softened, in points
const PULL = { motorway: 0.004, trunk: 0.005, primary: 0.008, secondary: 0.011, tertiary: 0.016, minor: 0.04, service: 0.07 };      // how closely a road follows the land
const CLIMB = { motorway: 0.05, trunk: 0.055, primary: 0.065 };
const RANK = { motorway: 6, trunk: 5, primary: 4, secondary: 3, tertiary: 2, minor: 1, service: 0 };
const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const cellOf = (x, z, c) => Math.floor(x / c) * 100003 + Math.floor(z / c);
const put = (M, k, v) => { const l = M.get(k); if (l) l.push(v); else M.set(k, [v]); };
function soften(A, r) { const n = A.length, B = new Float64Array(n); for (let i = 0; i < n; i++) { const q = Math.min(r, i, n - 1 - i); let s = 0, w = 0; for (let k = -q; k <= q; k++) { const e = q + 1 - Math.abs(k); s += A[i + k] * e; w += e; } B[i] = s / w; } return B; }

// lines: [{ cls, ramp, one, back, br, tun, lay, line: [[lon, lat], ...] }]
export function* layRoads(rt, lines, told = []) {
  const S = []; let work = 0;
  for (const r of lines) {
    const P = []; for (const l of r.back ? r.line.slice().reverse() : r.line) { const p = rt.toWorld(l), q = P[P.length - 1]; if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.05) P.push(p); }
    if (P.length > 1) S.push({ cls: r.cls, ramp: !!r.ramp, one: !!(r.one || r.back), br: !!r.br, tun: !!r.tun, lay: r.lay || (r.br ? 1 : r.tun ? -1 : 0), P });
    if (++work % 120 === 0) yield 'lines';
  }
  // pieces that go straight on into one another become one road
  const G = new Map(), C = 0.5, tip = (n, e) => (e ? S[n].P[S[n].P.length - 1] : S[n].P[0]), next = (n, e) => (e ? S[n].P[S[n].P.length - 2] : S[n].P[1]);
  S.forEach((_, n) => { for (const e of [0, 1]) put(G, cellOf(...tip(n, e), C), [n, e]); });
  const ends = (p) => { const o = []; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const q of G.get(cellOf(p[0] + i * C, p[1] + j * C, C)) || []) { const t = tip(...q); if (Math.hypot(t[0] - p[0], t[1] - p[1]) < 0.4) o.push(q); } return o; };
  const same = (a, b) => a.cls === b.cls && a.ramp === b.ramp && a.one === b.one;
  const turn = (n, a, m, b) => { const p = tip(n, a), q = next(n, a), u = tip(m, b), v = next(m, b); return Math.abs(wrapA(Math.atan2(v[0] - u[0], v[1] - u[1]) - Math.atan2(p[0] - q[0], p[1] - q[1]))); };
  const best = (n, a) => { const V = ends(tip(n, a)).filter(([m, e]) => m !== n && same(S[m], S[n]) && (!S[n].one || e !== a)).map(([m, e]) => [turn(n, a, m, e), m, e]).sort((p, q) => p[0] - q[0]); return V.length && V[0][0] < 0.95 && !(V.length > 1 && V[1][0] - V[0][0] < 0.05) ? V[0] : null; };
  const on = (n, a) => { const f = best(n, a); if (!f) return null; const b = best(f[1], f[2]); return b && b[1] === n ? f : null; };
  const used = new Uint8Array(S.length), out = [];
  for (let n = 0; n < S.length; n++) {
    if (used[n]) continue; used[n] = 1; const chain = [[n, false]];
    for (const dir of [1, 0]) { let m = n, a = dir; for (;;) { const f = on(m, a); if (!f || used[f[1]]) break; used[f[1]] = 1; const flip = f[2] === dir; if (dir) chain.push([f[1], flip]); else chain.unshift([f[1], flip]); m = f[1]; a = f[2] ? 0 : 1; } }
    const P = [], F = []; for (const [m, flip] of chain) { const s = S[m], Q = flip ? s.P.slice().reverse() : s.P; for (let i = P.length ? 1 : 0; i < Q.length; i++) { if (P.length) F.push(s); P.push(Q[i]); } }
    const r = road(S[n], P, F); if (r) { r.P = new Float64Array(P.length * 2); P.forEach((p, i) => { r.P[i * 2] = p[0] + rt.ox; r.P[i * 2 + 1] = p[1] + rt.oz; }); out.push(r); } if (++work % 60 === 0) yield 'roads';
  }
  yield* widen(rt, out, told); return out;
}

// ---------------------------------------------------------------- how many lanes, and so how wide
// The tiles only say what class a road is. How many lanes it has was counted by someone for the map (told: roamopen.js, lanes) or else is a guess: the two halves of a
// divided road lie as far apart as they need to. r: gets nl (lanes of a one-way road), nb ([lanes there, lanes back] of another), lw (metres a lane), v ([km/h there, back])
const LANE = { motorway: [3.5, 1.35], trunk: [3.5, 0.9], primary: [3.25, 0.45], secondary: [3.25, 0.4], tertiary: [3.1, 0.35] };
// the middle of lane k (0: the outer one) for who drives along r in direction dir: metres to his left of the middle of the road
export function laneOf(r, k = 0, dir = 1) {
  const w = r.lw || 3.5; if (r.one) return r.nl > 1 ? w * (((k | 0) % r.nl) - (r.nl - 1) / 2) : 0; if (!r.nb) return -Math.min(1.75, r.hw * 0.43); const n = r.nb[dir > 0 ? 0 : 1]; return (r.nb[0] - r.nb[1]) * w / 2 * dir - w * (n - 0.5 - ((k | 0) % n));
}
function* widen(rt, R, told) {
  const C = 40, M = R.filter((r) => LANE[r.cls]); if (!M.length) return; let n = 0, x0 = 1e18, x1 = -1e18, z0 = 1e18, z1 = -1e18; for (const r of M) { x0 = Math.min(x0, r.bb[0]); x1 = Math.max(x1, r.bb[1]); z0 = Math.min(z0, r.bb[2]); z1 = Math.max(z1, r.bb[3]); }
  // the counted roads that pass here
  const T = new Map(); for (const t of told) { const L = t[7]; let p = rt.toWorld([L[0], L[1]]); if (++n % 60 === 0) yield 'lanes'; for (let i = 2; i < L.length; i += 2) { const q = rt.toWorld([L[i], L[i + 1]]); if (Math.max(p[0], q[0]) > x0 - 20 && Math.min(p[0], q[0]) < x1 + 20 && Math.max(p[1], q[1]) > z0 - 20 && Math.min(p[1], q[1]) < z1 + 20) { const s = { t, a: p, b: q, h: Math.atan2(q[0] - p[0], q[1] - p[1]) }; for (let u = Math.floor((Math.min(p[0], q[0]) - 8) / C); u <= Math.floor((Math.max(p[0], q[0]) + 8) / C); u++) for (let v = Math.floor((Math.min(p[1], q[1]) - 8) / C); v <= Math.floor((Math.max(p[1], q[1]) + 8) / C); v++) put(T, u * 100003 + v, s); } p = q; } }
  const G = new Map(); for (const r of R) { for (let i = 0; i < r.x.length; i++) put(G, cellOf(r.x[i], r.z[i], C), [r, i]); if (++n % 60 === 0) yield 'lanes'; } const mid = (A, f = 0.5) => A.sort((a, b) => a - b)[Math.floor(A.length * f)];
  for (const r of M) {
    if (++n % 4 === 0) yield 'lanes'; const N = r.x.length, st = Math.max(1, Math.floor(N / 50)), votes = [], opp = [], room = []; let seen = 0;
    for (let i = Math.min(1, N - 1); i < N; i += st) {
      const x = r.x[i], z = r.z[i], th = r.th[i], c = Math.cos(th), s = Math.sin(th); seen++; let b = null, bd = 7; for (const q of T.get(cellOf(x, z, C)) || []) { let a = Math.abs(wrapA(q.h - th)), back = a > Math.PI / 2; if (back) a = Math.PI - a; if (a > 0.45 || (back && (r.one || q.t[2]))) continue; const ux = q.b[0] - q.a[0], uz = q.b[1] - q.a[1], t = Math.min(1, Math.max(0, ((x - q.a[0]) * ux + (z - q.a[1]) * uz) / (ux * ux + uz * uz || 1))), d = Math.hypot(q.a[0] + ux * t - x, q.a[1] + uz * t - z) + (q.t[0] === r.cls ? 0 : 2.5) + (!!q.t[1] === r.ramp ? 0 : 4); if (d < bd) { bd = d; b = [q.t, back]; } } if (b) votes.push(b);
      // what runs beside it: the other half of the road, and whatever else it must not grow into
      let o = 1e9, w = 1e9; const cx = Math.floor(x / C), cz = Math.floor(z / C); for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) for (const [q, j] of G.get((cx + u) * 100003 + cz + v) || []) { if (q === r) continue; const dx = q.x[j] - x, dz = q.z[j] - z; if (Math.abs(dx * s + dz * c) > 5) continue; const d = Math.abs(dx * c - dz * s), k = Math.cos(q.th[j] - th); if (d < 3 || d > 48 || Math.abs(k) < 0.94) continue; if (r.one && q.one && k < 0 && LANE[q.cls] && !q.ramp && !r.ramp) o = Math.min(o, d); else w = Math.min(w, d - q.hw - 0.4); } if (o < 1e9) opp.push(o); if (w < 1e9) room.push(w);
    }
    const D = opp.length > seen * 0.4 ? mid(opp) : 0, side = room.length > seen * 0.3 ? mid(room, 0.3) : 1e9, most = Math.min(side, D ? (D - 1) / 2 : 1e9), L = LANE[r.cls]; let a = 0, b = 0, sure = false;
    if (votes.length > seen * 0.35) {
      const A = votes.filter(([t]) => t[3]); if (A.length > votes.length * 0.4) { a = mid(A.map(([t, k]) => (k ? t[4] || t[3] : t[3]))); b = r.one ? 0 : mid(A.map(([t, k]) => (k ? t[3] : t[4] || t[3]))); sure = true; } const V = [0, 1].map((e) => { const h = new Map(); for (const [t, k] of votes) { const v = r.one ? t[5] : t[k ? 6 - e : 5 + e]; if (v) h.set(v, (h.get(v) || 0) + 1); } let o = 0, m = 0; for (const [v, q] of h) if (q > m) { m = q; o = v; } return m > votes.length * 0.4 ? o : 0; }); if (V[0] || V[1]) r.v = V;
    }
    if (!sure && r.one && !r.ramp && D) {      // nobody has counted: as many as fit between the two middles, but no more than such a road has
      const i = N >> 1, town = rt.cover(r.x[i], r.z[i])[2] > 0.4, fit = Math.floor((D - 1.2) / 3.25); a = Math.max(1, Math.min(r.cls === 'motorway' ? 4 : town && (r.cls === 'trunk' || r.cls === 'primary' || (r.cls === 'secondary' && D > 11.5)) ? 3 : 2, fit)); }
    if (!a) continue; a = Math.min(6, a); b = Math.min(6, b); const all = a + b; if (!r.one && all < 3) continue; let w = r.ramp ? 3.6 : L[0], e = r.ramp ? 0.7 : L[1], hw = all * w / 2 + e; if (hw > most) { hw = Math.max(most, Math.min(HW(r), all * 1.35)); w = Math.min(w, (hw - Math.min(e, 0.35)) * 2 / all); }
    if (w < 2.6) continue; r.hw = Math.max(hw, r.one && all === 1 ? 2.6 : 0); r.lw = w; if (r.one) r.nl = a; else r.nb = [a, b];
  }
}
function road(s, P, F) {
  const m = P.length, cum = new Float64Array(m); for (let i = 1; i < m; i++) cum[i] = cum[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
  const len = cum[m - 1]; if (len < 2.5) return null; const loop = Math.hypot(P[0][0] - P[m - 1][0], P[0][1] - P[m - 1][1]) < 0.4, N = Math.max(loop ? 6 : 2, Math.round(len / ST)), n = N + 1, st = len / N;
  let x = new Float64Array(n), z = new Float64Array(n); const f = new Uint8Array(n), l = new Int8Array(n);
  for (let k = 0, i = 0; k < n; k++) { const d = Math.min(len, k * st); while (i < m - 2 && cum[i + 1] < d) i++; const t = Math.min(1, (d - cum[i]) / (cum[i + 1] - cum[i] || 1)); x[k] = P[i][0] + (P[i + 1][0] - P[i][0]) * t; z[k] = P[i][1] + (P[i + 1][1] - P[i][1]) * t; }
  // where it is a bridge or a tunnel, and on which level it lies: at least at the point nearest to that piece of it
  for (let i = 0; i < m - 1; i++) { const s1 = F[i]; if (!s1.br && !s1.tun && !s1.lay) continue; let a = Math.ceil((cum[i] - 1.5) / st), b = Math.floor((cum[i + 1] + 1.5) / st); if (b < a) a = b = Math.round((cum[i] + cum[i + 1]) / 2 / st); for (let k = Math.max(0, a); k <= Math.min(N, b); k++) { f[k] |= (s1.br ? 1 : 0) | (s1.tun ? 2 : 0); if (Math.abs(s1.lay) > Math.abs(l[k])) l[k] = s1.lay; } }
  // (how far softening moves each point is kept: who joins whom is told by the lines as the map has them)
  const ex = new Float32Array(n), ez = new Float32Array(n); if (!loop) { const q = ROUND[s.cls] || 1, u = soften(x, q), v = soften(z, q); for (let i = 0; i < n; i++) { ex[i] = x[i] - u[i]; ez[i] = z[i] - v[i]; } x = u; z = v; }
  const r = { ex, ez, cls: s.cls, ramp: s.ramp, one: s.one, city: true, nl: 0, peel: 0, x, z, f, l, loop, name: '', meet: [] }; r.hw = HW(r); heads(r); box(r); return r;
}
export function heads(r) { const { x, z, loop } = r, n = x.length, th = r.th = new Float64Array(n); for (let i = 0; i < n; i++) { const a = i ? i - 1 : loop ? n - 2 : 0, b = i < n - 1 ? i + 1 : loop ? 1 : n - 1; th[i] = Math.atan2(x[b] - x[a], z[b] - z[a]); } }
// has the map a corner of this road just there? Then what ends there joins it, on whatever level either is said to be
function corner(r, X, Z) { for (let i = 0; i < r.P.length; i += 2) if (Math.abs(r.P[i] - X) < 0.12 && Math.abs(r.P[i + 1] - Z) < 0.12) return true; return false; }
function box(r) { let a = 1e18, b = -1e18, c = 1e18, d = -1e18; for (let i = 0; i < r.x.length; i++) { a = Math.min(a, r.x[i]); b = Math.max(b, r.x[i]); c = Math.min(c, r.z[i]); d = Math.max(d, r.z[i]); } r.bb = [a, b, c, d]; }

// The land along a road, and the height it would like to have: over a bridge or through a tunnel that of its two ends
function ask(rt, r) {
  const n = r.x.length, h = new Float64Array(n); let last = 5;
  for (let i = 0; i < n; i++) { const c = Math.cos(r.th[i]), s = Math.sin(r.th[i]); let v = 0, w = 0; for (const d of [-18, 0, 18]) { const m = rt.toMap(r.x[i] + c * d, r.z[i] - s * d), q = rt.land.at(m[0], m[1]); if (q !== null) { v += q; w++; } } h[i] = last = w ? Math.max(3, v / w) : last; }
  r.nat = Float64Array.from(soften(h, 2), (v) => v + SEA); r.tn = new Uint8Array(n);
  for (let i = 0; i < n;) {      // tunnels: only what has a hill over it is one; a road that ducks under a crossing stays on top
    if (!(r.f[i] & 2)) { i++; continue; } let j = i; while (j < n - 1 && r.f[j + 1] & 2) j++; const A = i > 0 ? r.nat[i - 1] : rt.boreAt(r.x[i], r.z[i]), B = j < n - 1 ? r.nat[j + 1] : rt.boreAt(r.x[j], r.z[j]), a = A ?? B, b = B ?? A;
    let over = 0; if (a !== null) for (let k = i; k <= j; k++) over = Math.max(over, r.nat[k] - (a + (b - a) * (k - i + 1) / (j - i + 2)));
    if (over > 7.5) { r.tn.fill(1, i, j + 1); r.bore ??= []; r.bore.push([i, j, a, b]); } else for (let k = i; k <= j; k++) { r.f[k] &= ~2; r.l[k] = 0; } i = j + 1;
  }
  const g = h.slice(); for (let i = 0; i < n;) { if (!(r.f[i] & 1) && !r.tn[i]) { i++; continue; } let j = i; while (j < n - 1 && (r.f[j + 1] & 1 || r.tn[j + 1])) j++; const a = i > 0 ? h[i - 1] : j < n - 1 ? h[j + 1] : null, b = j < n - 1 ? h[j + 1] : a; if (a !== null) for (let k = i; k <= j; k++) g[k] = a + (b - a) * (k - i + 1) / (j - i + 2); i = j + 1; }
  r.base = Float64Array.from(soften(g, 6), (v) => v + SEA);
}

// own: the roads of the square that is being made; around: [road, is it there already] of the squares next to it, as far as they are near
export function* level(rt, own, around) {
  const A = [], G = new Map(); let work = 0;
  for (const [r, there] of [...own.map((r) => [r, false]), ...around]) {
    if (!r.base) ask(rt, r); const n = r.x.length, a = { r, n, there, k: A.length, y: there ? r.y : r.base.slice(), pin: new Float64Array(n).fill(NaN), low: null, high: null, pull: PULL[r.cls] ?? 0.03, up: (r.ramp ? 0.065 : CLIMB[r.cls] ?? 0.08) * ST, tie: [], rank: (RANK[r.cls] ?? 0) - (r.ramp ? 0.5 : 0) }; A.push(a);
    for (let i = 0; i < n; i++) put(G, cellOf(r.x[i], r.z[i], 12), [a, i]); if (++work % 40 === 0) yield 'ask';
  }
  const near = function* (x, z) { const i0 = Math.floor(x / 12), j0 = Math.floor(z / 12); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const q of G.get((i0 + i) * 100003 + j0 + j) || []) yield q; };
  // where a road ends on another one it takes that one's height there; where ends meet, they agree on one
  const knots = [], knotAt = new Map(), seen = new Set(), at = (a, f) => { const i = Math.min(a.n - 2, Math.max(0, Math.floor(f))), t = f - i; return a.y[i] + (a.y[i + 1] - a.y[i]) * t; };
  for (const a of A) {
    if (++work % 60 === 0) yield 'ends';
    for (const e of [0, a.n - 1]) {
      if (seen.has(a.k * 4096 + e)) continue; const x = a.r.x[e] + a.r.ex[e], z = a.r.z[e] + a.r.ez[e]; const E = [[a, e]], M = [];
      for (const [b, i] of near(x, z)) {
        if (b === a && !(a.r.loop && i !== e && (i === 0 || i === a.n - 1))) continue; const R = b.r, px = R.x[i] + R.ex[i], pz = R.z[i] + R.ez[i], d0 = Math.hypot(px - x, pz - z); if ((i === 0 || i === b.n - 1) && d0 < 1.6) { if (!E.some((q) => q[0] === b && q[1] === i)) E.push([b, i]); continue; } if (b === a) continue;
        if (i < b.n - 1) { const ux = R.x[i + 1] + R.ex[i + 1] - px, uz = R.z[i + 1] + R.ez[i + 1] - pz, t = ((x - px) * ux + (z - pz) * uz) / (ux * ux + uz * uz || 1); if (t < 0 || t > 1) continue; const d = Math.hypot(px + ux * t - x, pz + uz * t - z); if (d < 1.3 && (R.l[t < 0.5 ? i : i + 1] === a.r.l[e] || (d < 0.7 && corner(R, x + rt.ox, z + rt.oz)))) M.push([d, b, i + t]); }
      }
      let mid = null, md = 9; for (const [d, b, f] of M) if (d < md && !E.some((q) => q[0] === b)) { md = d; mid = [b, f]; }      // (not one that ends here itself)
      for (const [b, i] of E) seen.add(b.k * 4096 + i);
      if (mid) { for (const [b, i] of E) if (!b.there) b.tie.push([i, mid[0], mid[1], 1]); } else if (E.length > 1) { knots.push(E); for (const [b, i] of E) knotAt.set(b.k * 4096 + i, E); }
    }
  }
  // where a road lies on the asphalt of a greater one of the same level (a slip road, a crossing, the mouth of a street) it is as high as that one
  for (const a of A) { if (a.there) continue; const R = a.r; for (let i = 0; i < a.n; i++) {
    if (++work % 700 === 0) yield 'lie'; if (R.tn[i]) continue; let bb = null, bf = 0, br = a.rank, e = i === 0 || i === a.n - 1; const x = R.x[i], z = R.z[i];
    for (const [b, j] of near(x, z)) { if (b === a || j >= b.n - 1 || b.rank < br || (b.rank === br && (bb || !(b.there || b.k < a.k))) || b.r.l[j] !== R.l[i] || b.r.tn[j]) continue; const Q = b.r, ux = Q.x[j + 1] - Q.x[j], uz = Q.z[j + 1] - Q.z[j], t = ((x - Q.x[j]) * ux + (z - Q.z[j]) * uz) / (ux * ux + uz * uz || 1); if (t < 0 || t > 1 || Math.hypot(Q.x[j] + ux * t - x, Q.z[j] + uz * t - z) > Q.hw - 0.4) continue; bb = b; bf = j + t; br = b.rank; }
    if (!bb) continue; const E = e && knotAt.get(a.k * 4096 + i); if (E) { if (!E.some((q) => q[0] === bb) && (!E.on || E.on[0].rank < bb.rank)) E.on = [bb, bf]; } else if (!e || !a.tie.some((q) => q[0] === i)) a.tie.push([i, bb, bf]);
  } }
  // roads that cross: on the level, or one above the other if the map says so (dig: the upper one is an ordinary street, so the lower one lies in a cutting)
  const over = []; for (const a of A) for (let i = 0; i < a.n - 1; i++) {
    if (++work % 900 === 0) yield 'cross'; const R = a.r, x0 = R.x[i], z0 = R.z[i], rx = R.x[i + 1] - x0, rz = R.z[i + 1] - z0;
    for (const [b, j] of near(x0 + rx / 2, z0 + rz / 2)) {
      if (b.k <= a.k || j >= b.n - 1 || (a.there && b.there)) continue; const Q = b.r, qx = Q.x[j + 1] - Q.x[j], qz = Q.z[j + 1] - Q.z[j], D = rx * qz - rz * qx; if (Math.abs(D) < 1e-6) continue;
      const t = ((Q.x[j] - x0) * qz - (Q.z[j] - z0) * qx) / D, u = ((Q.x[j] - x0) * rz - (Q.z[j] - z0) * rx) / D; if (t < 0 || t >= 1 || u < 0 || u >= 1) continue;
      const lv = (r, k) => (Math.abs(r.l[k]) > Math.abs(r.l[k + 1]) ? r.l[k] : r.l[k + 1]), la = lv(R, i), lb = lv(Q, j), sin = Math.abs(D) / (Math.hypot(rx, rz) * Math.hypot(qx, qz) || 1);
      if (la !== lb) { const o = la > lb ? { a, i: i + t, b, j: j + u, sin } : { a: b, i: j + u, b: a, j: i + t, sin }; o.top = CLEAR * Math.max(1, Math.max(la, lb)) + 2; o.dig = Math.max(la, lb) <= 0; over.push(o); continue; }
      if (R.tn[i] || Q.tn[j]) continue;
      const lead = a.there || (!b.there && a.rank >= b.rank), [L, lf, M, mf] = lead ? [a, i + t, b, j] : [b, j + u, a, i]; if (M.there) continue;
      for (const e of [mf, mf + 1]) { const E = knotAt.get(M.k * 4096 + e); if (E) { if (!E.on || E.on[0].rank < L.rank) E.on = [L, lf]; } else if (!(e === 0 || e === M.n - 1) || !M.tie.some((q) => q[0] === e)) M.tie.push([e, L, lf]); }      // (an end that has been seen to above stays as it is; one that meets others there takes them along)
    }
  }
  for (const a of A) if (a.tie.length > 1) a.tie.sort((p, q) => (p[3] || 0) - (q[3] || 0) || p[1].rank - q[1].rank);      // of several the most important one has the last word
  // for each road the smoothest line between what holds it: solved at once, not step by step, so that a long bridge is as sure as a short one
  const cc = new Float64Array(4096), dd = new Float64Array(4096), solve = (a) => {
    const { n, y, pin } = a, { base, f, tn } = a.r; for (let i = 0; i < n; i++) { let A1 = i ? -1 : 0, C1 = i < n - 1 ? -1 : 0, k = f[i] & 1 || tn[i] ? 2e-5 : a.pull, B = -A1 - C1 + k, D = k * base[i]; if (pin[i] === pin[i]) { A1 = C1 = 0; B = 1; D = pin[i]; } const m = B - A1 * (i ? cc[i - 1] : 0); cc[i] = C1 / m; dd[i] = (D - A1 * (i ? dd[i - 1] : 0)) / m; }
    y[n - 1] = dd[n - 1]; for (let i = n - 2; i >= 0; i--) y[i] = dd[i] - cc[i] * y[i + 1]; if (a.low) for (let i = 0; i < n; i++) if (y[i] < a.low[i] && pin[i] !== pin[i]) y[i] = a.low[i]; if (a.high) for (let i = 0; i < n; i++) if (y[i] > a.high[i] && pin[i] !== pin[i]) y[i] = a.high[i];
  };
  for (const a of A) if (a.r.bore && !a.there) for (const [i, j, p, q] of a.r.bore) { a.mouth = {}; if (i === 0) a.mouth[0] = a.pin[0] = p; if (j === a.n - 1) a.mouth[a.n - 1] = a.pin[a.n - 1] = q; }      // a tunnel that goes on into the next square
  for (let it = 0; it < 12; it++) {
    for (const E of knots) {
      const h = E.find(([a]) => a.there); let v; const m = E.find(([a, i]) => a.mouth && a.mouth[i] != null); if (h) v = h[0].y[h[1]]; else if (m) v = m[0].mouth[m[1]]; else if (E.on) v = at(...E.on); else { let s = 0, w = 0; for (const [a, i] of E) { const j = i ? i - 1 : 1, k = Math.max(a.pull, 1e-3); s += a.y[j] + k * a.r.base[i]; w += 1 + k; } v = s / w; } if (!h && !m) for (const [a, i] of E) { if (a.high) v = Math.min(v, a.high[i]); if (a.low) v = Math.max(v, a.low[i]); }
      for (const [a, i] of E) if (!a.there) a.pin[i] = v;
    }
    for (const a of A) { if (a.there) continue; for (const [i, b, f] of a.tie) a.pin[i] = at(b, f); solve(a); if (++work % 120 === 0) yield 'solve'; }
    // What passes over another road is lifted clear of it and comes down again no steeper than people drive. Where a junction close by leaves it
    // no room for that, or where it is an ordinary street and no bridge, the lower road goes down into a cutting instead
    if (it > 10) break; for (const a of A) a.low = a.high = null;
    for (const o of over) {
      const { a, b } = o; if (b.r.tn[Math.floor(o.j)]) continue; const ya = at(a, o.i), yb = at(b, o.j), w = (b.r.hw + 2.5) / Math.max(0.35, o.sin) / ST; let top = Math.min(yb + CLEAR, b.r.base[Math.round(o.j)] + o.top);
      if (a.there) top = ya; else if (o.dig && !b.there) top = Math.min(top, a.r.base[Math.round(o.i)]); else for (let i = 0; i < a.n; i++) if (a.pin[i] === a.pin[i]) top = Math.min(top, Math.max(ya - 9, a.pin[i] + Math.max(0, Math.abs(i - o.i) - w * 0.5) * a.up));
      if (!a.there && !(o.dig && !b.there)) { const L = a.low ??= new Float64Array(a.n).fill(-1e9), B = a.r.base, up = top - B[Math.round(o.i)]; for (let i = 0; i < a.n; i++) { const d = Math.max(0, Math.abs(i - o.i) - w), e = up - d * a.up; if ((d === 0 || e > 0) && B[i] + e > L[i]) L[i] = B[i] + e; } }      // (counted from the land, which may itself be steep)
      const room = Math.max(top - CLEAR, b.r.base[Math.round(o.j)] - CLEAR - 2); if (b.there || b.r.base[Math.round(o.j)] <= room + 0.05) continue;
      const H = b.high ??= new Float64Array(b.n).fill(1e9), v0 = (a.r.hw + 2.5) / Math.max(0.35, o.sin) / ST; const B = b.r.base, dn = B[Math.round(o.j)] - room; for (let i = 0; i < b.n; i++) { const e = dn - Math.max(0, Math.abs(i - o.j) - v0) * b.up; if (e > 0 && B[i] - e < H[i]) H[i] = B[i] - e; }
    }
  }
  // kept: heights, decks, what is under the ground
  for (const a of A) {
    if (a.there || a.k >= own.length) continue; const r = a.r, n = a.n, y = a.y; for (let q = 0; q < 2; q++) { const o = y.slice(); for (let i = 1; i < n - 1; i++) if (a.pin[i] !== a.pin[i]) y[i] = (o[i - 1] + 2 * o[i] + o[i + 1]) / 4; }
    for (let i = 0; i < n; i++) y[i] = Math.max(SEA + 1.2, y[i]); r.y = y; r.br = new Uint8Array(n); for (let i = 0; i < n; i++) if (r.f[i] & 1 && !r.tn[i]) r.br[i] = 1; r.ra = null;
  }
  for (const o of over) { if (o.a.there || o.a.k >= own.length || o.b.r.tn[Math.floor(o.j)]) continue; const w = Math.ceil((o.b.r.hw + 4) / 0.75 / ST); for (let i = Math.max(0, Math.floor(o.i) - w + 1); i <= Math.min(o.a.n - 1, Math.floor(o.i) + w); i++) if (!o.a.r.tn[i]) o.a.r.br[i] = 1; }
  for (const E of knots) if (E.length === 2 && !E.some(([a]) => a.r.loop)) {      // two ends that go on into one another look the same way, also from square to square
    const [[a, i], [b, j]] = E, p = i ? i - 1 : 1, q = j ? j - 1 : 1, t = Math.atan2(b.r.x[q] - a.r.x[p], b.r.z[q] - a.r.z[p]); if (Math.abs(wrapA(Math.atan2(a.r.x[i] - a.r.x[p], a.r.z[i] - a.r.z[p]) - Math.atan2(b.r.x[q] - b.r.x[j], b.r.z[q] - b.r.z[j]))) > 1) continue; for (const [c, k, u] of [[a, i, i ? 0 : Math.PI], [b, j, j ? Math.PI : 0]]) if (!c.there && c.k < own.length) c.r.th[k] = wrapA(t + u); }
  // how far in from its mouth each point of a tunnel lies
  for (const r of own) if (r.bore) { const n = r.x.length, d = r.deep = new Float32Array(n); for (const [i, j] of r.bore) for (let k = i; k <= j; k++) d[k] = Math.min(i > 0 ? (k - i + 0.5) * ST : 1e3, j < n - 1 ? (j - k + 0.5) * ST : 1e3); }
}
