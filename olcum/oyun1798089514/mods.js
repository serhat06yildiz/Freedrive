// User car mods: the player picks a .glb/.gltf from their own device; it is parsed in the browser, fitted onto the
// selected car's chassis and kept in this browser's IndexedDB. Nothing is uploaded anywhere.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const CDN = 'https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/libs/';
let loader = null;
function getLoader(renderer) {
  if (loader) return loader;
  loader = new GLTFLoader();
  try { const d = new DRACOLoader(); d.setDecoderPath(CDN + 'draco/gltf/'); loader.setDRACOLoader(d); } catch (e) { /* optional */ }
  try { const k = new KTX2Loader(); k.setTranscoderPath(CDN + 'basis/'); if (renderer) k.detectSupport(renderer); loader.setKTX2Loader(k); } catch (e) { /* optional */ }
  loader.setMeshoptDecoder(MeshoptDecoder);
  return loader;
}
export async function parseModel(buf, renderer) {
  const g = await getLoader(renderer).parseAsync(buf, '');
  let tris = 0;
  g.scene.traverse((o) => { if (o.isMesh) { const gg = o.geometry; tris += (gg.index ? gg.index.count : gg.attributes.position.count) / 3; } });
  return { scene: g.scene, animations: g.animations || [], tris: Math.round(tris) };
}

// ---------------------------------------------------------------- IndexedDB (one record per car id)
const DB = 'sd-mods', ST = 'cars';
function db() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(ST);
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
async function tx(mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction(ST, mode), s = t.objectStore(ST), r = fn(s);
    t.oncomplete = () => res(r && r.result); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
  });
}
export const modSave = (id, rec) => tx('readwrite', (s) => s.put(rec, id));
export const modDelete = (id) => tx('readwrite', (s) => s.delete(id));
export async function modLoadAll() {
  try {
    const d = await db();
    return await new Promise((res) => {
      const out = {}, t = d.transaction(ST, 'readonly'), c = t.objectStore(ST).openCursor();
      c.onsuccess = () => { const cur = c.result; if (cur) { out[cur.key] = cur.value; cur.continue(); } else res(out); };
      c.onerror = () => res(out);
    });
  } catch (e) { return {}; }
}

// ---------------------------------------------------------------- fitting a foreign model onto a chassis
const WHEEL = /wheel|tire|tyre|(^|[^a-z])rims?([^a-z]|$)|jant|lastik|teker|felge|reifen|rueda|llanta|roue|pneu/i;
const NOT_WHEEL = /steer|direksiyon|spare|yedek|lenkrad|volante/i;
const TAIL = /tail.?l|brake.?l|stop.?l|rear.?l(ight|amp)|taillight|brakelight|fren|stop_|_stop/i;
const HEAD = /head.?l(ight|amp)|front.?l(ight|amp)|headlight|^far_|_far\b/i;
const chainName = (o) => { let s = '', p = o; for (let i = 0; i < 4 && p; i++, p = p.parent) s += ' ' + (p.name || ''); return s + ' ' + [].concat(o.material || []).map((m) => m.name || '').join(' '); };

// def: car definition (wheel positions, body length); returns the same shape buildCar() does
export function fitCustom(entry, def, env, gameWheelSrc, tailMat, headMat) {
  const Wd = def.wheels, st = def.body.stations;
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const orient = new THREE.Group(); body.add(orient);
  const model = entry.scene.clone(true);
  orient.add(model);
  root.updateMatrixWorld(true);
  let box = new THREE.Box3().setFromObject(model, true), sz = box.getSize(new THREE.Vector3());
  if (sz.y > sz.x * 1.2 && sz.y > sz.z * 1.2) { orient.rotation.x = -Math.PI / 2; }          // Z-up export
  root.updateMatrixWorld(true); box.setFromObject(model, true); box.getSize(sz);
  if (sz.x > sz.z * 1.1) orient.rotation.y = Math.PI / 2;                                    // length along x
  if (entry.flip) orient.rotation.y += Math.PI;
  root.updateMatrixWorld(true); box.setFromObject(model, true); box.getSize(sz);
  const len = sz.z;

  // find wheel meshes and group them into the four corners
  const meshes = []; model.traverse((o) => { if (o.isMesh) meshes.push(o); });
  const centre = box.getCenter(new THREE.Vector3());
  const corners = { fl: [], fr: [], rl: [], rr: [] };
  let bad = false;
  for (const m of meshes) {
    const n = chainName(m);
    if (!WHEEL.test(n) || NOT_WHEEL.test(n)) continue;
    const b = new THREE.Box3().setFromObject(m, true), s = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3());
    if (s.z > len * 0.4 || s.x > sz.x * 0.6) { bad = true; continue; }                    // one mesh for all wheels
    const k = (c.z > centre.z ? 'f' : 'r') + (c.x > centre.x ? 'l' : 'r');
    corners[k].push({ m, c });
  }
  let four = !bad && Object.values(corners).every((l) => l.length);
  if (!four) {
    // no usable names: look for round, ground-touching parts near the four corners
    for (const k in corners) corners[k] = [];
    const H = sz.y, W = sz.x;
    const isWheel = (b) => {
      const s = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3());
      return s.y > 0.25 * H && s.y < 0.65 * H && Math.abs(s.y - s.z) < 0.25 * s.y && s.x < 0.8 * s.y &&
        b.min.y < box.min.y + 0.1 * H && Math.abs(c.x - centre.x) > 0.2 * W && Math.abs(c.z - centre.z) > 0.18 * len;
    };
    // meshes that hold all four wheels at once (merged by material): cut them into corner pieces first
    const zone = (v) => v.y < box.min.y + 0.6 * H && Math.abs(v.x - centre.x) > 0.22 * W && Math.abs(v.z - centre.z) > 0.15 * len;
    const v = new THREE.Vector3();
    for (const m of meshes.slice()) {
      const pos = m.geometry.attributes.position; if (!pos || pos.count < 24) continue;
      let all = true;
      for (let i = 0; i < pos.count; i += Math.max(1, pos.count >> 9)) { v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld); if (!zone(v)) { all = false; break; } }
      if (!all) continue;
      const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry, P = g.attributes.position, parts = {};
      for (let t = 0; t < P.count; t += 3) {
        v.fromBufferAttribute(P, t).applyMatrix4(m.matrixWorld);
        const key = (v.z > centre.z ? 'f' : 'r') + (v.x > centre.x ? 'l' : 'r');
        (parts[key] = parts[key] || []).push(t);
      }
      if (Object.keys(parts).length < 2) continue;
      for (const [key, tris] of Object.entries(parts)) {
        const ng = new THREE.BufferGeometry();
        for (const [name, a] of Object.entries(g.attributes)) {
          const arr = new a.array.constructor(tris.length * 3 * a.itemSize);
          tris.forEach((t, i) => { for (let j = 0; j < 3; j++) for (let q = 0; q < a.itemSize; q++) arr[(i * 3 + j) * a.itemSize + q] = a.getComponent(t + j, q); });
          ng.setAttribute(name, new THREE.BufferAttribute(arr, a.itemSize, a.normalized));
        }
        const piece = new THREE.Mesh(ng, m.material); piece.name = m.name + '_' + key;
        piece.position.copy(m.position); piece.quaternion.copy(m.quaternion); piece.scale.copy(m.scale);
        m.parent.add(piece); meshes.push(piece);
      }
      m.parent.remove(m); meshes.splice(meshes.indexOf(m), 1);
    }
    root.updateMatrixWorld(true);
    // highest node in the tree that still looks like one wheel
    const take = new Set();
    model.traverse((o) => {
      if (o === model) return;
      for (let p = o.parent; p && p !== model; p = p.parent) if (take.has(p)) return;
      const b = new THREE.Box3().setFromObject(o, true); if (b.isEmpty()) return;
      if (isWheel(b)) take.add(o);
    });
    for (const o of take) {
      const c = new THREE.Box3().setFromObject(o, true).getCenter(new THREE.Vector3());
      corners[(c.z > centre.z ? 'f' : 'r') + (c.x > centre.x ? 'l' : 'r')].push({ m: o, c });
    }
    // rims, tyres and brake discs that are separate parts: anything small whose centre sits in a found wheel
    for (const k in corners) if (corners[k].length) {
      const bb = new THREE.Box3(); for (const { m } of corners[k]) bb.expandByObject(m, true);
      const r = bb.getSize(new THREE.Vector3()).y * 0.5, cc = bb.getCenter(new THREE.Vector3());
      for (const m of meshes) {
        if (corners[k].some((q) => q.m === m || q.m.getObjectById(m.id))) continue;
        const b = new THREE.Box3().setFromObject(m, true), c = b.getCenter(new THREE.Vector3()), s = b.getSize(new THREE.Vector3());
        if (c.distanceTo(cc) < r * 0.5 && s.y <= r * 2.1 && s.z <= r * 2.1) corners[k].push({ m, c });
      }
    }
    four = Object.values(corners).every((l) => l.length);
  }
  const mean = (l) => l.reduce((a, q) => a.add(q.c), new THREE.Vector3()).multiplyScalar(1 / l.length);

  // scale: wheelbase to wheelbase if the wheels were found, otherwise overall length to body length
  let scale, wb = 0, axleMid = centre.z;
  if (four) {
    const zf = (mean(corners.fl).z + mean(corners.fr).z) / 2, zr = (mean(corners.rl).z + mean(corners.rr).z) / 2;
    wb = zf - zr; axleMid = (zf + zr) / 2;
  }
  const bodyLen = st[st.length - 1][0] - st[0][0];
  scale = wb > len * 0.35 ? (Wd.f - Wd.r) / wb : bodyLen / len;
  scale *= entry.scale || 1;
  orient.scale.setScalar(scale);
  orient.position.set(-centre.x * scale, -box.min.y * scale + (entry.lift || 0), (Wd.f + Wd.r) / 2 - axleMid * scale);
  root.updateMatrixWorld(true);

  // lights: whatever the author named as head/tail lamps follows the game's brake and headlight state
  model.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true; o.receiveShadow = false; o.frustumCulled = true;
    o.material = [].concat(o.material).map((m) => {
      if (!m) return m;
      // refraction (transmission) re-renders the whole scene for every car: plain tinted glass instead
      if (m.isMeshPhysicalMaterial && m.transmission > 0) {
        m = m.clone(); m.transmission = 0; m.transparent = true; m.opacity = Math.min(m.opacity, 0.35); m.depthWrite = false; m.roughness = Math.min(m.roughness, 0.1);
      }
      if (m.isMeshStandardMaterial && !m.envMap) { m.envMap = env; m.envMapIntensity = m.envMapIntensity ?? 1; }
      return m;
    });
    if (o.material.length === 1) o.material = o.material[0];
    if (o.material.transparent) o.renderOrder = 2;
    const n = chainName(o);
    if (TAIL.test(n)) o.material = tailMat; else if (HEAD.test(n)) o.material = headMat;
  });

  const wheels = [];
  const useOwn = four && !entry.gameWheels;
  if (useOwn) {
    // re-hang the model's own wheels on pivots so they spin and steer
    for (const [k, front] of [['fl', true], ['fr', true], ['rl', false], ['rr', false]]) {
      const bb = new THREE.Box3(); for (const { m } of corners[k]) bb.expandByObject(m, true);
      const c = root.worldToLocal(bb.getCenter(new THREE.Vector3()));
      const pivot = new THREE.Group(); pivot.position.copy(c); root.add(pivot);
      const spin = new THREE.Group(); pivot.add(spin);
      root.updateMatrixWorld(true);
      for (const { m } of corners[k]) spin.attach(m);
      wheels.push({ pivot, spin, front });
    }
  } else {
    if (four || bad) for (const l of Object.values(corners)) for (const { m } of l) m.visible = false;
    for (const [z, front] of [[Wd.f, true], [Wd.r, false]]) for (const sx of [1, -1]) {
      const pivot = new THREE.Group(); pivot.position.set(sx * Wd.track, Wd.R, z); root.add(pivot);
      const spin = new THREE.Group(); pivot.add(spin);
      const w = gameWheelSrc(); spin.add(w); if (sx < 0) w.scale.x = -1;
      wheels.push({ pivot, spin, front });
    }
  }
  // the model's own animations (pop-up lamps, spoilers...) follow the headlight switch
  let mixer = null, acts = [];
  if (entry.animations && entry.animations.length) {
    mixer = new THREE.AnimationMixer(model);
    for (const clip of entry.animations) {
      const a = mixer.clipAction(clip); a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true;
      a.timeScale = clip.duration > 1.2 ? clip.duration / 1.0 : 1;   // long showcase clips play in about a second
      acts.push(a);
    }
  }
  const lights = (on, instant) => {
    for (const a of acts) {
      const fwd = on !== !!entry.animRev, d = a.getClip().duration;
      a.play(); a.paused = false;
      a.timeScale = Math.abs(a.timeScale) * (fwd ? 1 : -1);
      if (instant) a.time = fwd ? d : 0;
    }
    if (instant && mixer) mixer.update(0);
  };
  return { root, body, wheels, four, useOwn, scale, len: len * scale, mixer, lights, anims: acts.length };
}
