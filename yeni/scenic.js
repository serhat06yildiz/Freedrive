// The scenic two-lane stretches: a coast road between a mountain and the sea, and a village of honey-coloured stone
// cottages, some of them under snow. canyon.js decides where they are and shapes the ground; this file dresses them.
import * as THREE from 'three';
import { SHADOW_ONLY, NT, NOISEFN } from './look.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { detail } from './look.js';
import { groundAt } from './life.js';
import { scenicNear, scenicW, headingAt } from './canyon.js';
import { townMats, townKit } from './towns.js';

export const SEA = -11;                      // world height of the sea, the same everywhere
const DS = 2, CH = 50;
const hsh = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const n1 = (t) => { const i = Math.floor(t), f = t - i, u = f * f * (3 - 2 * f); return (hsh(i) * 2 - 1) * (1 - u) + (hsh(i + 1) * 2 - 1) * u; };
const lerp = (a, b, t) => a + (b - a) * t;

function canvas(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return c; }
function tex(c, srgb = true) { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t; }

// plain and quick merge of unindexed pieces that all carry position, normal, uv and colour
function fuse(list) {
  let n = 0; for (const g of list) n += g.attributes.position.count;
  const out = new THREE.BufferGeometry();
  for (const [k, w] of [['position', 3], ['normal', 3], ['uv', 2], ['color', 3]]) { const a = new Float32Array(n * w); let o = 0; for (const g of list) { const b = g.attributes[k].array; a.set(b, o); o += b.length; } out.setAttribute(k, new THREE.BufferAttribute(a, w)); }
  out.computeBoundingSphere(); return out;
}
// geometry buckets per material, with a flat colour per piece
class Bucket {
  constructor() { this.m = new Map(); }
  add(mat, g, col = [1, 1, 1]) {
    g = g.index ? g.toNonIndexed() : g;
    const n = g.attributes.position.count;
    if (!g.attributes.color) { const c = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.set(col, i * 3); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); }
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n * 2), 2));
    if (!g.attributes.normal) g.computeVertexNormals();
    for (const a of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(a)) g.deleteAttribute(a);
    if (!this.m.has(mat)) this.m.set(mat, []); this.m.get(mat).push(g);
  }
  jobs(grp, shadow) { return [...this.m].map(([mat, list]) => () => { const b = new Bucket(); b.m.set(mat, list); b.flush(grp, shadow); }); }
  flush(grp, shadow) {
    for (const [mat, list] of this.m) { const mesh = new THREE.Mesh(fuse(list), mat); mesh.castShadow = shadow && !mat.userData.noShadow; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; grp.add(mesh); }
    this.m.clear();
  }
}

// relief from noise (no textures): bumps in the normal, and for foliage a ragged, leafy outline
export function grit(m, freq, amt, fuzz = 0) {
  const prev = m.onBeforeCompile, key = m.customProgramCacheKey ? m.customProgramCacheKey() : '';
  const U = { gK: { value: new THREE.Vector3(freq, amt, fuzz) } };
  m.onBeforeCompile = (sh, r) => {
    prev && prev.call(m, sh, r); Object.assign(sh.uniforms, U);
    if (!sh.fragmentShader.includes('float vN3(')) sh.fragmentShader = sh.fragmentShader.replace('#include <map_pars_fragment>', `#include <map_pars_fragment>
    uniform vec3 gK;
    float vN3(vec3 x){ float i = floor(x.z), f = x.z - i; f = f * f * (3. - 2. * f); vec2 a = x.xy * .03125, o = vec2(.37, .59); float l = log2(1. + distance(cameraPosition, vWPd) * gK.x * .02); return mix(textureLod(nT, a + fract(i * o), l).r, textureLod(nT, a + fract((i + 1.) * o), l).r, f); }`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
    { float dst = length(vViewPosition), a1 = 0.5, a2 = 0.5;                       // the fine relief is only worked out where it can be seen
      if (dst < 110.0) { vec3 q = vWPd * gK.x; a1 = vN3(q); if (dst < 55.0) a2 = vN3(q * 2.13 + 17.3); }
      float hh = a1 * 0.62 + a2 * 0.38;
      float am = gK.y / (1.0 + dst * 0.035);
      vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition), r1 = cross(py, normal), r2 = cross(normal, px); float dt = dot(px, r1);
      vec3 gq = sign(dt) * (dFdx(hh) * r1 + dFdy(hh) * r2); normal = normalize(abs(dt) * normal - am * gq + normal * 1e-9);
      diffuseColor.rgb *= 0.72 + 0.56 * hh;
      ${fuzz ? `float eg = 1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition))); if (dst < 70.0 && a1 * 0.35 + a2 * 0.65 < (eg - 0.4) * gK.z) discard;` : ''} }`);
  };
  m.customProgramCacheKey = () => key + '|grit' + (fuzz ? 1 : 0);
  return m;
}
// ================================================================= materials
const X = {};
let TOWN = null;                              // builders of the other kinds of village (towns.js)
function mats(cy) {
  if (X.ready) return X;
  X.ready = true;
  let sd = 77; const rnd = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  // coursed honey limestone, 3 m per tile: courses of different heights, each stone its own shade, pale mortar
  const S = 512, stones = [];
  for (let y = 0; y < S;) { const h = Math.min(S - y, 16 + rnd() * 20); let x = -rnd() * 40; while (x < S) { const w = 22 + rnd() * 58; stones.push([x, y, w, h, rnd(), rnd()]); x += w; } y += h; }
  const speck = (g, n, a) => { for (let i = 0; i < n; i++) { const v = rnd() < 0.5 ? 0 : 255; g.fillStyle = `rgba(${v},${v * 0.9 | 0},${v * 0.7 | 0},${rnd() * a})`; g.fillRect(rnd() * S, rnd() * S, 1 + rnd() * 3, 1 + rnd() * 2); } };
  const wallC = canvas(S, S, (g) => {
    g.fillStyle = '#d6c6a4'; g.fillRect(0, 0, S, S);
    for (const [x, y, w, h, a, b] of stones) for (const ox of [0, S]) {
      g.fillStyle = `hsl(${35 + a * 9}, ${18 + b * 20}%, ${54 + a * b * 20 + b * 7}%)`;
      g.beginPath(); g.roundRect(x + 1.5 - ox + (ox ? 0 : 0), y + 1.5, w - 3, h - 3, 4); g.fill();
      g.fillStyle = 'rgba(255,240,205,0.16)'; g.fillRect(x + 3 - ox, y + 2, w - 6, 2); g.fillStyle = 'rgba(60,35,10,0.2)'; g.fillRect(x + 3 - ox, y + h - 4, w - 6, 2);
    }
    speck(g, 5000, 0.09);
  });
  const wallB = canvas(S, S, (g) => { g.fillStyle = '#333'; g.fillRect(0, 0, S, S); for (const [x, y, w, h, a] of stones) { const v = 150 + a * 90 | 0; g.fillStyle = `rgb(${v},${v},${v})`; g.beginPath(); g.roundRect(x + 2, y + 2, w - 4, h - 4, 5); g.fill(); } });
  X.wall = new THREE.MeshStandardMaterial({ map: tex(wallC), bumpMap: tex(wallB, false), bumpScale: 1.6, roughness: 0.95, vertexColors: true });
  detail(X.wall, { macro: 0.14, macroScale: 1 / 9, fine: 0.06, fineScale: 1 / 0.9, rough: 0.03, tint: [0.86, 0.84, 0.78], tintAmt: 0.5 });
  // stone slates, 4 m per tile; the snowy version lets the slates show through in patches
  const slates = (g) => {
    g.fillStyle = '#4e473d'; g.fillRect(0, 0, S, S);
    for (let y = 0, r = 0; y < S; y += 24, r++) for (let x = r % 2 ? -14 : 0; x < S; ) { const w = 20 + rnd() * 22, a = rnd(); g.fillStyle = `hsl(${32 + a * 14}, ${7 + a * 12}%, ${30 + rnd() * 18}%)`; g.fillRect(x + 1, y + 1, w - 2, 22); g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(x, y + 21, w, 3); x += w; }
    for (let i = 0; i < 220; i++) { g.fillStyle = `rgba(${rnd() < 0.5 ? '150,150,95' : '185,175,150'},${rnd() * 0.3})`; g.beginPath(); g.arc(rnd() * S, rnd() * S, 2 + rnd() * 7, 0, 7); g.fill(); }
  };
  X.roof = new THREE.MeshStandardMaterial({ map: tex(canvas(S, S, slates)), roughness: 0.92, vertexColors: true });
  detail(X.roof, { macro: 0.16, macroScale: 1 / 7, fine: 0.06, fineScale: 1 / 0.8 });
  X.roofSnow = new THREE.MeshStandardMaterial({ map: tex(canvas(S, S, (g) => {
    slates(g);
    for (let i = 0; i < 620; i++) { const x = rnd() * S, y = rnd() * S, r = 14 + rnd() * 44; for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) { const q = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r); q.addColorStop(0, 'rgba(243,247,255,0.85)'); q.addColorStop(0.7, 'rgba(240,245,254,0.6)'); q.addColorStop(1, 'rgba(240,245,254,0)'); g.fillStyle = q; g.fillRect(x + ox - r, y + oy - r, 2 * r, 2 * r); } }
  })), roughness: 0.85, vertexColors: true });
  // half-timbered gable: cream plaster, dark oak
  X.timber = new THREE.MeshStandardMaterial({ map: tex(canvas(256, 256, (g) => {
    g.fillStyle = '#e9dfc6'; g.fillRect(0, 0, 256, 256); g.fillStyle = '#33251a';
    for (const x of [0, 78, 160, 242]) g.fillRect(x, 0, 14, 256); for (const y of [0, 118, 242]) g.fillRect(0, y, 256, 14);
    g.lineWidth = 12; g.strokeStyle = '#33251a'; for (const [a, b, c, d] of [[14, 118, 78, 14], [174, 14, 242, 118], [92, 242, 160, 132]]) { g.beginPath(); g.moveTo(a, b); g.lineTo(c, d); g.stroke(); }
  })), roughness: 0.9, vertexColors: true });
  // windows and doors: one atlas, 4 cells (2-light, 3-light, door, shop bay); the glow map is warm and uneven
  const cell = 128, W4 = canvas(cell * 4, cell, (g) => {
    const pane = (x, y, w, h) => { const q = g.createLinearGradient(x, y, x + w, y + h); q.addColorStop(0, '#56677a'); q.addColorStop(0.5, '#1f2a35'); q.addColorStop(1, '#2f3d4b'); g.fillStyle = q; g.fillRect(x, y, w, h); };
    const lead = (x, y, w, h, nx, ny) => { g.fillStyle = '#ece7da'; for (let i = 1; i < nx; i++) g.fillRect(x + w * i / nx - 1.5, y, 3, h); for (let j = 1; j < ny; j++) g.fillRect(x, y + h * j / ny - 1.5, w, 3); };
    for (const [cx, n] of [[0, 2], [1, 3]]) { const x0 = cx * cell; g.fillStyle = '#d9c69c'; g.fillRect(x0, 0, cell, cell); const m = 8, w = (cell - m * (n + 1)) / n; for (let i = 0; i < n; i++) { const x = x0 + m + i * (w + m); g.fillStyle = '#f0ebdf'; g.fillRect(x, 10, w, cell - 20); pane(x + 4, 14, w - 8, cell - 28); lead(x + 4, 14, w - 8, cell - 28, n === 2 ? 2 : 1, 4); } }
    { const x0 = cell * 2; g.fillStyle = '#d9c69c'; g.fillRect(x0, 0, cell, cell); g.fillStyle = '#4b6350'; g.fillRect(x0 + 12, 8, cell - 24, cell - 8); g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 2; for (let i = 1; i < 6; i++) { g.beginPath(); g.moveTo(x0 + 12 + i * 17, 8); g.lineTo(x0 + 12 + i * 17, cell); g.stroke(); } pane(x0 + 44, 20, 40, 26); lead(x0 + 44, 20, 40, 26, 2, 2); g.fillStyle = '#c9a24a'; g.beginPath(); g.arc(x0 + cell - 24, 72, 4, 0, 7); g.fill(); }
    { const x0 = cell * 3; g.fillStyle = '#2d4238'; g.fillRect(x0, 0, cell, cell); g.fillStyle = '#e8dcb8'; g.fillRect(x0 + 4, 4, cell - 8, 16); pane(x0 + 8, 26, cell - 16, 74); lead(x0 + 8, 26, cell - 16, 74, 4, 3); }
  });
  const E4 = canvas(cell * 4, cell, (g) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, cell * 4, cell);
    const glow = (x, y, w, h) => { const q = g.createRadialGradient(x + w * 0.5, y + h * 0.62, 2, x + w * 0.5, y + h * 0.6, Math.max(w, h) * 0.8); q.addColorStop(0, '#ffd79a'); q.addColorStop(0.6, '#f0a650'); q.addColorStop(1, '#7a4518'); g.fillStyle = q; g.fillRect(x, y, w, h); };
    for (const [cx, n] of [[0, 2], [1, 3]]) { const m = 8, w = (cell - m * (n + 1)) / n; for (let i = 0; i < n; i++) glow(cx * cell + m + i * (w + m) + 4, 14, w - 8, cell - 28); }
    glow(cell * 2 + 44, 20, 40, 26); glow(cell * 3 + 8, 26, cell - 16, 74);
  });
  X.win = new THREE.MeshStandardMaterial({ map: tex(W4), emissiveMap: tex(E4), emissive: 0xffffff, emissiveIntensity: 1.5, roughness: 0.3, metalness: 0.1, envMap: cy.env, envMapIntensity: 0.6, vertexColors: true });
  X.winDark = X.win.clone(); X.winDark.emissive = new THREE.Color(0x000000); X.winDark.emissiveMap = null;
  X.plain = new THREE.MeshStandardMaterial({ roughness: 0.9, vertexColors: true });
  X.snow = new THREE.MeshStandardMaterial({ color: 0xdde3ee, roughness: 0.8, vertexColors: true });
  X.iron = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.5, metalness: 0.5, vertexColors: true });
  X.lantern = new THREE.MeshStandardMaterial({ color: 0x5a5140, emissive: 0xffc47a, emissiveIntensity: 3, vertexColors: true });
  X.fairy = new THREE.MeshStandardMaterial({ color: 0xffe0a0, emissive: 0xffc870, emissiveIntensity: 4, vertexColors: true }); X.fairy.userData.noTod = true;
  X.leaf = new THREE.MeshLambertMaterial({ vertexColors: true });
  detail(X.leaf, { sway: 1, wet: 0.25, snow: 0.7, macro: 0.12, macroScale: 1 / 8, fine: 0.14, fineScale: 1 / 0.45 });
  // granite: warm pale grey, dark and wet at the waterline
  X.granite = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88, vertexColors: true });
  X.granite.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
    { float w = smoothstep(${(SEA + 0.1).toFixed(2)}, ${(SEA + 1.5).toFixed(2)}, vWPd.y + (vN(vWPd.xz * 0.9) - 0.5) * 0.8); diffuseColor.rgb *= mix(0.4, 1.0, w);
      float st = vN(vec2(vWPd.x + vWPd.z, vWPd.y * 3.0) * 0.8); diffuseColor.rgb *= 0.86 + 0.26 * st; }`); };
  X.granite.customProgramCacheKey = () => 'granite';
  detail(X.granite, { macro: 0.1, macroScale: 1 / 6, fine: 0.12, fineScale: 1 / 0.5 });
  X.bush = new THREE.MeshLambertMaterial({ vertexColors: true });
  detail(X.bush, { sway: 0.6, wet: 0.25, snow: 0.7, macro: 0.14, macroScale: 1 / 14, fine: 0.16, fineScale: 1 / 0.4 }); grit(X.bush, 8, 0.2, 1.1); grit(X.leaf, 11, 0.12, 0.8); grit(X.granite, 2.2, 0.5);
  // slush on the village street: white shoulders and centre, wet dark wheel tracks
  X.slush = new THREE.MeshStandardMaterial({ map: tex(canvas(256, 512, (g, w, h) => {
    const im = g.createImageData(w, h), d = im.data, L = []; for (let i = 0; i < 64 * 64; i++) L.push(rnd());
    const vn = (x, y, nx, ny) => { const fx = (x * nx) % nx, fy = (y * ny) % ny, ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy, q = (a, b) => L[((iy + b) % ny) * 64 + ((ix + a) % nx)], u = tx * tx * (3 - 2 * tx), v = ty * ty * (3 - 2 * ty); return lerp(lerp(q(0, 0), q(1, 0), u), lerp(q(0, 1), q(1, 1), u), v); };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const u = (x / w - 0.5) * 8.8, n = vn(x / w, y / h, 12, 10) * 0.6 + vn(x / w, y / h, 40, 46) * 0.4, wob = (vn(0.3, y / h, 3, 7) - 0.5) * 0.5;
      let trk = 0; for (const t of [-2.55, -1.0, 1.0, 2.55]) trk = Math.max(trk, 1 - Math.abs(u + wob - t) / 0.62);
      trk = Math.min(1, Math.max(0, trk * 1.7)); const edge = ss(3.1, 4.1, Math.abs(u) + (n - 0.5) * 1.3), sn = Math.max(edge, (1 - trk) * ss(0.28, 0.62, n) * 0.85);
      const i = (y * w + x) * 4, c = lerp(22, 236 + n * 16, sn); d[i] = c; d[i + 1] = c + 1; d[i + 2] = Math.min(255, c + 6 + sn * 4); d[i + 3] = 255 * Math.max(sn, 0.5 * (0.5 + trk * 0.5));
    }
    g.putImageData(im, 0, 0);
  })), transparent: true, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, depthWrite: false }); X.slush.userData.noShadow = true;
  X.roof.side = X.roofSnow.side = THREE.DoubleSide;
  X.pool = cy.mats.pool.clone(); X.pool.opacity = 0.5; X.pool.userData.noShadow = true; X.pool.side = THREE.DoubleSide;
  const extra = townMats({ X, tex, canvas, detail }); TOWN = townKit({ X, hsh, topiary });
  cy.registerMats?.([...extra, X.wall, X.roof, X.roofSnow, X.timber, X.win, X.winDark, X.plain, X.snow, X.iron, X.lantern, X.fairy, X.leaf, X.granite, X.bush, X.slush, X.pool]);
  return X;
}
// lit windows in the village's evening light even when the clock says day (game.js passes the strength)
export function setVillageGlow(k) { if (X.ready) { X.win.emissiveIntensity = X.win2.emissiveIntensity = Math.max(X.win.userData.tod ?? 0.1, k * 1.5); X.lantern.emissiveIntensity = Math.max(X.lantern.userData.tod ?? 0.6, k * 3); } }
export function rememberGlow() { if (X.ready) { X.win.userData.tod = X.win.emissiveIntensity; X.lantern.userData.tod = X.lantern.emissiveIntensity; } }

// ================================================================= the sea
// One shader for the open sea (a big sheet that follows the car) and the shallows (a ribbon per piece of coast that
// knows how deep the water is): turquoise over the sand, foam running up the rocks, whitecaps, sky reflection by
// Fresnel, sun glitter, and a haze that takes it into the horizon.
let seaM = null;
// A square of open water, seamless: many small waves around one wind direction with peaked crests. Red and green hold its
// slopes, blue its height, alpha the net that foam leaves behind.
function wavePic() {
  const N = 256, H = new Float32Array(N * N), d = new Uint8Array(N * N * 4); let q = 4241; const R = () => (q = (q * 16807) % 2147483647) / 2147483647, W = [];
  while (W.length < 34) { const k = 2 + Math.floor(R() ** 1.6 * 15), a = (R() + R() + R() - 1.5) * 1.25 + 0.5, i = Math.round(Math.cos(a) * k), j = Math.round(Math.sin(a) * k), l = Math.hypot(i, j); if (l > 1) W.push([i, j, R() * 6.283, l ** -1.05]); }
  const T = new Float32Array(1024); for (let i = 0; i < 1024; i++) T[i] = Math.pow(0.5 + 0.5 * Math.sin(i / 1024 * 2 * Math.PI), 1.9);
  let lo = 1e9, hi = -1e9; for (const [i, j, p, a] of W) { const p0 = p / 6.2832 * 1024; for (let y = 0; y < N; y++) { let u = p0 + y * j * 4; for (let x = 0; x < N; x++, u += i * 4) H[y * N + x] += T[u & 1023] * a; } }
  for (const h of H) { lo = Math.min(lo, h); hi = Math.max(hi, h); }
  const C = Array.from({ length: 90 }, () => [R() * N, R() * N]), w = (v) => v - N * Math.round(v / N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = (y * N + x) * 4, h = (a, b) => (H[((b + N) % N) * N + (a + N) % N] - lo) / (hi - lo); let f1 = 1e9, f2 = 1e9; for (const c of C) { const e = w(x - c[0]) ** 2 + w(y - c[1]) ** 2; if (e < f1) { f2 = f1; f1 = e; } else if (e < f2) f2 = e; }
    d[i] = 128 + Math.max(-127, Math.min(127, (h(x + 1, y) - h(x - 1, y)) * 640)); d[i + 1] = 128 + Math.max(-127, Math.min(127, (h(x, y + 1) - h(x, y - 1)) * 640)); d[i + 2] = h(x, y) * 255; d[i + 3] = 255 * (1 - Math.min(1, (Math.sqrt(f2) - Math.sqrt(f1)) / 11));
  }
  const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}
function seaMat() {
  if (seaM) return seaM;
  seaM = new THREE.ShaderMaterial({
    fog: false, side: THREE.DoubleSide,
    uniforms: {
      t: { value: 0 }, sun: { value: new THREE.Vector3(-0.5, 0.7, -0.4).normalize() }, sunC: { value: new THREE.Color(1, 0.95, 0.85) }, sunK: { value: 1 },
      deep: { value: new THREE.Color(0.01, 0.09, 0.17) }, mid: { value: new THREE.Color(0.015, 0.2, 0.28) }, shal: { value: new THREE.Color(0.12, 0.5, 0.48) },
      skyT: { value: new THREE.Color(0.12, 0.3, 0.62) }, skyH: { value: new THREE.Color(0.6, 0.75, 0.88) }, haze: { value: new THREE.Color(0.6, 0.72, 0.84) },
      foamC: { value: new THREE.Color(0.95, 0.98, 1) }, hN: { value: 300 }, hF: { value: 5200 }, hMax: { value: 0.9 }, nT: NT, wT: { value: wavePic() },
    },
    vertexShader: `attribute float aD; varying float vD; varying vec3 vW; void main(){ vD = aD; vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `varying float vD; varying vec3 vW; uniform float t, sunK, hN, hF, hMax; uniform vec3 sun, sunC, deep, mid, shal, skyT, skyH, haze, foamC; uniform sampler2D wT;
      ${NOISEFN}
      void main(){
        vec3 V = cameraPosition - vW; float dist = length(V); V /= dist;
        vec2 p = mod(vW.xz, 4096.);
        // ripples, waves and a swell, each running its own way; the gusts of wind (a slow, large pattern) roughen or calm them
        vec4 a = texture2D(wT, p * .115 + t * vec2(.052, .021)), b = texture2D(wT, mat2(.83, .56, -.56, .83) * p * .034 - t * vec2(.013, -.009)), s = texture2D(wT, mat2(.4, -.92, .92, .4) * p * .0085 + t * vec2(.0042, .0031));
        vec4 gu = texture2D(nT, p * .00055 + t * vec2(.0008, .0005)), n1 = texture2D(nT, p * .0068 + t * .0022); float gust = smoothstep(.3, .75, gu.a);
        vec2 g = (a.xy - .5) * (.18 + .2 * gust) + (b.xy - .5) * (.3 + .22 * gust) + (s.xy - .5) * .3;
        vec3 N = normalize(vec3(-g.x, 1., -g.y));
        float nv = max(dot(N, V), 0.), F = .02 + .98 * pow(1. - nv, 5.); F *= mix(.9, .56, smoothstep(30., 900., dist));      // from far off one sees the faces of the waves, not a mirror
        vec3 R = reflect(-V, N); R.y = abs(R.y);
        vec3 sky = mix(skyH * .85, skyT, smoothstep(.02, .55, R.y));
        float d = max(vD, 0.);
        vec3 body = mix(mid, deep, smoothstep(9., 40., d)); body = mix(shal, body, smoothstep(.4, 12., d + (n1.r - .5) * 2.5));
        body *= (.82 + .3 * gu.b) * (.8 + .5 * mix(b.z, .4, smoothstep(200., 1500., dist)));      // light comes through the crests
        vec3 c = mix(body, sky, F);
        // the sun: sparks near by, a broad shimmering path towards it far off
        float sp = max(dot(R, sun), 0.), far = smoothstep(40., 700., dist);
        c += sunC * sunK * (pow(sp, mix(420., 90., far)) * mix(7., 1.6, far) * (.4 + 1.2 * a.z) + pow(sp, 18.) * .1);
        // foam: a line that breathes on the shore, breakers rolling in over the shallows, a few whitecaps outside
        float w = n1.g, lace = mix(texture2D(wT, p * .21 + g * .06 + t * .006).a, texture2D(wT, p * .061 - t * .004).a, .45);
        float line = 1. - smoothstep(.0, .55 + .5 * sin(t * .8 + w * 7.), d);
        float br = smoothstep(.72, 1., sin(d * 1.7 + t * .95 + w * 6.5)) * (1. - smoothstep(2.2, 5.2, d)) * smoothstep(.35, .7, n1.b);
        float cap = smoothstep(.62, .82, b.z * .7 + s.z * .5) * gust * .75 * step(6., d) * (1. - smoothstep(120., 900., dist));
        float foam = clamp(line * 1.1 + br, 0., 1.) * smoothstep(.28, .62, lace + line * .35) + cap * smoothstep(.45, .8, lace);
        c = mix(c, foamC * (.62 + .38 * sunK), clamp(foam, 0., 1.) * .9);
        c = mix(c, haze, hMax * smoothstep(hN, hF, dist));
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  seaM.userData.noTod = true;
  return seaM;
}
export { mats as scenicMats, geos as scenicGeos, seaMat as seaMaterial };
export const seaUniforms = () => seaMat().uniforms;
export class Sea {
  constructor(parent) {
    const g = new THREE.PlaneGeometry(9000, 9000, 24, 24); g.rotateX(-Math.PI / 2);
    g.setAttribute('aD', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count).fill(60), 1));
    this.mesh = new THREE.Mesh(g, seaMat()); this.mesh.visible = false; this.mesh.frustumCulled = false; this.mesh.userData.noTod = true;
    parent.add(this.mesh);
  }
  update(x, z, dt, on) {
    this.mesh.visible = on; seaMat().uniforms.t.value += dt;
    if (on) this.mesh.position.set(Math.round(x / 50) * 50, SEA - 0.3, Math.round(z / 50) * 50);
  }
}

// ================================================================= the mountain behind the coast road
let bdM = null;
function backMat() {
  if (bdM) return bdM;
  bdM = new THREE.ShaderMaterial({
    fog: false, transparent: true,
    uniforms: { sun: { value: new THREE.Vector3(0, 1, 0) }, sunC: { value: new THREE.Color(1, 1, 1) }, amb: { value: new THREE.Color(0.4, 0.5, 0.6) }, haze: { value: new THREE.Color(0.6, 0.7, 0.8) }, k: { value: 0 }, hN: { value: 250 }, hF: { value: 2600 }, hMax: { value: 0.62 }, lit: { value: 0 }, nT: NT },
    vertexShader: `attribute vec4 aT; varying vec4 vT; varying vec3 vN, vW; void main(){ vT = aT; vN = normal; vW = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }`,
    fragmentShader: `varying vec4 vT; varying vec3 vN, vW; uniform vec3 sun, sunC, amb, haze; uniform float k, hN, hF, hMax, lit;
      ${NOISEFN.replace('float vN(', 'float n2(')}
      float h2(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      void main(){
        vec3 N = normalize(vN); vec2 p = mod(vW.xz, 4096.);
        float a = n2(p * .02) * .6 + n2(p * .06) * .4, gully = n2(vec2((p.x + p.y) * .05, vW.y * .008)), strat = n2(vec2(a * 3., vW.y * .085)), fine = n2(vec2((p.x - p.y) * .16, vW.y * .3));
        N = normalize(N + vec3(gully - .5, (strat - .5) * .7, n2(p * .05 + 9.) - .5) * .85);
        float rock = smoothstep(.78, .5, N.y + (a - .5) * .5) ;
        vec3 veg = mix(vec3(.15, .2, .085), vec3(.33, .33, .16), a), stone = mix(vec3(.4, .37, .35), vec3(.66, .6, .53), strat * .6 + fine * .4) * (.62 + .5 * gully);
        vec3 c = mix(veg * (.75 + .5 * fine), stone, rock); c = mix(c, vT.rgb, vT.w);
        float dl = max(dot(N, sun), 0.);
        c *= amb * (.65 + .35 * N.y) + sunC * dl;
        c += vT.w * vec3(1., .75, .4) * lit * step(.45, h2(floor(p * .3)));
        float d = distance(cameraPosition, vW);
        c = mix(c, haze, hMax * smoothstep(hN, hF, d));
        gl_FragColor = vec4(c, k);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  bdM.userData.noTod = true;
  return bdM;
}
export const backUniforms = () => backMat().uniforms;
export class Backdrop {
  constructor(cy, seg) {
    this.cy = cy; this.seg = seg;
    // the road's course over the whole coast stretch (integrated on from what exists), smoothed: the mountain follows it
    const st = 25, S0 = seg.s0 - 650, S1 = seg.s1 + 850, P = [];
    const kA = cy.sAt(0), kB = cy.sAt(cy.px.length - 1), p = [0, 0, 0, 0];
    for (let s = Math.max(S0, kA); s <= Math.min(S1, kB); s += st) { cy.at(s, 0, p); P.push([s, p[0], p[2]]); }
    while (P[P.length - 1][0] < S1) { const [s, x, z] = P[P.length - 1]; let nx = x, nz = z; for (let q = 0; q < st; q += 5) { const h = headingAt(s + q + 2.5); nx += Math.sin(h) * 5; nz += Math.cos(h) * 5; } P.push([s + st, nx, nz]); }
    while (P[0][0] > S0) { const [s, x, z] = P[0]; let nx = x, nz = z; for (let q = 0; q < st; q += 5) { const h = headingAt(s - q - 2.5); nx -= Math.sin(h) * 5; nz -= Math.cos(h) * 5; } P.unshift([s - st, nx, nz]); }
    const n = P.length, W = 16, Q = P.map((_, i) => { let x = 0, z = 0, m = 0; for (let j = Math.max(0, i - W); j <= Math.min(n - 1, i + W); j++) { x += P[j][1]; z += P[j][2]; m++; } return [x / m, z / m]; });
    const LAT = [120, 160, 200, 250, 300, 350, 400, 440, 475, 505, 530, 555, 585, 620, 670, 740, 840, 980, 1150];
    const prof = (l) => { const T = [[100, -8], [160, 22], [250, 48], [350, 92], [440, 142], [500, 180], [535, 262], [570, 332], [620, 352], [700, 372], [840, 380], [1000, 320], [1200, 200]]; if (l <= T[0][0]) return T[0][1]; for (let i = 1; i < T.length; i++) if (l < T[i][0]) { const f = (l - T[i - 1][0]) / (T[i][0] - T[i - 1][0]); return lerp(T[i - 1][1], T[i][1], f); } return T[T.length - 1][1]; };
    const pos = [], tin = [], idx = [], m = LAT.length, id = seg.id * 17.3;
    for (let i = 0; i < n; i++) {
      const a = Q[Math.max(0, i - 1)], b = Q[Math.min(n - 1, i + 1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (b[1] - a[1]) / L, nz = -(b[0] - a[0]) / L, s = P[i][0];
      const end = ss(S0, S0 + 420, s) * (1 - 0.75 * ss(seg.s1 + 100, S1, s)), k = 0.82 + 0.34 * n1(s / 420 + id) + 0.12 * n1(s / 130 + id);
      for (let j = 0; j < m; j++) {
        // buttresses and gullies: the whole profile is shifted in and out along the range
        const l = LAT[j], sh = (n1(s / 95 + id) * 42 + n1(s / 41 + 7) * 20) * ss(200, 460, l), h = prof(l + sh) * k * end + (n1(s / 27 + j * 3.7) * 9 + n1(s / 60 + j * 1.9) * 12) * ss(150, 420, l) - 6 * (1 - end);
        pos.push(Q[i][0] + nx * l, h + (1 - ss(120, 260, l)) * -6, Q[i][1] + nz * l); tin.push(0, 0, 0, 0);
        if (i && j) { const q = i * m + j; idx.push(q - m - 1, q - 1, q - m, q - m, q - 1, q); }
      }
    }
    // the headland that closes the view: a peak rising from the sea, with a white town at its foot
    const E = Q[Q.findIndex((_, i) => P[i][0] >= seg.s1)] || Q[n - 1], E0 = Q[Math.max(0, Q.indexOf(E) - 22)], fx = E[0] - E0[0], fz = E[1] - E0[1], fl = Math.hypot(fx, fz) || 1, ux = fx / fl, uz = fz / fl;
    // right of travel is (-cos th, sin th) = (-uz, ux)
    const cx = E[0] + ux * 900 - uz * 620, cz = E[1] + uz * 900 + ux * 620;
    const base = pos.length / 3, NA = 72, NR = 20, RR = 760;
    const peak = (r, a) => { const rr = r / (1 + 0.22 * Math.cos(a * 2 + id) + 0.1 * n1(a * 3 + id)); return 285 * Math.exp(-Math.pow(rr / 215, 1.25)) + 46 * ss(120, 40, rr) + 78 * Math.exp(-Math.pow((rr - 330) / 190, 2)) * (0.5 + 0.5 * Math.cos(a - 1)) + 24 - 42 * ss(420, 690, rr) + n1(r / 38 + Math.floor(a * 9) * 1.7) * 9 * ss(30, 120, r); };
    for (let i = 0; i <= NA; i++) for (let j = 0; j <= NR; j++) {
      const a = i / NA * Math.PI * 2, r = RR * Math.pow(j / NR, 1.3); pos.push(cx + Math.cos(a) * r, SEA + peak(r, i === NA ? 0 : a), cz + Math.sin(a) * r); tin.push(0, 0, 0, 0);
      if (i && j) { const q = base + i * (NR + 1) + j, w = NR + 1; idx.push(q - w - 1, q - w, q - 1, q - w, q, q - 1); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    { const N = g.attributes.normal; for (let i = 0; i < N.count; i++) if (N.getY(i) < 0) N.setXYZ(i, -N.getX(i), -N.getY(i), -N.getZ(i)); }
    g.setAttribute('aT', new THREE.Float32BufferAttribute(tin, 4));
    this.mesh = new THREE.Mesh(g, backMat()); this.mesh.frustumCulled = false; this.mesh.userData.noTod = true; this.mesh.material.side = THREE.DoubleSide;
    // houses: small pale boxes scattered on the lower slopes facing the coast road
    const bx = [], bt = [], bi = [], bn = [];
    const back = Math.atan2(-uz, -ux);
    for (let i = 0; i < 260; i++) {
      const a = back + (hsh(i * 1.3 + id) - 0.5) * 2.6, r = 400 + hsh(i * 2.7 + id) * 230, x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r, y = SEA + peak(r, (a + Math.PI * 2) % (Math.PI * 2)); if (y < SEA + 3) continue;
      const w = 4 + hsh(i * 3.1) * 6, h = 5 + hsh(i * 4.7) * 7, bg = new THREE.BoxGeometry(w, h, w * 0.9).toNonIndexed(), rot = hsh(i) * 3; bg.rotateY(rot); bg.translate(x, y + h * 0.3, z);
      const P2 = bg.attributes.position.array, N2 = bg.attributes.normal.array, t = hsh(i * 5.9); for (let q = 0; q < P2.length; q += 3) { bi.push(bx.length / 3); bx.push(P2[q], P2[q + 1], P2[q + 2]); bn.push(N2[q], N2[q + 1], N2[q + 2]); bt.push(...(N2[q + 1] > 0.5 && t < 0.4 ? [0.55, 0.3, 0.2] : t < 0.7 ? [0.95, 0.93, 0.88] : [0.9, 0.82, 0.68]), 1); }
    }
    const hg = new THREE.BufferGeometry(); hg.setAttribute('position', new THREE.Float32BufferAttribute(bx, 3)); hg.setAttribute('normal', new THREE.Float32BufferAttribute(bn, 3)); hg.setAttribute('aT', new THREE.Float32BufferAttribute(bt, 4));
    this.town = new THREE.Mesh(hg, backMat()); this.town.frustumCulled = false; this.town.userData.noTod = true;
    cy.group.add(this.mesh, this.town);
  }
  dispose() { this.cy.group.remove(this.mesh, this.town); this.mesh.geometry.dispose(); this.town.geometry.dispose(); }
}

// ================================================================= shared props
const GEO = {};
function geos() {
  if (GEO.ready) return GEO;
  GEO.ready = true;
  // boulders: rounded, weathered granite blocks, five shapes
  const rockG = (v, det) => {
    const g = new THREE.IcosahedronGeometry(1, det), P = g.attributes.position, N3 = (x, y, z) => n1(x * 1.1 + v * 7.3 + n1(y * 1.3 + v) * 0.8) * 0.5 + n1(z * 1.2 + v * 3.1 + n1(x * 1.4) * 0.8) * 0.5;
    for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i), k = 1 + 0.3 * N3(x * 1.6, y * 1.6, z * 1.6) + 0.07 * n1(x * 6 + y * 5 + z * 7); const f = (q) => Math.sign(q) * Math.pow(Math.abs(q), 0.82); P.setXYZ(i, f(x) * k, f(y) * k * 0.78, f(z) * k * (0.85 + 0.1 * v % 0.3)); }
    const m = smooth(g), n = m.attributes.position.count, c = new Float32Array(n * 3), Q = m.attributes.position; for (let i = 0; i < n; i++) { const a = 0.62 + 0.38 * ss(-0.7, 0.45, Q.getY(i)); c.fill(a, i * 3, i * 3 + 3); } m.setAttribute('color', new THREE.BufferAttribute(c, 3)); m.userData.shared = true; return m;
  };
  GEO.rock = [0, 1, 2, 3, 4].map((v) => rockG(v, 2)); GEO.rockFar = [0, 1, 2, 3, 4].map((v) => rockG(v, 1)); GEO.rockTiny = [0, 1, 2, 3, 4].map((v) => rockG(v, 0));
  // coastal scrub: low, dense, wind-shaped cushions
  GEO.bush = [0, 1, 2, 3].map((v) => {
    const L = []; const nb = v === 3 ? 1 : v === 2 ? 2 : 3;
    for (let i = 0; i < nb; i++) { const a = i * 2.2 + v, r = i ? 0.55 : 0, g = new THREE.IcosahedronGeometry(i ? 0.62 : 0.85, i ? 1 : 1), P = g.attributes.position; for (let q = 0; q < P.count; q++) { const x = P.getX(q), y = P.getY(q), z = P.getZ(q), k = 0.86 + 0.34 * hsh(Math.round(x * 40) * 1.7 + Math.round(y * 40) * 2.9 + Math.round(z * 40) * 0.7 + v); P.setXYZ(q, x * k, y * k * 0.72, z * k); } smooth(g); g.translate(Math.cos(a) * r, 0.25 - i * 0.06, Math.sin(a) * r); L.push(g); }
    const m = mergeGeometries(L), n = m.attributes.position.count, c = new Float32Array(n * 3), P = m.attributes.position, N = m.attributes.normal;
    for (let i = 0; i < n; i++) { const a = (0.34 + 0.66 * ss(-0.35, 0.75, P.getY(i))) * (0.82 + 0.36 * hsh(i * 0.37 + v)); c.fill(a, i * 3, i * 3 + 3); N.setY(i, N.getY(i) * 0.7 + 0.45); }
    m.setAttribute('color', new THREE.BufferAttribute(c, 3)); m.userData.shared = true; return m;
  });
  const lump = (det) => GEO.bush.map((_, v) => { const g = new THREE.IcosahedronGeometry(1, det), P = g.attributes.position; for (let i = 0; i < P.count; i++) P.setXYZ(i, P.getX(i) * (v === 3 ? 0.88 : 1.15), P.getY(i) * 0.66 + 0.2, P.getZ(i) * (v === 3 ? 0.88 : 1.15)); smooth(g); const n = P.count, c = new Float32Array(n * 3), N = g.attributes.normal; for (let i = 0; i < n; i++) { c.fill((0.34 + 0.66 * ss(-0.35, 0.75, P.getY(i))) * 1.0, i * 3, i * 3 + 3); N.setY(i, N.getY(i) * 0.7 + 0.45); } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.userData.shared = true; return g; }); GEO.bushFar = lump(1); GEO.bushTiny = lump(0);
  return GEO;
}
// average the normals of coincident vertices (icosahedra come unwelded)
export function smooth(g) {
  g.computeVertexNormals(); const P = g.attributes.position, N = g.attributes.normal, M = new Map(), key = (i) => Math.round(P.getX(i) * 500) + ',' + Math.round(P.getY(i) * 500) + ',' + Math.round(P.getZ(i) * 500);
  for (let i = 0; i < P.count; i++) { const k = key(i), v = M.get(k) || [0, 0, 0]; v[0] += N.getX(i); v[1] += N.getY(i); v[2] += N.getZ(i); M.set(k, v); }
  for (let i = 0; i < P.count; i++) { const v = M.get(key(i)), l = Math.hypot(...v) || 1; N.setXYZ(i, v[0] / l, v[1] / l, v[2] / l); }
  g.deleteAttribute('uv'); return g;
}
const mt = new THREE.Matrix4(), qt = new THREE.Quaternion(), eu = new THREE.Euler(), vP = new THREE.Vector3(), vS = new THREE.Vector3(), cT = new THREE.Color();
// one instanced mesh per shape; list items: [x, y, z, rx, ry, rz, sx, sy, sz, r, g, b]
function instances(grp, shapes, mat, lists, shadow, farS, tiny) {
  const lod = [];
  lists.forEach((list, v) => {
    if (!list.length) return;
    const im = new THREE.InstancedMesh(shapes[v], mat, list.length), b = new THREE.Box3();
    list.forEach((e, i) => { eu.set(e[3], e[4], e[5]); im.setMatrixAt(i, mt.compose(vP.set(e[0], e[1], e[2]), qt.setFromEuler(eu), vS.set(e[6], e[7], e[8]))); im.setColorAt(i, cT.setRGB(e[9], e[10], e[11])); b.expandByPoint(vP); });
    b.expandByScalar(4); im.userData.box = b; im.castShadow = shadow && !tiny; im.receiveShadow = true; grp.add(im); if (farS) lod.push([im, shapes[v], farS[v], b.getCenter(new THREE.Vector3()), tiny && tiny[v]]);
    // their shadows come from 20-triangle lumps at the same places
    if (shadow && tiny) { const q = new THREE.InstancedMesh(tiny[v], SHADOW_ONLY, 0); q.instanceMatrix = im.instanceMatrix; q.count = list.length; q.userData.box = b; q.castShadow = true; q.matrixAutoUpdate = false; grp.add(q); }
  });
  // simpler shapes once a piece of road is well away, the simplest far out
  if (lod.length) (grp.userData.ticks || (grp.userData.ticks = [])).push((dt, me) => { if (!me) return; for (const [im, a, b, c, t] of lod) { const d = (c.x - me.x) ** 2 + (c.z - me.z) ** 2, g = d > 210 * 210 && t ? t : d > 125 * 125 ? b : a; if (im.geometry !== g) im.geometry = g; } });
}
export function parked(cy, grp, sp, dp, yaw, idx) {
  if (!cy.make) return;
  const statics = grp.userData.statics || (grp.userData.statics = []);
  Promise.resolve(cy.make(idx)).then((ob) => {
    if (!ob || !grp.parent) return; ob.lights?.(false);
    const pg = new THREE.Group(); pg.userData.parked = true; const p = cy.at(sp, dp);
    pg.position.set(p[0], p[1], p[2]); pg.rotation.y = p[3] + yaw; pg.add(ob.root); ob.root.position.set(0, 0.03, 0); ob.root.rotation.set(0, 0, 0); pg.userData.c = [p[0], p[2]]; grp.add(pg);
    for (const [o, r] of ob.circles || [[1.2, 1.05], [-1.2, 1.05]]) statics.push({ x: p[0] + Math.sin(pg.rotation.y) * o, z: p[2] + Math.cos(pg.rotation.y) * o, r, name: 'Park halindeki araç' });
  });
}
export const CARIDX = (q) => Math.floor(hsh(q) * 60) * 12 + [0, 2, 4, 6, 8, 10, 11][Math.floor(hsh(q + 1) * 7)];
// people strolling along a path between two points in road coordinates
export function strollers(cy, grp, list) {
  const crowd = cy.crowd; if (!crowd || !list.length) return;
  const slots = grp.userData.crowd || (grp.userData.crowd = []), ticks = grp.userData.ticks || (grp.userData.ticks = []);
  const peds = list.map(([a, b, seed, still]) => { const q = { id: -1, seed, a, b, t: hsh(seed), dir: hsh(seed + 1) < 0.5 ? 1 : -1, v: 0.8 + hsh(seed + 2) * 0.5, wait: 0, ph: hsh(seed + 3) * 6, still }; slots.push(q); return q; });
  ticks.push((dt, me) => {
    for (const q of peds) {
      const L = Math.max(1, Math.hypot(q.b[0] - q.a[0], q.b[1] - q.a[1])), mv = !q.still && q.wait <= 0;
      if (q.wait > 0) q.wait -= dt;
      if (mv) { q.t += q.dir * q.v * dt / L; q.ph += dt * q.v * 5.6; if (q.t > 1 || q.t < 0) { q.t = Math.min(1, Math.max(0, q.t)); q.dir *= -1; q.wait = 1 + hsh(q.id + q.v) * 5; } }
      const p = cy.at(lerp(q.a[0], q.b[0], q.t), lerp(q.a[1], q.b[1], q.t));
      if (me && (p[0] - me.x) ** 2 + (p[2] - me.z) ** 2 > 130 * 130) { if (q.id >= 0) { crowd.remove(q.id); q.id = -1; } continue; }
      if (q.id < 0 && (q.id = crowd.add(q.seed)) < 0) continue;
      const ds = (q.b[0] - q.a[0]) * q.dir, dd = (q.b[1] - q.a[1]) * q.dir, st = Math.sin(p[3]), ct = Math.cos(p[3]);
      crowd.pose(q.id, p[0], p[1] + 0.07, p[2], q.still ? p[3] + q.still : Math.atan2(ds * st + dd * ct, ds * ct - dd * st), q.ph, mv ? 1 : 0);
    }
  });
}
// a ribbon along the road: prof(k) gives [[height, lateral], ...] at sample k
function ribbon(cy, k0, r0, r1, prof, uvK = 0) {
  const pos = [], uv = [], idx = []; let n = 0;
  for (let r = r0; r <= r1; r++) {
    const k = Math.min(cy.px.length - 1, k0 + r), th = cy.th[k], c = Math.cos(th), s = -Math.sin(th), pr = prof(k); n = pr.length; let acc = 0;
    pr.forEach(([h, d], i) => { if (i) acc += Math.hypot(h - pr[i - 1][0], d - pr[i - 1][1]); pos.push(cy.px[k] + c * d, cy.y[k] + h, cy.pz[k] + s * d); uv.push(cy.sAt(k) * uvK, acc * uvK); });
  }
  for (let r = 0; r < r1 - r0; r++) for (let q = 0; q < n - 1; q++) { const a = r * n + q, b = a + n; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  const q = g.toNonIndexed(); q.computeVertexNormals(); return q;
}
const runs = (ok) => { const out = []; let st = -1; for (let r = 0; r <= CH; r++) { const o = ok(r); if (o && st < 0) st = r; if (st >= 0 && (!o || r === CH)) { const e = o ? r : r - 1; if (e > st) out.push([st, e]); st = -1; } } return out; };

// ================================================================= per piece of road
export function* buildScenic(cy, grp, k0, s0, s1, G) {
  const g = scenicNear((s0 + s1) / 2, 1000); if (!g) return;
  const w0 = scenicW(s0 + 1), w1 = scenicW(s1 - 1);
  const cst = Math.max(w0[0], w1[0]), vil = Math.max(w0[1], w1[1]);
  if (cst > 0.02 && !cy.route) yield* coast(cy, grp, k0, s0, s1, G);
  if (vil > 0.02) for (const q of g.segs) if (q.kind === 'stone' && s1 > q.s0 - 100 && s0 < q.s1 + 100) village(cy, grp, k0, s0, s1, q, G);
  if (cst < 0.99 && g.segs.some((q) => q.kind === 'coast' && s1 > q.s0 - 900 && s0 < q.s1 + 900)) skirt(cy, grp, G);
}
// land next to a coast stretch ends in a slope down into the sea, not in a cut edge
function skirt(cy, grp, G) {
  const g = G.gf, { cols, rows } = g.userData, P = g.attributes.position, C = g.attributes.color, pos = [], col = [], uv = [], idx = [];
  for (let r = 0; r < rows; r++) {
    const a = r * cols + cols - 1, b = a - 1, dx = P.getX(a) - P.getX(b), dz = P.getZ(a) - P.getZ(b), L = Math.hypot(dx, dz) || 1, y = P.getY(a), c = [C.getX(a), C.getY(a), C.getZ(a)];
    for (const [o, h] of [[0, y], [18, lerp(y, SEA, 0.35)], [40, lerp(y, SEA, 0.8)], [70, SEA - 14]]) { pos.push(P.getX(a) + dx / L * o, Math.min(y, h), P.getZ(a) + dz / L * o); col.push(...c); uv.push(r / 15, o / 24); }
    if (r) for (let q = 0; q < 3; q++) { const e = r * 4 + q; idx.push(e - 4, e - 3, e, e - 3, e + 1, e); }
  }
  const s = new THREE.BufferGeometry(); s.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); s.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); s.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); s.setIndex(idx); s.computeVertexNormals();
  const m = new THREE.Mesh(s, cy.mats.far); m.receiveShadow = true; m.matrixAutoUpdate = false; grp.add(m);
}

// Dressing a village takes a while: far ahead it is done a few milliseconds per frame, close by all at once.
const PENDING = [];
export function scenicWork(ms, cy) {
  const t = performance.now();
  while (PENDING.length) {
    const p = PENDING[0]; if (!p.grp.parent) { PENDING.shift(); continue; }
    if (!p.list.length) { PENDING.shift(); continue; }
    p.list.shift()(); if (performance.now() - t > ms) return;
  }
}
function later(grp, list, now) { if (now) { while (list.length) list.shift()(); } else PENDING.push({ grp, list }); }
function* coast(cy, grp, k0, s0, s1, G) {
  const m = mats(cy), geo = geos(), B = new Bucket(), statics = grp.userData.statics || (grp.userData.statics = []);
  const cw = (s) => scenicW(s)[0], shadows = cy.opt.shadows, dens = cy.opt.dens ?? 1;
  // ---- the shallows: same columns as the ground under them, so the depth of the water is known at every vertex
  {
    const pos = [], dep = [], idx = [], ga = G.gr, gb = G.grg, ca = ga.userData.cols, cb = gb.userData.cols, A = ga.attributes.position, Bp = gb.attributes.position, n = ca + cb;
    for (let r = 0; r <= CH; r++) {
      const put = (P, v) => { pos.push(P.getX(v), SEA, P.getZ(v)); dep.push(SEA - P.getY(v)); };
      for (let c = 0; c < ca; c++) put(A, r * ca + c);
      for (let c = 1; c < cb; c++) put(Bp, r * cb + c);
      const a = r * cb + cb - 1, b = a - 1, dx = Bp.getX(a) - Bp.getX(b), dz = Bp.getZ(a) - Bp.getZ(b), L = Math.hypot(dx, dz) || 1; pos.push(Bp.getX(a) + dx / L * 45, SEA, Bp.getZ(a) + dz / L * 45); dep.push(40);
      if (r) for (let q = 0; q < n - 1; q++) { const e = r * n + q; idx.push(e - n, e - n + 1, e, e - n + 1, e + 1, e); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aD', new THREE.Float32BufferAttribute(dep, 1)); g.setIndex(idx);
    const mesh = new THREE.Mesh(g, seaMat()); mesh.matrixAutoUpdate = false; mesh.userData.noTod = true; grp.add(mesh);
  }
  yield 'shallows';
  // ---- low stone parapet on the sea side, a kerb of rough stone on the hill side
  for (const [a, b] of runs((r) => cw(cy.sAt(k0 + r)) > 0.5)) {
    const top = (k) => 0.62 + 0.05 * n1(cy.sAt(k) / 1.7);
    B.add(m.wall, ribbon(cy, k0, a, b, (k) => { const d = -cy.railK(k, -1), h = top(k); return [[-0.5, d + 0.2], [h, d + 0.17], [h, d - 0.24], [-1.2, d - 0.3]]; }, 1 / 3), [0.86, 0.84, 0.82]);
    B.add(m.plain, ribbon(cy, k0, a, b, (k) => { const d = -cy.railK(k, -1), h = top(k); return [[h, d + 0.24], [h + 0.09, d + 0.22], [h + 0.09, d - 0.29], [h, d - 0.31]]; }, 1 / 3), [0.46, 0.43, 0.38]);
    B.add(m.plain, ribbon(cy, k0, a, b, (k) => { const d = cy.railK(k, 1); return [[0.0, d - 0.1], [0.24, d - 0.02], [0.26, d + 0.3], [0, d + 0.5]]; }, 1 / 3), [0.62, 0.58, 0.5]);
  }
  yield 'parapet';
  // ---- boulders at the waterline, and outcrops on the slopes; scrub everywhere else
  const R = [[], [], [], [], []], S = [[], [], [], []], A = G.gr, Ag = G.grg, P = A.attributes.position, Pg = Ag.attributes.position, ca = A.userData.cols, cb = Ag.userData.cols;
  const HUE = [[0.17, 0.24, 0.09], [0.22, 0.28, 0.1], [0.13, 0.2, 0.08], [0.27, 0.31, 0.12], [0.16, 0.23, 0.09], [0.19, 0.26, 0.13], [0.2, 0.27, 0.09], [0.33, 0.29, 0.13]];
  const rock = (x, y, z, r, q) => { const v = Math.floor(hsh(q + 0.7) * 5) % 5, t = 0.34 + 0.2 * hsh(q + 1.1), w = hsh(q + 1.9); R[v].push([x, y, z, (hsh(q) - 0.5) * 0.7, hsh(q + 2) * 6.3, (hsh(q + 3) - 0.5) * 0.7, r * (0.85 + 0.4 * hsh(q + 4)), r * (0.75 + 0.35 * hsh(q + 5)), r * (0.85 + 0.35 * hsh(q + 6)), t * (1.04 + w * 0.06), t * 0.94, t * (0.82 - w * 0.08)]); };
  const bush = (x, y, z, r, q) => { const v = r < 0.62 || hsh(q + 0.3) < 0.35 ? 3 : Math.floor(hsh(q + 0.31) * 3) % 3, h = HUE[Math.floor(hsh(q + 0.9) * HUE.length)], t = 0.66 + 0.46 * hsh(q + 1.7); S[v].push([x, y, z, 0, hsh(q + 2) * 6.3, 0, r * (0.9 + 0.4 * hsh(q + 4)), r * (0.75 + 0.4 * hsh(q + 5)), r * (0.9 + 0.4 * hsh(q + 6)), h[0] * t, h[1] * t, h[2] * t]); };
  const col = (r, c) => (c < ca ? [P, r * ca + c] : [Pg, r * cb + c - ca + 1]), nc = ca + cb - 1;
  for (let r = 0; r < CH; r++) {
    const s = cy.sAt(k0 + r), w = cw(s); if (w < 0.3) continue;
    // where the slope meets the sea
    for (let c = 1; c < nc - 1; c++) {
      const [Q0, a] = col(r, c), [Q1, b] = col(r, c + 1), y0 = Q0.getY(a), y1 = Q1.getY(b);
      const X0 = Q0.getX(a), Z0 = Q0.getZ(a), X1 = Q1.getX(b), Z1 = Q1.getZ(b), wid = Math.hypot(X1 - X0, Z1 - Z0);
      if (y0 >= SEA && y1 < SEA) {
        const t = (y0 - SEA) / (y0 - y1), cl = 0.35 + 0.65 * Math.max(0, n1(s / 19 + 3) + 0.45), nR = Math.floor(5.4 * cl * w + hsh(s * 0.7));
        for (let i = 0; i < nR; i++) {
          const q = s * 3.1 + i * 7.7, off = (hsh(q) - 0.42) * 15 / Math.max(3, wid), u = Math.min(1.6, Math.max(-0.7, t + off)), y = lerp(y0, y1, u), big = Math.pow(hsh(q + 9), 2.6), rr = 0.5 + 2.7 * big, x = lerp(X0, X1, u) + (hsh(q + 5) - 0.5) * 3, z = lerp(Z0, Z1, u) + (hsh(q + 6) - 0.5) * 3;
          rock(x, Math.max(y, SEA - 1.4) + rr * 0.22, z, rr, q);
        }
      }
      // scrub and the odd boulder on the dry part of the slope
      if (y0 > SEA + 2.2) {
        const area = wid * DS, nB = area * 0.34 * dens * w * (0.55 + 0.6 * ss(-0.5, 0.5, n1(s / 23 + c * 3.3))) + hsh(s * 1.3 + c);
        for (let i = 1; i <= nB; i++) { const q = s * 1.7 + c * 11.3 + i * 5.1, u = hsh(q), y = lerp(y0, y1, u); if (y < SEA + 2.6) continue; if (c === 1 && u * wid < 1.3) continue; bush(lerp(X0, X1, u) + (hsh(q + 1) - 0.5) * 2, y, lerp(Z0, Z1, u) + (hsh(q + 2) - 0.5) * 2, 0.42 + 0.95 * Math.pow(hsh(q + 3), 1.8), q); }
        if (hsh(s * 0.77 + c * 2.1) < 0.035) { const u = hsh(s + c); rock(lerp(X0, X1, u), lerp(y0, y1, u) + 0.1, lerp(Z0, Z1, u), 0.5 + 1.3 * hsh(s * 1.9 + c), s + c * 3); }
      }
    }
  }
  yield 'shore';
  // the hill side
  const L = G.gl, PL = L.attributes.position, cl = L.userData.cols;
  for (let r = 0; r < CH; r++) {
    const s = cy.sAt(k0 + r), w = cw(s); if (w < 0.3) continue;
    for (let c = 3; c < cl - 1; c++) {
      const a = r * cl + c, b = a + 1, X0 = PL.getX(a), Z0 = PL.getZ(a), X1 = PL.getX(b), Z1 = PL.getZ(b), wid = Math.hypot(X1 - X0, Z1 - Z0), far = c > 7 ? 0.55 : 1;
      const nB = wid * DS * 0.32 * dens * far * w * (0.5 + 0.7 * ss(-0.5, 0.5, n1(s / 27 + c * 2.3 + 50))) + hsh(s * 2.3 + c);
      for (let i = 1; i <= nB; i++) { const q = s * 2.9 + c * 7.3 + i * 4.3, u = hsh(q); if (c < 5 && hsh(q + 7) < 0.4) continue; bush(lerp(X0, X1, u), lerp(PL.getY(a), PL.getY(b), u) - 0.05, lerp(Z0, Z1, u) + (hsh(q + 2) - 0.5) * 2, (0.42 + 0.9 * Math.pow(hsh(q + 3), 1.8)) * (c > 7 ? 1.7 : 1), q); }
      if (hsh(s * 0.91 + c * 3.7) < 0.03) { const u = hsh(s + c * 2); rock(lerp(X0, X1, u), lerp(PL.getY(a), PL.getY(b), u) + 0.15, lerp(Z0, Z1, u), 0.6 + 1.9 * Math.pow(hsh(s * 1.3 + c), 2), s * 2 + c); }
    }
  }
  yield 'hill';
  instances(grp, geo.rock, m.granite, R, shadows, geo.rockFar, geo.rockTiny); instances(grp, geo.bush, m.bush, S, shadows, geo.bushFar, geo.bushTiny);
  yield 'instances';
  // ---- lay-by: cars whose people have stopped for the view
  const cL = Math.floor((s0 + s1) / 2 / 420), sL = (cL + 0.5) * 420;
  if (sL >= s0 && sL < s1 && cy.layout(sL).lay > 5) {
    const e = cy.layout(sL).eR, rr = cy.layout(sL).rR, q = sL * 0.13;
    for (let i = 0; i < 3; i++) if (hsh(q + i * 2.1) < 0.72) parked(cy, grp, sL - 13 + i * 11 + hsh(q + i) * 3, -(e + 2.3), hsh(q + i + 5) < 0.8 ? 0 : 0.12, CARIDX(q + i * 3));
    for (const o of [-8, 9]) { const d = -(rr - 1.2); for (const [h, dd, hh, th] of [[0.45, 0, 0.08, 0.42], [0.72, 0.2, 0.42, 0.07]]) { const p = cy.at(sL + o, d + dd), g = new THREE.BoxGeometry(th, hh, 1.7); g.rotateY(p[3]); g.translate(p[0], p[1] + h, p[2]); B.add(m.plain, g, [0.42, 0.29, 0.18]); } const p = cy.at(sL + o, d), g = new THREE.BoxGeometry(0.34, 0.42, 1.3); g.rotateY(p[3]); g.translate(p[0], p[1] + 0.21, p[2]); B.add(m.plain, g, [0.5, 0.48, 0.45]); }
    strollers(cy, grp, [[[sL - 14, -(rr - 0.9)], [sL + 14, -(rr - 0.9)], q * 7 + 1], [[sL + 3, -(rr - 0.75)], [sL + 3.1, -(rr - 0.75)], q * 7 + 2, -Math.PI / 2], [[sL + 3.9, -(rr - 0.8)], [sL + 4, -(rr - 0.8)], q * 7 + 3, -Math.PI / 2 + 0.3]]);
  }
  B.flush(grp, shadows);
}

// ================================================================= the village
// what stands where along the street, worked out once per village
function plan(seg) {
  if (seg.plan) return seg.plan;
  const out = [], id = seg.id * 31.7 + 3, st = seg.style | 0;
  const pRow = [0.34, 0.5, 0.06, 0.8][st], gapK = [1, 0.7, 1.7, 0.5][st];
  for (const sg of [1, -1]) {
    let s = seg.s0 + 120 + hsh(id + sg) * 14, i = 0;
    const end = seg.s1 - 120, green = lerp(seg.s0, seg.s1, 0.5);
    while (s < end) {
      const q = id + sg * 11.3 + i * 5.77; i++;
      if (sg < 0 && s > green - 26 && s < green + 6) { out.push({ t: 'green', sg, s: s + 15, w: 30, q }); s += 30; continue; }
      const row = hsh(q) < pRow, w = st === 2 ? 8.5 + hsh(q + 1) * 2.5 : st === 1 ? 7.8 + hsh(q + 1) * 3.6 : row ? 8 + hsh(q + 1) * 2.5 : 9.5 + hsh(q + 1) * 5;
      out.push({ t: 'house', sg, s: s + w / 2, w, q, set: st === 2 ? 2.2 + hsh(q + 2) * 3.4 : row ? 0.2 + (st === 1 ? 0.75 : 0) : hsh(q + 2) < 0.45 && st !== 1 ? 0.25 : 1.6 + hsh(q + 2) * 2.6, row });
      s += w + (row ? (st === 1 ? 0.5 : 0) : (1.6 + hsh(q + 3) * 6.5) * gapK);
      if (!row && hsh(q + 4) < 0.18) s += 10;                          // a garden, a view of the hills
    }
    // a second line of roofs up the slope, and the church among them
    for (let z = seg.s0 + 170; z < seg.s1 - 160; z += 17 + hsh(z) * 14) { const q = id + z * 0.37 + sg; if (sg > 0 && Math.abs(z - green) < 30) { if (!out.some((e) => e.t === 'church')) out.push({ t: 'church', sg, s: green, w: 24, q }); continue; }
      if (st === 3) { for (let r = 0; r < 3; r++) if (hsh(q + r * 2.7) < 0.86) out.push({ t: 'back', sg, s: z + r * 4, w: 9 + hsh(q + 1 + r) * 5, q: q + r * 1.9, rank: r + 1, lat: 13.5 + r * 9.5 + hsh(q + 2 + r) * 2 }); continue; }
      if (hsh(q) < 0.68) out.push({ t: 'back', sg, s: z, w: 9 + hsh(q + 1) * 4, q, lat: 19 + hsh(q + 2) * 13 }); }
  }
  return (seg.plan = out);
}

// a house frame: local x along the street, y up, z towards the street; everything is placed through this
class Frame {
  constructor(cy, B, s, d, sg, yaw = 0, y = null) {
    const p = cy.at(s, d), th = p[3]; this.B = B; this.m = new THREE.Matrix4().makeRotationY(Math.atan2(-sg * Math.cos(th), sg * Math.sin(th)) + yaw); this.m.setPosition(p[0], y ?? p[1], p[2]);
  }
  put(mat, g, col) { g.applyMatrix4(this.m); this.B.add(mat, g, col); }
  box(mat, w, h, d, x, y, z, col, tile = 3) {      // y: bottom
    const g = new THREE.BoxGeometry(w, h, d).toNonIndexed(), P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv;
    for (let i = 0; i < P.count; i++) { const nx = Math.abs(N.getX(i)), ny = Math.abs(N.getY(i)); U.setXY(i, (nx > 0.5 ? P.getZ(i) + z : P.getX(i) + x) / tile, (ny > 0.5 ? P.getZ(i) : P.getY(i) + y + h / 2) / tile); }
    g.translate(x, y + h / 2, z); this.put(mat, g, col);
  }
  tri(mat, pts, col, tile = 3) {                    // a flat polygon fan given by [x, y, z] points; uv from its largest plane
    const pos = [], uv = [], ax = Math.abs(pts[0][0] - pts[1][0]) + Math.abs(pts[0][0] - pts[2][0]) > 0.01 ? 0 : 2;
    for (let i = 1; i < pts.length - 1; i++) for (const p of [pts[0], pts[i], pts[i + 1]]) { pos.push(...p); uv.push(p[ax] / tile, p[1] / tile); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); this.put(mat, g, col);
  }
  // one roof slope: from the eave line (a, b) up to the ridge (c, d), with thickness
  slope(mat, a, b, c, d, th, col, tile = 4) {
    const A = new THREE.Vector3(...a), Bv = new THREE.Vector3(...b), C = new THREE.Vector3(...c), D = new THREE.Vector3(...d), n = new THREE.Vector3().crossVectors(new THREE.Vector3().subVectors(Bv, A), new THREE.Vector3().subVectors(D, A)).normalize().multiplyScalar(th);
    const L = A.distanceTo(Bv), H = A.distanceTo(D), t = [A, Bv, C, D].map((v) => v.clone().add(n)), pos = [], uv = [], quad = (q, u) => { for (const i of [0, 1, 2, 0, 2, 3]) { pos.push(q[i].x, q[i].y, q[i].z); uv.push(...u[i]); } };
    quad(t, [[0, 0], [L / tile, 0], [L / tile, H / tile], [0, H / tile]]);
    const e = [[0, 0], [L / tile, 0], [L / tile, 0.03], [0, 0.03]]; quad([A, Bv, t[1], t[0]], e); quad([Bv, C, t[2], t[1]], e); quad([D, A, t[0], t[3]], e);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); this.put(mat, g, col);
  }
  pane(cell, w, h, x, y, z, lit, face = 0) {        // window or door from the atlas; face: 0 front, 1 = +x side, -1 = -x side
    const g = new THREE.PlaneGeometry(w, h), U = g.attributes.uv; for (let i = 0; i < U.count; i++) U.setX(i, (cell + 0.01 + U.getX(i) * 0.98) / 4);
    if (face) g.rotateY(face * Math.PI / 2); g.translate(x, y + h / 2, z); this.put(lit ? X.win : X.winDark, g, [1, 1, 1]);
  }
}
const HONEY = [[1.0, 0.98, 0.94], [1.02, 0.95, 0.84], [0.93, 0.92, 0.9], [1.05, 0.93, 0.76], [0.98, 0.9, 0.78]];

// a steep gabled volume, ridge along x; gables and roof with an overhang; returns the ridge height
function gabled(F, w, d, eave, pitch, x, z, col, snow, o = {}) {
  const rise = Math.tan(pitch) * d / 2, rm = snow ? X.roofSnow : X.roof, ov = 0.32, oh = Math.tan(pitch) * ov, m = o.mat || X.wall;
  F.box(X.wall, w, eave + 0.8, d, x, -0.8, z, col);
  for (const e of [1, -1]) { const xe = x + e * w / 2, q = [[xe, eave, z + d / 2], [xe, eave, z - d / 2], [xe, eave + rise, z]]; F.tri(m, e > 0 ? q : [q[1], q[0], q[2]], col); }
  const x0 = x - w / 2 - 0.22, x1 = x + w / 2 + 0.22, y0 = eave - oh, y1 = eave + rise;
  F.slope(rm, [x0, y0, z + d / 2 + ov], [x1, y0, z + d / 2 + ov], [x1, y1, z], [x0, y1, z], 0.16, [1, 1, 1]);
  F.slope(rm, [x1, y0, z - d / 2 - ov], [x0, y0, z - d / 2 - ov], [x0, y1, z], [x1, y1, z], 0.16, [1, 1, 1]);
  F.box(snow ? X.snow : X.plain, w + 0.46, 0.16, 0.34, x, y1 + 0.08, z, snow ? [1, 1, 1] : [0.5, 0.46, 0.4]);
  return y1;
}
// the same with the ridge along z (a wing or a gable towards the street)
function gabledZ(F, w, d, eave, pitch, x, z, col, snow, frontMat) {
  const rise = Math.tan(pitch) * w / 2, rm = snow ? X.roofSnow : X.roof, ov = 0.28, oh = Math.tan(pitch) * ov, zf = z + d / 2, zb = z - d / 2, y0 = eave - oh, y1 = eave + rise;
  F.box(X.wall, w, eave + 0.8, d, x, -0.8, z, col);
  F.tri(frontMat || X.wall, [[x - w / 2, eave, zf], [x + w / 2, eave, zf], [x, y1, zf]], frontMat ? [1, 1, 1] : col);
  F.slope(rm, [x + w / 2 + ov, y0, zf + 0.25], [x + w / 2 + ov, y0, zb], [x, y1, zb], [x, y1, zf + 0.25], 0.15, [1, 1, 1]);
  F.slope(rm, [x - w / 2 - ov, y0, zb], [x - w / 2 - ov, y0, zf + 0.25], [x, y1, zf + 0.25], [x, y1, zb], 0.15, [1, 1, 1]);
  F.box(snow ? X.snow : X.plain, 0.3, 0.14, d + 0.25, x, y1 + 0.07, z + 0.12, snow ? [1, 1, 1] : [0.5, 0.46, 0.4]);
  return y1;
}
function chimney(F, x, z, y0, y1, col, snow) {
  F.box(X.wall, 1.15, y1 - y0, 0.8, x, y0, z, col.map((v) => v * 0.94)); F.box(X.plain, 1.35, 0.16, 1.0, x, y1, z, [0.7, 0.6, 0.44]);
  for (const o of [-0.28, 0.28]) { const g = new THREE.CylinderGeometry(0.12, 0.15, 0.5, 8); g.translate(x + o, y1 + 0.4, z); F.put(X.plain, g, [0.62, 0.34, 0.2]); }
  if (snow) F.box(X.snow, 1.36, 0.1, 1.0, x, y1 + 0.16, z, [1, 1, 1]);
}
function house(F, w, q, snow, o = {}) {
  const col = HONEY[Math.floor(hsh(q + 0.2) * HONEY.length)].slice(), d = 6.4 + hsh(q + 0.4) * 1.6, two = hsh(q + 0.6) < 0.7, eave = two ? 4.7 + hsh(q + 0.7) * 0.5 : 3.0 + hsh(q + 0.7) * 0.4, pitch = 0.86 + hsh(q + 0.8) * 0.12;
  const zC = -d / 2, lit = (i) => hsh(q * 1.3 + i * 2.7) < 0.72, sill = (x, y, z, ww) => { F.box(X.plain, ww + 0.24, 0.1, 0.2, x, y - 0.1, z + 0.08, [0.78, 0.68, 0.5]); F.box(X.plain, ww + 0.34, 0.12, 0.12, x, y + 1.2 * (ww > 1.5 ? 1 : 1) + 0.04, z + 0.05, [0.78, 0.68, 0.5]); if (snow) F.box(X.snow, ww + 0.22, 0.05, 0.2, x, y, z + 0.09); };
  const ridge = gabled(F, w, d, eave, pitch, 0, zC, col, snow);
  // front: a wing or gable on some, dormers on others
  const wing = !o.plain && w > 9.5 && hsh(q + 1.1) < 0.5, wx = (hsh(q + 1.3) < 0.5 ? -1 : 1) * (w / 2 - 2.3), pr = 1.0 + hsh(q + 1.4) * 0.6, tim = hsh(q + 1.5) < 0.3;
  if (wing) {
    const e2 = eave + (two ? 0 : 1.4), y1 = gabledZ(F, 4.2, d / 2 + pr, e2, 0.95, wx, -d / 4 + pr / 2, col, snow, tim ? X.timber : null);
    F.pane(1, 1.9, 1.2, wx, 0.95, pr + 0.02, lit(1)); sill(wx, 0.95, pr, 1.9); if (e2 > 4) { F.pane(0, 1.3, 1.2, wx, 3.05, pr + 0.02, lit(2)); sill(wx, 3.05, pr, 1.3); } if (!tim) F.pane(0, 0.8, 0.85, wx, e2 + 0.7, pr + 0.02, lit(3)); void y1;
  }
  const free = []; const nW = Math.max(2, Math.round(w / 3)); for (let i = 0; i < nW; i++) { const x = -w / 2 + (i + 0.5) * w / nW; if (!wing || Math.abs(x - wx) > 2.9) free.push(x); }
  const di = Math.floor(hsh(q + 1.7) * free.length), shop = !o.plain && hsh(q + 1.8) < 0.16;
  free.forEach((x, i) => {
    if (i === di) {
      F.pane(2, 1.15, 2.15, x, 0, 0.03, lit(20)); F.box(X.plain, 1.7, 0.16, 0.7, x, -0.02, 0.4, [0.7, 0.62, 0.48]);
      // porch hood: a tiny gable on brackets
      if (hsh(q + 2) < 0.6) { const rm = snow ? X.roofSnow : X.roof; F.slope(rm, [x + 1.0, 2.35, 0.95], [x + 1.0, 2.35, 0], [x, 3.05, 0], [x, 3.05, 0.95], 0.08); F.slope(rm, [x - 1.0, 2.35, 0], [x - 1.0, 2.35, 0.95], [x, 3.05, 0.95], [x, 3.05, 0], 0.08); F.tri(X.plain, [[x - 0.85, 2.4, 0.9], [x + 0.85, 2.4, 0.9], [x, 2.98, 0.9]], [0.9, 0.86, 0.76]); for (const e of [-0.85, 0.85]) F.box(X.plain, 0.1, 2.35, 0.1, x + e, 0, 0.85, [0.88, 0.85, 0.76]); }
      // a clipped ball in a pot on either side
      for (const e of [-1.35, 1.35]) { const t = new THREE.CylinderGeometry(0.24, 0.18, 0.42, 10); t.translate(x + e, 0.21, 0.5); F.put(X.plain, t, [0.5, 0.33, 0.24]); topiary(F, x + e, 0.72, 0.5, 0.38, snow); }
    } else if (shop && i === (di + 1) % free.length) { F.pane(3, 2.5, 2.3, x, 0.15, 0.05, true); } else { const c = hsh(q + i) < 0.35 ? 1 : 0, ww = c ? 1.75 : 1.25; F.pane(c, ww, 1.2, x, 0.95, 0.03, lit(i + 4)); sill(x, 0.95, 0, ww); }
    if (two) { F.pane(0, 1.2, 1.15, x, 3.0, 0.03, lit(i + 10)); sill(x, 3.0, 0, 1.2); }
    else if (i % 2 === 0 || free.length < 3) {      // dormer
      const y = eave + 0.35, zd = -0.75, dw = 1.7; F.box(X.wall, dw, 1.35, 1.9, x, y - 0.3, zd - 0.6, col); F.pane(0, 1.15, 0.95, x, y + 0.02, zd + 0.37, lit(i + 10));
      const rm = snow ? X.roofSnow : X.roof, yb = y + 0.98, yt = yb + 1.0; F.tri(X.wall, [[x - dw / 2, y + 1.05, zd + 0.35], [x + dw / 2, y + 1.05, zd + 0.35], [x, yt - 0.05, zd + 0.35]], col); F.slope(rm, [x + dw / 2 + 0.2, yb - 0.1, zd + 0.55], [x + dw / 2 + 0.2, yb - 0.1, zd - 1.7], [x, yt, zd - 2.3], [x, yt, zd + 0.55], 0.1); F.slope(rm, [x - dw / 2 - 0.2, yb - 0.1, zd - 1.7], [x - dw / 2 - 0.2, yb - 0.1, zd + 0.55], [x, yt, zd + 0.55], [x, yt, zd - 2.3], 0.1);
    }
  });
  for (const e of [1, -1]) if (hsh(q + 5 + e) < 0.7) F.pane(0, 1.0, 1.05, e * (w / 2 + 0.02), two ? 3.0 : 1.1, zC + 0.6, lit(30 + e), e);
  chimney(F, w / 2 - 0.6, zC, ridge - 1.6, ridge + 1.5, col, snow); if (hsh(q + 3) < 0.6) chimney(F, -w / 2 + 0.6, zC, ridge - 1.6, ridge + 1.25, col, snow);
  return { d, eave, ridge };
}
// clipped evergreen: ball (tall = 0) or cone, with snow on its shoulders
function topiary(F, x, y, z, r, snow, tall = 0) {
  const g = tall ? new THREE.ConeGeometry(r, tall, 12, 5) : new THREE.IcosahedronGeometry(r, 2), P = g.attributes.position, h = tall || 2 * r;
  const G = g.index ? g.toNonIndexed() : g, Q = G.attributes.position; for (let i = 0; i < Q.count; i++) { const k = 0.94 + 0.12 * hsh(Math.round(Q.getX(i) * 60) + Math.round(Q.getY(i) * 60) * 1.7 + Math.round(Q.getZ(i) * 60) * 2.3); Q.setXYZ(i, Q.getX(i) * k, Q.getY(i), Q.getZ(i) * k); } void P;
  G.computeVertexNormals(); const N = G.attributes.normal, c = new Float32Array(Q.count * 3);
  for (let i = 0; i < Q.count; i++) { const a = 0.5 + 0.5 * ss(-h / 2, h / 2, Q.getY(i)), f = snow ? ss(0.25, 0.75, N.getY(i) + (hsh(i * 0.7) - 0.5) * 0.3) : 0; c[i * 3] = lerp(0.1 * a, 0.95, f); c[i * 3 + 1] = lerp(0.2 * a, 0.97, f); c[i * 3 + 2] = lerp(0.08 * a, 1, f); }
  G.setAttribute('color', new THREE.BufferAttribute(c, 3)); G.translate(x, y + (tall ? tall / 2 : 0), z); F.put(X.leaf, G);
}
function shrubby(F, x, y, z, r, q, snow, col = [0.16, 0.26, 0.1]) {
  for (let i = 0; i < 3; i++) { const g = new THREE.IcosahedronGeometry(r * (i ? 0.62 : 0.85), 2), Q = g.attributes.position; for (let k = 0; k < Q.count; k++) { const j = 0.84 + 0.32 * hsh(Math.round(Q.getX(k) * 30) * 1.3 + Math.round(Q.getY(k) * 30) * 2.1 + Math.round(Q.getZ(k) * 30) * 0.7 + q); Q.setXYZ(k, Q.getX(k) * j, Q.getY(k) * j * 0.85, Q.getZ(k) * j); }
    g.computeVertexNormals(); const N = g.attributes.normal, c = new Float32Array(Q.count * 3); for (let k = 0; k < Q.count; k++) { const a = 0.45 + 0.65 * ss(-r, r, Q.getY(k)), f = snow ? ss(0.1, 0.65, N.getY(k) + (hsh(k * 0.9 + q) - 0.5) * 0.5) * 0.95 : 0; for (let e = 0; e < 3; e++) c[k * 3 + e] = lerp(col[e] * a, [0.94, 0.96, 1][e], f); }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3)); const a = q + i * 2.3; g.translate(x + (i ? Math.cos(a) * r * 0.6 : 0), y + r * 0.45, z + (i ? Math.sin(a) * r * 0.4 : 0)); F.put(X.leaf, g); }
}
// a garden tree: trunk, limbs and a loose crown (bare branches with rime under snow)
function gtree(F, x, y, z, h, q, snow) {
  const t = new THREE.CylinderGeometry(0.12, 0.24, h * 0.5, 7); t.translate(x, y + h * 0.25, z); F.put(X.plain, t, [0.26, 0.2, 0.15]);
  for (let i = 0; i < 6; i++) { const a = i * 1.05 + q, l = h * (0.34 + 0.12 * hsh(q + i)), b = new THREE.CylinderGeometry(0.03, 0.09, l, 5); b.translate(0, l / 2, 0); b.rotateZ(0.5 + 0.35 * hsh(q + i * 2)); b.rotateY(a); b.translate(x, y + h * (0.42 + 0.06 * (i % 3)), z); F.put(X.plain, b, snow ? [0.5, 0.48, 0.48] : [0.26, 0.2, 0.15]); }
  const col = snow ? [0.42, 0.4, 0.42] : hsh(q + 9) < 0.35 ? [0.5, 0.31, 0.08] : [0.2, 0.32, 0.1];
  for (let i = 0; i < 5; i++) { const a = i * 1.26 + q, r = h * (snow ? 0.17 : 0.2); shrubby(F, x + Math.cos(a) * h * 0.2 * (i ? 1 : 0), y + h * (0.6 + 0.1 * (i % 2)) + (i ? 0 : h * 0.1), z + Math.sin(a) * h * 0.2 * (i ? 1 : 0), r, q + i, snow, col); }
}

function village(cy, grp, k0, s0, s1, seg, G) {
  const st = seg.style | 0, build = (F, w, q, o) => (st ? TOWN.house[st](F, w, q, snow, o) : house(F, w, q, snow, o));
  const m = mats(cy), B = new Bucket(), snow = seg.snow, statics = grp.userData.statics || (grp.userData.statics = []), P = plan(seg), shadows = cy.opt.shadows;
  const vw = (s) => scenicW(s)[1], rail = (s, sg) => { const l = cy.layout(s); return sg > 0 ? l.rL : l.rR; };
  const gy = (s, d) => { const y = groundAt(cy, k0, d > 0 ? [G.gl] : [G.gr, G.grg, G.gf], s, d); return y ?? cy.yAt(s); };
  const J = [], near = Math.abs((s0 + s1) / 2 - cy.sAt(cy.ni ?? 0)) < 330, soon = (f) => J.unshift(f);
  for (const e of P) {
    if (e.s < s0 || e.s >= s1) continue;
    J.push(() => {
    const rr = rail(e.s, e.sg);
    if (e.t === 'house') {
      const F = new Frame(cy, B, e.s, e.sg * (rr + e.set), e.sg, e.row ? 0 : (hsh(e.q + 6) - 0.5) * 0.12);
      build(F, e.w, e.q, { plain: e.row && hsh(e.q + 7) < 0.5, stair: e.set > 1.5 });
      if (e.set > 1 && !(st === 1 && e.row)) {   // front garden: shrubs and clipped yews against the wall
        const n = 2 + Math.floor(hsh(e.q + 8) * 3); for (let i = 0; i < n; i++) { const x = -e.w / 2 + 1 + (e.w - 2) * hsh(e.q + 9 + i * 1.7); if (st === 2 && Math.abs(x) < 1.5) continue; if (hsh(e.q + i) < (st ? 0.12 : 0.35)) topiary(F, x, 0.02, e.set * 0.55, 0.5, snow, 1.5 + hsh(e.q + i * 3) * 1.1); else shrubby(F, x, 0, st ? e.set - 0.6 : 0.7, 0.5 + 0.35 * hsh(e.q + i * 5), e.q + i, snow, hsh(e.q + i * 7) < 0.25 ? [0.42, 0.1, 0.09] : undefined); }
      }
      if (hsh(e.q + 10) < (st === 3 ? 0.12 : 0.45)) soon(() => gtree(F, e.w / 2 + 1.5, 0, -2 - hsh(e.q + 11) * 4, 5.5 + hsh(e.q + 12) * 3, e.q, snow));
      const by = new Frame(cy, B, e.s, e.sg * (rr + e.set + 11), e.sg); if (hsh(e.q + 13) < (st === 3 ? 0 : 0.4)) soon(() => gtree(by, (hsh(e.q) - 0.5) * 6, 0.1, 0, 6 + hsh(e.q + 14) * 3, e.q + 3, snow));
    } else if (e.t === 'back') {
      const d = e.sg * (rr + e.lat), F = new Frame(cy, B, e.s, d, e.sg, (hsh(e.q + 6) - 0.5) * (st === 3 ? 0.16 : 0.9), gy(e.s, d) - 0.15 + (e.rank ? e.rank * 2.1 - 0.6 : 0)); build(F, e.w, e.q, { plain: true, rank: e.rank }); if (hsh(e.q + 15) < (st === 3 ? 0 : 0.6)) soon(() => gtree(F, -e.w / 2 - 2.5, 0, 1, 6 + hsh(e.q) * 3, e.q, snow));
    } else if (e.t === 'church' && st) {
      const d = e.sg * (rr + 19); TOWN.mosque(new Frame(cy, B, e.s, d, e.sg, 0, gy(e.s, d) - 0.2), st, e.q, snow);
    } else if (e.t === 'church') {
      const d = e.sg * (rr + 25), y = gy(e.s, d) - 0.2, F = new Frame(cy, B, e.s, d, e.sg, 0, y), col = [0.96, 0.93, 0.88];
      gabled(F, 17, 8, 6.2, 0.9, 3, 0, col, snow); F.box(m.wall, 5.4, 16, 5.4, -8, -1, 0, col); F.box(m.plain, 5.9, 0.35, 5.9, -8, 14.6, 0, [0.75, 0.66, 0.48]);
      for (let i = 0; i < 4; i++) for (const [ax, az] of [[1, 0], [0, 1]]) for (const sd of [-1, 1]) F.box(m.wall, 0.8, 0.9, 0.8, -8 + (ax ? sd * 2.4 : -2.1 + i * 1.4), 15, az ? sd * 2.4 : -2.1 + i * 1.4, col);
      const sp = new THREE.ConeGeometry(3.1, 9.5, 4, 1); sp.rotateY(Math.PI / 4); sp.translate(-8, 19.7, 0); F.put(snow ? m.roofSnow : m.roof, sp, [0.95, 0.95, 0.95]);
      for (const zf of [2.72]) { F.pane(0, 1.2, 2.2, -8, 9.8, zf, true); F.pane(0, 1.0, 2.4, -8, 2.5, zf, true); } for (let i = 0; i < 4; i++) F.pane(0, 1.2, 2.9, -2.8 + i * 3.9, 2.2, 4.03, true);
      for (let i = 0; i < 9; i++) { const x = -4 + hsh(e.q + i) * 16, z = 6 + hsh(e.q + i * 2) * 5; F.box(m.plain, 0.6, 0.9, 0.12, x, -0.1, z, [0.6, 0.58, 0.54]); if (snow) F.box(m.snow, 0.62, 0.06, 0.16, x, 0.8, z); }
      topiary(F, 11.5, -0.2, 7, 1.1, snow, 4.5); topiary(F, -2.5, -0.2, 8, 1.0, snow, 4);
    } else if (e.t === 'green') {
      // the green: a fir (with lights in the snow), a stone cross, a bench
      const F = new Frame(cy, B, e.s, e.sg * (rr + 7), e.sg), bench = (x, z) => { F.box(m.plain, 1.7, 0.08, 0.45, x, 0.42, z, [0.36, 0.25, 0.16]); F.box(m.plain, 1.7, 0.4, 0.07, x, 0.55, z - 0.2, [0.36, 0.25, 0.16]); F.box(m.iron, 1.4, 0.42, 0.3, x, 0, z); if (snow) F.box(m.snow, 1.66, 0.08, 0.42, x, 0.5, z + 0.02); };
      if (st) {      // the square of the other villages: a fountain, benches, and a great plane tree, firs and hay, or orange trees in stone tubs
        F.box(st === 3 ? m.ashlar : m.plain, 24, 0.5, 12, 1, -0.2, -1.5, st === 3 ? [0.9, 0.85, 0.76] : st === 2 ? [0.3, 0.27, 0.2] : [0.5, 0.48, 0.44]); TOWN.fountain(F, st, -7, -2.5, snow); bench(-2.5, 2.5); bench(4, 2.5);
        if (st === 1) { soon(() => gtree(F, 3.5, 0, -2, 12, e.q, snow)); F.box(m.wall, 3.2, 0.5, 3.2, 3.5, 0, -2, [0.85, 0.82, 0.77]); F.box(m.plain, 3.4, 0.1, 3.4, 3.5, 0.5, -2, [0.6, 0.56, 0.5]); }
        else if (st === 2) { for (const [x, z, h] of [[2, -4, 9], [7, -3, 7.5], [11, -5, 10]]) for (let t = 0; t < 6; t++) soon(() => topiary(F, x, 0.7 + t * h * 0.13, z, h * (0.27 - t * 0.038), snow, h * 0.24)); for (const x of [5, 9]) { const g = new THREE.ConeGeometry(1.3, 2.6, 12, 3); g.translate(x, 1.3, 1.2); F.put(m.plain, g, snow ? [0.86, 0.88, 0.92] : [0.56, 0.44, 0.2]); const p = new THREE.CylinderGeometry(0.05, 0.05, 3.2, 5); p.translate(x, 1.6, 1.2); F.put(m.plain, p, [0.3, 0.2, 0.12]); } }
        else for (const x of [1, 5, 9]) { F.box(m.ashlar, 1.3, 0.75, 1.3, x, 0, -2, [0.95, 0.88, 0.76]); soon(() => shrubby(F, x, 1.6, -2, 1.05, e.q + x, snow, [0.12, 0.24, 0.07])); const t = new THREE.CylinderGeometry(0.09, 0.12, 1.3, 7); t.translate(x, 1.2, -2); F.put(m.plain, t, [0.3, 0.22, 0.15]); if (!snow) for (let i = 0; i < 9; i++) { const a = i * 2.4, g = new THREE.IcosahedronGeometry(0.1, 0); g.translate(x + Math.cos(a) * 0.95, 1.7 + hsh(i + x) * 0.9, -2 + Math.sin(a) * 0.95); F.put(m.plain, g, [0.8, 0.34, 0.04]); } }
        return;
      }
      for (let t = 0; t < 7; t++) soon(() => topiary(F, 0, 0.8 + t * 1.05, 0, 2.5 - t * 0.33, snow, 1.9));
      const tr = new THREE.CylinderGeometry(0.2, 0.28, 1.2, 8); tr.translate(0, 0.5, 0); F.put(m.plain, tr, [0.3, 0.22, 0.15]);
      if (snow) soon(() => { const fl = []; for (let i = 0; i < 130; i++) { const u = i / 130, a = i * 0.62, r = (1 - u) * 2.35 + 0.12, b = new THREE.OctahedronGeometry(0.055, 0); b.translate(Math.cos(a) * r, 1.0 + u * 7.4, Math.sin(a) * r); b.setAttribute('color', new THREE.BufferAttribute(new Float32Array(b.attributes.position.count * 3).fill(1), 3)); fl.push(b); } F.put(m.fairy, fuse(fl)); });
      F.box(m.plain, 2.2, 0.3, 2.2, -8, 0, 1, [0.72, 0.65, 0.5]); F.box(m.plain, 1.4, 0.3, 1.4, -8, 0.3, 1, [0.72, 0.65, 0.5]); F.box(m.plain, 0.34, 3.2, 0.34, -8, 0.6, 1, [0.78, 0.7, 0.54]); F.box(m.plain, 1.2, 0.3, 0.3, -8, 3.0, 1, [0.78, 0.7, 0.54]);
      F.box(m.plain, 1.7, 0.08, 0.45, 6, 0.42, 3, [0.36, 0.25, 0.16]); F.box(m.plain, 1.7, 0.4, 0.07, 6, 0.55, 2.8, [0.36, 0.25, 0.16]); F.box(m.iron, 1.4, 0.42, 0.3, 6, 0, 3); if (snow) F.box(m.snow, 1.66, 0.08, 0.42, 6, 0.5, 3.02);
      soon(() => gtree(F, 11, 0, -3, 8.5, e.q, snow));
    }
    });
  }
  // ---- boundary: drystone walls and hedges where no house stands right on the verge; rough ground cover behind
  for (const sg of [1, -1]) J.push(() => {
    const flush = P.filter((e) => e.t === 'house' && e.sg === sg && e.set < 1), at = (s) => flush.some((e) => s > e.s - e.w / 2 - 0.3 && s < e.s + e.w / 2 + 0.3);
    const inV = (s) => vw(s) > 0.55 && s > seg.s0 - 90 && s < seg.s1 + 90, hedge = (s) => st < 2 && hsh(Math.floor(s / 24) * 3.7 + sg) < (st ? 0.15 : 0.36);
    for (const kind of [0, 1]) for (const [a, b] of runs((r) => { const s = cy.sAt(k0 + r); return inV(s) && !at(s) && (hedge(s) ? 1 : 0) === kind; })) {
      if (!kind && st === 2) {      // split-rail fence
        for (const h of [0.45, 0.85]) B.add(m.plain, ribbon(cy, k0, a, b, (k) => { const d = sg * (cy.railK(k, sg) + 0.2), q = 0.05; return sg > 0 ? [[h, d + q], [h + 0.12, d + q], [h + 0.12, d - q], [h, d - q]] : [[h, d + q], [h + 0.12, d + q], [h + 0.12, d - q], [h, d - q]]; }, 1 / 3), [0.36, 0.25, 0.16]);
        for (let r = a; r <= b; r++) { const s = cy.sAt(k0 + r), p = cy.at(s, sg * (rail(s, sg) + 0.2)), g = new THREE.BoxGeometry(0.13, 1.25, 0.13); g.rotateY(p[3]); g.translate(p[0], p[1] + 0.5, p[2]); B.add(m.plain, g, [0.3, 0.21, 0.13]); if (snow) { const c = new THREE.BoxGeometry(0.17, 0.07, 0.17); c.translate(p[0], p[1] + 1.16, p[2]); B.add(m.snow, c); } }
      } else if (!kind) {
        const top = (k) => 0.92 + 0.06 * n1(cy.sAt(k) / 1.3 + sg * 9), D = (k) => sg * cy.railK(k, sg);
        B.add(st === 3 ? m.ashlar : st === 1 ? m.plaster : m.wall, ribbon(cy, k0, a, b, (k) => { const d = D(k), h = top(k); return sg > 0 ? [[-0.3, d + 0.42], [h, d + 0.36], [h, d + 0.02], [-0.3, d - 0.04]] : [[-0.3, d + 0.04], [h, d - 0.02], [h, d - 0.36], [-0.3, d - 0.42]]; }, 1 / 3), [0.92, 0.9, 0.86]);
        for (let r = a; r < b; r++) for (let i = 0; i < 4; i++) { const s = cy.sAt(k0 + r) + i * 0.5 + 0.25, p = cy.at(s, sg * (rail(s, sg) + 0.19)), g = new THREE.BoxGeometry(0.46, 0.16 + 0.12 * hsh(s * 3), 0.42 + 0.08 * hsh(s * 5)); g.rotateY(p[3] + (hsh(s) - 0.5) * 0.2); g.translate(p[0], p[1] + top(k0 + r) + 0.07, p[2]); B.add(snow ? m.snow : m.plain, g, snow ? [1, 1, 1] : st === 1 ? [0.42 + 0.12 * hsh(s * 7), 0.2, 0.12] : [0.6 + 0.14 * hsh(s * 7), 0.54 + 0.1 * hsh(s * 7), 0.4]); }
      } else for (let r = a; r < b; r++) {
        const s = cy.sAt(k0 + r) + 1, p = cy.at(s, sg * (rail(s, sg) + 0.45)), g = new THREE.BoxGeometry(0.95, 1.25, 2.1, 3, 3, 5).toNonIndexed(), Q = g.attributes.position; for (let i = 0; i < Q.count; i++) { const h = hsh(Math.round(Q.getX(i) * 20) * 1.7 + Math.round(Q.getY(i) * 20) * 2.3 + Math.round((Q.getZ(i) + s) * 20) * 0.9); if (Math.abs(Q.getZ(i)) < 1) Q.setXYZ(i, Q.getX(i) + (h - 0.5) * 0.18, Q.getY(i) + (h - 0.5) * 0.14, Q.getZ(i)); }
        g.computeVertexNormals(); const N = g.attributes.normal, c = new Float32Array(Q.count * 3), red = hsh(Math.floor(s / 24) + 5) < 0.3; for (let i = 0; i < Q.count; i++) { const a2 = 0.55 + 0.5 * ss(-0.6, 0.6, Q.getY(i)), f = snow ? ss(0.4, 0.8, N.getY(i)) : 0, k = red ? [0.34, 0.12, 0.08] : [0.13, 0.22, 0.08]; for (let q = 0; q < 3; q++) c[i * 3 + q] = lerp(k[q] * a2, [0.95, 0.97, 1][q], f); }
        g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.rotateY(p[3]); g.translate(p[0], p[1] + 0.6, p[2]); B.add(m.leaf, g);
      }
    }
  });
  // ---- slush on the street
  if (snow) for (const [a, b] of runs((r) => scenicW(cy.sAt(k0 + r))[2] > 0.25)) {
    const pos = [], uv = [], idx = [], N = 5; for (let r = a; r <= b; r++) { const k = k0 + r, L = cy.lyK(k), th = cy.th[k], s = cy.sAt(k); for (let i = 0; i < N; i++) { const u = i / (N - 1), d = lerp(-L.eR - 0.15, L.eL + 0.15, u); pos.push(cy.px[k] + Math.cos(th) * d, cy.y[k] + 0.05, cy.pz[k] - Math.sin(th) * d); uv.push(u, s / 22); if (r > a && i) { const q = (r - a) * N + i; idx.push(q - N - 1, q - 1, q - N, q - N, q - 1, q); } } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); { const n = g.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0); }
    const mesh = new THREE.Mesh(g, m.slush); mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; mesh.renderOrder = 1; grp.add(mesh);
  }
  // ---- street lamps, parked cars, people
  for (let s = Math.ceil(s0 / 34) * 34; s < s1; s += 34) {
    if (s < seg.s0 + 90 || s > seg.s1 - 90) continue; const sg = Math.round(s / 34) % 2 ? 1 : -1, d = sg * (cy.layout(s).eL + 0.9), F = new Frame(cy, B, s, d, sg);
    for (const [r0, r1, h, y] of [[0.16, 0.2, 0.5, 0], [0.06, 0.1, 3.1, 0.5], [0.1, 0.07, 0.14, 3.55]]) { const g = new THREE.CylinderGeometry(r0, r1, h, 10); g.translate(0, y + h / 2, 0); F.put(m.iron, g); }
    F.box(m.iron, 0.7, 0.05, 0.05, 0, 3.35, 0); { const g = new THREE.CylinderGeometry(0.21, 0.13, 0.46, 6); g.translate(0, 3.95, 0); F.put(m.lantern, g); const t = new THREE.ConeGeometry(0.29, 0.26, 6); t.translate(0, 4.3, 0); F.put(snow ? m.snow : m.iron, t); }
    const p = cy.at(s, d); statics.push({ x: p[0], z: p[2], r: 0.2, name: 'Sokak lambası' });
    { const pos = [], uv = [], idx = [], n = 5; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const q = cy.at(s - 5 + 2.5 * i, d - 5 + 2.5 * j); pos.push(q[0], q[1] + 0.12, q[2]); uv.push(j / 4, i / 4); if (i && j) { const v = i * n + j; idx.push(v - n - 1, v - 1, v - n, v - n, v - 1, v); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); B.add(m.pool, g); }
  }
  const walk = [];
  for (let s = Math.ceil(s0 / 25) * 25; s < s1; s += 25) {
    if (s < seg.s0 + 120 || s > seg.s1 - 120) continue; const q = s * 0.17 + seg.id;
    if (hsh(q) < 0.3) { const sg = hsh(q + 1) < 0.5 ? 1 : -1; parked(cy, grp, s + 8, sg * (cy.layout(s).eL + 1.75), sg > 0 ? Math.PI : 0, CARIDX(q)); }
    if (hsh(q + 2) < 0.5) { const sg = hsh(q + 3) < 0.5 ? 1 : -1, d = sg * (rail(s, sg) - 0.7); walk.push([[s - 14, d], [s + 14, d], q * 3 + 1]); if (hsh(q + 4) < 0.5) walk.push([[s - 14, d - sg * 0.7], [s + 14, d - sg * 0.7], q * 3 + 1.01]); }
  }
  strollers(cy, grp, walk);
  let F2 = null;                                   // merging: one material per step
  for (let i = 0; i < 14; i++) J.push(() => { F2 ??= B.jobs(grp, shadows); F2.shift()?.(); });
  later(grp, J, near);
}

// ================================================================= falling snow around the camera
export class Snowfall {
  constructor(scene, n = 900) {
    const p = new Float32Array(n * 3); for (let i = 0; i < n * 3; i++) p[i] = Math.random();
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    this.m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, uniforms: { t: { value: 0 }, k: { value: 0 }, c: { value: new THREE.Vector3() }, px: { value: 1 } },
      vertexShader: `uniform float t, k, px; uniform vec3 c; varying float a; void main(){ vec3 b = vec3(34., 16., 34.); vec3 p = position * b; p.y -= t * (1.1 + position.x * .7); p.x += sin(t * .7 + position.z * 40.) * .6 + t * .35; p.z += cos(t * .5 + position.x * 30.) * .5;
        p = mod(p - c, b) - b * .5 + c; vec4 v = viewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * v; float d = -v.z; a = k * smoothstep(17., 9., d) * smoothstep(.4, 1.6, d) * step(position.y * .0 + position.x, k + .2); gl_PointSize = px * (.045 + .04 * position.y) / max(d, .3); }`,
      fragmentShader: `varying float a; void main(){ float r = length(gl_PointCoord - .5); gl_FragColor = vec4(1., 1., 1., a * smoothstep(.5, .15, r) * .85); }` });
    this.o = new THREE.Points(g, this.m); this.o.frustumCulled = false; this.o.visible = false; this.o.userData.noTod = true; this.m.userData.noTod = true; scene.add(this.o);
  }
  update(dt, cam, k, h) { this.o.visible = k > 0.02; if (!this.o.visible) return; const u = this.m.uniforms; u.t.value += dt; u.k.value = k; u.c.value.copy(cam.position); u.px.value = h / (2 * Math.tan(cam.fov * Math.PI / 360)); }
}
export function warm(cy) { mats(cy); geos(); seaMat(); backMat(); return { inst: [X.granite, X.bush, X.leaf] }; }
