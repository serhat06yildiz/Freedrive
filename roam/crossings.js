// Traffic lights and pedestrian crossings, where the map has them (openmap.js).
//   Crossings   finds the roads they belong to, gathers lights into junctions, keeps the time, tells drivers where to stop, and paints
//               stop lines and zebras (City)
//   Lights      the posts with their lamps around the player
import * as THREE from 'three';
import { covered } from './sideroads.js';

const ST = 8, hash = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
// one round: main road green, amber, all red, the others green, amber, all red
const T1 = 21, T2 = 24, T3 = 25.5, T4 = 40, T5 = 43, ROUND = 45;
export const GREEN = 0, AMBER = 1, RED = 2, READY = 3;

export class Crossings {
  // L: [x, z, which way it looks along its road], C: [x, z, has lights], in fixed positions (see City)
  constructor(city, L, C) { this.city = city; this.L = L; this.C = C; this.t = 0; this.by = new Map(); this.own = []; this.heads = []; this.marks = new Map(); this.near = new Set(); }
  // the road under a fixed position, within reach metres of its middle... { r, f } a street, { s } the player's road
  _road(X, Z, reach) {
    const rt = this.city.rt, x = X - rt.ox, z = Z - rt.oz, i0 = Math.floor(x / 48), j0 = Math.floor(z / 48); let o = null, d = reach; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const q of rt.cells2.get((i0 + i) * 100003 + j0 + j) || []) { const r = q.r; if (!r || !r.city || !r.x || r.cls === 'service' || q.i > r.x.length - 2) continue; const dx = x - q.x, dz = z - q.z, al = dx * q.sn + dz * q.cs; if (al < -ST * 0.6 || al > ST * 1.1) continue; const e = Math.max(0, Math.abs(dx * q.cs - dz * q.sn) - (r.hw - 1.2)); if (e < d) { d = e; o = { r, f: Math.max(0, q.i + al / ST) }; } }
    const w = rt.ownAt2(x, z); if (w) { const e = Math.max(0, Math.abs(w.lat) - rt.half(w.s, w.lat) + 1); if (e <= d + 0.5 && e < reach) o = { s: w.s }; } return o;
  }
  // does another road cross at a point of this one?
  _crossed(x, z, y, th, self) {
    const rt = this.city.rt, i0 = Math.floor(x / 48), j0 = Math.floor(z / 48); if (self !== 'own') { const w = rt.ownAt2(x, z); if (w && Math.abs(w.lat) < rt.half(w.s, w.lat) + 1.6 && Math.abs(rt.elev(w.s) - y) < 3 && Math.abs(Math.sin(rt.heading(w.s) - th)) > 0.42) return true; }
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const q of rt.cells2.get((i0 + i) * 100003 + j0 + j) || []) { const r = q.r; if (!r || r === self || !r.city || r.cls === 'service' || r.ramp || Math.abs(q.y - y) > 3) continue; if (Math.abs(q.sn * Math.cos(th) - q.cs * Math.sin(th)) < 0.42) continue; const dx = x - q.x, dz = z - q.z; if (Math.abs(dx * q.sn + dz * q.cs) < ST * 0.7 && Math.abs(dx * q.cs - dz * q.sn) < r.hw + 1.6) return true; } return false;
  }
  _at(r, f) { const i = Math.min(r.x.length - 2, Math.max(0, Math.floor(f))), t = f - i; return [r.x[i] + (r.x[i + 1] - r.x[i]) * t, r.z[i] + (r.z[i + 1] - r.z[i]) * t, r.y[i] + (r.y[i + 1] - r.y[i]) * t, r.th[i] + wrap(r.th[i + 1] - r.th[i]) * t]; }
  lay() { this._lay(this.L, this.C); this.own.sort((a, b) => a.s - b.s); }
  // mine: which junctions and crossings to take, by where they are (free roam: those of one square)
  _lay(L, C, mine = () => true) {
    const rt = this.city.rt, N = [], h0 = this.heads.length; for (const [X, Z, dir] of L) { const o = this._road(X, Z, 7); if (o) N.push({ X, Z, o, dir, g: -1 }); }
    // lights of one junction stand within some forty metres of each other
    const G = []; for (const n of N) { if (n.g >= 0) continue; const g = { L: [n] }; n.g = G.length; for (let i = 0; i < g.L.length; i++) for (const m of N) if (m.g < 0 && Math.hypot(m.X - g.L[i].X, m.Z - g.L[i].Z) < 36 && Math.hypot(m.X - n.X, m.Z - n.Z) < 75) { m.g = n.g; g.L.push(m); } G.push(g); }
    for (const g of G) if (mine(g.L.reduce((s, n) => s + n.X, 0) / g.L.length, g.L.reduce((s, n) => s + n.Z, 0) / g.L.length)) this._junction(g);
    const H = this.heads.slice(h0), M = []; for (const h of H) if (h.r) this.by.get(h.r)?.push(h) ?? this.by.set(h.r, [h]);
    // zebras: once on every road; a crossing is moved off the middle of a junction by what is painted, not here
    const seen = [], Z = []; for (const [X, Y] of C) { const o = this._road(X, Y, 6); if (!o) continue; if (o.s !== undefined ? rt.onBridge(o.s) || rt.inTunnel(o.s, 4) || rt.lay(rt.motw, o.s) > 0.3 : o.r.br[Math.floor(o.f)] || o.r.hw < 2.4) continue; const p = o.r ? this._at(o.r, o.f) : rt.pos(o.s), x = p[0] + rt.ox, z = p[1] + rt.oz; if (seen.some((q) => q[2] === (o.r || 0) && Math.hypot(q[0] - x, q[1] - z) < 6)) continue; seen.push([x, z, o.r || 0]); M.push(this._mark(x, z, { zebra: o })); Z.push(o); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) this.near.add((Math.floor(x / 200) + i) * 100003 + Math.floor(z / 200) + j); } this.zebras = seen.length;
    // the line, and the light, before the zebra, not behind it
    for (const h of H) { let d = 0; for (const o of Z) { if (o.r ? o.r !== h.r : h.s === undefined) continue; const e = o.r ? (h.f - o.f) * h.dir * ST : (h.s - o.s) * h.dir; if (e > -3 && e < 17) d = Math.max(d, e + 3.2); } if (d > 0) { if (h.r) { const f = h.f - h.dir * d / ST; if (f > 0.4 && f < h.r.x.length - 1.4) { h.f = f; const p = this._at(h.r, f); h.X = p[0] + rt.ox; h.Z = p[1] + rt.oz; h.y = p[2]; h.psi = p[3] + (h.dir < 0 ? Math.PI : 0); } } else { h.s -= h.dir * d; const p = rt.pos(h.s); h.X = p[0] + rt.ox; h.Z = p[1] + rt.oz; h.y = rt.elev(h.s); h.psi = rt.heading(h.s) + (h.dir < 0 ? Math.PI : 0); } } M.push(this._mark(h.X, h.Z, { stop: h })); }
    return { H, M };
  }
  _mark(X, Z, m) { const k = Math.floor(X / 200) * 100003 + Math.floor(Z / 200); m.X = X; m.Z = Z; this.marks.get(k)?.push(m) ?? this.marks.set(k, [m]); return m; }
  // whether the map has crossings hereabouts: then none are made up
  mapped(X, Z) { return this.near.has(Math.floor(X / 200) * 100003 + Math.floor(Z / 200)); }
  _junction(g) {
    const rt = this.city.rt, cx = g.L.reduce((s, n) => s + n.X, 0) / g.L.length, cz = g.L.reduce((s, n) => s + n.Z, 0) / g.L.length, R = new Map(), H = []; for (const n of g.L) { const k = n.o.r || 'own'; if (!R.has(k)) R.set(k, []); R.get(k).push(n.o.r ? n.o.f : n.o.s); }
    // a light at the junction itself stands for every road that meets there
    for (const n of g.L) { const x = n.X - rt.ox, z = n.Z - rt.oz; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const q of rt.cells2.get((Math.floor(x / 48) + i) * 100003 + Math.floor(z / 48) + j) || []) { const r = q.r; if (!r || !r.city || r.ramp || r.cls === 'service' || R.has(r) || Math.hypot(q.x - x, q.z - z) > 6.5) continue; R.set(r, [q.i]); } }
    const add = (X, Z, y, psi, hw, more) => { const x = X - rt.ox, z = Z - rt.oz; if (H.some((h) => Math.hypot(h.X - X, h.Z - Z) < 3 && Math.abs(wrap(h.psi - psi)) < 0.6)) return; H.push({ X, Z, y, psi, hw, ...more }); void x; void z; };
    for (const [r, F] of R) {
      if (r === 'own') {
        let a = Math.min(...F), b = Math.max(...F); const clear = (s, d) => { for (const q of [d, d * 0.4]) { const p = rt.side(s, q); if (this._crossed(p[0], p[1], rt.elev(s), rt.heading(s), 'own')) return false; } return true; }; let s = a; for (; s > a - 52 && !clear(s, -3.5); s -= 1.5); const e = s; s = b; for (; s < b + 52 && !clear(s, 3.5); s += 1.5);
        if (!rt.onBridge(e) && !rt.inTunnel(e, 6)) { const p = rt.pos(e - 2.5); add(p[0] + rt.ox, p[1] + rt.oz, rt.elev(e - 2.5), rt.heading(e - 2.5), rt.half(e - 2.5, -1), { s: e - 2.5, dir: 1 }); } if (!rt.uni(s) && !rt.onBridge(s) && !rt.inTunnel(s, 6)) { const p = rt.pos(s + 2.5); add(p[0] + rt.ox, p[1] + rt.oz, rt.elev(s + 2.5), rt.heading(s + 2.5) + Math.PI, rt.half(s + 2.5, 1), { s: s + 2.5, dir: -1 }); } continue;
      }
      const n = r.x.length, a = Math.min(...F), b = Math.max(...F), clear = (f) => { const p = this._at(r, f); return !this._crossed(p[0], p[1], p[2], p[3], r); };
      let f = a; for (; f > 0.3 && f > a - 6.5 && !clear(f); f -= 0.2); f -= 0.3; if (f > 0.5) { const p = this._at(r, f); add(p[0] + rt.ox, p[1] + rt.oz, p[2], p[3], r.hw, { r, f, dir: 1 }); }
      if (r.one) continue; f = b; for (; f < n - 1.3 && f < b + 6.5 && !clear(f); f += 0.2); f += 0.3; if (f < n - 1.5) { const p = this._at(r, f); add(p[0] + rt.ox, p[1] + rt.oz, p[2], p[3] + Math.PI, r.hw, { r, f, dir: -1 }); }
    }
    if (!H.length) return; const main = H.find((h) => h.s !== undefined) || H.reduce((m, h) => (h.hw > m.hw + 0.01 || (h.hw > m.hw - 0.01 && h.X + h.Z * 1.7 > m.X + m.Z * 1.7) ? h : m), H[0]), off = hash(Math.round(cx / 3) * 0.17 + Math.round(cz / 3) * 0.31) * ROUND; for (const h of H) { h.ph = Math.abs(Math.sin(h.psi - main.psi)) < 0.62 ? 0 : 1; h.off = off; this.heads.push(h); if (h.s !== undefined) this.own.push(h); }
  }
  state(h) { const t = (this.t + h.off) % ROUND; return h.ph === 0 ? (t < T1 ? GREEN : t < T2 ? AMBER : t > ROUND - 1.2 ? READY : RED) : t < T3 - 1.2 ? RED : t < T3 ? READY : t < T4 ? GREEN : t < T5 ? AMBER : RED; }
  // metres to the line where one has to stop now, or null. On the player's road at s, going dir, v metres a second
  stopOwn(s, dir, v) { let o = null; for (const h of this.own) { if (h.dir !== dir) continue; const d = (h.s - s) * dir; if (d < 0.3 || d > 90 || (o !== null && d > o)) continue; const q = this.state(h); if (q === RED || q === READY || (q === AMBER && d > v * v / 6.4 + 1)) o = d; } return o; }
  stopStreet(r, f, dir, v) { const L = this.by.get(r); if (!L) return null; let o = null; for (const h of L) { if (h.dir !== dir) continue; const d = (h.f - f) * dir * ST; if (d < 0.3 || d > 45 || (o !== null && d > o)) continue; const q = this.state(h); if (q === RED || q === READY || (q === AMBER && d > v * v / 6.4 + 1)) o = d; } return o; }

  // ---- paint, for one 200 m square of the town: quad(four points) lays white on the road
  paint(k, quad) { for (const m of this.marks.get(k) || []) this._draw(m, quad); }
  _draw(m, quad) {
    const rt = this.city.rt; {
      const o = m.stop || m.zebra, P = o.r ? (f, d) => { const p = this._at(o.r, Math.max(0, Math.min(o.r.x.length - 1.01, f))); return [p[0] + Math.cos(p[3]) * d, p[2] + 0.04, p[1] - Math.sin(p[3]) * d]; } : (s, d) => { const p = rt.side(s, d); return [p[0], rt.elev(s) + 0.035, p[1]]; }, u = o.r ? 1 / ST : 1, c = o.r ? o.f : o.s, free = (d, e = 0) => { const p = P(c + e * u, d); return !covered(rt, p[0], p[2], p[1], o.r ? o.r.id : -7, !o.r); };
      let hi, lo, med = 0; if (o.r) { hi = o.r.hw - 0.25; lo = -hi; } else { hi = rt.half(o.s, 1) - 0.4; lo = -rt.half(o.s, -1) + 0.4; med = 1.5 * rt.lay(rt.divd, o.s); }
      if (m.stop) { const h = m.stop; let a = lo, b = hi; if (!(o.r && o.r.one) && !(!o.r && rt.uni(o.s))) { const mid = o.r?.nb ? (o.r.nb[0] - o.r.nb[1]) * o.r.lw / 2 : 0; if (h.dir > 0) b = mid - Math.max(0.12, med); else a = mid + Math.max(0.12, med); } if (b - a > 1.4) quad(P(c - 0.2 * u, a), P(c + 0.25 * u, a), P(c + 0.25 * u, b), P(c - 0.2 * u, b)); return; }
      for (let d = lo + 0.3; d < hi - 0.4; d += 1) { if (med > 0.4 && Math.abs(d + 0.25) < med + 0.3) continue; if (free(d + 0.25)) quad(P(c - 1.5 * u, d), P(c + 1.5 * u, d), P(c + 1.5 * u, d + 0.5), P(c - 1.5 * u, d + 0.5)); }
    }
  }
}

// ---------------------------------------------------------------- the posts
// A post at the right-hand kerb with a head at eye height; over wide roads an arm with a second one. All of them are drawn in three calls.
const MAX = 56;
export class Lights {
  constructor(parent, sig, rt, mats) {
    this.sig = sig; this.rt = rt; this.g = new THREE.Group(); parent.add(this.g); this.key = ''; this.t = 0; const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z), join = (L) => { const p = [], n = []; for (const g of L) { const q = g.toNonIndexed(); p.push(...q.attributes.position.array); n.push(...q.attributes.normal.array); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); return g; };
    // looking towards whoever drives up: its face is -z, the road lies to its left (+x)
    const pole = (h) => new THREE.CylinderGeometry(0.06, 0.075, h, 7).translate(0, h / 2, 0), head = (x, y) => [box(0.34, 1.02, 0.2, x, y, 0), box(0.52, 1.2, 0.03, x, y, 0.1)]; this.small = new THREE.InstancedMesh(join([pole(3.5), ...head(0, 2.95)]), mats.post, MAX); this.big = new THREE.InstancedMesh(join([pole(5.9), box(4.3, 0.11, 0.11, 2.1, 5.85, 0), ...head(0, 2.95), ...head(3.9, 5.3)]), mats.post, MAX);
    const disc = new THREE.CircleGeometry(0.105, 12).rotateY(Math.PI); this.lamps = new THREE.InstancedMesh(disc, new THREE.MeshBasicMaterial({ color: 0xffffff }), MAX * 6); this.lamps.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 18), 3); for (const m of [this.small, this.big, this.lamps]) { m.count = 0; m.frustumCulled = false; m.visible = false; this.g.add(m); } this.small.castShadow = this.big.castShadow = true; this.on = [];
  }
  dispose() { this.g.removeFromParent(); for (const m of [this.small, this.big, this.lamps]) { m.geometry.dispose(); m.dispose(); } this.lamps.material.dispose(); }
  shift() { this.key = ''; }
  update(dt, me) {
    const S = this.sig, rt = this.rt; { const q = S.sync?.() ?? null; S.t = q === null ? (S.t + dt) % 1e5 : q % 45000; } if (!S.heads.length) return; const key = Math.round(me.x / 24) + ',' + Math.round(me.z / 24) + ',' + rt.ox + ',' + rt.oz;
    if (key !== this.key) {
      this.key = key; const X = me.x + rt.ox, Z = me.z + rt.oz, L = []; for (const h of S.heads) { const d = Math.hypot(h.X - X, h.Z - Z); if (d < 260) L.push([d, h]); } L.sort((a, b) => a[0] - b[0]); const M = new THREE.Matrix4(), N = new THREE.Matrix4(); let a = 0, b = 0, n = 0; this.on = []; for (const [, h] of L.slice(0, MAX)) {
        const w = h.hw + 0.65, x = h.X - rt.ox - Math.cos(h.psi) * w, z = h.Z - rt.oz + Math.sin(h.psi) * w, wide = h.hw > 4.4, y = Math.max(h.y - 0.3, Math.min(h.y + 0.4, rt.ground(x, z, 4))); M.makeRotationY(h.psi).setPosition(x, y, z); if (wide) this.big.setMatrixAt(b++, M); else this.small.setMatrixAt(a++, M); const from = n; for (const [u, v] of wide ? [[0, 2.95], [3.9, 5.3]] : [[0, 2.95]]) for (let k = 0; k < 3; k++) { N.makeTranslation(u, v + 0.31 - k * 0.31, -0.108); this.lamps.setMatrixAt(n++, N.premultiply(M)); } this.on.push([h, from, wide ? 2 : 1, -1]); }
      this.small.count = a; this.big.count = b; this.lamps.count = n; this.small.visible = a > 0; this.big.visible = b > 0; this.lamps.visible = n > 0; for (const m of [this.small, this.big, this.lamps]) m.instanceMatrix.needsUpdate = true;
    }
    const C = this.lamps.instanceColor; for (const o of this.on) { const q = S.state(o[0]); if (q === o[3]) continue; o[3] = q; for (let j = 0; j < o[2]; j++) for (let k = 0; k < 3; k++) { const lit = k === 0 ? q === RED || q === READY : k === 1 ? q === AMBER || q === READY : q === GREEN, c = [[3.2, 0.12, 0.06], [3, 1.35, 0.05], [0.1, 2.6, 0.7]][k], i = (o[1] + j * 3 + k) * 3; for (let e = 0; e < 3; e++) C.array[i + e] = c[e] * (lit ? 1 : 0.035); } C.needsUpdate = true; }
  }
}
