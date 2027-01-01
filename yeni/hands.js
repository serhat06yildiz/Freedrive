// The driver's hands and arms. The glove is one surface with a skeleton (hands.bin, made by src/hand.py.txt), resting in the shape of a hand closed round the rim.
// A hand goes along with the wheel for as long as an arm can, then opens, reaches back and takes hold again while the other one keeps the wheel; the right one also
// works the gear lever and the handbrake. The arms follow from shoulder and wrist.
import * as THREE from 'three';

const PI = Math.PI, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t, ss = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
let DATA = null, asked = null;
export function loadHands() {
  return asked ??= fetch(new URL('./hands.bin?3', import.meta.url)).then((r) => { if (!r.ok) throw new Error('hands ' + r.status); return r.arrayBuffer(); }).then((b) => {
    const n = new DataView(b).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))); let o = 4 + n; const take = (T, k) => { o = (o + 3) & ~3; const a = new T(b, o, k); o += k * T.BYTES_PER_ELEMENT; return a; };
    const q = take(Uint16Array, h.v * 3), uv = take(Uint16Array, h.v * 2), N = take(Int8Array, h.v * 3), ao = take(Uint8Array, h.v), si = take(Uint8Array, h.v * 4), sw = take(Uint8Array, h.v * 4), ix = take(Uint16Array, h.f * 3), P = new Float32Array(h.v * 3), U = new Float32Array(h.v * 2), C = new Float32Array(h.v * 3);
    for (let i = 0; i < P.length; i++) P[i] = h.lo[i % 3] + (h.hi[i % 3] - h.lo[i % 3]) * q[i] / 65535; for (let i = 0; i < h.v; i++) { U[i * 2] = (P[i * 3 + 1] + 0.6 * P[i * 3]) / 0.042; U[i * 2 + 1] = (P[i * 3 + 2] + 0.8 * P[i * 3]) / 0.042; } void uv;      // the grain is laid on slantwise, in one piece: no seam anywhere
     for (let i = 0; i < h.v; i++) C.fill((ao[i] / 255) ** 1.15, i * 3, i * 3 + 3);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3, true)); g.setAttribute('uv', new THREE.BufferAttribute(U, 2)); g.setAttribute('color', new THREE.BufferAttribute(C, 3)); g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4, true)); g.setIndex(new THREE.BufferAttribute(ix, 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0.01, 0.02, -0.04), 0.2);
    // the stitches: little bars lying on the leather
    const sg = [], B = new THREE.BoxGeometry(0.00075, 0.0006, 0.0028).toNonIndexed(), m = new THREE.Matrix4(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), sp = [], sn = []; for (const t of h.stitch) { Y.set(t[3], t[4], t[5]); Z.set(t[6], t[7], t[8]); X.crossVectors(Y, Z).normalize(); Z.crossVectors(X, Y); m.makeBasis(X, Y, Z).setPosition(t[0] + t[3] * 0.0002, t[1] + t[4] * 0.0002, t[2] + t[5] * 0.0002); const e = B.clone().applyMatrix4(m); sp.push(...e.attributes.position.array); sn.push(...e.attributes.normal.array); e.dispose(); } void sg;
    const s = new THREE.BufferGeometry(); s.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3)); s.setAttribute('normal', new THREE.Float32BufferAttribute(sn, 3)); s.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(sp.length / 3 * 2), 2)); s.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(sp.length).fill(1), 3));
    return (DATA = { g, s, h });
  });
}
export const handsReady = () => DATA;

// a sleeve: cloth that bunches at the wrist and in the crook of the arm; from 0 to 1 along z
function sleeve(r0, r1, hem, seed) {
  const nu = 26, nv = 44, pos = [], uv = [], col = [], idx = []; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const v = j / nv, t = i / nu * 2 * PI, a = Math.sin(t * 2 + seed), b = Math.sin(t + seed * 2.3), w1 = 0.5 + 0.5 * Math.sin(t + seed + v * 5), w2 = 0.5 + 0.5 * Math.sin(t * 1 + seed * 1.7 + 2.6 - v * 7), k = (hem ? Math.exp(-(((v - 0.13) / 0.1) ** 2)) : 0) * 0.0026 + Math.exp(-(((v - (hem ? 0.97 : 0.04)) / 0.15) ** 2)) * 0.0045, f = Math.sin(v * 41 + a * 1.6 + b * 2.8 + seed) * w1 + Math.sin(v * 27 - b * 3.4 + a + seed * 3) * w2 * 0.8, r = lerp(r0, r1, v ** 0.8) + k * f * 0.55 + 0.0012 * Math.sin(v * 9 + b * 2 + seed) * w2 + (hem ? 0.0045 * Math.exp(-((v / 0.07) ** 2)) : 0) - (hem && v < 0.008 ? 0.004 : 0); pos.push(Math.cos(t) * r, Math.sin(t) * r * 0.93, v); uv.push(i / nu * 2 * PI * r1 / 0.05, v * 6); const q = (0.86 + 0.14 * clamp(f, -1, 1)) * (hem && v < 0.012 ? 0.5 : 1); col.push(q, q, q); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + nu + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.scale(1, 1, 0.26); g.computeVertexNormals(); { const n = g.attributes.normal; for (let j = 0; j <= nv; j++) { const a = j * (nu + 1), b = a + nu, x = n.getX(a) + n.getX(b), y = n.getY(a) + n.getY(b), z = n.getZ(a) + n.getZ(b), l = Math.hypot(x, y, z) || 1; n.setXYZ(a, x / l, y / l, z / l); n.setXYZ(b, x / l, y / l, z / l); } } g.scale(1, 1, 1 / 0.26).rotateX(PI); return g;
}
const OPEN = [[0.5, 0.95, 0.35], [0.48, 1.0, 0.35], [0.44, 0.98, 0.35], [0.4, 0.9, 0.35]], BALL = [[0.3, 0.16, 0.1], [0.24, 0.2, 0.12], [0.2, 0.24, 0.12], [0.16, 0.3, 0.12]];
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _e = new THREE.Vector3(), _d = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _m = new THREE.Matrix4(), _X = new THREE.Vector3(), _Y = new THREE.Vector3(), _Z = new THREE.Vector3(), UPZ = new THREE.Vector3(0, 0, 1), BACK = new THREE.Vector3(0, 0, -1), AY = new THREE.Vector3(0, 1, 0);

export class Hands {
  // o: { M: materials, eye, col: the steering column (a group; its z points away from the driver), R: radius of the rim, lever: has a gear lever to work }
  constructor(o) {
    Object.assign(this, o); const D = DATA; this.g = new THREE.Group(); this.L = []; this.t = 0; this.rate = 0; this.calm = 0; this.leverT = 0; this.bl = 0; this.bb = 0; const S = [sleeve(0.0345, 0.043, true, 1.3), sleeve(0.044, 0.057, false, 4.1)];
    for (const s of [1, -1]) {
      const bones = D.h.bones.map(([n, p]) => { const b = new THREE.Bone(); b.name = n; b.position.set(...p); return b; }); D.h.bones.forEach(([, p, k], i) => { if (k >= 0) { bones[k].add(bones[i]); const q = D.h.bones[k][1]; bones[i].position.set(p[0] - q[0], p[1] - q[1], p[2] - q[2]); } });
      const m = new THREE.SkinnedMesh(D.g, this.M.glove), h = new THREE.Group(), f = new THREE.Group(); m.add(bones[0]); m.updateMatrixWorld(true); m.bind(new THREE.Skeleton(bones), new THREE.Matrix4()); m.frustumCulled = false; const st = new THREE.Mesh(D.s, this.M.thread); f.add(m, st); f.scale.y = s; h.add(f); this.g.add(h);
      const arm = S.map((g) => { const e = new THREE.Mesh(g, this.M.sleeve); this.g.add(e); return e; }), el = new THREE.Mesh(new THREE.SphereGeometry(0.046, 20, 14), this.M.sleeve); el.geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(el.geometry.attributes.position.count * 3).fill(0.8), 3)); this.g.add(el); const home = s > 0 ? 0.4 : PI - 0.4;
      this.L.push({ s, h, m, bones, arm, el, home, g: home, w: home, mv: null, lift: 0, P: new THREE.Vector3(), Q: new THREE.Quaternion(), sh: new THREE.Vector3(this.eye.x + s * 0.2, this.eye.y - 0.27, this.eye.z - 0.12), wr: new THREE.Vector3(...D.h.wrist), fd: new THREE.Vector3(...D.h.arm) });
    }
    this.g.traverse((e) => { if (e.isMesh) { e.castShadow = false; e.receiveShadow = true; e.userData.noTod = true; } });
  }
  // where a hand is that holds the rim at the angle w
  _rim(H, w, lift, P, Q) {
    const c = this.col, R = this.R, r = R + 0.02 * lift; _v.set(Math.cos(w) * r, Math.sin(w) * r, -0.036 * lift); P.copy(_v).applyQuaternion(c.quaternion).add(c.position); Q.copy(c.quaternion).multiply(_q.setFromAxisAngle(UPZ, w));
    // the hand turns a little round the rim, to where its arm comes from
    _d.copy(H.sh); _d.y -= 0.16; _d.x += H.s * 0.1; _d.sub(P).applyQuaternion(_q2.copy(Q).invert()).normalize(); const a = Math.atan2(H.fd.x, -H.fd.z), b = Math.atan2(_d.x, -_d.z); Q.multiply(_q.setFromAxisAngle(AY, -clamp((b - a) * 0.6, -0.5, 0.42)));
  }
  _basis(Q, x, z) { _X.copy(x).normalize(); _Y.crossVectors(z, _X).normalize(); _Z.crossVectors(_X, _Y); Q.setFromRotationMatrix(_m.makeBasis(_X, _Y, _Z)); }
  // rot: how the wheel stands; knob, pull: places of the gear knob and of the handbrake's grip (and which way it points); shift: a gear goes in just now; brake: is the handbrake pulled
  update(dt, rot, knob, pull, pdir, shift, brake) {
    dt = Math.min(dt, 0.05); this.t += dt; const v = (rot - (this.rot ?? rot)) / Math.max(dt, 1e-3); this.rot = rot; this.rate += (v - this.rate) * Math.min(1, dt * 12); this.calm = Math.abs(this.rate) < 0.35 && Math.abs(rot) < 0.5 ? this.calm + dt : 0; const [A, B] = this.L;
    if (shift && this.lever) this.leverT = 0.3; else this.leverT -= dt; const gl = brake ? 0 : this.leverT > 0 ? 1 : 0, gb = brake ? 1 : 0; this.bl += clamp(gl - this.bl, -dt / 0.24, dt / 0.13); this.bb += clamp(gb - this.bb, -dt / 0.28, dt / 0.14); const away = Math.max(this.bl, this.bb);
    for (const H of this.L) {
      const o = H === A ? B : A, top = H.s > 0 ? 1 : -1, hi = 0.92, lo = -0.72, off = H === B && away > 0.02;
      if (off) { H.g = H.home - rot; H.w = H.home; H.mv = null; H.lift = 0; } else if (H.mv) {
        const m = H.mv; m.t += dt / m.T; const e = ss(m.t); H.w = lerp(m.a, m.b, e); H.lift = Math.sin(Math.min(1, m.t) * PI) * m.k; if (m.t >= 1) { H.mv = null; H.lift = 0; H.g = H.w - rot; } } else {
        let rel = (H.g + rot - H.home) * top; const held = !o.mv && !(o === B && away > 0.02); if ((rel > hi || rel < lo) && held && Math.abs(this.rate) > 0.15) { const b = rel > hi ? lo * 0.6 : hi * 0.55; H.mv = { t: 0, T: clamp(0.3 - Math.abs(this.rate) * 0.02, 0.17, 0.3), a: H.g + rot, b: H.home + top * b, k: 1 }; } else if (rel > hi || rel < lo) { rel = clamp(rel, lo, hi); H.g = H.home + rel * top - rot; } else if (this.calm > 0.45 && Math.abs(rel) > 0.16 && held) H.mv = { t: 0, T: 0.42, a: H.g + rot, b: H.home, k: 0.55 }; if (!H.mv) H.w = H.g + rot; }
      const P = H.P, Q = H.Q; this._rim(H, H.w, H.lift, P, Q); let ball = 0, open = H.lift;
      if (off) { const e = ss(away), k = this.bb >= this.bl ? 1 : 0; if (k) { _v.copy(pull); _v.y += 0.001; const Y = _Y.copy(pdir).negate(); _X.set(0.1, 1, 0).addScaledVector(Y, -Y.y).normalize(); _Z.crossVectors(_X, Y).normalize(); _X.crossVectors(Y, _Z); _q2.setFromRotationMatrix(_m.makeBasis(_X, Y, _Z)); } else { this._basis(_q2, _w.set(0.12, 1, 0.22), _e.set(-0.22, -0.2, 1)); _v.copy(knob); _v.y -= 0.002; ball = e; } const a = Math.sin(e * PI); P.lerp(_v, e); P.y += a * 0.035; P.z -= a * 0.03; Q.slerp(_q2, e); open = Math.max(open, a * 0.75); }
      H.h.position.copy(P); H.h.quaternion.copy(Q);
      // fingers: never quite still, and they close harder when there is work to do
      const b = H.bones, n = this.t, sq = clamp(Math.abs(this.rate) * 0.012, 0, 0.035) - (off ? 0 : 0.0); for (let f = 0; f < 4; f++) for (let k = 0; k < 3; k++) { const i = 1 + f * 3 + k, idle = (Math.sin(n * (0.7 + f * 0.13) + f * 2.1 + H.s) + Math.sin(n * 1.9 + f * 4.7)) * 0.012 * (k ? 1 : 0.5); b[i].rotation.y = OPEN[f][k] * open + BALL[f][k] * ball * (1 - open) + idle * (1 - open) - (k ? sq : 0); if (!k) b[i].rotation.x = open * [-0.09, -0.02, 0.05, 0.12][f]; }
      b[13].rotation.set(-0.34 * open + 0.1 * ball, 0, 0.22 * open + 0.16 * ball); b[14].rotation.x = -0.12 * open + 0.01 * Math.sin(n * 0.9 + H.s * 2); b[15].rotation.x = -0.1 * open;
      // the arm
      _w.copy(H.wr); _w.y *= H.s; _w.applyQuaternion(Q).add(P); _e.copy(H.fd); _e.y *= H.s; _e.applyQuaternion(Q); const u = 0.3, l = 0.262; _d.copy(_w).addScaledVector(_e, 0.012).sub(H.sh); let D = _d.length(); const Dm = (u + l) * 0.985, sh = _X.copy(H.sh); if (D > Dm) { sh.addScaledVector(_d, (D - Dm) / D); D = Dm; } _d.normalize(); const a = (u * u - l * l + D * D) / (2 * D), q = Math.sqrt(Math.max(0, u * u - a * a)), pole = _Y.set(H.s * 0.62, -0.78, -0.12); pole.addScaledVector(_d, -pole.dot(_d)).normalize(); const el = _Z.copy(sh).addScaledVector(_d, a).addScaledVector(pole, q);
      H.el.position.copy(el); const st = _v.copy(_w).addScaledVector(_e, 0.021), tube = (o2, p, to) => { o2.position.copy(p); const dd = _d.copy(to).sub(p), L = dd.length(); o2.scale.z = L; o2.quaternion.setFromUnitVectors(BACK, dd.multiplyScalar(1 / L)); }; tube(H.arm[0], st, el); tube(H.arm[1], el, sh);
    }
  }
}
