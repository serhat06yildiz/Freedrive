import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

// Models are built in Blender (blender/*.py), quantized with gltfpack and shipped as base64 GLB inside a .json file,
// so they can be served from anywhere that serves JSON. Decoded here and handed to GLTFLoader.parse.
const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
// Models by others (models/real, made smaller by src/bake86.mjs.txt) come with their textures, as they are. Back to metres, each shape in the axes of the part it belongs to
export async function loadGlb(url) {
  const r = await fetch(url); if (!r.ok) throw new Error(url + ' ' + r.status); const { scene } = await loader.parseAsync(await r.arrayBuffer(), ''), L = []; scene.traverse((o) => { if (o.isMesh) L.push(o); });
  for (const o of L) {
    const s = o.geometry, g = new THREE.BufferGeometry(); for (const [k, n] of [['position', 3], ['normal', 3], ['uv', 2], ['color', 3]]) { const a = s.attributes[k]; if (!a) continue; const f = new Float32Array(a.count * n); for (let i = 0; i < a.count; i++) for (let j = 0; j < n; j++) f[i * n + j] = a.getComponent(i, j); g.setAttribute(k, new THREE.BufferAttribute(f, n)); }
    g.setIndex(s.index); o.updateMatrix(); g.applyMatrix4(o.matrix); o.position.set(0, 0, 0); o.quaternion.identity(); o.scale.set(1, 1, 1); g.computeBoundingSphere(); o.geometry = g; s.dispose(); for (const k of ['map', 'normalMap', 'roughnessMap', 'emissiveMap']) if (o.material[k]) o.material[k].anisotropy = 4; }
  const sh = scene.getObjectByName('shadow'); if (sh) { const q = sh.children[0].geometry; for (const k of ['normal', 'uv', 'color']) q.deleteAttribute(k); scene.userData.shadow = q; sh.removeFromParent(); } return scene;
}
export async function loadModel(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(url + ' ' + r.status);
  const { glb, lines, shadow } = await r.json();
  const s = atob(glb), bin = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) bin[i] = s.charCodeAt(i);
  const g = await loader.parseAsync(bin.buffer, '');
  if (lines) g.scene.userData.lines = lines;
  if (shadow) g.scene.userData.shadow = unpackGeo(shadow);
  return g.scene;
}
// small geometries made by src/lod_gen.mjs.txt: positions as int16 (1/8000 m), normals as int8, 16-bit indices, all base64
const bytes = (t) => { const s = atob(t), b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b.buffer; };
export function unpackGeo(e) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(new Int16Array(bytes(e.p)), (v) => v / 8000), 3));
  if (e.n) g.setAttribute('normal', new THREE.BufferAttribute(Float32Array.from(new Int8Array(bytes(e.n)), (v) => v / 127), 3));
  g.setIndex(new THREE.BufferAttribute(new Uint16Array(bytes(e.i)), 1));
  return g;
}
export async function loadLevels(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(url + ' ' + r.status);
  return (await r.json()).levels.map((l) => Object.fromEntries(Object.entries(l).map(([k, e]) => [k, unpackGeo(e)])));
}
