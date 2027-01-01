// Three more kinds of mountain settlement next to the stone cottages in scenic.js:
//   1 osmanli  Ottoman town: plastered upper floors with bay windows leaning over stone ground floors, tiled hip roofs
//   2 yayla    highland village: log houses on stone bases, wide gables to the street, balconies with flowers
//   3 teras    terraced limestone town: flat roofs, arched windows, domes, one row of cubes above the other
// scenic.js hands over its materials and small helpers (T); everything is placed through its Frame (x along the street,
// y up, z towards the street, the street front at z = 0).
import * as THREE from 'three';

export const STYLES = ['Stone village', 'Ottoman town', 'Highland village', 'Terraced stone town'];
const WOOD = [0.2, 0.125, 0.075], WOODL = [0.42, 0.27, 0.16];

export function townMats(T) {
  const { X, tex, canvas, detail } = T, S = 512;
  let sd = 991; const rnd = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  const wrap = (g, x, y, r, f) => { for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) f(x + ox, y + oy); };
  // lime plaster: soft trowel marks, damp stains, a few hairline cracks
  X.plaster = new THREE.MeshStandardMaterial({ map: tex(canvas(S, S, (g) => {
    g.fillStyle = '#d9d3c6'; g.fillRect(0, 0, S, S);
    for (let i = 0; i < 240; i++) { const x = rnd() * S, y = rnd() * S, r = 20 + rnd() * 70, d = rnd() < 0.5; wrap(g, x, y, r, (a, b) => { const q = g.createRadialGradient(a, b, 0, a, b, r); q.addColorStop(0, d ? 'rgba(120,100,75,0.07)' : 'rgba(255,252,244,0.10)'); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.fillRect(a - r, b - r, 2 * r, 2 * r); }); }
    g.strokeStyle = 'rgba(90,75,60,0.16)'; g.lineWidth = 1; for (let i = 0; i < 14; i++) { let x = rnd() * S, y = rnd() * S; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 6; k++) { x += (rnd() - 0.5) * 34; y += rnd() * 26; g.lineTo(x, y); } g.stroke(); }
  })), roughness: 0.93, vertexColors: true });
  detail(X.plaster, { macro: 0.12, macroScale: 1 / 6, fine: 0.05, fineScale: 1 / 0.7, tint: [0.88, 0.82, 0.72], tintAmt: 0.35 });
  // round clay tiles, 3 m per texture: rows of half-pipes, every tile fired a little differently
  X.tile = new THREE.MeshStandardMaterial({ map: tex(canvas(S, S, (g) => {
    g.fillStyle = '#4a2c21'; g.fillRect(0, 0, S, S); const w = S / 16, h = S / 10;
    for (let r = 0; r < 10; r++) for (let c = 0; c < 16; c++) { const a = rnd(), x = c * w, y = r * h, q = g.createLinearGradient(x, 0, x + w, 0), L = 36 + a * 14, H = 12 + rnd() * 11, C = 31 + rnd() * 15; q.addColorStop(0, `hsl(${H},${C}%,${L * 0.45}%)`); q.addColorStop(0.45, `hsl(${H},${C}%,${L}%)`); q.addColorStop(1, `hsl(${H},${C}%,${L * 0.5}%)`); g.fillStyle = q; g.fillRect(x, y, w, h - 3); g.fillStyle = 'rgba(20,8,4,0.55)'; g.fillRect(x, y + h - 4, w, 4); }
    for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(${rnd() < 0.5 ? '122,120,96' : '40,32,27'},${rnd() * 0.3})`; g.beginPath(); g.arc(rnd() * S, rnd() * S, 3 + rnd() * 10, 0, 7); g.fill(); }
  })), roughness: 0.88, vertexColors: true, side: THREE.DoubleSide });
  detail(X.tile, { macro: 0.26, macroScale: 1 / 6, fine: 0.07, fineScale: 1 / 0.8 }); { const p = X.tile.onBeforeCompile, k = X.tile.customProgramCacheKey(); X.tile.onBeforeCompile = (sh, r) => { p.call(X.tile, sh, r); sh.fragmentShader = sh.fragmentShader.replace('/*surface*/', 'float li = smoothstep(.46, .74, fbm2(vWPd.xz * .62 + vWPd.y * .4)) * .55 + .45 * smoothstep(.4, .75, fbm2(vWPd.xz * .07)), lm = dot(diffuseColor.rgb, vec3(.35, .5, .15)); diffuseColor.rgb = mix(diffuseColor.rgb, lm * vec3(1.02, 1., .86), li * .46) * (1. - .16 * li);'); }; X.tile.customProgramCacheKey = () => k + '|kiremit'; }      // lichen, soot and sun: patches where the red is gone
  // squared logs with chinking, 2.4 m per texture
  X.log = new THREE.MeshStandardMaterial({ map: tex(canvas(S, S, (g) => {
    const n = 10, h = S / n; for (let r = 0; r < n; r++) { const y = r * h, a = rnd(), q = g.createLinearGradient(0, y, 0, y + h); q.addColorStop(0, `hsl(${24 + a * 8},38%,${30 + a * 10}%)`); q.addColorStop(0.35, `hsl(${26 + a * 8},40%,${42 + a * 12}%)`); q.addColorStop(1, `hsl(${22 + a * 6},38%,${22 + a * 6}%)`); g.fillStyle = q; g.fillRect(0, y, S, h); g.fillStyle = 'rgba(18,10,6,0.8)'; g.fillRect(0, y + h - 5, S, 5);
      for (let i = 0; i < 26; i++) { g.fillStyle = `rgba(${rnd() < 0.6 ? '30,16,8' : '220,180,130'},${rnd() * 0.16})`; g.fillRect(rnd() * S, y + 3 + rnd() * (h - 10), 40 + rnd() * 160, 1 + rnd() * 1.5); } }
  })), roughness: 0.86, vertexColors: true });
  detail(X.log, { macro: 0.16, macroScale: 1 / 5, fine: 0.05 });
  // smooth ashlar, 3 m per texture: large, regular, tightly jointed blocks
  X.ashlar = new THREE.MeshStandardMaterial({ map: tex(canvas(S, S, (g) => {
    const n = 8, h = S / n; for (let r = 0; r < n; r++) { let x = -(r % 2) * 40 - rnd() * 20; while (x < S) { const w = 62 + rnd() * 44; for (const ox of [0, S]) { g.fillStyle = `hsl(${36 + rnd() * 6},${26 + rnd() * 10}%,${63 + rnd() * 9}%)`; g.fillRect(x + ox, r * h, w, h); g.strokeStyle = 'rgba(95,70,40,0.42)'; g.lineWidth = 2; g.strokeRect(x + ox, r * h, w, h); } x += w; } }
    for (let i = 0; i < 3500; i++) { g.fillStyle = `rgba(${rnd() < 0.5 ? '90,65,35' : '255,245,220'},${rnd() * 0.09})`; g.fillRect(rnd() * S, rnd() * S, 1 + rnd() * 3, 1 + rnd() * 2); }
  })), roughness: 0.92, vertexColors: true });
  detail(X.ashlar, { macro: 0.16, macroScale: 1 / 8, fine: 0.05, fineScale: 1 / 0.8, tint: [0.9, 0.82, 0.7], tintAmt: 0.45 });
  // windows and doors: 0 tall sash window, 1 shuttered window, 2 studded double door, 3 plank door, 4 arched window,
  // 5 arched door, 6 bazaar shop front, 7 lattice window; the wall around an arch is painted in, so 4 and 5 suit ashlar only
  const C = 128, N = 8, STONE = '#c9ac7c';
  const arch = (g, x, y, w, h) => { g.beginPath(); g.moveTo(x, y + h); g.lineTo(x, y + w / 2); g.arc(x + w / 2, y + w / 2, w / 2, Math.PI, 0); g.lineTo(x + w, y + h); g.closePath(); };
  const glassy = (g, x, y, w, h) => { const q = g.createLinearGradient(x, y, x + w, y + h); q.addColorStop(0, '#54636f'); q.addColorStop(0.5, '#1b242c'); q.addColorStop(1, '#2b3842'); return q; };
  const W = canvas(C * N, C, (g) => {
    const at = (i, f) => { g.save(); g.translate(i * C, 0); g.beginPath(); g.rect(0, 0, C, C); g.clip(); f(); g.restore(); };
    at(0, () => { g.fillStyle = '#4a2f1e'; g.fillRect(0, 0, C, C); g.fillStyle = '#e4dccb'; g.fillRect(12, 8, C - 24, C - 16); g.fillStyle = glassy(g, 0, 0, C, C); g.fillRect(18, 13, C - 36, C - 26); g.fillStyle = '#e4dccb'; g.fillRect(C / 2 - 3, 8, 6, C - 16); g.fillRect(12, 50, C - 24, 6); g.fillRect(12, 88, C - 24, 3); });
    at(1, () => { g.fillStyle = '#6b4427'; g.fillRect(0, 0, C, C); for (const x of [0, 94]) { g.fillStyle = '#3f6a4c'; g.fillRect(x + 2, 6, 30, C - 12); g.fillStyle = 'rgba(0,0,0,0.28)'; for (let y = 14; y < C - 12; y += 9) g.fillRect(x + 6, y, 22, 3); } g.fillStyle = '#efe8d8'; g.fillRect(35, 6, 58, C - 12); g.fillStyle = glassy(g, 35, 0, 58, C); g.fillRect(40, 11, 48, C - 22); g.fillStyle = '#efe8d8'; g.fillRect(61, 6, 5, C - 12); g.fillRect(35, 58, 58, 5); });
    at(2, () => { g.fillStyle = '#8d8272'; g.fillRect(0, 0, C, C); g.fillStyle = '#4b2c1a'; g.fillRect(9, 7, C - 18, C); g.fillStyle = '#613a22'; g.fillRect(13, 24, 49, C); g.fillRect(66, 24, 49, C); g.fillStyle = glassy(g, 0, 8, C, 16); g.fillRect(13, 10, C - 26, 11); g.fillStyle = '#1c120c'; for (const x of [22, 42, 76, 96]) for (let y = 34; y < C; y += 20) { g.beginPath(); g.arc(x + 4, y, 2.4, 0, 7); g.fill(); } g.fillStyle = '#b08a3e'; for (const x of [56, 72]) { g.beginPath(); g.arc(x, 78, 4, 0, 7); g.fill(); } });
    at(3, () => { g.fillStyle = '#3a2417'; g.fillRect(0, 0, C, C); for (let i = 0; i < 6; i++) { g.fillStyle = i % 2 ? '#7c5230' : '#6e4628'; g.fillRect(10 + i * 18, 8, 17, C); } g.fillStyle = '#4a2e1b'; g.fillRect(10, 34, 108, 9); g.fillRect(10, 96, 108, 9); g.fillStyle = '#17110c'; g.beginPath(); g.arc(102, 70, 4, 0, 7); g.fill(); });
    at(4, () => { g.fillStyle = STONE; g.fillRect(0, 0, C, C); g.fillStyle = '#dcc498'; arch(g, 14, 4, 100, 124); g.fill(); g.strokeStyle = 'rgba(100,70,35,0.55)'; g.lineWidth = 2; g.stroke(); g.fillStyle = '#35424c'; arch(g, 28, 18, 72, 110); g.fill(); g.fillStyle = glassy(g, 28, 18, 72, 110); arch(g, 32, 22, 64, 106); g.fill(); g.fillStyle = '#5a3c26'; g.fillRect(61, 20, 6, 108); g.fillRect(28, 56, 72, 5); g.fillRect(28, 92, 72, 4); });
    at(5, () => { g.fillStyle = STONE; g.fillRect(0, 0, C, C); g.fillStyle = '#dcc498'; arch(g, 8, 2, 112, 126); g.fill(); g.strokeStyle = 'rgba(100,70,35,0.55)'; g.lineWidth = 3; g.stroke(); g.fillStyle = '#2f6473'; arch(g, 26, 20, 76, 108); g.fill(); g.strokeStyle = '#1d4450'; g.lineWidth = 3; g.beginPath(); g.moveTo(64, 20); g.lineTo(64, C); g.moveTo(26, 58); g.lineTo(102, 58); g.stroke(); g.fillStyle = '#c9a24a'; g.beginPath(); g.arc(72, 90, 4, 0, 7); g.fill(); });
    at(6, () => { g.fillStyle = '#4b2f1c'; g.fillRect(0, 0, C, C); g.fillStyle = '#8b2a22'; g.fillRect(4, 4, C - 8, 20); g.fillStyle = '#e8d9b0'; for (let i = 0; i < 9; i++) g.fillRect(16 + i * 11, 11, 7, 6); g.fillStyle = glassy(g, 0, 28, C, 60); g.fillRect(8, 30, C - 16, 58); g.fillStyle = '#4b2f1c'; g.fillRect(44, 28, 5, 62); g.fillRect(80, 28, 5, 62); g.fillStyle = '#6b4528'; g.fillRect(8, 92, C - 16, C); for (let i = 0; i < 10; i++) { g.fillStyle = ['#c8532c', '#d9a531', '#6a8a3a', '#8a2f3a'][i % 4]; g.beginPath(); g.arc(16 + i * 11, 88, 6, 0, 7); g.fill(); } });
    at(7, () => { g.fillStyle = '#4a2f1e'; g.fillRect(0, 0, C, C); g.fillStyle = '#20170f'; g.fillRect(10, 8, C - 20, C - 16); g.strokeStyle = '#7a5232'; g.lineWidth = 3; for (let i = -C; i < C * 2; i += 13) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + C, C); g.moveTo(i + C, 0); g.lineTo(i, C); g.stroke(); } g.lineWidth = 12; g.strokeStyle = '#4a2f1e'; g.strokeRect(6, 6, C - 12, C - 12); });
  });
  const E = canvas(C * N, C, (g) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, C * N, C);
    const warm = (x, y, w, h) => { const q = g.createRadialGradient(x + w / 2, y + h * 0.6, 2, x + w / 2, y + h * 0.6, Math.max(w, h) * 0.8); q.addColorStop(0, '#ffd394'); q.addColorStop(0.6, '#ea9d48'); q.addColorStop(1, '#6e3c14'); return q; };
    const box = (i, x, y, w, h) => { g.fillStyle = warm(i * C + x, y, w, h); g.fillRect(i * C + x, y, w, h); };
    for (const [x, w] of [[18, 43], [67, 43]]) { box(0, x, 13, w, 37); box(0, x, 56, w, 32); box(0, x, 91, w, 23); } for (const [x, w] of [[40, 21], [66, 22]]) { box(1, x, 11, w, 47); box(1, x, 63, w, 54); }
    box(2, 13, 10, C - 26, 11); g.fillStyle = warm(4 * C + 32, 22, 64, 106); arch(g, 4 * C + 32, 22, 64, 106); g.fill(); g.fillStyle = '#000'; g.fillRect(4 * C + 61, 20, 6, 108); g.fillRect(4 * C + 28, 56, 72, 5); g.fillRect(4 * C + 28, 92, 72, 4); for (const x of [8, 49, 85]) box(6, x, 30, 34, 56);
  });
  X.win2 = new THREE.MeshStandardMaterial({ map: tex(W), emissiveMap: tex(E), emissive: 0xffffff, emissiveIntensity: 1.5, roughness: 0.35, metalness: 0.05, envMap: X.win.envMap, envMapIntensity: 0.5, vertexColors: true });
  X.win2Dark = X.win2.clone(); X.win2Dark.emissive = new THREE.Color(0); X.win2Dark.emissiveMap = null;
  return [X.plaster, X.tile, X.log, X.ashlar, X.win2, X.win2Dark];
}

export function townKit(T) {
  const { X, hsh, topiary } = T;
  const pane = (F, cell, w, h, x, y, z, lit, face = 0, col = [1, 1, 1]) => {
    const g = new THREE.PlaneGeometry(w, h), U = g.attributes.uv; for (let i = 0; i < U.count; i++) U.setX(i, (cell + 0.01 + U.getX(i) * 0.98) / 8);
    if (face) g.rotateY(face * Math.PI / 2); g.translate(x, y + h / 2, z); F.put(lit ? X.win2 : X.win2Dark, g, col);
  };
  // a flat piece of roof given by its corners (first two on the eave); the tiles run straight up the slope
  const facet = (F, mat, P, col, tile = 3) => {
    const V = P.map((p) => new THREE.Vector3(...p)), u = V[1].clone().sub(V[0]).normalize(), n = u.clone().cross(V[V.length - 1].clone().sub(V[0])).normalize(), v = n.clone().cross(u), pos = [], uv = [], nor = [];
    for (let i = 1; i < V.length - 1; i++) for (const p of [V[0], V[i], V[i + 1]]) { const d = p.clone().sub(V[0]); pos.push(p.x, p.y, p.z); uv.push(d.dot(u) / tile, d.dot(v) / tile); nor.push(n.x, n.y, n.z); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); F.put(mat, g, col);
  };
  // hipped roof over a w x d rectangle centred on (x, z), with a boarded soffit under wide eaves
  const hip = (F, w, d, y, pitch, ov, x, z, snow, mat = X.tile, col = [1, 1, 1]) => {
    const m = snow ? X.roofSnow : mat, W = w / 2 + ov, D = d / 2 + ov, r = Math.min(W, D), h = Math.tan(pitch) * r, rx = Math.max(0, W - r), rz = Math.max(0, D - r), c = snow ? [1, 1, 1] : col, y0 = y + 0.1;
    F.box(X.plain, 2 * W, 0.12, 2 * D, x, y, z, WOOD);
    const A = [x - W, y0, z + D], B = [x + W, y0, z + D], C = [x + W, y0, z - D], E = [x - W, y0, z - D], R = [x - rx, y0 + h, z + rz], S = [x + rx, y0 + h, z + rz], S2 = [x + rx, y0 + h, z - rz], R2 = [x - rx, y0 + h, z - rz];
    const quad = (a, b, p, q) => facet(F, m, p.every((v, i) => Math.abs(v - q[i]) < 1e-6) ? [a, b, p] : [a, b, p, q], c);
    quad(A, B, S, R); quad(B, C, S2, S); quad(C, E, R2, S2); quad(E, A, R, R2);
    if (rx > 0.2) F.box(snow ? X.snow : X.plain, 2 * rx + 0.3, 0.16, 0.3, x, y0 + h - 0.05, z, snow ? [1, 1, 1] : [0.4, 0.19, 0.12]);
    return y0 + h;
  };
  // gable towards the street, ridge along z
  const gableZ = (F, w, d, y, pitch, ov, x, z, wall, wcol, snow, mat, col) => {
    const h = Math.tan(pitch) * (w / 2 + ov), W = w / 2 + ov, zf = z + d / 2 + ov, zb = z - d / 2 - ov * 0.5, m = snow ? X.roofSnow : mat, c = snow ? [1, 1, 1] : col, y0 = y - Math.tan(pitch) * ov + 0.12, t = Math.tan(pitch) * w / 2;
    for (const [zz, s] of [[z + d / 2, 1], [z - d / 2, -1]]) F.tri(wall, s > 0 ? [[x - w / 2, y, zz], [x + w / 2, y, zz], [x, y + t, zz]] : [[x + w / 2, y, zz], [x - w / 2, y, zz], [x, y + t, zz]], wcol);
    facet(F, m, [[x + W, y0, zf], [x + W, y0, zb], [x, y0 + h, zb], [x, y0 + h, zf]], c); facet(F, m, [[x - W, y0, zb], [x - W, y0, zf], [x, y0 + h, zf], [x, y0 + h, zb]], c);
    // barge boards
    for (const s of [1, -1]) { const L = Math.hypot(W, h), g = new THREE.BoxGeometry(L, 0.26, 0.08); g.rotateZ(-s * Math.atan2(h, W)); g.translate(x + s * W / 2, y0 + h / 2 - 0.08, zf); F.put(X.plain, g, WOOD); }
    if (snow) F.box(X.snow, 0.5, 0.14, d + ov * 1.5, x, y0 + h - 0.06, (zf + zb) / 2, [1, 1, 1]);
    return y0 + h;
  };
  const stack = (F, x, z, y0, y1, col, snow) => { F.box(X.plaster, 0.7, y1 - y0, 0.7, x, y0, z, col); F.box(X.tile, 0.95, 0.14, 0.95, x, y1, z); F.box(X.plain, 0.5, 0.3, 0.5, x, y1 + 0.14, z, [0.3, 0.27, 0.25]); if (snow) F.box(X.snow, 0.9, 0.1, 0.9, x, y1 + 0.42, z); };
  const flowers = (F, x, y, z, w, q, snow) => { F.box(X.plain, w, 0.2, 0.22, x, y, z, WOODL); if (snow) { F.box(X.snow, w, 0.07, 0.24, x, y + 0.2, z); return; } const n = Math.max(2, Math.round(w / 0.3)); for (let i = 0; i < n; i++) { const g = new THREE.IcosahedronGeometry(0.15, 0); g.translate(x - w / 2 + (i + 0.5) * w / n, y + 0.27, z); F.put(X.plain, g, hsh(q + i * 1.3) < 0.62 ? [[0.62, 0.06, 0.07], [0.66, 0.16, 0.3], [0.7, 0.33, 0.05]][Math.floor(hsh(q) * 3)] : [0.1, 0.22, 0.06]); } };

  // ---------------------------------------------------------------- 1: Ottoman town house
  const LIME = [[1.08, 1.05, 0.98], [1.08, 0.93, 0.62], [1.06, 0.76, 0.6], [0.74, 0.88, 0.94], [1.08, 1.04, 0.95], [0.98, 0.74, 0.4], [0.8, 0.92, 0.76]];
  const osmanli = (F, w0, q, snow, o = {}) => {
    const w = Math.min(w0, 11.5), d = 8, col = LIME[Math.floor(hsh(q + 0.2) * LIME.length)], fl = hsh(q + 0.6) < 0.62 ? 2 : 1, g0 = 2.9, fh = 2.75, jut = 0.75, lit = (i) => hsh(q * 1.3 + i * 2.7) < 0.7;
    const stone = [[0.86, 0.83, 0.78], [0.78, 0.74, 0.7]][Math.floor(hsh(q + 2) * 2)], top = g0 + fl * fh, up = d + jut;
    F.box(X.wall, w - 0.3, g0 + 0.8, d - 0.6, 0, -0.8, -jut - (d - 0.6) / 2, stone);
    F.box(X.plaster, w, fl * fh, up - jut, 0, g0, -(up - jut) / 2, col);
    // timber: floor plates, corner posts, joists under the overhang
    for (let k = 0; k <= fl; k++) F.box(X.plain, w + 0.1, 0.2, up - jut + 0.1, 0, g0 + k * fh - 0.1, -(up - jut) / 2, WOOD);
    for (const e of [1, -1]) F.box(X.plain, 0.2, fl * fh, 0.2, e * (w / 2 - 0.08), g0, -0.08, WOOD);
    for (let x = -w / 2 + 0.6; x < w / 2; x += 1.1) F.box(X.plain, 0.14, 0.18, 0.8, x, g0 - 0.26, -0.42, WOOD);
    // the bay in the middle (cumba), on carved brackets, sometimes both floors deep
    const bay = !o.plain && w > 8 && hsh(q + 1.1) < 0.85, bw = 3.3, bz = 0.8, bx = hsh(q + 1.2) < 0.6 ? 0 : (hsh(q + 1.3) < 0.5 ? -1 : 1) * (w / 2 - bw / 2 - 0.4);
    if (bay) {
      F.box(X.plaster, bw, fl * fh, bz + 0.1, bx, g0, bz / 2 - 0.05, col); for (let k = 0; k <= fl; k++) F.box(X.plain, bw + 0.1, 0.2, bz + 0.1, bx, g0 + k * fh - 0.1, bz / 2, WOOD);
      for (const e of [1, -1]) { F.box(X.plain, 0.16, fl * fh, 0.16, bx + e * (bw / 2 - 0.06), g0, bz - 0.06, WOOD); const b = new THREE.BoxGeometry(0.16, 1.25, 0.16); b.rotateX(0.85); b.translate(bx + e * (bw / 2 - 0.3), g0 - 0.5, bz / 2 - 0.3); F.put(X.plain, b, WOOD); }
      for (let k = 0; k < fl; k++) { for (const e of [-0.95, 0, 0.95]) pane(F, 0, 0.84, 1.65, bx + e, g0 + k * fh + 0.55, bz + 0.02, lit(k * 5 + 40 + e)); for (const e of [1, -1]) pane(F, hsh(q + 6) < 0.4 ? 7 : 0, 0.55, 1.6, bx + e * (bw / 2 + 0.015), g0 + k * fh + 0.55, bz / 2, lit(50 + k), e); }
    }
    const n = Math.max(4, Math.round(w / 1.45));
    for (let k = 0; k < fl; k++) for (let i = 0; i < n; i++) { const x = -w / 2 + (i + 0.5) * w / n; if (bay && Math.abs(x - bx) < bw / 2 + 0.45) continue; pane(F, 0, 0.88, 1.65, x, g0 + k * fh + 0.55, 0.02, lit(i + k * 11)); }
    // ground floor: a studded door, small barred windows or a bazaar front
    const zg = -jut + 0.02, shop = !o.plain && hsh(q + 1.8) < 0.38, dx = (hsh(q + 1.7) - 0.5) * (w - 4);
    pane(F, 2, 1.5, 2.3, dx, 0, zg, lit(20)); F.box(X.plain, 1.9, 0.14, 0.5, dx, -0.02, zg + 0.22, [0.6, 0.57, 0.52]);
    for (let x = -w / 2 + 1.3; x < w / 2 - 0.9; x += 2.35) if (Math.abs(x - dx) > 1.95) { if (shop) { pane(F, 6, 2.1, 2.3, x, 0.05, zg, true); const a = new THREE.BoxGeometry(2.2, 0.06, 1.15); a.rotateX(0.32); a.translate(x, 2.42, zg + 0.5); F.put(X.plain, a, hsh(q + x) < 0.5 ? [0.46, 0.12, 0.09] : [0.55, 0.45, 0.28]); } else pane(F, 7, 0.75, 0.85, x, 1.35, zg, false); }
    for (const e of [1, -1]) for (let k = 0; k < fl; k++) for (const z of [-1.7, -4.4]) if (hsh(q + 5 + e + k + z) < 0.75) pane(F, 0, 0.88, 1.65, e * (w / 2 + 0.02), g0 + k * fh + 0.55, z, lit(30 + e + k), e);
    const ridge = hip(F, w, up - jut, top, 0.4, 0.95, 0, -(up - jut) / 2, snow);
    if (bay && hsh(q + 3.3) < 0.6) gableZ(F, bw, bz + 2.4, top + 0.1, 0.55, 0.35, bx, bz / 2 - 1.2, X.plaster, col, snow, X.tile, [1, 1, 1]);
    stack(F, w * 0.28, -5, top + 0.4, ridge + 0.6, col, snow); if (hsh(q + 3) < 0.5) stack(F, -w * 0.3, -5.6, top + 0.4, ridge + 0.4, col, snow);
    return { d, eave: top, ridge };
  };

  // ---------------------------------------------------------------- 2: highland log house
  const yayla = (F, w0, q, snow, o = {}) => {
    const w = Math.min(Math.max(w0, 8), 11), d = 8.6, base = hsh(q + 0.3) < 0.45 ? 2.5 : 0.9, wh = 2.6, tone = [[1, 0.95, 0.88], [0.78, 0.68, 0.6], [1.12, 0.98, 0.8], [0.66, 0.6, 0.57]][Math.floor(hsh(q + 0.5) * 4)], lit = (i) => hsh(q * 1.3 + i * 2.7) < 0.72, zc = -d / 2 - 1.1, zf = -1.1, stone = [0.72, 0.7, 0.68];
    F.box(X.wall, w - 0.2, base + 0.9, d - 0.2, 0, -0.9, zc, stone); F.box(X.log, w, wh, d, 0, base, zc, tone, 2.4);
    for (const e of [1, -1]) for (const z of [zf, zf - d]) F.box(X.plain, 0.3, wh, 0.3, e * w / 2, base, z + (z === zf ? -0.02 : 0.02), WOODL);       // crossed log ends
    const roof = [[0.62, 0.52, 0.44], [0.9, 0.86, 0.82], [0.5, 0.45, 0.42]][Math.floor(hsh(q + 0.9) * 3)], pitch = 0.5 + hsh(q + 1) * 0.12, y1 = base + wh;
    const ridge = gableZ(F, w, d, y1, pitch, 1.15, 0, zc, X.log, tone, snow, X.roof, roof);
    // first floor windows and the one in the gable
    const n = Math.max(3, Math.round(w / 2.7)), dk = Math.floor(hsh(q + 1.7) * n), high = base > 2;
    for (let i = 0; i < n; i++) { const x = -w / 2 + (i + 0.5) * w / n; if (i === dk) pane(F, 3, 1.05, 2.05, x, base + 0.02, zf + 0.03, false); else { pane(F, 1, 1.55, 1.25, x, base + 0.85, zf + 0.03, lit(i)); if (!high) flowers(F, x, base + 0.62, zf + 0.14, 1.3, q + i, snow); } }
    if (Math.tan(pitch) * w / 2 > 2.1) pane(F, 1, 1.35, 1.1, 0, y1 + 0.45, zf + 0.03, lit(9));
    // balcony across the front with flower boxes, posts up to the eaves
    const bd = 1.15, by = base - 0.06; F.box(X.plain, w + 0.3, 0.14, bd, 0, by, zf + bd / 2, WOODL);
    F.box(X.plain, w + 0.3, 0.1, 0.1, 0, by + 1.02, zf + bd - 0.06, WOODL); F.box(X.plain, w + 0.3, 0.08, 0.08, 0, by + 0.3, zf + bd - 0.06, WOODL);
    const gap = high ? 99 : -w / 2 + (dk + 0.5) * w / n; for (let x = -w / 2; x <= w / 2 + 0.01; x += w / Math.round(w / 0.32)) if (Math.abs(x - gap) > 0.6) F.box(X.plain, 0.09, 0.8, 0.04, x, by + 0.26, zf + bd - 0.06, WOODL);
    for (const x of [-w / 2 - 0.05, w / 2 + 0.05]) F.box(X.plain, 0.17, wh, 0.17, x, by, zf + bd - 0.08, WOOD);
    for (const e of [-1, 1]) flowers(F, e * w * 0.27, by + 1.04, zf + bd - 0.02, w * 0.3, q + e * 3, snow);
    if (high) { pane(F, 3, 1.2, 2.05, w * 0.2, 0, zf - 0.07, false); for (const x of [-w * 0.3, -w * 0.05]) pane(F, 1, 1.2, 0.95, x, 0.95, zf - 0.07, lit(12)); for (const e of [-1, 0, 1]) F.box(X.plain, 0.18, base, 0.18, e * (w / 2 - 0.1), 0, zf + bd - 0.12, WOOD); }
    else { F.box(X.plain, 1.3, 0.3, 0.45, gap, -0.02, zf + bd + 0.5, [0.55, 0.52, 0.48]); F.box(X.plain, 1.3, 0.6, 0.45, gap, -0.02, zf + bd + 0.12, [0.55, 0.52, 0.48]); }
    for (const e of [1, -1]) for (const z of [-2.6, -5.4]) if (hsh(q + 5 + e + z) < 0.7) pane(F, 1, 1.45, 1.15, e * (w / 2 + 0.02), base + 0.85, zf + z, lit(30 + e), e);
    // stone chimney, a wood pile against the wall
    F.box(X.wall, 1.0, ridge - y1 + 1.4, 0.9, w * 0.24, y1 - 0.4, zc - 1.5, stone); F.box(snow ? X.snow : X.plain, 1.15, 0.14, 1.05, w * 0.24, ridge + 1.0, zc - 1.5, snow ? [1, 1, 1] : [0.42, 0.4, 0.38]);
    if (!o.plain && hsh(q + 4) < 0.6) for (let r = 0; r < 4; r++) for (let i = 0; i < 7 - (r % 2); i++) { const g = new THREE.CylinderGeometry(0.13, 0.13, 0.9, 7); g.rotateZ(Math.PI / 2); g.translate(w / 2 + 0.6, 0.13 + r * 0.24, zf - 1.4 - i * 0.27 - (r % 2) * 0.13); F.put(X.plain, g, [0.5 + 0.1 * hsh(q + i + r), 0.34, 0.2]); }
    return { d: d + 1.1, eave: y1, ridge };
  };

  // ---------------------------------------------------------------- 3: terraced limestone house; rank: how far up the hill
  const HON = [[1, 0.96, 0.88], [1.04, 0.95, 0.8], [0.95, 0.88, 0.78], [1.0, 0.88, 0.74]];
  const teras = (F, w0, q, snow, o = {}) => {
    const w = w0, rank = o.rank || 0, d = 7.5, col = HON[Math.floor(hsh(q + 0.2) * HON.length)], h1 = 3.6 + hsh(q + 0.4) * 0.6, two = hsh(q + 0.6) < 0.72, lit = (i) => hsh(q * 1.3 + i * 2.7) < 0.66, trim = [col[0] * 0.82, col[1] * 0.74, col[2] * 0.6];
    const cube = (cw, h, cd, x, y, z, deep = 0.2) => { F.box(X.ashlar, cw, h + deep, cd, x, y - deep, z, col); F.box(X.plain, cw + 0.16, 0.12, cd + 0.16, x, y + h - 0.34, z, trim); for (const [a, b, c, e] of [[cw + 0.1, 0.24, 0, cd / 2 - 0.07], [cw + 0.1, 0.24, 0, -cd / 2 + 0.07]]) F.box(X.ashlar, a, 0.55, b, x + c, y + h, z + e, col); for (const e of [1, -1]) F.box(X.ashlar, 0.24, 0.55, cd, x + e * (cw / 2 - 0.07), y + h, z, col); };
    cube(w, h1, d, 0, 0, -d / 2, 1.2 + rank * 1.5);
    const n = Math.max(2, Math.round(w / 2.6)), di = Math.floor(hsh(q + 1.7) * n);
    for (let i = 0; i < n; i++) { const x = -w / 2 + (i + 0.5) * w / n; if (i === di) { pane(F, 5, 1.7, 2.6, x, 0, 0.02, false, 0, col); F.box(X.plain, 1.9, 0.15, 0.6, x, -0.03, 0.3, trim); } else pane(F, 4, 1.15, 1.75, x, 1.0, 0.02, lit(i), 0, col); }
    for (const e of [1, -1]) if (hsh(q + 5 + e) < 0.7) pane(F, 4, 1.05, 1.6, e * (w / 2 + 0.02), 1.1, -2.2, lit(30 + e), e, col);
    let top = h1;
    if (two) {      // the upper floor steps back behind a terrace; an open arcade on some
      const w2 = w * (0.55 + 0.3 * hsh(q + 2)), side = hsh(q + 2.2) < 0.5 ? -1 : 1, x2 = side * (w - w2) / 2, back = 2.3, h2 = 3.2, d2 = d - back, z2 = -back - d2 / 2; cube(w2, h2, d2, x2, h1 + 0.02, z2);
      const n2 = Math.max(2, Math.round(w2 / 1.9)), arc = hsh(q + 2.6) < 0.45;
      for (let i = 0; i < n2; i++) pane(F, 4, 1.25, arc ? 2.3 : 1.75, x2 - w2 / 2 + (i + 0.5) * w2 / n2, h1 + (arc ? 0.05 : 0.7), -back + 0.02, lit(i + 10), 0, col);
      top = h1 + h2;
      if (hsh(q + 3.1) < 0.24) { const g = new THREE.SphereGeometry(Math.min(w2, d2) * 0.4, 18, 8, 0, 7, 0, Math.PI / 2); g.translate(x2, top + 0.35, z2); F.put(X.ashlar, g, col); }
      else if (hsh(q + 3.4) < 0.4) cube(w2 * 0.5, 2.5, d2 * 0.6, x2 + side * w2 * 0.2, top + 0.02, z2 - d2 * 0.15);
      // outside stair to the terrace, a vine arbour or washing on the roof
      if (!o.plain) { const xs = -side * (w / 2 - 0.55); if (o.stair) for (let i = 0; i < 9; i++) F.box(X.ashlar, 0.42, h1 * (i + 1) / 9, 0.95, xs + side * (8 - i) * 0.42, 0, 0.46, col); if (hsh(q + 4) < 0.5) { for (const a of [0, 1]) for (const b of [0, 1]) F.box(X.plain, 0.1, 2.2, 0.1, xs + side * a * 2.2, h1, -0.35 - b * 1.6, WOODL); F.box(X.plain, 2.5, 0.07, 1.9, xs + side * 1.1, h1 + 2.2, -1.15, [0.16, 0.25, 0.09]); } }
    } else if (hsh(q + 3) < 0.35) { const g = new THREE.SphereGeometry(2.4, 18, 8, 0, 7, 0, Math.PI / 2); g.translate(0, h1 + 0.3, -d / 2); F.put(X.ashlar, g, col); }
    return { d, eave: h1, ridge: top };
  };

  // ---------------------------------------------------------------- the landmark: a small mosque in the style of the place
  const mosque = (F, style, q, snow) => {
    const wall = style === 1 ? X.plaster : style === 2 ? X.log : X.ashlar, col = style === 1 ? [1, 0.98, 0.92] : style === 2 ? [0.95, 0.86, 0.76] : [1, 0.94, 0.83], lead = [0.3, 0.34, 0.37], stone = style === 2 ? [0.72, 0.7, 0.68] : [0.9, 0.87, 0.8], S = 11, h = 5.6;
    F.box(X.wall, S + 0.5, 1.6, S + 0.5, 0, -1.2, -S / 2, stone); F.box(wall, S, h, S, 0, 0.3, -S / 2, col, style === 2 ? 2.4 : 3);
    if (style === 2) hip(F, S, S, h + 0.3, 0.62, 1.1, 0, -S / 2, snow, X.roof, [0.62, 0.52, 0.44]);
    else { F.box(X.plain, S + 0.3, 0.25, S + 0.3, 0, h + 0.2, -S / 2, [0.75, 0.69, 0.56]); const dr = new THREE.CylinderGeometry(4.5, 4.6, 1.5, 24); dr.translate(0, h + 1.1, -S / 2); F.put(wall, dr, col); const dm = new THREE.SphereGeometry(4.7, 28, 12, 0, 7, 0, Math.PI / 2); dm.translate(0, h + 1.8, -S / 2); F.put(snow ? X.snow : style === 3 ? X.ashlar : X.plain, dm, snow ? [1, 1, 1] : style === 3 ? col : lead); F.box(X.plain, 0.12, 1.1, 0.12, 0, h + 6.4, -S / 2, [0.7, 0.55, 0.2]); }
    const cw = style === 3 ? 4 : 0; for (const x of [-3.6, 3.6]) { pane(F, cw, 1.25, 2.4, x, 1.3, 0.03, true); } pane(F, style === 3 ? 5 : 2, 1.9, 2.9, 0, 0.3, 0.03, false);
    for (const e of [1, -1]) for (const z of [-2.5, -5.5, -8.5]) pane(F, cw, 1.2, 2.3, e * (S / 2 + 0.03), 1.3, z, true, e);
    // porch
    for (const x of [-4.6, -1.6, 1.6, 4.6]) { const g = new THREE.CylinderGeometry(0.17, 0.2, 3.3, 10); g.translate(x, 1.65, 2.7); F.put(X.plain, g, style === 3 ? [0.8, 0.7, 0.52] : style === 1 ? [0.75, 0.72, 0.66] : WOODL); }
    { const m = snow ? X.roofSnow : style === 3 ? X.ashlar : style === 2 ? X.roof : X.tile; facet(F, m, [[-5.6, 3.25, 3.3], [5.6, 3.25, 3.3], [5.6, 4.35, 0], [-5.6, 4.35, 0]], [1, 1, 1]); F.box(X.plain, 11.2, 0.18, 0.2, 0, 3.15, 2.7, WOOD); }
    // minaret
    const mx = -S / 2 - 1.5, mz = -1.6, H = style === 2 ? 13 : 19, mc = style === 2 ? [0.9, 0.82, 0.72] : col, cyl = (r0, r1, hh, y, mt, c, n = 14) => { const g = new THREE.CylinderGeometry(r0, r1, hh, n); g.translate(mx, y + hh / 2, mz); F.put(mt, g, c); };
    F.box(X.wall, 2.5, 4.6, 2.5, mx, -1, mz, stone); cyl(0.82, 1.15, 1.2, 3.6, wall, mc); cyl(0.74, 0.82, H - 7, 4.8, wall, mc); cyl(1.3, 0.76, 0.8, H - 2.2, X.plain, style === 2 ? WOODL : [0.8, 0.74, 0.6]); cyl(1.3, 1.3, 0.75, H - 1.4, wall, mc, 16); cyl(0.6, 0.6, 2.3, H - 1.4, wall, mc); cyl(0, 0.86, 3.4, H + 0.9, snow ? X.snow : X.plain, snow ? [1, 1, 1] : style === 2 ? WOOD : lead);
    F.box(X.plain, 0.08, 0.9, 0.08, mx, H + 4.2, mz, [0.7, 0.55, 0.2]);
    if (style !== 3) { topiary(F, 8.6, -0.2, 1, 0.9, snow, 6); topiary(F, 10.6, -0.2, -3, 0.8, snow, 5); }
  };
  // the square: a fountain, benches, and what suits the place around them
  const fountain = (F, style, x, z, snow) => {
    const m = style === 3 ? X.ashlar : X.wall, c = style === 3 ? [1, 0.94, 0.83] : [0.88, 0.85, 0.8]; F.box(m, 3.2, 3.3, 1.5, x, 0, z, c); F.box(X.plain, 1.6, 2.2, 0.06, x, 0.45, z + 0.76, [0.6, 0.55, 0.45]); F.box(X.plain, 0.12, 0.12, 0.3, x, 1.35, z + 0.9, [0.65, 0.5, 0.2]);
    F.box(X.plain, 2.2, 0.55, 1.1, x, 0, z + 1.3, [0.66, 0.62, 0.54]); F.box(X.plain, 1.85, 0.03, 0.8, x, 0.53, z + 1.3, [0.12, 0.26, 0.3]); hip(F, 3.2, 1.5, 3.3, 0.5, 0.5, x, z, snow, style === 2 ? X.roof : X.tile);
  };
  return { house: [null, osmanli, yayla, teras], mosque, fountain, hip, pane, flowers };
}
