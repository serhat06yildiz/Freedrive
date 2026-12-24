// Small signs of life around the canyon road: flocks of birds wheeling over the valley by day, and sheep grazing on
// open ground (plains, steppe, maki) with a shepherd standing by.
import * as THREE from 'three';
import { detail } from './look.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const hsh = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

export class Birds {
  constructor(scene, n = 36) {
    // a bird: two thin triangles (wings) meeting at the body
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.18, -0.55, 0.05, -0.05, 0, 0, -0.18, 0, 0, 0.18, 0, 0, -0.18, 0.55, 0.05, -0.05], 3));
    g.computeVertexNormals();
    this.mesh = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ color: 0x1d1d22, side: THREE.DoubleSide, fog: true }), n);
    this.mesh.frustumCulled = false; this.mesh.userData.noTod = true;
    scene.add(this.mesh);
    this.n = n; this.t = 0; this.flocks = [0, 1, 2].map((i) => ({ c: new THREE.Vector3(1e9, 0, 0), r: 18 + i * 7, h: 0, sp: 0.25 + i * 0.07, ph: i * 2.1 }));
    this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); this.v = new THREE.Vector3(); this.s = new THREE.Vector3();
  }
  update(dt, cam, groundY, visible) {
    this.mesh.visible = visible;
    if (!visible) return;
    this.t += dt;
    const per = Math.ceil(this.n / this.flocks.length);
    this.flocks.forEach((f, fi) => {
      // keep each flock somewhere ahead/around the camera, 60..220 m out, high over the ground
      if (f.c.distanceTo(cam.position) > 320 || f.c.x > 1e8) {
        const a = Math.random() * Math.PI * 2, r = 60 + Math.random() * 160;
        f.c.set(cam.position.x + Math.cos(a) * r, 0, cam.position.z + Math.sin(a) * r); f.h = 25 + Math.random() * 35;
      }
      f.c.y = groundY + f.h;
      for (let i = 0; i < per; i++) {
        const k = fi * per + i; if (k >= this.n) break;
        const ph = this.t * f.sp + f.ph + i * 0.21, rr = f.r + Math.sin(i * 1.7) * 6;
        const x = f.c.x + Math.cos(ph) * rr, z = f.c.z + Math.sin(ph) * rr, y = f.c.y + Math.sin(i * 2.3 + this.t * 0.7) * 3;
        const flap = Math.sin(this.t * (9 + (i % 3)) + i) * 0.5 + 0.5;
        this.e.set(0, -ph, 0); this.q.setFromEuler(this.e);
        this.s.set(1.1, 0.3 + flap * 1.6, 1.1);
        this.m.compose(this.v.set(x, y, z), this.q, this.s);
        this.mesh.setMatrixAt(k, this.m);
      }
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

// a grazing herd: merged static geometry (wool, faces, legs) placed on the terrain by casting down onto it
export function sheepHerd(cy, grp, s0, s1, ground) {
  const sc = (s0 + s1) / 2, z = cy.zoneAt ? cy.zoneAt(sc) : null;
  if (!z || !z.open || hsh(Math.floor(sc / 100) * 3.3 + 17) > 0.22) return;
  const side = hsh(sc) < 0.5 ? 1 : -1, ly = cy.layout(sc), rail = side > 0 ? ly.rL : ly.rR;
  const ray = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0), o = new THREE.Vector3();
  const parts = [], white = [0.92, 0.9, 0.84], dark = [0.16, 0.14, 0.13];
  const colour = (g, c) => { g = g.index ? g.toNonIndexed() : g; const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set(c, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); return g; };
  const n = 10 + Math.floor(hsh(sc + 1) * 14), cs = sc + (hsh(sc + 2) - 0.5) * 50, cd = side * (rail + 18 + hsh(sc + 3) * 25);
  let placed = 0, cx = 0, cz = 0, cyy = 0;
  for (let i = 0; i < n; i++) {
    const ss = cs + (hsh(i * 7.1 + sc) - 0.5) * 30, dd = cd + side * (hsh(i * 3.7 + sc) - 0.5) * 18;
    const p = cy.at(ss, dd); o.set(p[0], p[1] + 200, p[2]); ray.set(o, down);
    const hit = ray.intersectObjects(ground, false)[0]; if (!hit || hit.face.normal.y < 0.85) continue;
    const yaw = hsh(i * 9.3 + sc) * Math.PI * 2, b = new THREE.Matrix4().compose(hit.point, new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)), new THREE.Vector3(1, 1, 1));
    const body = new THREE.IcosahedronGeometry(0.5, 1); body.scale(0.85, 0.7, 1.25); body.translate(0, 0.72, 0); parts.push(colour(body, white).applyMatrix4(b));
    const head = new THREE.BoxGeometry(0.22, 0.24, 0.34); const grazing = hsh(i + sc) < 0.6; head.translate(0, grazing ? 0.42 : 0.85, grazing ? 0.62 : 0.66); parts.push(colour(head, dark).applyMatrix4(b));
    for (const [lx, lz] of [[-0.2, 0.35], [0.2, 0.35], [-0.2, -0.35], [0.2, -0.35]]) { const l = new THREE.BoxGeometry(0.08, 0.45, 0.08); l.translate(lx, 0.22, lz); parts.push(colour(l, dark).applyMatrix4(b)); }
    placed++; cx += hit.point.x; cz += hit.point.z; cyy = hit.point.y;
  }
  if (!placed) return;
  const mesh = new THREE.Mesh(mergeGeometries(parts), cy.mats.veg); mesh.castShadow = true; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false;
  grp.add(mesh);
}

// ---------------------------------------------------------------- people
// Everybody on foot is drawn by one set of instanced body parts (pelvis, torso, neck, head, hair / headscarf / cap,
// upper and lower arms, hands, thighs, shins, shoes, skirt): 15 draw calls for the whole crowd. Each person is a
// slot with a look (height, build, skin, clothes) and a pose set every frame (position, heading, walk phase).
const SKIN = [0xe0b490, 0xd2a07a, 0xc08a64, 0xa8744f, 0xe8c4a4, 0x8d5e3f];
const HAIR = [0x1b1410, 0x2a1d14, 0x3b2a1e, 0x6b5a4a, 0x14100e, 0x24180f];
const TOPS = [0x2f4f7f, 0x7a2a2a, 0x2e5d3a, 0xd8d2c4, 0x3a3a3e, 0x8a6a3a, 0x5b3d6b, 0xb05a2a, 0x1f3550, 0xe0d0a0, 0x6d7f86, 0xa03550];
const BOTTOMS = [0x24283a, 0x3d3a34, 0x1c1c20, 0x4a4f5a, 0x5a4a36, 0x2b3340];
const SCARF = [0x7d2e46, 0x3a4f7a, 0xb88a5a, 0x4f6b4a, 0x8a8a90, 0x5b2e5e, 0xc0a080];
export class Crowd {
  constructor(scene, cap = 160) {
    this.cap = cap; this.free = []; for (let i = cap - 1; i >= 0; i--) this.free.push(i);
    this.sortFree = () => this.free.sort((a, b) => b - a);
    this.look = new Array(cap).fill(null);
    const lam = (side) => new THREE.MeshLambertMaterial({ color: 0xffffff, side: side || THREE.FrontSide });
    const mk = (geo, n = 1, side) => { const m = new THREE.InstancedMesh(geo, lam(side), cap * n); m.frustumCulled = false; m.castShadow = true; m.receiveShadow = true; scene.add(m); m.userData.noTod = true; m.material.userData.noTod = true; return m; };
    const hang = (rt, rb, h, seg = 10) => { const g = new THREE.CylinderGeometry(rt, rb, h, seg); g.translate(0, -h / 2, 0); return g; };   // hangs from its joint
    this.P = {
      pelvis: mk(new THREE.BoxGeometry(0.32, 0.16, 0.2)),
      torso: mk((() => { const g = new THREE.CylinderGeometry(0.19, 0.155, 0.5, 12); g.scale(1, 1, 0.62); g.translate(0, 0.25, 0); return g; })()),
      neck: mk((() => { const g = new THREE.CylinderGeometry(0.05, 0.055, 0.1, 8); g.translate(0, 0.05, 0); return g; })()),
      head: mk((() => {   // a plain face: brows, eyes, nose, mouth, ears, in shades of the skin's own colour
        const L = [], put = (g, r, gr, b) => { const n = g.attributes.position.count, c = new Float32Array(n * 3); for (let i = 0; i < n; i++) { c[i * 3] = r; c[i * 3 + 1] = gr; c[i * 3 + 2] = b; } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.deleteAttribute('uv'); L.push(g.index ? g.toNonIndexed() : g); };
        { const g = new THREE.SphereGeometry(0.105, 14, 10); g.scale(0.92, 1.12, 1); g.translate(0, 0.1, 0); put(g, 1, 1, 1); }
        for (const e of [-1, 1]) { let g = new THREE.SphereGeometry(0.0085, 6, 4); g.scale(1.5, 1, 0.6); g.translate(e * 0.036, 0.108, 0.0965); put(g, 0.05, 0.05, 0.06); g = new THREE.BoxGeometry(0.034, 0.006, 0.01); g.rotateZ(-e * 0.1); g.rotateY(e * 0.36); g.translate(e * 0.037, 0.13, 0.093); put(g, 0.12, 0.09, 0.08); g = new THREE.SphereGeometry(0.022, 6, 5); g.scale(0.45, 1, 0.8); g.translate(e * 0.097, 0.1, 0); put(g, 0.92, 0.84, 0.8); }
        { const g = new THREE.ConeGeometry(0.014, 0.042, 5); g.rotateX(-0.25); g.translate(0, 0.091, 0.105); put(g, 0.96, 0.9, 0.87); }
        { const g = new THREE.TorusGeometry(0.03, 0.0042, 4, 8, 1.7); g.rotateZ(-Math.PI / 2 - 0.85); g.translate(0, 0.077, 0.0925); put(g, 0.62, 0.3, 0.28); }
        return mergeGeometries(L);
      })()),
      hair: mk((() => { const g = new THREE.SphereGeometry(0.114, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.53); g.scale(0.96, 1.12, 1.03); g.rotateX(-0.5); g.translate(0, 0.108, -0.008); return g; })()),
      scarf: mk((() => { const g = new THREE.SphereGeometry(0.125, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.8); g.scale(0.98, 1.12, 1.04); g.rotateX(0.2); g.translate(0, 0.095, -0.012); return g; })()),
      cap: mk((() => { const g = new THREE.CylinderGeometry(0.105, 0.11, 0.06, 14); g.scale(1, 1, 1.08); g.translate(0, 0.19, 0); const v = new THREE.BoxGeometry(0.16, 0.012, 0.09); v.translate(0, 0.17, 0.1); return mergeGeometries([g.toNonIndexed(), v.toNonIndexed()]); })()),
      skirt: mk((() => { const g = new THREE.CylinderGeometry(0.17, 0.27, 0.6, 14, 1, true); g.translate(0, -0.3, 0); return g; })(), 1, THREE.DoubleSide),
      uarm: mk(hang(0.048, 0.042, 0.3), 2), farm: mk(hang(0.04, 0.034, 0.27), 2), hand: mk((() => { const g = new THREE.SphereGeometry(0.042, 8, 6); g.translate(0, -0.03, 0); return g; })(), 2),
      thigh: mk(hang(0.078, 0.062, 0.43), 2), shin: mk(hang(0.058, 0.045, 0.42), 2),
      shoe: mk((() => { const g = new THREE.BoxGeometry(0.1, 0.07, 0.26); g.translate(0, -0.035, 0.05); return g; })(), 2),
    };
    this.P.head.material.vertexColors = true; this.zero = new THREE.Matrix4().makeScale(0, 0, 0); this.c = new THREE.Color();
    this.A = new THREE.Matrix4(); this.B = new THREE.Matrix4(); this.C = new THREE.Matrix4(); this.T = new THREE.Matrix4(); this.R = new THREE.Matrix4();
    for (const p of Object.values(this.P)) { for (let i = 0; i < p.count; i++) { p.setMatrixAt(i, this.zero); p.setColorAt(i, this.c.set(0xffffff)); } p.count = 0; }
  }
  add(seed, own) {
    if (!this.free.length) return -1;
    const i = this.free.pop(), h = (k) => hsh(seed * 1.37 + k * 17.3);
    const fem = h(1) < 0.48, old = h(14) < 0.18;
    const L = {
      fem, h: (fem ? 1.58 : 1.7) + h(2) * 0.16 - (old ? 0.04 : 0), w: 0.9 + h(3) * 0.25, skin: SKIN[Math.floor(h(4) * SKIN.length)],
      hair: old ? 0x9a9590 : HAIR[Math.floor(h(5) * HAIR.length)], top: TOPS[Math.floor(h(6) * TOPS.length)], bot: BOTTOMS[Math.floor(h(7) * BOTTOMS.length)],
      scarf: fem && h(8) < 0.38 ? SCARF[Math.floor(h(9) * SCARF.length)] : 0, skirt: fem && h(10) < 0.45, cap: !fem && (old ? h(11) < 0.6 : h(11) < 0.12),
      shoe: h(12) < 0.5 ? 0x1a1a1c : 0x4a3424, sleeve: h(13) < 0.55, gait: old ? 0.6 : 1,
    };
    Object.assign(L, own); this.look[i] = L;
    const set = (part, col, n = 1) => { for (let q = 0; q < n; q++) this.P[part].setColorAt(i * n + q, this.c.set(col)); this.P[part].instanceColor.needsUpdate = true; };
    set('pelvis', L.skirt ? L.top : L.bot); set('torso', L.top); set('neck', L.scarf || L.skin); set('head', L.skin); set('hair', L.hair); set('scarf', L.scarf || 0x777777); set('cap', 0x3a3530); set('skirt', L.bot);
    set('uarm', L.top, 2); set('farm', L.sleeve ? L.top : L.skin, 2); set('hand', L.skin, 2); set('thigh', L.bot, 2); set('shin', L.bot, 2); set('shoe', L.shoe, 2);
    return i;
  }
  remove(i) { if (i < 0 || !this.look[i]) return; this.look[i] = null; this.hide(i); this.free.push(i); this.sortFree(); }
  hide(i) {
    for (const [k, p] of Object.entries(this.P)) { const n = p.instanceMatrix.count / this.cap; for (let q = 0; q < n; q++) p.setMatrixAt(i * n + q, this.zero); }
    this.dirty = true;
  }
  // pose one person: feet at (x, y, z), facing yaw (0 = +z), walk phase ph (radians), stride 0..1 (0 = standing)
  pose(i, x, y, z, yaw, ph, stride) {
    const L = this.look[i]; if (!L) return;
    const P = this.P, sc = L.h / 1.72, w = L.w, st = stride * L.gait;
    const A = this.A, B = this.B, C = this.C, T = this.T, R = this.R;
    const put = (part, idx, M) => P[part].setMatrixAt(idx, M);
    const S = (sx, sy, sz) => T.makeScale(sx, sy, sz);
    const sw = Math.sin(ph) * 0.4 * st, bob = Math.abs(Math.cos(ph)) * 0.03 * st, hipY = 0.92 * sc + bob - 0.01 * st;
    // hips (turn a little with the stride), torso leaning forward slightly, head
    A.makeRotationY(yaw).setPosition(x, y, z).multiply(R.makeTranslation(0, hipY, 0)).multiply(R.makeRotationY(sw * 0.12));
    const hip = A.clone();
    put('pelvis', i, B.copy(hip).multiply(S(w, sc, 1)));
    put('skirt', i, L.skirt ? B.copy(hip).multiply(R.makeTranslation(0, 0.1 * sc, 0)).multiply(S(w, sc, 0.85 * w)) : this.zero);
    const tor = B.copy(hip).multiply(R.makeTranslation(0, 0.06 * sc, 0)).multiply(R.makeRotationX(0.05 * st + (L.gait < 1 ? 0.1 : 0))).multiply(R.makeRotationY(-sw * 0.28)).clone();
    put('torso', i, C.copy(tor).multiply(S(w, sc, w)));
    const nk = C.copy(tor).multiply(R.makeTranslation(0, 0.5 * sc, 0)).clone();
    put('neck', i, B.copy(nk).multiply(S(sc, sc, sc)));
    const hd = B.copy(nk).multiply(R.makeTranslation(0, 0.085 * sc, 0.01)).multiply(R.makeRotationY(sw * 0.15)).multiply(S(sc, sc, sc)).clone();
    put('head', i, hd);
    put('hair', i, L.scarf || L.cap ? this.zero : hd);
    put('scarf', i, L.scarf ? hd : this.zero);
    put('cap', i, L.cap ? hd : this.zero);
    for (let q = 0; q < 2; q++) {
      const side = q ? -1 : 1, ph2 = q ? -1 : 1;
      // arm: shoulder swing opposite to the leg on that side, elbow bent a little more on the back swing
      const up = L.arm && L.arm[q], shA = up ? -up : -sw * ph2 * 0.9, el = up ? 0.12 : 0.18 + Math.max(0, -shA) * 0.5 + 0.1 * st;
      const sh = B.copy(tor).multiply(R.makeTranslation(side * 0.215 * w, 0.47 * sc, 0)).multiply(R.makeRotationZ(side * 0.07)).multiply(R.makeRotationX(shA)).clone();
      put('uarm', i * 2 + q, C.copy(sh).multiply(S(sc, sc, sc)));
      const elb = C.copy(sh).multiply(R.makeTranslation(0, -0.3 * sc, 0)).multiply(R.makeRotationX(-el)).clone();
      put('farm', i * 2 + q, B.copy(elb).multiply(S(sc, sc, sc)));
      put('hand', i * 2 + q, B.copy(elb).multiply(R.makeTranslation(0, -0.27 * sc, 0)).multiply(S(sc, sc, sc)));
      // leg: hip swing, knee bends on the swing-through, foot stays flat-ish
      const hA = sw * ph2, swing = Math.sin(ph * (q ? -1 : 1) + Math.PI / 2) > 0, knee = st * (swing ? 0.55 * Math.max(0, Math.cos(ph * (q ? -1 : 1))) + 0.08 : 0.05);
      const th = B.copy(hip).multiply(R.makeTranslation(side * 0.095 * w, -0.04 * sc, 0)).multiply(R.makeRotationX(-hA)).clone();
      put('thigh', i * 2 + q, C.copy(th).multiply(S(w, sc, w)));
      const kn = C.copy(th).multiply(R.makeTranslation(0, -0.43 * sc, 0)).multiply(R.makeRotationX(knee)).clone();
      put('shin', i * 2 + q, B.copy(kn).multiply(S(w, sc, w)));
      put('shoe', i * 2 + q, B.copy(kn).multiply(R.makeTranslation(0, -0.43 * sc, 0)).multiply(R.makeRotationX(hA - knee)).multiply(S(sc, sc, sc)));
    }
    this.dirty = true;
  }
  commit() {
    if (!this.dirty) return; this.dirty = false;
    // only draw up to the highest slot in use (free slots are handed out lowest first)
    let top = this.cap - 1; while (top >= 0 && !this.look[top]) top--;
    for (const p of Object.values(this.P)) { p.count = (top + 1) * (p.instanceMatrix.count / this.cap); p.instanceMatrix.needsUpdate = true; }
  }
}

// ---------------------------------------------------------------- farmland: fields, roadside flower beds, tractors
// Ground height under (s, lateral) read straight from the terrain strips of the chunk (no ray casting): the strips
// are grids with one row per centre-line sample, so find the row, then the two columns around that lateral offset.
export function groundAt(cy, k0, geos, s, lat) {
  if (cy.route) { const p = cy.at(s, lat); return cy.route.ground(p[0], p[2]); }      // a road from the map: the real land
  const rf = (s - cy.sAt(k0)) / 2, out = [];
  for (const r of [Math.floor(rf), Math.floor(rf) + 1]) {
    let best = null;
    for (const geo of geos) {
      if (!geo) continue;
      const { cols, rows } = geo.userData, P = geo.attributes.position.array, rr = Math.max(0, Math.min(rows - 1, r));
      let LA = geo.userData.lat;
      if (!LA) {   // lateral offset of every vertex, worked out once per strip
        LA = geo.userData.lat = new Float32Array(rows * cols);
        for (let q = 0; q < rows; q++) { const rk = Math.min(cy.px.length - 1, k0 + q), c = Math.cos(cy.th[rk]), sn = Math.sin(cy.th[rk]); for (let w = 0; w < cols; w++) { const v = (q * cols + w) * 3; LA[q * cols + w] = (P[v] - cy.px[rk]) * c - (P[v + 2] - cy.pz[rk]) * sn; } }
      }
      const o = rr * cols;
      for (let q = 1; q < cols; q++) {
        const l0 = LA[o + q - 1], l1 = LA[o + q];
        if ((lat - l0) * (lat - l1) <= 0 && l0 !== l1) { const y0 = P[(o + q - 1) * 3 + 1], y1 = P[(o + q) * 3 + 1]; best = y0 + (y1 - y0) * (lat - l0) / (l1 - l0); break; }
      }
      if (best !== null) break;
    }
    if (best === null) return null;
    out.push(best);
  }
  const t = rf - Math.floor(rf);
  return out[0] + (out[1] - out[0]) * t;
}
const CROPS = ['wheat', 'green', 'plowed', 'sunflower', 'flowers', 'stubble', 'corn', 'wheat', 'green', 'plowed'];
const FT = {};
function fieldMats(cy) {
  if (FT.ready) return FT;
  FT.ready = true;
  const cv = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t; };
  const rows = (base, row, gap, n, jitter, dots) => cv(256, 256, (g) => {
    g.fillStyle = base; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < n; i++) { const x = (i + 0.5) * 256 / n; g.fillStyle = row; g.fillRect(x - gap / 2, 0, gap, 256); }
    for (let i = 0; i < jitter; i++) { g.fillStyle = `rgba(0,0,0,${Math.random() * 0.12})`; g.fillRect(Math.random() * 256, Math.random() * 256, 3, 3); }
    if (dots) for (let i = 0; i < dots.n; i++) { const x = (Math.floor(Math.random() * n) + 0.5) * 256 / n + (Math.random() - 0.5) * 4, y = Math.random() * 256; g.fillStyle = dots.c[Math.floor(Math.random() * dots.c.length)]; g.beginPath(); g.arc(x, y, dots.r, 0, 7); g.fill(); }
  });
  const T = {
    wheat: rows('#c9a64a', '#b08d38', 4, 32, 1500),
    green: rows('#6b5238', '#4f8a33', 12, 8, 800, { n: 300, c: ['#5fa03a', '#3f7a28'], r: 5 }),
    plowed: rows('#6e5238', '#4d3926', 9, 12, 1200),
    sunflower: rows('#3f6a24', '#2e5420', 10, 8, 400, { n: 500, c: ['#f2c20e', '#e8b008', '#f6d020'], r: 7 }),
    flowers: cv(256, 256, (g) => { const cs = ['#8f6cc8', '#e0405a', '#f0d040', '#f08ab0', '#7a58b8', '#ffffff']; for (let i = 0; i < 8; i++) { g.fillStyle = cs[(i * 5) % cs.length]; g.fillRect(i * 32, 0, 24, 256); g.fillStyle = '#4a6a2c'; g.fillRect(i * 32 + 24, 0, 8, 256); } for (let i = 0; i < 1500; i++) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.15})`; g.fillRect(Math.random() * 256, Math.random() * 256, 2, 2); } }),
    stubble: rows('#b9a06a', '#9a8450', 2, 48, 1800),
    corn: rows('#3d6324', '#4c7a2c', 14, 8, 900, { n: 250, c: ['#6c9a38', '#c8b860'], r: 4 }),
    side: { wheat: '#a88a3a', sunflower: '#365c22', corn: '#3a6022' },
  };
  for (const k of CROPS) if (!FT[k]) FT[k] = new THREE.MeshStandardMaterial({ map: T[k], roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  FT.sideM = {}; for (const [k, c] of Object.entries(T.side)) FT.sideM[k] = new THREE.MeshStandardMaterial({ color: c, roughness: 1, side: THREE.DoubleSide });
  FT.soil = new THREE.MeshStandardMaterial({ color: 0x5a4530, roughness: 1 });
  FT.flowerM = new THREE.MeshLambertMaterial({ vertexColors: true });
  for (const k of new Set(CROPS)) detail(FT[k], { macro: 0.16, macroScale: 1 / 18, fine: 0.06, fineScale: 1 / 1.5 });
  for (const m of Object.values(FT.sideM)) detail(m, { macro: 0.12, fine: 0.1, fineScale: 1 / 0.4 });
  cy.registerMats?.([...CROPS.map((k) => FT[k]), ...Object.values(FT.sideM), FT.soil, FT.flowerM]);
  return FT;
}
const OCT = new THREE.OctahedronGeometry(1, 0);
const CROP_H = { wheat: 0.85, sunflower: 1.5, corn: 1.9 };
// where the fields of a chunk go (a pure function of s, so the plants can keep out of them before they are built)
export function fieldRects(cy, s0, s1) {
  const sc = (s0 + s1) / 2, z = cy.zoneAt(sc), out = [];
  const zs = [cy.zoneAt(s0 + 2), cy.zoneAt(s1 - 2)];
  if (!z.open || !zs.every((q) => q.open) || hsh(Math.floor(s0 / 100) * 1.91 + 5) > 0.62) return out;
  for (const sg of [1, -1]) {
    if (hsh(s0 * 0.013 + sg * 2.3) > 0.8) continue;
    const ly = cy.layout(sc), rail = sg > 0 ? ly.rL : ly.rR;
    let s = s0 + 2, row0 = rail + 6 + hsh(s0 + sg) * 3;
    while (s < s1 - 12) {
      const len = Math.min(s1 - 2 - s, 26 + hsh(s * 0.7 + sg) * 30); if (len < 12) break;
      const dep = 24 + hsh(s * 0.37 + sg * 4) * 32, crop = CROPS[Math.floor(hsh(s * 0.11 + sg * 9) * CROPS.length)];
      out.push({ sg, s0: s, s1: s + len, a0: row0, a1: row0 + dep, crop });
      if (hsh(s * 0.51 + sg) < 0.55) { const dep2 = 20 + hsh(s * 0.29) * 25; out.push({ sg, s0: s, s1: s + len, a0: row0 + dep + 2.5, a1: row0 + dep + 2.5 + dep2, crop: CROPS[Math.floor(hsh(s * 0.83 + sg * 3) * CROPS.length)] }); }
      s += len + 2.5;
    }
  }
  return out;
}
export function inFields(rects, s, lat) { const a = Math.abs(lat), sg = lat > 0 ? 1 : -1; for (const r of rects) if (r.sg === sg && s > r.s0 - 1 && s < r.s1 + 1 && a > r.a0 - 1 && a < r.a1 + 1) return true; return false; }

let tractorProto = null;
function tractorModel() {
  if (tractorProto) return withWheels(tractorProto.clone());
  const g = new THREE.Group(), M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.7, ...o });
  const body = M(0xc0301e), black = M(0x1c1c1c, { roughness: 0.95 }), rim = M(0xd8c040), glass = M(0x2a3a44, { roughness: 0.1, metalness: 0.4, transparent: true, opacity: 0.55 }), grey = M(0x555a60, { metalness: 0.5 });
  const box = (w, h, d, x, y, z, m) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.castShadow = true; g.add(b); return b; };
  box(0.9, 0.75, 2.0, 0, 1.25, 0.75, body);               // bonnet
  box(0.7, 0.2, 2.5, 0, 0.75, 0.4, grey);                 // chassis
  box(1.3, 0.12, 1.25, 0, 1.25, -0.75, body);             // cab floor / fenders
  for (const x of [-0.62, 0.62]) { box(0.06, 1.3, 0.06, x, 2.0, -0.15, black); box(0.06, 1.3, 0.06, x, 2.0, -1.3, black); }
  box(1.34, 0.08, 1.3, 0, 2.68, -0.72, body);             // roof
  box(1.2, 1.1, 0.03, 0, 2.05, -0.15, glass); box(0.03, 1.1, 1.1, 0.62, 2.05, -0.72, glass); box(0.03, 1.1, 1.1, -0.62, 2.05, -0.72, glass);
  box(0.4, 0.5, 0.4, 0, 1.6, -1.0, black);                // seat
  const ex = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.1, 8), grey); ex.position.set(0.32, 2.05, 1.3); g.add(ex);
  for (const x of [-0.74, 0.74]) box(0.36, 0.35, 0.9, x, 1.55, -0.75, body);   // rear mudguards
  const wheel = (r, w, x, y, z) => {
    const p = new THREE.Group(); p.position.set(x, y, z);
    const t = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 18), black); t.rotation.z = Math.PI / 2; t.castShadow = true;
    const h = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.55, r * 0.55, w + 0.02, 12), rim); h.rotation.z = Math.PI / 2;
    for (let i = 0; i < 8; i++) { const lug = new THREE.Mesh(new THREE.BoxGeometry(w + 0.03, 0.07, 0.14), black); const a = i * Math.PI / 4; lug.position.set(0, Math.cos(a) * r, Math.sin(a) * r); lug.rotation.x = -a; p.add(lug); }
    p.add(t, h); p.name = 'wheel'; p.userData.r = r; g.add(p);
  };
  wheel(0.75, 0.42, 0.74, 0.75, -0.75); wheel(0.75, 0.42, -0.74, 0.75, -0.75); wheel(0.42, 0.24, 0.58, 0.42, 1.35); wheel(0.42, 0.24, -0.58, 0.42, 1.35);
  // a plough / cultivator behind
  box(2.4, 0.12, 0.25, 0, 0.55, -2.15, grey); for (let i = -2; i <= 2; i++) box(0.08, 0.5, 0.08, i * 0.5, 0.3, -2.2, grey);
  box(0.12, 0.12, 0.8, 0, 0.6, -1.75, grey);
  tractorProto = g;
  g.traverse((m) => { if (m.geometry) m.geometry.userData.shared = true; });
  return withWheels(g.clone());
}
function withWheels(t) { t.userData.wheels = t.children.filter((c) => c.name === 'wheel'); return t; }

export function farmland(cy, grp, k0, s0, s1, geos, rects) {
  if (!rects.length && !cy.zoneAt((s0 + s1) / 2).open) return;
  const F = fieldMats(cy), sc = (s0 + s1) / 2;
  const at = (s, a, sg) => cy.at(s, sg * a);
  const byMat = new Map(), push = (m, g) => { if (!byMat.has(m)) byMat.set(m, []); byMat.get(m).push(g); };
  let tractorField = null;
  for (const r of rects) {
    const nS = Math.max(3, Math.ceil((r.s1 - r.s0) / 4) + 1), nA = Math.max(3, Math.ceil((r.a1 - r.a0) / 4) + 1), H = [];
    let ok = true, lo = 1e9, hi = -1e9;
    for (let i = 0; i < nS && ok; i++) for (let j = 0; j < nA; j++) {
      const s = r.s0 + (r.s1 - r.s0) * i / (nS - 1), a = r.a0 + (r.a1 - r.a0) * j / (nA - 1), y = groundAt(cy, k0, geos, s, r.sg * a);
      if (y === null) { ok = false; break; } H.push(y); lo = Math.min(lo, y); hi = Math.max(hi, y);
    }
    if (!ok || hi - lo > 0.12 * Math.max(r.s1 - r.s0, r.a1 - r.a0)) { r.skip = true; continue; }
    r.H = H; r.nS = nS; r.nA = nA;
    const ch = CROP_H[r.crop] || 0, pos = [], uv = [], idx = [];
    for (let i = 0; i < nS; i++) for (let j = 0; j < nA; j++) {
      const s = r.s0 + (r.s1 - r.s0) * i / (nS - 1), a = r.a0 + (r.a1 - r.a0) * j / (nA - 1), p = at(s, a, r.sg);
      pos.push(p[0], H[i * nA + j] + 0.16 + ch, p[2]); uv.push((a - r.a0) / 8, (s - r.s0) / 8);
      if (i && j) { const q = i * nA + j; r.sg > 0 ? idx.push(q - nA - 1, q - 1, q - nA, q - nA, q - 1, q) : idx.push(q - nA - 1, q - nA, q - 1, q - nA, q, q - 1); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    if (g.attributes.normal.getY(0) < 0) { idx.reverse(); g.setIndex(idx); g.computeVertexNormals(); }
    push(F[r.crop], g);
    // a tall crop gets side walls so it reads as a standing crop, not paint
    if (ch) {
      const sp = [], si = []; let n = 0;
      const edge = (pts) => { for (let q = 0; q < pts.length; q++) { const [s, a, y] = pts[q], p = at(s, a, r.sg); sp.push(p[0], y + 0.05, p[2], p[0], y + 0.1 + ch, p[2]); if (q) { const b = n + q * 2; si.push(b - 2, b, b - 1, b - 1, b, b + 1); } } n += pts.length * 2; };
      const P = (i, j) => [r.s0 + (r.s1 - r.s0) * i / (nS - 1), r.a0 + (r.a1 - r.a0) * j / (nA - 1), H[i * nA + j]];
      edge(Array.from({ length: nS }, (_, i) => P(i, 0))); edge(Array.from({ length: nS }, (_, i) => P(i, nA - 1)));
      edge(Array.from({ length: nA }, (_, j) => P(0, j))); edge(Array.from({ length: nA }, (_, j) => P(nS - 1, j)));
      const sg2 = new THREE.BufferGeometry(); sg2.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3)); sg2.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(sp.length / 3 * 2), 2)); sg2.setIndex(si); sg2.computeVertexNormals();
      push(F.sideM[r.crop], sg2);
    }
    if (!tractorField && (r.crop === 'plowed' || r.crop === 'stubble' || r.crop === 'green' || r.crop === 'wheat') && hsh(r.s0 * 0.77) < 0.6) tractorField = r;
  }
  // roadside flower beds: low soil bed with clumps of flowers on the verge just outside the barrier
  if (cy.zoneAt(sc).open || (cy.zoneAt(sc).town > 0.05 && cy.zoneAt(sc).urb < 0.3)) {
    for (const sg of [1, -1]) {
      if (hsh(s0 * 0.021 + sg * 7.7) > 0.4) continue;
      const bs = s0 + 10 + hsh(s0 + sg * 3) * 40, bl = 12 + hsh(s0 * 3 + sg) * 25, ly = cy.layout(bs + bl / 2), a0 = (sg > 0 ? ly.rL : ly.rR) + 1.6, a1 = a0 + 1.6;
      if (inFields(rects, bs, sg * (a0 + 1)) || bs + bl > s1) continue;
      const pts = []; let ok = true;
      for (let s = bs; s <= bs + bl; s += 2) { const y0 = groundAt(cy, k0, geos, s, sg * a0), y1 = groundAt(cy, k0, geos, s, sg * a1); if (y0 === null || y1 === null || Math.abs(y0 - y1) > 0.6) { ok = false; break; } pts.push([s, y0, y1]); }
      if (!ok || pts.length < 3) continue;
      const pos = [], idx = [];
      pts.forEach(([s, y0, y1], q) => { const p0 = at(s, a0, sg), p1 = at(s, a1, sg); pos.push(p0[0], y0 + 0.12, p0[2], p1[0], y1 + 0.12, p1[2]); if (q) { const b = q * 2; sg > 0 ? idx.push(b - 2, b - 1, b, b, b - 1, b + 1) : idx.push(b - 2, b, b - 1, b, b + 1, b - 1); } });
      const bed = new THREE.BufferGeometry(); bed.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); bed.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); bed.setIndex(idx); bed.computeVertexNormals();
      push(F.soil, bed);
      const pal = [[0.85, 0.15, 0.2], [0.95, 0.8, 0.15], [0.6, 0.35, 0.8], [0.95, 0.5, 0.7], [1, 1, 1], [0.95, 0.45, 0.1]];
      // one octahedron template (24 vertices) copied into a single buffer: a leaf clump and a bloom per flower
      const tp = OCT.attributes.position.array, tn = OCT.attributes.normal.array, nF = Math.floor(bl * 4), vp = new Float32Array(nF * 2 * tp.length), vn = new Float32Array(vp.length), vc = new Float32Array(vp.length);
      const theme = Math.floor(hsh(bs) * 3); let o = 0;
      const put = (x, y, z, r, sy, c) => { for (let i = 0; i < tp.length; i += 3) { vp[o + i] = x + tp[i] * r; vp[o + i + 1] = y + tp[i + 1] * r * sy; vp[o + i + 2] = z + tp[i + 2] * r; vn[o + i] = tn[i]; vn[o + i + 1] = tn[i + 1]; vn[o + i + 2] = tn[i + 2]; vc[o + i] = c[0]; vc[o + i + 1] = c[1]; vc[o + i + 2] = c[2]; } o += tp.length; };
      for (let i = 0; i < nF; i++) {
        const t = hsh(i * 1.3 + bs), s = bs + t * bl, a = a0 + 0.2 + hsh(i * 2.9 + bs) * (a1 - a0 - 0.4), q = Math.min(pts.length - 1, Math.round(t * (pts.length - 1))), y = pts[q][1] + 0.12, p = at(s, a, sg);
        put(p[0], y + 0.1, p[2], 0.17, 0.6, [0.22, 0.42, 0.16]);
        put(p[0], y + 0.28 + hsh(i) * 0.1, p[2], 0.1, 1, theme === 0 ? pal[Math.floor(hsh(i * 5.1 + bs) * pal.length)] : pal[(theme * 2 + (Math.floor(t * 6) % 2)) % pal.length]);
      }
      const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.BufferAttribute(vp, 3)); fg.setAttribute('normal', new THREE.BufferAttribute(vn, 3)); fg.setAttribute('color', new THREE.BufferAttribute(vc, 3)); fg.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(vp.length / 3 * 2), 2));
      push(F.flowerM, fg);
    }
  }
  for (const [m, list] of byMat) { const mesh = new THREE.Mesh(list.length > 1 ? mergeGeometries(list) : list[0], m); mesh.receiveShadow = true; mesh.castShadow = m === F.flowerM; mesh.matrixAutoUpdate = false; grp.add(mesh); }
  // a working tractor going up and down its field, a row further across at each end
  if (tractorField) {
    const r = tractorField, tr = tractorModel(); grp.add(tr);
    const hAt = (s, a) => { const fi = (s - r.s0) / (r.s1 - r.s0) * (r.nS - 1), fj = (a - r.a0) / (r.a1 - r.a0) * (r.nA - 1), i = Math.max(0, Math.min(r.nS - 2, Math.floor(fi))), j = Math.max(0, Math.min(r.nA - 2, Math.floor(fj))), u = Math.min(1, Math.max(0, fi - i)), v = Math.min(1, Math.max(0, fj - j)), H = r.H, n = r.nA;
      return (H[i * n + j] * (1 - u) + H[(i + 1) * n + j] * u) * (1 - v) + (H[i * n + j + 1] * (1 - u) + H[(i + 1) * n + j + 1] * u) * v; };
    const st = { t: hsh(r.s0), lane: 1 + Math.floor(hsh(r.a0) * 3), dir: 1, turn: 0 }, lanes = Math.max(2, Math.floor((r.a1 - r.a0 - 4) / 3.2));
    const L = r.s1 - r.s0 - 8, v = 2.6;
    grp.userData.ticks = (grp.userData.ticks || []).concat([(dt, me) => {
      if (st.placed && me && Math.hypot(tr.position.x - me.x, tr.position.z - me.z) > 400) return;
      let s, a;
      if (st.turn > 0) {
        st.turn -= dt / 3.2; const k = 1 - Math.max(0, st.turn), ang = k * Math.PI;
        const sEnd = st.dir > 0 ? r.s1 - 4 : r.s0 + 4, aMid = r.a0 + 2 + (st.lane - 0.5) * 3.2;
        s = sEnd + st.dir * Math.sin(ang) * 1.6; a = aMid - Math.cos(ang) * 1.6;
        if (st.turn <= 0) { st.dir *= -1; st.t = st.dir > 0 ? 0 : 1; }
      } else {
        st.t += st.dir * v * dt / L;
        if (st.t > 1 || st.t < 0) { st.t = Math.min(1, Math.max(0, st.t)); st.lane = (st.lane + 1) % lanes; if (st.lane === 0) st.lane = 1; st.turn = 1; }
        s = r.s0 + 4 + L * st.t; a = r.a0 + 2 + st.lane * 3.2;
      }
      const p = at(s, a, r.sg), dx = p[0] - tr.position.x, dz = p[2] - tr.position.z;
      if (st.placed && dx * dx + dz * dz > 1e-6 && dx * dx + dz * dz < 25) tr.rotation.y = Math.atan2(dx, dz);
      st.placed = true;
      tr.position.set(p[0], hAt(s, a) + 0.1, p[2]);
      const spin = Math.hypot(dx, dz) < 5 ? Math.hypot(dx, dz) : 0;
      tr.userData.c = [p[0], p[2]];
      for (const w of tr.userData.wheels) w.rotation.x += spin / w.userData.r;
    }]);
  }
}
export function warm(cy) { fieldMats(cy); }
