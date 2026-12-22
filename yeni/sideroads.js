// The other roads around a route (route.js): the motorway one leaves, the ramps of an interchange, roads passing over and
// under. They come from the same map tiles, are laid at heights that fit the player's road, and are scenery: one cannot turn into them.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { resample } from './route-data.js';
import { SEA } from './scenic.js';

const ST = 8, CLEAR = 6.5;                    // metres between points; from one road surface to the one above it
const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a)), merge = (l) => (l.length ? mergeGeometries(l) : null);
const smoothL = (A, r, fix = true) => { const n = A.length, B = new Float64Array(n); for (let i = 0; i < n; i++) { let s = 0, w = 0; const q = fix ? Math.min(r, i, n - 1 - i) : r; for (let k = -q; k <= q; k++) { const j = Math.min(n - 1, Math.max(0, i + k)), e = q + 1 - Math.abs(k); s += A[j] * e; w += e; } B[i] = s / w; } return B; };
const HW = (p) => (p.ramp ? 3.6 : p.cls === 'motorway' ? (p.one ? 6.6 : 12) : p.cls === 'trunk' ? (p.one ? 5 : 7.6) : p.cls === 'primary' ? (p.one ? 4.4 : 5) : p.one ? 3.4 : 4.1);

// ---------------------------------------------------------------- lines: joined, trimmed to what matters, crossings found
export function layLines(rt, raw) {
  const S = [], own = rt.own = new Map(), far = new Map();
  for (let s = 0; s <= rt.len; s += ST) { const p = rt.pos(s), t = rt.heading(s), q = { s, x: p[0], z: p[1], sn: Math.sin(t), cs: Math.cos(t) }, k = Math.floor(p[0] / 48) * 100003 + Math.floor(p[1] / 48), c = own.get(k); if (c) c.push(q); else own.set(k, [q]); if (s % 40 === 0) { const e = Math.floor(p[0] / 240) * 100003 + Math.floor(p[1] / 240), f = far.get(e); if (f) f.push(q); else far.set(e, [q]); } }
  const look = (G, cell, r, x, z) => { const cx = Math.floor(x / cell), cz = Math.floor(z / cell); let b = 1e18, o = null; for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) for (const q of G.get((cx + i) * 100003 + cz + j) || []) { const d = (q.x - x) ** 2 + (q.z - z) ** 2; if (d < b) { b = d; o = q; } } return o; };
  rt.ownAt = (x, z) => look(own, 48, 1, x, z);
  for (const r of raw) { const P = r.line.map((l) => rt.toWorld(l)); if (P.length < 2) continue; if (!r.ramp && r.cls !== 'motorway' && !P.some((p, i) => { const q = P[Math.max(0, i - 1)]; for (let k = 0; k < 1; k += 0.25) { const o = look(far, 240, 1, p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k); if (o && (o.x - p[0] - (q[0] - p[0]) * k) ** 2 + (o.z - p[1] - (q[1] - p[1]) * k) ** 2 < (r.cls === 'trunk' || r.cls === 'primary' ? 160000 : 48400)) return true; } return false; })) continue; S.push({ ...r, P }); }
  // pieces that continue one another become one road
  const G = new Map(), key = (p, i = 0, j = 0) => (Math.round(p[0] / 4) + i) * 1000003 + Math.round(p[1] / 4) + j;
  S.forEach((s, n) => { for (const e of [0, 1]) { const k = key(e ? s.P[s.P.length - 1] : s.P[0]); (G.get(k) || G.set(k, []).get(k)).push([n, e]); } });
  const ends = (p) => { const o = []; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const [n, e] of G.get(key(p, i, j)) || []) { const q = e ? S[n].P[S[n].P.length - 1] : S[n].P[0]; if (Math.hypot(q[0] - p[0], q[1] - p[1]) < 4) o.push([n, e]); } return o; };
  const used = new Uint8Array(S.length), out = [], same = (a, b) => a.cls === b.cls && !!a.ramp === !!b.ramp && !!a.one === !!b.one;
  S.forEach((s, n) => {
    if (used[n]) return; used[n] = 1; let L = s.P.map((p) => [p[0], p[1], s.br ? 1 : 0, s.tun ? 1 : 0]);
    for (const side of [1, 0]) for (;;) {
      const p = side ? L[L.length - 1] : L[0], q = side ? L[L.length - 2] : L[1], E = ends(p).filter(([m]) => !used[m]); if (E.length !== 1) break; const [m, e] = E[0]; if (!same(S[m], s) || (s.one && e === side)) break;
      const T = S[m].P.map((v) => [v[0], v[1], S[m].br ? 1 : 0, S[m].tun ? 1 : 0]); if (e) T.reverse(); if (Math.abs(wrapA(Math.atan2(T[1][0] - T[0][0], T[1][1] - T[0][1]) - Math.atan2(p[0] - q[0], p[1] - q[1]))) > 1.1) break;
      used[m] = 1; for (const k of [2, 3]) p[k] |= T[0][k]; if (side) L.push(...T.slice(1)); else L = [...T.slice(1).reverse(), ...L];
    }
    out.push({ cls: s.cls, ramp: !!s.ramp, one: !!s.one, L });
  });
  // even spacing, softened corners; then only the parts that are near the route and not the route itself
  const roads = [];
  for (const r of out) {
    const Q = resample(r.L.map((p) => [p[0], p[1]]), ST); if (Q.length < 5) continue; const X = smoothL(Q.map((p) => p[0]), 3), Z = smoothL(Q.map((p) => p[1]), 3), n = X.length, hw = HW(r), keep = new Uint8Array(n), O = new Array(n), par = new Uint8Array(n); let touch = false;
    const F = new Uint8Array(n); { let j = 0; for (let i = 0; i < n; i++) { let b = 1e18; for (let k = Math.max(0, j - 2); k < Math.min(r.L.length - 1, j + 12); k++) { const a = r.L[k], c = r.L[k + 1], ux = c[0] - a[0], uz = c[1] - a[1], t = Math.min(1, Math.max(0, ((Q[i][0] - a[0]) * ux + (Q[i][1] - a[1]) * uz) / (ux * ux + uz * uz + 1e-6))), d = (a[0] + ux * t - Q[i][0]) ** 2 + (a[1] + uz * t - Q[i][1]) ** 2; if (d < b) { b = d; j = k; } } F[i] = (r.L[j][2] && r.L[j + 1][2] ? 1 : 0) | (r.L[j][3] && r.L[j + 1][3] ? 2 : 0); } }
    for (let i = 0; i < n; i++) {
      const o = look(own, 48, 1, X[i], Z[i]), f = o || look(far, 240, 2, X[i], Z[i]), d = f ? Math.hypot(f.x - X[i], f.z - Z[i]) : 1e9; if (d > 470 || F[i] & 2) continue; O[i] = o; keep[i] = 1; if (d < (r.cls === 'trunk' || r.cls === 'primary' ? 330 : 90)) touch = true;
      if (o) { const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), l = Math.hypot(X[b] - X[a], Z[b] - Z[a]) || 1, sin = Math.abs((X[b] - X[a]) * o.cs - (Z[b] - Z[a]) * o.sn) / l, lat = Math.abs((X[i] - o.x) * o.cs - (Z[i] - o.z) * o.sn), mw = rt.lay(rt.motw, o.s), h = 4.5 + 3.4 * rt.lay(rt.wide, o.s) + 6.7 * mw;
        const lim = !r.ramp && r.cls === 'motorway' && mw > 0.4 ? 52 : !r.ramp && r.cls === 'trunk' && rt.lay(rt.wide, o.s) > 0.4 ? 36 : h + hw * 0.7; if (sin < 0.42 && lat < lim) { keep[i] = 0; par[i] = 1; } }
    }
    if (!r.ramp && r.cls !== 'motorway' && !touch) continue;
    for (let i = 0; i < n;) { if (!keep[i]) { i++; continue; } let j = i; while (j < n && keep[j]) j++; if (j - i > (r.ramp ? 5 : 8)) roads.push({ cls: r.cls, ramp: r.ramp, one: r.one, hw, x: X.slice(i, j), z: Z.slice(i, j), f: F.slice(i, j), O: O.slice(i, j), a0: i > 0 && par[i - 1] ? 1 : 0, a1: j < n && par[j] ? 1 : 0 }); i = j; }
  }
  // where they meet the player's road
  const inR = (s) => rt.spans.some((q) => q.ramp && s > q.s0 - 10 && s < q.s1 + 10);
  for (const r of roads) { r.meet = []; const lat = (i) => { const o = r.O[i]; return o ? (r.x[i] - o.x) * o.cs - (r.z[i] - o.z) * o.sn : null; };
    for (let i = 1; i < r.x.length; i++) { const a = lat(i - 1), b = lat(i); if (a === null || b === null || a * b > 0 || Math.abs(a) > 14 || Math.abs(b) > 14 || Math.abs(r.O[i].s - r.O[i - 1].s) > 40) continue; const o = r.O[i], l = Math.hypot(r.x[i] - r.x[i - 1], r.z[i] - r.z[i - 1]) || 1; let br = 0; for (let k = Math.max(0, i - 3); k <= Math.min(r.x.length - 1, i + 3); k++) br |= r.f[k] & 1; r.meet.push({ i, s: o.s, sin: Math.max(0.3, Math.abs(((r.x[i] - r.x[i - 1]) * o.cs - (r.z[i] - r.z[i - 1]) * o.sn) / l)), br, mw: r.cls === 'motorway' && !r.ramp, rampy: r.ramp || inR(o.s) }); } }
  return roads;
}
// over: the other road passes above the player's; under: below; level: a junction; free: his road is in a tunnel there
export function judge(rt, decks) {
  for (const r of rt.others) for (const m of r.meet) { const deck = decks.some(([a, b]) => m.s > a - 30 && m.s < b + 30); m.how = rt.inTunnel(m.s, 12) ? 'free' : m.br ? 'over' : deck ? 'under' : rt.lay(rt.motw, m.s) > 0.3 ? 'over' : m.mw ? 'under' : m.rampy ? 'over' : 'level';
    // no bridge on the map and hardly any way from the merge to here: they lie side by side, not above one another
    if (r.ramp && !m.br && !deck && ((r.a0 && m.i * ST < 110) || (r.a1 && (r.x.length - m.i) * ST < 110))) m.how = 'touch'; }
}

// ---------------------------------------------------------------- heights
export function layHeights(rt) {
  // nothing runs through a village street, a filling station or a rest area
  const R = []; for (const r of rt.others) { const n = r.x.length, ok = (i) => { const o = r.O[i]; if (!o) return true; const d = Math.hypot(r.x[i] - o.x, r.z[i] - o.z); if (d < 80 && rt.village(o.s) > 0.01) return false; const c = rt.sec(o.s, rt._ss ??= {}); return !((c.lot > 0.2 || c.p > 0.05) && d < Math.max(c.hl, c.hr) + 9); };
    for (let i = 0; i < n;) { if (!ok(i)) { i++; continue; } let j = i; while (j < n && ok(j)) j++; if (j - i > 5) R.push({ ...r, x: r.x.slice(i, j), z: r.z.slice(i, j), f: r.f.slice(i, j), O: r.O.slice(i, j), a0: i ? 0 : r.a0, a1: j < n ? 0 : r.a1, meet: r.meet.filter((m) => m.i > i && m.i < j).map((m) => ({ ...m, i: m.i - i })) }); i = j; } }
  rt.others = R; const G = new Map();
  R.forEach((r, id) => {
    const n = r.x.length; r.id = id; r.th = new Float64Array(n); for (let i = 0; i < n; i++) { const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1); r.th[i] = Math.atan2(r.x[b] - r.x[a], r.z[b] - r.z[a]); }
    const h = new Float64Array(n); let last = 5; for (let i = 0; i < n; i++) { const c = Math.cos(r.th[i]), s = Math.sin(r.th[i]); let v = 0, w = 0; for (const d of [-24, 0, 24]) { const q = rt.land.at(...rt.toMap(r.x[i] + c * d, r.z[i] - s * d)); if (q !== null) { v += q; w++; } } h[i] = last = w ? v / w : last; }
    r.base = smoothL(h, 7).map((v) => Math.max(3, v) + SEA); r.y = r.base.slice(); r.fix = new Float64Array(n).fill(NaN); r.br = new Uint8Array(n);
    const pin = (i, y, half) => { const k = Math.ceil(half / ST); for (let q = Math.max(0, i - k); q <= Math.min(n - 1, i + k); q++) r.fix[q] = y; };
    for (const m of r.meet) { const y = rt.elev(m.s), half = rt.half(m.s), sp = (half + 3) / m.sin; if (m.how === 'over') { pin(m.i, y + CLEAR + 0.2, sp + 4); const k = Math.ceil(sp / ST); for (let q = Math.max(0, m.i - k); q <= Math.min(n - 1, m.i + k); q++) r.br[q] = 1; } else if (m.how === 'under') pin(m.i, Math.max(SEA + 1.5, Math.min(r.base[m.i], y - CLEAR)), sp + 4); else if (m.how === 'touch') pin(m.i, y, half / m.sin); else if (m.how === 'level') { m.w = half; pin(m.i, y, half / m.sin + 5); } }
    for (const [e, i] of [[r.a0, 0], [r.a1, n - 1]]) if (e && r.O[i]) for (let k = 0; k < Math.min(5, n); k++) { const j = i ? i - k : k, o = r.O[j]; if (o) r.fix[j] = rt.elev(o.s); }
    for (let i = 0; i < n; i++) { if (r.f[i] & 1) r.br[i] = 1; const k = Math.floor(r.x[i] / 24) * 100003 + Math.floor(r.z[i] / 24); (G.get(k) || G.set(k, []).get(k)).push([r, i]); }
  });
  // where they meet each other: ends that touch share a height, a bridge clears what is beneath it
  const join = [], cross = [], done = new Set();
  for (const r of R) for (let i = 0; i < r.x.length; i++) {
    const end = i === 0 || i === r.x.length - 1, cx = Math.floor(r.x[i] / 24), cz = Math.floor(r.z[i] / 24); let b = 14, hit = null;
    for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) for (const [q, j] of G.get((cx + u) * 100003 + cz + v) || []) { if (q.id === r.id) continue; const d = Math.hypot(q.x[j] - r.x[i], q.z[j] - r.z[i]);
      if (end && d < b) { b = d; hit = [q, j]; } if (!end && r.id < q.id && d < 6 && j > 1 && j < q.x.length - 2 && i > 1 && i < r.x.length - 2 && Math.abs(Math.sin(r.th[i] - q.th[j])) > 0.3 ) { const k = (r.id * 65536 + q.id) * 512, m = Math.floor(i / 5) % 511; if (!done.has(k + m) && !done.has(k + m - 1)) cross.push({ r, q, i, j }); done.add(k + m); } }
    if (hit) join.push([r, i, hit[0], hit[1]]);
  }
  const near = (r, i) => { for (let k = Math.max(0, i - 4); k <= Math.min(r.x.length - 1, i + 4); k++) if (r.f[k] & 1) return 1; return 0; };
  for (const c of cross) { const a = near(c.r, c.i), b = near(c.q, c.j); c.up = a > b ? 1 : b > a ? -1 : c.r.cls === 'motorway' || c.q.cls === 'motorway' ? (c.r.ramp && !c.q.ramp ? 1 : -1) : 0; }
  for (const r of R) r.busy = r.meet.length || r.a0 || r.a1; for (const [r, , q] of join) r.busy = q.busy = r.busy || q.busy; for (const c of cross) if (c.up) c.r.busy = c.q.busy = 1;
  // No road leaves the land by more than an embankment or a bridge does, however its neighbours push; next to a fixed height it may still ramp up or down to it
  for (const r of R) { const n = r.y.length, g = 0.12 * ST, lo = r.lo = r.base.map((v, i) => Math.min(v - 8, r.fix[i] === r.fix[i] ? r.fix[i] : v)), hi = r.hi = r.base.map((v, i) => Math.max(v + 9, r.fix[i] === r.fix[i] ? r.fix[i] : v)); for (let i = 1; i < n; i++) { lo[i] = Math.min(lo[i], lo[i - 1] + g); hi[i] = Math.max(hi[i], hi[i - 1] - g); } for (let i = n - 2; i >= 0; i--) { lo[i] = Math.min(lo[i], lo[i + 1] + g); hi[i] = Math.max(hi[i], hi[i + 1] - g); } }
  for (let it = 0; it < 110; it++) {
    for (const r of R) { if (it > 24 && !r.busy) continue; const y = r.y, n = y.length; for (let q = 0; q < 2; q++) for (let i = q; i < n; i += 2) { if (r.fix[i] === r.fix[i]) { y[i] = r.fix[i]; continue; } const m = i === 0 ? y[1] : i === n - 1 ? y[n - 2] : (y[i - 1] + y[i + 1]) / 2; y[i] = Math.min(r.hi[i], Math.max(r.lo[i], m + (r.base[i] - m) * 0.02)); } }
    for (const [r, i, q, j] of join) { const a = r.fix[i] === r.fix[i], b = q.fix[j] === q.fix[j], v = a ? r.y[i] : b ? q.y[j] : (r.y[i] + q.y[j] * 2) / 3; if (!a) r.y[i] = v; if (!b) q.y[j] += (v - q.y[j]) * 0.5; }
    for (const c of cross) if (c.up) { const [A, i, B, j] = c.up > 0 ? [c.r, c.i, c.q, c.j] : [c.q, c.j, c.r, c.i], e = CLEAR - (A.y[i] - B.y[j]); if (e > 0) { const af = A.fix[i] === A.fix[i], bf = B.fix[j] === B.fix[j]; for (let k = -2; k <= 2; k++) { if (!af && A.y[i + k] !== undefined) A.y[i + k] += e * (bf ? 1 : 0.6); if (!bf && B.y[j + k] !== undefined) B.y[j + k] -= e * (af ? 1 : 0.4); } } }
  }
  for (const c of cross) if (c.up) { const [A, i, B] = c.up > 0 ? [c.r, c.i, c.q] : [c.q, c.j, c.r], k = Math.ceil((B.hw + 4) / 0.6 / ST); for (let q = Math.max(0, i - k); q <= Math.min(A.x.length - 1, i + k); q++) A.br[q] = 1; }
  for (const r of R) for (let i = 0; i < r.y.length; i++) r.y[i] = Math.min(r.hi[i], Math.max(r.lo[i], r.y[i]));
  for (const r of R) { const y = smoothL(r.y, 2); r.y = y.map((v, i) => Math.max(SEA + 1.2, v)); }
  // what cannot be reached at a grade a street could have is left out: with it the whole bridge it belongs to, and ends left hanging in the air
  const K = []; for (const r of R) {
    const n = r.y.length, cut = new Uint8Array(n); let any = false; for (let i = 1; i < n; i++) if (!(Math.abs(r.y[i] - r.y[i - 1]) < 0.17 * ST)) { cut[i] = cut[i - 1] = 1; any = true; }
    if (any) { for (let i = 1; i < n; i++) if (cut[i - 1] && r.br[i]) cut[i] = 1; for (let i = n - 2; i >= 0; i--) if (cut[i + 1] && r.br[i]) cut[i] = 1; const air = (i) => Math.abs(r.y[i] - r.base[i]) > 2.2; for (let i = 1; i < n; i++) if (cut[i - 1] && air(i)) cut[i] = 1; for (let i = n - 2; i >= 0; i--) if (cut[i + 1] && air(i)) cut[i] = 1; }
    for (let i = 0; i < n;) { if (cut[i]) { i++; continue; } let j = i; while (j < n && !cut[j]) j++; if (j - i > 5 || !any) K.push(any ? { ...r, x: r.x.slice(i, j), z: r.z.slice(i, j), f: r.f.slice(i, j), O: r.O.slice(i, j), th: r.th.slice(i, j), y: r.y.slice(i, j), base: r.base.slice(i, j), br: r.br.slice(i, j), meet: r.meet.filter((m) => m.i > i && m.i < j).map((m) => ({ ...m, i: m.i - i })) } : r); i = j; }
  }
  R.length = 0; K.forEach((r, id) => { r.id = id; r.len = r.x.length * ST; r.lo = r.hi = r.fix = null; R.push(r); });
  // which part belongs to which piece of the player's road
  rt.sideBy = new Map(); for (const r of R) for (let i = 0; i < r.x.length - 1; i += 12) { const e = Math.min(r.x.length - 1, i + 12), m = Math.floor((i + e) / 2); let s = null, b = 1e18; const o = r.O[m]; if (o) s = o.s; else for (let q = 0; q < rt.n; q += 20) { const d = (rt.x[q] - r.x[m]) ** 2 + (rt.z[q] - r.z[m]) ** 2; if (d < b) { b = d; s = q * 2; } } const k = Math.floor(s / 100); (rt.sideBy.get(k) || rt.sideBy.set(k, []).get(k)).push([r, i, e]); }
}
// nodes for the ground (route.js asks what is near a point)
export function sideCells(rt) {
  const C = new Map(); for (const r of rt.others) for (let i = 0; i < r.x.length; i++) { const q = { x: r.x[i], z: r.z[i], sn: Math.sin(r.th[i]), cs: Math.cos(r.th[i]), y: r.y[i], sl: ((r.y[i + 1] ?? r.y[i]) - (r.y[i - 1] ?? r.y[i])) / ((i && i < r.x.length - 1 ? 2 : 1) * ST), w: r.hw + 0.7, br: r.br[i], id: r.id, s: i * ST }, k = Math.floor(q.x / 48) * 100003 + Math.floor(q.z / 48), c = C.get(k); if (c) c.push(q); else C.set(k, [q]); }
  return C;
}
// is there another road's asphalt at this spot and height?
function covered(rt, x, z, y, id) {
  const cx = Math.floor(x / 48), cz = Math.floor(z / 48), o = rt.ownAt2(x, z); if (o && Math.abs(o.lat) < rt.half(o.s, o.lat) - 0.3 && Math.abs(rt.elev(o.s) - y) < 3) return true;
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const q of rt.cells2.get((cx + i) * 100003 + cz + j) || []) { if (q.id === id || Math.abs(q.y - y) > 2.5) continue; const dx = x - q.x, dz = z - q.z; if (Math.abs(dx * q.sn + dz * q.cs) < ST * 0.6 && Math.abs(dx * q.cs - dz * q.sn) < q.w - 0.9) return true; }
  return false;
}

// ---------------------------------------------------------------- what is drawn, for one 100 m piece of the player's road
export function* buildSide(cy, rt, ci, add) {
  const L = rt.sideBy?.get(ci); if (!L) return; const M = cy.mats, G = { road: [], dirt: [], white: [], steel: [], post: [], concrete: [] };
  for (const [r, i0, i1] of L) {
    const n = i1 - i0 + 1, hw = r.hw, up = 0.02 + (r.id % 7) * 0.003, P = (i, d, h) => [r.x[i] + Math.cos(r.th[i]) * d, r.y[i] + h, r.z[i] - Math.sin(r.th[i]) * d];
    const strip = (out, a, b, prof, col = null, uv = null) => { const pos = [], idx = [], c = [], u = [], m = prof.length; for (let i = a; i <= b; i++) for (const [d, h, k] of prof) { pos.push(...P(i, d, h)); if (col) c.push(col[0] * k, col[1] * k, col[2] * k); u.push(...(uv ? uv(i, d) : [0, 0])); } for (let i = 0; i < b - a; i++) for (let q = 0; q < m - 1; q++) { const e = i * m + q, f = e + m; idx.push(e, f, e + 1, e + 1, f, f + 1); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); if (col) g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(idx); g.computeVertexNormals(); out.push(uv ? g : g.toNonIndexed()); };
    strip(G.road, i0, i1, [[-hw, up], [hw, up]], null, (i, d) => [-d / 15.8, i * ST / 24]);
    const on = [], hid = {}; for (let i = i0; i <= i1; i++) on.push(r.br[i]); const cov = (i, d) => (hid[i + ',' + d] ??= covered(rt, ...P(i, d, 0).filter((_, k) => k !== 1), r.y[i], r.id) ? 2 : 1) === 2;
    const runs = (f) => { const o = []; let a = -1; for (let i = i0; i <= i1; i++) { const k = f(i); if (k && a < 0) a = i; if (a >= 0 && (!k || i === i1)) { const e = k ? i : i - 1; if (e > a) o.push([a, e]); a = -1; } } return o; };
    for (const sg of [1, -1]) {
      const dirt = [[hw - 0.05, 0.0, 0.8], [hw + 0.8, -0.03, 1], [hw + 1.8, -0.25, 1], [hw + 4, -1.5, 0.8]].map(([d, h, k]) => [d * sg, h, k]); if (sg < 0) dirt.reverse(); dirt.reverse(); dirt.reverse();
      for (const [a, b] of runs((i) => !r.br[i] && !cov(i, sg * (hw + 1)))) strip(G.dirt, a, b, dirt, [0.42, 0.385, 0.32], (i, d) => [d / 5, i * ST / 5]);
      for (const [a, b] of runs((i) => !cov(i, sg * (hw - 0.4)))) strip(G.white, a, b, [[sg * (hw - 0.45) - 0.08, up + 0.02], [sg * (hw - 0.45) + 0.08, up + 0.02]]);
      if (r.ramp || r.cls === 'motorway' || r.cls === 'trunk') for (const [a, b] of runs((i) => !r.br[i] && !cov(i, sg * (hw + 0.6)) && !cov(i, sg * (hw + 2.2)))) { strip(G.steel, a, b, [[sg * (hw + 0.6), 0.46], [sg * (hw + 0.52), 0.6], [sg * (hw + 0.6), 0.75]]); for (let i = a; i <= b; i++) { const p = P(i, sg * (hw + 0.7), 0.25), g = new THREE.BoxGeometry(0.12, 1, 0.12); g.deleteAttribute('uv'); g.translate(...p); G.post.push(g.toNonIndexed()); } }
      for (const [a, b] of runs((i) => r.br[i])) strip(G.concrete, a, b, [[sg * (hw + 0.75), -1.35], [sg * (hw + 0.75), 0.95], [sg * (hw + 0.4), 0.95], [sg * (hw + 0.25), 0.0]]);
    }
    yield 'side roads';
    const lanes = r.ramp ? [] : r.one ? (hw > 6 ? [-2, 1.7] : hw > 4 ? [0] : []) : hw > 7 ? [-3.6, 0, 3.6] : [0];
    for (const d of lanes) for (let i = i0; i < i1; i += 2) if (!cov(i, d)) strip(G.white, i, i + 1, [[d - 0.07, up + 0.02], [d + 0.07, up + 0.02]]);
    for (const [a, b] of runs((i) => r.br[i])) {      // the deck, and piers where nothing drives below
      strip(G.concrete, a, b, [[-hw - 0.75, -1.35], [hw + 0.75, -1.35]]);
      for (let i = a; i <= b; i++) { if (i % 3) continue; const o = rt.ownAt2(r.x[i], r.z[i]), y0 = r.y[i] - 1.35; let foot = rt.ground(r.x[i], r.z[i]); if (o && rt.elev(o.s) < r.y[i] - 3 && Math.abs(o.lat) < rt.half(o.s) + 1.6) continue; if (covered(rt, r.x[i], r.z[i], y0 - CLEAR + 1.35, r.id)) continue; const h = y0 - foot; if (h < 1.2) continue; const g = new THREE.BoxGeometry(Math.min(hw * 1.3, 8), h + 1.5, 1.1); g.deleteAttribute('uv'); g.rotateY(r.th[i]); g.translate(r.x[i], y0 - (h + 1.5) / 2, r.z[i]); G.concrete.push(g.toNonIndexed()); }
    }
    for (const m of r.meet) if (m.i >= i0 && m.i < i1) {
      const o = rt.sec(m.s, {}), t = rt.heading(m.s), y = rt.elev(m.s);
      if (m.how === 'over' && o.mh > 0.6) { const p = rt.pos(m.s), h = CLEAR - 1.2, g = new THREE.BoxGeometry(0.9, h, Math.min(9, hw * 1.4)); g.deleteAttribute('uv'); g.rotateY(t); g.translate(p[0], y + h / 2, p[1]); G.concrete.push(g.toNonIndexed()); }
    }
    yield 'side roads'; void n; void on;
  }
  for (const k of ['road', 'dirt', 'white', 'steel', 'post', 'concrete']) { const g = merge(G[k]); if (g) add(g, k === 'dirt' ? M.gravel : k === 'white' ? M.paintW : k === 'steel' ? M.rail : M[k], k === 'concrete', k === 'road' ? 2 : k === 'dirt' ? 2 : k === 'white' ? 1 : 0); yield 'side roads'; }
}
// a junction on the level stays closed: red and white blocks across the mouth
export function closures(rt, s0, s1) { const o = []; for (const r of rt.others || []) for (const m of r.meet) if (m.how === 'level' && m.s >= s0 && m.s < s1) o.push({ s: m.s, w: (r.hw + 1) / m.sin }); return o; }
export const openAt = (rt, s) => { const L = (rt._lv ??= closures(rt, -1e9, 1e9).sort((a, b) => a.s - b.s)); let a = 0, b = L.length; while (a < b) { const m = (a + b) >> 1; if (L[m].s + 16 < s) a = m + 1; else b = m; } for (; a < L.length && L[a].s - 16 < s; a++) if (Math.abs(L[a].s - s) < L[a].w) return true; return false; };

// ---------------------------------------------------------------- cars on them, simple shapes
export class SideTraffic {
  constructor(parent, n = 44) {
    const box = (w, h, l, x, y, z, k) => { const g = new THREE.BoxGeometry(w, h, l).toNonIndexed(), c = new Float32Array(g.attributes.position.count * 3).fill(k); g.translate(x, y, z); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.deleteAttribute('uv'); return g; };
    const g = mergeGeometries([box(1.75, 0.62, 4.3, 0, 0.66, 0, 1), box(1.5, 0.5, 2.2, 0, 1.2, -0.2, 0.16), box(1.42, 0.06, 1.9, 0, 1.47, -0.2, 1), box(1.8, 0.36, 0.7, 0, 0.34, 1.35, 0.05), box(1.8, 0.36, 0.7, 0, 0.34, -1.35, 0.05)]);
    this.mesh = new THREE.InstancedMesh(g, new THREE.MeshLambertMaterial({ vertexColors: true }), n); this.mesh.frustumCulled = false; this.mesh.count = 0; this.n = n; parent.add(this.mesh); this.t = 0; this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(0, 0, 0, 'YXZ'); this.p = new THREE.Vector3(); this.k = new THREE.Vector3(1, 1, 1); this.c = new THREE.Color();
  }
  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mesh.dispose(); }
  update(rt, s, dt, view) {
    this.t += dt; const seen = new Set(); let n = 0; for (let k = Math.floor((s - view) / 100); k <= (s + view) / 100; k++) for (const [r] of rt.sideBy?.get(k) || []) {
      if (seen.has(r.id) || r.len < 260 || n >= this.n) continue; seen.add(r.id); const v = r.ramp ? 13 : r.cls === 'motorway' ? 34 : r.cls === 'trunk' ? 27 : 19, gap = r.ramp ? 210 : r.cls === 'motorway' ? 85 : 170, N = Math.max(1, Math.floor(r.len / gap));
      for (const dir of r.one ? [1] : [1, -1]) for (let i = 0; i < N && n < this.n; i++) {
        const h = Math.abs(Math.sin(r.id * 12.9 + i * 78.2 + dir) * 43758.5) % 1, f = (((i + h * 0.6) * r.len / N + this.t * v) % r.len) / ST, u = dir > 0 ? f : r.x.length - 1 - f, j = Math.max(0, Math.min(r.x.length - 2, Math.floor(u))), a = Math.min(1, Math.max(0, u - j)), th = r.th[j] + wrapA(r.th[j + 1] - r.th[j]) * a, d = r.one ? (r.hw > 6 ? (i % 3 - 1) * 3.7 : r.hw > 4 ? (i % 2 ? 2.2 : -2.2) : 0) : -dir * r.hw * 0.45;
        const ed = Math.min(1, Math.min(f, r.x.length - f) / 2.5); this.p.set(r.x[j] + (r.x[j + 1] - r.x[j]) * a + Math.cos(th) * d, r.y[j] + (r.y[j + 1] - r.y[j]) * a + 0.03, r.z[j] + (r.z[j + 1] - r.z[j]) * a - Math.sin(th) * d); this.e.set(-Math.atan((r.y[j + 1] - r.y[j]) / ST) * dir, th + (dir < 0 ? Math.PI : 0), 0); this.k.setScalar(Math.max(0.01, ed));
        this.mesh.setMatrixAt(n, this.m.compose(this.p, this.q.setFromEuler(this.e), this.k)); this.mesh.setColorAt(n, this.c.setHex([0xe8e8e6, 0xb9bcc0, 0x3b3f46, 0x8e1f24, 0x27496d, 0xd9d4c5, 0x5c6066][Math.floor(h * 6.99)])); n++;
      }
    }
    this.mesh.count = n; this.mesh.instanceMatrix.needsUpdate = true; if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}
