// Things that belong to a journey through this country: power lines beside the road, wind turbines on the ridges, speed cameras.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { roadSign, signTex, text, mats as signMats, Bucket } from './highway.js';
import { SEA } from './scenic.js';
const hash = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

// ---------------------------------------------------------------- the power line: a pole every 50 m, three wires
export function powerLine(cy, rt, s0, s1, grp, add) {
  const P = 50, G = [], W = [], side = (s) => (hash(Math.floor(s / 3000) * 3.7 + rt.seed) < 0.5 ? 1 : -1), ok = (s) => { if (s < 60 || s > rt.len - 60 || hash(Math.floor(s / 3000) * 7.1 + rt.seed) < 0.3) return null; const c = rt.sec(s, {}); if (c.mot > 0.05 || c.v > 0 || c.lot > 0 || rt.stopNear(s, 110)?.kind === 'view' || c.p > 0 || rt.urb(s) > 0.1 || rt.inTunnel(s, 30) || rt.onBridge(s)) return null; const sg = side(s), k = rt.curvature(s); if (Math.abs(k) > 1 / 70) return null; const d = sg * ((sg > 0 ? c.hl : c.hr) + 5.5), p = rt.side(s, d), y = rt.ground(p[0], p[1]); return rt.hit.sea > 0.1 || rt.hit.a < Math.abs(d) - 2.5 || Math.abs(y - rt.elev(s)) > 14 ? null : [p[0], y, p[1], rt.heading(s)]; };
  for (let s = Math.ceil(s0 / P) * P; s < s1; s += P) {
    const a = ok(s); if (!a) continue; const box = (w, h, d, x, y) => { const g = new THREE.BoxGeometry(w, h, d); g.deleteAttribute('uv'); g.translate(x, y, 0); g.rotateY(a[3]); g.translate(a[0], a[1], a[2]); G.push(g.toNonIndexed()); }; box(0.24, 9.5, 0.24, 0, 4.2); box(2.3, 0.14, 0.14, 0, 8.5); for (const x of [-1.05, 0, 1.05]) box(0.09, 0.3, 0.09, x, 8.7);
    const b = side(s + P) === side(s) && ok(s + P); if (!b) continue;
    for (const x of [-1.05, 0, 1.05]) { let l = null; for (let i = 0; i <= 7; i++) { const t = i / 7, h = a[3] + (b[3] - a[3]) * t, p = [a[0] + (b[0] - a[0]) * t + Math.cos(h) * x, a[1] + (b[1] - a[1]) * t + 8.85 - 4 * 1.0 * t * (1 - t), a[2] + (b[2] - a[2]) * t - Math.sin(h) * x]; if (l) W.push(...l, ...p); l = p; } }
  }
  if (G.length) add(mergeGeometries(G), cy.mats.post, false);
  if (W.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(W, 3)); const o = new THREE.LineSegments(g, powerLine.m ??= new THREE.LineBasicMaterial({ color: 0x1c1f24, transparent: true, opacity: 0.65 })); o.matrixAutoUpdate = false; grp.add(o); }
}

// ---------------------------------------------------------------- wind turbines: on high ground, in small groups, windy western and coastal country more often
export class Turbines {
  constructor(scene, rt) {
    this.rt = rt; this.scene = scene; this.T = []; const put = (x, z) => { const y = rt.ground(x, z, 16); if (y - SEA < 25 || rt.hit.sea > 0.02 || rt.hit.a < 140) return; this.T.push({ x, y, z, r: hash(x + z) * 6, v: 0.8 + 0.5 * hash(x * 0.3) }); };
    for (let s = 5000; s < rt.len - 2000; s += 6500) { const q = s * 0.013 + rt.seed; const [lon] = rt.toMap(...rt.pos(s)); if (hash(q) > 0.25 + 0.4 * rt.med + (lon < 30.5 ? 0.25 : 0)) continue; let best = null; for (let i = 0; i < 26; i++) { const o = (hash(q + i) - 0.5) * 3000, d = (hash(q + i * 1.7) < 0.5 ? -1 : 1) * (330 + 850 * hash(q + i * 2.3)), p = rt.side(Math.max(0, Math.min(rt.len, s + o)), d), h = rt.land.at(...rt.toMap(p[0], p[1])); if (h !== null && (!best || h > best.h)) best = { h, p, t: rt.heading(s + o) }; } if (!best || best.h < rt.elev(s) - SEA + 25) continue; const n = 3 + Math.floor(hash(q + 5) * 4); for (let i = 0; i < n; i++) { const u = (i - n / 2) * 190; put(best.p[0] + Math.sin(best.t) * u, best.p[1] + Math.cos(best.t) * u); } }
    const paint = (g) => { g.deleteAttribute('uv'); return g.toNonIndexed(); }, tower = mergeGeometries([paint(new THREE.CylinderGeometry(1.1, 2.3, 78, 12).translate(0, 38, 0)), paint(new THREE.BoxGeometry(3, 3.2, 9).translate(0, 78, 1))]), bl = []; for (let i = 0; i < 3; i++) { const g = new THREE.BoxGeometry(2.6, 37, 0.5, 1, 4, 1), P = g.attributes.position; for (let k = 0; k < P.count; k++) { const y = (P.getY(k) + 18.5) / 37; P.setX(k, P.getX(k) * (1 - 0.82 * y) + 0.6 * (1 - y)); } g.translate(0, 19.6, 0); g.rotateZ(i * Math.PI * 2 / 3); bl.push(paint(g)); } bl.push(paint(new THREE.SphereGeometry(1.7, 10, 8))); const rotor = mergeGeometries(bl); rotor.computeVertexNormals();
    this.m = new THREE.MeshLambertMaterial({ color: 0xe9ecee }); const n = 14; this.a = new THREE.InstancedMesh(tower, this.m, n); this.b = new THREE.InstancedMesh(rotor, this.m, n); for (const o of [this.a, this.b]) { o.frustumCulled = false; o.count = 0; scene.add(o); } this.M = new THREE.Matrix4(); this.R = new THREE.Matrix4(); this.t = 0;
  }
  shift(dx, dz) { for (const t of this.T) { t.x -= dx; t.z -= dz; } }
  update(x, z, dt, wind, lamps, dark) {
    this.t += dt * (0.5 + wind); let n = 0; for (const t of this.T) { const d = Math.hypot(t.x - x, t.z - z); if (d > 2600 || n >= 14) continue; this.M.makeRotationY(0.7).setPosition(t.x, t.y - 1, t.z); this.a.setMatrixAt(n, this.M); this.R.makeRotationZ(this.t * t.v + t.r).setPosition(0, 78, 6.2); this.b.setMatrixAt(n, this.R.premultiply(this.M)); n++; if (dark > 0.4 && lamps && Math.sin(this.t * 2.2 + 1) > 0) lamps.glow(t.x, t.y + 81, t.z, 1.6, 0.05, 0.03, 9); }
    this.a.count = this.b.count = n; this.a.instanceMatrix.needsUpdate = this.b.instanceMatrix.needsUpdate = true;
  }
  dispose() { for (const o of [this.a, this.b]) { this.scene.remove(o); o.geometry.dispose(); o.dispose(); } this.m.dispose(); }
}

// ---------------------------------------------------------------- speed cameras: a sign 350 m before, a grey box on a pole
export function cameras(rt) { if (rt._cams) return rt._cams; const C = []; for (let b = 0; b * 9000 < rt.len; b++) { const q = b * 5.3 + rt.seed; if (hash(q) < 0.25) continue; for (let i = 0; i < 12; i++) { const s = b * 9000 + 1500 + hash(q + 1 + i) * 6500; if (s > rt.len - 900 || rt.inTunnel(s, 60) || rt.onBridge(s) || rt.village(s) > 0 || rt.stopNear(s, 420) || (rt.lim && rt.lim.at(s) > 1e6)) continue; let k = 0; for (let u = -120; u <= 60; u += 20) k = Math.max(k, Math.abs(rt.curvature(s + u))); if (k > 1 / 240) continue; C.push(s); break; } } return (rt._cams = C); }
export function radarIn(cy, rt, s0, s1, grp) {
  for (const s of cameras(rt)) {
    if (s - 350 >= s0 && s - 350 < s1) roadSign(cy, grp, s - 350, signTex('radar', 512, 512, '#1c4f9e', (g, w, h) => { g.strokeStyle = g.fillStyle = '#fff'; g.lineWidth = 16; g.beginPath(); if (g.roundRect) g.roundRect(120, 130, 210, 150, 22); else g.rect(120, 130, 210, 150); g.stroke(); g.beginPath(); g.arc(225, 205, 42, 0, 7); g.stroke(); for (const a of [-0.5, 0, 0.5]) { g.beginPath(); g.moveTo(358, 205 + a * 70); g.lineTo(420, 205 + a * 190); g.stroke(); } text(g, 'RADAR', w / 2, 400, 100); }), 1.9, 1.9);
    if (s >= s0 && s < s1) { const m = signMats(cy), o = new THREE.Group(), l = cy.layout(s), p = cy.at(s, -(l.rR + 1.1)), B = new Bucket(); o.position.set(p[0], p[1], p[2]); o.rotation.y = p[3] + Math.PI; B.box(m.steel, 0.16, 3.2, 0.16, 0, 1.6, 0); B.box(m.canopy, 0.75, 0.95, 0.6, 0, 3.5, 0); B.box(m.yellow, 0.77, 0.12, 0.62, 0, 3.15, 0); B.box(m.black, 0.42, 0.34, 0.06, 0, 3.6, 0.31); B.flush(o); o.userData.c = [p[0], p[2]]; grp.add(o); }
  }
}
