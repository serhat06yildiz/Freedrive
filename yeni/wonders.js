// Life along the way: herds on the meadows, boats at sea, hot-air balloons, paragliders over the coast, an airliner drawing its line.
// Everything is placed from the route itself (the same place always has the same herd); one draw call per kind.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SEA } from './scenic.js';
const hash = (i) => { const x = Math.sin(i * 91.7 + 47.3) * 43758.5453; return x - Math.floor(x); };
const tint = (g, c) => { const o = g.index ? g.toNonIndexed() : g, n = o.attributes.position.count, C = new Float32Array(n * 3), q = new THREE.Color(); o.deleteAttribute('uv'); for (let i = 0; i < n; i++) { q.set(typeof c === 'function' ? c(o.attributes.position, i) : c); C.set([q.r, q.g, q.b], i * 3); } o.setAttribute('color', new THREE.BufferAttribute(C, 3)); return o; };
const box = (w, h, d, x, y, z, c) => tint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c);

function sheep() {      // nose to +z, one unit = one metre
  const L = []; for (const x of [-0.15, 0.15]) for (const z of [-0.3, 0.32]) L.push(box(0.075, 0.36, 0.075, x, 0.18, z, 0x3a3029));
  return mergeGeometries([tint(new THREE.IcosahedronGeometry(0.33, 1).scale(0.86, 0.85, 1.65).translate(0, 0.56, 0), 0xffffff), tint(new THREE.IcosahedronGeometry(0.2, 0).scale(0.85, 0.9, 0.9).translate(0, 0.7, 0.52), 0xffffff), box(0.17, 0.2, 0.32, 0, 0.7, 0.72, 0x4a3b30), box(0.36, 0.05, 0.09, 0, 0.77, 0.6, 0x4a3b30), ...L]);
}
function cow() {
  const L = []; for (const x of [-0.24, 0.24]) for (const z of [-0.72, 0.66]) L.push(box(0.15, 0.78, 0.17, x, 0.39, z, 0xb0a090)); const B = new THREE.BoxGeometry(0.72, 0.74, 1.95, 2, 2, 4), p = B.attributes.position; for (let i = 0; i < p.count; i++) { const e = Math.abs(p.getZ(i)) > 0.9 ? 0.8 : 1, y = p.getY(i); p.setX(i, p.getX(i) * e * (y > 0.3 ? 0.68 : y < -0.3 ? 0.8 : 1)); p.setY(i, y * e); }
  B.translate(0, 1.08, 0); const N = B.toNonIndexed(); N.computeVertexNormals(); const head = new THREE.BoxGeometry(0.3, 0.36, 0.62).rotateX(0.55).translate(0, 1.28, 1.42);
  return mergeGeometries([tint(N, (v, i) => (hash(Math.floor(i / 6) * 1.7) < 0.34 ? 0xf4efe6 : 0xffffff)), box(0.3, 0.46, 0.52, 0, 1.2, 1.06, 0xffffff), tint(head, 0xffffff), box(0.2, 0.14, 0.12, 0, 1.08, 1.7, 0xc9a090), box(0.72, 0.07, 0.12, 0, 1.44, 1.24, 0xddccb8), box(0.05, 0.75, 0.05, 0, 0.95, -1.02, 0x2a2320), box(0.3, 0.2, 0.34, 0, 0.68, -0.45, 0xd9a99a), ...L]);
}
function balloon() {
  const P = []; for (let i = 0; i <= 14; i++) { const t = i / 14, a = t * Math.PI; P.push(new THREE.Vector2(i === 14 ? 0.01 : Math.max(1.1, Math.sin(Math.pow(t, 0.72) * Math.PI) * 9), 7.5 + 10.5 * (1 - Math.cos(a)))); }
  const S = new THREE.LatheGeometry(P, 20), env = S.toNonIndexed(), Q = env.attributes.position, mid = (i, f) => { const b = i - (i % 3); return (f(b) + f(b + 1) + f(b + 2)) / 3; };
  tint(env, (p, i) => { const a = Math.atan2(mid(i, (k) => Q.getX(k)), mid(i, (k) => Q.getZ(k))), y = mid(i, (k) => Q.getY(k)); return (Math.floor((a + Math.PI) / (Math.PI / 5)) + (y > 17 && y < 21 ? 1 : 0)) % 2 ? 0xffffff : 0xf3e6c8; }); env.computeVertexNormals();
  const ropes = [[-0.7, -0.7], [0.7, -0.7], [-0.7, 0.7], [0.7, 0.7]].map(([x, z]) => box(0.05, 7, 0.05, x, 4.4, z, 0x222222));
  return mergeGeometries([env, box(1.7, 1.3, 1.7, 0, 0.65, 0, 0x6b4a2c), ...ropes]);
}
function boat() {       // a gulet: hull, cabin, mast and two sails
  const h = new THREE.BoxGeometry(3.4, 1.7, 13, 2, 1, 6), p = h.attributes.position; for (let i = 0; i < p.count; i++) { const z = p.getZ(i) / 6.5, y = p.getY(i); p.setX(i, p.getX(i) * (1 - 0.92 * Math.max(0, z) ** 2.2) * (y < 0 ? 0.6 : 1)); p.setY(i, y + (y > 0 ? 0.7 * Math.max(0, z) ** 2 : 0)); if (y < 0 && z > 0.5) p.setZ(i, p.getZ(i) * 0.86); }
  const tri = (a, b, c) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...b], 3)); g.computeVertexNormals(); return tint(g, 0xf6f2e8); };
  return mergeGeometries([tint(h.translate(0, 0.6, 0).toNonIndexed(), (q, i) => (q.getY(i) > 1 ? 0x8a5a33 : 0xf2efe8)), box(2, 1, 3.6, 0, 2, -2.2, 0xe9e4d8), box(0.16, 13, 0.16, 0, 7.6, 0.6, 0x5a3d25), tri([0, 2.6, 0.2], [0, 13.6, 0.5], [0.9, 2.8, -5.6]), tri([0, 2.4, 6.6], [0, 12.6, 0.9], [0.5, 3, 1])]);
}
function glider() {     // a canopy like a slice of an orange peel, lines, a person
  const g = new THREE.PlaneGeometry(9, 2.3, 10, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), c = p.getY(i), a = x / 4.5 * 1.05; p.setXYZ(i, Math.sin(a) * 5.2, 5.9 + Math.cos(a) * 2.4, c * (1 - 0.35 * (x / 4.5) ** 2)); } const n = g.toNonIndexed(), b = n.clone(), q = b.attributes.position; for (let i = 0; i < q.count; i += 3) { const t = [q.getX(i), q.getY(i), q.getZ(i)]; q.setXYZ(i, q.getX(i + 1), q.getY(i + 1), q.getZ(i + 1)); q.setXYZ(i + 1, ...t); }
  const col = (v, i) => (Math.abs(v.getX(i - (i % 3)) + v.getX(i - (i % 3) + 1)) < 4.4 ? 0xffffff : 0xffd23a), line = (x) => tint(new THREE.CylinderGeometry(0.02, 0.02, 6.6, 3).translate(0, 3.3, 0).rotateZ(-Math.atan2(x, 6)).translate(0, 1.2, 0), 0x333333);
  for (const k of [n, b]) k.computeVertexNormals(); return mergeGeometries([tint(n, col), tint(b, col), line(-2.6), line(2.6), box(0.5, 1, 0.5, 0, 0.8, 0, 0x26324a), tint(new THREE.IcosahedronGeometry(0.2, 0).translate(0, 1.5, 0), 0xd33a2c)]);
}
const COL = [0xe33b2e, 0xf2a01f, 0x2f7de0, 0x25a77a, 0x8b45c9, 0xe8578f, 0xf4d03f, 0xff6a2a];

export class Wonders {
  constructor(scene, rt) {
    this.scene = scene; this.rt = rt; this.t = 0; this.look = 0; this.m = new THREE.MeshLambertMaterial({ vertexColors: true }); this.hot = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0xff8a3a, emissiveIntensity: 0 });
    // only what is pure white in the model takes the colour of its own: fleece, stripes, canopy
    for (const m of [this.m, this.hot]) m.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace('#include <color_vertex>', 'vColor = color;\n#ifdef USE_INSTANCING_COLOR\n if (min(color.r, min(color.g, color.b)) > .99) vColor *= instanceColor.rgb;\n#endif'); };
    const mk = (g, n, m = this.m) => { const o = new THREE.InstancedMesh(g, m, n); o.frustumCulled = false; o.count = 0; for (let i = 0; i < n; i++) o.setColorAt(i, new THREE.Color(1, 1, 1)); scene.add(o); return o; };
    this.K = { sheep: mk(sheep(), 90), cow: mk(cow(), 40), balloon: mk(balloon(), 16, this.hot), boat: mk(boat(), 20), glider: mk(glider(), 10) }; this.L = { sheep: [], cow: [], balloon: [], boat: [], glider: [] }; this.M = new THREE.Matrix4(); this.e = new THREE.Euler(); this.q = new THREE.Quaternion(); this.v = new THREE.Vector3(); this.s = new THREE.Vector3(); this.c = new THREE.Color();
    this.K.sheep.castShadow = this.K.cow.castShadow = true;
    // the airliner: a line across the dome of the sky
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, -1, 0, 0, 1, 0, 1, -1, 0, 1, -1, 0, 0, 1, 0, 1, 1, 0], 3)); this.pl = { a: { value: new THREE.Vector3(0, 1, 0) }, b: { value: new THREE.Vector3(0, 1, 0) }, c: { value: new THREE.Color(1, 1, 1) }, k: { value: 0 } };
    this.trail = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: this.pl, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, vertexShader: 'uniform vec3 a, b; varying vec2 u; void main(){ u = position.xy; vec3 d = normalize(mix(a, b, u.x)), w = normalize(cross(d, b - a)); d += w * u.y * mix(.0012, .012, u.x); gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * d * 500., 1.); gl_Position.z = gl_Position.w * .9999985; }', fragmentShader: 'uniform vec3 c; uniform float k; varying vec2 u; void main(){ float e = 1. - u.y * u.y, h = u.x < .012 ? 1. : 0.; gl_FragColor = vec4(c, k * max(h * e, e * smoothstep(.012, .05, u.x) * pow(max(0., 1. - u.x), 1.6) * .75)); }' }));
    this.trail.frustumCulled = false; this.trail.renderOrder = -19; this.trail.userData.noTod = true; this.trail.visible = false; scene.add(this.trail); this.fly = 20;
  }
  shift(dx, dz) { for (const k in this.L) for (const p of this.L[k]) { p.x -= dx; p.z -= dz; } this.look = 0; }
  // what lives within reach of place s
  _find(s, hour, calm, day) {
    const rt = this.rt, L = { sheep: [], cow: [], balloon: [], boat: [], glider: [] }, H = (a, b) => hash(a * 13.7 + b * 3.1 + rt.seed);
    for (let c = Math.floor((s - 900) / 1300); c <= (s + 1300) / 1300; c++) if (H(c, 1) < 0.42) {      // a herd
      const s0 = (c + 0.2 + 0.6 * H(c, 2)) * 1300; if (s0 < 60 || s0 > rt.len - 60 || rt.village(s0) > 0 || rt.inTunnel(s0, 60)) continue; const sd = H(c, 3) < 0.5 ? -1 : 1, n = 9 + Math.floor(H(c, 4) * 17), cow = H(c, 5) < 0.3, d0 = 22 + 30 * H(c, 6); let up = 0;
      for (let i = 0; i < (cow ? Math.ceil(n / 2) : n); i++) { const a = H(c, i + 20) * 6.283, r = Math.sqrt(H(c, i + 60)) * (cow ? 15 : 10), p = rt.side(s0 + Math.cos(a) * r * 1.6, sd * (d0 + Math.sin(a) * r)), y = rt.ground(p[0], p[1]); if (rt.hit.sea > 0.05 || y - SEA < 2 || rt.hit.a < rt.hit.w + 4) continue; if (Math.abs(rt.ground(p[0] + 3, p[1]) - y) > 1.3 || Math.abs(rt.ground(p[0], p[1] + 3) - y) > 1.3) { up++; continue; } const q = H(c, i + 100); (cow ? L.cow : L.sheep).push({ x: p[0], y: y - 0.02, z: p[1], a: H(c, i + 140) * 6.283, f: q * 6.283, k: 0.95 + 0.2 * q, c: cow ? [0x6b4128, 0x2a2320, 0xb98a5c, 0xe9e2d6][Math.floor(q * 4)] : q < 0.8 ? [0xe9e3d4, 0xddd3bf, 0xf3efe4][Math.floor(q * 3.7) % 3] : 0x4a3f36 }); }
    }
    for (let c = Math.floor((s - 1800) / 450); c <= (s + 2200) / 450; c++) if (H(c, 7) < 0.4) {         // a boat
      const s0 = (c + H(c, 8)) * 450; if (s0 < 0 || s0 > rt.len || rt.seaAt(s0) < 0.05) continue; for (const sd of [-1, 1]) { const d = 170 + 900 * H(c, 9), p = rt.side(s0, sd * d), wet = (x, z) => { const m = rt.toMap(x, z), h = rt.land.at(m[0], m[1]); return h !== null && h < 0.6; }; if (!wet(...p) || !wet(p[0] + 60, p[1]) || !wet(p[0] - 60, p[1]) || !wet(p[0], p[1] + 60) || !wet(p[0], p[1] - 60)) continue; L.boat.push({ x: p[0], y: SEA - 0.1, z: p[1], a: H(c, 10) * 6.283, f: H(c, 11) * 6.283, k: 0.8 + 0.7 * H(c, 12) ** 2, c: 0xffffff }); break; }
    }
    const [lon, lat] = rt.toMap(...rt.pos(s)), kap = lon > 34.3 && lon < 35.4 && lat > 38.2 && lat < 39.1; if (calm && day) for (let c = Math.floor((s - 3000) / 5200); c <= (s + 4200) / 5200; c++) {      // balloons at sunrise and sunset; in Cappadocia whenever it is light
      if (!kap && (H(c, 13) > 0.3 || !(hour > 5.4 && hour < 8.6) && !(hour > 17.6 && hour < 20))) continue; const s0 = (c + 0.5) * 5200, n = kap ? 14 : 5; for (let i = 0; i < n; i++) { const d = (H(c, i + 300) < 0.5 ? -1 : 1) * (180 + 900 * H(c, i + 320)), p = rt.side(Math.max(0, Math.min(rt.len, s0 + (H(c, i + 340) - 0.5) * 2600)), d), y = Math.max(rt.ground(p[0], p[1], 16), SEA); L.balloon.push({ x: p[0], y: y + 40 + 230 * H(c, i + 360), z: p[1], a: H(c, i) * 6, f: H(c, i + 380) * 6.283, k: 0.9 + 0.35 * H(c, i + 400), c: COL[Math.floor(H(c, i + 420) * COL.length)] }); }
    }
    if (calm && day) for (let c = Math.floor((s - 1500) / 3600); c <= (s + 2500) / 3600; c++) if (H(c, 15) < 0.5) {   // paragliders where the mountain meets the sea
      const s0 = (c + 0.5) * 3600; if (s0 < 0 || s0 > rt.len || rt.seaAt(s0) < 0.3) continue; for (let i = 0; i < 4; i++) { const p = rt.side(s0 + (H(c, i + 500) - 0.5) * 900, (H(c, i + 520) - 0.5) * 700); L.glider.push({ x: p[0], y: Math.max(SEA, rt.ground(p[0], p[1], 16)) + 70 + 170 * H(c, i + 540), z: p[1], r: 40 + 60 * H(c, i + 560), f: H(c, i + 580) * 6.283, k: 1, c: COL[Math.floor(H(c, i + 600) * COL.length)] }); }
    }
    this.L = L; for (const k in L) { const o = this.K[k], n = Math.min(L[k].length, o.instanceMatrix.count); L[k].length = n; for (let i = 0; i < n; i++) o.setColorAt(i, this.c.set(L[k][i].c)); if (n) o.instanceColor.needsUpdate = true; o.count = n; }
  }
  // w: { hour, wind, rain, dark, fog, cloud }, sky: colour of the sky's edge
  update(s, dt, w, sky, lamps) {
    this.t += dt; const t = this.t; if ((this.look -= dt) < 0) { this.look = 4; this._find(s, w.hour, w.rain < 0.15 && w.wind < 1 && w.fog < 0.5, w.dark < 0.6); }
    const put = (o, i, p, x, y, z, rx, ry, rz) => { this.M.compose(this.v.set(x, y, z), this.q.setFromEuler(this.e.set(rx, ry, rz, 'YXZ')), this.s.setScalar(p.k)); o.setMatrixAt(i, this.M); }, { K, L } = this;
    for (const h of ['sheep', 'cow']) L[h].forEach((p, i) => { const g = Math.sin(t * 0.21 + p.f), n = Math.max(0, Math.sin(t * 0.5 + p.f * 3)); put(K[h], i, p, p.x + Math.sin(p.f + t * 0.06) * 0.9, p.y, p.z + Math.cos(p.f * 2 + t * 0.05) * 0.9, (h === 'cow' ? 0.05 : 0.14) * n, p.a + g * 0.5, 0); });
    L.boat.forEach((p, i) => { const r = t * 0.012 + p.f, x = p.x + Math.sin(r) * 34, z = p.z + Math.cos(r) * 34; put(K.boat, i, p, x, p.y + 0.18 * Math.sin(t * 0.9 + p.f), z, 0.02 * Math.sin(t * 0.8 + p.f), r + Math.PI / 2, 0.05 * Math.sin(t * 0.63 + p.f * 2)); if (w.dark > 0.45) lamps.glow(x, p.y + 14 * p.k, z, 1.2, 1.1, 0.9, 5); });
    this.hot.emissiveIntensity = w.dark > 0.25 ? 0.12 + 0.3 * Math.max(0, Math.sin(t * 1.7)) ** 6 : 0; L.balloon.forEach((p, i) => { put(K.balloon, i, p, p.x + Math.sin(t * 0.011 + p.f) * 60, p.y + Math.sin(t * 0.05 + p.f) * 6, p.z + Math.cos(t * 0.013 + p.f) * 60, 0, p.a + t * 0.02, 0); });
    L.glider.forEach((p, i) => { const r = t * 9 / p.r + p.f; put(K.glider, i, p, p.x + Math.sin(r) * p.r, p.y + Math.sin(t * 0.07 + p.f) * 12, p.z + Math.cos(r) * p.r, 0, r + Math.PI / 2, -0.3); });
    for (const k in K) if (K[k].count) K[k].instanceMatrix.needsUpdate = true;
    // the plane
    if ((this.fly -= dt) < 0) { const a = Math.random() * 6.283; this.fly = 150 + Math.random() * 130; this.air = { a, t: 0.01, h: 0.35 + Math.random() * 0.4, d: Math.random() < 0.5 ? -1 : 1 }; }
    const A = this.air; this.trail.visible = !!A && w.cloud < 0.7 && w.dark < 0.75; if (A) { A.t += dt; const pos = (q, o) => { const x = -1.6 + q * 0.021; o.set(Math.cos(A.a) * x * A.d + Math.sin(A.a) * 1, A.h, -Math.sin(A.a) * x * A.d + Math.cos(A.a) * 1).normalize(); }; pos(A.t, this.pl.a.value); pos(Math.max(0, A.t - 38), this.pl.b.value); this.pl.c.value.copy(sky).lerp(this.c.setRGB(1, 1, 1), 0.55); this.pl.k.value = 0.8 * (1 - w.cloud) * Math.min(1, (165 - A.t) / 15); if (A.t > 165) this.air = null; }
  }
  dispose() { for (const k in this.K) { const o = this.K[k]; this.scene.remove(o); o.geometry.dispose(); o.dispose(); } this.scene.remove(this.trail); this.trail.geometry.dispose(); this.trail.material.dispose(); this.m.dispose(); this.hot.dispose(); }
}
