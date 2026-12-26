// Free roam: traffic lights and zebras, square by square (crossings.js has them for the length of a route).
//   RoamSignals   which square has which; a junction is set up once all the streets around it are in place, since it may lie on the edge of a square
//   RoamLights    the posts around the player, and the paint that goes with them: stop lines and zebras
import * as THREE from 'three';
import { Crossings, Lights } from './crossings.js';

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), key = (x, z) => Math.floor(x / 200) * 100003 + Math.floor(z / 200);

export class RoamSignals extends Crossings {
  constructor(city) { super(city, [], []); this.S = new Map(); this.rev = 0; this.n = 0; }
  // D: what the map has in the square T (roamopen.js, points), or null if that came too late: then it is asked for again
  note(T, D) { const o = { T, L: D ? D.L : [], C: D ? D.C : [], late: !D, laid: null, done: false, k: 0, J: new Set(), near: [] }; this.S.set(T.key, o); this._near(o); this.n = 0; }
  _near(o) { for (const [X, Z] of o.C) for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const k = key(X + i * 200, Z + j * 200); this.near.add(k); o.near.push(k); } }
  // the square T goes: what stands there, and what stands on its roads in the squares around it
  drop(T) {
    const o = this.S.get(T.key); this.S.delete(T.key); if (o) { this._clear(o); for (const k of o.near) this.near.delete(k); for (const q of this.S.values()) for (const k of q.near) this.near.add(k); }
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const q = this.S.get((T.i + a) + '/' + (T.j + b)); if (q && q.laid) this._clear(q); }
  }
  _clear(o) {
    if (!o.laid) return; const H = new Set(o.laid.H), M = new Set(o.laid.M); o.laid = null; o.done = false; o.at = -1; o.k = 0; o.J.clear(); for (const c of o.C) c.set = false; this.rev++; this.heads = this.heads.filter((h) => !H.has(h)); for (const h of H) { const l = this.by.get(h.r)?.filter((q) => q !== h); if (l?.length) this.by.set(h.r, l); else this.by.delete(h.r); }
    for (const m of M) { const k = key(m.X, m.Z), l = this.marks.get(k)?.filter((q) => q !== m); if (l?.length) this.marks.set(k, l); else this.marks.delete(k); }
  }
  // sets up what is ready for it in one square: junctions (and zebras) with everything around them in place. Called with every picture
  settle() {
    if (this.n-- > 0) return; const rt = this.city.rt, there = (X, Z, d) => { for (const [a, b] of [[-d, -d], [d, -d], [-d, d], [d, d]]) { const l = rt.pl.from([-(X + a), Z + b]); if (rt.squareAt(...l)?.s !== 4) return false; } return true; };
    for (const o of this.S.values()) {
      if (o.T.s !== 4) continue; if (o.late) { const D = rt.more.points(o.T); if (D) { o.late = false; o.L = D.L; o.C = D.C; this._near(o); } }
      if (o.done || o.at === rt.rev) continue; o.at = rt.rev; const q = o.T.q, L = [], C = [], pad = 80; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const l of this.S.get((o.T.i + a) + '/' + (o.T.j + b))?.L || []) if (l[0] > q[0] - pad && l[0] < q[1] + pad && l[1] > q[2] - pad && l[1] < q[3] + pad) L.push(l);
      for (const c of o.C) if (!c.set && there(c[0], c[1], 40)) { c.set = true; C.push(c); } L.sort((a, b) => a[0] - b[0] || a[1] - b[1]); let left = o.C.length - (o.k += C.length); const N = this._lay(L, C, (X, Z) => { if (!(X >= q[0] && X < q[1] && Z >= q[2] && Z < q[3])) return false; const k = Math.round(X) + ',' + Math.round(Z); if (o.J.has(k)) return false; if (!there(X, Z, 110)) { left++; return false; } o.J.add(k); return true; });
      (o.laid ??= { H: [], M: [] }).H.push(...N.H); o.laid.M.push(...N.M); if (N.H.length || N.M.length) this.rev++; o.done = !left && !o.late; return;
    }
    this.n = 12;
  }
  _junction(g) {      // (one that has been set up from the square next to it stays as it is)
    const n = this.heads.length; super._junction(g); for (let i = this.heads.length - 1; i >= n; i--) { const h = this.heads[i]; if (this.heads.some((q, j) => j < n && Math.abs(q.X - h.X) < 4 && Math.abs(q.Z - h.Z) < 4 && Math.abs(wrap(q.psi - h.psi)) < 0.6)) this.heads.splice(i, 1); }
  }
  // the white of one mark as triangles in fixed positions, worked out once
  white(m) { if (!m.tri) { const o = this.city.rt, P = []; this._draw(m, (a, b, c, d) => { const up = (b[2] - a[2]) * (d[0] - a[0]) - (b[0] - a[0]) * (d[2] - a[2]) > 0, [p, q, r, s] = up ? [a, b, c, d] : [a, d, c, b]; for (const v of [p, q, r, p, r, s]) P.push(v[0] + o.ox, v[1], v[2] + o.oz); }); m.tri = P; } return m.tri; }
}

const MAX = 9000, FAR = 170;      // points of paint; metres
export class RoamLights extends Lights {
  constructor(parent, sig, rt, mats) {
    super(parent, sig, rt, mats); const g = this.pg = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX * 3), 3)); const n = new Float32Array(MAX * 3); for (let i = 1; i < n.length; i += 3) n[i] = 1; g.setAttribute('normal', new THREE.BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(MAX * 2), 2)); g.setDrawRange(0, 0);
    this.paint = new THREE.Mesh(g, mats.paintW); this.paint.frustumCulled = false; this.paint.receiveShadow = true; this.paint.renderOrder = 3; this.g.add(this.paint); this.pk = '';
  }
  dispose() { this.pg.dispose(); super.dispose(); }
  shift() { super.shift(); this.pk = ''; }
  update(dt, me) {
    const S = this.sig, rt = this.rt; if (S.rev !== this.rev) { this.rev = S.rev; this.key = this.pk = ''; if (!S.heads.length) { this.small.visible = this.big.visible = this.lamps.visible = false; this.on = []; } } super.update(dt, me);
    const k = Math.round(me.x / 30) + ',' + Math.round(me.z / 30) + ',' + rt.ox + ',' + rt.oz; if (k === this.pk) return; this.pk = k; const X = me.x + rt.ox, Z = me.z + rt.oz, L = [], P = this.pg.attributes.position; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const m of S.marks.get(key(X + i * 200, Z + j * 200)) || []) { const d = Math.hypot(m.X - X, m.Z - Z); if (d < FAR) L.push([d, m]); }
    L.sort((a, b) => a[0] - b[0]); let n = 0; for (const [, m] of L) { const T = S.white(m); if (n + T.length / 3 > MAX) break; for (let i = 0; i < T.length; i += 3, n++) P.setXYZ(n, T[i] - rt.ox, T[i + 1], T[i + 2] - rt.oz); } P.needsUpdate = true; this.pg.setDrawRange(0, n); this.paint.visible = n > 0;
  }
}
