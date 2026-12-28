// The other roads around a route (route.js): the motorway one leaves, the ramps of an interchange, roads passing over and
// under. They come from the same map tiles, are laid at heights that fit the player's road, and are scenery: one cannot turn into them.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { resample } from './route-data.js';
import { SEA } from './scenic.js';
import { peelOff, isOwn, makeRoom, indexPeels, peelAt, peelWide, goreAt, goreOf, hug, upThere } from './peel.js';

const ST = 8, CLEAR = 6.5;                    // metres between points; from one road surface to the one above it
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a)), merge = (l) => (l.length ? mergeGeometries(l) : null);
const smoothL = (A, r, fix = true) => { const n = A.length, B = new Float64Array(n); for (let i = 0; i < n; i++) { let s = 0, w = 0; const q = fix ? Math.min(r, i, n - 1 - i) : r; for (let k = -q; k <= q; k++) { const j = Math.min(n - 1, Math.max(0, i + k)), e = q + 1 - Math.abs(k); s += A[j] * e; w += e; } B[i] = s / w; } return B; };
export const HW = (p) => (p.ramp ? 3.6 : p.cls === 'motorway' ? (p.one ? 6.6 : 12) : p.cls === 'trunk' ? (p.one ? 5 : 7.6) : p.cls === 'primary' ? (p.one ? 4.4 : 5) : p.cls === 'minor' ? (p.one ? 2.9 : 3.5) : p.cls === 'service' ? 2.5 : p.one ? 3.4 : 4.1);

// ---------------------------------------------------------------- lines: joined, trimmed to what matters, crossings found
export function layLines(rt, raw) {
  const REACH = 690, S = [], own = rt.own = new Map(), far = new Map();
  for (let s = 0; s <= rt.len; s += ST) { const p = rt.pos(s), t = rt.heading(s), q = { s, x: p[0], z: p[1], sn: Math.sin(t), cs: Math.cos(t) }, k = Math.floor(p[0] / 48) * 100003 + Math.floor(p[1] / 48), c = own.get(k); if (c) c.push(q); else own.set(k, [q]); if (s % 40 === 0) { const e = Math.floor(p[0] / 240) * 100003 + Math.floor(p[1] / 240), f = far.get(e); if (f) f.push(q); else far.set(e, [q]); } }
  const look = (G, cell, r, x, z, ok = null) => { const cx = Math.floor(x / cell), cz = Math.floor(z / cell); let b = 1e18, o = null; for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) for (const q of G.get((cx + i) * 100003 + cz + j) || []) { const d = (q.x - x) ** 2 + (q.z - z) ** 2; if (d < b && (!ok || ok(q))) { b = d; o = q; } } return o; };
  // the road ends in a town: its streets are wanted all round the destination, not only along the way
  if (rt.city) for (const s of [rt.len]) { const p = rt.pos(s); for (const u of [-420, 0, 420]) for (const v of [-420, 0, 420]) { const q = { s, x: p[0] + u, z: p[1] + v, sn: 0, cs: 1 }, e = Math.floor(q.x / 240) * 100003 + Math.floor(q.z / 240), f = far.get(e); if (f) f.push(q); else far.set(e, [q]); } }
  rt.ownAt = (x, z) => look(own, 48, 1, x, z);
  for (const r0 of raw) { const r = r0.back ? { ...r0, line: r0.line.slice().reverse(), one: true } : r0, P = r.line.map((l) => rt.toWorld(l)); if (P.length < 2) continue; if (r.city) { if (P.some((p) => { const o = look(far, 240, 3, p[0], p[1]); return o && Math.hypot(o.x - p[0], o.z - p[1]) < REACH + 60; })) S.push({ ...r, P }); continue; } if (!r.ramp && r.cls !== 'motorway' && !P.some((p, i) => { const q = P[Math.max(0, i - 1)]; for (let k = 0; k < 1; k += 0.25) { const o = look(far, 240, 1, p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k); if (o && (o.x - p[0] - (q[0] - p[0]) * k) ** 2 + (o.z - p[1] - (q[1] - p[1]) * k) ** 2 < (r.cls === 'trunk' || r.cls === 'primary' ? 160000 : 48400)) return true; } return false; })) continue; S.push({ ...r, P }); }
  // pieces that continue one another become one road
  const G = new Map(), key = (p, i = 0, j = 0) => (Math.round(p[0] / 4) + i) * 1000003 + Math.round(p[1] / 4) + j;
  S.forEach((s, n) => { for (const e of [0, 1]) { const k = key(e ? s.P[s.P.length - 1] : s.P[0]); (G.get(k) || G.set(k, []).get(k)).push([n, e]); } });
  const ends = (p) => { const o = []; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const [n, e] of G.get(key(p, i, j)) || []) { const q = e ? S[n].P[S[n].P.length - 1] : S[n].P[0]; if (Math.hypot(q[0] - p[0], q[1] - p[1]) < 4) o.push([n, e]); } return o; };
  // Where a carriageway forks or two of them join, the one that goes straight on is its continuation, the other a road of its own. The piece n goes on into, seen from both
  const turn = (n, a, m, b) => { const A = S[n].P, B = S[m].P, p = a ? A[A.length - 1] : A[0], q = a ? A[A.length - 2] : A[1], u = b ? B[B.length - 1] : B[0], v = b ? B[B.length - 2] : B[1]; return Math.abs(wrapA(Math.atan2(v[0] - u[0], v[1] - u[1]) - Math.atan2(p[0] - q[0], p[1] - q[1]))); };
  const best = (n, side, p) => { const V = ends(p).filter(([m, e]) => m !== n && same(S[m], S[n]) && e !== side).map(([m, e]) => [turn(n, side, m, e), m, e]).sort((a, b) => a[0] - b[0]); return V.length && V[0][0] < 1.1 && !(V.length > 1 && V[1][0] - V[0][0] < 0.05) ? V[0] : null; };
  const on = (n, side, p) => { const a = best(n, side, p); if (!a) return []; const b = best(a[1], a[2], p); return b && b[1] === n ? [[a[1], a[2]]] : []; };
  const used = new Uint8Array(S.length), out = [], same = (a, b) => a.cls === b.cls && !!a.ramp === !!b.ramp && !!a.one === !!b.one && !a.city === !b.city;
  S.forEach((s, n) => {
    const cur = [n, n], fork = s.one && s.cls !== 'service' && s.cls !== 'minor';
    if (used[n]) return; used[n] = 1; let L = s.P.map((p) => [p[0], p[1], s.br ? 1 : 0, s.tun ? 1 : 0]);
    for (const side of [1, 0]) for (;;) {
      const p = side ? L[L.length - 1] : L[0], q = side ? L[L.length - 2] : L[1], E = fork ? on(cur[side], side, p) : ends(p).filter(([m]) => !used[m]); if (E.length !== 1 || used[E[0][0]]) break; const [m, e] = E[0]; if (!same(S[m], s) || (s.one && e === side)) break;
      const T = S[m].P.map((v) => [v[0], v[1], S[m].br ? 1 : 0, S[m].tun ? 1 : 0]); if (e) T.reverse(); if (Math.abs(wrapA(Math.atan2(T[1][0] - T[0][0], T[1][1] - T[0][1]) - Math.atan2(p[0] - q[0], p[1] - q[1]))) > 1.1) break;
      used[m] = 1; cur[side] = m; for (const k of [2, 3]) p[k] |= T[0][k]; if (side) L.push(...T.slice(1)); else L = [...T.slice(1).reverse(), ...L];
    }
    out.push({ cls: s.cls, ramp: !!s.ramp, one: !!s.one, city: !!s.city, L });
  });
  oncoming(rt, out); peelOff(rt, out);
  // even spacing, softened corners; then only the parts that are near the route and not the route itself
  const roads = [];
  for (const r of out) {
    const Q = resample(r.L.map((p) => [p[0], p[1]]), ST); { const e = r.L[r.L.length - 1], q = Q[Q.length - 1]; if (r.city && Math.hypot(e[0] - q[0], e[1] - q[1]) > 2.5) Q.push([e[0], e[1]]); } if (Q.length < (r.city ? 3 : 5)) continue; const R = r.city || r.pk ? 1 : 3, X = smoothL(Q.map((p) => p[0]), R), Z = smoothL(Q.map((p) => p[1]), R), n = X.length, big = !r.pk ? besides(rt, r, X, Z) : null, hw = r.pk ? r.hwP : big ? Math.max(HW(r), big.hw) : HW(r), fl = new Uint8Array(n), keep = new Uint8Array(n), O = new Array(n), par = new Uint8Array(n); let touch = false;
    const F = new Uint8Array(n); { let j = 0; for (let i = 0; i < n; i++) { let b = 1e18; for (let k = Math.max(0, j - 2); k < Math.min(r.L.length - 1, j + 12); k++) { const a = r.L[k], c = r.L[k + 1], ux = c[0] - a[0], uz = c[1] - a[1], t = Math.min(1, Math.max(0, ((Q[i][0] - a[0]) * ux + (Q[i][1] - a[1]) * uz) / (ux * ux + uz * uz + 1e-6))), d = (a[0] + ux * t - Q[i][0]) ** 2 + (a[1] + uz * t - Q[i][1]) ** 2; if (d < b) { b = d; j = k; } } const a = r.L[j], c = r.L[j + 1]; F[i] = (a[2] && c[2] ? 1 : 0) | (a[3] && c[3] ? 2 : 0) | (a[4] && c[4] ? 4 : 0) | (a[5] || c[5] ? 8 : 0); } }
    // for some fifty metres right where the other half of his road runs: that one, whether the map says it is on the bridge or not
    const halfRun = (i) => { if (r.pk || !r.one || r.ramp || !/^(motorway|trunk|primary)$/.test(r.cls)) return false; let c = 0, miss = 0; for (let k = Math.max(1, i - 6); k <= Math.min(n - 1, i + 6); k++) { const o = look(own, 48, 1, X[k], Z[k]); if (!o) return false; const dx = X[k] - X[k - 1], dz = Z[k] - Z[k - 1], l = Math.hypot(dx, dz) || 1; if (Math.abs(dx * o.cs - dz * o.sn) / l < 0.2 && isOwn(rt, o.s, (X[k] - o.x) * o.cs - (Z[k] - o.z) * o.sn, dx * o.sn + dz * o.cs > 0)) c++; else miss++; } return c >= 6 && miss < 4; };
    for (let i = 0; i < n; i++) {
      const o = r.pk && F[i] & 12 && r.pz.some((p) => p.up) ? look(own, 48, 1, X[i], Z[i], (q) => r.pz.some((p) => Math.abs(q.s - p.s) < 160)) || look(own, 48, 1, X[i], Z[i]) : look(own, 48, 1, X[i], Z[i]), f = r.city ? look(far, 240, 3, X[i], Z[i]) : o || look(far, 240, 2, X[i], Z[i]), d = f ? Math.min(o ? Math.hypot(o.x - X[i], o.z - Z[i]) : 1e9, Math.hypot(f.x - X[i], f.z - Z[i])) : 1e9; if (d > (r.city ? REACH : 470) || F[i] & 2) continue; O[i] = o; keep[i] = 1; if (d < (r.cls === 'trunk' || r.cls === 'primary' ? 330 : 90)) touch = true;
      if (r.city && o) { const al = (X[i] - o.x) * o.sn + (Z[i] - o.z) * o.cs; if ((o.s <= 0 && al < -4) || (o.s >= rt.len - ST && al > rt.len - o.s + 4)) { O[i] = null; continue; } }      // past either end of the road: that is town again
      if (o) { const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), l = Math.hypot(X[b] - X[a], Z[b] - Z[a]) || 1, sin = Math.abs((X[b] - X[a]) * o.cs - (Z[b] - Z[a]) * o.sn) / l, lat = Math.abs((X[i] - o.x) * o.cs - (Z[i] - o.z) * o.sn), mw = rt.lay(rt.motw, o.s), h = rt.asph(o.s), al = (X[i] - o.x) * o.sn + (Z[i] - o.z) * o.cs;
        const over = (rt.lay(rt.upA, o.s - 6) > 0.3 || rt.lay(rt.upA, o.s + 6) > 0.3) && !F.subarray(Math.max(0, i - 7), i + 8).some((v) => v & 3) && !halfRun(i), go = big && sin < 0.42 && big.on(o.s, al), sl = (X[i] - o.x) * o.cs - (Z[i] - o.z) * o.sn, dw = (X[b] - X[a]) * o.sn + (Z[b] - Z[a]) * o.cs; if ((go && lat < h + hw + 0.6) || F[i] & 4) fl[i] = 1; const lim = go || over || F[i] & 8 ? 0 : r.pk || (r.one && !r.ramp && (r.cls === 'motorway' || r.cls === 'trunk') && !isOwn(rt, o.s, sl, dw > 0)) ? h + hw * 0.7 : !r.ramp && r.cls === 'motorway' && mw > 0.4 ? 52 : !r.ramp && r.cls === 'trunk' && rt.lay(rt.wide, o.s) > 0.4 && !rt.uni(o.s) ? 36 : r.city && r.one && (r.cls === 'primary' || r.cls === 'secondary') && rt.lay(rt.wide, o.s) > 0.4 && !rt.uni(o.s) && (X[i] - o.x) * o.cs - (Z[i] - o.z) * o.sn > 0 && (X[b] - X[a]) * o.sn + (Z[b] - Z[a]) * o.cs < 0 ? 36 : h + hw * 0.7; if (sin < 0.42 && lat < lim) { keep[i] = 0; par[i] = 1; } }
    }
    if (!r.city && !r.ramp && r.cls !== 'motorway' && !touch) continue;
    if (r.city && n < 9 && !O.some((o) => o && rt.lay(rt.upA, o.s) > 0.3) && O.every((o, i) => o && Math.abs((X[i] - o.x) * o.cs - (Z[i] - o.z) * o.sn) < rt.asph(o.s) + 1)) continue;      // a link from one carriageway to the other: that is a gap in the median, no street
    for (let i = 0; i < n;) { if (!keep[i]) { i++; continue; } let j = i; while (j < n && keep[j]) j++; if (j - i > (r.city ? (r.one && !r.ramp && !r.pk && (r.cls === 'trunk' || r.cls === 'motorway') && ((i > 0 && par[i - 1]) || (j < n && par[j])) ? 5 : 1) : r.ramp ? 5 : 8)) { const q = { cls: r.cls, ramp: r.ramp, one: r.one, city: r.city, hw, nl: big ? big.n : r.pk && r.n > 1 ? r.n : 0, bar: !!big, sm: big ? big.L : null, peel: r.pk ? 1 : 0, pz: r.pz || null, p0: i ? null : r.p0 || null, p1: j < n ? null : r.p1 || null, x: X.slice(i, j), z: Z.slice(i, j), f: F.slice(i, j), fl: fl.slice(i, j), O: O.slice(i, j), a0: i > 0 && par[i - 1] ? 1 : 0, a1: j < n && par[j] ? 1 : 0 }; if (r.city) toRoad(rt, q); if (q.x.length > 2) roads.push(q); } i = j; }
  }
  // where they meet the player's road
  const inR = (s) => rt.spans.some((q) => q.ramp && s > q.s0 - 10 && s < q.s1 + 10);
  for (const r of roads) { r.meet = []; const lat = (i) => { const o = r.O[i]; return o ? (r.x[i] - o.x) * o.cs - (r.z[i] - o.z) * o.sn : null; };
    for (let i = 1; i < r.x.length; i++) { const a = lat(i - 1), b = lat(i); if (r.fl[i] || r.fl[i - 1] || a === null || b === null || a * b > 0 || Math.abs(a) > 14 || Math.abs(b) > 14 || Math.abs(r.O[i].s - r.O[i - 1].s) > 40) continue; const o = r.O[i], l = Math.hypot(r.x[i] - r.x[i - 1], r.z[i] - r.z[i - 1]) || 1; let br = 0; for (let k = Math.max(0, i - 3); k <= Math.min(r.x.length - 1, i + 3); k++) br |= r.f[k] & 1; r.meet.push({ i, s: o.s, sin: Math.max(0.3, Math.abs(((r.x[i] - r.x[i - 1]) * o.cs - (r.z[i] - r.z[i - 1]) * o.sn) / l)), br, mw: r.cls === 'motorway' && !r.ramp, rampy: r.ramp || inR(o.s) }); }
    // a street that ends on his road is a junction too, open on its own side
    if (r.city) for (const e of [0, 1]) { const n = r.x.length, i = e ? n - 1 : 0, o = r.O[i], l = lat(i); if (l === null || r.fl[i] || (e ? r.a1 : r.a0) || r.meet.some((m) => Math.abs(m.i - i) < 4)) continue; if (Math.abs(l) < roadHalf(rt, o.s) + 1.5) { const k = e ? Math.max(0, n - 4) : Math.min(n - 1, 3), lk = lat(k); r.meet.push({ i, s: o.s + (r.x[i] - o.x) * o.sn + (r.z[i] - o.z) * o.cs, sin: 1, br: 0, mw: false, rampy: false, end: true, side: Math.sign(lk === null ? l : lk) || 1 }); } }
  }
  return roads;
}
// Where the median of a divided road is open: wherever the map leads a street, a short link or a place to turn round across the middle of
// the player's road. [{ s, w: half the length of the gap }]; the ones up on a bridge or down in a tunnel are sorted out in Route.medianOpen
export function medianGaps(rt, raw) {
  const out = []; for (const r of raw) {
    if (!r.city || r.br || r.tun || r.cls === 'motorway') continue; let a = null; const P = r.line.map((l) => rt.toWorld(l));
    for (let i = 1; i < P.length; i++) { const dx = P[i][0] - P[i - 1][0], dz = P[i][1] - P[i - 1][1], L = Math.hypot(dx, dz); if (L < 0.01) continue; for (let t = 0; ; ) {
      const x = P[i - 1][0] + dx * t / L, z = P[i - 1][1] + dz * t / L, o = rt.ownAt(x, z); let step = 30; if (!o) a = null; else {
        const lat = (x - o.x) * o.cs - (z - o.z) * o.sn, s = o.s + (x - o.x) * o.sn + (z - o.z) * o.cs, sin = Math.abs(dx * o.cs - dz * o.sn) / L;
        if (a && a.lat * lat <= 0 && a.lat !== lat && Math.abs(a.lat) < 9 && Math.abs(lat) < 9 && Math.abs(a.s - s) < 14 && sin > 0.3) out.push({ s: a.s + (s - a.s) * a.lat / (a.lat - lat), w: (HW(r) + 2.5) / Math.max(0.5, sin) + 3 }); a = { lat, s }; step = Math.max(2.5, Math.abs(lat) * 0.7 - 8); }
      if (t >= L) break; t = Math.min(L, t + step);
    } }
  } return out.sort((p, q) => p.s - q.s);
}
// Of all that runs the other way beside a seam (side roads may do so, too) the nearest is the main road's other half: q.vo, how far to the left it lies
function oncoming(rt, out) {
  for (const q of rt.seams || []) { const e = q.out ? -1 : 1, s = q.s + e * 1.2, p = rt.pos(s), t = rt.heading(s), sn = Math.sin(t), cs = Math.cos(t); q.vo = 1e9; for (const r of out) if (r.cls === q.cls && r.one && !r.ramp) for (let i = 1; i < r.L.length; i++) { const a = r.L[i - 1], b = r.L[i], ax = a[0] - p[0], az = a[1] - p[1], bx = b[0] - p[0], bz = b[1] - p[1], u = ax * sn + az * cs, w = bx * sn + bz * cs; if (u < 0 || w >= 0 || Math.abs(ax) + Math.abs(az) + Math.abs(bx) + Math.abs(bz) > 2500) continue; const f = u / (u - w), v = (ax + (bx - ax) * f) * cs - (az + (bz - az) * f) * sn; if (v > 1 && v < q.vo) q.vo = v; } }
}
// The road one leaves by a ramp, or joins from one, goes on beside it in its full width (Route._seamsAt). Is this line one of its carriageways? Then it is brought
// into line with the lanes as they are drawn up to there. { hw, n: lanes, on(s, al): is it wanted beside his road at this place }, or null
function besides(rt, r, X, Z) {
  const U = rt.seams?.some((q) => q.kind === 'u'); if (!rt.seams?.length || (r.ramp && !U) || !/^(motorway|trunk|primary|secondary|tertiary)$/.test(r.cls)) return null; let out = null; const n = X.length;
  for (const q of rt.seams) {
    if (q.kind === 'u' ? !r.one || !!r.ramp !== q.ramp : r.ramp) continue; const e = q.out ? -1 : 1, s = q.s + e * 1.2, p = rt.pos(s), t = rt.heading(s), sn = Math.sin(t), cs = Math.cos(t), mh = q.kind === 'd' ? (q.mot ? 1.6 : 1.1) : 0, mid = q.kind === 'd' ? mh + 1.75 * q.n : 0; let b = 30, at = -1; for (let i = 0; i < n; i++) { const dx = X[i] - p[0], dz = Z[i] - p[1], u = dx * sn + dz * cs; if (Math.abs(u) < b && Math.abs(dx * cs - dz * sn) < 42) { b = Math.abs(u); at = i; } } if (at < 0) continue;
    const a = Math.max(0, at - 1), c = Math.min(n - 1, at + 1), dot = ((X[c] - X[a]) * sn + (Z[c] - Z[a]) * cs) / (Math.hypot(X[c] - X[a], Z[c] - Z[a]) || 1); if (Math.abs(dot) < 0.85) continue; const v = (X[at] - p[0]) * cs - (Z[at] - p[1]) * sn, want = q.kind === 'u' ? (dot > 0 ? 0 : null) : q.kind === 'd' ? (r.one ? (dot > 0 ? -mid : mid) : null) : r.one ? null : 0; if (want === null || r.cls !== q.cls || Math.abs(v - want) > (dot > 0 ? 6 : 34) || (r.one && dot < 0 && v > q.vo + 2.5)) continue;
    if (dot > 0) { let l = null; for (let k = 18; k > 6 && l === null; k--) { const i = at - e * k, o = i >= 0 && i < n && rt.ownAt(X[i], Z[i]); if (o) l = (X[i] - o.x) * o.cs - (Z[i] - o.z) * o.sn; } if (l !== null && Math.abs(l) < 3) continue; }      // it goes where he goes: that is the branch itself
    // eased back to where the map has it over some two hundred metres
    const X0 = X.slice(), Z0 = Z.slice(), d = want - v, far = Math.max(120, Math.abs(d) * 16); for (let i = 0; i < n; i++) { const l = Math.abs(i - at) * ST; if (l > far) continue; const g = 1 - l / far, k = d * g * g * (3 - 2 * g), i0 = Math.max(0, i - 1), i1 = Math.min(n - 1, i + 1), L = Math.hypot(X0[i1] - X0[i0], Z0[i1] - Z0[i0]) || 1, w = Math.sign(dot); X[i] += (Z0[i1] - Z0[i0]) / L * w * k; Z[i] -= (X0[i1] - X0[i0]) / L * w * k; }
    out ||= { n: q.n, hw: q.kind === 'u' ? q.hw : q.kind === 'd' ? 1.75 * q.n + 0.75 + 1.6 * q.mot : 0, L: [] }; out.L.push(q);
  }
  if (out) out.on = (s, al) => out.L.some((q) => (q.out ? s + al > q.s - 9 && s < q.s + 900 : s + al < q.s + 9 && s > q.s - 900)) && (rt.lay(rt.rampA, s) > 0.5 || out.L.some((q) => Math.abs(s - q.s) < 14)); return out;
}
const roadHalf = (rt, s) => rt.asph(s);
// The player's road is laid out wider or a little to the side of what the map has: a street that stops short of it is led on to its edge
function toRoad(rt, q) {
  for (const e of [0, 1]) {
    if (e ? q.a1 : q.a0) continue; const n = q.x.length, i = e ? n - 1 : 0; if (q.fl[i]) continue; const k = e ? n - 2 : 1, o = q.O[i]; if (!o || n < 2) continue; const l = (q.x[i] - o.x) * o.cs - (q.z[i] - o.z) * o.sn, gap = Math.abs(l) - roadHalf(rt, o.s) + 1.5; if (gap <= 0 || gap > (l > 0 && rt.lay(rt.divd, o.s) > 0.3 ? 30 : 9)) continue;
    const dx = q.x[i] - q.x[k], dz = q.z[i] - q.z[k], L = Math.hypot(dx, dz) || 1, to = -(dx * o.cs - dz * o.sn) * Math.sign(l) / L; if (to < 0.45) continue; const m = Math.ceil(gap / to / ST), X = [], Z = []; for (let j = 1; j <= m; j++) { X.push(q.x[i] + dx / L * ST * j); Z.push(q.z[i] + dz / L * ST * j); }
    const add = (A, B, C) => (e ? C.from([...A, ...B]) : C.from([...B.slice().reverse(), ...A])); q.x = add(q.x, X, Float64Array); q.z = add(q.z, Z, Float64Array); q.f = add(q.f, X.map(() => 0), Uint8Array); q.fl = add(q.fl, X.map(() => 0), Uint8Array); const ob = X.map((x, j) => rt.ownAt(x, Z[j]) || o); q.O = e ? [...q.O, ...ob] : [...ob.reverse(), ...q.O];
  }
}
// over: the other road passes above the player's; under: below; level: a junction; free: his road is in a tunnel there
export function judge(rt, decks) {
  for (const r of rt.others) for (const m of r.meet) { const deck = decks.some(([a, b]) => m.s > a - 30 && m.s < b + 30); m.how = rt.depth(m.s) > 0.5 ? (r.city && !m.end && rt.depth(m.s) > 4.8 ? 'top' : 'free') : rt.inTunnel(m.s, 12) ? 'free' : m.end ? (deck ? 'free' : 'level') : m.br ? 'over' : deck ? 'under' : rt.lay(rt.motw, m.s) > 0.3 ? 'over' : m.mw ? 'under' : m.rampy && !r.city ? 'over' : 'level';      // (the detailed tiles know every bridge)
    // no bridge on the map and hardly any way from the merge to here: they lie side by side, not above one another
    if (r.ramp && !m.br && !deck && !m.end && ((r.a0 && m.i * ST < 110) || (r.a1 && (r.x.length - m.i) * ST < 110))) m.how = 'touch'; }
}

// ---------------------------------------------------------------- heights
export function layHeights(rt) {
  // nothing runs through a village street, a filling station or a rest area
  // nothing joins a road on the level where that one is on its way up to a bridge
  if (rt.lf) for (const r of rt.others) for (const m of r.meet) if (m.how === 'level' && rt.lift(m.s) > 0.7) m.how = 'free';
  const R = []; for (const r of rt.others) { const n = r.x.length, ok = (i) => { const o = r.O[i]; if (!o) return true; const d = Math.hypot(r.x[i] - o.x, r.z[i] - o.z); if (d < 80 && rt.village(o.s) > 0.01) return false; if (r.peel && r.fl[i]) { if (rt.inTunnel(o.s, 8) && !rt.depth(o.s)) return false; const c = rt.sec(o.s, rt._ss ??= {}); return !(c.p > 0.05); } const dep = rt.depth(o.s); if (dep > 0.5 && dep < 4.8 && d < rt.half(o.s, (r.x[i] - o.x) * o.cs - (r.z[i] - o.z) * o.sn) + r.hw * 0.4 + 0.8) return false; const c = rt.sec(o.s, rt._ss ??= {}); if (r.city && c.p <= 0.05) return !(c.lot > 0.2 && (r.x[i] - o.x) * o.cs - (r.z[i] - o.z) * o.sn < 0 && d < c.hr + r.hw + 0.8); return !((c.lot > 0.2 || c.p > 0.05) && d < Math.max(c.hl, c.hr) + 9); };
    for (let i = 0; i < n;) { if (!ok(i)) { i++; continue; } let j = i; while (j < n && ok(j)) j++; if (j - i > (r.city ? 1 : 5)) R.push({ ...r, x: r.x.slice(i, j), z: r.z.slice(i, j), f: r.f.slice(i, j), fl: r.fl.slice(i, j), O: r.O.slice(i, j), a0: i ? 0 : r.a0, a1: j < n ? 0 : r.a1, p0: i ? null : r.p0, p1: j < n ? null : r.p1, meet: r.meet.filter((m) => m.i >= i && m.i < j).map((m) => ({ ...m, i: m.i - i })) }); i = j; } }
  makeRoom(rt, R); rt.others = R; const G = new Map();
  R.forEach((r, id) => {
    const n = r.x.length; r.id = id; r.th = new Float64Array(n); for (let i = 0; i < n; i++) { const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1); r.th[i] = Math.atan2(r.x[b] - r.x[a], r.z[b] - r.z[a]); }
    const h = new Float64Array(n); let last = 5; for (let i = 0; i < n; i++) { const c = Math.cos(r.th[i]), s = Math.sin(r.th[i]); let v = 0, w = 0; for (const d of [-24, 0, 24]) { const q = rt.land.at(...rt.toMap(r.x[i] + c * d, r.z[i] - s * d)); if (q !== null) { v += q; w++; } } h[i] = last = w ? v / w : last; }
    r.base = smoothL(h, 7).map((v) => Math.max(3, v) + SEA); r.y = r.base.slice(); r.fix = new Float64Array(n).fill(NaN); r.br = new Uint8Array(n);
    const pin = (i, y, half) => { const k = Math.ceil(half / ST); for (let q = Math.max(0, i - k); q <= Math.min(n - 1, i + k); q++) r.fix[q] = y; };
    for (const m of r.meet) { const y = rt.elev(m.s), half = rt.half(m.s), sp = (half + 3) / m.sin; if (m.how === 'over') { pin(m.i, y + CLEAR + 0.2, sp + 4); const k = Math.ceil(sp / ST); for (let q = Math.max(0, m.i - k); q <= Math.min(n - 1, m.i + k); q++) r.br[q] = 1; } else if (m.how === 'under') pin(m.i, Math.max(SEA + 1.5, Math.min(r.base[m.i], y - CLEAR)), sp + 4); else if (m.how === 'touch') pin(m.i, y, half / m.sin); else if (m.how === 'level') { m.w = half; pin(m.i, y, half / m.sin + 5); } else if (m.how === 'top') pin(m.i, y + rt.depth(m.s), sp + 3); }
    // over the open trench of an underpass a street needs a bridge
    if (rt.snk) for (let i = 0; i < n; i++) { const o = r.O[i]; if (o && rt.trench(o.s) && Math.abs((r.x[i] - o.x) * o.cs - (r.z[i] - o.z) * o.sn) < rt.half(o.s) + (Math.abs(Math.sin(r.th[i]) * o.cs - Math.cos(r.th[i]) * o.sn) < 0.3 ? r.hw - 0.4 : 6)) r.br[i] = 1; }
    for (const [e, i] of [[r.a0, 0], [r.a1, n - 1]]) if (e && r.O[i]) for (let k = 0; k < Math.min(r.city ? 3 : 5, n); k++) { const j = i ? i - k : k, o = r.O[j]; if (o) r.fix[j] = rt.elev(o.s) + rt.depth(o.s); }
    for (let i = 0; i < n; i++) if (r.fl[i] && r.O[i]) { const o = r.O[i], g = Math.abs((r.x[i] - o.x) * o.cs - (r.z[i] - o.z) * o.sn) - r.hw - rt.asph(o.s), so = r.sm || upThere(r, o.s) ? Math.min(rt.len, Math.max(0, o.s + (r.x[i] - o.x) * o.sn + (r.z[i] - o.z) * o.cs)) : o.s; r.fix[i] = r.peel && g > 0.75 && !upThere(r, o.s) ? rt.level(o.s) : rt.elev(so) + rt.depth(so); if (r.peel) { if (g < 0) r.fix[i] -= 0.035; if (rt.onBridge(o.s)) r.br[i] = 1; } }      // side by side with his road: one surface; still under its edge, a little lower
    if (r.ramp) for (const [p, i, w] of [[r.p0, 0, 1], [r.p1, n - 1, -1]]) { const o = r.O[i]; if (!p && o && r.f[i] & 1 && rt.onBridge(o.s) && Math.abs((r.x[i] - o.x) * o.cs - (r.z[i] - o.z) * o.sn) < rt.asph(o.s) + r.hw + 3) for (let k = 0; k < 3 && k < n; k++) { const j = i + w * k, q = r.O[j]; if (q && r.fix[j] !== r.fix[j]) r.fix[j] = rt.elev(q.s); } }      // a ramp that ends on his bridge ends up there
    if (r.city) for (const [e, i] of [[r.a0, 0], [r.a1, n - 1]]) if (e && !r.O[i]) { const p = rt.pos(0), q = rt.pos(rt.len), a = Math.hypot(p[0] - r.x[i], p[1] - r.z[i]), b = Math.hypot(q[0] - r.x[i], q[1] - r.z[i]); if (Math.min(a, b) < 30) { r.fix[i] = rt.elev(a < b ? 0 : rt.len); r.tip = { i, s: a < b ? 0 : rt.len }; } }
    for (let i = 0; i < n; i++) { if (r.f[i] & 1) r.br[i] = 1; const k = Math.floor(r.x[i] / 24) * 100003 + Math.floor(r.z[i] / 24); (G.get(k) || G.set(k, []).get(k)).push([r, i]); }
  });
  // where they meet each other: ends that touch share a height, a bridge clears what is beneath it
  const join = [], cross = [], done = new Set();
  // the big road at a seam goes on in the plane it has there; the ramp keeps to it for the first stretch as well (Route._heights)
  for (const q of rt.seams || []) if (q.m !== undefined) for (const M of R) { if (!M.sm?.includes(q)) continue; const e = q.out ? 1 : -1, p = rt.pos(q.s - e * 2), t = rt.heading(q.s - e * 6), y0 = rt.elev(q.s - e * 2), sn = Math.sin(t) * e, cs = Math.cos(t) * e; for (let i = 0; i < M.x.length; i++) { const dx = M.x[i] - p[0], dz = M.z[i] - p[1], u = dx * sn + dz * cs; if (u > -12 && u < 46 && Math.abs(dx * cs - dz * sn) < 40) M.fix[i] = y0 + q.m * u; } }
  // where he comes down a loop onto a road that runs side by side with others: those do not lie a step lower than it
  for (const q of rt.seams || []) if (q.kind === 'u') {
    const M = R.find((r) => r.sm?.includes(q)), w = q.out ? -1 : 1, S = []; if (!M) continue; for (let u = 0; u <= 150; u += 4) { const s = q.s + w * u; if (s < 0 || s > rt.len) break; const p = rt.pos(s), t = rt.heading(s); S.push([p[0], p[1], t, s]); }
    for (const r of R) { if (r === M || !r.city || r.ramp || r.cls === 'service') continue; const side = (d, h, j, th) => d < h + r.hw + 3 && d > h && Math.abs(Math.sin(r.th[j] - th)) < 0.2; for (let j = 0; j < r.x.length; j++) {
      if (r.br[j] || r.f[j] & 1) continue; let b = 45, e = null; for (const p of S) { const d = Math.hypot(p[0] - r.x[j], p[1] - r.z[j]); if (d < b) { b = d; e = p; } }
      if (e && side(b, rt.asph(e[3]), j, e[2])) { let y = rt.elev(e[3]); for (const m of r.meet) if (m.how === 'under' && Math.abs(m.i - j) < 8) y = Math.min(y, rt.elev(m.s) - CLEAR); if (Math.abs(y - r.base[j]) < 4) r.fix[j] = y; continue; }
      if (r.fix[j] === r.fix[j]) continue; b = 30; let k = -1; for (let i = 0; i < M.x.length; i++) { const d = Math.hypot(M.x[i] - r.x[j], M.z[i] - r.z[j]); if (d < b) { b = d; k = i; } } if (k >= 0 && !M.br[k] && Math.hypot(M.x[k] - S[0][0], M.z[k] - S[0][1]) < 140 && side(b, M.hw, j, M.th[k])) join.push([M, k, r, j]); } } }
  for (const r of R) for (let i = 0; i < r.x.length; i++) {
    const end = i === 0 || i === r.x.length - 1, cx = Math.floor(r.x[i] / 24), cz = Math.floor(r.z[i] / 24); let b = 14, hit = null;
    for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) for (const [q, j] of G.get((cx + u) * 100003 + cz + v) || []) { if (q.id === r.id) continue; const d = Math.hypot(q.x[j] - r.x[i], q.z[j] - r.z[i]);
      if (end && r.city && q.city && d < 8.5) join.push([r, i, q, j]); else if (end && d < b) { b = d; hit = [q, j]; } if (!end && r.id < q.id && d < 6 && j > 1 && j < q.x.length - 2 && i > 1 && i < r.x.length - 2 && Math.abs(Math.sin(r.th[i] - q.th[j])) > 0.3 ) { const k = (r.id * 65536 + q.id) * 512, m = Math.floor(i / 5) % 511; if (!done.has(k + m) && !done.has(k + m - 1)) cross.push({ r, q, i, j }); done.add(k + m); } }
    if (hit && !(r.city && b < 8.5 && hit[0].city)) join.push([r, i, hit[0], hit[1]]);
  }
  const near = (r, i) => { const w = r.city ? 1 : 4; for (let k = Math.max(0, i - w); k <= Math.min(r.x.length - 1, i + w); k++) if (r.f[k] & 1 || (r.peel && r.fl[k] && r.br[k])) return 1; return 0; };
  for (const c of cross) { const a = near(c.r, c.i), b = near(c.q, c.j); c.up = a > b ? 1 : b > a ? -1 : c.r.cls === 'motorway' || c.q.cls === 'motorway' ? (c.r.ramp && !c.q.ramp ? 1 : -1) : 0; }
  for (const r of R) r.busy = r.meet.length || r.a0 || r.a1; for (const [r, , q] of join) r.busy = q.busy = r.busy || q.busy; for (const c of cross) if (c.up) c.r.busy = c.q.busy = 1;
  // No road leaves the land by more than an embankment or a bridge does, however its neighbours push; next to a fixed height it may still ramp up or down to it
  for (const r of R) { const n = r.y.length, g = 0.12 * ST, lo = r.lo = r.base.map((v, i) => Math.min(v - 8, r.fix[i] === r.fix[i] ? r.fix[i] : v)), hi = r.hi = r.base.map((v, i) => Math.max(v + 9, r.fix[i] === r.fix[i] ? r.fix[i] : v)); for (let i = 1; i < n; i++) { lo[i] = Math.min(lo[i], lo[i - 1] + g); hi[i] = Math.max(hi[i], hi[i - 1] - g); } for (let i = n - 2; i >= 0; i--) { lo[i] = Math.min(lo[i], lo[i + 1] + g); hi[i] = Math.max(hi[i], hi[i + 1] - g); } }
  // Up to a bridge, or down under one, by no more than a road does that people drive on: what is lifted at one place comes down to the land again over a fair stretch
  const slope = (r) => { const y = r.y, b = r.base, F = r.fix, n = y.length, g = (r.ramp ? 0.065 : 0.08) * ST; for (let k = 0; k < 2; k++) { let p = 0, m = 0; for (let q = 0; q < n; q++) { const i = k ? n - 1 - q : q; let d = y[i] - b[i]; if (F[i] !== F[i]) { const lo = p - g, hi = m + g; if (lo > 0 && d < lo) d = lo; if (hi < 0 && d > hi) d = lo > 0 ? (lo + hi) / 2 : hi; y[i] = b[i] + d; } p = d > 0 ? d : 0; m = d < 0 ? d : 0; } } };
  for (let it = 0; it < 110; it++) {
    if (it > 3) for (const r of R) if (r.busy) slope(r);
    for (const r of R) { if (it > 24 && !r.busy && !r.city) continue; const y = r.y, n = y.length; for (let q = 0; q < 2; q++) for (let i = q; i < n; i += 2) { if (r.fix[i] === r.fix[i]) { y[i] = r.fix[i]; continue; } const m = i === 0 ? y[1] : i === n - 1 ? y[n - 2] : (y[i - 1] + y[i + 1]) / 2; y[i] = Math.min(r.hi[i], Math.max(r.lo[i], m + (r.base[i] - m) * 0.02)); } }
    for (const [r, i, q, j] of join) { const a = r.fix[i] === r.fix[i], b = q.fix[j] === q.fix[j], v = a ? r.y[i] : b ? q.y[j] : (r.y[i] + q.y[j] * 2) / 3; if (!a) r.y[i] = v; if (!b) q.y[j] += (v - q.y[j]) * 0.5; }
    for (const c of cross) if (!c.up && c.r.city && c.q.city) { const a = c.r.fix[c.i] === c.r.fix[c.i], b = c.q.fix[c.j] === c.q.fix[c.j], v = a ? c.r.y[c.i] : b ? c.q.y[c.j] : (c.r.y[c.i] + c.q.y[c.j]) / 2; if (!a) c.r.y[c.i] = v; if (!b) c.q.y[c.j] = v; }
    for (const c of cross) if (c.up) { const [A, i, B, j] = c.up > 0 ? [c.r, c.i, c.q, c.j] : [c.q, c.j, c.r, c.i], e = CLEAR - (A.y[i] - B.y[j]); if (e > 0) { const af = A.fix[i] === A.fix[i], bf = B.fix[j] === B.fix[j]; for (let k = -2; k <= 2; k++) { if (!af && A.y[i + k] !== undefined) A.y[i + k] += e * (bf ? 1 : 0.6); if (!bf && B.y[j + k] !== undefined) B.y[j + k] -= e * (af ? 1 : 0.4); } } }
  }
  for (const c of cross) if (c.up) { const [A, i, B] = c.up > 0 ? [c.r, c.i, c.q] : [c.q, c.j, c.r], k = Math.ceil((B.hw + 4) / 0.6 / ST); for (let q = Math.max(0, i - k); q <= Math.min(A.x.length - 1, i + k); q++) A.br[q] = 1; }
  for (const r of R) for (let i = 0; i < r.y.length; i++) r.y[i] = Math.min(r.hi[i], Math.max(r.lo[i], r.y[i]));
  for (const r of R) { const y = smoothL(r.y, r.city ? 1 : 2); r.y = y.map((v, i) => Math.max(SEA + 1.2, v)); }
  // what cannot be reached at a grade a street could have is left out: with it the whole bridge it belongs to, and ends left hanging in the air
  const K = []; for (const r of R) {
    const n = r.y.length, cut = new Uint8Array(n); let any = false; for (let i = 1; i < n; i++) if (!(Math.abs(r.y[i] - r.y[i - 1]) < 0.17 * ST)) { cut[i] = cut[i - 1] = 1; any = true; }
    if (any) { for (let i = 1; i < n; i++) if (cut[i - 1] && r.br[i]) cut[i] = 1; for (let i = n - 2; i >= 0; i--) if (cut[i + 1] && r.br[i]) cut[i] = 1; const air = (i) => Math.abs(r.y[i] - r.base[i]) > 2.2; for (let i = 1; i < n; i++) if (cut[i - 1] && air(i)) cut[i] = 1; for (let i = n - 2; i >= 0; i--) if (cut[i + 1] && air(i)) cut[i] = 1; }
    for (let i = 0; i < n;) { if (cut[i]) { i++; continue; } let j = i; while (j < n && !cut[j]) j++; if (j - i > (r.city ? 1 : 5) || !any) K.push(any ? { ...r, tip: r.tip && r.tip.i >= i && r.tip.i < j ? { ...r.tip, i: r.tip.i - i } : null, x: r.x.slice(i, j), z: r.z.slice(i, j), f: r.f.slice(i, j), fl: r.fl.slice(i, j), p0: i ? null : r.p0, p1: j < n ? null : r.p1, O: r.O.slice(i, j), th: r.th.slice(i, j), y: r.y.slice(i, j), base: r.base.slice(i, j), br: r.br.slice(i, j), meet: r.meet.filter((m) => m.i >= i && m.i < j).map((m) => ({ ...m, i: m.i - i })) } : r); i = j; }
  }
  R.length = 0; K.forEach((r, id) => { r.id = id; r.len = r.x.length * ST; r.lo = r.hi = r.fix = null; R.push(r); }); indexPeels(rt); raise(rt, R);
  // which part belongs to which piece of the player's road
  rt.sideBy = new Map(); for (const r of R) if (!r.city) for (let i = 0; i < r.x.length - 1; i += 12) { const e = Math.min(r.x.length - 1, i + 12), m = Math.floor((i + e) / 2); let s = null, b = 1e18; const o = r.O[m]; if (o) s = o.s; else for (let q = 0; q < rt.n; q += 20) { const d = (rt.x[q] - r.x[m]) ** 2 + (rt.z[q] - r.z[m]) ** 2; if (d < b) { b = d; s = q * 2; } } const k = Math.floor(s / 100); (rt.sideBy.get(k) || rt.sideBy.set(k, []).get(k)).push([r, i, e]); }
}
// A town has no room for banks of earth: what climbs to a bridge there does so between walls. How far a road stands above the land around it, in metres, from about
// one metre on: r.ra for the streets, rt.upS (every 8 m) for the player's road
function raise(rt, R) {
  rt.upS = null; if (!rt.city) return; const w = (e, u) => e * ss(0.9, 1.7, e) * ss(0.25, 0.45, u); let any = false;
  for (const r of R) { r.ra = null; if (!r.city || r.cls === 'service') continue; const n = r.x.length, A = new Float32Array(n); let m = 0; for (let i = 0; i < n; i++) { if (r.br[i]) continue; const e = r.y[i] - r.base[i]; if (e > 0.9) { m = Math.max(m, A[i] = w(e, rt.city.w(r.x[i], r.z[i]))); } } if (m > 0.15) { const B = A.slice(); for (let i = 0; i < n; i++) if (r.br[i]) for (const k of [-1, 1, -2, 2]) if (A[i + k] > B[i]) B[i] = A[i + k]; r.ra = B; any = true; } }      // (it reaches a little way in under the bridge)
  const N = Math.floor(rt.len / 8) + 2, U = new Float32Array(N); for (let i = 0; i < N; i++) { const s = Math.min(rt.len, i * 8), u = rt.urb(s); if (u < 0.25 || rt.onBridge(s) || rt.inTunnel(s, 4) || rt.depth(s) > 0.05 || rt.plaza(s) > 0.02 || rt.village(s) > 0.02 || rt.lot(s) > 0.1) continue; let v = 0, c = 0; for (const sg of [1, -1]) { const p = rt.side(s, sg * (rt.asph(s) + 13)), q = rt.land.at(...rt.toMap(p[0], p[1])); if (q !== null) { v += q; c++; } } if (!c) continue; const e = rt.elev(s) - SEA - Math.max(3, v / c); if (e > 0.9) { U[i] = w(e, u); if (U[i] > 0.15) any = true; } }
  if (any) { const V = U.slice(); for (let i = 0; i < N; i++) if (rt.onBridge(i * 8)) for (const k of [-1, 1, -2, 2]) if (U[i + k] > V[i]) V[i] = U[i + k]; rt.upS = V; }
}
export const rise = (rt, s) => { const U = rt.upS; if (!U || s < 0 || s > rt.len) return 0; const f = s / 8, i = Math.min(U.length - 2, Math.floor(f)); return U[i] + (U[i + 1] - U[i]) * (f - i); };
// nodes for the ground (route.js asks what is near a point)
export function sideCells(rt) {
  const C = new Map(); for (const r of rt.others) for (let i = 0; i < r.x.length; i++) { const q = { x: r.x[i], z: r.z[i], sn: Math.sin(r.th[i]), cs: Math.cos(r.th[i]), y: r.y[i], sl: ((r.y[i + 1] ?? r.y[i]) - (r.y[i - 1] ?? r.y[i])) / ((i && i < r.x.length - 1 ? 2 : 1) * ST), w: r.hw + 0.7, br: r.br[i], ra: r.ra ? r.ra[i] : 0, id: r.id, s: i * ST, r, i }, k = Math.floor(q.x / 48) * 100003 + Math.floor(q.z / 48), c = C.get(k); if (c) c.push(q); else C.set(k, [q]); }
  return C;
}
// does another road's asphalt go on past the edge of the player's here, where a ramp leaves or joins? 0 no, 1 yes, 2 yes, and one may drive on it
export function besideAt(rt, s, sg) {      // 3: ... with a wedge between the two that one may drive over as well
  if (rt.gores?.length) for (const G of rt.gores) if (G.sg === sg) { const u = (s - G.q.s) * G.dir; if (u >= 0 && u <= G.n) return !G.r.city ? 1 : G.g[Math.floor(u)] > 0 ? 3 : 2; }
  const pe = peelAt(rt, s, sg); if (pe && pe[0] < 2.5 && pe[0] > 0.3 - 2 * pe[1].hw) return !pe[1].city ? 1 : pe[0] > 0.05 ? 3 : 2;
  if (!rt.seams?.length || rt.lay(rt.rampA, s) < 0.5) return 0; const M = rt._bs ??= new Map(), i = Math.round(s / 4), k = i * 2 + (sg > 0 ? 1 : 0); let v = M.get(k); if (v !== undefined) return v; v = 0; const s1 = i * 4;
  if (rt.seams.some((q) => Math.abs(q.s - s1) < 900)) { const p = rt.side(s1, sg * (rt.asph(s1) + 1)), y = rt.elev(s1), cx = Math.floor(p[0] / 48), cz = Math.floor(p[1] / 48); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const q of rt.cells2.get((cx + a) * 100003 + cz + b) || []) { if (Math.abs(q.y - y) > 1.2 || q.r.cls === 'service' || !q.r.nl) continue; const dx = p[0] - q.x, dz = p[1] - q.z; if (Math.abs(dx * q.sn + dz * q.cs) < ST * 0.6 && Math.abs(dx * q.cs - dz * q.sn) < q.w - 0.7) v = q.r.city ? 2 : Math.max(v, 1); } } M.set(k, v); return v;
}
// is there another road's asphalt at this spot and height?
export function covered(rt, x, z, y, id, notOwn = false, tol = 2.5, grow = 0) {
  const cx = Math.floor(x / 48), cz = Math.floor(z / 48), o = notOwn ? null : rt.ownAt2(x, z); if (o && Math.abs(o.lat) < rt.half(o.s, o.lat) - 0.3 - peelWide(rt, o.s, o.lat) && Math.abs(rt.elev(o.s) - y) < Math.min(3, tol + 0.5)) return true; if (o && rt.gores?.length) { const g = goreAt(rt, o.s, Math.sign(o.lat)); if (g !== null && Math.abs(o.lat) < rt.asph(o.s) + g + 0.3 && Math.abs(rt.elev(o.s) - y) < 1.5) return true; }
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const q of rt.cells2.get((cx + i) * 100003 + cz + j) || []) { if (q.id === id || Math.abs(q.y - y) > tol) continue; const dx = x - q.x, dz = z - q.z; if (Math.abs(dx * q.sn + dz * q.cs) < ST * 0.6 && Math.abs(dx * q.cs - dz * q.sn) < q.w - 0.9 + grow) return true; }
  return false;
}

// Does the road's deck go on here, on another one at the same height that leads the same way (his own, or a ramp)? Then there is no parapet between the two
function joined(rt, x, z, y, r, th) {
  const cx = Math.floor(x / 48), cz = Math.floor(z / 48), o = rt.ownAt2(x, z), sn = Math.sin(th), cs = Math.cos(th); if (o && Math.abs(rt.elev(o.s) - y) < 1.2) { const t = rt.heading(o.s) + (o.lat > 0 && Math.max(rt.lay(rt.divd, o.s), rt.lay(rt.motw, o.s)) > 0.5 ? Math.PI : 0), g = goreAt(rt, o.s, Math.sign(o.lat)); if ((Math.abs(o.lat) < rt.asph(o.s) + 0.2 || (g !== null && Math.abs(o.lat) < rt.asph(o.s) + g + 0.2)) && (!r.one || Math.cos(t - th) > -0.3)) return true; }
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const q of rt.cells2.get((cx + i) * 100003 + cz + j) || []) { if (q.id === r.id || Math.abs(q.y - y) > 1.1 || (r.one && q.r.one && q.sn * sn + q.cs * cs < -0.3)) continue; const dx = x - q.x, dz = z - q.z; if (Math.abs(dx * q.sn + dz * q.cs) < ST * 0.6 && Math.abs(dx * q.cs - dz * q.sn) < q.w - 0.7) return true; }
  return false;
}

// ... every two metres along a road, 1: open; no shreds of a wall in an opening and no holes in a wall. f: node and fraction
export function deckOpen(rt, r, f, sg) {
  const n = r.x.length, J = (r.jn ??= [1, -1].map((g) => { const A = new Uint8Array((n - 1) * 4); for (let k = 0; k < A.length; k++) { const i = k >> 2, t = (k % 4 + 0.5) / 4; if (!r.br[i] || !r.br[i + 1]) continue; const d = g * (r.hw + 0.55), x = r.x[i] + (r.x[i + 1] - r.x[i]) * t + Math.cos(r.th[i]) * d, z = r.z[i] + (r.z[i + 1] - r.z[i]) * t - Math.sin(r.th[i]) * d; if (joined(rt, x, z, r.y[i] + (r.y[i + 1] - r.y[i]) * t, r, r.th[i])) A[k] = 1; }
    for (const v of [0, 1]) for (let i = 0; i < A.length;) { let j = i; while (j < A.length && A[j] === A[i]) j++; if (A[i] === v && j - i < (v ? 2 : 5) && (v ? i > 0 && j < A.length : j - i < A.length)) A.fill(1 - v, i, j); i = j; } return A; }));
  return J[sg > 0 ? 0 : 1][Math.max(0, Math.min((n - 1) * 4 - 1, Math.floor(f * 4)))] === 1;
}

// the end of a ramp that lies wholly on the lanes of the road it leads to: that road is what one sees
export function under(rt, x, z, y, id) {
  const cx = Math.floor(x / 48), cz = Math.floor(z / 48), o = rt.ownAt2(x, z); if (o && Math.abs(o.lat) < rt.asph(o.s) - 0.2 && Math.abs(rt.elev(o.s) - y) < 0.7) return true;
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const q of rt.cells2.get((cx + i) * 100003 + cz + j) || []) { if (q.id === id || q.r.ramp || q.r.cls === 'service' || Math.abs(q.y - y) > 0.7) continue; const dx = x - q.x, dz = z - q.z; if (Math.abs(dx * q.sn + dz * q.cs) < ST * 0.6 && Math.abs(dx * q.cs - dz * q.sn) < q.w - 0.9) return true; }
  return false;
}

// ---------------------------------------------------------------- what is drawn, for one 100 m piece of the player's road
export function* buildSide(cy, rt, ci, add) {
  const L = rt.sideBy?.get(ci); if (!L) return; const M = cy.mats, G = { road: [], dirt: [], white: [], steel: [], post: [], concrete: [] };
  for (const [r, i0, i1] of L) {
    const n = i1 - i0 + 1, hw = r.hw, up = 0.02 + (r.id % 7) * 0.003, P = (i, d, h) => [r.x[i] + Math.cos(r.th[i]) * d, r.y[i] + h, r.z[i] - Math.sin(r.th[i]) * d];
    const strip = (out, a, b, prof, col = null, uv = null) => { const pos = [], idx = [], c = [], u = [], m = prof.length; for (let i = a; i <= b; i++) for (const [d, h, k] of prof) { pos.push(...P(i, d, h)); if (col) c.push(col[0] * k, col[1] * k, col[2] * k); u.push(...(uv ? uv(i, d) : [0, 0])); } for (let i = 0; i < b - a; i++) for (let q = 0; q < m - 1; q++) { const e = i * m + q, f = e + m; idx.push(e, f, e + 1, e + 1, f, f + 1); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); if (col) g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(idx); g.computeVertexNormals(); out.push(uv ? g : g.toNonIndexed()); };
    // beside a ramp of his that leaves this road or joins it: on top of the ramp, at its height, from the seam on; its paint as well (city.js does the same)
    const Zn = {}, Pf = (f, d) => { const i = Math.min(r.x.length - 2, Math.floor(f)), t = f - i, a = r.th[i] + wrapA(r.th[i + 1] - r.th[i]) * t; return [r.x[i] + (r.x[i + 1] - r.x[i]) * t + Math.cos(a) * d, r.y[i] + (r.y[i + 1] - r.y[i]) * t, r.z[i] + (r.z[i + 1] - r.z[i]) * t - Math.sin(a) * d]; }; if (r.sm) for (let i = i0; i < i1; i++) { const z = goreOf(rt, r, (r.x[i] + r.x[i + 1]) / 2, (r.z[i] + r.z[i + 1]) / 2, 44); if (z) Zn[i] = z; }
    const zAt = (z, f) => { const p = Pf(f, 0), o = rt.ownAt2(p[0], p[2]); return o ? [(o.s - z[0].q.s) * z[0].dir, o.s] : [99, 0]; }, H = (z, f, d, h) => { const v = Pf(f, d), o = rt.ownAt2(v[0], v[2]), u = o ? (o.s - z[0].q.s) * z[0].dir : 99; v[1] = hug(rt, v[0], v[2], v[1]) + h + 0.042 * (1 - Math.min(1, Math.max(0, (u - z[0].n - 8) / 36))); return v; };
    const zs = (out, z, f0, f1, D, h, uv = false) => { const m = D.length, p = [], u = [], x = []; for (const f of [f0, f1]) for (const d of D) { p.push(...H(z, f, d, h)); u.push(-d / 15.8, f * ST / 24); } for (let q = 0; q < m - 1; q++) x.push(q, q + m, q + 1, q + 1, q + m, q + m + 1); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(x); g.computeVertexNormals(); out.push(uv ? g : g.toNonIndexed()); };
    if (!r.sm) strip(G.road, i0, i1, [[-hw, up], [hw, up]], null, (i, d) => [-d / 15.8, i * ST / 24]); else for (let i = i0; i < i1;) { if (Zn[i]) { for (let k = 0; k < 4; k++) if (zAt(Zn[i], i + (k + 0.5) / 4)[0] > -3.4) zs(G.road, Zn[i], i + k / 4, i + (k + 1) / 4, [-1, -0.5, 0, 0.5, 1].map((e) => e * hw), up, true); i++; continue; } let j = i; while (j < i1 && !Zn[j]) j++; strip(G.road, i, j, [[-hw, up], [hw, up]], null, (q, d) => [-d / 15.8, q * ST / 24]); i = j; }
    const freeO = (f, d) => { const v = Pf(f, d); return !covered(rt, v[0], v[2], v[1], r.id, true); }; for (const k in Zn) { const i = +k, z = Zn[i], G0 = z[0], sr = -G0.sg * (Math.cos(r.th[i] - rt.heading(z[2].s)) > 0 ? 1 : -1); for (const sg of [1, -1]) for (let q = 0; q < 4; q++) { const f = i + (q + 0.5) / 4, [u, s] = zAt(z, f), g = sg === sr ? goreAt(rt, s, G0.sg) : null, over = g !== null && g < 0, w = over ? 0.14 : 0.08; if (u < -2.2 || (over && q > 1) || !freeO(f, sg * (hw - 0.3))) continue; zs(G.white, z, i + q / 4, i + (q + 1) / 4, [sg * (hw - 0.45) - w, sg * (hw - 0.45) + w], up + 0.02); } }
    const on = [], hid = {}; for (let i = i0; i <= i1; i++) on.push(r.br[i]); const cov = (i, d) => (hid[i + ',' + d] ??= covered(rt, ...P(i, d, 0).filter((_, k) => k !== 1), r.y[i], r.id) ? 2 : 1) === 2;
    const runs = (f) => { const o = []; let a = -1; for (let i = i0; i <= i1; i++) { const k = f(i); if (k && a < 0) a = i; if (a >= 0 && (!k || i === i1)) { const e = k ? i : i - 1; if (e > a) o.push([a, e]); a = -1; } } return o; };
    for (const sg of [1, -1]) {
      const dirt = [[hw - 0.05, 0.0, 0.8], [hw + 0.8, -0.03, 1], [hw + 1.8, -0.25, 1], [hw + 4, -1.5, 0.8]].map(([d, h, k]) => [d * sg, h, k]); if (sg < 0) dirt.reverse(); dirt.reverse(); dirt.reverse();
      const wd = (i) => r.peel && sg === r.pn[i] && r.pg[i] < 3.6; for (const [a, b] of runs((i) => !wd(i) && !r.br[i] && !cov(i, sg * (hw + 1)))) { const near = (i) => cov(i, sg * (hw + 2.4)) || cov(i, sg * (hw + 3.8)); for (let i = a; i < b;) { const w = near(i) || near(i + 1); let j = i + 1; while (j < b && (near(j) || near(j + 1)) === w) j++; strip(G.dirt, i, j, w ? dirt.map(([d, h, k]) => [sg * (hw + (Math.abs(d) - hw) * 0.28), h, k]) : dirt, [0.42, 0.385, 0.32], (q, d) => [d / 5, q * ST / 5]); i = j; } }      // (short beside another road)
      for (const [a, b] of runs((i) => !(Zn[i] || (Zn[i - 1] && Zn[i + 1])) && !cov(i, sg * (hw - 0.4)))) strip(G.white, a, b, [[sg * (hw - 0.45) - 0.08, up + 0.02], [sg * (hw - 0.45) + 0.08, up + 0.02]]);
      if (r.ramp || r.cls === 'motorway' || r.cls === 'trunk') for (const [a, b] of runs((i) => !wd(i) && !(r.peel && r.pg[i] < 2.7) && !r.br[i] && !cov(i, sg * (hw + 0.6)) && !cov(i, sg * (hw + 2.2)))) { strip(G.steel, a, b, [[sg * (hw + 0.6), 0.46], [sg * (hw + 0.52), 0.6], [sg * (hw + 0.6), 0.75]]); for (let i = a; i <= b; i++) { const p = P(i, sg * (hw + 0.7), 0.25), g = new THREE.BoxGeometry(0.12, 1, 0.12); g.deleteAttribute('uv'); g.translate(...p); G.post.push(g.toNonIndexed()); } }
      for (const [a, b] of runs((i) => r.br[i] && !cov(i, sg * (hw + 0.6)))) strip(G.concrete, a, b, [[sg * (hw + 0.75), -1.35], [sg * (hw + 0.75), 0.95], [sg * (hw + 0.4), 0.95], [sg * (hw + 0.25), 0.0]]);
    }
    yield 'side roads';
    const lanes = r.ramp && !r.nl ? [] : r.nl > 1 && r.one ? Array.from({ length: r.nl - 1 }, (_, k) => 3.5 * (k + 1) - 1.75 * r.nl) : r.one ? (hw > 6 ? [-2, 1.7] : hw > 4 ? [0] : []) : hw > 7 ? [-3.6, 0, 3.6] : [0];
    for (const d of lanes) for (let i = i0; i < i1; i += 2) if (Zn[i]) { if (zAt(Zn[i], i)[0] > -2.2 && freeO(i + 0.3, d)) zs(G.white, Zn[i], i, i + 0.45, [d - 0.07, d + 0.07], up + 0.02); } else if (!cov(i, d)) strip(G.white, i, i + 1, [[d - 0.07, up + 0.02], [d + 0.07, up + 0.02]]);
    if (r.bar && r.one) for (const [a, b] of runs((i) => !r.br[i] && cov(i, hw + 2.4))) strip(G.concrete, a, b, [[hw + 0.35 - 0.42, 0.03], [hw + 0.35 - 0.3, 0.28], [hw + 0.35 - 0.11, 0.82], [hw + 0.35 + 0.11, 0.82], [hw + 0.35 + 0.3, 0.28], [hw + 0.35 + 0.42, 0.03]]);      // the two carriageways side by side: the barrier between them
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
export function closures(rt, s0, s1) { const o = []; for (const r of rt.others || []) if (!r.city) for (const m of r.meet) if (m.how === 'level' && m.s >= s0 && m.s < s1) o.push({ s: m.s, w: (r.hw + 1) / m.sin }); return o; }
export const openAt = (rt, s) => { const L = (rt._lv ??= closures(rt, -1e9, 1e9).sort((a, b) => a.s - b.s)); let a = 0, b = L.length; while (a < b) { const m = (a + b) >> 1; if (L[m].s + 16 < s) a = m + 1; else b = m; } for (; a < L.length && L[a].s - 16 < s; a++) if (Math.abs(L[a].s - s) < L[a].w) return true; return false; };

// where one can turn off into a town street: is the edge of the road open here, on this side (+1 left)?
export function streetOpen(rt, s, sg) {
  if (rt.snk && rt.depth(s) > 0.5) return false;
  const G = (rt._so ??= (() => { const M = new Map(); for (const r of rt.others || []) if (r.city) for (const m of r.meet) if (m.how === 'level') { const w = Math.min(16, (r.hw + 2.2) / Math.max(0.42, m.sin)); for (let k = Math.floor((m.s - w) / 50); k <= Math.floor((m.s + w) / 50); k++) (M.get(k) || M.set(k, []).get(k)).push([m.s, w, m.end ? m.side : 0]); } return M; })()).get(Math.floor(s / 50));
  if (G) for (const [a, w, side] of G) if (Math.abs(a - s) < w && (!side || side === sg)) return true; return false;
}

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
