// The other branch of a fork (yol ayrımı). The world (centre line, terrain, towns...) is generated along the branch
// the driver is on; this draws the branch not taken as its own road for STUB_LEN metres: asphalt, lane lines,
// barriers, an embankment, and gives it collision. If the driver goes that way, canyon.js makes it the main road.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { headingAt, forkS, FTH, elevAt } from './canyon.js';

export const STUB_LEN = 820;
const DS = 2, EDGE = 7.9, RAIL = 8.5;

export class Stub {
  constructor(cy, b, c) {
    const f = forkS(b);
    this.cy = cy; this.b = b; this.c = c; this.sF = f.sF; this.gore = f.gore;
    this.side = c;                         // the side the branch leaves to (+1 left)
    const n = Math.round(STUB_LEN / DS) + 1, px = new Float32Array(n), pz = new Float32Array(n), th = new Float32Array(n), y = new Float32Array(n);
    const p0 = cy.at(this.sF, 0);
    px[0] = p0[0]; pz[0] = p0[2]; th[0] = p0[3]; y[0] = p0[1];
    for (let i = 1; i < n; i++) {
      const s = this.sF + i * DS, tm = headingAt(s - DS / 2, b, c);
      px[i] = px[i - 1] + Math.sin(tm) * DS; pz[i] = pz[i - 1] + Math.cos(tm) * DS; th[i] = headingAt(s, b, c);
      y[i] = elevAt(s);                    // the same height profile the main road would have here
    }
    this.n = n; this.px = px; this.pz = pz; this.th = th; this.y = y;
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < n; i++) { x0 = Math.min(x0, px[i]); x1 = Math.max(x1, px[i]); z0 = Math.min(z0, pz[i]); z1 = Math.max(z1, pz[i]); }
    this.bb = [x0 - 40, x1 + 40, z0 - 40, z1 + 40];
    this.hint = 0;
    this.grid = gridOf(n, (i) => px[i], (i) => pz[i]);
    this.group = new THREE.Group(); this.build(); cy.group.add(this.group);
  }
  at(i, d, out = [0, 0, 0, 0]) {
    const k = Math.max(0, Math.min(this.n - 1, i)), t = this.th[k];
    out[0] = this.px[k] + Math.cos(t) * d; out[2] = this.pz[k] - Math.sin(t) * d; out[1] = this.y[k]; out[3] = t; return out;
  }
  // nearest point on the branch: s from the split (m), d (+ left)
  locate(x, z, hint = this.hint) {
    if (x < this.bb[0] || x > this.bb[1] || z < this.bb[2] || z > this.bb[3]) return null;
    // nearest sample through a coarse grid (a few dozen points to check instead of the whole branch)
    let k = Math.max(0, Math.min(this.n - 1, hint)), best = 1e18;
    const cand = gridNear(this.grid, x, z);
    if (!cand) return null;
    for (const i of cand) { const dx = x - this.px[i], dz = z - this.pz[i], q = dx * dx + dz * dz; if (q < best) { best = q; k = i; } }
    this.hint = k;
    const i = Math.min(this.n - 2, k), t = this.th[i], dx = x - this.px[i], dz = z - this.pz[i];
    const along = dx * Math.sin(t) + dz * Math.cos(t), d = dx * Math.cos(t) - dz * Math.sin(t);
    return { s: i * DS + along, d, k: i, dist2: best };
  }
  heightAt(sl) { const f = Math.max(0, Math.min(this.n - 1.001, sl / DS)), k = Math.floor(f), t = f - k; return this.y[k] + (this.y[k + 1] - this.y[k]) * t; }
  // collision with the branch's barriers (outer side all along, inner side from the gore nose on) and its end
  wall(x, z, r) {
    const L = this.locate(x, z); if (!L || L.s < 0) return null;
    const sg = L.d >= 0 ? 1 : -1, t = this.th[L.k];
    const railed = sg === this.side || L.s > this.gore - 2;
    if (railed) { const over = Math.abs(L.d) + r - RAIL; if (over > 0) return [-Math.cos(t) * sg, Math.sin(t) * sg, over]; }
    if (L.s > STUB_LEN - 12) { const over = L.s + r - (STUB_LEN - 10); if (over > 0) return [-Math.sin(t), -Math.cos(t), over]; }
    return null;
  }
  // how close a world point is to the branch's asphalt (for terrain and plants of the main road)
  dist(x, z) { const L = this.locate(x, z); if (!L || L.s < -2) return null; return { d: Math.abs(L.d), y: this.y[Math.min(this.n - 1, L.k)], s: L.s }; }

  build() {
    const cy = this.cy, M = cy.mats;
    if (!M.roadStub) {   // same asphalt, pushed back in depth so the main road wins where the two overlap at the split
      M.roadStub = M.road.clone(); M.roadStub.polygonOffset = true; M.roadStub.polygonOffsetFactor = 2; M.roadStub.polygonOffsetUnits = 4;
      M.roadStub.onBeforeCompile = M.road.onBeforeCompile; M.roadStub.customProgramCacheKey = M.road.customProgramCacheKey;
      cy.registerMats?.([M.roadStub]);
    }
    const ribbon = (i0, i1, prof, dy = 0) => {      // prof: [[d, h], ...] across, rows every sample
      const pos = [], uv = [], idx = [], m = prof.length, p = [0, 0, 0, 0];
      for (let i = i0; i <= i1; i++) {
        for (const [d, h] of prof) { this.at(i, d, p); pos.push(p[0], p[1] + h + dy, p[2]); uv.push(-d / (2 * EDGE), i * DS / 24); }
        if (i > i0) { const a = (i - i0 - 1) * m; for (let q = 0; q < m - 1; q++) idx.push(a + q, a + q + 1, a + q + m, a + q + 1, a + q + m + 1, a + q + m); }
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
      g.computeVertexNormals(); return g;
    };
    const add = (g, mat, shadow = false) => { const mesh = new THREE.Mesh(g, mat); mesh.receiveShadow = true; mesh.castShadow = shadow && cy.opt.shadows; mesh.matrixAutoUpdate = false; this.group.add(mesh); };
    const last = this.n - 1, S = this.side, gi = Math.round(this.gore / DS);
    // asphalt (winding: left to right across, rows forward -> faces up for +d left)
    add(ribbon(0, last, [[EDGE, -0.01], [-EDGE, -0.01]]), M.roadStub);
    // embankment either side so the branch never floats over a dip in the main road's terrain
    const tint = cy.groundTint ? cy.groundTint(this.sF + 200) : [0.6, 0.5, 0.36];
    const bank = (i0, i1, sg) => {
      const g = ribbon(i0, i1, sg > 0 ? [[EDGE + 18, -3.6], [EDGE + 0.7, -0.06]] : [[-EDGE - 0.7, -0.06], [-EDGE - 18, -3.6]]);
      const n = g.attributes.position.count, col = new Float32Array(n * 3); for (let i = 0; i < n; i++) col.set(tint, i * 3);
      g.setAttribute('color', new THREE.BufferAttribute(col, 3)); return g;
    };
    add(bank(2, last, S), M.gravel); add(bank(gi, last, -S), M.gravel);
    // lane lines only where they lie off the main road's asphalt (no lines crossing the other road's lanes at the split)
    const flat = (d, w) => [[d + w / 2, 0.035], [d - w / 2, 0.035]];
    const lines = [], yel = [], tmp = [0, 0, 0, 0];
    const k0 = Math.round(this.sF / DS) + cy.k0;
    const off = (i, d) => {
      if (i * DS > this.gore + 80) return true;                   // well past the gore: nowhere near the main road
      this.at(i, d, tmp); const L = cy.locate(tmp[0], tmp[2], k0 + i); const ly = cy.layout(L.s);
      return L.s < this.sF - 5 ? false : Math.abs(L.d) > (L.d > 0 ? ly.eL : ly.eR) + 0.4;
    };
    const runsOff = (d, i0, i1) => { const out = []; let a = -1; for (let i = i0; i <= i1; i++) { const o = off(i, d); if (o && a < 0) a = i; if ((!o || i === i1) && a >= 0) { if (i - a > 1) out.push([a, i]); a = -1; } } return out; };
    for (const sg of [1, -1]) {
      for (const [a, b] of runsOff(sg * 0.13, 0, last)) yel.push(ribbon(a, b, flat(sg * 0.13, 0.14)));
      const dashOk = runsOff(sg * 3.5, 0, last);
      for (let i = 0; i < last - 2; i += 6) if (dashOk.some(([a, b]) => i >= a && i + 2 <= b)) lines.push(ribbon(i, i + 2, flat(sg * 3.5, 0.13)));
      for (const [a, b] of runsOff(sg * (EDGE - 0.25), sg === S ? 2 : gi, last)) lines.push(ribbon(a, b, flat(sg * (EDGE - 0.25), 0.14)));
    }
    add(mergeGeometries(lines), M.paintW); add(mergeGeometries(yel), M.paintY);
    // W-beam barriers on posts
    const beam = (i0, i1, sg) => ribbon(i0, i1, [[sg * RAIL, 0.48], [sg * (RAIL + 0.06), 0.62], [sg * RAIL, 0.76]]);
    const posts = [], post = (i, sg) => { const p = this.at(i, sg * (RAIL + 0.12)), g = new THREE.BoxGeometry(0.12, 0.8, 0.12); g.rotateY(p[3]); g.translate(p[0], p[1] + 0.4, p[2]); posts.push(g); };
    const rails = [beam(0, last, S), beam(gi, last, -S)];
    for (let i = 0; i <= last; i += 2) post(i, S);
    for (let i = gi; i <= last; i += 2) post(i, -S);
    // the end of what is drawn: a barrier across (it lies far inside the fog when the branch is not taken)
    { const p = this.at(last - 5, 0), g = new THREE.BoxGeometry(2 * RAIL, 1, 0.4); g.rotateY(p[3]); g.translate(p[0], p[1] + 0.5, p[2]); posts.push(g); }
    add(mergeGeometries(rails), M.rail, true); add(mergeGeometries(posts), M.post, true);
    // gore nose: a crash cushion with yellow-black chevrons where the barriers meet
    {
      const p = this.cy.at(this.sF + this.gore, 0), q = this.at(gi, 0);
      const x = (p[0] + q[0]) / 2, z = (p[2] + q[2]) / 2, yy = (p[1] + q[1]) / 2;
      const cv = document.createElement('canvas'); cv.width = 128; cv.height = 64; const g = cv.getContext('2d');
      g.fillStyle = '#f2c200'; g.fillRect(0, 0, 128, 64); g.fillStyle = '#111'; for (let k = -2; k < 8; k++) { g.beginPath(); g.moveTo(k * 24, 64); g.lineTo(k * 24 + 12, 64); g.lineTo(k * 24 + 36, 0); g.lineTo(k * 24 + 24, 0); g.fill(); }
      const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
      const box = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.1, 1.2), new THREE.MeshStandardMaterial({ map: t, roughness: 0.6 }));
      box.position.set(x, yy + 0.55, z); box.rotation.y = (p[3] + q[3]) / 2; box.castShadow = true; this.group.add(box);
      this.nose = { x, z, r: 0.9, name: 'Ayrım burnu' };
    }
  }
  dispose() {
    this.cy.group.remove(this.group);
    this.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material && o.material.map && o.material !== this.cy.mats.roadStub && !Object.values(this.cy.mats).includes(o.material)) { o.material.map.dispose(); o.material.dispose(); } });
  }
}
export { FTH };

// ---------------------------------------------------------------- cloverleaf interchange (yonca yaprağı kavşak)
// A crossing road bridges the motorway; four 270° loops and four outer ramps join the two in the quadrants, all
// drivable: the ramps leave and join the motorway's outer lane and the crossing road's lanes tangentially, the
// barriers open where two roads meet, and the car rides on whichever surface it is on (by height, so the motorway
// under the bridge and the deck above it never get mixed up). The crossing road runs on into the hills.
const SM = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export class Interchange {
  constructor(cy, sX) {
    this.cy = cy; this.sX = sX;
    const B = cy.at(sX, 0), th = B[3], ly = cy.layout(sX);
    this.B = B; this.th = th; this.y0 = B[1];
    const eL = ly.eL, Rl = 40, H = 7.6, W2 = 7.9, EM = eL + 3.5, rw = 2.7;
    this.H = H; this.EM = EM; this.eL = eL;
    // local (s along the motorway, u across) -> world, through the motorway's own centre line (it is only nearly straight)
    const tmpW = [0, 0, 0, 0], W = (ds, u) => { cy.at(sX + ds, u, tmpW); return [tmpW[0], tmpW[2]]; };
    this.W = W;
    const mainY = (ds) => cy.yAt(sX + ds);
    const crossY = (u) => this.y0 + 0.3 + (H - 0.3) * (1 - SM(70, 270, Math.abs(u)));
    this.crossY = crossY;
    const lines = [];
    const mk = (kind, w, pts) => { const L = { kind, w, pts: headings(pts) }; lines.push(L); return L; };
    // crossing road
    { const pts = []; for (let u = -320; u <= 320; u += 4) { const [x, z] = W(0, u); pts.push([x, crossY(u), z, 0, u]); } mk('road', W2, pts); }
    const uM = eL - 0.8, sC = W2 - 0.8;                        // ramp centre lines overlap the outer lanes they join
    const blendY = (ps, pu, f, f0, f1) => mainY(ps) + (crossY(pu) - mainY(ps)) * SM(f0, f1, f);
    for (const a of [1, -1]) for (const b of [1, -1]) {
      // loop: a straight lead along the motorway, the 270° circle, a straight lead along the crossing road
      { const cs = a * (Rl + sC), cu = b * (Rl + uM), pts = [], lead = 36;
        // point = centre + R (sin ang, cos ang) in (s, u); it touches the lane line u = b uM at ang0 and the crossing
        // road's lane line s = a sC at ang1, the long way round (270°)
        const ang0 = Math.atan2(0, -b), ang1 = Math.atan2(-a, 0);
        let d = ang1 - ang0; while (d <= 0) d += 2 * Math.PI; if (d < Math.PI) d -= 2 * Math.PI;
        const dirS = -b * Math.sign(d), dirU = a * Math.sign(d), seq = [];
        for (let q = lead; q > 0; q -= 4) seq.push([cs - dirS * q, b * uM]);
        for (let i = 0; i <= 60; i++) { const ang = ang0 + d * i / 60; seq.push([cs + Rl * Math.sin(ang), cu + Rl * Math.cos(ang)]); }
        for (let q = 4; q <= lead; q += 4) seq.push([a * sC, cu + dirU * q]);
        const n = seq.length;
        seq.forEach(([ps, pu], i) => { const [x, z] = W(ps, pu); pts.push([x, blendY(ps, pu, i / (n - 1), 0.2, 0.8), z, 0]); });
        mk('loop', rw, pts); }
      // outer ramp: leaves the motorway's outer lane far out, swings round the outside of the loop to the crossing road
      { const P0 = [a * (2 * Rl + 190), b * uM], P3 = [a * sC, b * (2 * Rl + EM + 80)], P1 = [P0[0] - a * 60, P0[1]], P2 = [P3[0], P3[1] - b * 60], pts = [], n = 80;
        for (let i = 0; i <= n; i++) {
          const f = i / n, g = 1 - f, ps = g * g * g * P0[0] + 3 * g * g * f * P1[0] + 3 * g * f * f * P2[0] + f * f * f * P3[0], pu = g * g * g * P0[1] + 3 * g * g * f * P1[1] + 3 * g * f * f * P2[1] + f * f * f * P3[1];
          const [x, z] = W(ps, pu); pts.push([x, blendY(ps, pu, f, 0.12, 0.88), z, 0]);
        }
        mk('ramp', rw, pts); }
    }
    this.lines = lines;
    for (const L of lines) { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const p of L.pts) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[2]); z1 = Math.max(z1, p[2]); } L.bb = [x0 - 20, x1 + 20, z0 - 20, z1 + 20]; L.hint = 0; }
    this.statics = [];
    for (const u of [0, EM - 1.2, -(EM - 1.2)]) { if (u === 0 && ly.mh < 0.5) continue; const [x, z] = W(0, u); this.statics.push({ x, z, r: 0.9, name: 'Köprü ayağı', y: this.y0 }); }
    this.group = new THREE.Group(); this.build(); cy.group.add(this.group);
  }
  near(L, x, z) {
    if (x < L.bb[0] || x > L.bb[1] || z < L.bb[2] || z > L.bb[3]) return null;
    const P = L.pts; let k = Math.min(P.length - 1, L.hint), bq = 1e18;
    if (!L.grid) L.grid = gridOf(P.length, (i) => P[i][0], (i) => P[i][2]);
    const cand = gridNear(L.grid, x, z); if (!cand) return null;
    for (const i of cand) { const dx = x - P[i][0], dz = z - P[i][2], q = dx * dx + dz * dz; if (q < bq) { bq = q; k = i; } }
    L.hint = k;
    const i = Math.min(P.length - 2, k), t = P[i][3], dx = x - P[i][0], dz = z - P[i][2];
    const along = dx * Math.sin(t) + dz * Math.cos(t), d = dx * Math.cos(t) - dz * Math.sin(t);
    const seg = Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][2] - P[i][2]) || 1, f = Math.max(0, Math.min(1, along / seg));
    return { k: i, d, y: P[i][1] + (P[i + 1][1] - P[i][1]) * f, t, end: (k === 0 && along < 0) || (k >= P.length - 2 && along > seg) };
  }
  // the decor roads whose asphalt is under (x, z)
  surfaces(x, z, pad = 0.6) { const out = []; for (const L of this.lines) { const q = this.near(L, x, z); if (q && (!q.end || L.kind === 'road') && Math.abs(q.d) < L.w + pad) out.push({ L, ...q }); } return out; }
  // is (x, z) at height y on some asphalt other than line 'not' (main road included)
  onAsphalt(x, z, y, not) {
    for (const L of this.lines) { if (L === not) continue; const q = this.near(L, x, z); if (q && !q.end && Math.abs(q.d) < L.w + 0.2 && Math.abs(q.y - y) < 1.4) return true; }
    if (not) { const M = this.cy.locate(x, z), ly = this.cy.layout(M.s); if (Math.abs(M.d) < (M.d > 0 ? ly.eL : ly.eR) + 0.2 && Math.abs(this.cy.yAt(M.s) - y) < 1.4) return true; }
    return false;
  }
  // which surface the car at (x, z), height yRef, is on: a decor road line, or null for the motorway itself
  pick(x, z, yMain, onMain, yRef) {
    const S = this.surfaces(x, z); if (!S.length) return null;
    let best = onMain ? { L: null, y: yMain } : null, bd = onMain ? Math.abs(yMain - (yRef ?? yMain)) : 1e9;
    for (const q of S) { const dd = Math.abs(q.y - (yRef ?? yMain)); if (dd < bd - 0.05) { bd = dd; best = q; } }
    return best && best.L ? best : null;
  }
  heightAt(x, z, yMain, onMain, yRef) { const q = this.pick(x, z, yMain, onMain, yRef); return q ? q.y : null; }
  // barriers of a decor road: both sides, open where the rail would stand on another road's asphalt
  wallOn(q, x, z, r) {
    const L = q.L, sg = q.d >= 0 ? 1 : -1, over = Math.abs(q.d) + r - (L.w + 0.55);
    if (L.kind === 'road' && (q.k < 2 || q.k > L.pts.length - 4)) {      // the crossing road's ends, out in the hills
      const dir = q.k < 2 ? -1 : 1, P = L.pts[q.k], along = (x - P[0]) * Math.sin(q.t) + (z - P[2]) * Math.cos(q.t);
      if (dir * along + r > 2) return [-Math.sin(q.t) * dir, -Math.cos(q.t) * dir, dir * along + r - 2];
    }
    if (over <= 0) return null;
    const P = L.pts[q.k], rx = P[0] + Math.cos(q.t) * sg * (L.w + 0.6), rz = P[2] - Math.sin(q.t) * sg * (L.w + 0.6);
    if (this.onAsphalt(rx, rz, q.y, L)) return null;
    return [-Math.cos(q.t) * sg, Math.sin(q.t) * sg, over];
  }
  // for the motorway's barrier: open where a ramp joins
  railOpen(x, z, y) { return this.onAsphalt(x, z, y, null); }
  // distance from a world point to the nearest decor road at ground level, for the main road's terrain
  dist(x, z) {
    let best = null;
    for (const L of this.lines) {
      const q = this.near(L, x, z); if (!q) continue;
      if (L.kind === 'road' && Math.abs(L.pts[q.k][4]) > 175) continue;    // the ends: let the hills cover them
      const d = Math.abs(q.d) - L.w;
      if (!best || d < best.d) best = { d, y: q.y };
    }
    if (best) best.d = Math.max(0, best.d) + 7.9;        // same scale as a road's distance from its centre line
    return best;
  }
  build() {
    const cy = this.cy, M = cy.mats;
    const add = (g, mat, shadow = false) => { if (!g) return; const mesh = new THREE.Mesh(g, mat); mesh.receiveShadow = true; mesh.castShadow = shadow && cy.opt.shadows; mesh.matrixAutoUpdate = false; this.group.add(mesh); };
    const rib = (pts, prof, i0 = 0, i1 = pts.length - 1, uvW = 2 * 7.9) => {
      const pos = [], uv = [], idx = [], m = prof.length; let acc = 0;
      for (let i = i0; i <= i1; i++) {
        const [x, y, z, t] = pts[i]; if (i > i0) acc += Math.hypot(x - pts[i - 1][0], z - pts[i - 1][2]);
        for (const [d, h] of prof) { pos.push(x + Math.cos(t) * d, y + h, z - Math.sin(t) * d); uv.push(-d / uvW, acc / 24); }
        if (i > i0) { const a = (i - i0 - 1) * m; for (let q = 0; q < m - 1; q++) idx.push(a + q, a + q + 1, a + q + m, a + q + 1, a + q + m + 1, a + q + m); }
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
    };
    stubMat(cy);
    const tint = cy.groundTint ? cy.groundTint(this.sX) : [0.6, 0.5, 0.36];
    const colour = (g) => { const n = g.attributes.position.count, c = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.set(tint, i * 3); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g; };
    const asphalt = [], white = [], yellow = [], beams = [], banks = [], posts = [], concrete = [];
    // runs of samples where a predicate holds
    const runs = (n, ok) => { const out = []; let a = -1; for (let i = 0; i <= n; i++) { const o = ok(i); if (o && a < 0) a = i; if ((!o || i === n) && a >= 0) { if ((o ? i : i - 1) > a) out.push([a, o ? i : i - 1]); a = -1; } } return out; };
    for (const L of this.lines) {
      const w = L.w, P = L.pts, n = P.length - 1;
      asphalt.push(rib(P, [[w, 0.02], [-w, 0.02]]));
      // edge lines and barriers only where they do not stand on another road
      for (const sg of [1, -1]) {
        const free = (dd) => (i) => { const [x, y, z, t] = P[i]; return !this.onAsphalt(x + Math.cos(t) * sg * dd, z - Math.sin(t) * sg * dd, y, L); };
        for (const [a, b] of runs(n, free(w - 0.27))) white.push(rib(P, [[sg * (w - 0.2), 0.05], [sg * (w - 0.34), 0.05]].sort((p, q) => q[0] - p[0]), a, b));
        for (const [a, b] of runs(n, free(w + 0.6))) {
          beams.push(rib(P, sg > 0 ? [[w + 0.5, 0.5], [w + 0.56, 0.64], [w + 0.5, 0.78]] : [[-w - 0.5, 0.78], [-w - 0.56, 0.64], [-w - 0.5, 0.5]], a, b));
          for (let i = a; i <= b; i += 3) { const [x, y, z, t] = P[i], g = new THREE.BoxGeometry(0.12, 0.8, 0.12); g.rotateY(t); g.translate(x + Math.cos(t) * sg * (w + 0.62), y + 0.4, z - Math.sin(t) * sg * (w + 0.62)); posts.push(g); }
        }
      }
      if (L.kind === 'road') { yellow.push(rib(P, [[0.2, 0.05], [0.06, 0.05]]), rib(P, [[-0.06, 0.05], [-0.2, 0.05]])); for (let i = 0; i < n; i += 3) white.push(rib(P, [[3.62, 0.05], [3.48, 0.05]], i, Math.min(n, i + 1)), rib(P, [[-3.48, 0.05], [-3.62, 0.05]], i, Math.min(n, i + 1))); }
      // the deck over the motorway is a slab on piers; elevated ramps stand on an embankment
      const over = (i) => L.kind === 'road' && Math.abs(this.uOf(P[i])) < this.EM + 3;
      for (const [a, b] of runs(n, over)) concrete.push(rib(P, [[w + 0.9, 0], [w + 0.9, -1.3], [-w - 0.9, -1.3], [-w - 0.9, 0]], a, b));
      for (const sg of [1, -1]) {
        const bankOk = (i) => { if (over(i)) return false; const [x, y, z, t] = P[i]; return !this.onAsphalt(x + Math.cos(t) * sg * (w + 3), z - Math.sin(t) * sg * (w + 3), y, L) && P[i][1] > this.cy.yAt(this.sX) - 50; };
        for (const [a, b] of runs(n, bankOk)) banks.push(colour(rib(P, sg > 0 ? [[w + 12, -this.H - 2], [w + 0.7, 0.0]] : [[-w - 0.7, 0.0], [-w - 12, -this.H - 2]], a, b)));
      }
    }
    for (const sg of [1, -1]) {
      const u = sg * (this.EM + 3), [x, z] = this.W(0, u), g = new THREE.BoxGeometry(2 * 7.9 + 3, this.H + 1.5, 1.6);
      g.rotateY(this.th); g.translate(x, this.y0 + (this.H + 1.5) / 2 - 1.5, z); concrete.push(g);
    }
    for (const u of [0, this.EM - 1.2, -(this.EM - 1.2)]) { const [x, z] = this.W(0, u), g = new THREE.BoxGeometry(1.4, this.H, 2 * 7.9 - 2); g.rotateY(this.th); g.translate(x, this.y0 + this.H / 2 - 1.2, z); concrete.push(g); }
    add(mergeGeometries(asphalt), M.roadStub); add(mergeGeometries(white), M.paintW); add(mergeGeometries(yellow), M.paintY);
    add(mergeGeometries(beams), M.rail, true); add(mergeGeometries(posts), M.post); add(mergeGeometries(banks), M.gravel); add(mergeGeometries(concrete), M.concrete, true);
  }
  uOf(p) { const dx = p[0] - this.B[0], dz = p[2] - this.B[2]; return dx * Math.cos(this.th) - dz * Math.sin(this.th); }
  dispose() { this.cy.group.remove(this.group); this.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); }
}
// uniform 24 m grid of sample indices; gridNear returns the samples in the 3x3 cells around a point
const GC = 24;
function gridOf(n, X, Z, tag = (i) => i) {
  const g = new Map();
  for (let i = 0; i < n; i++) { const key = Math.floor(X(i) / GC) * 100003 + Math.floor(Z(i) / GC); let a = g.get(key); if (!a) g.set(key, (a = [])); a.push(tag(i)); }
  return g;
}
function gridNear(g, x, z) {
  const cx = Math.floor(x / GC), cz = Math.floor(z / GC); let out = null;
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const c = g.get((cx + a) * 100003 + cz + b); if (c) out = out ? out.concat(c) : c; }
  return out;
}
function stubMat(cy) {
  const M = cy.mats;
  if (!M.roadStub) {   // same asphalt, pushed back in depth so the main road wins where the two overlap
    M.roadStub = M.road.clone(); M.roadStub.polygonOffset = true; M.roadStub.polygonOffsetFactor = 2; M.roadStub.polygonOffsetUnits = 4;
    M.roadStub.onBeforeCompile = M.road.onBeforeCompile; M.roadStub.customProgramCacheKey = M.road.customProgramCacheKey;
    cy.registerMats?.([M.roadStub]);
  }
}
function headings(pts) {
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    pts[i][3] = Math.atan2(b[0] - a[0], b[2] - a[2]);
  }
  return pts;
}
export function warm(cy) { stubMat(cy); }
