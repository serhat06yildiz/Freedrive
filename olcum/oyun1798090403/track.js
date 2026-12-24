import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { radialTex, crowd, buildLandmarks } from './world.js';

// Monaco-flavoured 2 km street circuit wrapped around a Bosphorus marina.
// Local metres (x east, z north) before the world offset. Lap: start straight along the harbour ->
// tight right -> uphill boulevard -> long left -> casino square -> down to the hairpin -> seafront
// tunnel under a hotel -> chicane -> harbour straight past the yachts -> pool chicanes -> rascasse.
const CTRL = [[0, 0], [0, 180], [8, 222], [40, 236], [180, 262], [238, 292], [262, 330], [292, 352], [326, 338], [345, 295], [350, 252], [358, 228], [376, 222],
  [390, 234], [392, 262], [402, 284], [428, 288], [476, 268], [502, 215], [500, 150], [482, 96], [446, 58], [422, 46], [402, 52], [380, 40], [330, 18], [200, 10],
  [168, 10], [150, 24], [128, 24], [110, 10], [86, -6], [52, -10], [22, -22], [6, -18]];
const HARBOR = [[25, 45], [140, 45], [150, 58], [205, 58], [215, 45], [330, 45], [400, 62], [420, 100], [418, 240], [400, 265], [300, 290], [180, 272], [60, 268], [25, 250]];
const SEA_E = 662, SEA_S = -50, POOL = [50, 22, 116, 38], TUNNEL = [1085, 1335];
const OX = -120, OZ = 620, LENGTH = 2000, WATER_Y = -0.75;
export const TRACK_W = 12, WALL = TRACK_W / 2 + 0.9;

function catmull(P, n = 60, alpha = 0.5) {
  const out = [], N = P.length;
  const tj = (t, a, b) => t + Math.pow(Math.hypot(b[0] - a[0], b[1] - a[1]), alpha);
  for (let i = 0; i < N; i++) {
    const p0 = P[(i - 1 + N) % N], p1 = P[i], p2 = P[(i + 1) % N], p3 = P[(i + 2) % N];
    const t0 = 0, t1 = tj(t0, p0, p1), t2 = tj(t1, p1, p2), t3 = tj(t2, p2, p3);
    for (let k = 0; k < n; k++) {
      const t = t1 + (t2 - t1) * k / n;
      const L = (a, b, ta, tb) => [(tb - t) / (tb - ta) * a[0] + (t - ta) / (tb - ta) * b[0], (tb - t) / (tb - ta) * a[1] + (t - ta) / (tb - ta) * b[1]];
      const A1 = L(p0, p1, t0, t1), A2 = L(p1, p2, t1, t2), A3 = L(p2, p3, t2, t3);
      const B1 = L(A1, A2, t0, t2), B2 = L(A2, A3, t1, t3);
      out.push(L(B1, B2, t1, t2));
    }
  }
  return out;
}
const W = ([x, z]) => [x + OX, z + OZ];
const harborW = HARBOR.map(W);
function inPoly(x, z, poly) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c;
  }
  return c;
}
function polyDist(x, z, poly) {
  let b = 1e9;
  for (let i = 0; i < poly.length; i++) {
    const [ax, az] = poly[i], [bx, bz] = poly[(i + 1) % poly.length], dx = bx - ax, dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    b = Math.min(b, Math.hypot(x - ax - t * dx, z - az - t * dz));
  }
  return b;
}
function canvasTex(w, h, draw, o = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (o.srgb !== false) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = o.aniso ?? 8;
  if (o.repeat !== false) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
const nonIdx = (q) => (q.index ? q.toNonIndexed() : q);
function tint(geo, color) {
  const c = new THREE.Color(color), n = geo.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return geo;
}
function strip(geo, keep) { for (const k of Object.keys(geo.attributes)) if (!keep.includes(k)) geo.deleteAttribute(k); return geo; }

export class Track {
  constructor(scene, env, quality) {
    const raw0 = catmull(CTRL);
    let L0 = 0; for (let i = 0; i < raw0.length; i++) { const a = raw0[i], b = raw0[(i + 1) % raw0.length]; L0 += Math.hypot(b[0] - a[0], b[1] - a[1]); }
    const S = LENGTH / L0, raw = raw0.map(([x, z]) => W([x * S, z * S]));
    const cum = [0];
    for (let i = 1; i <= raw.length; i++) { const a = raw[i - 1], b = raw[i % raw.length]; cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
    this.length = cum[cum.length - 1];
    const N = Math.floor(this.length);
    this.N = N;
    this.px = new Float32Array(N); this.pz = new Float32Array(N); this.tx = new Float32Array(N); this.tz = new Float32Array(N); this.k = new Float32Array(N);
    let j = 0;
    for (let i = 0; i < N; i++) {
      while (cum[j + 1] < i) j++;
      const f = (i - cum[j]) / (cum[j + 1] - cum[j]), a = raw[j], b = raw[(j + 1) % raw.length];
      this.px[i] = a[0] + (b[0] - a[0]) * f; this.pz[i] = a[1] + (b[1] - a[1]) * f;
    }
    for (let i = 0; i < N; i++) {
      const n = (i + 1) % N, p = (i - 1 + N) % N;
      const dx = this.px[n] - this.px[p], dz = this.pz[n] - this.pz[p], l = Math.hypot(dx, dz);
      this.tx[i] = dx / l; this.tz[i] = dz / l;
    }
    for (let i = 0; i < N; i++) {
      const n = (i + 3) % N, p = (i - 3 + N) % N;
      const c = this.tx[p] * this.tz[n] - this.tz[p] * this.tx[n];
      this.k[i] = Math.asin(Math.max(-1, Math.min(1, c))) / 6;
    }
    // per-side barrier limits (+ side = left normal), tyre walls pull the outside limit in
    this.limP = new Float32Array(N).fill(WALL - 0.35); this.limN = new Float32Array(N).fill(WALL - 0.35);
    this.tyres = [];
    for (let i = 0; i < N; i++) {
      const a = Math.abs(this.k[i]);
      if (a < 1 / 21) continue;
      let peak = true;
      for (let d = -14; d <= 14; d++) if (Math.abs(this.k[(i + d + N) % N]) > a) { peak = false; break; }
      if (!peak) continue;
      const s = this.k[i] > 0 ? 1 : -1;                     // outside of the bend
      this.tyres.push([i - 10, i + 22, s]);
      for (let d = -10; d <= 22; d++) { const q = (i + d + N) % N; (s > 0 ? this.limP : this.limN)[q] = WALL - 1.0; }
    }
    // tunnel: sea side is the side whose normal points east
    const mid = (TUNNEL[0] + TUNNEL[1]) >> 1;
    this.seaSide = this.tz[mid] > 0 ? 1 : -1;
    this.hint = new Map();
    this.build(scene, env, quality);
  }

  // left normal of tangent (tx,tz) in our convention (car +x is left of +z): (tz, -tx)
  nearest(x, z, key) {
    const N = this.N;
    let best = -1, bd = 1e18;
    const h = this.hint.get(key);
    const scan = (a, b) => { for (let s = a; s <= b; s++) { const i = (s % N + N) % N, dx = x - this.px[i], dz = z - this.pz[i], d = dx * dx + dz * dz; if (d < bd) { bd = d; best = i; } } };
    if (h !== undefined) scan(h - 40, h + 40);
    if (h === undefined || bd > 400) scan(0, N - 1);
    this.hint.set(key, best);
    const i = best, dx = x - this.px[i], dz = z - this.pz[i];
    const nx = this.tz[i], nz = -this.tx[i];
    return { i, lat: dx * nx + dz * nz, nx, nz };
  }

  // returns [nx, nz, pen] pushing a circle back inside the barriers, or null
  wall(cx, cz, r, key) {
    const q = this.nearest(cx, cz, key);
    const lp = this.limP[q.i] - r, ln = this.limN[q.i] - r;
    if (q.lat > lp) return [-q.nx, -q.nz, q.lat - lp];
    if (q.lat < -ln) return [q.nx, q.nz, -ln - q.lat];
    return null;
  }
  wallDist(x, z, key) { const q = this.nearest(x, z, key); return Math.min(this.limP[q.i] + 0.35 - q.lat, this.limN[q.i] + 0.35 + q.lat); }
  // 0..1, how deep inside the tunnel index i is (ramps over 30 m at each mouth)
  tunnel(i) {
    const a = TUNNEL[0], b = TUNNEL[1];
    if (i < a - 30 || i > b + 30) return 0;
    return Math.max(0, Math.min(1, (i - a + 12) / 24, (b + 12 - i) / 24));
  }
  spawn(i = 8) { return [this.px[i], this.pz[i], Math.atan2(this.tx[i], this.tz[i])]; }

  update(dt, t) {
    if (this.water) { this.water.x = (this.water.x + dt * 0.006) % 1; this.water.y = (this.water.y + dt * 0.0035) % 1; }
    if (this.streakU) this.streakU.value = t;
  }

  // ---------------------------------------------------------------------------------------------
  build(scene, env, quality) {
    const N = this.N, g = new THREE.Group();
    const tn = (i) => i >= TUNNEL[0] && i <= TUNNEL[1];
    // ribbon along the centreline between lateral offsets off0/off1 at heights y0/y1, over [from,to] (may wrap)
    const ribbon = (off0, off1, y0, y1, vScale, o = {}) => {
      const pos = [], uv = [], idx = [], uMap = o.uMap || [0, 1], from = o.from ?? 0, to = o.to ?? N, every = o.every || 1;
      let vtx = 0, prev = false;
      for (let i = from; i <= to; i += every) {
        const k = ((i % N) + N) % N, ok = !o.filter || o.filter(k);
        const nx = this.tz[k], nz = -this.tx[k];
        if (ok) {
          pos.push(this.px[k] + nx * off0, y0, this.pz[k] + nz * off0, this.px[k] + nx * off1, y1, this.pz[k] + nz * off1);
          uv.push(uMap[0], i / vScale, uMap[1], i / vScale);
          if (prev) idx.push(vtx - 2, vtx - 1, vtx, vtx - 1, vtx + 1, vtx);
          vtx += 2;
        }
        prev = ok;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geo.setIndex(idx); geo.computeVertexNormals();
      return geo;
    };
    const at = (i, off) => { const k = ((i % N) + N) % N; return [this.px[k] + this.tz[k] * off, this.pz[k] - this.tx[k] * off]; };
    const yawAt = (i) => Math.atan2(this.tx[i], this.tz[i]);
    const add = (geo, mat, rs = false) => { const m = new THREE.Mesh(geo, mat); m.matrixAutoUpdate = false; m.receiveShadow = rs; g.add(m); return m; };
    const Lam = (o) => new THREE.MeshLambertMaterial(o);
    const inst = (geo, mat, list, colorFn) => {
      const im = new THREE.InstancedMesh(geo, mat, list.length), m = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
      list.forEach(([x, y, z, ry, sx = 1, sy = sx, sz = sx], i) => { m.compose(v.set(x, y, z), q.setFromAxisAngle(up, ry), s.set(sx, sy, sz)); im.setMatrixAt(i, m); if (colorFn) im.setColorAt(i, colorFn(i)); });
      im.matrixAutoUpdate = false; g.add(im); return im;
    };
    let seed = 4242; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

    // ---------------------------------------------------------------- asphalt
    const ROAD = TRACK_W / 2 + 0.3;
    const [roadMap, roadRough] = (() => {
      const patches = [], cracks = [];
      for (let k = 0; k < 7; k++) patches.push([0.06 + rnd() * 0.83, rnd(), 0.07 + rnd() * 0.25, 0.09 + rnd() * 0.31, (rnd() - 0.5) * 16]);
      for (let k = 0; k < 14; k++) { const p = [[rnd(), rnd()]]; for (let s = 0; s < 6; s++) p.push([p[s][0] + (rnd() - 0.5) * 0.06, p[s][1] + 0.01 + rnd() * 0.04]); cracks.push(p); }
      const lineA = [0.022, 0.032], lineB = [0.968, 0.978];
      const draw = (rough, S) => (c) => {
        const img = c.createImageData(S, S), d = img.data;
        for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
          const u = x / S, wear = Math.exp(-(((u - 0.34) / 0.075) ** 2)) + Math.exp(-(((u - 0.66) / 0.075) ** 2));
          const n = Math.random();
          const v = rough ? 200 - wear * 55 + n * 30 : 40 + n * 26 - wear * 7 + (n > 0.985 ? 40 : 0);
          const i = (y * S + x) * 4; d[i] = v; d[i + 1] = v; d[i + 2] = rough ? v : v + 3; d[i + 3] = 255;
        }
        c.putImageData(img, 0, 0);
        c.setTransform(S, 0, 0, S, 0, 0);
        for (const [x, y, w, h, dv] of patches) { c.fillStyle = rough ? 'rgba(235,235,235,0.55)' : `rgba(${44 + dv},${44 + dv},${47 + dv},0.7)`; c.fillRect(x, y, w, h); c.strokeStyle = rough ? '#999' : 'rgba(15,15,17,0.8)'; c.lineWidth = 3 / 1024; c.strokeRect(x, y, w, h); }
        c.strokeStyle = rough ? '#c8c8c8' : 'rgba(12,12,14,0.85)'; c.lineWidth = 2 / 1024;
        for (const p of cracks) { c.beginPath(); p.forEach(([x, y], k) => (k ? c.lineTo(x, y) : c.moveTo(x, y))); c.stroke(); }
        c.fillStyle = rough ? '#7a7a7a' : '#dcdad3';
        for (const [a, b] of [lineA, lineB]) c.fillRect(a, 0, b - a, 1);
      };
      return [canvasTex(1024, 1024, draw(false, 1024)), canvasTex(512, 512, draw(true, 512), { srgb: false })];
    })();
    const roadMat = new THREE.MeshStandardMaterial({ map: roadMap, roughnessMap: roadRough, roughness: 1, metalness: 0, envMap: env, envMapIntensity: 0.55, color: 0xd8d4d0 });
    add(ribbon(-ROAD, ROAD, 0.02, 0.02, 16), roadMat, true);
    // gutter between road edge and barrier
    const concrete = Lam({ color: 0x6d6a66 });
    add(ribbon(ROAD, WALL - 0.04, 0.025, 0.03, 8), concrete); add(ribbon(-WALL + 0.04, -ROAD, 0.03, 0.025, 8), concrete);
    // red/white kerbs: inside of every bend, both sides through chicanes
    const curbTex = canvasTex(64, 128, (c, w, h) => { c.fillStyle = '#c81c1c'; c.fillRect(0, 0, w, h / 2); c.fillStyle = '#efefea'; c.fillRect(0, h / 2, w, h / 2); c.fillStyle = 'rgba(0,0,0,.18)'; c.fillRect(0, 0, 6, h); });
    const curbMat = new THREE.MeshStandardMaterial({ map: curbTex, roughness: 0.55, envMap: env, envMapIntensity: 0.3 });
    const kerbOn = (s) => (k) => this.k[k] * s < -1 / 70 || Math.abs(this.k[k]) > 1 / 22;
    add(ribbon(TRACK_W / 2 - 0.7, ROAD + 0.35, 0.05, 0.035, 2.4, { filter: kerbOn(1) }), curbMat);
    add(ribbon(-ROAD - 0.35, -TRACK_W / 2 + 0.7, 0.035, 0.05, 2.4, { filter: kerbOn(-1) }), curbMat);

    // ---------------------------------------------------------------- armco + ads + catch fence
    const armcoTex = canvasTex(128, 64, (c, w, h) => {
      const gr = c.createLinearGradient(0, 0, w, 0);
      // x = height (0 bottom .. 1 top): three W-beams with shaded flutes, dark gaps between
      const bands = [[0.0, 0.08, 0], [0.08, 0.36, 1], [0.36, 0.42, 0], [0.42, 0.70, 1], [0.70, 0.74, 0], [0.74, 1.0, 1]];
      for (const [a, b, rail] of bands) {
        if (!rail) { gr.addColorStop(a, '#2b2d30'); gr.addColorStop(b, '#2b2d30'); continue; }
        const m = (a + b) / 2, q = (b - a) / 4;
        gr.addColorStop(a + 0.002, '#7d8389'); gr.addColorStop(m - q, '#d7dbde'); gr.addColorStop(m, '#8e959b'); gr.addColorStop(m + q, '#e1e4e6'); gr.addColorStop(b - 0.002, '#6f757b');
      }
      c.fillStyle = gr; c.fillRect(0, 0, w, h);
      c.fillStyle = 'rgba(40,40,40,.55)'; for (const x of [0.22, 0.56, 0.87]) { c.beginPath(); c.arc(x * w, h * 0.5, 2.2, 0, 7); c.fill(); }
      c.fillStyle = 'rgba(0,0,0,.25)'; c.fillRect(0, 0, w, 2);
    });
    const armcoMat = new THREE.MeshStandardMaterial({ map: armcoTex, metalness: 0.55, roughness: 0.42, envMap: env, envMapIntensity: 0.7, side: THREE.DoubleSide });
    const ADS = [['BOSPHORUS GP', '#c8102e', '#fff'], ['MARMARA', '#0b3d91', '#ffd200'], ['GALATA', '#111', '#f2f2f2'], ['KADIKÖY', '#f5c400', '#111'],
      ['TURBO TEA', '#0e7a3a', '#fff'], ['HARBOUR', '#f4f4f4', '#0b3d91'], ['KARAKÖY', '#5a1a8a', '#fff'], ['OIL 10W-40', '#e65100', '#fff']];
    const adTex = canvasTex(256, 2048, (c) => {
      ADS.forEach(([txt, bg, fg], j) => {
        c.save(); c.translate(128, j * 256 + 128); c.rotate(Math.PI / 2);
        c.fillStyle = bg; c.fillRect(-128, -128, 256, 256);
        c.fillStyle = fg; c.globalAlpha = 0.18; c.fillRect(-128, 70, 256, 14); c.globalAlpha = 1;
        c.font = `900 ${txt.length > 8 ? 44 : 58}px Overpass, Arial, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.save(); c.scale(1, 2.2); c.fillText(txt, 0, -2); c.restore();
        c.fillStyle = 'rgba(0,0,0,.35)'; c.fillRect(-128, -128, 3, 256);
        c.restore();
      });
    }, { aniso: 4 });
    const adMat = new THREE.MeshStandardMaterial({ map: adTex, roughness: 0.6, envMap: env, envMapIntensity: 0.3, emissive: 0xffffff, emissiveMap: adTex, emissiveIntensity: 0.12, side: THREE.DoubleSide });
    const inTyre = (k, s) => this.tyres.some(([a, b, ts]) => ts === s && ((k - a + N) % N) <= b - a);
    const adOn = (s) => (k) => Math.floor(k / 36) % 3 !== 1 && !inTyre(k, s);
    const fenceZone = (s) => (k) => {
      if (tn(k)) return false;
      for (let d = -30; d <= 30; d += 6) { const q = (k + d + N) % N; if (this.k[q] * s > 1 / 70) return true; }
      return false;
    };
    const fenceTex = canvasTex(128, 128, (c, w, h) => {
      c.clearRect(0, 0, w, h); c.strokeStyle = 'rgba(205,210,214,1)'; c.lineWidth = 3.2;
      for (let k = -8; k <= 16; k++) { c.beginPath(); c.moveTo(k * 16, 0); c.lineTo(k * 16 + 128, h); c.stroke(); c.beginPath(); c.moveTo(k * 16, h); c.lineTo(k * 16 + 128, 0); c.stroke(); }
      c.fillStyle = 'rgba(190,195,200,1)'; c.fillRect(0, 0, w, 5); c.fillRect(0, h - 5, w, 5);
    }, { aniso: 4 });
    const fenceMat = Lam({ map: fenceTex, alphaTest: 0.45, side: THREE.DoubleSide, color: 0xb0b4b8 });
    if (quality.msaa !== false) fenceMat.alphaToCoverage = true;
    const posts = [], fposts = [];
    for (const s of [1, -1]) {
      add(ribbon(s * WALL, s * WALL, 0.04, 1.06, 4, { uMap: [0, 1] }), armcoMat);
      add(ribbon(s * (WALL - 0.05), s * (WALL - 0.05), 0.2, 0.92, -s * 96, { filter: adOn(s) }), adMat);
      add(ribbon(s * (WALL + 0.06), s * (WALL + 0.06), 1.06, 4.3, 3.2, { filter: fenceZone(s), uMap: [0, 1] }), fenceMat);
      for (let i = 0; i < N; i += 4) { const [x, z] = at(i, s * (WALL + 0.14)); posts.push([x, 0.55, z, yawAt(i)]); }
      const fz = fenceZone(s);
      for (let i = 0; i < N; i += 5) if (fz(i)) { const [x, z] = at(i, s * (WALL + 0.12)); fposts.push([x, 2.2, z, yawAt(i)]); }
    }
    const postMat = Lam({ color: 0x55595d });
    inst(new THREE.BoxGeometry(0.1, 1.1, 0.1), postMat, posts);
    inst(new THREE.CylinderGeometry(0.045, 0.045, 4.4, 5), postMat, fposts);

    // tyre walls in front of the armco at every slow corner
    const tyreList = [];
    for (const [a, b, s] of this.tyres) for (let i = a; i <= b; i += 0.62) {
      const ii = Math.round(i), [x, z] = at(ii, s * (WALL - 0.55));
      for (let h = 0; h < 3; h++) tyreList.push([x, 0.13 + h * 0.27, z, rnd() * 6]);
    }
    const tyreGeo = new THREE.CylinderGeometry(0.33, 0.33, 0.25, 8, 1, true);
    inst(tyreGeo, Lam({ color: 0xffffff }), tyreList, (i) => new THREE.Color(((i / 3 | 0) % 7 === 0) ? 0x9a9a9a : 0x161618));
    // belt of red/white straps over the tyres
    const strapList = [];
    for (const [a, b, s] of this.tyres) for (let i = a; i <= b; i += 2) { const [x, z] = at(i, s * (WALL - 0.33)); strapList.push([x, 0.42, z, yawAt(i)]); }
    inst(new THREE.BoxGeometry(0.04, 0.75, 2.0), Lam({ color: 0xffffff }), strapList, (i) => new THREE.Color(i % 2 ? 0xc8202a : 0xeeeeee));

    // sidewalks + kerb stones beyond the barrier
    const paveTex = canvasTex(256, 256, (c, w, h) => {
      c.fillStyle = '#8a857e'; c.fillRect(0, 0, w, h);
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const v = 120 + rnd() * 30 | 0; c.fillStyle = `rgb(${v},${v - 4},${v - 10})`; c.fillRect(x * 32 + 1, y * 32 + 1, 30, 30); }
    });
    const paveMat = Lam({ map: paveTex });
    for (const s of [1, -1]) {
      const a = s * (WALL + 0.3), b = s * (WALL + 3.4);
      add(ribbon(Math.min(a, b), Math.max(a, b), 0.12, 0.12, 4, { uMap: [0, 3] }), paveMat);
      add(ribbon(a, a, 0, 0.12, 4), concrete);
    }

    // ---------------------------------------------------------------- start / finish: line, grid, gantry
    const chk = canvasTex(128, 32, (c) => { for (let x = 0; x < 16; x++) for (let y = 0; y < 4; y++) { c.fillStyle = (x + y) % 2 ? '#111' : '#f4f4f4'; c.fillRect(x * 8, y * 8, 8, 8); } });
    const y0 = yawAt(0);
    const sl = new THREE.Mesh(new THREE.PlaneGeometry(TRACK_W, 1.6), new THREE.MeshStandardMaterial({ map: chk, roughness: 0.6 }));
    sl.rotation.set(-Math.PI / 2, 0, y0); sl.position.set(this.px[0], 0.04, this.pz[0]); g.add(sl);
    const grid = [];
    for (let k = 1; k <= 10; k++) {
      const i = N - 8 * k, s = k % 2 ? 1 : -1, [x, z] = at(i, s * 2.6), yy = yawAt(i);
      for (const [w, d, ox, oz] of [[2.4, 0.18, 0, 0], [0.18, 1.2, 1.1, -0.6]]) {
        const p = new THREE.PlaneGeometry(w, d); p.rotateX(-Math.PI / 2); p.translate(ox * s, 0.035, oz); p.rotateY(yy); p.translate(x, 0, z); grid.push(strip(nonIdx(p), ['position', 'normal']));
      }
    }
    add(mergeGeometries(grid), Lam({ color: 0xe8e6e0 }));
    const steel = new THREE.MeshStandardMaterial({ color: 0x2a2a2e, metalness: 0.7, roughness: 0.4, envMap: env });
    const gparts = [];
    for (const s of [1, -1]) { const [x, z] = at(0, s * (WALL + 0.9)); const p = new THREE.CylinderGeometry(0.28, 0.28, 7.4, 10); p.translate(x, 3.7, z); gparts.push(strip(nonIdx(p), ['position', 'normal'])); }
    const beam = new THREE.BoxGeometry(2 * WALL + 2, 1.3, 0.7); beam.rotateY(y0 + Math.PI / 2); beam.translate(this.px[0], 7.2, this.pz[0]); gparts.push(strip(nonIdx(beam), ['position', 'normal']));
    add(mergeGeometries(gparts), steel);
    const lightsG = [];
    for (let k = -2; k <= 2; k++) for (const dy of [-0.28, 0.28]) { const b = new THREE.CircleGeometry(0.2, 10); b.translate(k * 0.9, dy, 0.36); b.rotateY(y0 + Math.PI); b.translate(this.px[0], 7.2, this.pz[0]); lightsG.push(strip(nonIdx(b), ['position'])); }
    add(mergeGeometries(lightsG), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.08, 0.05).multiplyScalar(2.6), side: THREE.DoubleSide }));

    // ---------------------------------------------------------------- street lights (pools of light on the road)
    const poles = [], pools = [], bulbs = [];
    const poolTex = radialTex([[0, 'rgba(255,214,160,0.5)'], [0.45, 'rgba(255,190,120,0.18)'], [1, 'rgba(255,170,90,0)']]);
    for (let i = 0; i < N; i += 32) {
      if (tn(i)) continue;
      const s = (i / 32) % 2 ? 1 : -1, nx = this.tz[i], nz = -this.tx[i];
      const [x, z] = at(i, s * (WALL + 1.7));
      const p = new THREE.CylinderGeometry(0.11, 0.18, 9.5, 8); p.translate(x, 4.75, z); poles.push(strip(nonIdx(p), ['position', 'normal']));
      const arm = new THREE.BoxGeometry(0.14, 0.14, 3.2); arm.translate(0, 0, -1.6); arm.rotateY(Math.atan2(nx * s, nz * s)); arm.translate(x, 9.5, z); poles.push(strip(nonIdx(arm), ['position', 'normal']));
      const pl = new THREE.PlaneGeometry(28, 28); pl.rotateX(-Math.PI / 2); pl.translate(x - nx * s * 4.5, 0.05, z - nz * s * 4.5); pools.push(strip(nonIdx(pl), ['position', 'uv']));
      const bulb = new THREE.BoxGeometry(0.7, 0.18, 0.45); bulb.translate(x - nx * s * 3.0, 9.4, z - nz * s * 3.0); bulbs.push(strip(nonIdx(bulb), ['position']));
    }
    add(mergeGeometries(poles), steel);
    add(mergeGeometries(bulbs), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.88, 0.7).multiplyScalar(3.5) }));
    const poolMat = new THREE.MeshBasicMaterial({ map: poolTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    add(mergeGeometries(pools), poolMat).renderOrder = 1;

    // ---------------------------------------------------------------- tunnel under the seafront hotel
    {
      const [a, b] = TUNNEL, sea = this.seaSide, H = 6.4, E = WALL + 3.4;
      const tunTex = canvasTex(128, 128, (c, w, h) => {
        c.fillStyle = '#5b5752'; c.fillRect(0, 0, w, h);
        for (let k = 0; k < 500; k++) { const v = 70 + rnd() * 40 | 0; c.fillStyle = `rgba(${v},${v - 3},${v - 8},.5)`; c.fillRect(rnd() * w, rnd() * h, 3, 3); }
        c.fillStyle = 'rgba(0,0,0,.35)'; c.fillRect(0, 0, w * 0.22, h);           // grime near the road
        c.fillStyle = '#c9c4b8'; c.fillRect(w * 0.22, 0, w * 0.3, h);                // painted band
        c.fillStyle = 'rgba(0,0,0,.4)'; c.fillRect(0, 0, w, 2);
      });
      const tunMat = Lam({ map: tunTex, side: THREE.DoubleSide });
      add(ribbon(-E - 0.6, E + 0.6, H, H, 8, { from: a, to: b, uMap: [0, 4] }), Lam({ color: 0x3a3836, side: THREE.DoubleSide }));
      add(ribbon(-sea * E, -sea * E, 0, H, 8, { from: a, to: b }), tunMat);
      add(ribbon(sea * E, sea * E, H - 1.3, H, 8, { from: a, to: b }), tunMat);
      // slab on top
      add(ribbon(-E - 0.6, E + 0.6, H + 1.2, H + 1.2, 8, { from: a, to: b, uMap: [0, 4] }), concrete);
      add(ribbon(sea * (E + 0.6), sea * (E + 0.6), H, H + 1.2, 8, { from: a, to: b }), concrete);
      // sea-side columns, ceiling lights, pools of sodium light
      const cols = [], lamps = [], tpools = [];
      for (let i = a; i <= b; i += 7) { const [x, z] = at(i, sea * E); cols.push([x, H / 2, z, yawAt(i)]); }
      inst(new THREE.BoxGeometry(0.9, H, 0.9), concrete, cols);
      for (let i = a + 2; i <= b - 2; i += 4) for (const s of [1, -1]) {
        const [x, z] = at(i, s * (TRACK_W / 2 - 0.4));
        const L = new THREE.BoxGeometry(0.35, 0.1, 1.5); L.rotateY(yawAt(i)); L.translate(x, H - 0.06, z); lamps.push(strip(nonIdx(L), ['position']));
        if (s > 0 && (i - a) % 8 === 2) { const pl = new THREE.PlaneGeometry(16, 10); pl.rotateX(-Math.PI / 2); pl.rotateY(yawAt(i)); pl.translate(this.px[i], 0.05, this.pz[i]); tpools.push(strip(nonIdx(pl), ['position', 'uv'])); }
      }
      add(mergeGeometries(lamps), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.62, 0.28).multiplyScalar(3.2) }));
      const sodium = new THREE.MeshBasicMaterial({ map: radialTex([[0, 'rgba(255,150,60,0.42)'], [0.5, 'rgba(255,120,40,0.14)'], [1, 'rgba(255,100,30,0)']]), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
      add(mergeGeometries(tpools), sodium).renderOrder = 1;
      this.hotels = [[a + 40, 46, 9], [(a + b) >> 1, 56, 12], [b - 45, 40, 7]];
    }

    // ---------------------------------------------------------------- grandstands with crowd
    const standMat = Lam({ color: 0x4f5560 }), roofMat = Lam({ color: 0xd8d8d4 });
    const people = [], stands = [], standGeo = [], roofGeo = [];
    const stand = (i, s, len = 30) => {
      const nx = this.tz[i], nz = -this.tx[i], yy = yawAt(i);
      for (let row = 0; row < 6; row++) {
        const off = WALL + 4 + row * 1.15, hh = 0.5 + row * 0.55;
        const b = new THREE.BoxGeometry(len, hh, 1.15); b.translate(0, hh / 2, 0); b.rotateY(yy + Math.PI / 2);
        b.translate(this.px[i] + nx * s * off, 0, this.pz[i] + nz * s * off); standGeo.push(strip(nonIdx(b), ['position', 'normal']));
        for (let p = -len / 2 + 0.6; p <= len / 2 - 0.6; p += 0.85) if (rnd() < 0.8) {
          people.push([this.px[i] + nx * s * off + this.tx[i] * p, this.pz[i] + nz * s * off + this.tz[i] * p, hh, Math.atan2(-nx * s, -nz * s)]);
        }
      }
      const off = WALL + 4 + 6 * 1.15 + 0.3;
      const r = new THREE.BoxGeometry(len + 1, 0.25, 8.2); r.rotateY(yy); r.rotateY(Math.PI / 2); r.translate(0, 6.2, 0);
      r.translate(this.px[i] + nx * s * (off - 3.6), 0, this.pz[i] + nz * s * (off - 3.6)); roofGeo.push(strip(nonIdx(r), ['position', 'normal']));
      for (const p of [-len / 2, 0, len / 2]) { const c = new THREE.BoxGeometry(0.25, 6.2, 0.25); c.translate(this.px[i] + nx * s * off + this.tx[i] * p, 3.1, this.pz[i] + nz * s * off + this.tz[i] * p); standGeo.push(strip(nonIdx(c), ['position', 'normal'])); }
      stands.push(at(i, s * (WALL + 8)));
    };
    const eastOf = (i) => (this.tz[i] > 0 ? 1 : -1);
    stand(55, eastOf(55)); stand(115, eastOf(115));
    const southOf = (i) => (-this.tx[i] < 0 ? 1 : -1);
    stand(1640, southOf(1640), 34);
    stand(905, this.k[905] > 0 ? 1 : -1, 26);
    add(mergeGeometries(standGeo), standMat); add(mergeGeometries(roofGeo), roofMat);
    this.crowdUpdate = crowd(g, people);

    // ---------------------------------------------------------------- land (extruded, with the harbour cut out) + sea
    {
      const shape = new THREE.Shape([[-1100, SEA_S], [SEA_E, SEA_S], [SEA_E, 1400], [-1100, 1400]].map(([x, z]) => new THREE.Vector2(x + OX, -(z + OZ))));
      shape.holes.push(new THREE.Path(harborW.map(([x, z]) => new THREE.Vector2(x, -z)).reverse()));
      const land = new THREE.ExtrudeGeometry(shape, { depth: 1.6, bevelEnabled: false, curveSegments: 1 });
      land.rotateX(-Math.PI / 2);                // shape y=-z -> world z, extrusion goes up 0..1.6
      land.translate(0, -1.6, 0);
      const quayTex = canvasTex(128, 32, (c, w, h) => { c.fillStyle = '#8c8478'; c.fillRect(0, 0, w, h); c.fillStyle = 'rgba(0,0,0,.25)'; for (let x = 0; x < w; x += 16) c.fillRect(x, 0, 1, h); c.fillRect(0, h / 2, w, 1); c.fillStyle = 'rgba(20,40,30,.5)'; c.fillRect(0, h * 0.72, w, h * 0.28); });
      quayTex.repeat.set(0.25, 0.62);
      add(land, [Lam({ color: 0x2c2a2b }), Lam({ map: quayTex, color: 0xbbbbbb })]);
      // water: dark, glossy, with drifting ripples
      const ripple = (() => {
        const S = 256, hgt = new Float32Array(S * S);
        const waves = Array.from({ length: 14 }, () => [rnd() * 6.28, 2 + (rnd() * 9 | 0), 1 + (rnd() * 9 | 0), rnd() * 6.28, 0.3 + rnd()]);
        for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { let v = 0; for (const [, fx, fy, ph, a] of waves) v += Math.sin((x * fx + y * fy) / S * 6.2832 + ph) * a; hgt[y * S + x] = v; }
        return canvasTex(S, S, (c) => {
          const img = c.createImageData(S, S);
          for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
            const dx = hgt[y * S + (x + 1) % S] - hgt[y * S + (x - 1 + S) % S], dy = hgt[((y + 1) % S) * S + x] - hgt[((y - 1 + S) % S) * S + x];
            const i = (y * S + x) * 4; img.data[i] = 128 - dx * 22; img.data[i + 1] = 128 - dy * 22; img.data[i + 2] = 255; img.data[i + 3] = 255;
          }
          c.putImageData(img, 0, 0);
        }, { srgb: false, aniso: 4 });
      })();
      ripple.repeat.set(260, 260); this.water = ripple.offset;
      const water = new THREE.Mesh(new THREE.PlaneGeometry(5000, 5000), new THREE.MeshStandardMaterial({ color: 0x07131d, roughness: 0.16, metalness: 0.4, normalMap: ripple, normalScale: new THREE.Vector2(0.45, 0.45), envMap: env, envMapIntensity: 1.25 }));
      water.rotation.x = -Math.PI / 2; water.position.set(OX + 600, WATER_Y, OZ + 300); water.matrixAutoUpdate = false; water.updateMatrix(); g.add(water);
    }

    // ---------------------------------------------------------------- pool
    {
      const [x0, z0] = W([POOL[0], POOL[1]]), [x1, z1] = W([POOL[2], POOL[3]]);
      const pw = new THREE.PlaneGeometry(x1 - x0, z1 - z0); pw.rotateX(-Math.PI / 2);
      const poolW = new THREE.Mesh(pw, new THREE.MeshBasicMaterial({ color: new THREE.Color(0.1, 0.75, 0.95).multiplyScalar(1.1) }));
      poolW.position.set((x0 + x1) / 2, 0.08, (z0 + z1) / 2); g.add(poolW);
      const rim = [];
      for (const [w, d, x, z] of [[x1 - x0 + 2, 1, (x0 + x1) / 2, z0 - 0.5], [x1 - x0 + 2, 1, (x0 + x1) / 2, z1 + 0.5], [1, z1 - z0, x0 - 0.5, (z0 + z1) / 2], [1, z1 - z0, x1 + 0.5, (z0 + z1) / 2]]) {
        const b = new THREE.BoxGeometry(w, 0.3, d); b.translate(x, 0.15, z); rim.push(strip(nonIdx(b), ['position', 'normal']));
      }
      add(mergeGeometries(rim), Lam({ color: 0xe9e4da }));
    }

    // ---------------------------------------------------------------- pontoons, yachts, palms, quay lamps, reflections
    const streaks = [];                  // [x, z, r, g, b, width, length]
    {
      const piers = [], yachts = [[], []], wins = [], wcol = [];
      const pierX = [75, 135, 195, 255, 315];
      for (const px0 of pierX) {
        const [x, z] = W([px0, 205]);
        const b = new THREE.BoxGeometry(2.4, 0.3, 120); b.translate(x, -0.3, z); piers.push(strip(nonIdx(b), ['position', 'normal']));
        for (let zz = 158; zz < 262; zz += 6.8) for (const s of [-1, 1]) {
          if (rnd() < 0.15) continue;
          const sc = 0.75 + rnd() * 0.5, len = 14 * sc;
          const [bx, bz] = W([px0 + s * (1.6 + len / 2), zz]);
          const v = rnd() < 0.4 ? 1 : 0;
          yachts[v].push([bx, WATER_Y + 0.5 * sc, bz, s > 0 ? -Math.PI / 2 : Math.PI / 2, sc]);
          wins.push([bx, WATER_Y + 0.5 * sc, bz, s > 0 ? -Math.PI / 2 : Math.PI / 2, sc, v]);
        }
      }
      // superyachts along the south and east quays, right next to the circuit
      for (let xx = 45; xx < 320; xx += 0) {
        const sc = 2.4 + rnd() * 1.3, len = 14 * sc; xx += len / 2;
        if (xx + len / 2 > 325) break;
        const [bx, bz] = W([xx, 45 + 1.6 + 2.1 * sc + (xx > 138 && xx < 217 ? 13 : 0)]);
        yachts[0].push([bx, WATER_Y + 0.5 * sc, bz, Math.PI / 2, sc]); wins.push([bx, WATER_Y + 0.5 * sc, bz, Math.PI / 2, sc, 0]);
        xx += len / 2 + 6;
      }
      for (let zz = 110; zz < 235; zz += 0) {
        const sc = 2.2 + rnd() * 1.2, len = 14 * sc; zz += len / 2;
        if (zz + len / 2 > 238) break;
        const [bx, bz] = W([416 - 2.1 * sc - 1.6, zz]);
        yachts[0].push([bx, WATER_Y + 0.5 * sc, bz, 0, sc]); wins.push([bx, WATER_Y + 0.5 * sc, bz, 0, sc, 0]);
        zz += len / 2 + 6;
      }
      add(mergeGeometries(piers), Lam({ color: 0x5a4636 }));
      const hullMat = Lam({ vertexColors: true });
      const yGeo = [yachtGeo(0), yachtGeo(1)];
      yGeo.forEach((geo, v) => inst(geo, hullMat, yachts[v]));
      const winGeo = [yachtWin(0), yachtWin(1)];
      const lit = [];
      for (const v of [0, 1]) {
        const list = wins.filter((w) => w[5] === v);
        inst(winGeo[v], new THREE.MeshBasicMaterial({ color: 0xffffff }), list, () => { const on = rnd() < 0.55; const c = on ? new THREE.Color(1, 0.72, 0.42).multiplyScalar(2.2) : new THREE.Color(0.03, 0.04, 0.06); lit.push(on); return c; });
        list.forEach((w, k) => { if (lit[lit.length - list.length + k]) streaks.push([w[0], w[2], 1, 0.7, 0.4, 1.2 * w[4], 9 + 5 * w[4]]); });
      }
      // masts get a white anchor light
      const mastLights = yachts[1].map(([x, y, z, , sc]) => { const b = new THREE.SphereGeometry(0.12 * sc + 0.05, 6, 4); b.translate(x, y + 15.4 * sc, z); return strip(nonIdx(b), ['position']); });
      if (mastLights.length) add(mergeGeometries(mastLights), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 1, 1).multiplyScalar(3) }));

      // palms + quay lamps around the harbour and pool
      const palms = [], qLamps = [], qBulbs = [];
      const okLand = (x, z, minD) => this.distTrack(x, z) > minD && !stands.some(([sx, sz]) => Math.hypot(x - sx, z - sz) < 22);
      for (let e = 0; e < harborW.length; e++) {
        const [ax, az] = harborW[e], [bx, bz] = harborW[(e + 1) % harborW.length], len = Math.hypot(bx - ax, bz - az);
        // outward normal (polygon is clockwise in x/z) -> test which side is outside
        let nx = (bz - az) / len, nz = -(bx - ax) / len;
        if (inPoly((ax + bx) / 2 + nx * 2, (az + bz) / 2 + nz * 2, harborW)) { nx = -nx; nz = -nz; }
        for (let d = 8; d < len - 4; d += 15) {
          const x = ax + (bx - ax) * d / len + nx * 4.5, z = az + (bz - az) * d / len + nz * 4.5;
          if (okLand(x, z, WALL + 3)) palms.push([x, 0, z, rnd() * 6.28, 0.85 + rnd() * 0.35]);
          const lx = ax + (bx - ax) * (d + 7) / len + nx * 1.6, lz = az + (bz - az) * (d + 7) / len + nz * 1.6;
          if (d + 7 < len && okLand(lx, lz, WALL + 2)) {
            const p = new THREE.CylinderGeometry(0.07, 0.1, 4, 6); p.translate(lx, 2, lz); qLamps.push(strip(nonIdx(p), ['position', 'normal']));
            const b = new THREE.SphereGeometry(0.28, 8, 6); b.translate(lx, 4.15, lz); qBulbs.push(strip(nonIdx(b), ['position']));
            streaks.push([lx - nx * 1.6 - nx * 0.5, lz - nz * 1.6 - nz * 0.5, 1, 0.8, 0.55, 1.6, 22]);
          }
        }
      }
      for (let k = 0; k < 6; k++) { const [x, z] = W([POOL[0] + 4 + k * 12, POOL[1] - 3.5]); if (okLand(x, z, WALL + 2)) palms.push([x, 0, z, rnd() * 6.28, 0.9 + rnd() * 0.3]); }
      for (let i = 10; i < 200; i += 18) { const [x, z] = at(i, -eastOf(i) * (WALL + 5.5)); palms.push([x, 0, z, rnd() * 6.28, 0.9 + rnd() * 0.3]); }
      add(mergeGeometries(qLamps), steel);
      add(mergeGeometries(qBulbs), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.85, 0.6).multiplyScalar(3) }));
      const [trunk, crown, leafMat] = palmGeo();
      inst(trunk, Lam({ color: 0x6b5641 }), palms);
      inst(crown, leafMat, palms, () => new THREE.Color().setHSL(0.27 + rnd() * 0.05, 0.45, 0.24 + rnd() * 0.08));
      this._palms = palms.length;
    }

    // ---------------------------------------------------------------- city
    this.buildCity(g, env, { stands, streaks });

    // ---------------------------------------------------------------- light reflections on the water (always stretched toward the camera)
    {
      const base = new THREE.PlaneGeometry(1, 1);
      const geo = new THREE.InstancedBufferGeometry();
      geo.index = base.index; geo.attributes.position = base.attributes.position; geo.attributes.uv = base.attributes.uv;
      const n = streaks.length, P = new Float32Array(n * 3), C = new Float32Array(n * 3), Z = new Float32Array(n * 3);
      streaks.forEach(([x, z, r, gg, b, w, l], i) => { P.set([x, WATER_Y + 0.03, z], i * 3); C.set([r, gg, b], i * 3); Z.set([w, l, rnd() * 100], i * 3); });
      geo.setAttribute('iPos', new THREE.InstancedBufferAttribute(P, 3)); geo.setAttribute('iCol', new THREE.InstancedBufferAttribute(C, 3)); geo.setAttribute('iSize', new THREE.InstancedBufferAttribute(Z, 3));
      geo.instanceCount = n;
      this.streakU = { value: 0 };
      const mat = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: true,
        uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { time: { value: 0 } }]),
        vertexShader: `attribute vec3 iPos; attribute vec3 iCol; attribute vec3 iSize; varying vec2 vUv; varying vec3 vCol; varying float vSeed;
          #include <fog_pars_vertex>
          void main(){ vUv = uv; vCol = iCol; vSeed = iSize.z;
            vec2 toCam = cameraPosition.xz - iPos.xz; float dc = length(toCam); toCam /= max(dc, 1e-3);
            vec2 perp = vec2(-toCam.y, toCam.x);
            float len = min(iSize.y * (0.6 + 0.4 * clamp(dc / 120.0, 0.0, 1.0)), dc * 0.8);
            vec2 p = iPos.xz + perp * position.x * iSize.x + toCam * (position.y + 0.5) * len;
            vec4 mvPosition = modelViewMatrix * vec4(p.x, iPos.y, p.y, 1.0);
            gl_Position = projectionMatrix * mvPosition;
            #include <fog_vertex>
          }`,
        fragmentShader: `uniform float time; varying vec2 vUv; varying vec3 vCol; varying float vSeed;
          #include <fog_pars_fragment>
          void main(){
            float along = vUv.y, across = abs(vUv.x - 0.5) * 2.0;
            float ripple = 0.55 + 0.45 * sin(along * 38.0 - time * 2.3 + vSeed) * sin(along * 13.0 + time * 1.1 + vSeed * 2.0);
            float a = (1.0 - along) * (1.0 - along) * (1.0 - across * across) * ripple;
            gl_FragColor = vec4(vCol * a * 0.9, 1.0);
            #include <fog_fragment>
          }`,
      });
      this.streakU = mat.uniforms.time;
      const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; m.renderOrder = 2; g.add(m);
    }

    scene.add(g);
    this.group = g;
  }

  distTrack(x, z) { let b = 1e18; for (let i = 0; i < this.N; i += 2) { const dx = x - this.px[i], dz = z - this.pz[i], d = dx * dx + dz * dz; if (d < b) b = d; } return Math.sqrt(b); }

  // ---------------------------------------------------------------- city: tall Monaco-style blocks on the hill, Istanbul skyline beyond
  buildCity(g, env, { stands, streaks }) {
    const N = this.N;
    let seed = 777; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const occ = new Set(), CELL = 4;
    const cells = (cx, cz, w, d, yaw) => {
      const out = [], c = Math.cos(yaw), s = Math.sin(yaw);
      for (let a = -w / 2; a <= w / 2 + 0.01; a += 2.5) for (let b = -d / 2; b <= d / 2 + 0.01; b += 2.5) {
        const x = cx + a * c + b * s, z = cz - a * s + b * c; out.push(Math.floor(x / CELL) + ',' + Math.floor(z / CELL));
      }
      return out;
    };
    const onLand = (x, z) => x < SEA_E + OX - 34 && z > SEA_S + OZ + 8 && !inPoly(x, z, harborW) && polyDist(x, z, harborW) > 7 &&
      !(x > POOL[0] + OX - 8 && x < POOL[2] + OX + 8 && z > POOL[1] + OZ - 8 && z < POOL[3] + OZ + 8);
    const free = (cx, cz, w, d, yaw, minD) => {
      if (cells(cx, cz, w, d, yaw).some((k) => occ.has(k))) return false;
      const c = Math.cos(yaw), s = Math.sin(yaw);
      for (const [a, b] of [[-w / 2, -d / 2], [w / 2, -d / 2], [-w / 2, d / 2], [w / 2, d / 2], [0, 0]]) {
        const x = cx + a * c + b * s, z = cz - a * s + b * c;
        if (!onLand(x, z) || this.distTrack(x, z) < minD) return false;
      }
      for (const [sx, sz] of stands) if (Math.hypot(cx - sx, cz - sz) < 30) return false;
      return true;
    };
    const mark = (cx, cz, w, d, yaw) => { for (const k of cells(cx, cz, w + 2, d + 2, yaw)) occ.add(k); };

    // ---- facade textures
    const facade = (kind) => {
      const S = 512, bay = 128;
      const mk = (draw) => { const c = document.createElement('canvas'); c.width = c.height = S; draw(c.getContext('2d')); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t; };
      const lit = [];
      for (let i = 0; i < 16; i++) lit.push(rnd() < (kind === 'mod' ? 0.4 : 0.5) ? (rnd() < 0.18 ? 'tv' : 'warm') : null);
      const map = mk((x) => {
        x.fillStyle = '#ebe6de'; x.fillRect(0, 0, S, S);
        for (let k = 0; k < 900; k++) { x.fillStyle = `rgba(0,0,0,${rnd() * 0.06})`; x.fillRect(rnd() * S, rnd() * S, 3 + rnd() * 10, 3 + rnd() * 10); }
        for (let fy = 0; fy < 4; fy++) for (let bx = 0; bx < 4; bx++) {
          const X = bx * bay, Yf = fy * bay;
          if (kind === 'mod') { x.fillStyle = '#1b222c'; x.fillRect(X, Yf + 18, bay, 84); x.fillStyle = '#e8e8e4'; x.fillRect(X, Yf + 100, bay, 10); x.fillStyle = '#9aa4ae'; x.fillRect(X + bay - 3, Yf + 18, 3, 84); x.strokeStyle = '#d0d0cc'; x.lineWidth = 2; x.beginPath(); x.moveTo(X, Yf + 78); x.lineTo(X + bay, Yf + 78); x.stroke(); continue; }
          if (kind === 'old') {
            x.fillStyle = 'rgba(0,0,0,.12)'; for (let l = 0; l < bay; l += 9) x.fillRect(X, Yf + l, bay, 2);
            x.fillStyle = '#2a3b31'; x.fillRect(X + 22, Yf + 22, 18, 82); x.fillRect(X + 88, Yf + 22, 18, 82);
            x.fillStyle = '#20242a'; x.fillRect(X + 42, Yf + 22, 44, 82);
            x.fillStyle = '#f4efe4'; x.fillRect(X + 40, Yf + 20, 48, 4); x.fillRect(X + 62, Yf + 22, 3, 82);
            continue;
          }
          x.fillStyle = '#f7f4ee'; x.fillRect(X + 28, Yf + 16, 72, 84);
          x.fillStyle = '#1e232b'; x.fillRect(X + 33, Yf + 21, 62, 74);
          x.fillStyle = '#f7f4ee'; x.fillRect(X + 62, Yf + 21, 4, 74);
          if ((bx + fy) % 2 === 0 && fy < 3) {
            x.fillStyle = '#cfc8bc'; x.fillRect(X + 10, Yf + 100, 108, 8);
            x.strokeStyle = '#3a3a3a'; x.lineWidth = 2; x.strokeRect(X + 12, Yf + 74, 104, 26);
            for (let r = X + 20; r < X + 116; r += 10) { x.beginPath(); x.moveTo(r, Yf + 76); x.lineTo(r, Yf + 100); x.stroke(); }
          }
        }
      });
      const em = mk((x) => {
        x.fillStyle = '#000'; x.fillRect(0, 0, S, S);
        for (let fy = 0; fy < 4; fy++) for (let bx = 0; bx < 4; bx++) {
          const L = lit[fy * 4 + bx]; if (!L) continue;
          x.fillStyle = L === 'tv' ? '#7f9cff' : `rgb(255,${180 + rnd() * 40 | 0},${100 + rnd() * 40 | 0})`;
          const X = bx * bay, Yf = fy * bay;
          if (kind === 'mod') x.fillRect(X + 4, Yf + 22, bay - 8, 76);
          else if (kind === 'old') x.fillRect(X + 44, Yf + 24, 40, 78);
          else { x.fillRect(X + 33, Yf + 21, 28, 74); x.fillRect(X + 67, Yf + 21, 28, 74); }
        }
      });
      return { map, em };
    };
    const kinds = { apt: facade('apt'), old: facade('old'), mod: facade('mod') };
    const palettes = { apt: ['#f0e6d2', '#ead2ad', '#e7c7a0', '#efd1c6', '#f3e7c2', '#e2d6c2', '#f6eadb', '#d9b496', '#ecdcb0'], old: ['#c98f5e', '#b5734c', '#e0c9a3', '#b9584a', '#e3b98a', '#d8c4dd'], mod: ['#c9d3dc', '#aab6c2', '#dfe3e6', '#93a3b2'] };
    const geos = { apt: [], old: [], mod: [] }, roofs = [], shops = [];

    // ---- shop atlas
    const NAMES = ['CORNER SHOP', 'PHARMACY', 'CAFE', 'PASTRIES', 'BAGELS', 'BARBER', 'DINER', 'TEA HOUSE'];
    const SIGN = ['#1f6f3c', '#c0262d', '#2b2b2b', '#b3541e', '#8a1c1c', '#1d4f8a', '#6b2a6b', '#7a4a1a'];
    const atlas = (() => {
      const c = document.createElement('canvas'); c.width = 1024; c.height = 256; const x = c.getContext('2d');
      NAMES.forEach((n, i) => {
        const X = i * 128;
        x.fillStyle = '#111'; x.fillRect(X, 0, 128, 256);
        x.fillStyle = SIGN[i]; x.fillRect(X + 2, 6, 124, 62);
        x.fillStyle = i === 1 ? '#fff' : '#ffe9b0'; x.font = `bold ${n.length > 6 ? 21 : 26}px sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(n, X + 64, 38);
        const gr = x.createLinearGradient(0, 80, 0, 240); gr.addColorStop(0, '#ffd89a'); gr.addColorStop(1, '#c78a45');
        x.fillStyle = gr; x.fillRect(X + 8, 84, 72, 150); x.fillStyle = '#3a2a1c'; x.fillRect(X + 88, 96, 32, 140);
        x.fillStyle = 'rgba(0,0,0,.35)'; for (let k = 0; k < 4; k++) x.fillRect(X + 12 + k * 18, 140 + (k % 2) * 30, 10, 30);
      });
      x.fillStyle = '#0b0b0b'; x.fillRect(0, 250, 1024, 6);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
    })();

    const col = new THREE.Color();
    const addBox = (list, w, h, d, cx, cy, cz, yaw, color, uvFn) => {
      const b = new THREE.BoxGeometry(w, h, d).toNonIndexed();
      const uv = b.attributes.uv; if (uvFn) uvFn(uv);
      b.translate(0, cy, 0); b.rotateY(yaw); b.translate(cx, 0, cz);
      tint(b, col.set(color));
      list.push(b);
    };
    // non-indexed box: 6 faces x 6 verts in order px, nx, py, ny, pz, nz
    const facadeUV = (w, h, d) => (uv) => {
      const off = (rnd() * 4 | 0) * 0.25;
      for (let f = 0; f < 6; f++) for (let k = 0; k < 6; k++) {
        const i = f * 6 + k;
        if (f === 2 || f === 3) { uv.setXY(i, 0.01, 0.99); continue; }
        const width = f < 2 ? d : w;
        uv.setXY(i, uv.getX(i) * width / 12 + off, uv.getY(i) * h / 12);
      }
    };
    const building = (cx, cz, w, d, floors, yaw, kind, shop, base = 0) => {
      const h = floors * 3.1 + 1.2;
      const pal = palettes[kind], color = pal[rnd() * pal.length | 0];
      addBox(geos[kind], w, h, d, cx, base + h / 2, cz, yaw, color, facadeUV(w, h, d));
      const c = Math.cos(yaw), s = Math.sin(yaw);
      const at = (a, b) => [cx + a * c + b * s, cz - a * s + b * c];
      const r = rnd();
      if (kind !== 'mod' && r < 0.45) {
        const cone = new THREE.ConeGeometry(1, 1, 4).toNonIndexed(); cone.rotateY(Math.PI / 4); cone.scale(w * 0.72, 2.2 + w * 0.08, d * 0.72);
        cone.translate(0, base + h + 1.1 + w * 0.04, 0); cone.rotateY(yaw); cone.translate(cx, 0, cz);
        tint(cone, col.set(rnd() < 0.8 ? '#9a4c30' : '#6b6f74')); cone.deleteAttribute('uv'); roofs.push(cone);
      } else {
        addBox(roofs, w + 0.4, 0.6, d + 0.4, cx, base + h + 0.3, cz, yaw, '#4a4a4f');
        if (rnd() < 0.7) { const [x, z] = at((rnd() - 0.5) * w * 0.5, (rnd() - 0.5) * d * 0.5); addBox(roofs, 1.6, 1.4, 1.6, x, base + h + 1.3, z, yaw, '#d9d6cf'); }
        if (rnd() < 0.6) { const [x, z] = at((rnd() - 0.5) * w * 0.7, (rnd() - 0.5) * d * 0.7); addBox(roofs, 0.12, 4, 0.12, x, base + h + 2.6, z, 0, '#2a2a2a'); }
      }
      roofs.forEach((q) => { if (q.attributes.uv) q.deleteAttribute('uv'); });
      if (shop) {
        const k = rnd() * 8 | 0, sw = Math.min(w * 0.8, 9);
        const [x, z] = at((rnd() - 0.5) * (w - sw) * 0.6, d / 2 + 0.2);
        addBox(shops, sw, 3.3, 0.4, x, 1.75, z, yaw, '#ffffff', (uv) => {
          for (let f = 0; f < 6; f++) for (let q = 0; q < 6; q++) {
            const i = f * 6 + q;
            if (f === 4) uv.setXY(i, (k + uv.getX(i)) / 8, uv.getY(i)); else uv.setXY(i, (k + 0.5) / 8, 0.005);
          }
        });
      }
    };
    // Monaco-ish: blocks get taller the further up the hill (north) they stand
    const hill = (z) => Math.max(0, Math.min(1, (z - OZ - 240) / 380));

    // ---- landmarks first (reserve space)
    const mosques = [], towers = [];
    const tryMosque = (lx, lz, k, n) => { const [x, z] = W([lx, lz]); if (free(x, z, 46 * k, 46 * k, 0, WALL + 14)) { mark(x, z, 46 * k, 46 * k, 0); mosques.push([x, z, k, n]); return true; } return false; };
    tryMosque(150, 560, 1.3, 4); tryMosque(-260, 380, 1.1, 2); tryMosque(470, 640, 1.2, 4); tryMosque(-120, 760, 1.5, 4);
    { const [x, z] = W([-120, 470]); if (free(x, z, 20, 20, 0, WALL + 8)) { mark(x, z, 20, 20, 0); towers.push([x, z, 52]); } }

    // casino on the outside of the casino-square bend: cream beaux-arts block with two towers and a dome
    const extra = { cream: [], lead: [] };
    {
      const i = 690, s = this.k[i] > 0 ? 1 : -1, yaw = Math.atan2(-s * this.tz[i], -s * -this.tx[i]);
      const off = WALL + 3.4 + 14, cx = this.px[i] + this.tz[i] * s * off, cz = this.pz[i] - this.tx[i] * s * off;
      if (free(cx, cz, 50, 22, yaw, WALL + 3)) {
        mark(cx, cz, 50, 22, yaw);
        const c = Math.cos(yaw), sn = Math.sin(yaw), P = (a, b) => [cx + a * c + b * sn, cz - a * sn + b * c];
        addBox(geos.old, 50, 16, 22, cx, 8, cz, yaw, '#efe0c0', facadeUV(50, 16, 22));
        for (const a of [-22, 22]) { const [x, z] = P(a, 6); addBox(geos.old, 7, 24, 7, x, 12, z, yaw, '#f2e4c6', facadeUV(7, 24, 7)); const cn = new THREE.ConeGeometry(5.2, 6, 4).toNonIndexed(); cn.rotateY(Math.PI / 4 + yaw); cn.translate(x, 27, z); extra.lead.push(strip(cn, ['position', 'normal'])); }
        const [x, z] = P(0, 0); const d = new THREE.SphereGeometry(7, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2).toNonIndexed(); d.scale(1, 0.8, 1); d.translate(x, 16, z); extra.lead.push(strip(d, ['position', 'normal']));
        const [fx, fz] = P(0, 11.6); const lamp = new THREE.BoxGeometry(30, 1.2, 0.3).toNonIndexed(); lamp.rotateY(yaw); lamp.translate(fx, 6.2, fz); extra.cream.push(strip(lamp, ['position']));
      }
    }
    // hotels on top of the tunnel
    for (const [i, len, floors] of this.hotels) {
      const yaw = Math.atan2(this.tx[i], this.tz[i]) + Math.PI / 2, wid = 2 * WALL + 12;
      addBox(geos.mod, len, floors * 3.1, wid, this.px[i] - this.tz[i] * this.seaSide * 3, 7.6 + floors * 1.55, this.pz[i] + this.tx[i] * this.seaSide * 3, yaw, '#e9eef2', facadeUV(len, floors * 3.1, wid));
      mark(this.px[i], this.pz[i], len, wid, yaw);
    }

    // ---- frontage rows along both sides of the circuit
    for (const side of [1, -1]) for (const row of [0, 1]) {
      let i = Math.floor(rnd() * 10);
      while (i < N) {
        const w = 10 + rnd() * 9, d = 10 + rnd() * 6;
        const nx = this.tz[i], nz = -this.tx[i];
        const off = WALL + 3.6 + d / 2 + row * (d + 3 + rnd() * 4);
        const cx = this.px[i] + nx * side * off, cz = this.pz[i] + nz * side * off;
        const yaw = Math.atan2(-side * nx, -side * nz);
        const kind = rnd() < 0.6 ? 'apt' : rnd() < 0.55 ? 'old' : 'mod';
        const floors = (row ? 6 + (rnd() * 6 | 0) : (kind === 'old' ? 4 : 5) + (rnd() * 4 | 0)) + Math.round(hill(cz) * 7);
        if (free(cx, cz, w, d, yaw, WALL + 2.8)) { mark(cx, cz, w, d, yaw); building(cx, cz, w, d, kind === 'mod' ? floors + 4 : floors, yaw, kind, row === 0 && rnd() < 0.65 && (i < TUNNEL[0] - 25 || i > TUNNEL[1] + 25)); }
        i += Math.round(w + 1 + rnd() * 2);
      }
    }
    // ---- infill blocks (land only)
    const [bx0, bz0] = W([-420, SEA_S + 10]), [bx1, bz1] = W([SEA_E - 10, 900]);
    for (let x = bx0; x < bx1; x += 18) for (let z = bz0; z < bz1; z += 18) {
      const cx = x + (rnd() - 0.5) * 6, cz = z + (rnd() - 0.5) * 6, w = 11 + rnd() * 8, d = 11 + rnd() * 8, yaw = (rnd() * 4 | 0) * Math.PI / 2 + (rnd() - 0.5) * 0.2;
      if (!free(cx, cz, w, d, yaw, WALL + 9)) continue;
      mark(cx, cz, w, d, yaw);
      const kind = rnd() < 0.5 ? 'apt' : rnd() < 0.4 ? 'old' : 'mod';
      building(cx, cz, w, d, (kind === 'mod' ? 9 : 5) + (rnd() * 7 | 0) + Math.round(hill(cz) * 12), yaw, kind, false);
    }
    // ---- landward skyline ring (west / north only, the east is the strait)
    const [ccx, ccz] = W([260, 220]);
    for (let k = 0; k < 150; k++) {
      const a = Math.PI * 0.45 + (k / 150) * Math.PI * 1.15, r = 620 + rnd() * 280;
      const cx = ccx + Math.cos(a) * r, cz = ccz + Math.sin(a) * r;
      if (cx > SEA_E + OX - 20 || cz < SEA_S + OZ + 10) continue;
      building(cx, cz, 18 + rnd() * 20, 16 + rnd() * 14, 10 + (rnd() * 18 | 0), -a, rnd() < 0.55 ? 'mod' : 'apt', false);
    }

    // ---- merge into a few draw calls (Lambert: these cover most of the screen and do not need PBR)
    for (const k of ['apt', 'old', 'mod']) {
      if (!geos[k].length) continue;
      const m = new THREE.MeshLambertMaterial({ map: kinds[k].map, emissiveMap: kinds[k].em, emissive: 0xffffff, emissiveIntensity: 1.25, vertexColors: true });
      const mesh = new THREE.Mesh(mergeGeometries(geos[k].map((q) => strip(q, ['position', 'normal', 'uv', 'color']))), m); mesh.matrixAutoUpdate = false; g.add(mesh);
    }
    if (roofs.length) g.add(new THREE.Mesh(mergeGeometries(roofs.map((q) => strip(q, ['position', 'normal', 'color']))), new THREE.MeshLambertMaterial({ vertexColors: true })));
    if (shops.length) {
      shops.forEach((q) => q.deleteAttribute('color'));
      g.add(new THREE.Mesh(mergeGeometries(shops), new THREE.MeshBasicMaterial({ map: atlas, color: new THREE.Color(1.5, 1.5, 1.5) })));
    }
    if (extra.lead.length) g.add(new THREE.Mesh(mergeGeometries(extra.lead), new THREE.MeshStandardMaterial({ color: 0x6f8a86, metalness: 0.6, roughness: 0.45, envMap: env })));
    if (extra.cream.length) g.add(new THREE.Mesh(mergeGeometries(extra.cream), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.85, 0.6).multiplyScalar(2.4) })));

    // ---- the Asian shore across the strait: hazy lit skyline, no fog so it reads as a silhouette
    {
      const far = [], lights = [];
      const [sx] = W([1450, 0]);
      for (let z = OZ - 1300; z < OZ + 1900; z += 26 + rnd() * 30) {
        const w = 22 + rnd() * 36, h = 8 + rnd() * rnd() * 70, x = sx + rnd() * 160;
        addBox(far, w, h, 26, x, h / 2, z, Math.PI / 2 + (rnd() - 0.5) * 0.3, rnd() < 0.5 ? '#8a8fa0' : '#a09486', facadeUV(w, h, 26));
        if (rnd() < 0.5) streaks.push([sx - 40, z, 1, 0.75, 0.45, 6, 160]);
      }
      const m = new THREE.MeshLambertMaterial({ map: kinds.apt.map, emissiveMap: kinds.apt.em, emissive: 0xffffff, emissiveIntensity: 0.9, vertexColors: true, fog: false, color: 0x4a4658 });
      g.add(new THREE.Mesh(mergeGeometries(far.map((q) => strip(q, ['position', 'normal', 'uv', 'color']))), m));
      // a few ferries
      for (let k = 0; k < 7; k++) {
        const [x, z] = W([SEA_E + 140 + rnd() * 600, -300 + rnd() * 1500]);
        const b = new THREE.BoxGeometry(6, 2.2, 28); b.translate(x, WATER_Y + 1.1, z); lights.push(strip(nonIdx(b), ['position']));
        streaks.push([x, z, 1, 0.85, 0.6, 5, 60]);
      }
      g.add(new THREE.Mesh(mergeGeometries(lights), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.85, 0.6).multiplyScalar(1.8) })));
    }
    const [bA, bB] = [W([SEA_E + 60, 1150]), W([1440, 1330])];
    buildLandmarks(g, env, { mosques: mosques.concat([[...W([1380, 420]), 1.6, 4], [...W([1400, 980]), 1.3, 2]]), towers, bridge: [bA[0], bA[1], bB[0], bB[1]] });
    // bridge lights reflect in the strait
    for (let k = 0; k <= 12; k++) { const t = k / 12; streaks.push([bA[0] + (bB[0] - bA[0]) * t, bA[1] + (bB[1] - bA[1]) * t, 1, 0.85, 0.6, 5, 120]); }
  }
}

// ------------------------------------------------------------------ props
// yacht hull + superstructure, 14 m long along +z, waterline at y = -0.5 (unit scale). v=1 is a sailboat with a mast
function yachtGeo(v) {
  const parts = [];
  const hull = new THREE.BoxGeometry(4.2, 2.2, 14, 2, 2, 10).toNonIndexed(), p = hull.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i); const z = p.getZ(i), t = (z + 7) / 14, bow = Math.max(0, (t - 0.5) / 0.5);
    x *= 1 - 0.88 * bow * bow; if (y < 0) { x *= 0.6; y += bow * 0.8; } else y += bow * bow * 0.45;
    p.setXYZ(i, x, y, z);
  }
  hull.computeVertexNormals();
  parts.push(tint(strip(hull, ['position', 'normal']), 0xf2f2f0));
  const band = new THREE.BoxGeometry(4.26, 0.28, 9).toNonIndexed(); band.translate(0, 0.62, -1.6); parts.push(tint(strip(band, ['position', 'normal']), v ? 0x1a2a4a : 0x23262b));
  if (v === 0) {
    const c1 = new THREE.BoxGeometry(3.3, 1.3, 7.4).toNonIndexed(); c1.translate(0, 1.75, -1.6); parts.push(tint(strip(c1, ['position', 'normal']), 0xf5f5f3));
    const c2 = new THREE.BoxGeometry(2.6, 1.05, 4.2).toNonIndexed(); c2.translate(0, 2.9, -2.4); parts.push(tint(strip(c2, ['position', 'normal']), 0xf0f0ee));
    const arch = new THREE.BoxGeometry(0.2, 1.4, 0.2).toNonIndexed(); arch.translate(0, 4.1, -2.2); parts.push(tint(strip(arch, ['position', 'normal']), 0xdedede));
  } else {
    const c1 = new THREE.BoxGeometry(2.4, 0.6, 4.4).toNonIndexed(); c1.translate(0, 1.4, -0.6); parts.push(tint(strip(c1, ['position', 'normal']), 0xeeeeea));
    const mast = new THREE.CylinderGeometry(0.06, 0.09, 15, 5).toNonIndexed(); mast.translate(0, 8.4, 0.8); parts.push(tint(strip(mast, ['position', 'normal']), 0xc8c8c8));
    const boom = new THREE.BoxGeometry(0.1, 0.1, 5).toNonIndexed(); boom.translate(0, 2.3, -1.6); parts.push(tint(strip(boom, ['position', 'normal']), 0x8a8a8a));
  }
  return mergeGeometries(parts);
}
function yachtWin(v) {
  const g = v === 0 ? new THREE.BoxGeometry(3.36, 0.42, 6.2) : new THREE.BoxGeometry(2.46, 0.22, 3.4);
  g.translate(0, v === 0 ? 1.85 : 1.45, v === 0 ? -1.5 : -0.6);
  return strip(g.toNonIndexed(), ['position']);
}
function palmGeo() {
  const trunk = new THREE.CylinderGeometry(0.15, 0.24, 7.2, 6, 6).toNonIndexed(), p = trunk.attributes.position;
  for (let i = 0; i < p.count; i++) { const y = p.getY(i) + 3.6, t = y / 7.2; p.setXYZ(i, p.getX(i) + t * t * 0.9, y, p.getZ(i)); }
  trunk.computeVertexNormals();
  const fronds = [];
  for (let k = 0; k < 9; k++) {
    const f = new THREE.PlaneGeometry(1, 1, 1, 6).toNonIndexed(), q = f.attributes.position, uv = f.attributes.uv;
    const droop = 0.9 + (k % 3) * 0.35, L = 3.3 + (k % 2) * 0.5;
    for (let i = 0; i < q.count; i++) {
      const t = q.getY(i) + 0.5, w = q.getX(i) * 1.1 * (1 - 0.65 * t) * Math.min(1, t * 6 + 0.25);
      q.setXYZ(i, w, 0.5 * t * L - droop * t * t * L * 0.55, t * L);
      uv.setXY(i, uv.getX(i), t);
    }
    f.rotateX(-0.15); f.rotateY(k / 9 * Math.PI * 2 + (k % 2) * 0.2); f.translate(0.9, 7.15, 0);
    fronds.push(strip(f, ['position', 'uv']));
  }
  const crown = mergeGeometries(fronds); crown.computeVertexNormals();
  const tex = canvasTex(64, 256, (c, w, h) => {
    c.clearRect(0, 0, w, h); c.strokeStyle = '#fff'; c.lineCap = 'round';
    c.lineWidth = 3; c.beginPath(); c.moveTo(w / 2, h); c.lineTo(w / 2, 0); c.stroke();
    c.lineWidth = 2.2;
    for (let y = 6; y < h - 4; y += 6) for (const s of [-1, 1]) { c.beginPath(); c.moveTo(w / 2, h - y); c.lineTo(w / 2 + s * (w / 2 - 2), h - y - 16); c.stroke(); }
  }, { repeat: false, aniso: 4 });
  const mat = new THREE.MeshLambertMaterial({ map: tex, alphaTest: 0.4, side: THREE.DoubleSide });
  return [strip(trunk, ['position', 'normal']), crown, mat];
}
