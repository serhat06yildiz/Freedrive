// Where things stand has to be worked out for every picture, but most of the world stands still. three.js would multiply
// the matrices of all two thousand meshes each time, because it takes every group for moved; here a thing is worked out
// again only if its own matrix differs from last time or something above it has moved, and what is hidden is left alone.
import * as THREE from 'three';

let cam = null;
const base = THREE.Object3D.prototype.updateMatrixWorld;
function walk(o, force) {
  if (o.updateMatrixWorld !== base && !o.isScene) { o.updateMatrixWorld(force); return; }      // cameras have more to do
  let need = force || o.matrixWorldNeedsUpdate || o._par !== o.parent; if (o.matrixAutoUpdate) o.updateMatrix();
  const e = o.matrix.elements; let l = o._old; if (!l) { l = o._old = new Float64Array(16); need = true; }
  if (!need) for (let i = 0; i < 16; i++) if (l[i] !== e[i]) { need = true; break; }
  if (need) { for (let i = 0; i < 16; i++) l[i] = e[i]; o._par = o.parent; if (o.matrixWorldAutoUpdate) { if (o.parent) o.matrixWorld.multiplyMatrices(o.parent.matrixWorld, o.matrix); else o.matrixWorld.copy(o.matrix); } }
  // which of its models a vehicle shows is settled here, before its children are placed: three.js would do it only while drawing, and the model just chosen would
  // stand for one picture where it was last seen
  if (o.isLOD && cam) { o.autoUpdate = false; o.update(cam); }
  o.matrixWorldNeedsUpdate = false; const c = o.children;
  for (let i = 0; i < c.length; i++) { const k = c[i]; if (!k.visible) { if (need) k._late = true; continue; } if (k._late) { k._late = false; walk(k, true); } else walk(k, need); }
}
export function quicken(scene, camera) { cam = camera; scene.updateMatrixWorld = function (force) { walk(this, !!force); }; }
