// Roads that climb in hairpins. On the map such a road is a thin line folded onto itself; drawn as wide as a road is, and with bends a
// car can take, its turns would run into one another. Here the folds are laid out so that every leg keeps clear of the next, the ground
// between two legs is made to fit them both, and where there is no room for a bank a wall of stones holds up the upper one.
import * as THREE from 'three';
import { detail } from './look.js';

export const CLEAR = 12.4, TIGHT = 9.2;      // metres between the centre lines of two legs; tightest bend in a stack of them
const ST = 2, NEAR = 23;                      // metres between points; points of road between two places before they count as two legs
const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const cell = (x, z, c) => Math.floor(x / c) * 100003 + Math.floor(z / c);

function even(P) {      // points every ST metres, both ends kept
  const out = [P[0].slice()]; let left = ST; for (let i = 1; i < P.length; i++) { let [ax, az] = P[i - 1]; const [bx, bz] = P[i]; let L = Math.hypot(bx - ax, bz - az); while (L >= left && L > 0) { const f = left / L; ax += (bx - ax) * f; az += (bz - az) * f; out.push([ax, az]); L -= left; left = ST; } left -= L; }
  const e = P[P.length - 1], l = out[out.length - 1]; if (Math.hypot(e[0] - l[0], e[1] - l[1]) > ST * 0.5) out.push(e.slice()); else out[out.length - 1] = e.slice(); return out;
}
// Which stretches of the line P (points every ST metres) come too close to themselves: [[first, last], ...]. M: the line on the map; where that one
// runs over itself too, one road passes over the other (an interchange, a spiral), and that is left alone
export function knots(P, M) {
  const n = P.length, G = new Map(), C = 14, bad = new Uint8Array(n), kap = new Float32Array(n), bent = new Uint8Array(n);
  for (let i = 3; i < n - 3; i++) kap[i] = Math.abs(wrapA(Math.atan2(P[i + 3][0] - P[i][0], P[i + 3][1] - P[i][1]) - Math.atan2(P[i][0] - P[i - 3][0], P[i][1] - P[i - 3][1]))) / 6;
  { let last = -1e9; for (let i = 0; i < n; i++) { if (kap[i] > 1 / 19) last = i; if (i - last < 65) bent[i] = 1; } last = 1e9; for (let i = n - 1; i >= 0; i--) { if (kap[i] > 1 / 19) last = i; if (last - i < 65) bent[i] = 1; } }
  // which point of the map's line belongs to which of ours (-1: none lies right here): both run the same way and neither ever turns back
  const on = new Int32Array(n).fill(-1), m = M.length, dir = (A, i, q) => { const a = A[Math.max(0, i - 2)], b = A[Math.min(q - 1, i + 2)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
  { let j = 0, i0 = 0; for (let i = 0; i < n; i++) { let b = 9, bj = -1; const t = dir(P, i, n); for (let k = Math.max(j, j + i - i0 - 45); k < Math.min(m, j + i - i0 + 20); k++) { const d = (M[k][0] - P[i][0]) ** 2 + (M[k][1] - P[i][1]) ** 2; if (d >= b) continue; const u = dir(M, k, m); if (t[0] * u[0] + t[1] * u[1] < 0.75) continue; b = d; bj = k; } if (bj >= 0) { on[i] = j = bj; i0 = i; } } }
  for (let i = 0; i < n; i++) {
    const [x, z] = P[i]; if (bent[i]) for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) for (const j of G.get(cell(x + u * C, z + v * C, C)) || []) { if (i - j < NEAR || !bent[j] || Math.hypot(P[j][0] - x, P[j][1] - z) > CLEAR + 0.5) continue; bad[i] = bad[j] = 1; }
    const k = cell(x, z, C), L = G.get(k); if (L) L.push(i); else G.set(k, [i]);
  }
  const out = []; for (let i = 0; i < n; i++) if (bad[i]) { let a = Math.max(0, i - 40), b = Math.min(n - 1, i + 40); while (a > 0 && on[a] < 0) a--; while (b < n - 1 && on[b] < 0) b++; const l = out[out.length - 1]; if (l && a - l[1] < 30) l[1] = Math.max(l[1], b); else out.push([a, b]); }
  return out.map(([a, b]) => [a, b, on[a], on[b]]).filter(([a, b, u, v]) => u >= 0 && v > u + 30 && !crosses(M, u, v));
}
function crosses(M, a, b) {
  const G = new Map(), C = 16; for (let i = a; i < b; i++) { const p = M[i], q = M[i + 1]; for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) for (const j of G.get(cell(p[0] + u * C, p[1] + v * C, C)) || []) { if (i - j < 4) continue; const c = M[j], d = M[j + 1], rx = q[0] - p[0], rz = q[1] - p[1], qx = d[0] - c[0], qz = d[1] - c[1], D = rx * qz - rz * qx; if (Math.abs(D) < 1e-9) continue; const t = ((c[0] - p[0]) * qz - (c[1] - p[1]) * qx) / D, w = ((c[0] - p[0]) * rz - (c[1] - p[1]) * rx) / D; if (t >= 0 && t < 1 && w >= 0 && w < 1) return true; } const k = cell(p[0], p[1], C), L = G.get(k); if (L) L.push(i); else G.set(k, [i]); } return false;
}
// The line P with its knots laid out anew. The map's own line is taken there and pushed into shape, a little at a time: no bend tighter than
// TIGHT, no two legs closer than CLEAR, and otherwise as near to the map as that allows
export function untangle(P, M) {
  const K = knots(P, M); if (!K.length) return { P, K: [] }; const out = [], keep = []; let at = 0;
  for (const [a, b, u, v] of K) {
    const Q = solve(M.slice(u, v + 1), P.slice(a, a + 4), P.slice(b - 3, b + 1)); for (let i = at; i < a; i++) out.push(P[i]); keep.push([out.length, out.length + Q.length - 1]); for (const q of Q) out.push(q); at = b + 1;
  }
  for (let i = at; i < P.length; i++) out.push(P[i]); return { P: out, K: keep };
}
// A, B: the four points at either end, which stay where they are
function solve(M, A, B) {
  M = M.map((p) => p.slice()); { const n = M.length, e = Math.min(18, Math.floor(n / 4)), da = [A[0][0] - M[0][0], A[0][1] - M[0][1]], db = [B[3][0] - M[n - 1][0], B[3][1] - M[n - 1][1]]; for (let i = 0; i < e; i++) { const w = (1 - i / e) ** 2; M[i][0] += da[0] * w; M[i][1] += da[1] * w; M[n - 1 - i][0] += db[0] * w; M[n - 1 - i][1] += db[1] * w; } }
  // every point stays tied to its own place on the map: so a leg gives way sideways, but does not shrink
  // At the turn itself, X, Z point outwards: whatever happens to its shape, it is to reach as far out as on the map
  const T = even(M), n = T.length, Q = T.map((p) => p.slice()), X = new Float32Array(n), Z = new Float32Array(n); let near = [];
  for (let i = 0; i < n; i++) { const a = T[Math.max(0, i - 14)], b = T[Math.min(n - 1, i + 14)], x = T[i][0] - (a[0] + b[0]) / 2, z = T[i][1] - (a[1] + b[1]) / 2, l = Math.hypot(x, z); if (l > 13) { X[i] = x / l; Z[i] = z / l; } }
  for (let it = 0; it < 1200; it++) {
    if (it % 30 === 0) { const G = new Map(), C = CLEAR + 4; near = []; for (let i = 0; i < n; i++) { const [x, z] = Q[i]; for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) for (const j of G.get(cell(x + u * C, z + v * C, C)) || []) if (i - j >= NEAR && Math.hypot(Q[j][0] - x, Q[j][1] - z) < CLEAR + 4) near.push(i, j); const q = cell(x, z, C), L = G.get(q); if (L) L.push(i); else G.set(q, [i]); } }      // which legs are neighbours
    const pull = it < 300 ? 0.03 : it < 800 ? 0.004 : 0;
    for (let i = 3; i < n - 3; i++) { const x = T[i][0] - Q[i][0], z = T[i][1] - Q[i][1], o = X[i] || Z[i] ? Math.max(0, x * X[i] + z * Z[i]) * (it < 800 ? 0.06 : 0.008) : 0, k = X[i] || Z[i] ? pull * 0.3 : pull; Q[i][0] += x * k + X[i] * o; Q[i][1] += z * k + Z[i] * o; }
    for (let q = 0; q < near.length; q += 2) { const a = Q[near[q]], b = Q[near[q + 1]]; if (!a || !b) continue; const dx = b[0] - a[0], dz = b[1] - a[1], d = Math.hypot(dx, dz); if (d >= CLEAR || d < 1e-3) continue; const f = (CLEAR - d) / d * 0.22; a[0] -= dx * f; a[1] -= dz * f; b[0] += dx * f; b[1] += dz * f; }
    for (const s of [4, 3, 2]) for (let i = s; i < n - s; i++) { const a = Q[i - s], c = Q[i + s], p = Q[i], mx = (a[0] + c[0]) / 2 - p[0], mz = (a[1] + c[1]) / 2 - p[1], h = Math.hypot(mx, mz), ch = Math.hypot(c[0] - a[0], c[1] - a[1]) / 2, lim = Math.max(0.05, TIGHT - Math.sqrt(Math.max(0, TIGHT * TIGHT - ch * ch))); if (h <= lim) continue; const f = (h - lim) / h * 0.5; p[0] += mx * f; p[1] += mz * f; a[0] -= mx * f * 0.5; a[1] -= mz * f * 0.5; c[0] -= mx * f * 0.5; c[1] -= mz * f * 0.5; }
    for (let i = 1; i < n - 1; i++) { const a = Q[i - 1], c = Q[i + 1], tx = c[0] - a[0], tz = c[1] - a[1], l = tx * tx + tz * tz || 1, mx = (a[0] + c[0]) / 2 - Q[i][0], mz = (a[1] + c[1]) / 2 - Q[i][1], t = (mx * tx + mz * tz) / l * 0.4; Q[i][0] += tx * t + mx * 0.004; Q[i][1] += tz * t + mz * 0.004; }      // evenly spaced again
    for (let i = 0; i < 4; i++) { Q[i][0] = A[i][0]; Q[i][1] = A[i][1]; Q[n - 1 - i][0] = B[3 - i][0]; Q[n - 1 - i][1] = B[3 - i][1]; }
  }
  return even(Q);
}

// ---------------------------------------------------------------- where a wall is needed
// One leg above another with no room between them for a bank: route.terr[side] tells for every 4 m of the upper one how high the lower
// one lies there and how much room there is, route.foot[side] for the lower one that a wall stands beside it.
const G4 = 4, FALL = 0.62;
export function terraces(rt) {
  rt.terr = rt.foot = null; if (!rt.folds || !rt.folds.length) return; const T = [new Map(), new Map()], F = [new Map(), new Map()], sec = {};
  for (const [a, b] of rt.folds) for (const sg of [1, -1]) {
    const R = []; for (let s = Math.max(0, Math.round((a - 40) / G4) * G4); s <= Math.min(rt.len, b + 40); s += G4) {
      const p = rt.pos(s), t = rt.heading(s), nx = Math.cos(t) * sg, nz = -Math.sin(t) * sg, w = rt.half(s, sg), y = rt.elev(s); let best = null;
      if (!rt.onBridge(s) && !rt.inTunnel(s, 6) && rt.depth(s) < 0.1 && !rt.view(s) && rt.lot(s) < 0.1) for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const q of rt.cells.get((Math.floor(p[0] / 48) + i) * 100003 + Math.floor(p[1] / 48) + j) || []) {
        if (Math.abs(q.s - s) < 38 || q.s < 0 || q.s > rt.len) continue; const dx = q.x - p[0], dz = q.z - p[1], lat = dx * nx + dz * nz, al = dx * nz * sg - dz * nx * sg; if (lat < 4 || Math.abs(al) > 5.5 || lat > 44 || (best && lat > best.lat)) continue; best = { lat, q, al };
      }
      let o = null, raw = null; if (best && !rt.inTunnel(best.q.s, 8)) { const q = best.q, os = (p[0] - q.x) * q.cs - (p[1] - q.z) * q.sn > 0 ? 1 : -1, gap = best.lat - w - (os > 0 ? q.wl : q.wr), dh = y - q.y; if (dh > 0.3) raw = { y: Math.min(y - 0.3, q.y + Math.max(0, gap - 3) * FALL), gap: Math.max(0.3, gap), t: q.s, os, f: 1 }; if (dh > 0.8 && gap < dh / FALL + 1.2) o = raw; } R.push([s, o, raw]);
    }
    for (let i = 0; i < R.length; i++) if (!R[i][1]) { const l = R[i - 1]?.[1], n = [1, 2, 3].map((k) => R[i + k]?.[1]).find(Boolean); if (l && n) R[i][1] = { ...l, y: Math.min(l.y, n.y) }; }      // no gaps of a few metres
    // a wall does not end at once: over its last 24 m it sinks into the bank that takes its place
    const full = R.map((e) => !!e[1]); for (let i = 0; i < R.length; i++) if (!full[i]) { let d = 9, l = null; for (let k = 1; k < 7; k++) if (full[i - k] || full[i + k]) { d = k; l = R[full[i - k] ? i - k : i + k][1]; break; } const s = R[i][0]; if (d < 7 && !rt.onBridge(s) && !rt.inTunnel(s, 6)) R[i][1] = { ...(R[i][2] || l), f: ss(7, 0, d) }; }
    for (let i = 0; i < R.length;) { if (!R[i][1]) { i++; continue; } let j = i; while (j < R.length && R[j][1]) j++; if (j - i > 1) for (let k = i; k < j; k++) { const [s, o] = R[k]; T[sg > 0 ? 0 : 1].set(Math.round(s / G4), o); if (o.f > 0.5) for (const d of [-1, 0, 1]) F[o.os > 0 ? 0 : 1].set(Math.round(o.t / G4) + d, o.gap); } i = j; }
  }
  void sec; if (T[0].size + T[1].size) { rt.terr = T; rt.foot = F; }
}
export const walled = (rt, s, sg) => (rt.terr ? rt.terr[sg > 0 ? 0 : 1].get(Math.round(s / G4)) : undefined);
export const footed = (rt, s, sg) => (rt.foot ? rt.foot[sg > 0 ? 0 : 1].get(Math.round(s / G4)) : undefined);
export const folded = (rt, s, pad = 0) => !!rt.folds && rt.folds.some(([a, b]) => s > a - pad && s < b + pad);

// The ground between two legs. L: the passes of the road near by [distance, node, along, half width], nearest first; h: the land as it is there.
// Pictures of the land have pixels as large as the whole space between the legs, so there it is laid from the one to the other instead
export function between(rt, L, x, z, h, res) {
  let A = null, B = null, p = null, dot = 1; const v = (e) => { const [a, q, al] = e, c = Math.max(-4, Math.min(4, al)); return [(q.x + q.sn * c - x) / (a || 1), (q.z + q.cs * c - z) / (a || 1)]; };
  for (const e of L) { const q = e[1]; if (q.id !== undefined || q.br || rt.inTunnel(q.s + e[2], 2)) continue; if (!A) { A = e; p = v(e); } else if (Math.abs(q.s - A[1].s) > 38) { const r = v(e); dot = p[0] * r[0] + p[1] * r[1]; if (dot <= 0.1) { B = e; break; } } } if (!B) return h;      // the next leg on the other side, not one further back on the same
  const ta = A[0] - A[3], tb = B[0] - B[3]; if (ta <= 0) return h;
  const ya = rt.elev(Math.max(0, Math.min(rt.len, A[1].s + A[2]))), yb = rt.elev(Math.max(0, Math.min(rt.len, B[1].s + B[2]))), k = (1 - ss(28, 60, ta + tb)) * ss(0.1, -0.5, dot), up = ya > yb ? A : B, lo = up === A ? B : A, sd = (x - up[1].x) * up[1].cs - (z - up[1].z) * up[1].sn > 0 ? 1 : -1;
  const b = ya + (yb - ya) * ta / (ta + tb) - 0.35, o = walled(rt, up[1].s + up[2], sd); if (!o) return h + (b - h) * k;
  const yl = Math.min(ya, yb), f0 = 1.5 + res * 0.3, g = Math.min(b, yl - 0.35 + Math.max(0, lo[0] - lo[3] - f0) * Math.max(0.05, Math.min(FALL * 1.25, (o.y - yl) / Math.max(1, ta + tb - f0 - 0.5)))); return h + (b + (g - b) * o.f - h) * Math.max(k, ss(0, -0.3, dot) * o.f);
}
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// Under a leg held up by a wall the land stays low behind it, or it would show through the stones; it comes up on the far side
export function under(rt, s, lat, w, u, res) {
  for (const sg of [1, -1]) { const o = walled(rt, s, sg); if (!o) continue; const v = rt.half(s, sg) - sg * lat; u = Math.min(u, u + (Math.min(u, o.y - 0.4) - u) * o.f * (1 - ss(Math.min(res + 0.8, 5), Math.min(res + 4.5, 2 * w - 1), v))); } return u;
}

// ---------------------------------------------------------------- the walls themselves
let stone = null;
// rough blocks of grey mountain stone in uneven courses, 3.2 x 3.2 m of wall
function stonePic() {
  const N = 512, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d'); let sd = 11; const R = () => (sd = (sd * 16807) % 2147483647) / 2147483647; g.fillStyle = '#6f6b63'; g.fillRect(0, 0, N, N);
  const H = [42, 56, 38, 50, 44, 60, 40, 52, 46, 44, 40]; for (let y = 0, r = 0; y < N; r++) { const h = Math.min(N - y, H[r % 11]); let x = -R() * 50; const x0 = x; while (x < N + x0) { let w = 34 + R() * 66; if (N + x0 - x - w < 30) w = N + x0 - x; const v = 128 + R() * 62, t = R() * 14 - 5; for (const o of [0, N]) { const X = x + o + 2.5, Y = y + 2.5, W = w - 5, Q = h - 5; g.fillStyle = `rgb(${v + t | 0},${v | 0},${v - 5 - t | 0})`; g.beginPath(); g.moveTo(X + 4 * R(), Y + 5 * R()); g.lineTo(X + W * 0.5, Y + 3 * R()); g.lineTo(X + W, Y + 5 * R()); g.lineTo(X + W - 3 * R(), Y + Q); g.lineTo(X + 4 * R(), Y + Q - 3 * R()); g.fill(); g.fillStyle = 'rgba(255,250,240,.16)'; g.fillRect(X + 4, Y + 3, W - 9, 3); g.fillStyle = 'rgba(20,18,16,.22)'; g.fillRect(X + 3, Y + Q - 5, W - 6, 4); for (let i = 0; i < W * Q / 90; i++) { g.fillStyle = R() < 0.5 ? 'rgba(30,28,24,.14)' : 'rgba(240,236,226,.12)'; g.fillRect(X + 3 + R() * (W - 8), Y + 3 + R() * (Q - 8), 1 + R() * 4, 1 + R() * 3); } } x += w; } y += h; }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
export function stoneMat() { return stone ??= detail(new THREE.MeshStandardMaterial({ map: stonePic(), roughness: 0.95 }), { macro: 0.3, macroScale: 1 / 14, fine: 0.1, wet: 0.4, snow: 0.2 }); }
export function* walls(cy, rt, k0, CH, add) {
  if (!rt.terr) return; const p = [], uv = [], ix = []; let n = 0; const quad = (a, b, c, d, ua, ub, uc, ud) => { p.push(...a, ...b, ...c, ...d); uv.push(...ua, ...ub, ...uc, ...ud); ix.push(n, n + 1, n + 2, n, n + 2, n + 3); n += 4; };
  for (const sg of [1, -1]) { let a = null; for (let r = 0; r <= CH; r++) {
    const s = cy.sAt(k0 + r), d = cy.railK(k0 + r, sg), y = cy.at(s, 0)[1], at = (q, h) => { const c = cy.at(s, sg * q); return [c[0], h, c[2]]; }; let o = walled(rt, s, sg), g = 0;
    if (!rt.inTunnel(s, 2) && !rt.onBridge(s)) { let near = !!o; for (let i = 1; i < 7 && !near; i++) near = !!walled(rt, s - i * G4, sg) || !!walled(rt, s + i * G4, sg); if (near) { const c = at(d + 1, 0); g = rt.ground(c[0], c[2], 4); if (o && o.f < 0.75) o = y - g > 1 || o.f > 0.5 ? { y: g + 0.4 } : null; else if (!o && y - g > 1.9) o = { y: g + 0.4 }; } else o = null; } else o = null;      // past its end it runs on until the bank has come up to it
    if (!o) { if (a) end(a); a = null; continue; } const low = Math.min(y - 1.2, o.y - 1.1, g - 0.7);
    const pts = [at(d - 0.06, y - 0.12), at(d - 0.06, y + 0.7), at(d - 0.1, y + 0.7), at(d - 0.1, y + 0.82), at(d + 0.46, y + 0.82), at(d + 0.46, y + 0.7), at(d + 0.42, y + 0.7), at(d + 0.42 + Math.min(0.5, (y - low) * 0.035), low)], u = s / 3.2, V = [0, 0.82, 0.83, 0.88, 1.1, 1.15, 1.16, 1.16 + (y + 0.7 - low)].map((v) => [u, -v / 3.2]), b = { pts, V };
    if (a && !cy.seam(k0 + r - 1)) for (let i = 0; i < 7; i++) { if (sg > 0) quad(a.pts[i], b.pts[i], b.pts[i + 1], a.pts[i + 1], a.V[i], b.V[i], b.V[i + 1], a.V[i + 1]); else quad(b.pts[i], a.pts[i], a.pts[i + 1], b.pts[i + 1], b.V[i], a.V[i], a.V[i + 1], b.V[i + 1]); } else end(b); a = b; if (r % 12 === 11) yield 'wall';
  } }
  function end(e) { const q = e.pts; for (const c of [[q[0], q[1], q[6], q[7]], [q[7], q[6], q[1], q[0]]]) quad(...c, [0, 0], [0, 0.3], [0.17, 0.3], [0.17, 0]); }
  if (!n) return; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); const m = g.toNonIndexed(); m.computeVertexNormals();
  add(m, stoneMat()); yield 'wall';
}
