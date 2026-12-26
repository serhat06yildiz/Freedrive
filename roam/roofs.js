// What sits on top of a house: pitched roofs with eaves one can look under, gables, chimneys, dormers, and what people put up there -
// water heaters, solar panels, dishes, lift houses. Everything is written into the buffers of city.js; no picture of its own, no draw call of its own.
const hash = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

// a flat polygon with its front towards `want`
export function poly(buf, k, V, c, want, U = null) {
  const B = buf(k), [a, b, d] = V, ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2], f = (uy * vz - uz * vy) * want[0] + (uz * vx - ux * vz) * want[1] + (ux * vy - uy * vx) * want[2] >= 0;
  V.forEach((p, i) => { B.p.push(p[0], p[1], p[2]); B.u.push(U ? U[i][0] : 0, U ? U[i][1] : 0); B.c.push(c[0], c[1], c[2]); }); for (let i = 1; i < V.length - 1; i++) if (f) B.i.push(B.n, B.n + i, B.n + i + 1); else B.i.push(B.n, B.n + i + 1, B.n + i); B.n += V.length;
}
// a box on a frame: o its middle at the bottom, t and n unit vectors on the ground, half sizes a (along t) and b, from y0 to y1; no floor unless asked
export function crate(buf, k, o, t, n, a, b, y0, y1, c, floor = false) {
  const C = [[-a, -b], [a, -b], [a, b], [-a, b]].map(([p, q]) => [o[0] + t[0] * p + n[0] * q, o[1] + t[1] * p + n[1] * q]); for (let i = 0; i < 4; i++) { const p = C[i], q = C[(i + 1) % 4], w = [(p[0] + q[0]) / 2 - o[0], 0, (p[1] + q[1]) / 2 - o[1]], s = i % 2 ? 0.88 : 1; poly(buf, k, [[p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]]], [c[0] * s, c[1] * s, c[2] * s], w); }
  poly(buf, k, C.map((p) => [p[0], y1, p[1]]), c, [0, 1, 0]); if (floor) poly(buf, k, C.map((p) => [p[0], y0, p[1]]), [c[0] * 0.7, c[1] * 0.7, c[2] * 0.7], [0, -1, 0]);
}
// an outline moved outwards by d (inwards if negative); null if that turns it inside out
export function offset(Q, d) {
  const n = Q.length, N = Q.map((a, i) => { const e = Q[(i + 1) % n], l = Math.hypot(e[0] - a[0], e[1] - a[1]) || 1; return [(e[1] - a[1]) / l, -(e[0] - a[0]) / l]; }), o = Q.map((p, i) => { const a = N[(i + n - 1) % n], b = N[i], k = d / Math.max(0.35, 1 + a[0] * b[0] + a[1] * b[1]); return [p[0] + (a[0] + b[0]) * k, p[1] + (a[1] + b[1]) * k]; });
  for (let i = 0; i < n; i++) { const a = Q[i], e = Q[(i + 1) % n], p = o[i], q = o[(i + 1) % n]; if ((e[0] - a[0]) * (q[0] - p[0]) + (e[1] - a[1]) * (q[1] - p[1]) <= 0.02) return null; } return o;
}
export const within = (Q, x, z) => { let on = false; for (let i = 0, j = Q.length - 1; i < Q.length; j = i++) if ((Q[i][1] > z) !== (Q[j][1] > z) && x < (Q[j][0] - Q[i][0]) * (z - Q[i][1]) / (Q[j][1] - Q[i][1]) + Q[i][0]) on = !on; return on; };

// fronts with boards or stones: the strip under the windows, which holds none, repeats up the gable
const STRIP = { 7: [0.07, 0.2], 8: [0.02, 0.18], 9: [0.004, 0.16], 11: [0.004, 0.16], 12: [0.004, 0.16], 13: [0.03, 0.17] };
const pane = (num, u) => [[u + 0.24, num + 0.2], [u + 0.76, num + 0.2], [u + 0.76, num + 0.82], [u + 0.24, num + 0.82]];

// A pitched roof over four corners. ridge along the longer side unless cross. Returns the sloping planes for what goes on them
export function pitched(buf, Q, y1, { seed, gable = false, cross = false, run = 0.46, out = 0.6, end = out, rise = 3.2, tint = [1, 1, 1], wall = [0.86, 0.83, 0.77], sheet = -1, num = 0, trim = [0.8, 0.77, 0.72], under = [0.62, 0.58, 0.52] }) {
  const L2 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), s = (L2(Q[0], Q[1]) < L2(Q[1], Q[2]) ? 1 : 0) ^ (cross ? 1 : 0), q = [0, 1, 2, 3].map((k) => Q[(k + s) % 4]), mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], m0 = mid(q[3], q[0]), m1 = mid(q[1], q[2]), L = L2(m0, m1) || 1, u = [(m1[0] - m0[0]) / L, (m1[1] - m0[1]) / L], wd = (L2(q[0], q[3]) + L2(q[1], q[2])) / 4, p = [(q[0][0] - m0[0]) / (L2(q[0], m0) || 1), (q[0][1] - m0[1]) / (L2(q[0], m0) || 1)];
  const rh = Math.min(rise, wd * run), t = rh / wd, ye = y1 - out * t, yr = y1 + rh, T = 0.12, inn = gable ? -end : Math.min(L * 0.49, wd), g = gable ? end : out, tone = 0.86 + 0.2 * hash(seed * 77), C = tint.map((v) => v * tone);
  const E = [[q[0], 1, -1], [q[1], 1, 1], [q[2], -1, 1], [q[3], -1, -1]].map(([a, k, e]) => [a[0] + p[0] * out * k + u[0] * g * e, ye, a[1] + p[1] * out * k + u[1] * g * e]), A = [m0[0] + u[0] * inn, yr, m0[1] + u[1] * inn], Z = [m1[0] - u[0] * inn, yr, m1[1] - u[1] * inn], up = (v, h) => [v[0], v[1] + h, v[2]], sl = Math.hypot(1, t);
  const F = [[E[0], E[1], Z, A], [E[2], E[3], A, Z]]; if (!gable) F.push([E[1], E[2], Z], [E[3], E[0], A]);
  for (const f of F) { const a = f[0], b = f[1], l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, uv = f.map((v) => { const x = ((v[0] - a[0]) * (b[0] - a[0]) + (v[2] - a[2]) * (b[2] - a[2])) / l, y = Math.abs((v[0] - a[0]) * (b[2] - a[2]) - (v[2] - a[2]) * (b[0] - a[0])) / l; return [x / 3, y * sl / 3]; }); poly(buf, 'tile', f.map((v) => up(v, T)), C, [0, 1, 0], uv); poly(buf, 'plain', f, under, [0, -1, 0]); }
  const rim = [[E[0], E[1], p], [E[2], E[3], [-p[0], -p[1]]]]; if (gable) rim.push([E[1], Z, u], [Z, E[2], u], [E[3], A, [-u[0], -u[1]]], [A, E[0], [-u[0], -u[1]]]); else rim.push([E[1], E[2], u], [E[3], E[0], [-u[0], -u[1]]]);
  for (const [a, b, w] of rim) poly(buf, 'plain', [a, b, up(b, T), up(a, T)], trim, [w[0], 0, w[1]]);
  if (gable) for (const [a, b, m, w] of [[q[3], q[0], m0, [-u[0], 0, -u[1]]], [q[2], q[1], m1, [u[0], 0, u[1]]]]) {
    const st = STRIP[sheet], W = L2(a, b), bays = Math.max(1, Math.round(W / 3.1)), at = (f, h) => { const k = h / rh * 0.5; const e = k + (1 - 2 * k) * f; return [a[0] + (b[0] - a[0]) * e, y1 + h, a[1] + (b[1] - a[1]) * e]; };
    if (!st) poly(buf, 'plain', [[a[0], y1, a[1]], [b[0], y1, b[1]], [m[0], yr, m[1]]], wall, w); else { const hs = (st[1] - st[0]) * 3.05, n = Math.max(1, Math.ceil(rh / hs)); for (let i = 0; i < n; i++) { const h0 = i * hs, h1 = Math.min(rh, h0 + hs), v1 = st[0] + (h1 - h0) / 3.05, U = (h, v) => [0, 1].map((f) => { const k = h / rh * 0.5; return [(k + (1 - 2 * k) * f) * bays + (sheet === 8 ? i * 1.37 % 4 : 0), num + v]; }), lo = U(h0, st[0]), hi = U(h1, v1); poly(buf, 'fac' + sheet, [at(0, h0), at(1, h0), at(1, h1), at(0, h1)].slice(0, h1 >= rh ? 3 : 4), wall, w, [lo[0], lo[1], hi[1], hi[0]].slice(0, h1 >= rh ? 3 : 4)); } }
    if (rh > 2.1 && sheet >= 0) { const hw = Math.min(0.95, W * 0.12), y = y1 + 0.35, h = Math.min(1.7, rh - 1.3), o = 0.04, x0 = [m[0] - (b[0] - a[0]) / W * hw + w[0] * o, m[1] - (b[1] - a[1]) / W * hw + w[2] * o], x1 = [m[0] + (b[0] - a[0]) / W * hw + w[0] * o, m[1] + (b[1] - a[1]) / W * hw + w[2] * o]; if (h > 0.8) poly(buf, 'fac0', [[x0[0], y, x0[1]], [x1[0], y, x1[1]], [x1[0], y + h, x1[1]], [x0[0], y + h, x0[1]]], wall, w, pane(num + Math.floor(hash(seed * 3) * 9), 0)); }
  }
  // the two long planes: a point k along (0..1), f of the way from the wall up to the ridge
  const plane = (sg) => ({ n: [p[0] * sg, p[1] * sg], at: (k, f, h = 0) => { const a = gable ? 0 : inn * f, x = a + (L - 2 * a) * k; return [m0[0] + u[0] * x + p[0] * sg * wd * (1 - f), y1 + rh * f + T + h, m0[1] + u[1] * x + p[1] * sg * wd * (1 - f)]; } });
  return { planes: [plane(1), plane(-1)], A, Z, rh, wd, L, u, t, y1, gable, inn: gable ? 0 : inn };
}
// a roof over any other outline: sloping all round up to a flat middle that nobody sees from the street
export function skirted(buf, Q, y1, w, { seed, run = 0.46, out = 0.6, tint = [1, 1, 1], trim = [0.8, 0.77, 0.72], under = [0.62, 0.58, 0.52] }, flat) {
  let inn = Math.min(w * 0.36, 4.4), I = null; for (let k = 0; k < 4 && !(I = offset(Q, -inn)); k++) inn *= 0.62; const O = offset(Q, out); if (!I || !O) return false; const T = 0.12, ye = y1 - out * run, yt = y1 + inn * run, n = Q.length, tone = 0.86 + 0.2 * hash(seed * 77), C = tint.map((v) => v * tone), sl = Math.hypot(1, run) * (out + inn) / 3;
  for (let i = 0; i < n; i++) { const j = (i + 1) % n, a = O[i], b = O[j], c = I[j], d = I[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, x = (v) => ((v[0] - a[0]) * (b[0] - a[0]) + (v[1] - a[1]) * (b[1] - a[1])) / l / 3, w2 = [(b[1] - a[1]) / l, 0, -(b[0] - a[0]) / l]; poly(buf, 'tile', [[a[0], ye + T, a[1]], [b[0], ye + T, b[1]], [c[0], yt + T, c[1]], [d[0], yt + T, d[1]]], C, [0, 1, 0], [[0, 0], [l / 3, 0], [x(c), sl], [x(d), sl]]); poly(buf, 'plain', [[a[0], ye, a[1]], [b[0], ye, b[1]], [Q[j][0], y1, Q[j][1]], [Q[i][0], y1, Q[i][1]]], under, [0, -1, 0]); poly(buf, 'plain', [[a[0], ye, a[1]], [b[0], ye, b[1]], [b[0], ye + T, b[1]], [a[0], ye + T, a[1]]], trim, w2); }
  flat('plain', I, yt + T, [0.36, 0.3, 0.27]); return true;
}
// the edge of a flat roof: a slab that reaches out over the walls
export function eaves(buf, Q, y, out, th, c) {
  const O = offset(Q, out); if (!O) return; const n = Q.length; for (let i = 0; i < n; i++) { const j = (i + 1) % n, a = O[i], b = O[j], p = Q[i], q = Q[j], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; poly(buf, 'plain', [[a[0], y, a[1]], [b[0], y, b[1]], [b[0], y + th, b[1]], [a[0], y + th, a[1]]], c, [(b[1] - a[1]) / l, 0, -(b[0] - a[0]) / l]); poly(buf, 'plain', [[a[0], y, a[1]], [b[0], y, b[1]], [q[0], y, q[1]], [p[0], y, p[1]]], [c[0] * 0.62, c[1] * 0.62, c[2] * 0.62], [0, -1, 0]); poly(buf, 'plain', [[a[0], y + th, a[1]], [b[0], y + th, b[1]], [q[0], y + th, q[1]], [p[0], y + th, p[1]]], c, [0, 1, 0]); }
}

// ---------------------------------------------------------------- what stands on it
const K = 'cati', X = [1, 0], Y = [0, 1], SUN = [0.045, 0.065, 0.12];      // the south is towards -z
export function chimney(buf, x, z, y0, y1, w, c, u = X) { const n = [-u[1], u[0]]; crate(buf, K, [x, z], u, n, w, w * 0.8, y0, y1, c); crate(buf, K, [x, z], u, n, w + 0.07, w * 0.8 + 0.07, y1 - 0.02, y1 + 0.09, [c[0] * 0.62, c[1] * 0.62, c[2] * 0.62], true); }
function dish(buf, x, y, z, r, az) {      // it looks up into the southern sky
  const f = [Math.sin(az) * 0.8, 0.6, -Math.cos(az) * 0.8], s = [Math.cos(az), 0, Math.sin(az)], t = [f[1] * s[2] - f[2] * s[1], f[2] * s[0] - f[0] * s[2], f[0] * s[1] - f[1] * s[0]], V = []; for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, c = Math.cos(a) * r, d = Math.sin(a) * r * 1.08; V.push([x + s[0] * c + t[0] * d, y + s[1] * c + t[1] * d, z + s[2] * c + t[2] * d]); }
  poly(buf, K, V, [0.86, 0.86, 0.84], f); poly(buf, K, V, [0.5, 0.5, 0.49], [-f[0], -f[1], -f[2]]); crate(buf, K, [x - f[0] * 0.12, z - f[2] * 0.12], X, Y, 0.03, 0.03, y - r - 0.5, y, [0.4, 0.4, 0.41]);
}
function heater(buf, x, y, z) {      // a solar water heater on its frame: two collectors leaning to the sun, the tank above them
  for (const s of [-0.52, 0.52]) { poly(buf, K, [[x + s - 0.48, y + 0.2, z - 0.75], [x + s + 0.48, y + 0.2, z - 0.75], [x + s + 0.48, y + 1.25, z + 0.55], [x + s - 0.48, y + 1.25, z + 0.55]], SUN, [0, 1, -1]); poly(buf, K, [[x + s - 0.48, y + 0.17, z - 0.75], [x + s + 0.48, y + 0.17, z - 0.75], [x + s + 0.48, y + 1.22, z + 0.55], [x + s - 0.48, y + 1.22, z + 0.55]], [0.5, 0.51, 0.52], [0, -1, 1]); }
  crate(buf, K, [x, z + 0.72], X, Y, 1.02, 0.24, y + 1.2, y + 1.68, [0.84, 0.85, 0.86], true);
}
const aerial = (buf, x, y, z, h) => { crate(buf, K, [x, z], X, Y, 0.022, 0.022, y, y + h, [0.42, 0.43, 0.44]); for (const k of [0.98, 0.9, 0.82]) for (const s of [1, -1]) poly(buf, K, [[x - 0.55 * k, y + h * k - 0.045, z], [x + 0.55 * k, y + h * k - 0.045, z], [x + 0.55 * k, y + h * k, z], [x - 0.55 * k, y + h * k, z]], [0.5, 0.51, 0.52], [0, 0, s]); };

// on: { solar, pv, dish, stack, dormer, aerial }: how many of a hundred houses have such a thing; R: what pitched() returned
export function dressPitched(buf, R, { seed, on, wall, num, tint, fl }) {
  const h = (k) => hash(seed * 313.7 + k), { planes, rh, wd, L, u, y1 } = R, south = planes[0].n[1] < planes[1].n[1] ? planes[0] : planes[1], long = L - 2 * R.inn;
  if (h(1) < (on.stack ?? 0.75)) { const n = L > 13 ? 2 : 1; for (let i = 0; i < n; i++) { const P = planes[h(2 + i) < 0.5 ? 0 : 1], q = P.at(on.stack === 1 ? (i ? 0.95 : 0.05) : n > 1 ? (i ? 0.78 : 0.24) : 0.25 + 0.5 * h(4), 0.8), w = 0.3 + 0.16 * h(5); chimney(buf, q[0], q[2], q[1] - 0.5, y1 + rh + 0.55 + 0.45 * h(6), w, on.stack === 1 ? [0.5, 0.29, 0.22] : h(7) < 0.5 ? [0.82, 0.79, 0.73] : [0.6, 0.41, 0.33], u); if (on.stack === 1) for (const s of [-0.16, 0.16]) crate(buf, K, [q[0] + u[0] * s, q[2] + u[1] * s], u, [-u[1], u[0]], 0.09, 0.09, y1 + rh + 0.6, y1 + rh + 1.4, [0.62, 0.34, 0.24]); } }
  if (on.solar && h(8) < on.solar && wd > 2.4) { const k = 0.3 + 0.4 * h(9), l = 1 / Math.max(4, long), a = south.at(k - l, 0.3, 0.09), b = south.at(k + l, 0.3, 0.09), c = south.at(k + l, 0.68, 0.09), d = south.at(k - l, 0.68, 0.09), n = [south.n[0], 1, south.n[1]]; poly(buf, K, [a, b, c, d], SUN, n); const m = [(c[0] + d[0]) / 2, (c[2] + d[2]) / 2]; crate(buf, K, [m[0] - south.n[0] * 0.25, m[1] - south.n[1] * 0.25], u, [-u[1], u[0]], 0.95, 0.24, c[1] - 0.02, c[1] + 0.48, [0.84, 0.85, 0.86], true); }
  if (on.pv && h(10) < on.pv && long > 6) { const w = Math.min(0.42, 3.2 / long), n = [south.n[0], 1, south.n[1]], F = (k, f) => south.at(0.5 + k * w, f, 0.08); for (let i = 0; i < 4; i++) for (const [f0, f1] of [[0.2, 0.52], [0.54, 0.86]]) poly(buf, K, [F(-1 + i * 0.5 + 0.015, f0), F(-0.5 + i * 0.5 - 0.015, f0), F(-0.5 + i * 0.5 - 0.015, f1), F(-1 + i * 0.5 + 0.015, f1)], [0.05, 0.06, 0.1], n); }
  if (on.dormer && rh > 2.5 && h(11) < on.dormer) { const n = Math.max(1, Math.floor(long / 4.6)), hb = 0.55, hh = 1.35, t = rh / wd; for (const P of planes) for (let i = 0; i < n; i++) { const k = (i + 0.5) / n, f0 = hb / rh, f1 = Math.min(0.97, (hb + hh) / rh), c = P.at(k, f0, 0), b = P.at(k, f1, 0), w = 0.72, V = (o, s, y) => [o[0] + u[0] * s, y, o[2] + u[1] * s], y0 = c[1] - 0.1, yt = c[1] + hh, N = [P.n[0], 0, P.n[1]], C = wall; void t; poly(buf, 'fac0', [V(c, -w, y0), V(c, w, y0), V(c, w, yt), V(c, -w, yt)], C, N, pane(num + i, 0)); for (const s of [-1, 1]) poly(buf, 'plain', [V(c, s * w, y0), V(c, s * w, yt), V(b, s * w, b[1])], C, [u[0] * s, 0, u[1] * s]); const o = 0.16, fr = [c[0] + P.n[0] * 0.2, 0, c[2] + P.n[1] * 0.2]; poly(buf, 'tile', [V(fr, -w - o, yt + 0.02), V(fr, w + o, yt + 0.02), V(b, w + o, b[1] + 0.14), V(b, -w - o, b[1] + 0.14)], tint, [0, 1, 0], [[0, 0], [0.55, 0], [0.55, 0.6], [0, 0.6]]); } }
  if (h(12) < (on.dish || 0)) { const q = south.at(h(13) < 0.5 ? 0.1 : 0.9, 0.6, 0.75); dish(buf, q[0], q[1], q[2], 0.4, 0.5 * (h(14) - 0.5)); } if (on.aerial && h(15) < on.aerial && fl < 5) { const q = planes[0].at(0.6, 0.95); aerial(buf, q[0], q[1], q[2], 2 + h(16)); }
}
export function dressFlat(buf, Q, B, area, y, { seed, on, wall, T, fl, small = false }) {
  const h = (k) => hash(seed * 271.3 + k), cx = Q.reduce((s, p) => s + p[0], 0) / Q.length, cz = Q.reduce((s, p) => s + p[1], 0) / Q.length, spot = (k, m) => { for (let i = 0; i < 5; i++) { const u = (h(k + i * 0.31) - 0.5) * (B.l - 2 * m), v = (h(k + i * 0.47 + 0.2) - 0.5) * (B.w - 2 * m), x = cx + u * B.ux - v * B.uz, z = cz + u * B.uz + v * B.ux; if (within(Q, x - m, z - m) && within(Q, x + m, z - m) && within(Q, x + m, z + m) && within(Q, x - m, z + m)) return [x, z]; } return null; }, u = [B.ux, B.uz];
  if (T === 'apt' || T === 'villa' || T === 'sira' || T === 'dukkan') {
    const n = Math.min(small ? 2 : 4, Math.round(area / 130) + 1); for (let i = 0; i < n; i++) { const p = spot(10 + i, 0.7); if (p) chimney(buf, p[0], p[1], y - 0.1, y + 1.1 + 0.8 * h(20 + i), 0.28 + 0.2 * h(24 + i), wall.map((v) => v * 0.9), u); }
    if (on.solar && !small) { const m = Math.min(fl > 8 ? 3 : 7, Math.round(on.solar * Math.min(area / 42, fl * 1.6) * (0.4 + 0.9 * h(30)))); for (let i = 0; i < m; i++) { const p = spot(40 + i * 1.7, 1.5); if (p) heater(buf, p[0], y, p[1]); } }
    const d = Math.min(5, Math.round((on.dish || 0) * (1 + area / 110) * h(60) * 1.7)); for (let i = 0; i < d; i++) { const p = spot(62 + i * 1.3, 0.5); if (p) dish(buf, p[0], y + 1.1 + 0.4 * h(70 + i), p[1], 0.36 + 0.1 * h(74 + i), 0.5 * (h(78 + i) - 0.5)); } if (on.aerial && h(80) < on.aerial) { const p = spot(81, 0.6); if (p) aerial(buf, p[0], y, p[1], 2.4 + 1.6 * h(83)); }
  } else if (T === 'ofis' || T === 'okul' || T === 'depo') {
    const n = Math.min(7, 1 + Math.round(area / 260)); for (let i = 0; i < n; i++) { const p = spot(100 + i * 1.9, 1.4); if (!p) continue; const a = 0.7 + 0.8 * h(110 + i), c = [0.68, 0.69, 0.7]; crate(buf, K, p, u, [-u[1], u[0]], a, a * 0.7, y + 0.15, y + 0.95 + 0.7 * h(120 + i), c); crate(buf, K, p, u, [-u[1], u[0]], a * 0.62, a * 0.42, y + 0.9 + 0.7 * h(120 + i), y + 1.08 + 0.7 * h(120 + i), [0.24, 0.25, 0.26]); }
    if (on.pv && h(130) < on.pv * 2) for (let i = 0; i < 12; i++) { const p = spot(140 + i * 0.9, 1.3); if (p) poly(buf, K, [[p[0] - 1.1, y + 0.2, p[1] - 0.8], [p[0] + 1.1, y + 0.2, p[1] - 0.8], [p[0] + 1.1, y + 0.75, p[1] + 0.75], [p[0] - 1.1, y + 0.75, p[1] + 0.75]], SUN, [0, 1, -1]); }
  }
}
