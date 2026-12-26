// Where the main roads lead, for the direction signs of free roam (drawn by guidesigns.js). Nothing here knows of pictures.
// The road network is taken from the same map at three scales:
//   z12  nine tiles round the junction, some 20 km: every main road down to the tertiary ones, with their directions
//   z9   as far as 60 km on: secondary roads and up
//   z7   as far as 200 km on: primary roads and up, and the cities
// For each place worth a line on a sign the quickest way to it is worked out backwards, from the place to every road (reach). A junction
// then only has to look which of its roads that way takes. A block is one z12 tile with all its signs; it is worked out in small slices
// long before the car gets there, and only the signs are kept.
// Positions are fixed ones, as in roam.js: x west, z north, metres from the place where the drive began.
import { TX, TY, unX, unY, clipLine, kept } from './route-data.js';
import { walkTile } from './mvt.js';

const RANK = { motorway: 5, trunk: 4, primary: 3, secondary: 2, tertiary: 1 };
const SPEED = [0, 42, 52, 62, 86, 112].map((v) => v / 3.6), SLIP = 46 / 3.6;
// loose: how far from a road an end may lie that ought to touch it (the map rounds its lines off); la: over what length a heading is taken
const LEVEL = { 12: { min: 1, loose: 26, cell: 250, la: 14, reach: 45 }, 9: { min: 2, loose: 60, cell: 900, la: 45, reach: 70 }, 7: { min: 3, loose: 200, cell: 4500, la: 140, reach: 260 } };
// where one drives on the left, and round a roundabout the other way
const LEFT = new Set('GB IE IM JE GG MT CY JP HK MO TH MY SG ID BN TL IN PK BD LK NP BT MV AU NZ FJ PG ZA NA BW ZW ZM MW MZ SZ LS TZ KE UG MU SC JM BB TT BS GY SR'.split(' '));
const PI2 = Math.PI * 2, turn = (a) => { a %= PI2; return a > Math.PI ? a - PI2 : a < -Math.PI ? a + PI2 : a; };
const fetchTile = async (tpl, z, x, y) => { try { const b = await kept(tpl.replace('{z}', z).replace('{x}', x).replace('{y}', y), 'arrayBuffer'); return b.byteLength ? b : null; } catch (e) { if (e.kind === 'http' && / 404| 204/.test(e.message)) return null; throw e; } };

// ---------------------------------------------------------------- lines of the map -> a network
// T: [{ x, y, buf }]. Edge e runs from A[e] to B[e]; as a way to drive it is 2e there and 2e + 1 back (which a one-way road has not)
export function* weave(T, z, pl, left = false) {
  const L = [], places = [], cfg = LEVEL[z], here = new Map(T.map((t, i) => [t.x + '/' + t.y, i])), rim = new Map(), pos = new Map(); let n = 0, m0 = 0;
  for (let ti = 0; ti < T.length; ti++) { const t = T[ti]; if (!t.buf) continue;
    for (const f of walkTile(t.buf, ['transportation', 'place'])) {
      if (++n % 60 === 0) yield; const E = f.extent, p = f.props, fix = ([a, b]) => { const w = pl.to([unX(t.x + a / E, z), unY(t.y + b / E, z)]); return [-w[0], w[1]]; };
      if (f.name === 'place') { const g = f.rings[0]?.[0], nm = p['name:latin'] || p.name; if (!g || !nm || g[0] < 0 || g[0] >= E || g[1] < 0 || g[1] >= E) continue; const q = fix(g); places.push({ name: nm, kind: p.class, cap: p.capital || 0, rank: p.rank ?? 99, x: q[0], z: q[1] }); continue; }
      const r = RANK[p.class] || 0; if (r < cfg.min || f.type !== 2 || p.access === false) continue;
      for (const ring of f.rings) for (const part of clipLine(ring, E)) { if ((m0 += part.length) > 160) { m0 = 0; yield; }
        if (p.oneway === -1) part.reverse(); const l = { r, ramp: p.ramp ? 1 : 0, one: p.oneway === 1 || p.oneway === -1 ? 1 : 0, br: p.brunnel ? 1 : 0, lay: p.layer || 0, K: [], ins: null };
        for (const q of part) { const k = ti * 67108864 + Math.round(q[0]) * 8192 + Math.round(q[1]); if (k === l.K[l.K.length - 1]) continue; l.K.push(k); if (!pos.has(k)) pos.set(k, fix(q)); }
        if (l.K.length < 2) continue; L.push(l);
        for (const i of [0, part.length - 1]) { const [a, b] = part[i], side = a < 0.01 ? 0 : a > E - 0.01 ? 1 : b < 0.01 ? 2 : b > E - 0.01 ? 3 : -1; if (side < 0) continue; const nb = here.get([t.x + [-1, 1, 0, 0][side], t.y + [0, 0, -1, 1][side]].join('/')), k = i ? l.K[l.K.length - 1] : l.K[0]; rim.set(k, { ti, side, nb, v: side < 2 ? b : a, r, k }); }
      }
    } }
  yield;
  // the same road on both sides of an edge between two tiles
  const as = new Map(), name = (k) => { while (as.has(k)) k = as.get(k); return k; }, edge = new Map(); for (const q of rim.values()) { const c = q.ti + ':' + q.side; let l = edge.get(c); if (!l) edge.set(c, l = []); l.push(q); } yield;
  for (const q of rim.values()) { if (q.nb === undefined || (q.side !== 1 && q.side !== 3)) continue; let b = null, bd = 9; for (const o of edge.get(q.nb + ':' + (q.side - 1)) || []) { const d = Math.abs(o.v - q.v) + (o.r === q.r ? 0 : 3); if (d < bd && !o.used) { bd = d; b = o; } } if (b) { b.used = q.used = true; if (name(b.k) !== name(q.k)) as.set(name(b.k), name(q.k)); } }
  // ends that ought to touch a road, and on the small maps roads that cross without a common point
  yield; const cnt = new Map(); for (const l of L) { l.K.forEach((k, i) => { k = name(k); cnt.set(k, (cnt.get(k) || 0) + (i && i < l.K.length - 1 ? 2 : 1)); }); if (++n % 250 === 0) yield; }
  const C = cfg.cell, grid = new Map(); let fresh = -1; const add = (l, i, t, k) => (l.ins ??= []).push([i, t, k]);
  for (const l of L) { for (let i = 1; i < l.K.length; i++) { const a = pos.get(l.K[i - 1]), b = pos.get(l.K[i]), x0 = Math.floor(Math.min(a[0], b[0]) / C), x1 = Math.floor(Math.max(a[0], b[0]) / C), z0 = Math.floor(Math.min(a[1], b[1]) / C), z1 = Math.floor(Math.max(a[1], b[1]) / C); for (let u = x0; u <= x1; u++) for (let v = z0; v <= z1; v++) { const c = u * 100003 + v, g = grid.get(c), s = [l, i - 1, a, b]; if (g) g.push(s); else grid.set(c, [s]); } } if (++n % 80 === 0) yield; }
  for (const l of L) for (const e of [0, l.K.length - 1]) {
    if (++n % 60 === 0) yield; const k0 = l.K[e], k = name(k0); if (cnt.get(k) > 1 || rim.has(k0)) continue; const [x, y] = pos.get(k0); let b = null, bd = cfg.loose, bt = 0; const seen = new Set();
    for (let u = Math.floor((x - bd) / C); u <= Math.floor((x + bd) / C); u++) for (let v = Math.floor((y - bd) / C); v <= Math.floor((y + bd) / C); v++) for (const s of grid.get(u * 100003 + v) || []) { if (s[0] === l || seen.has(s)) continue; seen.add(s); const [a, c] = [s[2], s[3]], ux = c[0] - a[0], uz = c[1] - a[1], t = Math.min(1, Math.max(0, ((x - a[0]) * ux + (y - a[1]) * uz) / (ux * ux + uz * uz || 1))), d = Math.hypot(a[0] + ux * t - x, a[1] + uz * t - y) + (s[0].lay !== l.lay ? cfg.loose * 0.6 : 0); if (d < bd) { bd = d; b = s; bt = t; } }
    if (!b) continue; const m = Math.hypot(b[3][0] - b[2][0], b[3][1] - b[2][1]), o = bt * m < 6 ? b[0].K[b[1]] : (1 - bt) * m < 6 ? b[0].K[b[1] + 1] : null; if (o !== null) { if (name(o) !== k) as.set(k, name(o)); } else add(b[0], b[1], bt, k0);
  }
  if (z < 12) for (const [c, S] of grid) { yield; for (let i = 0; i < S.length; i++) for (let j = 0; j < i; j++) {
    const p = S[i], q = S[j]; if (p[0] === q[0] || p[0].r === 5 || q[0].r === 5 || p[0].ramp || q[0].ramp || p[0].br || q[0].br || p[0].lay !== q[0].lay) continue; const ax = p[3][0] - p[2][0], az = p[3][1] - p[2][1], bx = q[3][0] - q[2][0], bz = q[3][1] - q[2][1], D = ax * bz - az * bx; if (Math.abs(D) < 1e-6) continue;
    const ex = q[2][0] - p[2][0], ez = q[2][1] - p[2][1], t = (ex * bz - ez * bx) / D, s = (ex * az - ez * ax) / D; if (t < 0.001 || t > 0.999 || s < 0.001 || s > 0.999) continue; const x = p[2][0] + ax * t, y = p[2][1] + az * t; if (Math.floor(x / C) * 100003 + Math.floor(y / C) !== c) continue; const k = fresh--; pos.set(k, [x, y]); add(p[0], p[1], t, k); add(q[0], q[1], s, k);
  } }
  yield;
  for (const l of L) if (l.ins) { l.ins.sort((a, b) => a[0] - b[0] || a[1] - b[1]); const K = []; let j = 0; for (let i = 0; i < l.K.length; i++) { K.push(l.K[i]); for (; j < l.ins.length && l.ins[j][0] === i; j++) K.push(l.ins[j][2]); } l.K = K; }
  // pieces between two points where something meets
  cnt.clear(); for (const l of L) { l.K = l.K.map(name).filter((k, i, A) => !i || k !== A[i - 1]); l.K.forEach((k, i) => cnt.set(k, (cnt.get(k) || 0) + (i && i < l.K.length - 1 ? 2 : 1))); if (++n % 150 === 0) yield; } yield;
  const id = new Map(), NX = [], NZ = [], at = (k) => { let i = id.get(k); if (i === undefined) { id.set(k, i = NX.length); const p = pos.get(k); NX.push(p[0]); NZ.push(p[1]); inc.push([]); } return i; }, inc = []; let W = [];
  for (const l of L) { let s = 0; for (let i = 1; i < l.K.length; i++) if (i === l.K.length - 1 || cnt.get(l.K[i]) > 2) { const P = []; let len = 0; for (let j = s; j <= i; j++) { const p = pos.get(l.K[j]); if (j > s) len += Math.hypot(p[0] - P[P.length - 2], p[1] - P[P.length - 1]); P.push(p[0], p[1]); } const a = at(l.K[s]), b = at(l.K[i]); s = i; if (a === b && len < 12) continue; const w = { a, b, r: l.r, ramp: l.ramp, one: l.one, P, len }; inc[a].push(W.length); inc[b].push(W.length); W.push(w); } if (++n % 80 === 0) yield; }
  const out = []; for (const q of rim.values()) if (q.nb === undefined) { const i = id.get(name(q.k)); if (i !== undefined) out.push(i); } const rimN = new Set(out);
  // and the points between two pieces of one and the same road are taken out
  for (let i = 0; i < NX.length; i++) { if (++n % 120 === 0) yield; if (rimN.has(i) || inc[i].length !== 2) continue; const [u, v] = inc[i], p = W[u], q = W[v]; if (u === v || p.r !== q.r || p.ramp !== q.ramp || p.one !== q.one) continue; const pe = p.b === i, qs = q.a === i; let x = p, y = q; if (p.one) { if (pe && qs) ; else if (!pe && !qs) { x = q; y = p; } else continue; } const flip = (w) => { const P = []; for (let k = w.P.length - 2; k >= 0; k -= 2) P.push(w.P[k], w.P[k + 1]); return P; };
    const fa = x.b === i, sb = y.a === i, P1 = fa ? x.P : flip(x), P2 = sb ? y.P : flip(y), a = fa ? x.a : x.b, b = sb ? y.b : y.a; if (a === i || b === i) continue; W[u] = { a, b, r: p.r, ramp: p.ramp, one: p.one, P: P1.concat(P2.slice(2)), len: p.len + q.len }; W[v] = null; inc[i] = []; const far = q.a === i ? q.b : q.a; const l = inc[far]; l[l.indexOf(v)] = u; }
  const pick = []; for (let e = 0; e < W.length; e++) if (W[e]) pick.push(W[e]); W = pick; if (z === 12) yield* rounds(W, NX.length, left); const m = W.length, G = { z, NX, NZ, W, places, n: NX.length, m, out: [...rimN], len: new Float32Array(m), T: new Float32Array(m), OH: new Float32Array(2 * m), IH: new Float32Array(2 * m), ring: Uint8Array.from(W, (w) => w.ring || 0), S: new Int32Array(NX.length + 1), O: null, cfg };
  const head = (P, back, la) => { const N = P.length / 2, q = (i) => (back ? N - 1 - i : i) * 2; let s = 0; const x = P[q(0)], y = P[q(0) + 1]; for (let i = 1; i < N; i++) { const a = q(i - 1), b = q(i), d = Math.hypot(P[b] - P[a], P[b + 1] - P[a + 1]); if (s + d >= la || i === N - 1) { const t = Math.min(1, (la - s) / (d || 1)); return Math.atan2(P[a] + (P[b] - P[a]) * t - x, P[a + 1] + (P[b + 1] - P[a + 1]) * t - y); } s += d; } return 0; };
  for (let e = 0; e < m; e++) { const w = W[e], P = w.P = Float32Array.from(w.P); G.len[e] = w.len; G.T[e] = w.len / (w.ramp ? SLIP : SPEED[w.r]); const la = Math.min(cfg.la, w.len * 0.6 + 1), a = head(P, false, la), b = head(P, true, la); G.OH[2 * e] = a; G.IH[2 * e] = turn(b + Math.PI); G.OH[2 * e + 1] = b; G.IH[2 * e + 1] = turn(a + Math.PI); G.S[w.a + 1]++; G.S[w.b + 1]++; if (e % 200 === 199) yield; }
  yield; for (let i = 0; i < G.n; i++) G.S[i + 1] += G.S[i]; const fill = G.S.slice(), O = G.O = new Int32Array(2 * m); for (let e = 0; e < m; e++) { O[fill[W[e].a]++] = 2 * e; O[fill[W[e].b]++] = 2 * e + 1; }
  // for looking up what lies near a point
  G.C = C; G.grid = new Map(); for (let e = 0; e < m; e++) { const P = W[e].P; for (let i = 2; i < P.length; i += 2) { const x0 = Math.floor(Math.min(P[i - 2], P[i]) / C), x1 = Math.floor(Math.max(P[i - 2], P[i]) / C), z0 = Math.floor(Math.min(P[i - 1], P[i + 1]) / C), z1 = Math.floor(Math.max(P[i - 1], P[i + 1]) / C); for (let u = x0; u <= x1; u++) for (let v = z0; v <= z1; v++) { const c = u * 100003 + v, g = G.grid.get(c); if (g) g.push(e, i); else G.grid.set(c, [e, i]); } } if (++n % 150 === 0) yield; }
  G.cost = new Float32Array(2 * m); G.km = new Float32Array(2 * m); G.nx = new Int32Array(2 * m); return G;
}
// Roundabouts. The map does not say that they are one-way, nor that they are roundabouts at all: they are small round loops. Going round keeping to the
// inside one comes back to where one began. (So one does on the four corners where two divided roads cross, but there all of the turning is done at the corners.)
function* rounds(W, n, left) {
  const I = Array.from({ length: n }, () => []); W.forEach((w, e) => { I[w.a].push(2 * e); I[w.b].push(2 * e + 1); }); yield; const seg = (d, end) => { const P = W[d >> 1].P, N = P.length, k = (d & 1) !== (end ? 1 : 0) ? N - 4 : 0, a = Math.atan2(P[k + 2] - P[k], P[k + 3] - P[k + 1]); return d & 1 ? a + Math.PI : a; }, sg = left ? -1 : 1;
  for (let s = 0; s < 2 * W.length; s++) {
    if (s % 200 === 199) yield; const w = W[s >> 1]; if (w.ring || w.ramp || w.r === 5 || w.len > 260 || ((s & 1) && w.one)) continue; let d = s, sum = 0, own = 0, len = 0, area = 0, sharp = 0, ok = false; const way = [];
    for (let k = 0; k < 14; k++) {
      const q = W[d >> 1], P = q.P, f = d & 1 ? -1 : 1; if (way.some((o) => o >> 1 === d >> 1)) break; way.push(d); len += q.len; if (len > 520) break; own += bend(P) * f; for (let i = 2; i < P.length; i += 2) area += (P[i - 2] * P[i + 1] - P[i] * P[i - 1]) * f; const v = d & 1 ? q.a : q.b, h = seg(d, true); let b = -1, bt = -9;
      for (const o of I[v]) { const u = W[o >> 1]; if (o === (d ^ 1) || ((o & 1) && u.one) || u.ramp) continue; const t = turn(seg(o, false) - h) * sg; if (Math.abs(t) < 2.2 && t > bt) { bt = t; b = o; } } if (b < 0) break; sum += bt * sg; sharp = Math.max(sharp, Math.abs(bt));
      if (b === s) { const c = Math.abs(area) / 2 / (len * len); ok = Math.abs(sum + own - PI2 * sg) < 0.5 && c > 0.052 && (sharp < 1.1 || Math.abs(own) > PI2 * 0.3) && (len < 160 || c > 0.066); break; } d = b;
    }
    if (!ok) continue; for (const o of way) { const q = W[o >> 1]; q.ring = q.one = 1; if (o & 1) { const P = []; for (let i = q.P.length - 2; i >= 0; i -= 2) P.push(q.P[i], q.P[i + 1]); q.P = P; [q.a, q.b] = [q.b, q.a]; } } for (const v of new Set(way.map((o) => [W[o >> 1].a, W[o >> 1].b]).flat())) I[v] = []; W.forEach((q, e) => { for (const [v, o] of [[q.a, 2 * e], [q.b, 2 * e + 1]]) if (way.some((c) => W[c >> 1].a === v || W[c >> 1].b === v)) I[v].push(o); }); yield;
  }
}
function bend(P) { let s = 0, h = null; for (let i = 2; i < P.length; i += 2) { const a = Math.atan2(P[i] - P[i - 2], P[i + 1] - P[i - 1]); if (h !== null) s += turn(a - h); h = a; } return s; }

// the pieces within tol of a point: [{ e, d, s: how far along, h: which way it runs there }]
function near(G, x, z, tol) {
  const C = G.C, best = new Map(); for (let u = Math.floor((x - tol) / C); u <= Math.floor((x + tol) / C); u++) for (let v = Math.floor((z - tol) / C); v <= Math.floor((z + tol) / C); v++) { const g = G.grid.get(u * 100003 + v); if (g) for (let k = 0; k < g.length; k += 2) { const e = g[k], i = g[k + 1], P = G.W[e].P, ax = P[i - 2], az = P[i - 1], ux = P[i] - ax, uz = P[i + 1] - az, l2 = ux * ux + uz * uz || 1, t = Math.min(1, Math.max(0, ((x - ax) * ux + (z - az) * uz) / l2)), d = Math.hypot(ax + ux * t - x, az + uz * t - z); if (d > tol) continue; const b = best.get(e); if (!b || d < b.d) best.set(e, { e, d, i, t, h: Math.atan2(ux, uz) }); } }
  for (const b of best.values()) { const P = G.W[b.e].P; let s = 0; for (let i = 2; i < b.i; i += 2) s += Math.hypot(P[i] - P[i - 2], P[i + 1] - P[i - 1]); b.s = s + b.t * Math.hypot(P[b.i] - P[b.i - 2], P[b.i + 1] - P[b.i - 1]); } return [...best.values()];
}
// where a place touches the network
function doors(G, p) {
  const tol = { city: 1500, town: 1200, village: 750, suburb: 650, hamlet: 380 }[p.kind] || 400, L = near(G, p.x, p.z, G.z === 12 ? tol : G.z === 9 ? Math.max(900, tol) : 3200).filter((b) => G.W[b.e].r < 5 && !G.W[b.e].ramp); let m = 1e9; for (const b of L) m = Math.min(m, b.d); const S = [];
  for (const b of L) { if (b.d > m + G.cfg.reach) continue; const w = G.W[b.e], f = b.s / (w.len || 1); S.push([2 * b.e, G.T[b.e] * f, b.s]); if (!w.one) S.push([2 * b.e + 1, G.T[b.e] * (1 - f), w.len - b.s]); } return S;
}
// the quickest way from every road to the seeds: G.cost and G.km from the beginning of a piece, G.nx the piece after it
const H = { c: new Float32Array(1 << 17), d: new Int32Array(1 << 17), n: 0 };
const push = (c, d) => { let i = H.n++; if (i >= H.c.length) { H.n--; return; } while (i) { const p = (i - 1) >> 1; if (H.c[p] <= c) break; H.c[i] = H.c[p]; H.d[i] = H.d[p]; i = p; } H.c[i] = c; H.d[i] = d; };
const pop = () => { const n = --H.n, c = H.c[n], d = H.d[n]; let i = 0; for (;;) { let k = 2 * i + 1; if (k >= n) break; if (k + 1 < n && H.c[k + 1] < H.c[k]) k++; if (H.c[k] >= c) break; H.c[i] = H.c[k]; H.d[i] = H.d[k]; i = k; } H.c[i] = c; H.d[i] = d; };
function* reach(G, seeds, max = 1e9) {
  const { cost, km, nx, W, S, O, OH, IH, T, len } = G, tight = G.z === 12 ? 1.95 : 2.25; let n0 = 0; cost.fill(1e9); nx.fill(-1); H.n = 0;
  for (const [d, c, k] of seeds) if (c < cost[d]) { cost[d] = c; km[d] = k; push(c, d); }
  while (H.n) { const c = H.c[0], d = H.d[0]; pop(); if (c > cost[d]) continue; if (c > max) break; if (++n0 % 900 === 0) yield; const w = W[d >> 1], v = d & 1 ? w.b : w.a, k0 = km[d];
    for (let i = S[v]; i < S[v + 1]; i++) { const p = O[i] ^ 1, q = W[p >> 1]; if (O[i] === d || ((p & 1) && q.one)) continue; let a = OH[d] - IH[p]; a = Math.abs(a > Math.PI ? a - PI2 : a < -Math.PI ? a + PI2 : a); const slip = w.ramp || q.ramp || w.r === 5 || q.r === 5; if (a > (slip ? tight : 2.7)) continue; const n = c + T[p >> 1] + (a > 0.8 && !G.ring[d >> 1] && !G.ring[p >> 1] ? (slip ? 2 : 6) : 0); if (n < cost[p]) { cost[p] = n; km[p] = k0 + len[p >> 1]; nx[p] = d; push(n, p); } } }
  return G;
}
// the roads that leave the smaller network at its rim, found again in the wider one: [[way out in G, way in V, share of it already behind], ...]
function* hand(G, V, min) {
  const L = [], tol = V.cfg.reach * 1.5; let n = 0; for (const v of G.out) for (let i = G.S[v]; i < G.S[v + 1]; i++) { const d = G.O[i] ^ 1, w = G.W[d >> 1]; if (w.r < min || ((d & 1) && w.one)) continue; if (++n % 20 === 0) yield; const h = G.IH[d]; let b = null, bd = 1e9; for (const q of near(V, G.NX[v], G.NZ[v], tol)) { const a = Math.abs(turn(q.h - h)), f = a < Math.PI / 2, o = f ? a : Math.PI - a, u = V.W[q.e]; if (o > 0.75 || u.ramp !== w.ramp) continue; const c = q.d + o * tol * 0.5 + Math.abs(u.r - w.r) * tol * 0.4; if (c < bd) { bd = c; b = [d, 2 * q.e + (f ? 0 : 1), f ? q.s / (u.len || 1) : 1 - q.s / (u.len || 1)]; } } if (b) L.push(b); }
  return L;
}
const over = (G, V, L) => { const S = []; for (const [d, f, t] of L) if (V.cost[f] < 1e9) S.push([d, G.T[d >> 1] + Math.max(0, V.cost[f] - V.T[f >> 1] * t), G.len[d >> 1] + Math.max(0, V.km[f] - V.len[f >> 1] * t)]); return S; };

// ---------------------------------------------------------------- what is worth a line
// weight: which of two places a sign names first; range: how far away it is still named, km; least: how near no longer
const isBig = (p) => p.kind === 'city' && (p.cap === 2 || p.rank <= 6);
const weight = (p) => (isBig(p) ? 7 : p.kind === 'city' ? (p.cap === 4 ? 6 : 5.5) : p.kind === 'town' ? (p.cap === 4 ? 5 : p.cap ? 3.4 : 3) : { village: 2, suburb: 1.5, hamlet: 1 }[p.kind] || 0);
const range = (p, r) => (p.kind === 'city' ? [0, 40, 90, 200, 320, 380][r] * (isBig(p) ? 1.3 : 1) : p.kind === 'town' ? (p.cap === 4 ? [0, 40, 80, 160, 220, 260][r] : [0, 25, 45, 60, 60, 60][r]) : { village: 12, suburb: 7, hamlet: 4 }[p.kind]);
const least = { city: 1.4, town: 0.9, village: 0.5, suburb: 0.6, hamlet: 0.3 };
const plain = (s) => s.replace(/\s*\(.*\)$/, '').replace(/\s+[-–/]\s+.*$/, '').trim();

export class Guide {
  constructor(rt) { this.rt = rt; this.B = new Map(); this.V = { 9: null, 7: null }; this.job = null; this.t = 0; this.spent = 0; }
  // the signs of the square T (z14), or null while they are not known yet
  of(T) { const b = this.want(T.i >> 2, T.j >> 2); return b.list ? b.list.get(T.key) || [] : null; }
  // the block a place on the map lies in, ahead of time
  at(lon, lat) { this.want(Math.floor(TX(lon, 12)), Math.floor(TY(lat, 12))); }
  want(i, j) { const k = i + '/' + j; let b = this.B.get(k); if (!b) { this.B.set(k, b = { i, j, k, list: null, buf: null, err: 0, at: 0, busy: false }); if (this.B.size > 14) for (const [q, o] of this.B) if (o !== b && (o.list || !o.busy) && Math.max(Math.abs(o.i - i), Math.abs(o.j - j)) > 1 && this.job?.b !== o) { this.B.delete(q); break; } } b.use = performance.now(); if (!b.list && !b.buf && !b.busy && performance.now() > b.at) this._load(b); return b; }
  _load(b) {
    const tpl = this.rt.tpl, pl = this.rt.pl; b.busy = true; const lon = unX(b.i + 0.5, 12), lat = unY(b.j + 0.5, 12), m0 = 40075016.7 * Math.cos(lat * Math.PI / 180), set = (z, R) => { const u = TX(lon, z), v = TY(lat, z), r = R / (m0 / 2 ** z), L = []; for (let i = Math.floor(u - r); i <= Math.floor(u + r); i++) for (let j = Math.floor(v - r); j <= Math.floor(v + r); j++) if (j >= 0 && j < 2 ** z) L.push([i, j]); return L; };
    b.c = pl.to([lon, lat]); b.c[0] = -b.c[0]; const nine = []; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) nine.push([b.i + i, b.j + j]); const S = { 12: nine, 9: set(9, 19000), 7: set(7, 70000) };
    (async () => { let gaps = false; const get = async (z, soft) => { const L = []; for (const [x, y] of S[z]) { try { const buf = await fetchTile(tpl, z, ((x % 2 ** z) + 2 ** z) % 2 ** z, y); this.rt.count?.(buf); L.push({ x, y, buf }); } catch (e) { if (!soft) throw e; gaps = true; L.push({ x, y, buf: null }); } } return L; }, o = { 12: await get(12) }; for (const z of [9, 7]) { const key = S[z].join(' '), T = this.V[z]?.key === key ? null : await get(z, true); o[z] = { key: gaps && T ? key + '?' + b.k : key, T }; gaps = false; } b.buf = o; })()      // (what is missing is asked for again with the next block)
      .catch((e) => { b.err++; b.at = performance.now() + Math.min(60000, 4000 * 2 ** b.err); if (b.err < 2) console.warn('signs', b.k, e.message); }).finally(() => { b.busy = false; });
  }
  // a few milliseconds of work
  work(ms) {
    const t = performance.now(); do { if (!this.job) { let b = null; for (const o of this.B.values()) if (o.buf && !o.list && (!b || o.use > b.use)) b = o; if (!b) return; this.job = { b, gen: this._make(b) }; }
      let r; try { r = this.job.gen.next(); } catch (e) { console.warn('signs', this.job.b.k, e); this.job.b.list = new Map(); r = { done: true }; } if (r.done) { this.job.b.buf = null; this.job = null; } } while (performance.now() - t < ms); this.spent += performance.now() - t;
  }
  *_make(b) {
    const pl = this.rt.pl, G = yield* weave(b.buf[12], 12, pl, LEFT.has(this.rt.lands?.[0]?.[1])), V = {}; for (const z of [9, 7]) { const o = b.buf[z]; if (this.V[z]?.key !== o.key) { if (!o.T) { b.buf = null; return; } this.V[z] = { key: o.key, G: yield* weave(o.T, z, pl) }; } V[z] = this.V[z].G; }
    const L9 = yield* hand(G, V[9], 2), L7 = yield* hand(V[9], V[7], 3), A = yield* this._ways(G, b); b.stat = { edges: G.m, far: [V[9].m, V[7].m], ways: A.length, out: [G.out.length, L9.length, V[9].out.length, L7.length], runs: 0 };
    if (A.length) {
      const [cx, cz] = b.c, dist = (p) => Math.hypot(p.x - cx, p.z - cz) / 1000, seen = [], twin = (p) => seen.some((q) => q.name === p.name && Math.hypot(q.x - p.x, q.z - p.z) < 6000), run = function* (p) { b.stat.runs++; let i = 0; for (const a of A) { if (i++ % 40 === 0) yield; this._look(G, a, p); } }.bind(this);
      for (const p of G.places) p.name = plain(p.name); for (const q of [V[9], V[7]]) for (const p of q.places) p.name = plain(p.name);
      // the places at hand; what the wide map says of a city's standing counts for the near one, too
      const P12 = G.places.filter((p) => least[p.kind] !== undefined).sort((p, q) => weight(q) - weight(p)); for (const p of P12) { const w = V[7].places.find((q) => q.name === p.name && Math.hypot(q.x - p.x, q.z - p.z) < 6000); if (w) { p.cap = w.cap; p.rank = Math.min(p.rank, w.rank); } }
      for (const p of P12) { if (twin(p)) continue; const far = { village: 11, suburb: 9, hamlet: 7 }[p.kind] || 99; if (dist(p) > far) continue; seen.push(p); const S = doors(G, p); if (!S.length) continue; yield* reach(G, S, { village: 1000, suburb: 720, hamlet: 420 }[p.kind] || 1e9); yield* run(p); }
      const P9 = V[9].places.filter((p) => (p.kind === 'town' || p.kind === 'city') && !twin(p)).sort((p, q) => dist(p) / weight(p) - dist(q) / weight(q)).slice(0, 26); for (const p of P9) { if (twin(p)) continue; const w = V[7].places.find((q) => q.name === p.name && Math.hypot(q.x - p.x, q.z - p.z) < 6000); if (w) { p.cap = w.cap; p.rank = Math.min(p.rank, w.rank); } seen.push(p); const S = doors(V[9], p); if (!S.length) continue; yield* reach(V[9], S, 5400); yield; yield* reach(G, over(G, V[9], L9)); yield* run(p); }
      const P7 = V[7].places.filter((p) => (p.kind === 'city' || p.cap === 4) && !twin(p) && dist(p) < 420).sort((p, q) => dist(p) / weight(p) ** 1.5 - dist(q) / weight(q) ** 1.5).slice(0, 14); for (const p of P7) { if (twin(p)) continue; seen.push(p); const S = doors(V[7], p); if (!S.length) continue; yield* reach(V[7], S); yield; yield* reach(V[9], over(V[9], V[7], L7)); yield; yield* reach(G, over(G, V[9], L9)); yield* run(p); }
    }
    const M = new Map(); let n = 0; for (const a of A) { const s = this._choose(a); if (!s) continue; n++; const l = M.get(s.sq); if (l) l.push(s); else M.set(s.sq, [s]); if (n % 20 === 0) yield; } b.stat.signs = n; b.list = M;
  }
  // every way up to a junction of main roads in the middle tile
  *_ways(G, b) {
    const A = [], pl = this.rt.pl, { W, S, O, OH, IH } = G, c0 = pl.to([unX(b.i, 12), unY(b.j + 1, 12)]), c1 = pl.to([unX(b.i + 1, 12), unY(b.j, 12)]), box = [-c1[0], -c0[0], c0[1], c1[1]], exits = (d) => { const w = W[d >> 1], v = d & 1 ? w.a : w.b, L = []; for (let i = S[v]; i < S[v + 1]; i++) { const o = O[i]; if (o === (d ^ 1) || ((o & 1) && W[o >> 1].one)) continue; const a = turn(OH[o] - IH[d]), slip = w.ramp || W[o >> 1].ramp || w.r === 5; if (Math.abs(a) > (slip ? 1.95 : 2.7)) continue; L.push([o, a]); } return L; };
    for (let d = 0; d < 2 * G.m; d++) {
      if (d % 200 === 199) yield; const w = W[d >> 1]; if (((d & 1) && w.one) || G.ring[d >> 1] || w.len < 75) continue; const v = d & 1 ? w.a : w.b, x = G.NX[v], z = G.NZ[v]; if (x < box[0] || x >= box[1] || z < box[2] || z >= box[3]) continue;
      const X = exits(d); if (X.length < 2 && !(X.length === 1 && G.ring[X[0][0] >> 1])) continue;
      const back = this._back(G, d, 520), h0 = headOf(back, Math.min(12, w.len * 0.2), 60);
      // main roads only: the second road here must be one, too; roads of the lowest class are looked at again when it is known where they lead
      let hi = w.r, lo = 0; const R = [], nodes = [v]; if (G.ring[X[0][0] >> 1]) { let c = X[0][0]; for (let k = 0; k < 14; k++) { const u = W[c >> 1].b; if (u === v || nodes.includes(u)) break; nodes.push(u); let nx = -1; for (let i = S[u]; i < S[u + 1]; i++) if (!(O[i] & 1) && G.ring[O[i] >> 1] && O[i] !== c) nx = O[i]; if (nx < 0) break; c = nx; } } else for (const [o] of X) if (W[o >> 1].len < 60) nodes.push(o & 1 ? W[o >> 1].a : W[o >> 1].b);
      for (const u of nodes) for (let i = S[u]; i < S[u + 1]; i++) { const o = O[i]; if (o === (d ^ 1) || G.ring[o >> 1] || this._returns(G, o, h0) || (W[o >> 1].len < 60 && nodes.length > 1 && nodes.includes(o & 1 ? W[o >> 1].a : W[o >> 1].b))) continue; R.push([W[o >> 1].r, Math.abs(turn(this._after(G, o, NONE, Math.min(40, W[o >> 1].len)) - h0)), W[o >> 1].ramp]); } for (const [r] of R) hi = Math.max(hi, r);
      { const side = R.filter(([, a]) => a > 0.6 && a < 2.7).map(([r]) => r), slip = R.filter(([, , p]) => p).map(([r]) => r); lo = Math.min(hi, Math.max(0, ...side, ...slip)); if (w.r < hi && !w.ramp) lo = Math.max(lo, w.r); if (!lo && R.length > 1) lo = R.map(([r]) => r).sort((p, q) => q - p)[1]; } if (hi < 2 || !lo) continue; if (w.r === 1 && hi < 3) continue;
      const a = { d, v, x, z, r: w.r, ramp: w.ramp, hi, lo, X, C: [], back, h0, alt: [] }; 
      const m = Math.min(a.back.at(-1)[2], w.r === 5 ? 300 : w.r === 4 ? 180 : 110); a.S = along(a.back, m); for (const q of new Set([v, ...nodes])) for (let i = S[q]; i < S[q + 1]; i++) if (!((O[i] & 1) && W[O[i] >> 1].one)) a.alt.push(O[i]); { const U = new Set(); for (const q of near(G, x, z, 60)) for (const u of [W[q.e].a, W[q.e].b]) if (u !== v && Math.hypot(G.NX[u] - x, G.NZ[u] - z) < 60) U.add(u); for (const u of U) for (let i = S[u]; i < S[u + 1]; i++) if (!((O[i] & 1) && W[O[i] >> 1].one)) a.alt.push(O[i]); } A.push(a); if (A.length % 8 === 0) yield;
    } return A;
  }
  // the road back from its end, as points [x, z, metres from the end]: on through points where nothing turns off
  _back(G, d, max) {
    const { W, S, O } = G, L = []; let s = 0, px = 0, pz = 0; for (let k = 0; k < 6 && s < max; k++) { const w = W[d >> 1], P = w.P, N = P.length / 2; for (let i = 0; i < N; i++) { const q = (d & 1 ? i : N - 1 - i) * 2; if (L.length) { const l = Math.hypot(P[q] - px, P[q + 1] - pz); if (!l) continue; s += l; } px = P[q]; pz = P[q + 1]; L.push([px, pz, s]); } const u = d & 1 ? w.b : w.a, I = []; for (let i = S[u]; i < S[u + 1]; i++) if (O[i] !== d) I.push(O[i]); if (I.length !== 1) break; const p = I[0] ^ 1; if (((p & 1) && W[p >> 1].one) || W[p >> 1].r !== w.r) break; d = p; } return L;
  }
  // does the quickest way to p lead on from here, and which way does it turn off? (after reach)
  _look(G, a, p) {
    const c = G.cost[a.d]; if (c >= 1e9) return; const { W, nx, OH, IH, cost } = G, w = W[a.d >> 1], km = (G.km[a.d] - w.len) / 1000, n0 = nx[a.d]; if (n0 < 0 || km < least[p.kind] || km > range(p, 5)) return; const here = c - w.len / (w.ramp ? SLIP : SPEED[w.r]); let m = 1e9; for (const o of a.alt) if (cost[o] < m) m = cost[o]; if (here > m + (weight(p) < 3 ? 25 + m * 0.15 : 14 + Math.min(120, m * 0.05))) return;
    // along the way: the first real turn within reach of the sign, or a slip road that leaves. A road that merely bends has not turned off
    let d = n0, prev = a.d, s = 0, code = null, ex = -1, went = 0, ringed = false; const side = (t, at) => { const v = Math.abs(t); code = v > 2.65 ? 2 : v < 0.62 ? 0 : t > 0 ? -1 : 1; ex = at; };
    for (let k = 0; k < 60 && d >= 0 && went < 9000; k++) {
      const q = W[d >> 1], ring = G.ring[d >> 1]; if (code === null && s > 130) { code = 0; ex = d; }
      if (code === null && !ring) { const hb = prev === a.d ? a.h0 : IH[prev]; if (ringed) side(turn(this._after(G, d, nx, 34) - a.h0), d); else {
        const v = prev & 1 ? W[prev >> 1].a : W[prev >> 1].b; let alt = null, more = 0; for (let i = G.S[v]; i < G.S[v + 1]; i++) { const o = G.O[i]; if (o === d || o === (prev ^ 1) || ((o & 1) && W[o >> 1].one) || this._returns(G, o, hb)) continue; more++; const t = turn(OH[o] - IH[prev]); if (Math.abs(t) < 0.75 && (!alt || Math.abs(t) < Math.abs(alt[1]))) alt = [o, t]; }
        if (more) { const t0 = turn(OH[d] - IH[prev]), way = alt ? (t0 > alt[1] ? -0.5 : 0.5) : 0, u = alt && W[alt[0] >> 1];
          if (alt && q.ramp && !u.ramp && Math.abs(t0) < 0.75) { if (a.r >= 4 || q.len > 170) { code = way; ex = d; } else { side(turn(this._after(G, d, nx, q.len + 25) - hb), d); if (code === 0) code = way; } }
          else { const t = turn(this._after(G, d, nx, 40) - hb); if (Math.abs(t) >= 0.62) side(t, d); else if (alt && !(u.ramp && !q.ramp) && q.r <= u.r && Math.abs(t0) > Math.abs(alt[1]) - 0.1) { code = way; ex = d; } } } } }
      ringed = !!ring; if (!ring) s += q.len; if (went > 150) { const T = q.P; for (let i = 2; i < T.length; i += 2) if (gap(T, i, a.S[0], a.S[1]) < 48) return; } went += q.len; prev = d; d = nx[d];
    }
    if (code === null) { code = 0; ex = n0; } if (code === 2) return; let e = ex; for (let k = 0, l = 0; k < 9 && W[e >> 1].ramp && nx[e] >= 0 && l < 1800; k++) { l += W[e >> 1].len; e = nx[e]; } a.C.push({ p, km, code, r: W[ex >> 1].r, q: this._mark(G, e) });
  }
  // is this the other half of the road one comes on, going back?
  _returns(G, o, h) { const w = G.W[o >> 1]; return w.one === 1 && !w.ramp && Math.abs(turn(this._after(G, o, NONE, Math.min(70, w.len)) - h)) > 2.5; }
  // the heading of the way some metres after the beginning of d (from: metres to skip)
  _after(G, d, nx, m, from = 0) { let s = -from, x = null, z = 0, lx = 0, lz = 0; for (let k = 0; k < 9 && d >= 0; k++) { const P = G.W[d >> 1].P, N = P.length / 2; for (let i = 0; i < N; i++) { const q = (d & 1 ? N - 1 - i : i) * 2, a = P[q], b = P[q + 1]; if (i || k) { const l = Math.hypot(a - lx, b - lz); if (s < m * 0.4 && s + l >= m * 0.4) { const t = (m * 0.4 - s) / (l || 1); x = lx + (a - lx) * t; z = lz + (b - lz) * t; } if (s + l >= m) { const t = (m - s) / (l || 1); return Math.atan2(lx + (a - lx) * t - x, lz + (b - lz) * t - z); } s += l; } lx = a; lz = b; } d = nx[d]; } return x === null ? G.OH[d < 0 ? 0 : d] : Math.atan2(lx - x, lz - z); }
  // a point on the road that is taken (or that the slip road leads to), where its number can be read off the detailed map
  _mark(G, d) { const w = G.W[d >> 1], P = w.P, N = P.length / 2, m = Math.min(60, w.len / 2); let s = 0; for (let i = 1; i < N; i++) { const a = (d & 1 ? N - i : i - 1) * 2, b = (d & 1 ? N - 1 - i : i) * 2, l = Math.hypot(P[b] - P[a], P[b + 1] - P[a + 1]); if (s + l >= m) { const t = (m - s) / (l || 1); return [P[a] + (P[b] - P[a]) * t, P[a + 1] + (P[b + 1] - P[a + 1]) * t, Math.atan2(P[b] - P[a], P[b + 1] - P[a + 1])]; } s += l; } return [P[0], P[1], G.OH[d]]; }

  // which places get a line: in each direction the one that says most, and the next one on the way there
  _choose(a) {
    const D = new Map(); for (const c of a.C) { if (c.km > range(c.p, Math.max(c.r, c.code === 0 ? a.r : 0))) continue; const l = D.get(c.code); if (l) l.push(c); else D.set(c.code, [c]); } if (!D.size) return null; const G = [];
    for (const [code, L] of D) {
      const rr = Math.max(...L.map((c) => c.r), code === 0 ? a.r : 0), pull = (c, d) => weight(c.p) * Math.exp(-c.km / d), most = (A, f) => A.reduce((m, c) => (!m || f(c) > f(m) ? c : m), null), best = L.reduce((m, c) => Math.max(m, weight(c.p)), 0);
      const top = most(L, (c) => pull(c, [0, 60, 90, 150, 350, 350][rr])), nr = most(L.filter((c) => c !== top && c.km < top.km * 0.8), (c) => ({ city: 6, town: 2.6, village: 1.1, suburb: 1, hamlet: 0.2 }[c.p.kind] || 1) / c.km), R = nr ? [nr, top] : [top];
      if (rr >= 4 && code === 0 && nr) { const mid = most(L.filter((c) => c.km > nr.km * 1.4 && c.km < top.km * 0.65 && weight(c.p) >= 3), (c) => pull(c, 50)); if (mid) R.splice(1, 0, mid); }      // on fast roads a third one half way
      G.push({ code, L: R, r: top.r, q: top.q, best });
    }
    const side = G.filter((g) => g.code !== 0); if (!side.length || (G.length < 2 && a.X.length > 1 && side.length < 1)) return null;
    // where only a road of the lowest class turns off it has to lead to a village at least
    if (a.lo === 1 && a.r > 1 && !side.some((g) => g.best >= 2)) return null;
    // no more than five lines
    G.sort((p, q) => ord(p.code) - ord(q.code)); let n = G.reduce((s, g) => s + g.L.length, 0); while (n > 5) { const g = G.filter((q) => q.L.length > 1).sort((p, q) => weight(p.L[0].p) - weight(q.L[0].p) || q.L[0].km - p.L[0].km)[0]; if (!g) break; g.L.shift(); n--; }
    const m = this.rt.pl.from([-a.S[0], a.S[1]]), sq = Math.floor(TX(m[0], 14)) + '/' + Math.floor(TY(m[1], 14));
    return { sq, x: a.x, z: a.z, r: a.r, ramp: a.ramp, hi: a.hi, lo: a.lo, back: a.back, S: a.S, G: G.map((g) => ({ code: g.code, mot: g.r === 5, q: g.q, L: g.L.map((c) => ({ name: c.p.name, km: c.km, kind: c.p.kind })) })) };
  }
}
const NONE = { length: 0 }, ord = (c) => (c === 0 ? 0 : c < 0 ? 1 : 2);
const gap = (P, i, x, z) => { const ux = P[i] - P[i - 2], uz = P[i + 1] - P[i - 1], t = Math.min(1, Math.max(0, ((x - P[i - 2]) * ux + (z - P[i - 1]) * uz) / (ux * ux + uz * uz || 1))); return Math.hypot(P[i - 2] + ux * t - x, P[i - 1] + uz * t - z); };
// a point m metres back from the end: [x, z, heading of the traffic there]
export function along(L, m) { for (let i = 1; i < L.length; i++) if (L[i][2] >= m || i === L.length - 1) { const a = L[i - 1], b = L[i], t = Math.min(1, Math.max(0, (m - a[2]) / (b[2] - a[2] || 1))); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, Math.atan2(a[0] - b[0], a[1] - b[1])]; } return [L[0][0], L[0][1], 0]; }
const headOf = (L, a, b) => { const p = along(L, a), q = along(L, b); return Math.atan2(p[0] - q[0], p[1] - q[1]); };
