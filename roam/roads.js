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
// how stiff a road is next to the others (what is important stays near the land, what crosses it goes over it), over how many points of 8 m it evens the land
// out, and how steep it may be made
const MASS = { motorway: 10, trunk: 8, primary: 5, secondary: 3.5, tertiary: 2.5, minor: 1, service: 0.4 };
const SPAN = { motorway: 18, trunk: 16, primary: 14, secondary: 12, tertiary: 10, minor: 7, service: 5.5 };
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

// The heights y at which all those springs are at rest: solved outright (no creeping towards it), a few times, since some springs only pull at times.
// Points are taken out one after the other, always the one with the fewest neighbours, so that hardly anything has to be kept of each
function* settle(N, ES, EI, EC, EK, ET, EU, what, y) {
  const M = EK.length, adj = new Array(N), mark = new Int32Array(N).fill(-1), at = new Int32Array(N).fill(-1); let tag = 0;
  for (let e = 0; e < M; e++) { if (e % 6000 === 5999) yield 'order'; for (let i = ES[e]; i < ES[e + 1]; i++) { const L = adj[EI[i]] ??= []; for (let j = ES[e]; j < ES[e + 1]; j++) if (j !== i) L.push(EI[j]); } } yield 'order';
  const deg = new Int32Array(N), pile = []; let n = 0, work = 0; for (let q = 0; q < N; q++) { if (q % 5000 === 4999) yield 'order'; const L = adj[q]; if (!L) continue; n++; tag++; mark[q] = tag; let c = 0; for (const v of L) if (mark[v] !== tag) { mark[v] = tag; L[c++] = v; } L.length = c; deg[q] = c; (pile[c] ??= []).push(q); } yield 'order';
  const seq = new Int32Array(n), so = new Int32Array(n + 1), uo = new Int32Array(n + 1), SI = []; let lo = 0;
  for (let k = 0; k < n;) {
    while (!pile[lo]?.length) lo++; const p = pile[lo].pop(); if (at[p] >= 0 || deg[p] !== lo) continue; const L = adj[p], d = L.length; at[p] = k; seq[k] = p; for (const v of L) SI.push(v); so[k + 1] = SI.length; uo[k + 1] = uo[k] + d * d; k++;
    for (const u of L) { const Q = adj[u]; tag++; mark[u] = tag; let c = 0; for (const v of Q) if (v !== p) { mark[v] = tag; Q[c++] = v; } Q.length = c; for (const v of L) if (mark[v] !== tag) Q.push(v); if (Q.length !== deg[u]) { deg[u] = Q.length; (pile[Q.length] ??= []).push(u); if (Q.length < lo) lo = Q.length; } } adj[p] = null; if ((work += 12 + d * d * 2) > 40000) { work = 0; yield 'order'; }
  }
  const first = new Int32Array(n).fill(-1), more = new Int32Array(M), kid = new Int32Array(n).fill(-1), sib = new Int32Array(n).fill(-1);
  yield 'order'; for (let e = 0; e < M; e++) { let k = n; for (let i = ES[e]; i < ES[e + 1]; i++) k = Math.min(k, at[EI[i]]); more[e] = first[k]; first[k] = e; }
  for (let k = n - 1; k >= 0; k--) { let m = n; for (let i = so[k]; i < so[k + 1]; i++) m = Math.min(m, at[SI[i]]); if (m < n) { sib[k] = kid[m]; kid[m] = k; } }
  const si = Int32Array.from(SI), U = new Float64Array(uo[n]), l = new Float64Array(si.length), D = new Float64Array(n), g = new Float64Array(N), on = new Float64Array(M), pos = new Int32Array(N), ev = new Float64Array(M), ed = new Float64Array(M);  let F = new Float64Array(400);
  for (let it = 0; it < 16; it++) {
    g.fill(0); let turned = 0; for (let e = 0; e < M; e++) { let v = -ET[e]; for (let i = ES[e]; i < ES[e + 1]; i++) v += EC[i] * y[EI[i]]; const w = what[e]; let s = 1; if (w === 1) s = v < 0 ? 1 : 0; else if (w === 2) { const u = v + EU[e]; s = v > 0 ? 1 : u < 0 ? -1 : 0; if (s < 0) v = u; } if (on[e] !== s) turned++; on[e] = s; if (s) for (let i = ES[e]; i < ES[e + 1]; i++) g[EI[i]] -= EK[e] * EC[i] * v; }
    if (it && turned === 0) break; yield 'pull';
    for (let k = 0; k < n; k++) {
      const p = seq[k], a = so[k], d = so[k + 1] - a, w = d + 1; if (F.length < w * w) F = new Float64Array(w * w * 2); F.fill(0, 0, w * w); pos[p] = 0; for (let i = 0; i < d; i++) pos[si[a + i]] = i + 1;
      for (let e = first[k]; e >= 0; e = more[e]) if (on[e]) for (let i = ES[e]; i < ES[e + 1]; i++) { const c = EK[e] * EC[i], r = pos[EI[i]] * w; for (let j = ES[e]; j < ES[e + 1]; j++) F[r + pos[EI[j]]] += c * EC[j]; }
      for (let c = kid[k]; c >= 0; c = sib[c]) { const b = so[c], m = so[c + 1] - b, o = uo[c]; for (let i = 0; i < m; i++) { const r = pos[si[b + i]] * w; for (let j = 0; j < m; j++) F[r + pos[si[b + j]]] += U[o + i * m + j]; } }
      const f = F[0], o = uo[k]; D[k] = f; for (let i = 0; i < d; i++) { const q = l[a + i] = F[(i + 1) * w] / f; for (let j = 0; j < d; j++) U[o + i * d + j] = F[(i + 1) * w + j + 1] - q * F[j + 1]; } if ((work += 25 + 3 * d * d) > 90000) { work = 0; yield 'solve'; }
    }
    for (let k = 0; k < n; k++) { const v = g[seq[k]]; for (let i = so[k]; i < so[k + 1]; i++) g[si[i]] -= l[i] * v; } for (let k = n - 1; k >= 0; k--) { let v = g[seq[k]] / D[k]; for (let i = so[k]; i < so[k + 1]; i++) v -= l[i] * g[si[i]]; g[seq[k]] = v; }
    yield 'solve';      // (as far that way as it goes down)
    let t = 1; if (it) { for (let e = 0; e < M; e++) { let v = -ET[e], u = 0; for (let i = ES[e]; i < ES[e + 1]; i++) { v += EC[i] * y[EI[i]]; u += EC[i] * g[EI[i]]; } ev[e] = v; ed[e] = u; } const rise = (t) => { let s = 0; for (let e = 0; e < M; e++) { let v = ev[e] + t * ed[e]; const w = what[e]; if (w === 1) { if (v >= 0) continue; } else if (w === 2 && v <= 0) { v += EU[e]; if (v >= 0) continue; } s += EK[e] * v * ed[e]; } return s; }; let a = 0, b = 1; if (rise(1) > 0) { for (let q = 0; q < 9; q++) { t = (a + b) / 2; if (rise(t) > 0) b = t; else a = t; } t = (a + b) / 2; } }
    for (let k = 0; k < n; k++) y[seq[k]] += t * g[seq[k]]; yield 'solve';
  }
}

// own: the roads of the square that is being made; around: [road, is it there already] of the squares next to it, as far as they are near
export function* level(rt, own, around) {
  const A = [], G = new Map(); let work = 0;
  for (const [r, there] of [...own.map((r) => [r, false]), ...around]) {
    if (!r.base) ask(rt, r); const n = r.x.length, a = { r, n, there, k: A.length, o: 0, up: (r.ramp ? 0.065 : CLIMB[r.cls] ?? 0.08) * ST, tie: [], rank: r.ramp ? 1.5 + (RANK[r.cls] ?? 0) * 0.05 : RANK[r.cls] ?? 0 }; A.push(a);
    for (let i = 0; i < n; i++) put(G, cellOf(r.x[i], r.z[i], 12), [a, i]); if (++work % 25 === 0) yield 'ask';
  }
  const near = function* (x, z) { const i0 = Math.floor(x / 12), j0 = Math.floor(z / 12); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const q of G.get((i0 + i) * 100003 + j0 + j) || []) yield q; };
  // where a road ends on another one it takes that one's height there; where ends meet, they agree on one
  const knots = [], knotAt = new Map(), seen = new Set();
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
    if (++work % 400 === 0) yield 'lie'; if (R.tn[i]) continue; let bb = null, bf = 0, br = a.rank, e = i === 0 || i === a.n - 1; const x = R.x[i], z = R.z[i];
    for (const [b, j] of near(x, z)) { if (b === a || j >= b.n - 1 || b.rank < br || (b.rank === br && (bb || !(b.there || b.k < a.k))) || b.r.l[j] !== R.l[i] || b.r.tn[j]) continue; const Q = b.r, ux = Q.x[j + 1] - Q.x[j], uz = Q.z[j + 1] - Q.z[j], t = ((x - Q.x[j]) * ux + (z - Q.z[j]) * uz) / (ux * ux + uz * uz || 1); if (t < 0 || t > 1 || Math.hypot(Q.x[j] + ux * t - x, Q.z[j] + uz * t - z) > Q.hw - 0.4) continue; bb = b; bf = j + t; br = b.rank; }
    if (!bb) continue; const E = e && knotAt.get(a.k * 4096 + i); if (E) { if (!E.some((q) => q[0] === bb) && (!E.on || E.on[0].rank < bb.rank)) E.on = [bb, bf]; } else if (!e || !a.tie.some((q) => q[0] === i)) a.tie.push([i, bb, bf]);
  } }
  // roads that cross: on the level, or one above the other if the map says so (dig: the upper one is an ordinary street, so the lower one lies in a cutting)
  // (they meet right there: then they do not pass over one another. If one only lies on the edge of the other there, it does, and is not as high as that)
  const joined = (a, i, b, j) => { for (const [p, u, q, v] of [[a, i, b, j], [b, j, a, i]]) { for (const [e, c, f, m] of p.tie) if (m && c === q && Math.abs(e - u) < 5 && Math.abs(f - v) < 5) return true; for (const e of [0, p.n - 1]) if (Math.abs(e - u) < 5 && knotAt.get(p.k * 4096 + e)?.some(([c, w]) => c === q && Math.abs(w - v) < 5)) return true; } for (const [p, u, q, v] of [[a, i, b, j], [b, j, a, i]]) if (p.tie.some((t) => t[1] === q)) p.tie = p.tie.filter(([e, c, f]) => !(c === q && Math.abs(e - u) < 5 && Math.abs(f - v) < 5)); return false; };
  const over = []; for (const a of A) for (let i = 0; i < a.n - 1; i++) {
    if (++work % 500 === 0) yield 'cross'; const R = a.r, x0 = R.x[i], z0 = R.z[i], rx = R.x[i + 1] - x0, rz = R.z[i + 1] - z0;
    for (const [b, j] of near(x0 + rx / 2, z0 + rz / 2)) {
      if (b.k <= a.k || j >= b.n - 1 || (a.there && b.there)) continue; const Q = b.r, qx = Q.x[j + 1] - Q.x[j], qz = Q.z[j + 1] - Q.z[j], D = rx * qz - rz * qx; if (Math.abs(D) < 1e-6) continue;
      const t = ((Q.x[j] - x0) * qz - (Q.z[j] - z0) * qx) / D, u = ((Q.x[j] - x0) * rz - (Q.z[j] - z0) * rx) / D; if (t < 0 || t >= 1 || u < 0 || u >= 1) continue;
      const lv = (r, k) => (Math.abs(r.l[k]) > Math.abs(r.l[k + 1]) ? r.l[k] : r.l[k + 1]), la = lv(R, i), lb = lv(Q, j), sin = Math.abs(D) / (Math.hypot(rx, rz) * Math.hypot(qx, qz) || 1);
      if (la !== lb && !joined(a, i, b, j)) { const o = la > lb ? { a, i: i + t, b, j: j + u, sin } : { a: b, i: j + u, b: a, j: i + t, sin }; o.dig = Math.max(la, lb) <= 0; over.push(o); continue; }
      if (R.tn[i] || Q.tn[j]) continue;
      const lead = a.there || (!b.there && a.rank >= b.rank), [L, lf, M, mf] = lead ? [a, i + t, b, j] : [b, j + u, a, i]; if (M.there) continue;
      for (const e of [mf, mf + 1]) { const E = knotAt.get(M.k * 4096 + e); if (E) { if (!E.on || E.on[0].rank < L.rank) E.on = [L, lf]; } else if (!(e === 0 || e === M.n - 1) || !M.tie.some((q) => q[0] === e)) M.tie.push([e, L, lf]); }      // (an end that has been seen to above stays as it is; one that meets others there takes them along)
    }
  }
  for (const a of A) if (a.tie.length > 1) a.tie.sort((p, q) => (p[3] || 0) - (q[3] || 0) || p[1].rank - q[1].rank);      // of several the most important one has the last word
  // All of them at once. Each road is a springy batten: it wants to lie on the land, does not like to bend, and is as stiff as it is important. Where roads
  // meet they are one point; where one passes over another there have to be CLEAR metres between them, and both give way for that, the lesser one more. So
  // slip roads take along what they hang on, and nothing gets a cliff because something else is held fast close by
  let N = 0; for (const a of A) { a.o = N; N += a.n; }
  const Y = new Float64Array(N), B = new Float64Array(N), K = new Float64Array(N), S = new Float64Array(N), T = new Float64Array(N), U = new Float64Array(N), held = new Uint8Array(N), up = new Float64Array(N), m1 = new Int32Array(N).fill(-1), m2 = new Int32Array(N).fill(-1), mt = new Float64Array(N);
  for (const a of A) {
    const { o, n } = a, R = a.r, W = R.ramp ? 1.2 : MASS[R.cls] ?? 1, L = R.ramp ? 9 : SPAN[R.cls] ?? 7;
    for (let i = 0; i < n; i++) { const q = o + i, b = R.base[i]; B[q] = b; Y[q] = a.there ? R.y[i] : b; held[q] = a.there ? 1 : 0; K[q] = W * (R.f[i] & 1 || R.tn[i] ? 0.003 : 1); S[q] = W * L ** 4 / 4; up[q] = Math.max(a.up, i < n - 1 ? Math.abs(R.base[i + 1] - b) + 0.08 : 0); }
    if (R.bore && !a.there) for (const [i, j, p, q] of R.bore) { if (i === 0) { Y[o] = p; held[o] = 1; } if (j === n - 1) { Y[o + n - 1] = q; held[o + n - 1] = 1; } }      // a tunnel that goes on into the next square
  }
  const link = (q, b, f) => { if (held[q]) return; const i = Math.min(b.n - 2, Math.max(0, Math.floor(f))), t = f - i; m1[q] = b.o + i; m2[q] = b.o + i + 1; mt[q] = t; if (t < 1e-6) m2[q] = m1[q]; else if (t > 1 - 1e-6) m1[q] = m2[q]; };
  for (const E of knots) { let h = E[0]; for (const q of E) if (held[q[0].o + q[1]] > held[h[0].o + h[1]] || (held[q[0].o + q[1]] === held[h[0].o + h[1]] && q[0].rank > h[0].rank)) h = q; const H = h[0].o + h[1]; for (const [a, i] of E) { const q = a.o + i; if (q !== H && !held[q]) { m1[q] = m2[q] = H; mt[q] = 0; } } if (E.on) link(H, ...E.on); }
  for (const a of A) if (!a.there) for (const [i, b, f] of a.tie) link(a.o + i, b, f);
  // (in an order in which what is followed comes before what follows; where two follow one another, one of them does not)
  const order = [], mark = new Uint8Array(N), visit = (q) => { if (mark[q]) return mark[q] === 2; mark[q] = 1; if (m1[q] >= 0) { if (!visit(m1[q]) || !visit(m2[q])) m1[q] = -1; else order.push(q); } mark[q] = 2; return true; };
  for (let q = 0; q < N; q++) if (m1[q] >= 0) visit(q);
  // where one road goes straight on as another (at the edge of a square, where the number of lanes changes) it bends no more than elsewhere
  const bends = []; for (const E of knots) for (let u = 0; u < E.length; u++) for (let v = u + 1; v < E.length; v++) { const [a, i] = E[u], [b, j] = E[v], p = i ? i - 1 : 1, q = j ? j - 1 : 1, P = a.r, Q = b.r; if (a.there && b.there) continue; if (Math.abs(wrapA(Math.atan2(P.x[i] - P.x[p], P.z[i] - P.z[p]) - Math.atan2(Q.x[q] - Q.x[j], Q.z[q] - Q.z[j]))) < 0.4) bends.push([a.o + p, a.o + i, b.o + q, Math.min(S[a.o + i], S[b.o + j])]); }
  // What pulls on them, as springs k on sums of heights: only ever so many points each (E: from where in EI and EC, how many; what: 0 always, 1 only when
  // less than it should be, 2 only when more than it may be, in either direction)
  const ES = [0], EI = [], EC = [], EK = [], ET = [], EU = [], what = [], got = new Map(), add = (k, want, w, ...L) => {
    got.clear(); const go = (q, c) => { if (m1[q] < 0) { got.set(q, (got.get(q) || 0) + c); return; } if (mt[q] < 1) go(m1[q], c * (1 - mt[q])); if (mt[q] > 0) go(m2[q], c * mt[q]); }; for (let i = 0; i < L.length; i += 2) go(L[i], L[i + 1]);
    let c = 0; const u = want; for (const [q, v] of got) if (Math.abs(v) > 1e-9) { if (held[q]) want -= v * Y[q]; else { EI.push(q); EC.push(v); c++; } } if (!c) return; ES.push(EI.length); EK.push(k); ET.push(want); EU.push(2 * u); what.push(w);
  };
  const soft = (r) => (r.ramp ? 1.2 * 9 : (MASS[r.cls] ?? 1) * (SPAN[r.cls] ?? 7));
  for (const { a, i, b, j, dig } of over) {
    if (b.r.tn[Math.floor(j)] || (a.there && b.there)) continue; const ia = Math.floor(i), jb = Math.floor(j), pa = a.o + ia, pb = b.o + jb, t = i - ia, u = j - jb;
    // the lower one is the last to move, unless the map says that it is the one that ducks under
    for (const [r, f, w] of dig ? [[a, i, 6], [b, j, 0.15]] : [[b, j, 3]]) { const M = r.m ??= new Float64Array(r.n).fill(1), L = r.r.ramp ? 9 : SPAN[r.r.cls] ?? 7; for (let q = Math.max(0, Math.round(f - L)); q <= Math.min(r.n - 1, f + L); q++) M[q] = w < 1 ? Math.min(M[q], w) : M[q] < 1 ? M[q] : Math.max(M[q], w); }
    add(300 * Math.min(a.there ? 1e9 : soft(a.r), b.there ? 1e9 : soft(b.r)), CLEAR + 0.05, 1, pa, 1 - t, pa + 1, t, pb, u - 1, pb + 1, -u);
  }
  for (const a of A) { if (a.there) continue; const { o, n, r } = a, kg = 3 * (r.ramp ? 1.2 * 81 : (MASS[r.cls] ?? 1) * (SPAN[r.cls] ?? 7) ** 2); if (++work % 30 === 0) yield 'springs';
    for (let q = o; q < o + n; q++) { add(K[q] * (a.m ? a.m[q - o] : 1), B[q], 0, q, 1); if (q < o + n - 1) add(kg, up[q], 2, q, -1, q + 1, 1); if (q > o && q < o + n - 1) add(S[q], 0, 0, q - 1, 1, q, -2, q + 1, 1); } }
  for (const [a, b, c, k] of bends) add(k, 0, 0, a, 1, b, -2, c, 1);
  yield* settle(N, ES, EI, EC, EK, ET, EU, what, Y); for (const q of order) Y[q] = Y[m1[q]] * (1 - mt[q]) + Y[m2[q]] * mt[q];
  // kept: heights, decks, what is under the ground
  for (const a of A) {
    if (a.there || a.k >= own.length) continue; const r = a.r, n = a.n, y = Y.slice(a.o, a.o + n);
    for (let i = 0; i < n; i++) y[i] = Math.max(SEA + 1.2, y[i]); r.y = y; r.br = new Uint8Array(n); for (let i = 0; i < n; i++) if (r.f[i] & 1 && !r.tn[i]) r.br[i] = 1; r.ra = null;
  }
  for (const o of over) { if (o.a.there || o.a.k >= own.length || o.b.r.tn[Math.floor(o.j)]) continue; const w = Math.ceil((o.b.r.hw + 4) / 0.75 / ST); for (let i = Math.max(0, Math.floor(o.i) - w + 1); i <= Math.min(o.a.n - 1, Math.floor(o.i) + w); i++) if (!o.a.r.tn[i]) o.a.r.br[i] = 1; }
  for (const E of knots) if (E.length === 2 && !E.some(([a]) => a.r.loop)) {      // two ends that go on into one another look the same way, also from square to square
    const [[a, i], [b, j]] = E, p = i ? i - 1 : 1, q = j ? j - 1 : 1, t = Math.atan2(b.r.x[q] - a.r.x[p], b.r.z[q] - a.r.z[p]); if (Math.abs(wrapA(Math.atan2(a.r.x[i] - a.r.x[p], a.r.z[i] - a.r.z[p]) - Math.atan2(b.r.x[q] - b.r.x[j], b.r.z[q] - b.r.z[j]))) > 1) continue; for (const [c, k, u] of [[a, i, i ? 0 : Math.PI], [b, j, j ? Math.PI : 0]]) if (!c.there && c.k < own.length) c.r.th[k] = wrapA(t + u); }
  // how far in from its mouth each point of a tunnel lies
  for (const r of own) if (r.bore) { const n = r.x.length, d = r.deep = new Float32Array(n); for (const [i, j] of r.bore) for (let k = i; k <= j; k++) d[k] = Math.min(i > 0 ? (k - i + 0.5) * ST : 1e3, j < n - 1 ? (j - k + 0.5) * ST : 1e3); }
}
