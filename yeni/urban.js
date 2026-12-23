// Villages, towns and cities on the canyon road that you can drive into. The main road becomes a high street; every
// 48 m a cross street leads in through 2 (village), 3 (town) or 4 (city) rows of blocks with streets between them.
// Blocks hold shops, apartments, detached houses with gardens, farms with barns and cows, mosques, a hospital, a
// school, a supermarket, parks, and in some towns a square with a clock tower in front of the town hall. People are
// drawn by the shared instanced crowd (life.js). The street grid and its collision boxes live in canyon.js.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { UB, USW, UA, UBK, UA0, UDEP, UROW } from './canyon.js';
import { detail } from './look.js';

const hsh = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
export const SHOPS = ['BAKKAL', 'FIRIN', 'BERBER', 'ECZANE', 'KASAP', 'MANAV', 'LOKANTA', 'KAHVEHANE', 'TERZİ', 'KUAFÖR', 'NALBUR', 'BÜFE',
  'PASTANE', 'ÇAY OCAĞI', 'EMLAK', 'KIRTASİYE', 'TEKEL BAYİ', 'OTO YEDEK PARÇA', 'ZÜCCACİYE', 'ŞARKÜTERİ', 'DÖNER', 'PİDE SALONU', 'TELEFONCU', 'KUYUMCU',
  'ÇİÇEKÇİ', 'BALIKÇI', 'KAFE', 'OTEL', 'BANKA', 'SİGORTA', 'DİŞ KLİNİĞİ', 'VETERİNER', 'OPTİK', 'AYAKKABI', 'GİYİM', 'FOTOĞRAFÇI',
  'MOBİLYA', 'BEYAZ EŞYA', 'KUNDURACI', 'LASTİKÇİ', 'KEBAPÇI', 'TATLICI', 'KURUYEMİŞ', 'OYUNCAK', 'MANAV', 'FIRIN', 'ECZANE', 'BAKKAL'];
const OWNERS = ['YILDIZ', 'ÖZ KARDEŞLER', 'ÇINAR', 'AKDENİZ', 'GÜVEN', 'DOĞAN', 'MERKEZ', 'ŞİMŞEK', 'ESKİ', 'YENİ', 'EMEK', 'BEREKET'];
const SIGN_BG = ['#b3202a', '#0f4c8a', '#1e7a3e', '#f2c200', '#e46a12', '#5b2a86', '#222', '#0b7d8a'];
const PAINT = [[0.95, 0.9, 0.78], [0.96, 0.93, 0.86], [0.92, 0.8, 0.66], [0.97, 0.86, 0.62], [0.82, 0.86, 0.9], [0.93, 0.76, 0.7], [0.88, 0.88, 0.84], [0.78, 0.84, 0.74], [0.98, 0.96, 0.92]];

function canvas(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return c; }
function tex(c, rep = true) { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; }

const M = {};
export function mats(cy) {
  if (M.ready) return M;
  M.ready = true;
  // apartment facades: 4 x 4 tiles of 3 x 3 m, three window styles; the emissive map lights some windows at night
  const facade = (style) => {
    const S = 64, N = 4; let seed = 11 + style * 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const lit = [];
    const base = canvas(S * N, S * N, (g) => {
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, S * N, S * N);
      for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
        const x = i * S, y = j * S, L = rnd() < 0.45; lit.push(L);
        g.fillStyle = 'rgba(0,0,0,0.06)'; g.fillRect(x, y + S - 4, S, 4);        // floor line
        if (style === 0) { g.fillStyle = '#2f5a3a'; g.fillRect(x + 12, y + 14, 8, 34); g.fillRect(x + 44, y + 14, 8, 34); g.fillStyle = '#eee'; g.fillRect(x + 19, y + 13, 26, 36); g.fillStyle = '#1c2530'; g.fillRect(x + 21, y + 15, 22, 32); g.fillStyle = '#eee'; g.fillRect(x + 31, y + 15, 2, 32); }
        else if (style === 1) { for (const wx of [9, 37]) { g.fillStyle = '#e8e4da'; g.fillRect(x + wx, y + 12, 18, 38); g.fillStyle = '#1c2530'; g.fillRect(x + wx + 2, y + 14, 14, 34); } }
        else { g.fillStyle = '#ddd'; g.fillRect(x + 6, y + 8, 22, 50); g.fillStyle = '#1e2a34'; g.fillRect(x + 8, y + 10, 18, 48); g.fillStyle = '#ddd'; g.fillRect(x + 36, y + 14, 22, 30); g.fillStyle = '#1e2a34'; g.fillRect(x + 38, y + 16, 18, 26); }
      }
    });
    let k = 0;
    const em = canvas(S * N, S * N, (g) => {
      g.fillStyle = '#000'; g.fillRect(0, 0, S * N, S * N);
      for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
        if (!lit[k++]) continue; const x = i * S, y = j * S; g.fillStyle = rnd() < 0.5 ? '#ffcf8a' : '#ffe6bd';
        if (style === 0) g.fillRect(x + 21, y + 15, 22, 32); else if (style === 1) { g.fillRect(x + 11, y + 14, 14, 34); g.fillRect(x + 39, y + 14, 14, 34); } else { g.fillRect(x + 8, y + 10, 18, 48); g.fillRect(x + 38, y + 16, 18, 26); }
      }
    });
    const t = tex(base), e = tex(em); t.repeat.set(1 / N, 1 / N); e.repeat.set(1 / N, 1 / N);
    return new THREE.MeshStandardMaterial({ map: t, emissiveMap: e, emissive: 0xffffff, emissiveIntensity: 1.2, vertexColors: true, roughness: 0.9 });
  };
  M.fac = [facade(0), facade(1), facade(2)];
  // shop fronts: glass bays with frames and a door, warmly lit inside
  const shopIn = (g, lit) => {      // what stands behind the glass: shelves, goods, a lamp or two, somebody at the counter; the same drawing by day and by night
    let q = 23; const r = () => ((q = (q * 16807) % 2147483647) / 2147483647), W = 1024, H = 256, bay = (x, w) => {
      const l = g.createLinearGradient(0, 20, 0, H); if (lit) { l.addColorStop(0, '#fff0cf'); l.addColorStop(0.55, '#e9b877'); l.addColorStop(1, '#8d6138'); } else { l.addColorStop(0, '#50626c'); l.addColorStop(0.5, '#2b3942'); l.addColorStop(1, '#1b242b'); } g.fillStyle = l; g.fillRect(x, 18, w, H - 32); g.save(); g.beginPath(); g.rect(x, 18, w, H - 32); g.clip();
      const k = Math.floor(r() * 3), C = lit ? ['#7d4a2c', '#a8472f', '#5d6b4a', '#caa04e', '#4c5a72', '#d9cbb0'] : ['#3a2c24', '#4d2a24', '#2f3a30', '#5a4b2c', '#2a3442', '#5e6163'];
      if (k === 0) for (let y = 78; y < 226; y += 42) { g.fillStyle = lit ? '#6b4a30' : '#20262b'; g.fillRect(x, y, w, 5); for (let u = x + 4; u < x + w - 6; ) { const a = 8 + r() * 14, b = 12 + r() * 18; g.fillStyle = C[Math.floor(r() * 6)]; g.fillRect(u, y - b, a, b); u += a + 3; } }
      else if (k === 1) {      // pictures on the wall, a table with chairs, a plant in a pot
        for (let u = x + 14; u < x + w - 26; u += 48) { g.fillStyle = C[Math.floor(r() * 6)]; g.fillRect(u, 58, 34, 44); g.fillStyle = lit ? 'rgba(255,245,220,.45)' : 'rgba(255,255,255,.10)'; g.fillRect(u + 4, 62, 26, 18); } g.fillStyle = lit ? '#5f3f28' : '#191f24'; g.fillRect(x + w * 0.3, 166, w * 0.42, 6); g.fillRect(x + w * 0.49, 170, 6, 60); for (const u of [0.2, 0.78]) { g.fillRect(x + w * u, 146, 5, 84); g.fillRect(x + w * (u > 0.5 ? u - 0.12 : u), 184, w * 0.13, 5); }
        if (w > 100) { g.fillStyle = lit ? '#4f6a35' : '#26331f'; for (let i = 0; i < 7; i++) { g.beginPath(); g.ellipse(x + w - 22 + 9 * Math.cos(i), 168 - i * 5, 9, 15, i, 0, 7); g.fill(); } g.fillStyle = lit ? '#8a4a2f' : '#2c211c'; g.fillRect(x + w - 32, 194, 20, 34); }
      }
      else { g.fillStyle = lit ? '#6b4a30' : '#20262b'; g.fillRect(x + 12, 170, w - 24, 60); g.fillStyle = C[3]; g.fillRect(x + 12, 164, w - 24, 7); g.fillStyle = lit ? '#5a3a28' : '#161c21'; g.beginPath(); g.arc(x + w * 0.6, 112, 13, 0, 7); g.fill(); g.fillRect(x + w * 0.6 - 20, 126, 40, 46); }
      for (let u = x + 40; u < x + w; u += 90) { g.fillStyle = lit ? '#fffbe8' : '#8b979d'; g.fillRect(u - 14, 22, 28, 7); } g.restore();
    };
    g.fillStyle = lit ? '#000' : '#33363a'; g.fillRect(0, 0, W, H); for (let i = 0; i < 2; i++) { const o = i * 512; bay(o + 14, 146); bay(o + 170, 146); bay(o + 338, 74); bay(o + 420, 78); }
    if (!lit) { g.fillStyle = 'rgba(255,255,255,.10)'; for (const x of [30, 200, 420, 560, 740, 930]) { g.beginPath(); g.moveTo(x, 18); g.lineTo(x + 40, 18); g.lineTo(x - 30, 240); g.lineTo(x - 70, 240); g.fill(); } g.fillStyle = '#c9ccce'; g.fillRect(408, 110, 4, 44); g.fillRect(920, 110, 4, 44); }
  };
  const sf = canvas(1024, 256, (g) => shopIn(g, false)), sfe = canvas(1024, 256, (g) => shopIn(g, true));
  M.shop = new THREE.MeshStandardMaterial({ map: tex(sf), emissiveMap: tex(sfe), emissive: 0xffffff, emissiveIntensity: 0.9, roughness: 0.25, metalness: 0.2 }); M.shop.map.repeat.x = M.shop.emissiveMap.repeat.x = 0.5;
  // sign atlas: one row per shop name
  const R = SHOPS.length;
  M.signCanvas = canvas(1024, 64 * R, (g) => {
    for (let i = 0; i < R; i++) {
      const y = i * 64, bg = SIGN_BG[i % SIGN_BG.length];
      g.fillStyle = bg; g.fillRect(0, y, 1024, 64);
      g.fillStyle = bg === '#f2c200' ? '#222' : '#fff'; g.font = '800 40px "Helvetica Neue", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      const name = (i % 3 === 0 ? OWNERS[i % OWNERS.length] + ' ' : '') + SHOPS[i];
      g.fillText(name, 512, y + 34);
      if (SHOPS[i] === 'ECZANE') { g.fillStyle = '#fff'; g.fillRect(60, y + 8, 48, 48); g.fillStyle = '#d0202a'; g.font = '900 44px Arial'; g.fillText('E', 84, y + 34); }
    }
  });
  const st = tex(M.signCanvas, false);
  M.sign = new THREE.MeshStandardMaterial({ map: st, emissiveMap: st, emissive: 0xffffff, emissiveIntensity: 0.5, roughness: 0.5 });
  M.awn = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide });
  M.plain = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
  M.balc = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
  M.pave = new THREE.MeshStandardMaterial({ color: 0x9c978f, roughness: 0.95 });
  M.curb = new THREE.MeshStandardMaterial({ color: 0xb9b5ad, roughness: 0.9 });
  M.roof = cy.mats.roof;
  M.dome = new THREE.MeshStandardMaterial({ color: 0x77848c, metalness: 0.55, roughness: 0.4, envMap: cy.env });
  M.white = new THREE.MeshStandardMaterial({ color: 0xd6d2c8, roughness: 0.85 });
  M.skin = new THREE.MeshLambertMaterial({ color: 0xc89a78 });
  M.pants = [0x2b3340, 0x3d3a34, 0x1f2a44, 0x4a4a4a].map((c) => new THREE.MeshLambertMaterial({ color: c }));
  M.shirts = [0xb03a2e, 0x2e6fb0, 0x3f8f4f, 0xd8d2c4, 0x6b4a8a, 0xe0a030, 0x333333, 0xc06080].map((c) => new THREE.MeshLambertMaterial({ color: c }));
  // weathering: no two walls, pavements or roofs the same shade
  for (const f of M.fac) detail(f, { macro: 0.12, macroScale: 1 / 16, fine: 0.05, fineScale: 1 / 1.3, rough: 0.05 });
  detail(M.plain, { macro: 0.12, macroScale: 1 / 16, fine: 0.05, fineScale: 1 / 1.3 });
  detail(M.white, { macro: 0.1, macroScale: 1 / 12, fine: 0.05 });
  detail(M.pave, { macro: 0.14, macroScale: 1 / 14, fine: 0.09, fineScale: 1 / 0.6, rough: 0.1 });
  detail(M.curb, { macro: 0.1, fine: 0.08, fineScale: 1 / 0.5 });
  cy.registerMats?.([...M.fac, M.shop, M.sign, M.awn, M.plain, M.balc, M.pave, M.curb, M.dome, M.white, M.skin, ...M.pants, ...M.shirts]);
  return M;
}

// merge buckets that keep vertex colours (every geometry gets one)
class CB {
  constructor() { this.m = new Map(); }
  add(mat, g, col = [1, 1, 1]) {
    g = g.index ? g.toNonIndexed() : g;
    const n = g.attributes.position.count, c = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.set(col, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n * 2), 2));
    for (const a of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(a)) g.deleteAttribute(a);
    if (!this.m.has(mat)) this.m.set(mat, []); this.m.get(mat).push(g);
  }
  flush(grp, shadow = true) { for (const [mat, list] of this.m) { const mesh = new THREE.Mesh(mergeGeometries(list), mat); mesh.castShadow = shadow; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; grp.add(mesh); } this.m.clear(); }
}

// a box in road coordinates: centre at (s, d) on the road surface, w along the road, dep across, h tall, from y0 up
function roadBox(cy, s, d, w, dep, h, y0 = 0) {
  const p = cy.at(s, d), g = new THREE.BoxGeometry(dep, h, w);
  return { g, p, place() { g.rotateY(p[3]); g.translate(p[0], p[1] + y0 + h / 2, p[2]); return g; } };
}
// facade UVs in 3 m tiles on the four sides (the top keeps a plain corner of the texture)
function facadeUV(g, w, dep, h) {
  const uv = g.attributes.uv, P = g.attributes.position, Nn = g.attributes.normal;
  for (let i = 0; i < uv.count; i++) {
    const nx = Math.abs(Nn.getX(i)), ny = Math.abs(Nn.getY(i));
    if (ny > 0.5) { uv.setXY(i, 0.02, 0.02); continue; }
    const u = nx > 0.5 ? P.getZ(i) + w / 2 : P.getX(i) + dep / 2;
    uv.setXY(i, u / 3 + 0.001, (P.getY(i) + h / 2) / 3 + 0.001);
  }
}
// a flat quad strip in road coordinates (streets, pavements): rows every 2 m from s0 to s1 between d0 and d1
function flatStrip(cy, s0, s1, d0Fn, d1Fn, y) {
  const pos = [], uv = [], idx = []; let n = 0;
  for (let s = s0; ; s = Math.min(s1, s + 2)) {
    for (const d of [d0Fn(s), d1Fn(s)]) { const p = cy.at(s, d); pos.push(p[0], p[1] + y, p[2]); uv.push(d / 15.8, s / 24); }
    if (n > 0) { const a = (n - 1) * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    n++; if (s >= s1) break;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}

function building(B, cy, s, dc, sg, w, dep, floors, opt) {
  const m = M, h0 = opt.shop ? 4 : 0, fh = 3, H = floors * fh, col = opt.col, face = sg;   // face: the side toward the road (+1 = towards +d... we use sg)
  // shop ground floor: walls, a lit shop front on the street side, sign board and awning
  if (opt.shop) {
    const gf = roadBox(cy, s, dc, w, dep, h0); B.add(m.plain, gf.place(), col.map((v) => v * 0.8));
    // shop front and sign: planes facing the street (towards the road)
    const face = (s2, d2, pw, ph, y, mat, uvFn) => {
      const p = cy.at(s2, d2), g = new THREE.PlaneGeometry(pw, ph), uv = g.attributes.uv;
      if (uvFn) for (let i = 0; i < uv.count; i++) uv.setXY(i, ...uvFn(uv.getX(i), uv.getY(i)));
      g.rotateY(p[3] - sg * Math.PI / 2); g.translate(p[0], p[1] + y, p[2]); B.add(mat, g);
    };
    face(s, dc - sg * (dep / 2 + 0.03), w - 0.6, 3.1, 1.8, m.shop, (u, v) => [u * (w - 0.6) / 3.2, v]);
    const row = opt.shopIdx % SHOPS.length, R = SHOPS.length, sw = Math.min(w - 1, 8);
    const board = roadBox(cy, s, dc - sg * (dep / 2 + 0.08), sw + 0.2, 0.12, 1.0, 3.2); B.add(m.plain, board.place(), [0.15, 0.15, 0.16]);
    face(s, dc - sg * (dep / 2 + 0.15), sw, 0.85, 3.7, m.sign, (u, v) => [u, 1 - (row + 1 - v) / R]);
    // awning: a sloped canvas over the window
    if (opt.awn) { const aw = new THREE.BoxGeometry(1.5, 0.05, w - 0.8); aw.rotateZ(-sg * 0.35); const p = cy.at(s, dc - sg * (dep / 2 + 0.7)); aw.rotateY(p[3]); aw.translate(p[0], p[1] + 3.0, p[2]); B.add(m.awn, aw, opt.awn); }
  }
  // upper floors with the facade texture
  if (floors > 0) {
    const up = roadBox(cy, s, dc, w, dep, H, h0); facadeUV(up.g, w, dep, H); B.add(M.fac[opt.style], up.place(), col);
    // balconies on both long faces (instanced: slab + front railing), not on every bay
    const p = cy.at(s, dc), th = p[3], cx = Math.cos(th), sx = Math.sin(th);
    for (let f = 0; f < floors; f++) for (let b = -w / 2 + 1.6; b < w / 2 - 1; b += 3.2) {
      if (hsh(s * 0.37 + f * 3.1 + b) < 0.35) continue;
      for (const fs of [-1, 1]) {
        const lat = fs * (dep / 2 + 0.5), y = p[1] + h0 + f * fh + 0.05;
        // position: along the road by b, across by lat (the building is a rigid box around its centre)
        opt.balc.push([p[0] + sx * b + cx * lat, y, p[2] + cx * b - sx * lat, th + (fs > 0 ? 0 : Math.PI), opt.rail]);
      }
    }
  }
  // roof: tiles in a town, a flat roof with a parapet in the city
  const top = h0 + H;
  if (opt.city) { const pr = roadBox(cy, s, dc, w + 0.1, dep + 0.1, 0.6, top); B.add(m.plain, pr.place(), col.map((v) => v * 0.85)); }
  else { const p = cy.at(s, dc), r = new THREE.CylinderGeometry(0.01, 0.75, 2.2, 4, 1); r.rotateY(Math.PI / 4); r.scale(dep * 0.98, 1, w * 0.98); r.rotateY(p[3]); r.translate(p[0], p[1] + top + 1.1, p[2]); B.add(m.roof, r); }
}

// one balcony in local space: the slab (pale) and the railing at its outer edge (tinted by the instance colour)
let _bg = null;
function balcGeo() {
  if (_bg) return _bg;
  const col = (g, c) => { g = g.toNonIndexed(); const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set(c, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
  const slab = new THREE.BoxGeometry(1.0, 0.14, 2.4); slab.translate(0, 0.07, 0);
  const rail = new THREE.BoxGeometry(0.06, 0.95, 2.4); rail.translate(0.47, 0.14 + 0.475, 0);
  _bg = mergeGeometries([col(slab, [0.95, 0.95, 0.93]), col(rail, [1, 1, 1])]); _bg.userData.shared = true;
  return _bg;
}
// ---------------------------------------------------------------- more materials and painted signs
const X = {};
function extra(cy) {
  if (X.ready) return X;
  X.ready = true;
  const noise = (base, n, a) => canvas(128, 128, (g) => { g.fillStyle = base; g.fillRect(0, 0, 128, 128); for (let i = 0; i < n; i++) { g.fillStyle = `rgba(0,0,0,${Math.random() * a})`; g.fillRect(Math.random() * 128, Math.random() * 128, 2 + Math.random() * 3, 2 + Math.random() * 3); } });
  X.grass = new THREE.MeshStandardMaterial({ map: tex(noise('#5d7f3a', 700, 0.18)), roughness: 1 });
  X.dirt = new THREE.MeshStandardMaterial({ map: tex(noise('#8a7356', 900, 0.2)), roughness: 1 });
  X.stone = new THREE.MeshStandardMaterial({ map: tex(canvas(128, 128, (g) => { g.fillStyle = '#b9b2a4'; g.fillRect(0, 0, 128, 128); g.strokeStyle = 'rgba(70,60,50,0.35)'; g.lineWidth = 2; for (let y = 0; y <= 128; y += 32) { g.beginPath(); g.moveTo(0, y); g.lineTo(128, y); g.stroke(); for (let x = (y / 32) % 2 ? 16 : 0; x <= 128; x += 32) { g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 32); g.stroke(); } } })), roughness: 0.9 });
  X.wood = new THREE.MeshStandardMaterial({ color: 0x7a5a3a, roughness: 0.9 });
  X.barn = new THREE.MeshStandardMaterial({ color: 0x8e3b2a, roughness: 0.9 });
  X.hay = new THREE.MeshStandardMaterial({ color: 0xd2b25a, roughness: 1 });
  X.leaf = new THREE.MeshLambertMaterial({ color: 0x3f6a2e }); X.trunk = new THREE.MeshLambertMaterial({ color: 0x5a4330 });
  X.glassB = new THREE.MeshStandardMaterial({ color: 0x2c4a5c, roughness: 0.1, metalness: 0.5, envMap: cy.env, emissive: 0xffe2b0, emissiveIntensity: 0.35 });
  X.metal = new THREE.MeshStandardMaterial({ color: 0x8d949b, metalness: 0.6, roughness: 0.45, envMap: cy.env });
  X.water = new THREE.MeshStandardMaterial({ color: 0x4f86a8, roughness: 0.1, metalness: 0.3, envMap: cy.env });
  // clock face (time of the player's own clock), Turkish flag, institution signs
  X.clockC = canvas(256, 256, () => {}); X.clockT = tex(X.clockC, false); drawClock();
  X.flagT = tex(canvas(300, 200, (g) => {
    g.fillStyle = '#e30a17'; g.fillRect(0, 0, 300, 200);
    g.fillStyle = '#fff'; g.beginPath(); g.arc(100, 100, 50, 0, 7); g.fill(); g.fillStyle = '#e30a17'; g.beginPath(); g.arc(112.5, 100, 40, 0, 7); g.fill();
    g.fillStyle = '#fff'; g.beginPath(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 10 : 25, a = -Math.PI / 2 + i * Math.PI / 5; g.lineTo(165 + 25 * 0.0 + Math.cos(a) * r, 100 + Math.sin(a) * r); } g.closePath(); g.fill();
  }), false);
  const board = (txt, bg, fg = '#fff', w = 1024, extraDraw) => tex(canvas(w, 128, (g) => { g.fillStyle = bg; g.fillRect(0, 0, w, 128); g.fillStyle = fg; g.font = '800 64px "Helvetica Neue", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, w / 2 + (extraDraw ? 50 : 0), 68); if (extraDraw) extraDraw(g); }), false);
  const hBox = (g) => { g.fillStyle = '#fff'; g.fillRect(24, 14, 100, 100); g.fillStyle = '#1c4f9e'; g.font = '900 86px Arial'; g.textAlign = 'center'; g.fillText('H', 74, 70); };
  X.signs = {
    hospital: board('DEVLET HASTANESİ', '#1c4f9e', '#fff', 1024, hBox),
    school: board('CUMHURİYET İLKOKULU', '#e8e2d2', '#2a2a2a'),
    market: board('SÜPERMARKET', '#c8102e'),
    townhall: board('BELEDİYE BAŞKANLIĞI', '#e8e2d2', '#1a1a1a'),
    hbig: tex(canvas(128, 128, (g) => { g.fillStyle = '#1c4f9e'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#fff'; g.font = '900 104px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('H', 64, 70); }), false),
  };
  const sm = (t) => new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 0.4, roughness: 0.5 });
  X.signMat = Object.fromEntries(Object.entries(X.signs).map(([k, t]) => [k, sm(t)]));
  X.clockMat = new THREE.MeshStandardMaterial({ map: X.clockT, emissiveMap: X.clockT, emissive: 0xffffff, emissiveIntensity: 0.6 });
  X.flagMat = new THREE.MeshStandardMaterial({ map: X.flagT, side: THREE.DoubleSide, roughness: 0.8 });
  detail(X.grass, { macro: 0.18, macroScale: 1 / 10, fine: 0.1, fineScale: 1 / 0.8 }); detail(X.dirt, { macro: 0.16, macroScale: 1 / 12, fine: 0.1 }); detail(X.stone, { macro: 0.12, fine: 0.05 });
  detail(X.leaf, { macro: 0.15, macroScale: 1 / 6, fine: 0.12, fineScale: 1 / 0.7 }); detail(X.barn, { macro: 0.14, macroScale: 1 / 8, fine: 0.06 });
  // street-lamp light on the ground: softer than the open road's, the shop windows light the street too
  X.pool = cy.mats.pool.clone(); X.pool.opacity = 0.35; X.pool.side = THREE.DoubleSide;
  cy.registerMats?.([X.pool, X.grass, X.dirt, X.stone, X.wood, X.barn, X.hay, X.leaf, X.trunk, X.glassB, X.metal, X.water, X.clockMat, X.flagMat, ...Object.values(X.signMat)]);
  return X;
}
let clockMin = -1;
function drawClock() {
  const d = new Date(), mi = d.getHours() * 60 + d.getMinutes();
  if (mi === clockMin) return; clockMin = mi;
  const g = X.clockC.getContext('2d');
  g.fillStyle = '#f3efe4'; g.beginPath(); g.arc(128, 128, 124, 0, 7); g.fill();
  g.strokeStyle = '#2a2622'; g.lineWidth = 8; g.beginPath(); g.arc(128, 128, 118, 0, 7); g.stroke();
  g.fillStyle = '#2a2622'; g.font = '700 30px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const roman = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
  for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6 - Math.PI / 2; g.fillText(roman[i], 128 + Math.cos(a) * 92, 128 + Math.sin(a) * 92); }
  const hand = (a, l, w) => { g.lineWidth = w; g.lineCap = 'round'; g.beginPath(); g.moveTo(128, 128); g.lineTo(128 + Math.cos(a) * l, 128 + Math.sin(a) * l); g.stroke(); };
  hand(((mi / 60) % 12) * Math.PI / 6 - Math.PI / 2, 58, 10); hand((mi % 60) * Math.PI / 30 - Math.PI / 2, 86, 6);
  g.beginPath(); g.arc(128, 128, 8, 0, 7); g.fill();
  X.clockT.needsUpdate = true;
}

// ---------------------------------------------------------------- small props
function tree(B, cy, s, d, sc = 1, yOff = 0) {
  const p = cy.at(s, d), t = new THREE.CylinderGeometry(0.16 * sc, 0.22 * sc, 2.4 * sc, 6); t.translate(p[0], p[1] + yOff + 1.2 * sc, p[2]); B.add(X.trunk, t);
  const tint = [0.8 + hsh(s + d) * 0.3, 0.9 + hsh(s * 2) * 0.2, 0.75];
  for (let i = 0; i < 5; i++) {
    const a = hsh(s * 3.1 + i) * 6.283, r = i ? 0.75 : 0, rb = (i ? 0.95 + 0.3 * hsh(s + i * 2.7) : 1.25) * sc;
    const c = new THREE.IcosahedronGeometry(rb, 1); c.scale(1, 0.9, 1);
    const yy = (i ? 0.1 + hsh(s * 5 + i) * 0.7 : 0.2) * sc, k = i ? 0.95 + 0.15 * (yy / sc) : 0.78;   // inner/lower lumps darker
    c.translate(p[0] + Math.cos(a) * r * sc, p[1] + yOff + 3.1 * sc + yy, p[2] + Math.sin(a) * r * sc); B.add(X.leaf, c, tint.map((v) => v * k));
  }
}
function bench(B, cy, s, d, yaw) {
  const p = cy.at(s, d), g1 = new THREE.BoxGeometry(1.6, 0.06, 0.45), g2 = new THREE.BoxGeometry(1.6, 0.4, 0.06);
  g1.translate(0, 0.45, 0); g2.translate(0, 0.7, -0.2);
  for (const g of [g1, g2]) { g.rotateY(p[3] + yaw); g.translate(p[0], p[1], p[2]); B.add(X.wood, g); }
  for (const x of [-0.7, 0.7]) { const l = new THREE.BoxGeometry(0.06, 0.45, 0.4); l.translate(x, 0.22, 0); l.rotateY(p[3] + yaw); l.translate(p[0], p[1], p[2]); B.add(X.metal, l); }
}
// a fence along a band edge (lateral a) from s0 to s1, with posts every 2.5 m
function fence(B, cy, sg, e, s0, s1, a, wood) {
  const mat = wood ? X.wood : X.metal;
  for (let s = s0; s < s1 - 0.1; s += 2.5) { const k = roadBox(cy, s, sg * (e(s) + a), 0.08, 0.08, 1.1, 0); B.add(mat, k.place()); }
  for (const y of [0.45, 0.95]) { const len = s1 - s0, r = roadBox(cy, (s0 + s1) / 2, sg * (e((s0 + s1) / 2) + a), len, 0.05, 0.07, y); B.add(mat, r.place()); }
}
function fenceAcross(B, cy, sg, e, s, a0, a1, wood) {
  const mat = wood ? X.wood : X.metal, dc = sg * (e(s) + (a0 + a1) / 2);
  for (const y of [0.45, 0.95]) { const r = roadBox(cy, s, dc, 0.05, a1 - a0, 0.07, y); B.add(mat, r.place()); }
  for (let a = a0; a <= a1; a += 2.5) { const k = roadBox(cy, s, sg * (e(s) + a), 0.08, 0.08, 1.1, 0); B.add(mat, k.place()); }
}
// a detached house: walls, hipped roof, a chimney, a door and windows from the facade texture
function house(B, cy, s, dc, sg, w, dep, floors, col, style) {
  building(B, cy, s, dc, sg, w, dep, floors, { shop: false, style, col, city: false, rail: [0.9, 0.9, 0.88], balc: [] , noBalc: true });
  const p = cy.at(s + w * 0.25, dc), ch = new THREE.BoxGeometry(0.5, 1.4, 0.5); ch.translate(p[0], p[1] + floors * 3 + 1.4, p[2]); B.add(M.plain, ch, [0.55, 0.35, 0.3]);
  const dr = roadBox(cy, s, dc - sg * (dep / 2 + 0.02), 1.0, 0.06, 2.1, 0); B.add(X.wood, dr.place());
}
function cow(B, cy, s, d, yaw, seed) {
  const p = cy.at(s, d), m4 = new THREE.Matrix4().compose(new THREE.Vector3(p[0], p[1], p[2]), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, p[3] + yaw, 0)), new THREE.Vector3(1, 1, 1));
  const spots = hsh(seed) < 0.5, body = new THREE.BoxGeometry(0.75, 0.75, 1.7); body.translate(0, 1.05, 0); B.add(M.plain, body.applyMatrix4(m4), spots ? [0.92, 0.9, 0.86] : [0.45, 0.3, 0.2]);
  const head = new THREE.BoxGeometry(0.42, 0.45, 0.55); head.translate(0, 1.15, 1.05); B.add(M.plain, head.applyMatrix4(m4), spots ? [0.2, 0.18, 0.16] : [0.4, 0.27, 0.18]);
  for (const [x, z] of [[-0.25, 0.6], [0.25, 0.6], [-0.25, -0.6], [0.25, -0.6]]) { const l = new THREE.BoxGeometry(0.14, 0.7, 0.14); l.translate(x, 0.35, z); B.add(M.plain, l.applyMatrix4(m4), [0.25, 0.2, 0.18]); }
}

// ---------------------------------------------------------------- settlements
// all cells (48 m) that start inside [s0, s1), both sides of the road
export function* buildTown(cy, grp, s0, s1) {
  for (const sg of [-1, 1]) {
    const off = sg > 0 ? 24 : 0;
    for (let g = Math.ceil((s0 - off) / UB); g * UB + off < s1; g++) {
      const c0 = g * UB + off, U = cy.urbCell(c0 + USW + 1, sg);
      if (!U) continue;
      mats(cy); extra(cy);
      yield* cell(cy, grp, c0, sg, g, U); yield 'cell';
    }
  }
}

function* cell(cy, grp, c0, sg, g, U) {
  const { N, kind } = U, city = kind === 'city', village = kind === 'village', m = M;
  const B = new CB(), balc = [], paths = [];
  const e = (s) => cy.lyK(Math.round(s / 2) + cy.k0).eL, D = (s, a) => sg * (e(s) + a);
  const statics = grp.userData.statics || (grp.userData.statics = []), ticks = grp.userData.ticks || (grp.userData.ticks = []);
  const seed = g * 13.7 + (sg > 0 ? 5.1 : 0);
  const pair = (a0, a1) => (sg > 0 ? [(s) => D(s, a0), (s) => D(s, a1)] : [(s) => D(s, a1), (s) => D(s, a0)]);
  const strip = (mat, sa, sb, a0, a1, y) => { const [d0, d1] = pair(a0, a1); B.add(mat, flatStrip(cy, sa, sb, d0, d1, y)); };
  const road = village ? X.dirt : cy.mats.road, lastFront = UA0 + (N - 1) * UROW, types = [];
  for (let k = 0; k < N; k++) types.push(cy.btype(g, sg, k, N, kind));
  // streets: the cross street through every row to the last one, and the streets between the rows
  strip(road, c0, c0 + USW, 0, lastFront, 0.033);
  for (let k = 0; k < N - 1; k++) strip(road, c0 + USW, c0 + UB, UA0 + k * UROW + UDEP, UA0 + (k + 1) * UROW, 0.033);
  // pavements: along the high street (a verge in a village) and in front of / behind the rows
  if (types[0] !== 'square') {
    if (village) strip(X.grass, c0 + USW, c0 + UB, 0.05, UA0, 0.04);
    else {
      strip(m.pave, c0 + USW + 0.6, c0 + UB, 0.05, UA0, 0.13);
      for (let s = c0 + USW + 0.6; s < c0 + UB - 1; s += 4) { const k = roadBox(cy, s + 2, D(s + 2, 0.1), 4, 0.2, 0.14, 0); B.add(m.curb, k.place()); }
      paths.push([c0 + USW + 1.5, c0 + UB - 1.5, 1.0, 2.8, true]);
    }
  }
  if (!village) for (let k = 1; k < N; k++) {
    const d0 = UA0 + k * UROW, sa = k === N - 1 ? c0 : c0 + USW;
    strip(m.pave, sa, c0 + UB, d0 - 1.6, d0, 0.13); paths.push([sa + 1, c0 + UB - 1, d0 - 1.4, d0 - 0.3, false]);
    if (k < N - 1) { strip(m.pave, c0 + USW, c0 + UB, d0 + UDEP, d0 + UDEP + 1.6, 0.13); }
  }
  if (!village) strip(m.pave, c0 + USW, c0 + UB, UA0 + UDEP, UA0 + UDEP + 1.6, 0.13);
  // blocks
  for (let k = 0; k < N; k++) {
    yield 'block';
    const t = types[k], d0 = UA0 + k * UROW, d1 = d0 + UDEP, sa = k === N - 1 ? c0 : c0 + USW, sb = c0 + UB, L = sb - sa, sm = (sa + sb) / 2;
    const dc = (s) => sg * (e(s) + (d0 + d1) / 2), sd = seed + k * 31.3;
    const col = () => PAINT[Math.floor(hsh(sd + 2) * PAINT.length)];
    if (t === 'shops' || t === 'apts') {
      const ws = L > 40 ? [16, 16, 16] : hsh(sd) < 0.5 ? [13, 13, 13] : hsh(sd + 1) < 0.5 ? [10, 15, 14] : [19, 20];
      let s = sa;
      ws.forEach((w, i) => {
        const q = sd + i * 3.3, shop = t === 'shops' || (city && hsh(q + 9) < 0.45);
        const floors = village ? 1 + Math.floor(hsh(q) * 1.5) : city ? (t === 'apts' ? 5 + Math.floor(hsh(q) * 8) : 3 + Math.floor(hsh(q) * 5)) : 1 + Math.floor(hsh(q) * 3.5);
        const shopIdx = Math.floor(hsh(q + 3) * 997);
        building(B, cy, s + w / 2, dc(s + w / 2), sg, w - 0.15, UDEP, floors, {
          balc, shop, shopIdx, style: Math.floor(hsh(q + 6) * 3), col: PAINT[Math.floor(hsh(q + 2) * PAINT.length)], city,
          awn: shop && hsh(q + 4) < 0.6 ? [[0.75, 0.15, 0.15], [0.15, 0.4, 0.7], [0.2, 0.55, 0.3], [0.85, 0.6, 0.1]][Math.floor(hsh(q + 5) * 4)] : null,
          rail: hsh(q + 7) < 0.5 ? [0.2, 0.2, 0.22] : [0.92, 0.92, 0.9],
        });
        // a greengrocer puts its crates out on the pavement
        if (shop && SHOPS[shopIdx % SHOPS.length] === 'MANAV') for (let c = -2; c <= 2; c++) {
          const cr = roadBox(cy, s + w / 2 + c * 0.9, sg * (e(s) + d0 - 0.6), 0.8, 0.55, 0.35, 0.13);
          B.add(m.plain, cr.place(), [[0.85, 0.2, 0.1], [0.95, 0.6, 0.1], [0.4, 0.65, 0.2], [0.9, 0.85, 0.2], [0.6, 0.15, 0.3]][(c + 2 + Math.floor(sd)) % 5]);
        }
        s += w;
      });
    } else if (t === 'houses' || t === 'farm') {
      strip(X.grass, sa + 0.2, sb - 0.2, d0 + 0.2, d1 - 0.2, 0.05);
      fence(B, cy, sg, e, sa + 0.3, sb - 0.3, d0 + 0.2, village); fence(B, cy, sg, e, sa + 0.3, sb - 0.3, d1 - 0.2, village);
      fenceAcross(B, cy, sg, e, sa + 0.3, d0 + 0.2, d1 - 0.2, village); fenceAcross(B, cy, sg, e, sb - 0.3, d0 + 0.2, d1 - 0.2, village);
      if (t === 'houses') {
        const n = L > 40 ? 3 : 2;
        for (let i = 0; i < n; i++) {
          const q = sd + i * 5.1, w = 8 + hsh(q) * 3, s = sa + (i + 0.5) * L / n;
          house(B, cy, s, dc(s) + sg * (hsh(q + 1) - 0.5) * 1.5, sg, w, 7.5, 1 + Math.floor(hsh(q + 2) * 1.8), PAINT[Math.floor(hsh(q + 3) * PAINT.length)], Math.floor(hsh(q + 4) * 3));
          tree(B, cy, s + w / 2 + 2, sg * (e(s) + d0 + 2.2), 0.75 + hsh(q + 5) * 0.3, 0.05);
        }
      } else {
        // farm: a farmhouse, a barn with a gabled roof, hay bales and a few cows in the yard
        const sh = sa + 8, w = 9;
        house(B, cy, sh, dc(sh), sg, w, 7.5, 1 + Math.floor(hsh(sd) * 1.6), PAINT[Math.floor(hsh(sd + 3) * PAINT.length)], Math.floor(hsh(sd + 4) * 3));
        const sbn = sb - 10, bc = dc(sbn), bp = cy.at(sbn, bc), bw = new THREE.BoxGeometry(9, 4.2, 14);
        bw.translate(0, 2.1, 0); bw.rotateY(bp[3]); bw.translate(bp[0], bp[1], bp[2]); B.add(X.barn, bw);
        const rf = new THREE.CylinderGeometry(0.01, 6.6, 3, 4, 1); rf.rotateY(Math.PI / 4); rf.scale(1.02, 1, 1.5); rf.rotateY(bp[3]); rf.translate(bp[0], bp[1] + 5.6, bp[2]); B.add(m.plain, rf, [0.35, 0.33, 0.32]);
        const dr = roadBox(cy, sbn, bc - sg * 4.52, 3.4, 0.06, 3.2, 0); B.add(X.wood, dr.place());
        for (let i = 0; i < 4; i++) { const hp = cy.at(sbn - 9 - (i % 2) * 1.6, bc + sg * (i < 2 ? -2 : 2)), hb = new THREE.CylinderGeometry(0.7, 0.7, 1.2, 14); hb.rotateZ(Math.PI / 2); hb.rotateY(hp[3]); hb.translate(hp[0], hp[1] + 0.7, hp[2]); B.add(X.hay, hb); }
        for (let i = 0; i < 3; i++) cow(B, cy, sa + 18 + i * 4.5, sg * (e(sa) + d0 + 3 + (i % 2) * 3), hsh(sd + i) * 6, sd + i);
      }
    } else if (t === 'mosque') {
      strip(m.pave, sa + 0.2, sb - 0.2, d0 + 0.2, d1 - 0.2, 0.06);
      const big = L > 40, hall = roadBox(cy, sm, dc(sm), big ? 20 : 17, 11, 7.5); B.add(m.white, hall.place());
      const p = cy.at(sm, dc(sm)), R0 = big ? 6.5 : 5.8, dm = new THREE.SphereGeometry(R0, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2); dm.translate(p[0], p[1] + 7.5, p[2]); B.add(m.dome, dm);
      const dr = new THREE.CylinderGeometry(R0 * 0.93, R0 * 0.93, 1.2, 20); dr.translate(p[0], p[1] + 7.5, p[2]); B.add(m.white, dr);
      for (const ds of village ? [-(big ? 11.5 : 10)] : [-(big ? 11.5 : 10), big ? 11.5 : 10]) {
        const q = cy.at(sm + ds, dc(sm) - sg * 4.2), mi = new THREE.CylinderGeometry(0.55, 0.7, 27, 12); mi.translate(q[0], q[1] + 13.5, q[2]); B.add(m.white, mi);
        for (const y of [17, 22]) { const bal = new THREE.CylinderGeometry(1.05, 1.05, 0.35, 14); bal.translate(q[0], q[1] + y, q[2]); B.add(m.white, bal); }
        const cap = new THREE.ConeGeometry(0.65, 3.6, 12); cap.translate(q[0], q[1] + 28.8, q[2]); B.add(m.dome, cap);
      }
      for (const ss of [sa + 0.5, sb - 0.5]) { const w2 = roadBox(cy, ss, dc(ss), 0.5, UDEP - 0.4, 2.2); B.add(m.white, w2.place()); }
      paths.push([sa + 2, sb - 2, d0 + 1.2, d0 + 2.4, false]);
    } else if (t === 'hospital' || t === 'school' || t === 'market' || t === 'townhall') {
      strip(m.pave, sa + 0.2, sb - 0.2, d0 + 0.2, d1 - 0.2, 0.06);
      const w = t === 'market' ? L - 4 : t === 'school' ? Math.min(28, L - 8) : L - 5, sC = t === 'school' ? sa + w / 2 + 1 : sm;
      const floors = t === 'hospital' ? (city ? 6 : 4) : t === 'school' ? 3 : t === 'townhall' ? 3 : 0;
      const colB = t === 'hospital' ? [0.96, 0.96, 0.95] : t === 'school' ? [0.97, 0.82, 0.55] : t === 'townhall' ? [0.92, 0.88, 0.8] : [0.9, 0.9, 0.9];
      if (t === 'market') {
        const bx = roadBox(cy, sC, dc(sC), w, UDEP - 1, 5.2); B.add(m.plain, bx.place(), [0.88, 0.88, 0.86]);
        const gl = roadBox(cy, sC, dc(sC) - sg * ((UDEP - 1) / 2 + 0.03), w - 4, 0.05, 3.2, 0.2); B.add(X.glassB, gl.place());
      } else building(B, cy, sC, dc(sC), sg, w, UDEP - 1, floors, { balc: [], noBalc: true, shop: false, style: t === 'hospital' ? 1 : t === 'townhall' ? 2 : 0, col: colB, city: true, rail: [0.9, 0.9, 0.9] });
      // the name board over the entrance, facing the street
      const face = (s2, a, pw, ph, y, mat) => { const p = cy.at(s2, sg * (e(s2) + a)), gg = new THREE.PlaneGeometry(pw, ph); gg.rotateY(p[3] - sg * Math.PI / 2); gg.translate(p[0], p[1] + y, p[2]); B.add(mat, gg); };
      const top = t === 'market' ? 4.2 : floors * 3 - 0.6;
      face(sC, d0 + 0.45 - 0.08, Math.min(12, w - 2), 1.5, top, X.signMat[t]);
      if (t === 'hospital') { const p = cy.at(sC + w / 2 - 3, dc(sC)), hb = new THREE.BoxGeometry(3, 3, 0.2); hb.rotateY(p[3] - sg * Math.PI / 2); hb.translate(p[0], p[1] + floors * 3 + 2, p[2]); B.add(X.signMat.hbig, hb); }
      if (t === 'townhall') for (let c = -2; c <= 2; c++) { const q = cy.at(sC + c * 3, sg * (e(sC) + d0 + 0.2)), cl = new THREE.CylinderGeometry(0.28, 0.32, 6, 12); cl.translate(q[0], q[1] + 3, q[2]); B.add(m.white, cl); }
      if (t === 'school' || t === 'townhall') {
        const fs = t === 'school' ? sb - 6 : sC, fa = t === 'school' ? d0 + 2 : d0 + 1, q = cy.at(fs, sg * (e(fs) + fa)), pole = new THREE.CylinderGeometry(0.06, 0.08, t === 'school' ? 9 : floors * 3 + 6, 8);
        const ph = t === 'school' ? 9 : floors * 3 + 6; pole.translate(q[0], q[1] + ph / 2, q[2]); B.add(X.metal, pole);
        const fl = new THREE.PlaneGeometry(1.8, 1.2); fl.translate(0.92, 0, 0); fl.rotateY(q[3] + Math.PI / 2); fl.translate(q[0], q[1] + ph - 0.7, q[2]); B.add(X.flagMat, fl);
        statics.push({ x: q[0], z: q[2], r: 0.2, name: 'Bayrak direği' });
      }
      if (t === 'school') paths.push([sb - 12, sb - 2, d0 + 1.5, d1 - 1.5, false]);
    } else if (t === 'park') {
      strip(X.grass, sa + 0.2, sb - 0.2, d0 + 0.2, d1 - 0.2, 0.05);
      strip(m.pave, sa + 0.2, sb - 0.2, (d0 + d1) / 2 - 1, (d0 + d1) / 2 + 1, 0.07);
      for (let i = 0; i < 6; i++) { const s = sa + 4 + i * (L - 8) / 5, a = i % 2 ? d0 + 2 : d1 - 2; tree(B, cy, s, sg * (e(s) + a), 0.8 + hsh(sd + i) * 0.4, 0.05); const p = cy.at(s, sg * (e(s) + a)); statics.push({ x: p[0], z: p[2], r: 0.35, name: 'Ağaç' }); }
      for (let i = 0; i < 3; i++) bench(B, cy, sa + 8 + i * 10, sg * (e(sa) + (d0 + d1) / 2 + 1.6), sg > 0 ? Math.PI : 0);
      // a swing frame
      { const s = sb - 7, p = cy.at(s, dc(s)); for (const z of [-1.4, 1.4]) for (const x of [-0.8, 0.8]) { const l = new THREE.CylinderGeometry(0.05, 0.05, 2.6, 6); l.rotateX(x > 0 ? 0.3 : -0.3); l.translate(x * 0.6, 1.25, z); l.rotateY(p[3]); l.translate(p[0], p[1], p[2]); B.add(X.metal, l); }
        const top = new THREE.CylinderGeometry(0.05, 0.05, 2.9, 6); top.rotateX(Math.PI / 2); top.translate(0, 2.45, 0); top.rotateY(p[3]); top.translate(p[0], p[1], p[2]); B.add(X.metal, top); }
      paths.push([sa + 2, sb - 2, (d0 + d1) / 2 - 0.6, (d0 + d1) / 2 + 0.6, false]);
    } else if (t === 'square') {
      // town square: stone paving, a clock tower in the middle, benches, trees in planters, a fountain
      strip(X.stone, sa, sb, 0.05, d1, 0.09);
      const sC = sm, ac = (d0 + d1) / 2 - 2, p = cy.at(sC, sg * (e(sC) + ac));
      const shaft = new THREE.BoxGeometry(3.6, 15, 3.6); shaft.translate(0, 7.5, 0); shaft.rotateY(p[3]); shaft.translate(p[0], p[1], p[2]); B.add(X.stone, shaft);
      const cornice = new THREE.BoxGeometry(4.2, 0.5, 4.2); cornice.translate(0, 15.2, 0); cornice.rotateY(p[3]); cornice.translate(p[0], p[1], p[2]); B.add(m.white, cornice);
      const roof = new THREE.ConeGeometry(3.1, 4.2, 4); roof.rotateY(Math.PI / 4); roof.translate(0, 17.5, 0); roof.rotateY(p[3]); roof.translate(p[0], p[1], p[2]); B.add(m.dome, roof);
      for (let f = 0; f < 4; f++) { const cf = new THREE.CircleGeometry(1.25, 28); cf.translate(0, 12.6, 1.82); cf.rotateY(p[3] + f * Math.PI / 2); cf.translate(p[0], p[1], p[2]); B.add(X.clockMat, cf); }
      statics.push({ x: p[0], z: p[2], r: 2.6, name: 'Saat kulesi' });
      const fp = cy.at(sC - 12, sg * (e(sC) + ac)), fb = new THREE.CylinderGeometry(2.2, 2.4, 0.6, 20); fb.translate(fp[0], fp[1] + 0.3, fp[2]); B.add(X.stone, fb);
      const fw = new THREE.CylinderGeometry(2.0, 2.0, 0.05, 20); fw.translate(fp[0], fp[1] + 0.58, fp[2]); B.add(X.water, fw);
      const fc = new THREE.CylinderGeometry(0.25, 0.35, 1.6, 10); fc.translate(fp[0], fp[1] + 1.1, fp[2]); B.add(X.stone, fc);
      statics.push({ x: fp[0], z: fp[2], r: 2.4, name: 'Çeşme' });
      for (const [ds, a] of [[-6, ac - 4], [6, ac - 4], [-6, ac + 4], [6, ac + 4], [14, ac]]) {
        const s = sC + ds, q = cy.at(s, sg * (e(s) + a)), pl = new THREE.BoxGeometry(1.6, 0.6, 1.6); pl.translate(0, 0.3, 0); pl.rotateY(q[3]); pl.translate(q[0], q[1], q[2]); B.add(X.stone, pl);
        tree(B, cy, s, sg * (e(s) + a), 0.75, 0.6); statics.push({ x: q[0], z: q[2], r: 1.0, name: 'Saksı' });
      }
      for (let i = 0; i < 4; i++) bench(B, cy, sa + 5 + i * 9.5, sg * (e(sa) + d1 - 1.2), sg > 0 ? Math.PI : 0);
      paths.push([sa + 3, sb - 3, 3, 5, false], [sa + 3, sb - 3, d1 - 3, d1 - 2, false]);
    }
  }
  yield 'lamps';
  // street lamps on the high street (towns and cities) and one per inner street
  const lamp = (sl, a, armTo) => {
    const a0 = cy.at(sl, D(sl, a)), b2 = cy.at(sl, D(sl, armTo));
    const pole = new THREE.BoxGeometry(0.16, 7.5, 0.16); pole.translate(a0[0], a0[1] + 3.75, a0[2]); B.add(m.plain, pole, [0.35, 0.37, 0.4]);
    const arm = new THREE.BoxGeometry(0.1, 0.1, Math.abs(armTo - a) + 0.1); arm.rotateY(a0[3] + Math.PI / 2); arm.translate((a0[0] + b2[0]) / 2, a0[1] + 7.5, (a0[2] + b2[2]) / 2); B.add(m.plain, arm, [0.35, 0.37, 0.4]);
    const hd = new THREE.BoxGeometry(0.3, 0.12, 0.6); hd.rotateY(a0[3]); hd.translate(b2[0], b2[1] + 7.42, b2[2]); B.add(cy.mats.lampHead, hd);
    // the light patch follows the ground (a flat plane would cut into a sloping street and show hard edges)
    { const sa = Math.sign(armTo) || 1, dc0 = D(sl, armTo), pos = [], uv = [], idx = [], n = 5;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        const ss = sl - 5 + 10 * i / (n - 1), dd = dc0 - 5 + 10 * j / (n - 1), q = cy.at(ss, dd);
        pos.push(q[0], q[1] + 0.15, q[2]); uv.push(j / (n - 1), i / (n - 1));
        if (i && j) { const v = i * n + j; idx.push(v - n - 1, v - 1, v - n, v - n, v - 1, v); }
      }
      const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); pg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); pg.setIndex(idx); pg.computeVertexNormals();
      B.add(X.pool, pg); }
    statics.push({ x: a0[0], z: a0[2], r: 0.25, name: 'Direk' });
  };
  if (!village && types[0] !== 'square') for (const ds of [USW + 6, USW + 27]) lamp(c0 + ds, 0.6, -2.2);
  for (let k = 0; k < N - 1; k++) { const a = UA0 + k * UROW + UDEP + 0.5; lamp(c0 + USW + 20, a, a + 2.5); }
  yield 'flush';
  const o = new THREE.Group(); B.flush(o); yield 'flushed';
  if (balc.length) {
    const im = new THREE.InstancedMesh(balcGeo(), m.balc, balc.length), mt = new THREE.Matrix4(), q = new THREE.Quaternion(), eu = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1), v = new THREE.Vector3(), c = new THREE.Color();
    balc.forEach(([x, y, z, yaw, cl], i) => { eu.set(0, yaw, 0); q.setFromEuler(eu); mt.compose(v.set(x, y, z), q, one); im.setMatrixAt(i, mt); im.setColorAt(i, c.setRGB(cl[0], cl[1], cl[2])); });
    im.castShadow = true; im.receiveShadow = true; o.add(im);
  }
  const cc = cy.at(c0 + UB / 2, sg * (e(c0) + lastFront / 2)); o.userData.c = [cc[0], cc[2]];
  grp.add(o);
  // parked cars along the streets between the rows
  for (let k = 0; k < N - 1; k++) for (let j = 0; j < 2; j++) {
    const q = seed + k * 7 + j * 3; if (hsh(q) < 0.35) continue;
    const sp = c0 + USW + 6 + j * 18 + hsh(q + 1) * 6, ap = UA0 + (k + 1) * UROW - 2.3, idx = Math.floor(hsh(q + 2) * 60) * 12 + [0, 2, 4, 6, 8, 10, 11][Math.floor(hsh(q + 3) * 7)];
    Promise.resolve(cy.make ? cy.make(idx) : null).then((ob) => {
      if (!ob || !grp.parent) return; ob.lights?.(false);
      const pg = new THREE.Group(); pg.userData.parked = true;
      const p = cy.at(sp, D(sp, ap)); pg.position.set(p[0], p[1], p[2]); pg.rotation.y = p[3] + (hsh(q + 4) < 0.5 ? 0 : Math.PI);
      pg.add(ob.root); ob.root.position.set(0, 0.02, 0); ob.root.rotation.set(0, 0, 0); pg.userData.c = [p[0], p[2]];
      grp.add(pg);
      for (const [off2, r] of ob.circles || [[1.2, 1.05], [-1.2, 1.05]]) statics.push({ x: p[0] + Math.sin(pg.rotation.y) * off2, z: p[2] + Math.cos(pg.rotation.y) * off2, r, name: 'Park halindeki araç' });
    });
  }
  // people: walking the pavements, the park, the square; they step aside for a car coming onto the pavement
  const crowd = cy.crowd; if (!crowd) return;
  const slots = grp.userData.crowd || (grp.userData.crowd = []), peds = [];
  const per = village ? 1 : 2;
  paths.forEach((pa, pi) => {
    const n = pa[4] ? per + 1 : per;
    for (let i = 0; i < n; i++) {
      const q = { id: -1, seed: seed * 3.1 + pi * 7 + i, pa, t: hsh(seed + pi + i * 1.7), dir: hsh(seed + i + pi) < 0.5 ? 1 : -1, v: 0.9 + hsh(seed + i * 2.3 + pi) * 0.6, lat: pa[2] + (pa[3] - pa[2]) * hsh(seed + i * 3.9 + pi), dodge: 0, wait: hsh(seed + i) * 3, ph: hsh(i + pi) * 6 };
      peds.push(q); slots.push(q);
    }
  });
  ticks.push((dt, me) => {
    const mx = me ? me.x : 0, mz = me ? me.z : 0;
    for (const q of peds) {
      const [s0, s1, , , main] = q.pa, len = Math.max(1, s1 - s0);
      if (q.wait > 0) q.wait -= dt;
      else { q.t += q.dir * q.v * dt / len; if (q.t > 1 || q.t < 0) { q.dir *= -1; q.t = Math.min(1, Math.max(0, q.t)); q.wait = 0.5 + hsh(q.v * 9 + q.id) * 4; } }
      const s = s0 + len * q.t, pp = cy.at(s, D(s, q.lat + q.dodge)), dx = pp[0] - mx, dz = pp[2] - mz, near = dx * dx + dz * dz;
      // a body is only held while someone is near enough to be seen
      if (near > 140 * 140) { if (q.id >= 0) { crowd.remove(q.id); q.id = -1; } continue; }
      if (q.id < 0 && (q.id = crowd.add(q.seed)) < 0) continue;
      const want = main && near < 16 && me && (me.speed || 0) > 1 ? UA0 - 0.3 - q.lat : 0;
      q.dodge += (want - q.dodge) * Math.min(1, dt * 6);
      const moving = q.wait <= 0; if (moving) q.ph += dt * q.v * 5.6;
      q.x = pp[0]; q.y = pp[1]; q.z = pp[2];
      crowd.pose(q.id, pp[0], pp[1] + 0.12, pp[2], pp[3] + (q.dir > 0 ? 0 : Math.PI), q.ph, moving ? 1 : 0);
    }
    drawClock();
  });
}
export function warm(cy) { mats(cy); extra(cy); balcGeo(); }
