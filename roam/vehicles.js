// Heavy traffic: coach, city bus, articulated lorry, box truck. Our own, unbranded designs; one merged mesh per material.
// Every vehicle reports its length, mass and a chain of collision circles so the traffic code can push it around.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { adMat, adBox, adBus } from './ads.js';
import { makeTrafficCar, shade, shadeGeo } from './trafficcars.js';

const M = {};
function mats(env) {
  if (M.dark) return M;
  M.dark = new THREE.MeshLambertMaterial({ color: 0x17191d });
  M.darkS = new THREE.MeshLambertMaterial({ color: 0x17191d, side: THREE.DoubleSide }); M.off = new THREE.MeshLambertMaterial({ vertexColors: true, color: 0x505050 });
  M.alu = new THREE.MeshStandardMaterial({ color: 0xb4b9be, metalness: 0.55, roughness: 0.45, envMap: env });
  M.lamps = new THREE.MeshBasicMaterial({ vertexColors: true });      // every lamp of a vehicle in one mesh, the colour is in the vertices
  M.wheel = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.35, roughness: 0.55, envMap: env });
  M.tail = { lamp: [1.6, 0.096, 0.064] };
  M.amber = { lamp: [1.6, 0.88, 0.08] };
  M.mats = {};
  return M;
}
const tint = (g, c) => { const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set(c, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
const WHEELS = new Map();
function wheelGeo(R, w) {       // tyre and rim as one mesh, shared by all wheels of that size
  const k = R + '|' + w; let g = WHEELS.get(k);
  if (!g) {
    const h = w / 2, V = (r, y) => new THREE.Vector2(r, y), tyre = [V(R * 0.62, h - 0.01), V(R * 0.7, h), V(R * 0.95, h - 0.012), V(R, h - 0.05), V(R, 0.05 - h), V(R * 0.95, 0.012 - h), V(R * 0.7, -h), V(R * 0.62, 0.01 - h)].reverse(), rim = [V(0.001, h - 0.03), V(R * 0.2, h - 0.035), V(R * 0.24, h - 0.085), V(R * 0.46, h - 0.095), V(R * 0.56, h - 0.02), V(R * 0.64, h - 0.004)].reverse();
    const turn = (P, s) => { const q = new THREE.LatheGeometry(P, 18); q.rotateZ(-Math.PI / 2 * s); return q; };
    const nuts = []; for (let k = 0; k < 8; k++) for (const s of [1, -1]) nuts.push(tint(new THREE.BoxGeometry(0.03, 0.035, 0.035).translate(s * (h - 0.078), Math.cos(k * Math.PI / 4) * R * 0.35, Math.sin(k * Math.PI / 4) * R * 0.35), [0.2, 0.21, 0.23]));
    g = mergeGeometries([tint(turn(tyre, 1), [0.007, 0.007, 0.008]), tint(turn(rim, 1), [0.46, 0.48, 0.5]), tint(turn(rim, -1), [0.46, 0.48, 0.5]), ...nuts]); g.userData.shared = true; WHEELS.set(k, g);
  }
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
  meshes() { return [...this.parts].map(([mat, list]) => { const g = mergeGeometries(list); g.userData.shared = true; return [g, mat]; }); }
}
// each design is modelled once; every further vehicle of it only gets its own transforms
const MODELS = new Map();

// ---------------------------------------------------------------- the vehicles (+z = forward, origin at ground centre)
// Cabs and coaches are models (models/<id>_lod.json, our own designs); what a cab pulls or carries is put together here.
const CAB = {
  boran: { id: 'boran', name: 'Mammoth', front: 1.15, rear: -1.12, wid: 2.49, glass: { roof: 3.72 }, noShade: true },
  boranc: { id: 'boranc', name: 'Mammoth C', front: 1.15, rear: -1.12, wid: 2.49, glass: { roof: 2.9 }, noShade: true },
  akbaba: { id: 'akbaba', name: 'Condor', front: 6.15, rear: -6.15, wid: 2.55, glass: { roof: 3.58 }, noShade: true },
  saka: { id: 'saka', name: 'Wren', front: 5.95, rear: -5.95, wid: 2.55, glass: { roof: 3.06 }, noShade: true },
};
// sides of a box body: plain trades, no real firm
const GOODS = [
  { base: '#eef0f1', a: '#1c5fa8', b: '#59a5dc', text: 'REMOVALS', ink: '#1c4f8c' },
  { base: '#f3f2ea', a: '#3f8f3c', b: '#9ac23c', text: 'FRESH FRUIT & VEG', ink: '#2f6f2e' },
  { base: '#24405f', a: '#e9ecef', b: '#c9d3dc', text: 'LOGISTICS', ink: '#f2f4f6', curtain: true },
  { base: '#e7e8e8', a: '#c8482a', b: '#f0a23a', text: 'PARCELS', ink: '#b23c20' },
  { base: '#8f2a26', a: '#f1efe9', b: '#d9c9b8', text: 'BUILDING SUPPLIES', ink: '#f5f1ea', curtain: true },
  { base: '#dfe2e4', a: '#9aa2a8', b: '#c0c6ca', text: '', ink: '#444' },
];
function goods(i, env, asp) {
  const G = GOODS[i % GOODS.length], key = 'mal' + (i % GOODS.length) + (asp > 3.5 ? 'u' : 'k'); if (M.mats[key]) return M.mats[key];
  const W = 1024, H = asp > 3.5 ? 256 : 400, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'), w = W, h = H;
  g.fillStyle = G.base; g.fillRect(0, 0, w, h);
  g.save(); g.beginPath(); g.moveTo(w * 0.5, h); g.bezierCurveTo(w * 0.66, h * 0.98, w * 0.76, h * 0.2, w, h * 0.05); g.lineTo(w, h * 0.42); g.bezierCurveTo(w * 0.86, h * 0.5, w * 0.8, h * 0.98, w * 0.68, h); g.fillStyle = G.a; g.fill();
  g.beginPath(); g.moveTo(w * 0.7, h); g.bezierCurveTo(w * 0.82, h * 0.96, w * 0.88, h * 0.56, w, h * 0.47); g.lineTo(w, h * 0.6); g.bezierCurveTo(w * 0.9, h * 0.66, w * 0.86, h * 0.98, w * 0.78, h); g.fillStyle = G.b; g.fill(); g.restore();
  if (G.text) { g.fillStyle = G.ink; g.textBaseline = 'middle'; let f = h * 0.34; g.font = `italic 800 ${f}px system-ui, sans-serif`; const m = g.measureText(G.text).width; if (m > w * 0.56) { f *= w * 0.56 / m; g.font = `italic 800 ${f}px system-ui, sans-serif`; } g.fillText(G.text, w * 0.06, h * 0.46); }
  if (G.curtain) { for (let x = 14; x < w; x += 33) { const l = g.createLinearGradient(x - 10, 0, x + 10, 0); l.addColorStop(0, 'rgba(0,0,0,0)'); l.addColorStop(0.5, 'rgba(0,0,0,0.13)'); l.addColorStop(1, 'rgba(255,255,255,0.05)'); g.fillStyle = l; g.fillRect(x - 10, 0, 20, h); } for (let x = 30; x < w; x += 66) { g.fillStyle = 'rgba(20,22,24,0.75)'; g.fillRect(x, h * 0.86, 5, h * 0.14); } }
  else { g.fillStyle = 'rgba(0,0,0,0.10)'; for (let x = 0; x < w; x += 41) g.fillRect(x, 0, 1.5, h); g.fillStyle = 'rgba(255,255,255,0.25)'; for (let x = 2; x < w; x += 41) g.fillRect(x, 0, 1, h); }
  const l = g.createLinearGradient(0, 0, 0, h); l.addColorStop(0, 'rgba(255,255,255,0.08)'); l.addColorStop(0.7, 'rgba(0,0,0,0)'); l.addColorStop(1, 'rgba(40,34,26,0.28)'); g.fillStyle = l; g.fillRect(0, 0, w, h);      // road dirt along the bottom
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return (M.mats[key] = new THREE.MeshStandardMaterial({ map: t, metalness: 0.15, roughness: 0.5, envMap: env, envMapIntensity: 0.7 }));
}
// the box itself: texture along both sides (readable on both), plain at the ends, an aluminium frame round it
function cargoBox(k, mat, w, h, z0, z1, y0, ad) {
  const l = z1 - z0, zc = (z0 + z1) / 2, g = new THREE.BoxGeometry(w, h, l), uv = g.attributes.uv, p = g.attributes.position, n = g.attributes.normal;
  for (let i = 0; i < uv.count; i++) { const v = (p.getY(i) + h / 2) / h; if (Math.abs(n.getX(i)) > 0.5) uv.setXY(i, n.getX(i) > 0 ? 0.5 - p.getZ(i) / l : 0.5 + p.getZ(i) / l, v); else uv.setXY(i, 0.004, 0.55 + v * 0.35); }
  if (ad) { const [q, S] = adBox(w / 2, z0, z1, y0, y0 + h, ad.c); k.add(mat, q); k.ads = S; } else { g.translate(0, y0 + h / 2, zc); k.add(mat, g); }      // hired out: a poster on both sides and on the doors
  const f = 0.07; for (const s of [1, -1]) { k.box(M.alu, f, f * 1.5, l + 0.02, s * (w / 2 - 0.012), y0 + 0.05, zc); k.box(M.alu, f, f, l + 0.02, s * (w / 2 - 0.015), y0 + h - 0.02, zc); for (const z of [z0, z1]) k.box(M.alu, f, h, f, s * (w / 2 - 0.014), y0 + h / 2, z + (z === z0 ? 0.02 : -0.02)); }
  for (const y of [y0 + 0.05, y0 + h - 0.03]) for (const z of [z0 - 0.006, z1 + 0.006]) k.box(M.alu, w, 0.1, 0.02, 0, y, z);
  // rear doors: the gap, two locking bars each, hinges
  k.box(M.dark, ad ? 0.012 : 0.025, h - 0.1, 0.02, 0, y0 + h / 2, z0 - 0.006);
  for (const s of [1, -1]) { for (const x of ad ? [] : [0.28, 0.82]) k.box(M.alu, 0.035, h - 0.12, 0.035, s * x, y0 + h / 2, z0 - 0.025); for (const y of [0.18, 0.5, 0.82]) k.box(M.alu, 0.14, 0.05, 0.03, s * (w / 2 - 0.09), y0 + h * y, z0 - 0.02); }
}
function rearEnd(k, z, w) {       // underrun bar, lamps, plate, flaps
  k.box(M.dark, w - 0.1, 0.13, 0.1, 0, 0.62, z + 0.1);
  for (const s of [1, -1]) { k.box(M.dark, 0.52, 0.2, 0.06, s * (w / 2 - 0.34), 0.86, z + 0.02); k.box(M.tail, 0.22, 0.13, 0.03, s * (w / 2 - 0.22), 0.86, z - 0.02); k.box(M.amber, 0.1, 0.13, 0.03, s * (w / 2 - 0.42), 0.86, z - 0.02); k.box(M.tail, 0.05, 0.05, 0.03, s * (w / 2 - 0.55), 0.86, z - 0.02); }
}
function guard(k, z0, z1, w) { for (const s of [1, -1]) { for (const y of [0.62, 0.86]) k.box(M.alu, 0.03, 0.11, z1 - z0, s * (w / 2 - 0.05), y, (z0 + z1) / 2); for (const z of [z0 + 0.3, (z0 + z1) / 2, z1 - 0.3]) k.box(M.dark, 0.05, 0.5, 0.06, s * (w / 2 - 0.09), 0.86, z); } }
function mud(k, z, r, w = 0.5) { const g = new THREE.CylinderGeometry(r, r, w, 10, 1, true, -1.35, 2.7); g.rotateX(0).rotateZ(Math.PI / 2); for (const s of [1, -1]) { const q = g.clone().translate(s * 1.0, 0.52, z); k.add(M.darkS, q); } }

const BUILD = {
  lorry(env, i, ad) {      // sleeper cab with a three-axle semi trailer
    const k = new Kit(), L = 16.5, W = 2.55, fz = L / 2, mat = ad ? adMat(env, ad.small) : goods(i, env, 5);
    cargoBox(k, mat, W, 2.78, -fz + 0.12, fz - 2.95, 1.2, ad);
    k.box(M.dark, 1.0, 0.28, 12.9, 0, 1.06, -1.6); k.box(M.dark, 0.95, 0.26, 5.6, 0, 0.84, fz - 3.9);                       // trailer beams, tractor chassis
    for (const s of [1, -1]) { k.box(M.alu, 0.62, 0.62, 1.05, s * 0.9, 0.78, fz - 2.98); k.box(M.dark, 0.13, 0.75, 0.13, s * 0.75, 0.72, fz - 6.6); k.box(M.dark, 0.25, 0.05, 0.25, s * 0.75, 0.36, fz - 6.6); }      // tanks, landing legs
    k.box(M.dark, 0.5, 1.5, 0.3, 0.75, 1.9, fz - 2.5); guard(k, -2.9, fz - 7.2, W); rearEnd(k, -fz, W);
    for (const z of [fz - 5.05, -fz + 1.95, -fz + 3.25, -fz + 4.55]) mud(k, z, 0.6);
    for (const s of [1, -1]) k.wheel(s * 1.04, fz - 1.37, 0.52, 0.32, true); for (const s of [1, -1]) k.wheel(s * 0.98, fz - 5.05, 0.52, 0.56, false);
    for (const z of [-fz + 1.95, -fz + 3.25, -fz + 4.55]) for (const s of [1, -1]) k.wheel(s * 1.04, z, 0.52, 0.4, false);
    return { k, L, W, mass: 24000, cab: 'boran', at: fz - 1.15, col: [0xb51e24, 0xeceded, 0x1f3f7a, 0xeceded, 0x2d5f52, 0xd98a1f][i % 6] };
  },
  truck(env, i, ad) {      // two-axle lorry with a box body
    const k = new Kit(), L = 8.7, W = 2.5, fz = L / 2, mat = ad ? adMat(env, ad.small) : goods(i + 3, env, 2.6);
    cargoBox(k, mat, W, 2.35, -fz + 0.1, fz - 2.5, 1.08, ad); k.box(M.dark, 0.95, 0.28, L - 1.6, 0, 0.88, -0.5); guard(k, -1.05, 0.85, W); rearEnd(k, -fz, W); mud(k, -fz + 2.15, 0.6);
    for (const s of [1, -1]) k.box(M.alu, 0.5, 0.5, 0.8, s * 0.92, 0.75, 1.35);
    for (const s of [1, -1]) { k.wheel(s * 1.04, fz - 1.37, 0.52, 0.32, true); k.wheel(s * 0.98, -fz + 2.15, 0.52, 0.56, false); }
    return { k, L, W, mass: 9000, cab: 'boranc', at: fz - 1.15, col: [0xeceded, 0x2c6e3f, 0xe0a21a, 0x9da1a5, 0x1f3f7a, 0xeceded][i % 6] };
  },
  bus(env, i, ad) {        // on the open road a coach, about every third one a city bus
    const k = new Kit(), city = i % 3 === 2, L = city ? 11.9 : 12.3, W = 2.55;
    for (const [z, f] of city ? [[3.25, true], [-2.75, false]] : [[3.45, true], [-2.35, false], [-3.65, false]]) for (const s of [1, -1]) k.wheel(s * 1.08, z, 0.5, 0.33, f);
    if (ad) { const [q, S] = adBus(city, ad.c); k.add(adMat(env, ad.small), q); k.ads = S; }
    return { k, L, W, mass: city ? 12000 : 14500, cab: city ? 'saka' : 'akbaba', at: 0, col: (city ? [0x2f74c0, 0xb3231f, 0x3c8a52] : [0xeceded, 0xeceded, 0x7c1f2a, 0x23406a, 0xd9dadb])[(i / 3 | 0) % (city ? 3 : 5)] };
  },
};
export const HEAVY = Object.keys(BUILD), HEAVY_NAMES = CAB;

// returns { root, wheels, kind, len, wid, mass, circles: [[offset along length, radius]] }
export async function makeVehicle(kind, env, i = 0, ad = null) {      // ad: { c: which poster, small } or nothing
  mats(env);
  const key = kind + '|' + (i % 30) + (ad ? '|r' + ad.c : ''); let md = MODELS.get(key);
  if (!md) { const { k, L, W, mass, cab, at, col } = BUILD[kind](env, i % 30, ad); MODELS.set(key, md = { L, W, mass, cab, at, col, ads: k.ads, meshes: k.meshes(), wheels: k.wheels, shade: shadeGeo(L / 2, -L / 2, W) }); }
  const { L, W, mass } = md, root = new THREE.Group(), wheels = [], own = [];
  const cab = await makeTrafficCar(CAB[md.cab], md.col, env); cab.root.position.z = md.at; root.add(cab.root);
  for (const [g, mat] of [...md.meshes, [md.shade, shade()]]) { const m = new THREE.Mesh(g, mat); m.castShadow = mat !== shade(); m.matrixAutoUpdate = false; root.add(m); if (mat === M.lamps) own.push(m); }
  for (const w of md.wheels) {
    const pivot = new THREE.Group(); pivot.position.set(w.x, w.R, w.z);
    const spin = new THREE.Mesh(wheelGeo(w.R, w.w), M.wheel); pivot.add(spin); root.add(pivot); wheels.push({ pivot, spin, front: w.front });
  }
  if (md.ads) root.userData.ads = md.ads.map((a) => ({ ...a }));
  // a row of overlapping circles along the body
  const n = Math.max(2, Math.ceil(L / (W * 0.95))), r = W / 2 + 0.05, circles = [];
  for (let j = 0; j < n; j++) circles.push([-L / 2 + r + (L - 2 * r) * (n === 1 ? 0.5 : j / (n - 1)), r]);
  const lights = (v) => { cab.lights(v); for (const m of own) m.material = v ? M.lamps : M.off; };
  return { root, lights, wheels, kind, len: L, wid: W, mass, circles };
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
