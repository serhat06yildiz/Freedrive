// Heavy and utility traffic: city bus, articulated lorry, box truck, minibus (dolmuş), panel van.
// Generic, unbranded designs built from boxes with painted canvas textures; one merged mesh per material.
// Every vehicle reports its length, mass and a chain of collision circles so the traffic code can push it around.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const M = {};
function mats(env) {
  if (M.dark) return M;
  M.dark = new THREE.MeshLambertMaterial({ color: 0x17191d });
  M.lamps = new THREE.MeshBasicMaterial({ vertexColors: true });      // every lamp of a vehicle in one mesh, the colour is in the vertices
  M.wheel = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.35, roughness: 0.55, envMap: env });
  M.glass = new THREE.MeshStandardMaterial({ color: 0x1c252c, metalness: 0.2, roughness: 0.08, envMap: env, envMapIntensity: 1.2 });
  M.head = { lamp: [2.6, 2.52, 2.34] };
  M.tail = { lamp: [1.6, 0.096, 0.064] };
  M.amber = { lamp: [1.6, 0.88, 0.08] };
  M.sign = { lamp: [1.7, 1.05, 0.2] };
  M.chrome = new THREE.MeshStandardMaterial({ color: 0xd8dade, metalness: 0.9, roughness: 0.25, envMap: env });
  M.mats = {};
  return M;
}
// a body material with a painted livery canvas (u along the body, v up)
function livery(key, env, draw) {
  if (M.mats[key]) return M.mats[key];
  const c = document.createElement('canvas'); c.width = 512; c.height = 128;
  draw(c.getContext('2d'), 512, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return (M.mats[key] = new THREE.MeshStandardMaterial({ map: t, metalness: 0.25, roughness: 0.4, envMap: env, envMapIntensity: 0.8 }));
}
const solid = (col) => (g, w, h) => { g.fillStyle = col; g.fillRect(0, 0, w, h); };

const tint = (g, c) => { const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set(c, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
const WHEELS = new Map();
function wheelGeo(R, w) {       // tyre and rim as one mesh, shared by all wheels of that size
  const k = R + '|' + w; let g = WHEELS.get(k);
  if (!g) { g = mergeGeometries([tint(new THREE.CylinderGeometry(R, R, w, 14).rotateZ(Math.PI / 2), [0.006, 0.006, 0.007]), tint(new THREE.CylinderGeometry(R * 0.6, R * 0.6, w + 0.02, 10).rotateZ(Math.PI / 2), [0.5, 0.52, 0.55])]); g.userData.shared = true; WHEELS.set(k, g); }
  return g;
}
class Kit {
  constructor() { this.parts = new Map(); this.wheels = []; }
  box(mat, w, h, l, x, y, z, uvL = 0) {
    const g = new THREE.BoxGeometry(w, h, l);
    if (uvL) {   // side faces: map u along length
      const uv = g.attributes.uv, p = g.attributes.position;
      for (let i = 0; i < uv.count; i++) { uv.setXY(i, (p.getZ(i) + l / 2) / l, (p.getY(i) + h / 2) / h); }
    }
    g.translate(x, y, z); this.add(mat, g); return g;
  }
  add(mat, g) {
    if (mat.lamp) { g = tint(g.index ? g.toNonIndexed() : g, mat.lamp); mat = M.lamps; }
    if (!this.parts.has(mat)) this.parts.set(mat, []); this.parts.get(mat).push(g.index ? g.toNonIndexed() : g);
  }
  wheel(x, z, R, w, front) { this.wheels.push({ x, z, R, w, front }); }
  lamps(front, rear, y, w, hw = 0.32, hh = 0.16) {
    for (const s of [1, -1]) {
      this.box(M.head, hw, hh, 0.05, s * (w / 2 - hw / 2 - 0.06), y, front + 0.02);
      this.box(M.tail, hw * 0.8, hh * 1.4, 0.05, s * (w / 2 - hw * 0.4 - 0.06), y + 0.05, rear - 0.02);
      this.box(M.amber, 0.12, 0.1, 0.05, s * (w / 2 - 0.08), y - 0.14, front + 0.02);
    }
  }
  meshes() { return [...this.parts].map(([mat, list]) => { const g = mergeGeometries(list); g.userData.shared = true; return [g, mat]; }); }
}
// each design is modelled once; every further vehicle of it only gets its own transforms
const MODELS = new Map();

// ---------------------------------------------------------------- the vehicles (+z = forward, origin at ground centre)
const BUILD = {
  bus(env, i) {
    const k = new Kit(), L = 12, W = 2.55, H = 3.1;
    const body = livery('bus' + (i % 2), env, (g, w, h) => {
      g.fillStyle = i % 2 ? '#e9ecef' : '#2f74c0'; g.fillRect(0, 0, w, h);
      g.fillStyle = i % 2 ? '#c8202a' : '#f2f2f2'; g.fillRect(0, h * 0.72, w, h * 0.08);
      g.fillStyle = '#1a2229';                                          // window band
      for (let x = 0.08; x < 0.9; x += 0.115) g.fillRect(w * x, h * 0.12, w * 0.1, h * 0.38);
      g.fillRect(w * 0.88, h * 0.12, w * 0.07, h * 0.6);                // door
    });
    k.box(body, W, H - 0.35, L, 0, 0.35 + (H - 0.35) / 2, 0, L);
    k.box(M.glass, W - 0.1, 1.2, 0.06, 0, 2.15, L / 2 + 0.01);
    k.box(M.dark, W - 0.2, 0.25, 0.06, 0, 2.95, L / 2 + 0.02); k.box(M.sign, W - 0.5, 0.18, 0.04, 0, 2.95, L / 2 + 0.05);
    k.box(M.glass, W - 0.3, 0.8, 0.06, 0, 2.3, -L / 2 - 0.01);
    k.box(M.dark, W + 0.02, 0.3, 0.3, 0, 0.45, L / 2 - 0.1); k.box(M.dark, W + 0.02, 0.3, 0.3, 0, 0.45, -L / 2 + 0.1);
    k.box(M.dark, 1.6, 0.2, 2.6, 0, H + 0.05, -2);                      // roof unit
    k.lamps(L / 2, -L / 2, 0.75, W);
    for (const [z, f] of [[L / 2 - 2.6, true], [-L / 2 + 3.2, false]]) for (const s of [1, -1]) k.wheel(s * 1.05, z, 0.5, 0.32, f);
    return { k, L, W, mass: 12500 };
  },
  lorry(env, i) {      // tractor + semi trailer
    const k = new Kit(), L = 16.2, W = 2.5;
    const cab = livery('cab' + (i % 3), env, solid(['#b51e24', '#f2f3f4', '#1f3f7a'][i % 3]));
    const box = livery('trailer' + (i % 2), env, (g, w, h) => { g.fillStyle = i % 2 ? '#f4f4f2' : '#cfd3d6'; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(0,0,0,0.12)'; for (let x = 0; x < w; x += 16) g.fillRect(x, 0, 2, h); g.fillStyle = ['#1e6fbf', '#d99a1e'][i % 2]; g.fillRect(0, h * 0.82, w, h * 0.08); });
    const fz = L / 2;
    k.box(cab, W, 2.2, 2.3, 0, 1.0 + 1.1, fz - 1.15, 2.3);               // cab
    k.box(cab, W - 0.1, 0.9, 1.4, 0, 3.55, fz - 1.6);                     // sleeper roof
    k.box(M.glass, W - 0.25, 0.95, 0.06, 0, 2.55, fz + 0.01);
    k.box(M.chrome, W - 0.5, 0.7, 0.06, 0, 1.4, fz + 0.02);              // grille
    k.box(M.dark, W + 0.02, 0.35, 0.35, 0, 0.75, fz - 0.15);
    k.box(M.dark, 1.2, 0.3, 4.2, 0, 0.85, fz - 4.2);                      // chassis
    k.box(box, W + 0.04, 2.8, 12.6, 0, 1.25 + 1.4, -L / 2 + 6.3, 12.6);   // trailer box
    k.box(M.dark, W, 0.25, 12.4, 0, 1.12, -L / 2 + 6.3);
    k.lamps(fz, -L / 2, 1.0, W);
    k.wheel(1.0, fz - 1.3, 0.52, 0.32, true); k.wheel(-1.0, fz - 1.3, 0.52, 0.32, true);
    for (const z of [fz - 4.6, fz - 5.9]) for (const s of [1, -1]) k.wheel(s * 1.0, z, 0.52, 0.5, false);
    for (const z of [-L / 2 + 1.6, -L / 2 + 2.9, -L / 2 + 4.2]) for (const s of [1, -1]) k.wheel(s * 1.0, z, 0.5, 0.5, false);
    return { k, L, W, mass: 24000 };
  },
  truck(env, i) {      // rigid box truck
    const k = new Kit(), L = 8.6, W = 2.4;
    const cab = livery('tcab' + (i % 3), env, solid(['#f2f3f4', '#2c6e3f', '#e0a21a'][i % 3]));
    const box = livery('tbox', env, (g, w, h) => { g.fillStyle = '#e8e8e4'; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(0,0,0,0.1)'; for (let x = 0; x < w; x += 20) g.fillRect(x, 0, 2, h); });
    k.box(cab, W, 2.0, 2.0, 0, 0.9 + 1.0, L / 2 - 1.0, 2.0);
    k.box(M.glass, W - 0.25, 0.85, 0.06, 0, 2.3, L / 2 + 0.01);
    k.box(M.dark, W + 0.02, 0.35, 0.3, 0, 0.7, L / 2 - 0.12);
    k.box(box, W + 0.06, 2.6, 6.2, 0, 1.1 + 1.3, -L / 2 + 3.15, 6.2);
    k.box(M.dark, 1.1, 0.3, L - 0.5, 0, 0.75, 0);
    k.lamps(L / 2, -L / 2, 0.9, W);
    k.wheel(1.0, L / 2 - 1.3, 0.48, 0.3, true); k.wheel(-1.0, L / 2 - 1.3, 0.48, 0.3, true);
    for (const s of [1, -1]) k.wheel(s * 1.0, -L / 2 + 2.0, 0.48, 0.46, false);
    return { k, L, W, mass: 9000 };
  },
  minibus(env, i) {    // yellow-and-white shared taxi or white minibus
    const k = new Kit(), L = 6.6, W = 2.05, H = 2.55;
    const body = livery('mini' + (i % 2), env, (g, w, h) => {
      g.fillStyle = '#f1f1ee'; g.fillRect(0, 0, w, h);
      if (i % 2 === 0) { g.fillStyle = '#f2c200'; g.fillRect(0, 0, w, h * 0.42); }
      g.fillStyle = '#1a2229'; for (let x = 0.2; x < 0.95; x += 0.19) g.fillRect(w * x, h * 0.5, w * 0.16, h * 0.3);
    });
    k.box(body, W, H - 0.35, L - 0.8, 0, 0.35 + (H - 0.35) / 2, -0.4, L - 0.8);
    k.box(body, W, 1.15, 0.9, 0, 0.35 + 0.58, L / 2 - 0.45, 0.9);          // bonnet
    k.box(M.glass, W - 0.12, 0.85, 0.5, 0, 1.85, L / 2 - 1.05);            // raked screen
    k.box(M.dark, W + 0.02, 0.28, 0.25, 0, 0.5, L / 2 - 0.05);
    k.lamps(L / 2, -L / 2, 0.85, W, 0.3, 0.15);
    k.wheel(0.88, L / 2 - 1.15, 0.36, 0.24, true); k.wheel(-0.88, L / 2 - 1.15, 0.36, 0.24, true);
    for (const s of [1, -1]) k.wheel(s * 0.88, -L / 2 + 1.5, 0.36, 0.32, false);
    return { k, L, W, mass: 3500 };
  },
  van(env, i) {        // panel van
    const k = new Kit(), L = 5.0, W = 1.95;
    const body = livery('van' + (i % 3), env, solid(['#f2f2f0', '#c9ccd0', '#1f4f8f'][i % 3]));
    k.box(body, W, 1.75, L - 0.9, 0, 0.32 + 0.88, -0.45, L - 0.9);
    k.box(body, W, 0.95, 0.9, 0, 0.32 + 0.48, L / 2 - 0.45, 0.9);
    k.box(M.glass, W - 0.12, 0.7, 0.45, 0, 1.55, L / 2 - 1.0);
    k.box(M.glass, 0.02, 0.5, 0.8, W / 2 + 0.005, 1.6, L / 2 - 1.6); k.box(M.glass, 0.02, 0.5, 0.8, -W / 2 - 0.005, 1.6, L / 2 - 1.6);
    k.box(M.dark, W + 0.02, 0.25, 0.22, 0, 0.45, L / 2 - 0.05); k.box(M.dark, W + 0.02, 0.25, 0.22, 0, 0.45, -L / 2 + 0.05);
    k.lamps(L / 2, -L / 2, 0.8, W, 0.28, 0.14);
    for (const [z, f] of [[L / 2 - 1.0, true], [-L / 2 + 1.0, false]]) for (const s of [1, -1]) k.wheel(s * 0.84, z, 0.34, 0.22, f);
    return { k, L, W, mass: 2400 };
  },
};
export const HEAVY = Object.keys(BUILD);

// returns { root, wheels, kind, len, wid, mass, circles: [[offset along length, radius]] }
export function makeVehicle(kind, env, i = 0) {
  mats(env);
  const key = kind + '|' + (i % 6); let md = MODELS.get(key);
  if (!md) { const { k, L, W, mass } = BUILD[kind](env, i % 6); MODELS.set(key, md = { L, W, mass, meshes: k.meshes(), wheels: k.wheels }); }
  const { L, W, mass } = md, root = new THREE.Group(), wheels = [];
  for (const [g, mat] of md.meshes) { const m = new THREE.Mesh(g, mat); m.castShadow = true; m.matrixAutoUpdate = false; root.add(m); }
  for (const w of md.wheels) {
    const pivot = new THREE.Group(); pivot.position.set(w.x, w.R, w.z);
    const spin = new THREE.Mesh(wheelGeo(w.R, w.w), M.wheel); pivot.add(spin); root.add(pivot); wheels.push({ pivot, spin, front: w.front });
  }
  // a row of overlapping circles along the body
  const n = Math.max(2, Math.ceil(L / (W * 0.95))), r = W / 2 + 0.05, circles = [];
  for (let j = 0; j < n; j++) circles.push([-L / 2 + r + (L - 2 * r) * (n === 1 ? 0.5 : j / (n - 1)), r]);
  return { root, wheels, kind, len: L, wid: W, mass, circles };
}

// ---------------------------------------------------------------- being hit
// Gives a traffic vehicle record (needs x, z, psi, m, len, wid) an impulse response; while c.dyn is set the owner
// should call slide() instead of its lane logic.
export function knockable(c) {
  c.vx = c.vx || 0; c.vz = c.vz || 0; c.vr = 0;
  c.knock = (jx, jz, px, pz) => {
    const I = c.m * ((c.len || 4.4) ** 2 + (c.wid || 1.8) ** 2) / 12;
    if (!c.dyn) { c.dyn = { t: 0, rest: 0 }; c.vx = Math.sin(c.psi) * (c.v || 0); c.vz = Math.cos(c.psi) * (c.v || 0); }
    c.dyn.t = 0; c.dyn.rest = 0;
    c.vx += jx / c.m; c.vz += jz / c.m;
    const rx = px - c.x, rz = pz - c.z;
    c.vr += (rz * jx - rx * jz) / I;
  };
}
// tyres roll along the heading and scrub sideways; returns true once the vehicle has come to rest
export function slide(c, dt, wall) {
  const fx = Math.sin(c.psi), fz = Math.cos(c.psi);
  let vl = c.vx * fx + c.vz * fz, vs = c.vx * fz - c.vz * fx;
  vl -= Math.sign(vl) * Math.min(Math.abs(vl), 2.5 * dt);
  vs -= Math.sign(vs) * Math.min(Math.abs(vs), 8 * dt);
  c.vx = vl * fx + vs * fz; c.vz = vl * fz - vs * fx;
  c.vr *= Math.exp(-dt * 2.4);
  c.x += c.vx * dt; c.z += c.vz * dt; c.psi += c.vr * dt;
  if (wall) {
    for (const [off] of c.circlesA || [[0]]) {
      const cx = c.x + fx * off, cz = c.z + fz * off, w = wall(cx, cz, (c.wid || 1.8) / 2);
      if (w) { c.x += w[0] * w[2]; c.z += w[1] * w[2]; const vn = c.vx * w[0] + c.vz * w[1]; if (vn < 0) { c.vx -= 1.3 * vn * w[0]; c.vz -= 1.3 * vn * w[1]; c.vr *= 0.7; } }
    }
  }
  c.v = Math.max(0, vl);
  c.dyn.t += dt;
  const sp = Math.hypot(c.vx, c.vz);
  if (sp < 0.4 && Math.abs(c.vr) < 0.15) c.dyn.rest += dt; else c.dyn.rest = 0;
  return c.dyn.rest > 1.5;
}
