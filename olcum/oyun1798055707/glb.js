import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// Models are built in Blender (blender/*.py), quantized with gltfpack and shipped as base64 GLB inside a .json file,
// so they can be served from anywhere that serves JSON. Decoded here and handed to GLTFLoader.parse.
const loader = new GLTFLoader();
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
