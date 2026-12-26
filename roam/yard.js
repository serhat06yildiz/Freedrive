// Where a house meets the ground: steps up to the door, the soft shadow along its foot, bushes against the wall, a paved yard with the
// neighbours' cars. And the cars themselves: one simple shape per kind, drawn all at once.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { loadLevels } from './glb.js';
import { streetPick } from './trafficcars.js';
import { poly, crate } from './roofs.js';

const hash = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

// the steps to a door. X(s, d): the place s metres along the wall from the door and d metres out; q: the wall; gr: the ground
export function stairs(buf, X, q, w, y0, gr) {
  const p = X(0, 1.15); let H = y0 - gr(p[0], p[1]); if (H < 0.14) return; const t = [q.tx, q.tz], n = [q.nx, q.nz], c = [0.5, 0.485, 0.455], iron = [0.2, 0.21, 0.22];
  if (H > 1.4) {      // a high door: the flight runs down along the wall, to the side where the ground is nearer
    const end = (s) => { let h = H; for (let k = 0; k < 3; k++) { const e = X(s * (w + 0.4 + 0.29 * h / 0.17), 0.55); h = Math.max(0.3, y0 - gr(e[0], e[1])); } return h; }, l = end(-1), r = end(1), s = l < r ? -1 : 1, h = Math.min(l, r); if (h > 5) return; const m = Math.max(1, Math.round(h / 0.17)), g = y0 - Math.max(H, h) - 0.6; crate(buf, 'cati', X(0, 0.55), t, n, w + 0.4, 0.55, g, y0 + 0.01, c); for (let i = 1; i < m; i++) crate(buf, 'cati', X(s * (w + 0.4 + 0.29 * (i - 0.5)), 0.55), t, n, 0.145, 0.55, g, y0 - h * i / m, c);
    const a = X(-s * (w + 0.36), 1.06), b = X(s * (w + 0.4), 1.06), e = X(s * (w + 0.4 + 0.29 * m), 1.06); for (const [p0, p1, ya, yb] of [[a, b, y0, y0], [b, e, y0, y0 - h]]) for (const v of [0.92, 0.5]) for (const k of [1, -1]) poly(buf, 'cati', [[p0[0], ya + v, p0[1]], [p1[0], yb + v, p1[1]], [p1[0], yb + v + 0.05, p1[1]], [p0[0], ya + v + 0.05, p0[1]]], iron, [n[0] * k, 0, n[1] * k]); for (const o of [a, b]) crate(buf, 'cati', o, t, n, 0.025, 0.025, y0, y0 + 0.95, iron); crate(buf, 'cati', e, t, n, 0.025, 0.025, y0 - h, y0 - h + 0.95, iron); return;
  }
  const m = Math.min(9, Math.max(1, Math.round(H / 0.17))), g = y0 - H - 0.5; crate(buf, 'cati', X(0, 0.5), t, n, w + 0.4, 0.5, g, y0 + 0.01, c);
  for (let i = 1; i < m; i++) crate(buf, 'cati', X(0, 1 + 0.3 * i - 0.15), t, n, w + 0.4, 0.15, g, y0 - H * i / m, c); if (H > 0.8) for (const s of [-1, 1]) { const a = X(s * (w + 0.36), 0.08), b = X(s * (w + 0.36), 1 + 0.3 * (m - 1)), o = [s * t[0], 0, s * t[1]]; for (const k of [1, -1]) poly(buf, 'cati', [[a[0], y0 + 0.86, a[1]], [b[0], y0 - H + 0.95, b[1]], [b[0], y0 - H + 1, b[1]], [a[0], y0 + 0.92, a[1]]], iron, o.map((v) => v * k)); }
}
// the ground darkens towards the wall: a strip that follows it, multiplied into the picture
export function foot(buf, q, gr) {
  const B = buf('golge'), n = Math.max(1, Math.ceil(q.len / 4)), o = 1.5; for (let i = 0; i <= n; i++) { const s = q.len * i / n, x = q.a[0] + q.tx * s, z = q.a[1] + q.tz * s, X = x + q.nx * o + (i === n ? q.tx : i ? 0 : -q.tx) * o * 0.6, Z = z + q.nz * o + (i === n ? q.tz : i ? 0 : -q.tz) * o * 0.6; B.p.push(x, gr(x, z) + 0.08, z, X, gr(X, Z) + 0.07, Z); B.u.push(0, 0, 0, 0); B.c.push(0.5, 0.51, 0.54, 1, 1, 1); if (i) { const v = B.n + i * 2; B.i.push(v - 2, v - 1, v, v, v - 1, v + 1); } } B.n += (n + 1) * 2;
}
let shade = null; export const footMat = () => (shade ??= new THREE.MeshBasicMaterial({ vertexColors: true, blending: THREE.MultiplyBlending, transparent: true, depthWrite: false, fog: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, side: THREE.DoubleSide }));

// Room for cars beside a house? edge: that side of it, door: how far along it the door is (or null). way, taken: distance to the street, houses in the way.
// cars: [x, y, z, heading, pitch, number]
export function yard(buf, q, b, y0, gr, door, seed, { full, only = 99, way, taken }, cars) {
  const h = (k) => hash(seed * 517.3 + k), P = (s, d) => [q.a[0] + q.tx * s + q.nx * d, q.a[1] + q.tz * s + q.nz * d], W = 2.7, m = Math.floor((q.len - 0.8) / W), s0 = (q.len - m * W) / 2, ok = []; if (m < 1) return 0;
  for (let i = 0; i < m; i++) { const s = s0 + (i + 0.5) * W; if (door !== null && Math.abs(s - door) < 2.6) { ok.push(null); continue; } const a = P(s, 1.1), c = P(s, 3.7), e = P(s, 6.4); if (way(e[0], e[1]) < 2.3 || way(c[0], c[1]) < 3.6 || taken(e[0], e[1], 1.2) || taken(c[0], c[1], 1)) { ok.push(null); continue; } const ya = gr(a[0], a[1]), yc = gr(c[0], c[1]), ye = gr(e[0], e[1]); ok.push(Math.abs(ya - ye) > 1 || Math.abs(yc - (ya + ye) / 2) > 0.22 || Math.abs(ya - y0) > 1.4 ? null : [s, ya, yc, ye]); }
  let n = 0, run = 0; const grey = 0.09 + 0.06 * h(1), C = h(2) < 0.35 ? [0.3, 0.28, 0.255] : [grey, grey, grey * 1.02]; for (let i = 0; i < m; i++) { const o = ok[i]; if (!o) { run = 0; continue; } if (n >= only) break; if (only < 9 && h(20 + i) < 0.5 && ok.slice(i + 1).some(Boolean)) continue;
    const [s, ya, yc, ye] = o, V = (e, d, y) => { const p = P(s + e, d); return [p[0], y + 0.075, p[1]]; }; poly(buf, 'yer', [V(-W / 2, 0.02, ya), V(W / 2, 0.02, ya), V(W / 2, 3.7, yc), V(-W / 2, 3.7, yc)], C, [0, 1, 0]); poly(buf, 'yer', [V(-W / 2, 3.7, yc), V(W / 2, 3.7, yc), V(W / 2, 6.4, ye), V(-W / 2, 6.4, ye)], C, [0, 1, 0]);
    if (only > 9) { if (!run) line(-W / 2); line(W / 2); function line(e) { poly(buf, 'yer', [V(e - 0.05, 1.1, ya + 0.012), V(e + 0.05, 1.1, ya + 0.012), V(e + 0.05, 5.9, ye + 0.012), V(e - 0.05, 5.9, ye + 0.012)], [0.8, 0.8, 0.78], [0, 1, 0]); } } run++; n++;
    if (h(40 + i) < full) { const inn = h(60 + i) < 0.7, p = P(s + 0.16 * (h(70 + i) - 0.5), 3.55 + 0.3 * h(80 + i)), l = Math.atan2(ye - ya, 5.3); cars.push([p[0], yc + 0.07, p[1], Math.atan2(q.nx, q.nz) + (inn ? Math.PI : 0) + 0.05 * (h(90 + i) - 0.5), inn ? l : -l, Math.floor(h(100 + i) * 9973)]); } }
  return n;
}

// ---------------------------------------------------------------- the cars in the yards
const KINDS = ['turna', 'kirlangic', 'keklik', 'leylek']; let shapes = null, paint = null;      // the farthest, simplest version of four of the traffic's cars, in one piece each; white where the paint goes
export function warmYard() {
  return (shapes ??= Promise.all(KINDS.map(async (id) => {
    const far = await loadLevels(new URL(`../models/${id}_far.json`, import.meta.url).href), l = far[Math.min(far.length - 1, 1)], W = { paint: [1, 1, 1], glass: [0.03, 0.036, 0.042], dark: [0.012, 0.013, 0.015], light: [0.34, 0.36, 0.38], head: [0.5, 0.5, 0.48], tail: [0.2, 0.012, 0.01] }, L = [];
    for (const k in W) if (l[k]) { const g = l[k].index ? l[k].toNonIndexed() : l[k].clone(), n = g.attributes.position.count, o = new THREE.BufferGeometry(); for (const a of ['position', 'normal']) { const s = g.attributes[a], f = new Float32Array(n * 3); for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) f[i * 3 + c] = s.getComponent(i, c); o.setAttribute(a, new THREE.BufferAttribute(f, 3)); } const c = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.set(W[k], i * 3); o.setAttribute('color', new THREE.BufferAttribute(c, 3)); L.push(o); }
    const g = mergeGeometries(L); g.computeBoundingSphere(); g.userData.shared = true; g.computeBoundingBox(); g.userData.far = block(g.boundingBox, id === 'leylek'); return g; })).catch((e) => { console.warn('yard cars', e); return null; }));
}
// from farther off a car is a body, a dark cabin and a roof
function block(B, van) {
  const p = [], c = [], w = B.max.x - 0.06, z0 = B.min.z, z1 = B.max.z, h = B.max.y, m = van ? 0.9 : 0.78, q = (V, k) => { for (const i of [0, 1, 2, 0, 2, 3]) { p.push(...V[i]); c.push(k, k, k); } }, ring = (a, b, k) => { for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; q([a[i], a[j], b[j], b[i]], k); } }, R = (x, y, f, r) => [[-x, y, f], [-x, y, r], [x, y, r], [x, y, f]].reverse();
  const L = z1 - z0, A = R(w, 0.24, z1 - 0.05, z0 + 0.05), M = R(w, m, z1 - 0.12, z0 + 0.06), C = R(w - 0.06, m + 0.02, van ? z1 - 0.95 : z1 - L * 0.27, z0 + (van ? 0.1 : L * 0.1)), T = R(w - 0.24, h, van ? z1 - 1.5 : z1 - L * 0.42, z0 + (van ? 0.16 : L * 0.24)); ring(A, M, 1); q(M, 1); ring(C, T, 0.035); q(T, 1);
  for (const x of [-w - 0.01, w + 0.01]) for (const z of [z1 - 0.85, z0 + 0.8]) { const s = Math.sign(x), V = [[x, 0.02, z - 0.31 * s], [x, 0.02, z + 0.31 * s], [x, 0.62, z + 0.31 * s], [x, 0.62, z - 0.31 * s]]; q(s > 0 ? V.reverse() : V.reverse(), 0.012); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.computeVertexNormals(); g.computeBoundingSphere(); g.userData.shared = true; return g;
}
export const yardMat = (env) => (paint ??= new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.25, roughness: 0.36, envMap: env, envMapIntensity: 0.8 }));
// the cars of one square of land as a few instanced meshes
export function park(cars, G, env) {
  const M = new THREE.Matrix4(), E = new THREE.Euler(0, 0, 0, 'YXZ'), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(1, 1, 1), c = new THREE.Color(), out = []; G.forEach((g, k) => { const L = cars.filter((e) => e[5] % G.length === k); if (!L.length) return; const m = new THREE.InstancedMesh(g, yardMat(env), L.length); L.forEach((e, i) => { m.setMatrixAt(i, M.compose(p.set(e[0], e[1], e[2]), q.setFromEuler(E.set(e[4], e[3], 0)), s)); m.setColorAt(i, c.set(streetPick(e[5]).color).multiplyScalar(0.92)); }); m.matrixAutoUpdate = false; m.computeBoundingSphere(); m.userData.lod = [g, g.userData.far, 60, L.length, 170]; out.push(m); }); return out;
}
