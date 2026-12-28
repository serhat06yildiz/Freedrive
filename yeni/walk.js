// Out of the car: a person on foot, a camera over the shoulder, what the thumbs do, and the sound of steps.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SEA } from './scenic.js';
const ss = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, turn = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;

const ME = { fem: false, h: 1.77, w: 1, skin: 0xd6a882, hair: 0x1d1511, top: 0x3a5f78, bot: 0x2a2d36, scarf: 0, skirt: false, cap: false, shoe: 0xb9b5ab, sleeve: true, gait: 1 };

export class Walk {
  // o: canyon, sim, carY(), say(text, cls), audio()
  constructor(o) { Object.assign(this, o); this.on = false; this.x = this.z = this.y = 0; this.yaw = this.face = 0; this.pitch = -0.08; this.jx = this.jy = 0; this.v = 0; this.ph = 0; this.id = -1; this.look = new Set(); this.lean = 0; }
  // may one get out here? Only once the car stands clear of the lanes
  can() {
    const s = this.sim, c = this.canyon; if (s.speed > 0.6) return false; if (c.route && c.off) return true; const L = c.locate(s.x, s.z), l = c.layout(L.s); if (c.route && c.route.inTunnel(L.s, 5)) return false;
    if (c.route && c.route.ring) return Math.abs(L.d) > (L.d >= 0 ? l.eL : l.eR) - 2.2;
    const lane = l.stone > 0.5 ? l.mh + 3.4 : l.mh + 7 - 3.4 * l.nar + 3.5 * ((l.l3 || 0) + (l.l4 || 0)); return l.p < 0.2 && Math.abs(L.d) > lane - 0.25;
  }
  // how high one stands at a point, and whether one can: { y, stop }
  floor(x, z, o = {}) {
    const c = this.canyon, r = c.route, L = c.locate(x, z), l = c.layout(L.s), sg = L.d >= 0 ? 1 : -1, w = sg > 0 ? l.rL : l.rR, a = Math.abs(L.d), ry = c.yAt(L.s); o.L = L; o.w = w; o.a = a; o.sg = sg; o.stop = false; o.soft = false;
    const q = r && r.view(L.s), bay = q && q.side === sg ? q : null; o.bay = bay && Math.abs(L.s - bay.s) < 33 ? bay : null;
    if (r && r.ring) { o.y = r.height(c, x, z) + 0.02; o.soft = a > (sg > 0 ? l.eL : l.eR); o.stop = a > w - 0.35; o.bay = null; return o; }
    const T = r && r.city; if (T) { if (T.hit(x, z, 0.32)) o.stop = true; const on = c._on(L) && Math.abs(ry - this.y) < 3.2 && a < (sg > 0 ? l.eL : l.eR); if (!on) { const st = T.street(x, z, this.y || null); if (st) { o.y = st.y; o.soft = false; return o; } if (!c._on(L) || (a < w && !c.route.soft(L.s))) void 0; if (a >= w || !c._on(L)) { o.y = r.ground(x, z) + 0.02; o.soft = true; return o; } } }
    if (a < w - 0.1 || !r) { o.y = ry + (bay && a > w - 2.9 && w - (sg > 0 ? l.eL : l.eR) > 3 ? 0.1 : 0.03); if (!r && a > w - 0.55) o.stop = true; return o; }
    const g = r.ground(x, z), sea = r.hit.sea, lake = r.o[5]; o.y = ry - 0.05 + (g - ry + 0.05) * ss(w - 0.1, w + 2.4, a); o.soft = a > w + 1; if (o.y < SEA + 0.3 || sea > 0.75 || lake > 0.45) o.stop = true; return o;
  }
  enter() {
    const s = this.sim, c = this.canyon, L = c.locate(s.x, s.z), side = L.d >= 0 ? 1 : -1, sn = Math.sin(s.psi), cs = Math.cos(s.psi); let ok = false;
    for (const k of [side, -side]) { this.x = s.x + cs * k * 1.45 + sn * 0.25; this.z = s.z - sn * k * 1.45 + cs * 0.25; const f = this.floor(this.x, this.z); if (!f.stop && f.a < f.w - 0.3) { this.y = f.y; ok = true; break; } } if (!ok) this.y = this.floor(this.x, this.z).y;
    const p = c.at(L.s, 0), th = p[3]; this.yaw = th + side * 0.35; this.dd = this.up = undefined; this.face = this.yaw; this.pitch = -0.06; this.on = true; this.v = 0; this.jx = this.jy = 0; this.look.clear(); this.first = true; this.id = c.crowd.add(11, ME); this.wear(); this.pose(); this.snd('door');
  }
  // sunglasses, worn on the head of whoever stepped out
  wear() {
    if (!this.gl) { const L = [], m = new THREE.MeshStandardMaterial({ color: 0x0b0c0f, roughness: 0.18, metalness: 0.4 }); for (const e of [-1, 1]) { let g = new THREE.SphereGeometry(0.0255, 10, 7); g.scale(1.1, 0.86, 0.3); g.rotateY(e * 0.3); g.translate(e * 0.037, 0.111, 0.1); L.push(g); g = new THREE.BoxGeometry(0.005, 0.007, 0.1); g.translate(e * 0.097, 0.117, 0.05); L.push(g); g = new THREE.BoxGeometry(0.042, 0.007, 0.006); g.rotateY(e * 0.75); g.translate(e * 0.08, 0.118, 0.088); L.push(g); } { const g = new THREE.BoxGeometry(0.024, 0.006, 0.006); g.translate(0, 0.116, 0.108); L.push(g); } this.gl = new THREE.Mesh(mergeGeometries(L), m); this.gl.matrixAutoUpdate = false; this.gl.frustumCulled = false; }
    this.canyon.crowd.P.head.parent.add(this.gl);
  }
  leave() { if (!this.on) return; this.on = false; this.gl?.removeFromParent(); if (this.id >= 0) this.canyon.crowd.remove(this.id); this.id = -1; this.canyon.crowd.commit(); this.snd('door'); }
  pose(hide) { if (this.id < 0) return; const w = this.canyon.crowd; hide ? w.hide(this.id) : w.pose(this.id, this.x, this.y, this.z, this.face, this.ph, Math.min(1.15, this.v / 1.5)); w.commit(); if (this.gl) { this.gl.visible = !hide; if (!hide) { w.P.head.getMatrixAt(this.id, this.gl.matrix); this.gl.matrixWorldNeedsUpdate = true; } } }
  arm(up) { const L = this.canyon.crowd.look[this.id]; if (L) L.arm = up ? [1.42, 0] : null; }
  carDist() { return Math.hypot(this.x - this.sim.x, this.z - this.sim.z); }
  step(dt, keys, view) {
    let jx = this.jx, jy = this.jy; if (keys.has('left')) jx -= 1; if (keys.has('right')) jx += 1; if (keys.has('gas')) jy += 1; if (keys.has('brake')) jy -= 1; if (view) jx = jy = 0;
    const m = Math.min(1, Math.hypot(jx, jy)), want = m < 0.12 ? 0 : m < 0.8 ? 0.6 + 1.1 * m : 1.5 + (m - 0.8) * 9.5; this.v += (want - this.v) * Math.min(1, dt * 7);
    if (m > 0.12) { const dir = this.yaw - Math.atan2(jx, jy); this.face = turn(this.face, dir, Math.min(1, dt * 9)); this.dir = this.dir === undefined ? dir : turn(this.dir, dir, Math.min(1, dt * 12)); }
    if (this.v > 0.05) {
      const F = this._f ??= {}, G = this._g ??= {}; this.floor(this.x, this.z, F); const st = this.v * dt, d = this.dir ?? this.face; let nx = this.x + Math.sin(d) * st, nz = this.z + Math.cos(d) * st;
      // solid things: benches, the stall, parked cars, one's own car
      const push = (ox, oz, r) => { const ax = nx - ox, az = nz - oz, q = Math.hypot(ax, az); if (q < r && q > 1e-4) { nx = ox + ax / q * r; nz = oz + az / q * r; } };
      for (const g of this.canyon.chunks.values()) for (const o of g.userData.statics || []) if (Math.abs(o.x - nx) < 4 && Math.abs(o.z - nz) < 4) push(o.x, o.z, o.r + 0.28);
      const s = this.sim, sn = Math.sin(s.psi), cs = Math.cos(s.psi); for (const o of [-1.35, 0, 1.35]) push(s.x + sn * o, s.z + cs * o, 1.18);
      const ok = (x, z) => { this.floor(x, z, G); if (F.bay && G.bay && (F.a < F.w + 0.1) !== (G.a < G.w + 0.1)) return false; if (F.bay && G.bay && G.a > G.w - 0.33 && G.a < G.w + 0.6) return false; if (G.stop && !F.stop) return false; const dy = G.y - this.y, h = Math.hypot(x - this.x, z - this.z); return dy < 0.16 + h * 1.15 && dy > -0.3 - h * 1.7; };
      if (Math.hypot(nx - s.x, nz - s.z) > 160 && Math.hypot(nx - s.x, nz - s.z) > this.carDist()) { nx = this.x; nz = this.z; if (!this.far) { this.far = 1; this.say('You cannot go further from the car'); } } else if (this.carDist() < 150) this.far = 0;
      if (ok(nx, nz)) { this.x = nx; this.z = nz; } else if (ok(nx, this.z)) { this.x = nx; } else if (ok(this.x, nz)) { this.z = nz; } else this.v *= 0.6;
      const p0 = Math.floor(this.ph / Math.PI + 0.5); this.ph += dt * this.v * (this.v > 2 ? 4.3 : 5.2); if (Math.floor(this.ph / Math.PI + 0.5) !== p0) this.snd(G.soft ? 'grass' : 'step');
    } else { this.dir = undefined; this.ph += (Math.round(this.ph / Math.PI) * Math.PI - this.ph) * Math.min(1, dt * 8); }
    this.floor(this.x, this.z, this._f ??= {}); this.y += (this._f.y - this.y) * Math.min(1, dt * 14); this.pose(view);
  }
  drag(dx, dy, k = 1) { this.yaw -= dx * 0.0052 * k; this.pitch = Math.max(-1.1, Math.min(1.1, this.pitch - dy * 0.0042 * k)); }
  dirv(o, yaw = this.yaw, p = this.pitch) { const c = Math.cos(p); return o.set(Math.sin(yaw) * c, Math.sin(p), Math.cos(yaw) * c); }
  // over the shoulder. While walking the camera swings round behind by itself, slowly
  cam(dt, camera, look) {
    if (this.v > 0.6 && !this.look.size && this.dir !== undefined) { const off = Math.atan2(Math.sin(this.dir - this.yaw), Math.cos(this.dir - this.yaw)); if (Math.abs(off) < 2.2) this.yaw += off * Math.min(1, dt * 0.9); }
    const D = this._d ??= new THREE.Vector3(), P = this._p ??= new THREE.Vector3(); this.dirv(D, this.yaw, this.pitch * 0.75 - 0.08); const sh = camera.aspect < 1 ? 0.5 : 1, rx = -Math.cos(this.yaw) * sh, rz = Math.sin(this.yaw) * sh, S = this.sim, sn = Math.sin(S.psi), cs = Math.cos(S.psi), top = this.carY() + 1.55; let d = 3.5, over = false;
    // one's own car must not stand in the way: come closer, or look over its roof
    for (let q = 0.3; q <= 3.5; q += 0.2) { const ax = this.x + rx * 0.45 - D.x * q - S.x, az = this.z + rz * 0.45 - D.z * q - S.z; if (Math.abs(ax * cs - az * sn) < 1.12 && Math.abs(ax * sn + az * cs) < 2.5 && this.y + 1.55 - D.y * q < top) { if (q > 1.7) d = q - 0.2; else over = true; break; } }
    this.up = (this.up ?? 0) + ((over ? 1 : 0) - (this.up ?? 0)) * (this.first ? 1 : Math.min(1, dt * 5)); this.dd = (this.dd ?? d) + (d - (this.dd ?? d)) * (this.first ? 1 : Math.min(1, dt * 7)); d = this.dd;
    look.set(this.x + rx * 0.45 + D.x * 6, this.y + 1.5 + D.y * 6, this.z + rz * 0.45 + D.z * 6);
    P.set(this.x + rx * 0.45 - D.x * d, this.y + 1.55 - D.y * d, this.z + rz * 0.45 - D.z * d); P.y = Math.max(P.y, this.floor(P.x, P.z, this._c ??= {}).y + 0.45); if (this.up > 0.01) { P.y = Math.max(P.y, P.y + (this.carY() + 2.75 - P.y) * this.up); look.y -= 0.9 * this.up; } camera.position.copy(P); this.first = false;
  }
  // through the viewfinder: the eye itself, or the arm stretched out towards one's own face
  eye(camera, look, selfie) {
    const D = this._d ??= new THREE.Vector3(); this.dirv(D); if (!selfie) { camera.position.set(this.x + D.x * 0.12, this.y + 1.6, this.z + D.z * 0.12); look.copy(camera.position).addScaledVector(D, 10); return; }
    this.face = this.yaw; const c = Math.cos(this.pitch * 0.6), k = 0.95; camera.position.set(this.x + Math.sin(this.yaw + 0.28) * k * c, this.y + 1.62 + Math.sin(this.pitch * 0.6 + 0.1) * k, this.z + Math.cos(this.yaw + 0.28) * k * c); look.set(this.x - Math.cos(this.yaw) * -0.3, this.y + 1.5, this.z + Math.sin(this.yaw) * -0.3);
  }
  shift(dx, dz) { this.x -= dx; this.z -= dz; }
  snd(kind) {
    const A = this.audio(); if (!A || A.off) return; const c = A.ctx, t = c.currentTime; if (!this.nb) { this.nb = c.createBuffer(1, c.sampleRate * 0.5, c.sampleRate); const d = this.nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
    const hit = (at, f, q, g, dec, type = 'bandpass') => { const s = c.createBufferSource(), b = c.createBiquadFilter(), a = c.createGain(); s.buffer = this.nb; b.type = type; b.frequency.value = f; b.Q.value = q; a.gain.setValueAtTime(0, t + at); a.gain.linearRampToValueAtTime(g, t + at + 0.004); a.gain.exponentialRampToValueAtTime(0.0005, t + at + dec); s.connect(b); b.connect(a); a.connect(A.master); s.start(t + at, Math.random() * 0.2, dec + 0.05); };
    if (kind === 'step') { hit(0, 210 + Math.random() * 60, 1.4, 0.16, 0.09); hit(0.012, 2100 + Math.random() * 700, 0.8, 0.035, 0.05); } else if (kind === 'grass') { hit(0, 900 + Math.random() * 300, 0.6, 0.05, 0.16); hit(0.03, 3600, 0.5, 0.025, 0.14); }
    else if (kind === 'door') { hit(0, 130, 1.2, 0.7, 0.16); hit(0.005, 900, 1, 0.16, 0.05); hit(0.07, 300, 2, 0.12, 0.1); } else if (kind === 'shutter') { hit(0, 3800, 1, 0.22, 0.03); hit(0.075, 2600, 1, 0.2, 0.04); } else if (kind === 'tea') { for (const a of [0, 0.16, 0.3]) hit(a, 5200, 14, 0.5, 0.18); }
  }
}
