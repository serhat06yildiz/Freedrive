// Where a road parts from the player's road without his taking it, or runs into it: an exit, an entry, the side road of a boulevard. On the map the two are
// thin lines that touch at a point. Built, the main road keeps its lanes; the branch begins as lanes of its own at the edge, runs along for a while,
// and then the two drift apart with a hatched wedge between them and a crash cushion at its tip.
import * as THREE from 'three';

const ST = 8, GORE = 2.5;                     // metres between the points of a side road; how wide the hatched wedge grows
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const BIG = /^(motorway|trunk|primary|secondary|tertiary)$/;

const isDiv = (rt, s) => rt.lay(rt.divd, s) > 0.5 || rt.lay(rt.motw, s) > 0.5;
const mid = (rt, s) => (isDiv(rt, s) ? Math.max(1.6 * rt.lay(rt.motw, s), 1.1 * rt.lay(rt.divd, s)) + 1.75 * rt.lay(rt.lan, s) : 0);      // from the centre line to the middle of one carriageway
const line = (rt, s) => rt.asph(s) - 0.75 - 1.6 * rt.lay(rt.motw, s);                                                                      // ... to the white line at its edge
const oppAt = (rt, s) => (rt.oppA ? rt.oppA[Math.max(0, Math.min(rt.oppA.length - 1, Math.round(s / 20)))] : NaN);
const dense = (L) => { const o = [L[0]]; for (let i = 1; i < L.length; i++) { const a = L[i - 1], b = L[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]), m = Math.max(1, Math.ceil(l / 6)); for (let k = 1; k < m; k++) o.push([a[0] + (b[0] - a[0]) * k / m, a[1] + (b[1] - a[1]) * k / m, a[2] && b[2] ? 1 : 0, a[3] && b[3] ? 1 : 0]); o.push(b); } return o; };

// out: the lines of layLines, [{ cls, ramp, one, city, L: [[x, z, bridge, tunnel]] }]; those that part or join are given their new course near his road
export function peelOff(rt, out) {
  const up = (s) => [-14, 0, 14].some((d) => rt.lay(rt.upA, s + d) > 0.3), P = rt.peels = [], own = (p) => { const o = rt.ownAt(p[0], p[1]); if (!o) return null; const dx = p[0] - o.x, dz = p[1] - o.z; return { s: o.s + dx * o.sn + dz * o.cs, lat: dx * o.cs - dz * o.sn, o }; }; if (rt.len < 300) return P;
  // streets that meet his road at an angle: no extra lane runs on across their mouths
  const J = []; for (const r of out) { if (r.cls === 'service') continue; let l = null; for (let i = 0; i < r.L.length; i++) { const p = r.L[i], a = own(p), b = r.L[i ? i - 1 : 1], end = i === 0 || i === r.L.length - 1; if (!a) { l = null; continue; } const L = Math.hypot(p[0] - b[0], p[1] - b[1]) || 1, sin = Math.abs((p[0] - b[0]) * a.o.cs - (p[1] - b[1]) * a.o.sn) / L; if (sin > 0.5 && !p[2]) { if (end && Math.abs(a.lat) < rt.asph(a.s) + 14) J.push([a.s, isDiv(rt, a.s) ? Math.sign(a.lat) : 0]); else if (l && l.lat * a.lat < 0 && Math.abs(l.s - a.s) < 60) J.push([(a.s + l.s) / 2, 0]); } l = a; } }
  const C = []; for (const r of out) {
    if (!(r.one || r.ramp) || r.L.length < 2 || !(r.ramp || BIG.test(r.cls) || (r.city && r.cls === 'minor'))) continue; let D = null;
    for (const e of [0, 1]) {
      const p = r.L[e ? r.L.length - 1 : 0], a = own(p); if (!a || p[3] || Math.abs(a.lat) > 60 || a.s < 60 || a.s > rt.len - 60 || (up(a.s) && !(p[2] && r.L[e ? r.L.length - 2 : 1][2])) || [-30, -15, 0, 15, 30].some((d) => Math.abs(rt.curvature(a.s + d)) > 1 / 42) || (rt.seams || []).some((q) => Math.abs(q.s - a.s) < (rt.lay(rt.uniw, a.s) > 0.5 ? 320 : 16))) continue;
      D ??= dense(r.L); let q0 = 0; const N = D.length, id = (k) => (e ? N - 1 - k : k), t = D[id(Math.min(7, N - 1))], tl = Math.hypot(t[0] - p[0], t[1] - p[1]) || 1; q0 = (t[0] - p[0]) * a.o.sn + (t[1] - p[1]) * a.o.cs; if (Math.abs(q0) / tl < (r.cls === 'minor' ? 0.88 : 0.8)) { if (!r.ramp) continue; const v = D[id(Math.min(3, N - 1))], vl = Math.hypot(v[0] - p[0], v[1] - p[1]) || 1, w = (v[0] - p[0]) * a.o.sn + (v[1] - p[1]) * a.o.cs; if (Math.abs(w) / vl < (up(a.s) ? 0.68 : 0.86)) continue; q0 = w; }      // (a tight loop has turned away soon, but begins along the road)
     
      const q = Math.sign(q0), same = e ? q < 0 : q > 0, uni = rt.lay(rt.uniw, a.s) > 0.5, div = isDiv(rt, a.s); if (uni && !same) continue;
      let lo = 0; const d0 = (s) => (div ? (same ? -mid(rt, s) : mid(rt, s)) : 0), m0 = (s) => { if (!div || same) return d0(s); const v = oppAt(rt, s); if (v === v) lo = v - mid(rt, s); return lo; };      // the middle of the carriageway it belongs to: as drawn, and on the map
      if (div && !same && !(oppAt(rt, a.s) === oppAt(rt, a.s))) continue; if (Math.abs(a.lat - m0(a.s)) > 7) continue;
      // along it for as long as it runs beside his road
      const W = []; let u = 0, last = p, sl = a.s, whole = true; for (let k = 0; k < N && u < 760; k++) { const c = D[id(k)], b = own(c); u += Math.hypot(c[0] - last[0], c[1] - last[1]); if (k) { const h = D[id(Math.min(N - 1, k + 4))], j = h === c ? last : c, l = Math.hypot(h[0] - j[0], h[1] - j[1]); if (!b || (l > 0.5 && u > 14 && Math.abs((h[0] - j[0]) * b.o.cs - (h[1] - j[1]) * b.o.sn) / l > 0.45) || (b.s - sl) * q < -1.5 || Math.abs(b.lat) > 70 || (rt.seams || []).some((z) => (z.s - a.s) * (z.s - b.s) < 0)) { whole = false; break; } sl = b.s; } W.push({ u, s: b.s, lat: b.lat, rel: b.lat - m0(b.s), c }); last = c; }
      const kp = W.findIndex((w) => Math.abs(w.rel) > 3); if (kp < 0 || W[kp].u > 170) continue; const sg = Math.sign(W[kp].rel); if (!uni && sg !== (same ? -1 : 1)) continue;
      let uM = W[W.length - 1].u; if (whole && W.length === N) { const z = own(D[id(N - 1)]); if (z && Math.abs(z.lat) < rt.asph(z.s) + 3 && !up(z.s)) uM *= 0.5; }
      const x0 = W.findIndex((w) => up(w.s) && w.u > 60 && Math.abs(w.rel) > 3); if (x0 > 0) uM = Math.min(uM, W[x0].u);      // from there on they lie one above the other
      if (r.n === undefined) { const V = []; for (const w of W) if (w.u > 24 && w.u < 260) { const v = rt.lanesAt?.(w.c, D[Math.min(N - 1, id(W.indexOf(w)) + 1)], D[Math.max(0, id(W.indexOf(w)) - 1)]); if (v) V.push(v); } V.sort((x, y) => x - y); r.n = V.length ? Math.min(4, V[V.length >> 1]) : r.ramp || r.cls === 'tertiary' || r.cls === 'minor' ? 1 : 2; r.hwP = r.n > 1 ? 1.75 * r.n + 0.75 : r.ramp ? 3.6 : r.cls === 'minor' ? 2.9 : 3.4; }
      C.push({ r, e, D, W, uM, a, q, sg, same, div, d0, m0, s0: a.s });
    }
  }
  for (const c of C) {
    const { r, e, W, a, q, sg, s0 } = c, hw = r.hwP, half = hw - 0.45, del = c.div && !c.same ? c.d0(s0) - c.m0(s0) : 0, far = Math.min(c.uM * 0.92, Math.max(140, Math.abs(del) * 14)); if (Math.abs(del) / Math.max(1, far) > 0.3) continue;
    // lanes that end for the main road right here are the ones that leave with the branch: they are there already
    const e1 = line(rt, s0 + q * 90), drop = line(rt, s0 - q * 90) - e1 > 2, base = (s, u) => (drop && u < 90 ? Math.min(line(rt, s), e1) : line(rt, s)), full = (s, u) => base(s, u) + half;
    const big = rt.lay(rt.motw, s0) > 0.5; let [A, T] = r.cls === 'minor' ? [16, 34] : big ? [170, 80] : up(s0) ? [26, 40] : [90, 60], room = Math.min(q > 0 ? s0 - 30 : rt.len - 30 - s0, 900); for (const [s, side] of J) { const d = (s0 - s) * q; if (d > 4 && (!side || side === sg)) room = Math.min(room, d - 14); } for (const z of C) if (z !== c && z.sg === sg) { const d = (s0 - z.s0) * q; if (d > 1 && z.q !== q) room = Math.min(room, d / 2); } for (const z of rt.seams || []) { const d = (s0 - z.s) * q; if (d > 0) room = Math.min(room, d - 20); }
    if (room < A + T) { const f = Math.max(0, room) / (A + T); A *= f; T = Math.max(24, T * f); }
    const G = []; let part = null; const put = (s, u, c0, m) => { const w = rt.side(s, sg * c0), g = c0 - hw - rt.asph(s); if (u > 0 && g > 1.05) part ??= s; else if (g < 0.8) part = null; G.push([w[0], w[1], m ? m[2] : 0, m ? m[3] : 0, g < 4 ? 1 : 0, 1]); }, K = Math.ceil((A + T) / ST); for (let k = K; k >= 1; k--) { const u = -k * ST, s = s0 + q * u; put(s, u, full(s, u) - (2 * hw + 0.6) * (1 - ss(-(A + T), -A, u)), null); }
    let k = 0, ok = false, res = 0; for (; k < W.length && W[k].u <= c.uM + 0.1; k++) { const w = W[k], g = 1 - ss(0, far, w.u), b = sg * (w.lat + (del ? (c.d0(w.s) - c.m0(w.s)) * g : 0)), f = full(w.s, w.u), d = b - f, y = d < -3 ? f : d < 3 ? f + (d + 3) ** 2 / 12 : b; res = y - sg * w.lat; put(w.s, w.u, y, w.c); if (w.u >= far && d >= 3) { ok = true; break; } }
    if (!ok) k = Math.min(k, W.length) - 1; if (k < 2) continue;
    // still to one side of where the map has it: over to there on the next stretch
    if (Math.abs(res) > 0.3) { const D = c.D, N = D.length, at = (j) => D[e ? N - 1 - j : j], L = [0]; for (let j = k + 1; j < N && L[L.length - 1] < 64; j++) L.push(L[L.length - 1] + Math.hypot(at(j)[0] - at(j - 1)[0], at(j)[1] - at(j - 1)[1])); const l = L[L.length - 1]; if (Math.abs(res) > 1.2 + l * 0.16) continue; const o = rt.ownAt(at(k)[0], at(k)[1]); if (o) for (let j = 1; j < L.length - 1; j++) { const p = at(k + j), g = sg * res * (1 - ss(0, l, L[j])); const w = [p[0] + o.cs * g, p[1] - o.sn * g], z = own(w); G.push([...w, p[2], p[3], z && Math.abs(z.lat) - hw - rt.asph(z.s) < 4 && !up(z.s) ? 1 : 0, 1]); } k += L.length - 2; }
    r.pk = true; r[e ? 'gT' : 'gH'] = G; r[e ? 'kT' : 'kH'] = k; r.D = c.D; const p = { s: s0, sg, q, same: c.same, hw, up: up(s0), city: !!r.city, part: part ?? W[Math.min(k, W.length - 1)].s,      // from here on there is room for a wall between the two
       a: Math.min(s0 - q * (A + T), W[Math.min(k, W.length - 1)].s), b: Math.max(s0 - q * (A + T), W[Math.min(k, W.length - 1)].s) }; r[e ? 'p1' : 'p0'] = p; (r.pz ??= []).push(p); P.push(p);
  }
  for (const r of out) if (r.pk) { const N = r.D.length, i0 = r.gH ? r.kH + 1 : 0, i1 = r.gT ? N - 1 - r.kT - 1 : N - 1; r.L = [...(r.gH || []), ...(i1 >= i0 ? r.D.slice(i0, i1 + 1) : []), ...(r.gT ? r.gT.slice().reverse() : [])]; r.D = r.gH = r.gT = null; }
  return P;
}
// Is this piece of a line (going the same way or against) the road he drives on, or the other half of it, which Route draws? lat: seen from his road
export function isOwn(rt, s, lat, same) { if (!isDiv(rt, s)) return Math.abs(lat) < rt.asph(s) + 6; const m = mid(rt, s); if (same) return Math.abs(lat + m) < 8; const v = oppAt(rt, s); return v === v ? Math.abs(lat - (v - m)) < 7 || (lat > 0 && lat < v - m) : lat > 0; }

// a branch that parts up on a bridge stays up there with his road
export const upThere = (r, s) => !!r.pz && r.pz.some((p) => p.up && Math.abs(p.s - s) < 220);
// His road goes down into an underpass while the branch stays up: there has to be room for the wall between them
export function makeRoom(rt, R) {
  if (!rt.snk && !rt.lf) return; for (const r of R) { if (!r.peel) continue; const n = r.x.length, A = new Float64Array(n); let any = false; for (let i = 0; i < n; i++) { const o = r.O[i]; if (!o || !r.fl[i] || Math.max(rt.depth(o.s), rt.lift(o.s)) < 0.2 || upThere(r, o.s)) continue; const lat = (r.x[i] - o.x) * o.cs - (r.z[i] - o.z) * o.sn, d = rt.asph(o.s) + 1.9 + r.hw - Math.abs(lat); if (d > 0) { A[i] = d; any = true; } }
    if (!any) continue; const B = A.slice(); for (let i = 1; i < n; i++) B[i] = Math.max(B[i], B[i - 1] - 0.55); for (let i = n - 2; i >= 0; i--) B[i] = Math.max(B[i], B[i + 1] - 0.55); for (let i = 0; i < n; i++) if (B[i] > 0 && r.O[i]) { const o = r.O[i], g = Math.sign((r.x[i] - o.x) * o.cs - (r.z[i] - o.z) * o.sn) || -1; r.x[i] += o.cs * g * B[i]; r.z[i] -= o.sn * g * B[i]; } }
}
// How far the two edges are apart, every 4 m along his road: [gap (below zero: still, or already, partly under it), the branch, its node]
export function indexPeels(rt) {
  const M = rt.pkG = new Map(), W = rt.pkW = new Map(), S = rt.pkS = new Map(); rt.noses = [];
  for (const r of rt.others) { if (!r.peel) continue; const n = r.x.length; r.pg = new Float32Array(n).fill(1e3); r.pn = new Int8Array(n); let a = null; for (let i = 0; i < n; i++) { const o = r.O[i]; if (!o || !(r.pz || []).some((p) => o.s > p.a - 24 && o.s < p.b + 70)) { a = null; continue; } const dx = r.x[i] - o.x, dz = r.z[i] - o.z, s = o.s + dx * o.sn + dz * o.cs, lat = dx * o.cs - dz * o.sn, b = { s, lat, g: Math.abs(lat) - r.hw - rt.asph(s), i }; if (b.g > 16 || b.g < -2 * r.hw - 4) { a = null; continue; } b.dy = rt.elev(s) + rt.depth(s) - r.y[i]; const off = Math.abs(b.dy) > (rt.lift(s) > 0.05 && !upThere(r, s) ? 0.22 : 0.6); if (!off) r.pg[i] = b.g; b.off = off; r.pn[i] = -Math.sign(lat) * (Math.cos(r.th[i]) * o.cs + Math.sin(r.th[i]) * o.sn > 0 ? 1 : -1);
    if (a && Math.abs(b.s - a.s) < 20) { const [p, q] = a.s < b.s ? [a, b] : [b, a]; for (let k = Math.ceil(p.s / 4); k * 4 <= q.s; k++) { const t = (k * 4 - p.s) / (q.s - p.s || 1), la = p.lat + (q.lat - p.lat) * t, key = k * 2 + (la > 0 ? 1 : 0), g = Math.abs(la) - r.hw - rt.asph(k * 4), old = M.get(key); if (g > 0.4 && g < 9 && !(S.get(key)?.[0] < g)) S.set(key, [g, p.dy + (q.dy - p.dy) * t]); if (a.off || b.off) continue; if (!old || Math.abs(g) < Math.abs(old[0])) M.set(key, [g, r, p.i]); } } a = b; } }
  // the tip of each wedge, and in the country, where the branch is only to look at, how far one may drift onto its lanes before the row of posts leads back
  layGores(rt);
  // (outside the towns that road is only to look at: whoever is still on its lanes is led over to the ramp by the row of posts)
  for (const G of rt.gores) if (!G.r.city) for (let u = 0; u <= G.n; u += 2) { const k = Math.round((G.q.s + G.dir * u) / 4) * 2 + (G.sg > 0 ? 1 : 0), w = Math.max(0, G.g[u] + 2 * G.r.hw - 0.7) * Math.min(1, (G.n - u) / Math.max(24, Math.min(60, G.n * 0.8))); W.set(k, Math.max(W.get(k) || 0, w)); }
  for (const G of rt.gores) { const u = G.n, g = G.g[u] ?? 0; if (g < 0.9) continue; const s = G.q.s + G.dir * u, y = rt.elev(s); if (rt.depth(s) > 0.2 || rt.inTunnel(s, 6)) continue; const w = rt.side(s, G.sg * (rt.asph(s) + g / 2)); rt.noses.push({ s, d: rt.asph(s) + g / 2, sg: G.sg, q: G.dir, city: !!G.r.city, in: G.dir > 0, x: w[0], z: w[1], y, w: g, deck: !!rt.onBridge(s) }); }
  for (const p of rt.peels || []) { let sN = null; const k0 = Math.round(p.s / 4), sd = p.sg > 0 ? 1 : 0; for (let k = 0; k < 170; k++) { const v = M.get((k0 + k * p.q) * 2 + sd); if (!v) { if (k > 2 && sN === null) break; continue; } if (v[0] >= GORE - 0.45) { sN = (k0 + k * p.q) * 4; break; } if (v[0] > 0.9 && Math.max(rt.depth((k0 + k * p.q + p.q * 3) * 4), rt.lift((k0 + k * p.q + p.q * 3) * 4)) > 0.05) { sN = (k0 + k * p.q) * 4; break; } }
    if (sN !== null && rt.depth(sN) < 0.2 && !rt.inTunnel(sN, 6)) { const y = rt.elev(sN), gw = Math.max(0.5, M.get(Math.round(sN / 4) * 2 + sd)[0] / 2), w = rt.side(sN, p.sg * (rt.asph(sN) + gw)); rt.noses.push({ s: sN, d: rt.asph(sN) + gw, sg: p.sg, q: p.q, city: p.city, in: p.same ? p.q > 0 : p.q < 0, x: w[0], z: w[1], y, w: 2 * gw, deck: !!rt.onBridge(sN) }); }
    if (!p.city && p.b !== undefined) { const end = sN ?? p.s + p.q * 60; for (let k = Math.floor(p.a / 4); k <= p.b / 4; k++) { const v = M.get(k * 2 + sd); if (!v || v[0] > GORE + 0.6) continue; const w = v[0] + 2 * p.hw - 0.7, d = (end - k * 4) * p.q; W.set(k * 2 + sd, Math.max(0, w) * Math.min(1, Math.max(0, d / 45))); } } }
}
// The place where a ramp and the big road it leaves or joins drift apart (Route._seamsAt; there the big road is the other one, laid beside his): how wide the
// opening between the two edges is, metre by metre from the seam on. [{ q: the seam, r: that road, sg: on which side of the ramp it lies, dir: +1 leaving, -1 joining,
// g: [gap; below zero they still overlap], n: metres to the tip }]
const NOSE = 1.9;
export function layGores(rt) {
  const O = rt.gores = []; for (const q of rt.seams || []) {
    const dir = q.out ? 1 : -1, cut = (r, s) => { const p = rt.pos(s), t = rt.heading(s), sn = Math.sin(t), cs = Math.cos(t); let o = null, a0 = 0, l0 = 0; for (let i = 0; i < r.x.length; i++) { const dx = r.x[i] - p[0], dz = r.z[i] - p[1], a = dx * sn + dz * cs, l = dx * cs - dz * sn; if (i && a * a0 <= 0 && a !== a0 && Math.abs(l) < 60 && Math.abs(l0) < 60) { const f = a0 / (a0 - a), lat = l0 + (l - l0) * f, c = Math.cos(Math.atan2(r.x[i] - r.x[i - 1], r.z[i] - r.z[i - 1]) - t); if ((r.one ? c : Math.abs(c)) > 0.4 && (!o || Math.abs(lat - q.side * q.o) < Math.abs(o.lat - q.side * q.o))) o = { lat, c: Math.abs(c), y: r.y[i - 1] + (r.y[i] - r.y[i - 1]) * f }; } a0 = a; l0 = l; } return o; };
    let r = null, b = 5; for (const e of rt.others) if (e.sm?.includes(q)) { const c = cut(e, q.s + dir * 4); if (c && Math.abs(c.lat - q.side * q.o) < b) { b = Math.abs(c.lat - q.side * q.o); r = e; } } if (!r) continue;
    const G = { q, r, sg: q.side, dir, g: [], n: 0 }; for (let u = 0; u < 420; u++) { const s = q.s + dir * (u + 0.5); if (s < 4 || s > rt.len - 4 || (rt.seams.some((z) => z !== q && (z.s - q.s) * (z.s - s) < 0))) break; const c = cut(r, s); if (!c || Math.abs(c.y - rt.elev(s)) > 1.1) break; const g = c.lat * q.side - r.hw / c.c - rt.asph(s); G.g.push(g); G.n = u; if (g > NOSE) break; }
    if (G.n > 6) O.push(G);
  }
}
// the gap at s: below zero they overlap, null: no such place on this side
export function goreAt(rt, s, sg = 0) { for (const G of rt.gores || []) { if (sg && G.sg !== sg) continue; const u = (s - G.q.s) * G.dir - 0.5; if (u < -0.5 || u > G.n) continue; const i = Math.max(0, Math.min(G.n - 1, Math.floor(u))), a = G.g[i], b = G.g[i + 1] ?? a; return a + (b - a) * Math.min(1, Math.max(0, u - i)); } return null; }
// is this spot of his ramp under the asphalt of the road beside it? (d: metres to the left)
export function overlaid(rt, s, d) { for (const sg of [1, -1]) { const g = goreAt(rt, s, sg); if (g !== null && d * sg > g + rt.asph(s) - 0.05) return true; } return false; }
// Which of these places does this piece of the big road belong to? [the place, metres from the seam], or null
export function goreOf(rt, r, x, z, more = 0) { if (!r.sm || !rt.gores?.length) return null; const o = rt.ownAt2(x, z); if (!o) return null; for (const G of rt.gores) if (G.r === r) { const u = (o.s - G.q.s) * G.dir; if (u > -14 && u < G.n + more) return [G, u, o]; } return null; }
// its surface there: one with his road's
export function hug(rt, x, z, y) { const o = rt.ownAt2(x, z); if (!o) return y; const e = Math.abs(o.lat) - rt.asph(o.s), d = rt.elev(o.s) - y; return e > 7 || Math.abs(d) > 1 ? y : y + d * (1 - ss(1, 7, e)) * (1 - ss(0.25, 1, Math.abs(d))); }
// ... and beside a branch that has parted already, whatever the height it lies at: [gap, how much lower it lies]
export const partedAt = (rt, s, sg) => (rt.pkS ? rt.pkS.get(Math.round(s / 4) * 2 + (sg > 0 ? 1 : 0)) : undefined);
export const peelAt = (rt, s, sg) => (rt.pkG ? rt.pkG.get(Math.round(s / 4) * 2 + (sg > 0 ? 1 : 0)) : undefined);
// country: metres of the branch's asphalt that belong to his road here
export function peelWide(rt, s, sg) { const W = rt.pkW; if (!W || !W.size) return 0; const f = s / 4, k = Math.floor(f), g = sg > 0 ? 1 : 0, a = W.get(k * 2 + g) || 0, b = W.get(k * 2 + 2 + g) || 0; return a + (b - a) * (f - k); }

// ---------------------------------------------------------------- the wedge: asphalt, white hatching, the cushion at its tip
export function* buildGore(cy, rt, s0, s1, L, add) {
  if (!rt.pkG?.size && !rt.gores?.length) return; const pos = [], uv = [], idx = []; let n = 0; const M = cy.mats;
  const Y = (v, s) => rt.elev(s), quad = (out, a, b, c, d) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...d], 3)); g.computeVertexNormals(); if (g.attributes.normal.getY(0) < 0) { g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...c, ...b, ...a, ...d, ...c], 3)); g.computeVertexNormals(); } out.push(g); };
  for (const sg of [1, -1]) for (let k = Math.round(s0 / 4); k < Math.round(s1 / 4); k++) {
    const A = rt.pkG.get(k * 2 + (sg > 0 ? 1 : 0)), B = rt.pkG.get(k * 2 + 2 + (sg > 0 ? 1 : 0)); if (!A || !B || A[1] !== B[1] || Math.max(A[0], B[0]) < 0.02 || Math.min(A[0], B[0]) > GORE || rt.depth(k * 4) > 0.2 || rt.depth(k * 4 + 4) > 0.2) continue;
    const at = (f, d, h) => { const s = (k + f) * 4, w = rt.side(s, sg * (rt.asph(s) + d)); return [w[0], Y(A, s) + h, w[1]]; }, ga = Math.max(0, A[0]), gb = Math.max(0, B[0]), g = (f) => ga + (gb - ga) * f;
    { const o = sg > 0 ? [at(0, -0.3, 0.012), at(1, -0.3, 0.012), at(1, gb + 0.3, 0.012), at(0, ga + 0.3, 0.012)] : [at(0, ga + 0.3, 0.012), at(1, gb + 0.3, 0.012), at(1, -0.3, 0.012), at(0, -0.3, 0.012)]; for (const p of o) pos.push(...p); const h0 = rt.asph(k * 4), h1 = rt.asph(k * 4 + 4); for (const [d, f] of sg > 0 ? [[h0 - 0.3, 0], [h1 - 0.3, 1], [h1 + gb + 0.3, 1], [h0 + ga + 0.3, 0]] : [[h0 + ga + 0.3, 0], [h1 + gb + 0.3, 1], [h1 - 0.3, 1], [h0 - 0.3, 0]]) uv.push(-sg * d / 15.8, (k + f) * 4 / 24); idx.push(n, n + 2, n + 1, n, n + 3, n + 2); n += 4; }
    // hatching, slanting away from the direction of travel
    const w = (g(0) + g(1)) / 2; if (w > 0.35 && w < GORE + 0.2) { const d = sg < 0 ? 1 : -1, sl = Math.min(0.5, w * 0.16); quad(L.white, at(0.5 - d * sl - 0.07, 0.02, 0.045), at(0.5 + d * sl - 0.07, w - 0.02, 0.045), at(0.5 + d * sl + 0.07, w - 0.02, 0.045), at(0.5 - d * sl + 0.07, 0.02, 0.045)); }
  }
  if (n) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); const p = g.attributes.normal; if (p.getY(0) < 0) { g.setIndex(idx.map((_, i) => idx[i - (i % 3) + [0, 2, 1][i % 3]])); g.computeVertexNormals(); } add(g, M.road, false, 2); }
  yield 'gore';
  // where he leaves or joins a big road: the same wedge, between its edge and his
  for (const G of rt.gores || []) { const Q = G.q, sg = G.sg, a = G.g.findIndex((g) => g > 0); if (a < 0) continue; const U = (u) => Q.s + G.dir * u, at = (u, d, h) => { const s = U(u), w = rt.side(s, sg * (rt.asph(s) + d)); return [w[0], rt.elev(s) + h, w[1]]; }, gp = (u) => Math.max(0, goreAt(rt, U(u), sg) ?? G.g[G.n]); const P = [], V = [], I = []; let m = 0, last = false;
    for (let u = Math.max(0.5, a - 1); u <= G.n + 0.5; u += 0.5) { const s = U(u); if (s < s0 || s >= s1 + 0.5) { last = false; continue; } const g = gp(u), h = rt.asph(s); for (const d of [-0.3, g + 0.35]) { P.push(...at(u, d, 0.036)); V.push(-sg * (h + d) / 15.8, s / 24); } if (last) { const o = m - 2; if (sg * G.dir > 0) I.push(o, m, o + 1, o + 1, m, m + 1); else I.push(o, o + 1, m, o + 1, m + 1, m); } last = true; m += 2; }
    if (I.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(V, 2)); g.setIndex(I); g.computeVertexNormals(); if (g.attributes.normal.getY(0) < 0) { g.setIndex(I.map((_, i) => I[i - (i % 3) + [0, 2, 1][i % 3]])); g.computeVertexNormals(); } add(g, M.road, false, 2); }
    for (let u = a + 1.5; u < G.n; u += 2.4) { const s = U(u); if (s < s0 || s >= s1) continue; const w = gp(u); if (w < 0.35) continue; const k = Math.min(1.1, w * 0.7) * 0.5; quad(L.white, at(u - k - 0.12, 0.05, 0.065), at(u + k - 0.12, w - 0.05, 0.065), at(u + k + 0.12, w - 0.05, 0.065), at(u - k + 0.12, 0.05, 0.065)); } }
  yield 'gore';
  for (const e of rt.noses) if (e.s >= s0 && e.s < s1) {
    const t = e.in ? e.q : -e.q, d = e.sg * e.d, box = (l, ds, dd, w, h, len, y = 0) => cy._box(l, e.s + e.q * ds, d + dd, w, h, len, y); void t;
    // barrels in a row before the tip, then the end of the barrier with the board that says: past on either side
    if (e.deck) { const w = e.w + 0.5; for (const k of [-1, 0, 1]) { if (w < 1.7 && k) continue; box(L.yellow, 0.1, k * 0.62, 0.56, 0.86, 0.56); box(L.post, 0.1, k * 0.62, 0.58, 0.16, 0.58, 0.34); } box(L.concrete, 0.75, 0, w, 0.95, 0.35); box(L.post, 0.75, 0, 0.09, 2.3, 0.09); box(L.yellow, 0.7, 0, 1.0, 1.0, 0.06, 1.3); for (const x of [-0.27, 0.27]) box(L.post, 0.64, x, 0.16, 0.86, 0.05, 1.37); continue; }      // up on a bridge there is nothing behind it: a wall across
    for (let k = 0; k < 3; k++) { box(L.yellow, 0.7 + k * 1.15, 0, 0.62 + k * 0.16, 0.86, 0.72); box(L.post, 0.7 + k * 1.15, 0, 0.64 + k * 0.16, 0.16, 0.74, 0.34); }
    box(L.concrete, 7.2, 0, 0.5, 0.82, 5.6); box(L.post, 4.35, 0, 0.09, 2.3, 0.09); box(L.yellow, 4.3, 0, 1.0, 1.0, 0.06, 1.3); for (const x of [-0.27, 0.27]) box(L.post, 4.24, x, 0.16, 0.86, 0.05, 1.37);
  }
}
