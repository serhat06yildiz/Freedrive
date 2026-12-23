import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { loadModel, loadLevels } from './glb.js';

// ---------------------------------------------------------------- present-day traffic
// Our own designs and names, one per everyday class. They exist only as traffic models (src/car3_modern.py.txt builds them).
export const MODERN = {
  kirlangic: { id: 'kirlangic', name: 'Kırlangıç', cls: 'küçük hatchback', wheels: { f: 1.29, r: -1.27, R: 0.325, track: 0.762 }, phys: { m: 1120 }, front: 2.075, rear: -1.955, wid: 1.744, glass: { roof: 1.472 } },
  turna: { id: 'turna', name: 'Turna', cls: 'sedan', wheels: { f: 1.39, r: -1.32, R: 0.335, track: 0.785 }, phys: { m: 1390 }, front: 2.295, rear: -2.395, wid: 1.8, glass: { roof: 1.446 } },
  toygar: { id: 'toygar', name: 'Toygar', cls: 'station', wheels: { f: 1.42, r: -1.38, R: 0.34, track: 0.79 }, phys: { m: 1520 }, front: 2.305, rear: -2.395, wid: 1.816, glass: { roof: 1.488 } },
  keklik: { id: 'keklik', name: 'Keklik', cls: 'küçük SUV', wheels: { f: 1.33, r: -1.28, R: 0.35, track: 0.778 }, phys: { m: 1340 }, front: 2.14, rear: -2.105, wid: 1.78, glass: { roof: 1.612 } },
  balaban: { id: 'balaban', name: 'Balaban', cls: 'yedi kişilik SUV', wheels: { f: 1.45, r: -1.39, R: 0.375, track: 0.812 }, phys: { m: 1880 }, front: 2.29, rear: -2.385, wid: 1.86, glass: { roof: 1.735 } },
  meltem: { id: 'meltem', name: 'Meltem E', cls: 'elektrikli', wheels: { f: 1.46, r: -1.44, R: 0.35, track: 0.8 }, phys: { m: 1920 }, front: 2.31, rear: -2.375, wid: 1.85, glass: { roof: 1.44 } },
  leylek: { id: 'leylek', name: 'Leylek', cls: 'hafif ticari', wheels: { f: 1.38, r: -1.36, R: 0.325, track: 0.775 }, phys: { m: 1450 }, front: 2.17, rear: -2.225, wid: 1.8, glass: { roof: 1.845 } },
  lodos: { id: 'lodos', name: 'Lodos', cls: 'çift kabin pikap', wheels: { f: 1.62, r: -1.5, R: 0.39, track: 0.8 }, phys: { m: 2100 }, front: 2.445, rear: -2.785, wid: 1.824, glass: { roof: 1.785 } },
  turac: { id: 'turac', name: 'Turaç', cls: 'panelvan', wheels: { f: 1.9, r: -1.76, R: 0.35, track: 0.855 }, phys: { m: 2300 }, front: 2.765, rear: -2.87, wid: 1.99, glass: { roof: 2.44 } },
  turacm: { id: 'turacm', name: 'Turaç minibüs', cls: 'minibüs', wheels: { f: 1.9, r: -1.76, R: 0.35, track: 0.855 }, phys: { m: 3100 }, front: 2.765, rear: -2.87, wid: 1.99, glass: { roof: 2.44 } },
};
// how often each class turns up on the road, and what it is usually painted
const MIX = ['turna', 'kirlangic', 'keklik', 'turna', 'leylek', 'balaban', 'meltem', 'kirlangic', 'toygar', 'keklik', 'turna', 'lodos', 'kirlangic', 'balaban', 'leylek', 'meltem', 'keklik', 'turna', 'old', 'kirlangic', 'old', 'toygar', 'keklik', 'old'];
const COMMON = [0xeceded, 0xeceded, 0xeceded, 0x9da1a5, 0x9da1a5, 0x5a5e63, 0x5a5e63, 0x16181b, 0x16181b, 0x1f3a66, 0x8f1c20, 0x3f5568, 0xb9b3a4];
const OWN = { keklik: [0xc9702a, 0x4f6b52, 0x2f6f86], kirlangic: [0xb3231f, 0xd0a12c, 0x2f77a8], leylek: [0xeceded, 0xeceded, 0x9da1a5], lodos: [0xeceded, 0x5a5e63, 0x3d4a3a], meltem: [0xeceded, 0x6f8896, 0x16181b], toygar: [0x4d5f55] };
const hash = (i) => ((Math.imul(i + 1, 2654435761) >>> 0) >>> 9);
export function streetPick(i) {          // number -> which car, which colour
  const h = hash(i), id = MIX[h % MIX.length], own = OWN[id]; const c = own && h % 5 < 2 ? own[(h >> 5) % own.length] : COMMON[(h >> 4) % COMMON.length]; return { id, color: c };
}

// ---------------------------------------------------------------- light traffic cars
// The traffic uses simplified copies of the game's car models (models/<id>_lod.json, ~8% of the triangles) merged into five
// meshes per car, wheels included and not spinning: a handful of draw calls per car instead of dozens.
const LOD = {};
const TM = {};
// The meshes of each model are made once and shared by every car that uses it ; only the paint differs.
const TCARS = {}, TPAINT = new Map(), LAMPC = { head: [2.6, 2.47, 2.21], tail: [1.5, 0.12, 0.075], sign: [1.8, 1.62, 0.9] };
export async function makeTrafficCar(def, color, env, taxi) {
  const geo = await (TCARS[def.id] ??= trafficGeo(def, env));
  let paint = TPAINT.get(color); if (!paint) TPAINT.set(color, paint = new THREE.MeshStandardMaterial({ color, metalness: 0.3, roughness: 0.35, envMap: env, envMapIntensity: 0.9 }));
  // three levels by distance from the camera: ~8000, ~2200 and ~500 triangles (models/<id>_far.json)
  const lit = [], lights = (v) => { for (const m of lit) m.material = v ? TM.lamps : TM.off; };      // parked cars stand with their lamps off
  const root = new THREE.LOD(), wheels = [], mats = { shade: TM.shade, paint, dark: TM.dark, glass: TM.glass, light: TM.light, lamps: TM.lamps, rest: TM.rest };
  [geo, ...geo.far].forEach((G, i) => {
    const lv = new THREE.Group(); lv.matrixAutoUpdate = false;
    for (const k of Object.keys(mats)) { const g = k === 'lamps' && taxi ? G.lampsTaxi : k === 'shade' ? i < 2 && geo.shade : G[k]; if (g) { const mesh = new THREE.Mesh(g, mats[k]); mesh.matrixAutoUpdate = false; lv.add(mesh); if (k === 'lamps') lit.push(mesh); } }
    // close by the wheels are meshes of their own and turn
    if (!i && geo.wheel) for (const [z, front] of [[def.wheels.f, true], [def.wheels.r, false]]) for (const sx of [0, 1]) {
      const pivot = new THREE.Group(), spin = new THREE.Mesh(geo.wheel[sx], TM.wheel); pivot.position.set(sx ? -def.wheels.track : def.wheels.track, def.wheels.R, z); pivot.add(spin); lv.add(pivot); wheels.push({ pivot, spin, front });
    }
    root.addLevel(lv, [0, 32, 95][i], 0.08);
  });
  const m = (def.phys && def.phys.m) || 1300, o = { root, lights, wheels, kind: 'car', len: 4.4, wid: 1.8, mass: m, circles: [[1.2, 1.05], [-1.2, 1.05]] };
  if (def.front) {
    const L = def.front - def.rear, r = def.wid / 2 + 0.12, n = L > 5 ? 4 : 3; o.len = L; o.wid = def.wid; o.circles = [];
    for (let k = 0; k < n; k++) o.circles.push([def.front + 0.04 - r - (L + 0.08 - 2 * r) * k / (n - 1), r]);
  }
  return o;
}
// a soft dark patch on the ground under a vehicle
let shadeTex = null;
function shadeMat() {
  if (!shadeTex) {
    const c = document.createElement('canvas'), W = 64, H = 128; c.width = W; c.height = H; const g = c.getContext('2d'), d = g.createImageData(W, H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const u = Math.max(0, 1 - Math.min(x + 0.5, W - x - 0.5) / 15), v = Math.max(0, 1 - Math.min(y + 0.5, H - y - 0.5) / 15), q = Math.max(0, 1 - Math.hypot(u, v)); d.data[(y * W + x) * 4 + 3] = 178 * q * q * (3 - 2 * q); }
    g.putImageData(d, 0, 0); shadeTex = new THREE.CanvasTexture(c);
  }
  return new THREE.MeshBasicMaterial({ color: 0x000000, alphaMap: null, map: shadeTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
}
export const shadeGeo = (front, rear, wid) => { const g = new THREE.PlaneGeometry(wid + 0.62, front - rear + 0.62).rotateX(-Math.PI / 2).translate(0, 0.015, (front + rear) / 2); g.userData.shared = true; return g; };
export const shade = () => (TM.shade ??= shadeMat());
async function trafficGeo(def, env) {
  if (!LOD[def.id]) LOD[def.id] = loadModel(new URL(`../models/${def.id}_lod.json`, import.meta.url).href);
  const [src, far] = await Promise.all([LOD[def.id], loadLevels(new URL(`../models/${def.id}_far.json`, import.meta.url).href).catch(() => [])]);
  if (!TM.dark) {
    TM.dark = new THREE.MeshLambertMaterial({ color: 0x15171b });
    TM.rest = new THREE.MeshLambertMaterial({ vertexColors: true });      // far away: everything that is neither paint nor lamp
    TM.glass = new THREE.MeshStandardMaterial({ color: 0x20282e, metalness: 0.55, roughness: 0.07, envMap: env, envMapIntensity: 0.9 });
    TM.light = new THREE.MeshStandardMaterial({ color: 0xb8bcc2, metalness: 0.8, roughness: 0.35, envMap: env });
    shade(); TM.wheel = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.45, roughness: 0.42, envMap: env });
    TM.off = new THREE.MeshLambertMaterial({ vertexColors: true, color: 0x505050 });
    TM.lamps = new THREE.MeshBasicMaterial({ vertexColors: true });       // head, tail and roof-sign lamps in one mesh
  }
  const pick = (n) => (/^paint|accent/.test(n) ? 'paint' : /^(chrome|rim|disc|caliper|plate)/.test(n) ? 'light' : /^(head|lens|amber)/.test(n) ? 'head' : /^sign/.test(n) ? 'sign' : /^tail/.test(n) ? 'tail' : n === 'glass' ? 'glass' : 'dark');
  const lists = { paint: [], dark: [], glass: [], light: [], head: [], tail: [], sign: [] };
  const find = (name) => { let o = null; src.traverse((m) => { if (!o && m.name === name) o = m; }); return o; };
  const body = find('body'), wheel = find('wheel'), cal = find('caliper');
  const W = def.wheels;
  const add = (obj, M) => {
    obj.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(obj.matrixWorld).invert();
    obj.traverse((m) => {
      if (!m.isMesh) return;
      const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      for (const k of Object.keys(g.attributes)) {
        if (k !== 'position' && k !== 'normal') { g.deleteAttribute(k); continue; }
        // quantized (int16) attributes would clamp once transformed: expand to float first
        const at = g.attributes[k], f = new Float32Array(at.count * 3);
        for (let i = 0; i < at.count; i++) for (let c = 0; c < 3; c++) f[i * 3 + c] = at.getComponent(i, c);
        g.setAttribute(k, new THREE.BufferAttribute(f, 3));
      }
      const mm = new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld).premultiply(M);
      g.applyMatrix4(mm);
      if (mm.determinant() < 0) { const p = g.attributes.position.array, n = g.attributes.normal.array; for (let i = 0; i < p.length; i += 9) for (let k = 0; k < 3; k++) { let t = p[i + 3 + k]; p[i + 3 + k] = p[i + 6 + k]; p[i + 6 + k] = t; t = n[i + 3 + k]; n[i + 3 + k] = n[i + 6 + k]; n[i + 6 + k] = t; } }
      lists[pick((m.material.name || '').replace(/\.\d+$/, ''))].push(g);
    });
  };
  add(body, new THREE.Matrix4());
    const tint = (g, c) => { const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set(c, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k); return g; };
  const own = {};                                   // the wheel: tyre dark, rim bright, in one mesh for each side
  if (W && wheel) own.wheel = [1, -1].map((sx) => {
    const keep = {}; for (const k of Object.keys(lists)) { keep[k] = lists[k]; lists[k] = []; }
    add(wheel, new THREE.Matrix4().makeScale(sx, 1, 1)); if (cal) add(cal, new THREE.Matrix4().makeScale(sx, 1, 1));
    const g = mergeGeometries([...lists.dark.map((q) => tint(q, [0.0065, 0.007, 0.008])), ...lists.light.map((q) => tint(q, [0.31, 0.325, 0.35]))]); Object.assign(lists, keep); return g;
  });
  // lamps: whatever lens sits at the front shines white, at the back red (the source names lenses loosely)
  {
    const lens = lists.head.concat(lists.tail), front = [], back = [];
    for (const g of lens) {
      const p = g.attributes.position.array, n = g.attributes.normal.array, fP = [], fN = [], bP = [], bN = [];
      for (let i = 0; i < p.length; i += 9) {
        const zc = (p[i + 2] + p[i + 5] + p[i + 8]) / 3, P2 = zc > 0 ? fP : bP, N2 = zc > 0 ? fN : bN;
        for (let k = 0; k < 9; k++) { P2.push(p[i + k]); N2.push(n[i + k]); }
      }
      const mk = (P2, N2, list) => { if (!P2.length) return; const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(P2, 3)); q.setAttribute('normal', new THREE.Float32BufferAttribute(N2, 3)); list.push(q); };
      mk(fP, fN, front); mk(bP, bN, back);
    }
    lists.head = front; lists.tail = back;
  }
  const out = own.wheel ? { wheel: own.wheel } : {};
  for (const k of ['paint', 'dark', 'glass', 'light']) if (lists[k].length) out[k] = mergeGeometries(lists[k]);
  const lamps = [...lists.sign.map((g) => tint(g, LAMPC.sign)), ...lists.head.map((g) => tint(g, LAMPC.head)), ...lists.tail.map((g) => tint(g, LAMPC.tail))];
  const sign = tint(new THREE.BoxGeometry(0.55, 0.16, 0.22).toNonIndexed().translate(0, (def.glass && def.glass.roof || 1.35) + 0.08, -0.2), LAMPC.sign);
  if (lamps.length) out.lamps = mergeGeometries(lamps); out.lampsTaxi = mergeGeometries([...lamps, sign]);
  { const L = def.front ? [def.front, def.rear, def.wid] : [2.15, -2.15, 1.75]; if (!def.noShade) out.shade = shadeGeo(...L); }
  const share = (o) => { for (const g of Object.values(o).flat()) { g.computeBoundingSphere(); g.userData.shared = true; } };
  share(out);
  out.far = far.map((l) => {
    const o = {}, T = (k, c) => l[k] && tint(l[k].toNonIndexed(), c), join = (a) => { a = a.filter(Boolean); return a.length ? mergeGeometries(a) : null; };
    if (l.paint) o.paint = l.paint;
    const rest = join([T('dark', [0.0075, 0.0086, 0.011]), T('light', [0.36, 0.38, 0.41])]), lm = [T('head', LAMPC.head), T('tail', LAMPC.tail)], lp = join(lm);
    if (rest) o.rest = rest; if (lp) o.lamps = lp; o.lampsTaxi = join([...lm, sign]);
    share(o); return o;
  });
  return out;
}

