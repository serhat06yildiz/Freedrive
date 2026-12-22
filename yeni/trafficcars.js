import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { loadModel, loadLevels } from './glb.js';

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
  const root = new THREE.LOD(), mats = { paint, dark: TM.dark, light: TM.light, lamps: TM.lamps, rest: TM.rest };
  [geo, ...geo.far].forEach((G, i) => {
    const lv = new THREE.Group(); lv.matrixAutoUpdate = false;
    for (const k of Object.keys(mats)) { const g = k === 'lamps' && taxi ? G.lampsTaxi : G[k]; if (g) { const mesh = new THREE.Mesh(g, mats[k]); mesh.matrixAutoUpdate = false; lv.add(mesh); } }
    root.addLevel(lv, [0, 32, 95][i], 0.08);
  });
  return { root, wheels: [], kind: 'car', len: 4.4, wid: 1.8, mass: (def.phys && def.phys.m) || 1300, circles: [[1.2, 1.05], [-1.2, 1.05]] };
}
async function trafficGeo(def, env) {
  if (!LOD[def.id]) LOD[def.id] = loadModel(new URL(`../models/${def.id}_lod.json`, import.meta.url).href);
  const [src, far] = await Promise.all([LOD[def.id], loadLevels(new URL(`../models/${def.id}_far.json`, import.meta.url).href).catch(() => [])]);
  if (!TM.dark) {
    TM.dark = new THREE.MeshLambertMaterial({ color: 0x15171b });
    TM.rest = new THREE.MeshLambertMaterial({ vertexColors: true });      // far away: everything that is neither paint nor lamp
    TM.light = new THREE.MeshStandardMaterial({ color: 0xb8bcc2, metalness: 0.8, roughness: 0.35, envMap: env });
    TM.lamps = new THREE.MeshBasicMaterial({ vertexColors: true });       // head, tail and roof-sign lamps in one mesh
  }
  const pick = (n) => (/^paint|accent/.test(n) ? 'paint' : /^(chrome|rim|disc|caliper|plate)/.test(n) ? 'light' : /^(head|lens|amber)/.test(n) ? 'head' : /^tail/.test(n) ? 'tail' : 'dark');
  const lists = { paint: [], dark: [], light: [], head: [], tail: [] };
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
  for (const [z, f] of [[W.f, 1], [W.r, 0]]) for (const sx of [1, -1]) {
    const M = new THREE.Matrix4().makeTranslation(sx * W.track, W.R, z).multiply(new THREE.Matrix4().makeScale(sx, 1, 1));
    add(wheel, M); if (cal) add(cal, M);
  }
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
  const out = {}, tint = (g, c) => { const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set(c, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k); return g; };
  for (const k of ['paint', 'dark', 'light']) if (lists[k].length) out[k] = mergeGeometries(lists[k]);
  const lamps = [...lists.head.map((g) => tint(g, LAMPC.head)), ...lists.tail.map((g) => tint(g, LAMPC.tail))];
  const sign = tint(new THREE.BoxGeometry(0.55, 0.16, 0.22).toNonIndexed().translate(0, (def.glass && def.glass.roof || 1.35) + 0.08, -0.2), LAMPC.sign);
  if (lamps.length) out.lamps = mergeGeometries(lamps); out.lampsTaxi = mergeGeometries([...lamps, sign]);
  const share = (o) => { for (const g of Object.values(o)) { g.computeBoundingSphere(); g.userData.shared = true; } };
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

