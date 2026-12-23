// Sights that are more than a house: town walls and castles, clock towers, museums, railway stations. Where they are and what they are
// called comes from the map, town walls with their whole course; the shapes are our own, one pattern for each kind, fitted to the outline.
//   claim      finds the building or the spot that belongs to each (City, when it is made)
//   landmark   draws one (City.build)
import * as THREE from 'three';
import { told, risen, nameBoard, hip } from './houses.js';
import { scenicMats } from './scenic.js';
import { detail } from './look.js';

const hash = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
let M = null;
// the dial of a clock, telling the time at which the game was opened
function dial() {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'), t = new Date(), hand = (a, l, w) => { g.lineWidth = w; g.beginPath(); g.moveTo(128 - Math.sin(a) * 18, 128 + Math.cos(a) * 18); g.lineTo(128 + Math.sin(a) * l, 128 - Math.cos(a) * l); g.stroke(); }; g.fillStyle = '#5b5346'; g.fillRect(0, 0, 256, 256); g.fillStyle = '#f6f0df'; g.beginPath(); g.arc(128, 128, 118, 0, 7); g.fill(); g.strokeStyle = '#2a2620'; g.lineWidth = 5; g.beginPath(); g.arc(128, 128, 116, 0, 7); g.stroke(); g.fillStyle = '#1d1a16'; g.font = '700 31px Georgia, "Times New Roman", serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'].forEach((s, i) => { g.save(); g.translate(128, 128); g.rotate(i * Math.PI / 6); g.fillText(s, 0, -92); g.restore(); }); g.lineCap = 'round'; g.strokeStyle = '#1d1a16'; const m = t.getMinutes(); hand((t.getHours() % 12 + m / 60) * Math.PI / 6, 56, 11); hand(m * Math.PI / 30, 84, 7); g.beginPath(); g.arc(128, 128, 9, 0, 7); g.fill();
  const x = new THREE.CanvasTexture(c); x.colorSpace = THREE.SRGBColorSpace; x.anisotropy = 4; return new THREE.MeshStandardMaterial({ map: x, emissiveMap: x, emissive: 0xffffff, emissiveIntensity: 0.55, roughness: 0.6 });
}
export function landMats(cy) {
  if (M) return M; const map = scenicMats(cy).wall.map; M = { tas: new THREE.MeshLambertMaterial({ map, vertexColors: true, emissive: 0xc4bcc8, emissiveMap: map, emissiveIntensity: 0.075 }), saatyuz: dial() };      // (sights are lit up at night)
  detail(M.tas, { macro: 0.22, macroScale: 1 / 7, fine: 0.1, fineScale: 1 / 0.7 }); cy.registerMats?.([M.tas, M.saatyuz]); return M;
}

// ---------------------------------------------------------------- which building, which spot
const near = (cy, x, z, r, ok) => { let b = null, d = r; for (const q of cy.around(x, z, Math.ceil(r / 24) + 1)) { if (q.solid || !ok(q)) continue; const e = Math.max(0, cy._dist(q, x, z)); if (e < d || (e === 0 && (!b || q.area < b.area))) { d = e; b = q; } } return b; };
export function claim(cy, S, W) {
  const clocks = [], clock = (x, z, b, name) => { if (clocks.some((c) => Math.hypot(c[0] - x, c[1] - z) < 90)) return; clocks.push([x, z]); if (b) { b.kind = 'saat'; b.name = name; } else { const h = 2.7, a = hash(x * 0.3 + z) * 1.5, c = Math.cos(a), s = Math.sin(a); cy.solid([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => [x + (u * c - v * s) * h, z + (u * s + v * c) * h]), 'saat', { name }); } };
  for (const b of cy.B.slice()) if (!b.kind && b.nm && /saat kules/i.test(b.nm) && b.area < 420) clock(b.cx, b.cz, b, b.nm);
  for (const q of S) if (q.kind === 'saat') clock(q.x, q.z, near(cy, q.x, q.z, 9, (b) => !b.kind && b.area < 260), q.name);
  for (const q of S) {
    if (q.kind === 'muze') { const b = near(cy, q.x, q.z, 18, (b) => !b.kind && b.area > 140 && b.area < 26000); if (b) { b.kind = 'muze'; b.name = q.name.trim().slice(0, 40); } }
    else if (q.kind === 'gar') { const b = near(cy, q.x, q.z, 110, (b) => b.cls === 'train_station' && !b.kind && b.area > 90) || near(cy, q.x, q.z, 40, (b) => !b.kind && b.area > 170 && b.area < 12000); if (b) { b.kind = 'gar'; b.name = (q.name || '').trim().slice(0, 40); } }
    else if (q.kind === 'kale' && !W.some((w) => w.line.some((p) => Math.hypot(p[0] - q.x, p[1] - q.z) < 380))) {
      // no wall drawn anywhere about: a small ruined ring round the spot, unless the town stands on it
      let n = 0; for (const b of cy.around(q.x, q.z, 2)) if (Math.hypot(b.cx - q.x, b.cz - q.z) < 34) n++; if (n > 3) continue; const r = 19 + 7 * hash(q.x), L = []; for (let i = 0; i <= 9; i++) { const a = (i % 9) / 9 * 6.2832 + hash(q.z), e = r * (0.8 + 0.4 * hash((i % 9) * 3.1 + q.x)); L.push([q.x + Math.cos(a) * e, q.z + Math.sin(a) * e * 0.8]); } W.push({ h: 6.5, line: L, ruin: true });
    }
  }
  // the walls piece by piece, with a tower where they turn and every fifty metres. Where a street runs through, _clear takes the piece out: a gateway
  let n = 0; for (const w of W) {
    const P = w.line, h = clamp(w.h || 7, 3.2, 14), T = 1.05; let run = 0, since = 60; const cx = P.reduce((s, p) => s + p[0], 0) / P.length, cz = P.reduce((s, p) => s + p[1], 0) / P.length;
    for (let i = 1; i < P.length && n < 1600; i++) {
      const a = P[i - 1], b = P[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 0.8) continue; const ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L, m = Math.max(1, Math.round(L / 7.5)), o = P[i - 2], turn = o ? Math.abs(Math.atan2((a[0] - o[0]) * uz - (a[1] - o[1]) * ux, (a[0] - o[0]) * ux + (a[1] - o[1]) * uz)) : 9, side = (a[0] - cx) * -uz + (a[1] - cz) * ux > 0 ? 1 : -1;
      for (let k = 0; k < m && n < 1600; k++) {
        const p = [a[0] + (b[0] - a[0]) * k / m, a[1] + (b[1] - a[1]) * k / m], q = [a[0] + (b[0] - a[0]) * (k + 1) / m, a[1] + (b[1] - a[1]) * (k + 1) / m], l = L / m; if ((k === 0 && turn > 0.6 && since > 14) || since > 52) { const s = 2.9; cy.solid([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => [p[0] + (u * ux - v * uz) * s, p[1] + (u * uz + v * ux) * s]), 'burc', { top: h + 2.4 }); since = 0; n++; }
        cy.solid([[p[0] + uz * T, p[1] - ux * T], [q[0] + uz * T, q[1] - ux * T], [q[0] - uz * T, q[1] + ux * T], [p[0] - uz * T, p[1] + ux * T]], 'sur', { a: p, b: q, top: h * (w.ruin ? 0.45 + 0.6 * hash(n * 1.7) : 1), run, side, bare: !!w.ruin }); run += l; since += l; n++;
      }
    }
  }
}

// ---------------------------------------------------------------- shapes
// (the wall picture is honey-coloured limestone: these take most of the yellow out)
const STONE = [0.8, 0.9, 1.06], PALE = [0.88, 0.97, 1.1], DARK = [0.1, 0.13, 0.17], LEAD = [0.4, 0.44, 0.47], WOOD = [0.3, 0.2, 0.13];
function kit(buf, x, z, ux, uz) {
  const at = (u, v) => [x + u * ux - v * uz, z + u * uz + v * ux];
  const K = {
    at, buf, ring: (u, v, a, b = a) => [at(u - a, v - b), at(u + a, v - b), at(u + a, v + b), at(u - a, v + b)],
    quad(k, p, q, ya, yb, c, uv, yc = ya, yd = yb) { const B = buf(k), L = uv ? 0 : Math.hypot(q[0] - p[0], q[1] - p[1]) / 3; B.p.push(p[0], ya, p[1], p[0], yb, p[1], q[0], yc, q[1], q[0], yd, q[1]); if (uv) B.u.push(uv[0], uv[1], uv[0], uv[3], uv[2], uv[1], uv[2], uv[3]); else { const o = (p[0] + p[1]) * 0.21; B.u.push(o, ya / 3, o, yb / 3, o + L, yc / 3, o + L, yd / 3); } for (let i = 0; i < 4; i++) B.c.push(c[0], c[1], c[2]); B.i.push(B.n, B.n + 1, B.n + 2, B.n + 2, B.n + 1, B.n + 3); B.n += 4; },
    cap(k, V, y, c, up = true) { const B = buf(k); for (let i = 0; i < V.length; i++) { const p = V[i]; B.p.push(p[0], y.length ? y[i] : y, p[1]); B.u.push(p[0] / 3, p[1] / 3); B.c.push(c[0], c[1], c[2]); } for (let i = 1; i < V.length - 1; i++) if (up) B.i.push(B.n, B.n + i + 1, B.n + i); else B.i.push(B.n, B.n + i, B.n + i + 1); B.n += V.length; },
    box(k, V, ya, yb, c, low = false) { for (let i = 0; i < V.length; i++) K.quad(k, V[i], V[(i + 1) % V.length], ya, yb, c); K.cap(k, V, yb, c); if (low) K.cap(k, V, ya, c.map((v) => v * 0.7), false); },
    // a body that narrows from one outline to another
    taper(k, V, W, ya, yb, c) { const B = buf(k); for (let i = 0; i < V.length; i++) { const j = (i + 1) % V.length, L = Math.hypot(V[j][0] - V[i][0], V[j][1] - V[i][1]) / 3; B.p.push(V[i][0], ya, V[i][1], W[i][0], yb, W[i][1], V[j][0], ya, V[j][1], W[j][0], yb, W[j][1]); B.u.push(0, ya / 3, 0, yb / 3, L, ya / 3, L, yb / 3); for (let q = 0; q < 4; q++) B.c.push(c[0], c[1], c[2]); B.i.push(B.n, B.n + 1, B.n + 2, B.n + 2, B.n + 1, B.n + 3); B.n += 4; } },
    round(k, u, v, prof, seg, c) { for (let i = 0; i < prof.length - 1; i++) { const [r, y] = prof[i], [s, e] = prof[i + 1], C = (a) => Array.from({ length: seg }, (_, j) => at(u + Math.cos(j / seg * 6.2832) * a, v + Math.sin(j / seg * 6.2832) * a)); K.taper(k, C(Math.max(0.01, r)), C(Math.max(0.01, s)), y, e, c); } },
    flat(V, y, c) { const B = buf('plain'); for (const p of V) { B.p.push(p[0], y, p[1]); B.u.push(0, 0); B.c.push(c[0], c[1], c[2]); } for (const f of THREE.ShapeUtils.triangulateShape(V.map((p) => new THREE.Vector2(p[0], p[1])), [])) B.i.push(B.n + f[0], B.n + f[2], B.n + f[1]); B.n += V.length; },
    tri(k, V, c) { const B = buf(k); for (const p of V) { B.p.push(p[0], p[1], p[2]); B.u.push(0, 0); B.c.push(c[0], c[1], c[2]); } for (let i = 1; i < V.length - 1; i++) B.i.push(B.n, B.n + i, B.n + i + 1); B.n += V.length; },
    // an opening with a round head on a wall: a: where the wall begins, t: along it, out: how far before it
    arch(k, w, t, wd, y, h, c, out = 0.05, head = true) { const B = buf(k), V = [[-wd / 2, y], [-wd / 2, y + h - (head ? wd / 2 : 0)]]; if (head) for (let i = 1; i < 8; i++) V.push([-Math.cos(i / 8 * Math.PI) * wd / 2, y + h - wd / 2 + Math.sin(i / 8 * Math.PI) * wd / 2]); V.push([wd / 2, y + h - (head ? wd / 2 : 0)], [wd / 2, y]); for (const [d, q] of V) { B.p.push(w.a[0] + w.tx * (t + d) + w.nx * out, q, w.a[1] + w.tz * (t + d) + w.nz * out); B.u.push(0, 0); B.c.push(c[0], c[1], c[2]); } for (let i = 1; i < V.length - 1; i++) B.i.push(B.n, B.n + i, B.n + i + 1); B.n += V.length; },
  }; return K;
}
const edges = (Q) => Q.map((a, i) => { const e = Q[(i + 1) % Q.length], len = Math.hypot(e[0] - a[0], e[1] - a[1]) || 1; return { a, e, len, nx: (e[1] - a[1]) / len, nz: -(e[0] - a[0]) / len, tx: (e[0] - a[0]) / len, tz: (e[1] - a[1]) / len }; });
const on = (w, s, d = 0) => [w.a[0] + w.tx * s + w.nx * d, w.a[1] + w.tz * s + w.nz * d];

export function landmark(city, b, cy, buf, MT0) {
  const rt = city.rt, g = (X, Z) => rt.ground(X - rt.ox, Z - rt.oz, 6), Q = b.P.map((p) => [p[0] - rt.ox, p[1] - rt.oz]), x = b.cx - rt.ox, z = b.cz - rt.oz, h = (k) => hash(b.seed * 731.7 + k);
  if (b.kind === 'sur') return wall(kit(buf, 0, 0, 1, 0), b, [b.a[0] - rt.ox, b.a[1] - rt.oz], [b.b[0] - rt.ox, b.b[1] - rt.oz], g(...b.a), g(...b.b));
  let lo = 1e9, hi = -1e9; for (const p of b.P) { const y = g(...p); lo = Math.min(lo, y); hi = Math.max(hi, y); } const y0 = lo + (hi - lo) * 0.7 + 0.1, K = kit(buf, x, z, b.box?.ux ?? 1, b.box?.uz ?? 0);
  if (b.kind === 'burc') return tower(K, Q, lo - 1, lo + b.top);
  if (b.kind === 'saat') return clock(K, b, y0, lo - 1, h);
  const E = edges(Q), front = city._front(b), face = (w) => (front ? w.nx * front.nx + w.nz * front.nz : 0), long = E.reduce((m, q) => (q.len > m.len ? q : m), E[0]); let F = null; for (const w of E) if (w.len > 8 && face(w) > 0.55 && (!F || w.len > F.len)) F = w; F ||= long;
  // how much room there is before the door
  const mid = on(F, F.len / 2, 0.2), room = Math.max(0, city._way(mid[0] + rt.ox, mid[1] + rt.oz) - 0.6), clear = (d) => { for (const s of [0.3, 0.5, 0.7]) { const p = on(F, F.len * s, d); if (city.blocked(p[0] + rt.ox, p[1] + rt.oz, 0.3)) return false; } return true; };
  let board = null; if (b.name) { const n = Math.floor(b.seed * 5), k = 'ad:' + b.name + n; if (MT0[k] || (MT0[k] = nameBoard(b.name, n))) board = k; }
  const T = told(b.h), fl = T ? T.fl || Math.round(T.m / 3.4) : b.g ? Math.round(risen(b.g) * 0.8) : b.area > 1500 ? 2 : 1; (b.kind === 'muze' ? museum : station)(K, { b, Q, E, F, y0, dn: lo - 1.2, fl: clamp(fl, 1, 4), room: clear(3.4) ? room : 0, board, h, buf, city });
}
// one piece of a town wall: both faces follow the ground, a walk on top, battlements on the outer side
function wall(K, b, p, q, ya, yb) {
  const L = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, ux = (q[0] - p[0]) / L, uz = (q[1] - p[1]) / L, T = 1.05, H = b.top, s = (d, e) => [p[0] + ux * d + uz * e, p[1] + uz * d - ux * e], t = 0.84 + 0.16 * hash(b.seed * 9), c = STONE.map((v) => v * t), u0 = b.run / 3, u1 = (b.run + L) / 3, Y = (d) => ya + (yb - ya) * d / L, low = Math.min(ya, yb) - 1.4;
  const face = (d0, d1, e, y0, y1, u, v) => K.quad('tas', s(d0, e), s(d1, e), y0(d0), y1(d0), c, [u, 0, v, 1], y0(d1), y1(d1)), uv = (d0, d1, y0, y1) => { const B = K.buf('tas'), n = B.u.length - 8, V = [y0(d0), y1(d0), y0(d1), y1(d1)]; for (let i = 0; i < 4; i++) B.u[n + i * 2 + 1] = V[i] / 3; }, both = (d0, d1, e, y0, y1) => { face(d0, d1, e, y0, y1, u0 + d0 / 3, u0 + d1 / 3); uv(d0, d1, y0, y1); }, bottom = () => low, top = (h) => (d) => Y(d) + h; void u1;
  // seen from one side the piece runs forward, from the other backward
  both(0, L, T, bottom, top(H)); both(L, 0, -T, bottom, top(H)); const cap = (d0, d1, e0, e1, h) => K.cap('tas', [s(d0, e1), s(d1, e1), s(d1, e0), s(d0, e0)], [Y(d0) + h, Y(d1) + h, Y(d1) + h, Y(d0) + h], c.map((v) => v * 0.92)); cap(0, L, -T, T, H);
  if (b.bare) { K.quad('tas', s(0, -T), s(0, T), low, ya + H, c); K.quad('tas', s(L, T), s(L, -T), low, yb + H, c); return; }
  const o = b.side > 0 ? -T : T, i = o - Math.sign(o) * 0.45, e1 = Math.max(o, i), e0 = Math.min(o, i), n = Math.max(1, Math.round(L / 1.9)); for (let k = 0; k < n; k++) { const d0 = (k + 0.18) * L / n, d1 = (k + 0.72) * L / n; both(d0, d1, e1, top(H), top(H + 0.95)); both(d1, d0, e0, top(H), top(H + 0.95)); cap(d0, d1, e0, e1, H + 0.95); K.quad('tas', s(d0, e0), s(d0, e1), Y(d0) + H, Y(d0) + H + 0.95, c); K.quad('tas', s(d1, e1), s(d1, e0), Y(d1) + H, Y(d1) + H + 0.95, c); }
}
function tower(K, Q, dn, y1) {
  K.box('tas', Q, dn, y1, STONE); const E = edges(Q); for (const w of E) { for (const k of [0.1, 0.42, 0.74]) { const a = on(w, w.len * k), e = on(w, w.len * (k + 0.17)), i = on(w, w.len * (k + 0.17), -0.45), j = on(w, w.len * k, -0.45); K.box('tas', [a, e, i, j], y1, y1 + 0.95, STONE); } K.arch('plain', w, w.len / 2, 0.34, y1 - 3.1, 1.3, DARK, 0.04); }
}
// a square shaft in four parts under a small domed lantern, a dial on every side
function clock(K, b, y0, dn, h) {
  const T = told(b.h), H = clamp(T ? T.m : b.g > 9 ? b.g : 17 + 7 * h(1), 12, 36), w = clamp(Math.sqrt(b.area) / 2, 1.7, 2.9), c = h(2) < 0.75 ? STONE : [0.92, 0.86, 0.8], lt = [0.95, 0.93, 0.87], Y = [0, 0.2, 0.46, 0.64, 0.82].map((v) => y0 + H * v), R = [1.12, 0.92, 0.86, 0.9], sq = (r) => K.ring(0, 0, w * r);
  K.box('tas', sq(1.45), dn, y0 + 0.45, PALE); for (let i = 0; i < 4; i++) { K.box('tas', sq(R[i]), Y[i], Y[i + 1], c); K.box('plain', sq(R[i] + 0.14), Y[i + 1] - 0.38, Y[i + 1], lt, true); }
  const E = [0, 1, 2, 3].map((i) => edges(sq(R[i])));      // a door below, slim windows, the dials, openings for the bell
  E[0].forEach((e, i) => K.arch('plain', e, e.len / 2, i ? 0.8 : 1.3, y0 + (i ? 1.4 : 0.3), i ? 1.9 : 2.7, i ? DARK : WOOD)); for (const e of E[1]) K.arch('plain', e, e.len / 2, 0.75, (Y[1] + Y[2]) / 2 - 1.1, 2.3, DARK); for (const e of E[3]) for (const t of [0.3, 0.7]) K.arch('plain', e, e.len * t, e.len * 0.26, Y[3] + 0.5, (Y[4] - Y[3]) * 0.66, DARK);
  for (const e of E[2]) { const r = Math.min(e.len * 0.4, (Y[3] - Y[2]) * 0.44), m = (Y[2] + Y[3]) / 2 - 0.15, L = e.len / 2; K.quad('plain', on(e, L - r - 0.12, 0.05), on(e, L + r + 0.12, 0.05), m - r - 0.12, m + r + 0.12, lt); K.quad('saatyuz', on(e, L - r, 0.09), on(e, L + r, 0.09), m - r, m + r, [1, 1, 1], [1, 0, 0, 1]); }
  // the lantern
  const y = Y[4], q = y0 + H, r = w * 0.62; for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) K.box('plain', K.ring(u * r * 0.8, v * r * 0.8, 0.17), y, q - (q - y) * 0.42, lt); const d = q - (q - y) * 0.42; K.box('plain', K.ring(0, 0, r + 0.12), d, d + 0.25, lt, true); K.round('plain', 0, 0, [1, 0.97, 0.86, 0.66, 0.36, 0.03].map((v, i) => [r * 0.98 * v, d + 0.25 + (q - d) * [0, 0.22, 0.45, 0.66, 0.82, 0.92][i]]), 12, LEAD); K.round('plain', 0, 0, [[0.06, q - 0.2], [0.05, q + 0.9], [0.01, q + 1]], 5, [0.75, 0.6, 0.25]);
}
// stone front, tall windows between pilasters, columns and a gable over the steps
function museum(K, { b, E, F, Q, y0, dn, fl: f0, room, board, h }) {
  const fl = Math.min(3, f0), H = Math.max(6.6, fl * 4.3 + 1.4), y1 = y0 + H, c = [PALE, STONE, [0.95, 0.92, 0.88], [0.78, 0.8, 0.84]][Math.floor(h(3) * 4)], lt = [0.93, 0.9, 0.83], dk = [0.56, 0.52, 0.46]; K.flat(Q, y1, [0.5, 0.48, 0.45]);
  for (const w of E) { if (w.len < 0.3) continue; K.quad('tas', w.a, w.e, dn, y1, c); K.quad('plain', on(w, 0, 0.09), on(w, w.len, 0.09), dn, y0 + 0.85, dk); if (w.len < 1.5) continue; for (const [a, e, o] of [[y1 - 0.95, y1 - 0.5, 0.18], [y1 - 0.5, y1 + 0.12, 0.42]]) { const V = [on(w, -o, o), on(w, w.len + o, o), on(w, w.len + o, -0.1), on(w, -o, -0.1)]; K.box('plain', V, a, e, lt, true); }
    const n = Math.round(w.len / 4.3); for (let i = 0; i < n; i++) { const t = w.len * (i + 0.5) / n; if (w === F && Math.abs(t - w.len / 2) < 2.2) continue; for (let k = 0; k < fl; k++) { const y = y0 + 1.5 + k * 4.3, hh = 2.7; K.arch('plain', w, t, 1.75, y - 0.12, hh + 0.24, lt, 0.05, k === fl - 1); K.arch('plain', w, t, 1.45, y, hh, DARK, 0.08, k === fl - 1); K.quad('plain', on(w, t - 0.04, 0.1), on(w, t + 0.04, 0.1), y, y + hh - 0.2, lt); K.quad('plain', on(w, t - 0.72, 0.1), on(w, t + 0.72, 0.1), y + 1.5, y + 1.58, lt); } } for (let i = 0; i <= n && n; i++) { const t = Math.min(w.len - 0.35, Math.max(0.35, w.len * i / n)); K.box('plain', [on(w, t - 0.3, 0.17), on(w, t + 0.3, 0.17), on(w, t + 0.3, -0.05), on(w, t - 0.3, -0.05)], y0 + 0.85, y1 - 0.95, lt); } }
  const L = F.len, m = L / 2, W = clamp(L * 0.5, 7, 19), D = room > 2.4 ? Math.min(3.6, room - 1) : 0.7, yc = y1 - 1.55, B = [on(F, m - W / 2, D), on(F, m + W / 2, D), on(F, m + W / 2, 0), on(F, m - W / 2, 0)], n = Math.max(3, Math.round(W / 3.1)); K.arch('plain', F, m, 2.1, y0 + 0.9, 3.4, WOOD, 0.12);
  if (D > 1.6) { for (let i = 0; i < 5; i++) { const o = (4 - i) * 0.32, y = y0 + 0.18 * (i + 1); K.box('plain', [on(F, m - W / 2 - o, D + o + 0.35), on(F, m + W / 2 + o, D + o + 0.35), on(F, m + W / 2 + o, 0), on(F, m - W / 2 - o, 0)], dn, y, lt.map((v) => v * (0.9 + 0.02 * i))); } K.box('plain', B, yc, y1 + 0.2, lt, true); }
  for (let i = 0; i <= n; i++) { const p = on(F, m - W / 2 + 0.45 + (W - 0.9) * i / n, D - 0.45), O = Array.from({ length: 10 }, (_, k) => [p[0] + Math.cos(k * 0.62832) * 0.42, p[1] + Math.sin(k * 0.62832) * 0.42]), U = O.map((q) => [p[0] + (q[0] - p[0]) * 0.84, p[1] + (q[1] - p[1]) * 0.84]); if (D > 1.6) { K.taper('plain', O, U, y0 + 0.9, yc, lt); const s = (r) => [on(F, m - W / 2 + 0.45 + (W - 0.9) * i / n - r, D - 0.45 + r), on(F, m - W / 2 + 0.45 + (W - 0.9) * i / n + r, D - 0.45 + r), on(F, m - W / 2 + 0.45 + (W - 0.9) * i / n + r, D - 0.45 - r), on(F, m - W / 2 + 0.45 + (W - 0.9) * i / n - r, D - 0.45 - r)]; K.box('plain', s(0.55), y0 + 0.88, y0 + 1.1, lt); K.box('plain', s(0.52), yc - 0.3, yc, lt, true); } }
  // the gable
  const g = W * 0.13, A = on(F, m - W / 2 - 0.3, D + 0.12), Z = on(F, m + W / 2 + 0.3, D + 0.12), P = on(F, m, D + 0.12), y = y1 + 0.2, back = (p) => [p[0] - F.nx * (D + 0.4), p[1] - F.nz * (D + 0.4)]; K.tri('plain', [[A[0], y, A[1]], [P[0], y + g, P[1]], [Z[0], y, Z[1]]], lt); for (const [p, yp, q, yq] of [[A, y, P, y + g], [P, y + g, Z, y]]) { const s = back(p), t = back(q); K.tri('plain', [[p[0], yp, p[1]], [s[0], yp, s[1]], [t[0], yq, t[1]], [q[0], yq, q[1]]], [0.55, 0.42, 0.34]); }
  if (board) { const w = Math.min(W - 1.4, 9.6), o = D + 0.06; K.quad(board, on(F, m - w / 2, o), on(F, m + w / 2, o), yc + 0.12, yc + 0.12 + w / 8, [1, 1, 1], [1, 0, 0, 1]); }
  if (L > W + 7) for (const s of [-1, 1]) { const t = m + s * (W / 2 + 1.7), c2 = h(8) < 0.5 ? [0.55, 0.1, 0.1] : [0.1, 0.24, 0.4]; K.quad('plain', on(F, t - 0.55, 0.32), on(F, t + 0.55, 0.32), y0 + 2.2, y1 - 1.3, c2); K.quad('plain', on(F, t - 0.55, 0.33), on(F, t + 0.55, 0.33), y0 + 2.9, y0 + 3.5, lt); }
}
// a long low house with a taller middle, round-headed windows, a clock over the door, a canopy along the front
function station(K, { b, E, F, Q, y0, dn, fl, room, board, h, buf }) {
  const f2 = Math.min(fl, 3), H = Math.max(5.4, f2 * 4.1 + 0.9), y1 = y0 + H, c = [[0.93, 0.87, 0.72], [0.9, 0.84, 0.76], [0.86, 0.72, 0.56], [0.82, 0.86, 0.84]][Math.floor(h(3) * 4)], lt = [0.95, 0.93, 0.88], dk = [0.55, 0.5, 0.45], roof = Q.length === 4 && b.box.w < 26; for (const w of E) {
    if (w.len < 0.3) continue; K.quad('plain', w.a, w.e, dn, y1, c); K.quad('tas', on(w, 0, 0.08), on(w, w.len, 0.08), dn, y0 + 1, PALE); if (w.len < 1.5) continue; K.box('plain', [on(w, -0.25, 0.25), on(w, w.len + 0.25, 0.25), on(w, w.len + 0.25, -0.1), on(w, -0.25, -0.1)], y1 - 0.4, y1 + 0.05, lt, true);
    const n = Math.round(w.len / 3.7); for (let i = 0; i < n; i++) { const t = w.len * (i + 0.5) / n; for (let k = 0; k < f2; k++) { const y = y0 + 1.25 + k * 4.1; K.arch('plain', w, t, 1.9, y - 0.12, 2.9, lt, 0.05); K.arch('plain', w, t, 1.55, y, 2.62, DARK, 0.09); K.quad('plain', on(w, t - 0.04, 0.11), on(w, t + 0.04, 0.11), y, y + 2.4, lt); } }
  }
  if (roof) hip(buf, Q, y1, b.seed, false); else K.flat(Q, y1, [0.52, 0.5, 0.47]);
  // the middle
  const L = F.len, m = L / 2, W = clamp(L * 0.3, 5.5, 13), D = Math.min(8, b.box.w * 0.8), o = 0.55, C = [on(F, m - W / 2, o), on(F, m + W / 2, o), on(F, m + W / 2, -D), on(F, m - W / 2, -D)], yt = y1 + 3.4; K.box('plain', C, dn, yt, c); const G = edges(C)[0]; K.box('plain', [on(G, -0.3, 0.3), on(G, G.len + 0.3, 0.3), on(G, G.len + 0.3, -D - o - 0.3), on(G, -0.3, -D - o - 0.3)], yt - 0.45, yt + 0.1, lt, true);
  hip(buf, C, yt + 0.1, b.seed + 0.31, false); for (const s of W > 8 ? [-1, 0, 1] : [0]) { K.arch('plain', G, G.len / 2 + s * W * 0.3, W * 0.22 + 0.5, y0 + 0.15, Math.min(4.2, H - 1.2), lt, 0.05); K.arch('plain', G, G.len / 2 + s * W * 0.3, W * 0.22, y0 + 0.15, Math.min(4, H - 1.4), s ? DARK : WOOD, 0.09); }
  const r = 1.05, yk = yt - 1.75; K.quad('plain', on(G, G.len / 2 - r - 0.15, 0.06), on(G, G.len / 2 + r + 0.15, 0.06), yk - r - 0.15, yk + r + 0.15, dk); K.quad('saatyuz', on(G, G.len / 2 - r, 0.1), on(G, G.len / 2 + r, 0.1), yk - r, yk + r, [1, 1, 1], [1, 0, 0, 1]);
  const wd = Math.min(W - 0.6, 9); if (board) K.quad(board, on(G, G.len / 2 - wd / 2, 0.12), on(G, G.len / 2 + wd / 2, 0.12), yk - r - 0.35 - wd / 8, yk - r - 0.35, [1, 1, 1], [1, 0, 0, 1]);
  // the canopy
  const dp = clamp(room - 1.2, 0, 3.2), yc = y0 + 3.75; if (dp > 1.4 && L > 14) for (const [s, e] of [[0.6, m - W / 2 - 0.2], [m + W / 2 + 0.2, L - 0.6]]) { if (e - s < 4) continue; K.box('plain', [on(F, s, dp), on(F, e, dp), on(F, e, 0.05), on(F, s, 0.05)], yc, yc + 0.22, [0.42, 0.2, 0.16], true); const n = Math.max(1, Math.round((e - s) / 4.6)); for (let i = 0; i <= n; i++) { const p = s + 0.2 + (e - s - 0.4) * i / n; K.box('plain', [on(F, p - 0.08, dp - 0.15), on(F, p + 0.08, dp - 0.15), on(F, p + 0.08, dp - 0.31), on(F, p - 0.08, dp - 0.31)], y0 - 0.4, yc, [0.2, 0.26, 0.24]); } }
}
