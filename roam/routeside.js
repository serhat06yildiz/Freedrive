// What stands along a road made from map data: the road itself with its shoulders, guard rails where the ground falls
// away, bridges on piers, tunnels with their portals, bend markers, place and distance signs, the finish.
import * as THREE from 'three';
import { up } from './brand.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildScenic, SEA } from './scenic.js';
import { besideAt, buildSide, closures, openAt, covered, rise, streetOpen } from './sideroads.js';
import { mats as urbanMats } from './urban.js';
import { WALK } from './city.js';
import { buildGore, partedAt, peelWide } from './peel.js';
import { mats as houseMats } from './houses.js';
import { overs, hang } from './ads.js';
import { powerLine, radarIn } from './scenery.js';
import { buildView, viewSigns, viewWarm } from './views.js';
import { detail } from './look.js';
import { walls, walled, footed, stoneMat } from './hairpin.js';
import { poured } from './ground.js';
import { Kit, bandTex, canopy, extras, looks, shop, totemTex } from './station.js';
import { MPH, shown } from './limits.js';
import { roadSign, speedSign, gantry, signTex, text, signMat, mats as signMats, Bucket, SIGNS, buildPlaza, buildRest, canvasTex, fuelIcon } from './highway.js';

const CH = 50, DS = 2, BLUE = '#1c4f9e', GREEN = '#0d6b3c', WHITE = '#f4f4f0';
const hash = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const merge = (l) => (l.length ? mergeGeometries(l) : null);
const fitText = (g, t, x, y, px, w, align = 'center', col = '#fff') => { let p = px; g.font = `700 ${p}px Overpass, sans-serif`; while (p > 26 && g.measureText(t).width > w) { p -= 4; g.font = `700 ${p}px Overpass, sans-serif`; } text(g, t, x, y, p, align, col); };
const SIGN = {
  place: (n) => signTex('rplace' + n, 768, 300, WHITE, (g, w, h) => { fitText(g, up(n), w / 2, h / 2 + 4, 120, w - 90, 'center', '#111'); }),
  dist: (L, green) => signTex('rdist' + L.map((l) => l.join('')).join() + green, 768, 130 * L.length + 40, green ? GREEN : BLUE, (g, w) => { L.forEach(([n, k], i) => { fitText(g, up(n), 50, 85 + i * 130, 76, w - 260, 'left'); text(g, String(k), w - 50, 85 + i * 130, 76, 'right'); }); }),
  end: (n) => signTex('rend' + n, 1536, 320, BLUE, (g, w, h) => { fitText(g, up(n), w / 2, h / 2 + 4, 170, w - 120); }),
};
let chev = null, amber = null, liner = null;
function chevMat() {
  if (chev) return chev; const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); g.fillStyle = '#c8161d'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#f6f6f2'; g.beginPath(); g.moveTo(28, 14); g.lineTo(62, 14); g.lineTo(102, 64); g.lineTo(62, 114); g.lineTo(28, 114); g.lineTo(68, 64); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; chev = new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 0.12, roughness: 0.6, side: THREE.DoubleSide }); return chev;
}
export function routeWarm(cy) { chevMat(); amber ??= new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 1.9, 0.75) }); amber.userData.fx = true; liner ??= poured(detail(new THREE.MeshLambertMaterial({ color: 0xa5a29b, side: THREE.DoubleSide, emissive: 0xffc48a, emissiveIntensity: 0.15 }), { macro: 0.16, macroScale: 1 / 9, fine: 0.06, snow: 0, wet: 0.1 })); return [chev, amber, liner, stoneMat(), ...viewWarm(cy)]; }

// where a guard rail is needed at a sample: the ground beside the road drops away, or there is water below
function railAt(cy, rt, s, sg) {
  const M = (rt._rail ??= new Map()), i = Math.round(s / 6), key = i * 2 + (sg > 0 ? 1 : 0); let v = M.get(key); if (v !== undefined) return v;
  const q = i * 6; if (rt.village(q) > 0.05 || rt.depth(q) > 0.2 || rt.inTunnel(q, 4) || rt.onBridge(q) || openAt(rt, q) || rt.soft(q) || streetOpen(rt, q, sg) || besideAt(rt, q, sg) || rise(rt, q) > 0.15 || walled(rt, q, sg) || footed(rt, q, sg) !== undefined) v = false;
  else { const p = cy.at(q, 0), y = p[1], w = rt.half(q, sg), a = cy.at(q, sg * (w + 4.5)), ya = rt.ground(a[0], a[2]); v = ya < y + 0.9; }
  M.set(key, v); return v;
}
const railed = (cy, rt, s, sg) => { const w = rt.view(s); if (w && w.side === sg && Math.abs(s - w.s) < 35) return false; let n = 0; for (let k = -2; k <= 2; k++) n += railAt(cy, rt, s + k * 6, sg) ? 1 : 0; return n >= 3 && !openAt(rt, s) && !rt.soft(s) && !streetOpen(rt, s, sg) && !rt.inTunnel(s, 4) && !rt.onBridge(s) && rt.village(s) < 0.05; };

export function* routeSteps(cy, rt, grp, k0, s0, s1) {
  const M = cy.mats, add = (g, m, shadow = true, order = 0) => { if (!g) return null; const o = new THREE.Mesh(g, m); o.receiveShadow = true; o.castShadow = shadow && cy.opt.shadows; o.matrixAutoUpdate = false; o.renderOrder = order; grp.add(o); return o; };
  const runs = (ok) => { const out = []; let st = -1; for (let r = 0; r <= CH; r++) { const o = ok(cy.sAt(k0 + r)); if (o && st < 0) st = r; if (st >= 0 && (!o || r === CH)) { if (r > st) out.push([st, r]); st = -1; } } return out; };
  add(cy._road(k0), M.road, false, 2); yield 'road';
  // ---- shoulders: gravel from the asphalt down into the ground
  {
    const pos = [], col = [], uv = [], idx = [], N = 4; let n = 0, last = false;
    for (const sg of [1, -1]) { last = false; for (let r = 0; r <= CH; r++) {
      const k = k0 + r, s = cy.sAt(k); if (rt.onBridge(s) || rt.inTunnel(s, -2) || rt.soft(s) || rt.depth(s) > 0.25 || besideAt(rt, s, sg) || rise(rt, s) > 0.15) { last = false; continue; }
      const L = cy.lyK(k), v = L.stone, e = sg < 0 && (L.lot > 0.05 || L.vr > 0.05) ? L.rR - 0.25 : sg > 0 && L.vl > 0.05 ? L.rL - 0.25 : L.eL, th = cy.th[k], nx = Math.cos(th), nz = -Math.sin(th);
      const ft = footed(rt, s, sg); let m = walled(rt, s, sg) ? 0.2 : ft !== undefined ? Math.max(0.2, Math.min(1, (ft + 0.6) / 4.2)) : 1; if (rt.others.length && v < 0.01 && m === 1) for (const o of [0.7, 1.6, 2.6, 3.6, 4.6]) if (covered(rt, cy.px[k] + nx * (e + o) * sg, cy.pz[k] + nz * (e + o) * sg, cy.y[k], -1, true, 3.4)) { m = Math.max(0.05, (o - 1) / 4.2); break; }      // no further than the edge of a road beside it
      for (const [d, h, c] of m === 0.2 && walled(rt, s, sg) ? [[e - 0.05, 0.02, 0.8], [e + 0.35, -0.02, 1], [e + 0.75, -0.02, 1], [e + 1.05, -0.05, 0.9]] : [[e - 0.05, 0.02, 0.8], [e + 0.6 * m + 3.2 * v, 0.0 - 0.06 * (1 - v), 1], [e + 1.7 * m + 4 * v, -0.2 + 0.1 * v, 1], [e + 4.2 * m + 4 * v, -1.5, 0.8]]) { pos.push(cy.px[k] + nx * d * sg, cy.y[k] + h, cy.pz[k] + nz * d * sg); col.push(0.42 * c, 0.385 * c, 0.32 * c); uv.push(d / 5, s / 5); }
      if (last && !cy.seam(k - 1)) for (let i = 0; i < N - 1; i++) { const a = (n - 1) * N + i, b = a + N; if (sg > 0) idx.push(a, b, a + 1, a + 1, b, b + 1); else idx.push(a, a + 1, b, a + 1, b + 1, b); }
      last = true; n++;
    } }
    if (idx.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); add(g, M.gravel, false, 2); }
  }
  yield 'shoulder';
  if (rt.city) yield* kerbs(cy, rt, k0, add); if (rt.upS) yield* retain(cy, rt, k0, add); if (rt.terr) yield* walls(cy, rt, k0, CH, add);
  const L = { steel: [], post: [], refl: [], concrete: [], white: [], yellow: [] }, wbeam = [[0.48, 0], [0.62, 0.06], [0.76, 0]];
  for (const sg of [1, -1]) {
    for (const [r0, r1] of runs((s) => railed(cy, rt, s, sg))) {
      cy._ribbon(k0, r0, r1, (k) => sg * cy.railK(k, sg), wbeam.map(([h, b]) => [h, -sg * b]), L.steel);
      for (let r = r0; r <= r1; r += 2) { const s = cy.sAt(k0 + r), d = sg * (cy.railK(k0 + r, sg) + 0.12); cy._box(L.post, s, d, 0.12, 1.0, 0.12, -0.2); if (r % 12 === 0) cy._box(L.refl, s, d, 0.1, 0.12, 0.06, 0.62); }
    }
    // elsewhere: reflector posts
    for (let r = 0; r < CH; r += 25) { const s = cy.sAt(k0 + r); if (railed(cy, rt, s, sg) || walled(rt, s, sg) || rt.depth(s) > 0.1 || rt.inTunnel(s, 3) || rt.onBridge(s) || rt.village(s) > 0.02 || rt.soft(s) || streetOpen(rt, s, sg) || besideAt(rt, s, sg)) continue; const d = sg * (cy.railK(k0 + r, sg) - 0.1); cy._box(L.post, s, d, 0.1, 1.2, 0.1, -0.2); cy._box(L.refl, s, d, 0.12, 0.13, 0.08, 0.78); }
    if (rt.seams?.length) for (let r = 0; r < CH; r += 3) { const s = cy.sAt(k0 + r); if (besideAt(rt, s, sg) !== 1) continue; const d = sg * (cy.railK(k0 + r, sg) - 0.2); cy._box(L.refl, s, d, 0.09, 0.8, 0.09, 0); cy._box(L.white, s, d, 0.1, 0.14, 0.1, 0.5); }      // that road is only to look at: a row of marker posts
    yield 'rail';
  }
  // ---- divided road and motorway: the concrete median
  // (in a town a kerb with a clipped hedge on it), open where a street or a place to turn round crosses it
  const mid = (s) => { const l = cy.lyK(Math.round(s / DS) + cy.k0); return l.mh > 0.55 && l.p < 0.25 && !l.gap ? (rt.soft(s) ? 2 : 1) : 0; }, hedge = [], tops = [];
  for (const [r0, r1] of runs((s) => mid(s) === 1)) cy._ribbon(k0, r0, r1, 0, [[0.03, -0.42], [0.28, -0.3], [0.82, -0.11], [0.82, 0.11], [0.28, 0.3], [0.03, 0.42]], L.concrete);
  for (const [r0, r1] of runs((s) => mid(s) === 2)) { cy._ribbon(k0, r0, r1, 0, [[0.02, -0.62], [0.17, -0.6], [0.17, 0.6], [0.02, 0.62]], L.concrete); cy._ribbon(k0, r0, r1, 0, [[0.16, -0.36], [0.62, -0.39], [0.86, -0.3], [0.9, 0], [0.86, 0.3], [0.62, 0.39], [0.16, 0.36]], hedge); }
  for (let r = 0; r < CH; r++) { const s = cy.sAt(k0 + r); for (const e of [-1, 1]) { const m = mid(s); if (!m || mid(s + e * DS) || cy.seam(k0 + r) || cy.seam(k0 + r - 1) || s < 4 || s > rt.len - 4) continue; tops.push([s + (e < 0 ? 0 : DS), e, m]); } }
  for (const [s, e, m] of tops) { cy._box(L.concrete, s + e * 0.3, 0, m === 2 ? 1.24 : 0.86, m === 2 ? 0.17 : 0.55, 0.7, 0); const l = cy.lyK(Math.round((s + e * 6) / DS) + cy.k0); if (l.gap) { cy._box(L.post, s, 0, 0.09, 2.5, 0.09, 0); keepRight(cy, grp, s, e); } }
  if (hedge.length) { const g = merge(hedge), p = g.attributes.position, n = p.count, col = new Float32Array(n * 3), uv = new Float32Array(n * 2); for (let i = 0; i < n; i++) { const k = 0.85 + 0.2 * Math.sin(p.getX(i) * 0.9 + p.getZ(i) * 0.7); col[i * 3] = 0.29 * k; col[i * 3 + 1] = 0.37 * k; col[i * 3 + 2] = 0.19 * k; uv[i * 2] = (p.getX(i) + p.getZ(i)) / 2.2; uv[i * 2 + 1] = p.getY(i) / 1.1; } g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); add(g, houseMats(cy).leaf, false); }
  add(cy._lot(k0), M.road, false, 2);
  // ---- bridges: a deck with parapets, on piers down to whatever is below
  for (const [r0, r1] of runs((s) => rt.onBridge(s))) {
    for (const sg of [1, -1]) for (const [a, b] of runs((s) => { const k = Math.round(s / DS); return k >= Math.round(cy.sAt(k0 + r0) / DS) && k <= Math.round(cy.sAt(k0 + r1) / DS) && !besideAt(rt, s, sg); })) cy._ribbon(k0, Math.max(a, r0), Math.min(b, r1), (k) => sg * cy.railK(k, sg), [[-1.5, sg * 0.75], [-1.5, sg * 0.3], [0.9, sg * 0.3], [0.9, 0], [0.2, -sg * 0.1], [0.0, -sg * 0.55]], L.concrete);      // (open where another road's deck lies right beside it)
    cy._ribbonVar(k0, r0, r1, (k) => [[-1.5, cy.railK(k, 1) + 0.75], [-1.5, -cy.railK(k, -1) - 0.75]], L.concrete);
    for (let r = r0; r < r1; r++) {
      const s = cy.sAt(k0 + r), b = rt.onBridge(s); if (!b || (Math.round((s - b[0]) / DS) % 14)) continue; const p = cy.at(s, 0), gy = Math.max(SEA - 8, rt.ground(p[0], p[2])), h = p[1] - 1.5 - gy; if (h < 0.7 || rt.crossings.some((c) => Math.abs(c.over - s) < 60) || rt.others.some((q) => q.meet.some((m) => m.how === 'under' && Math.abs(m.s - s) < (q.hw + 2.5) / m.sin))) continue;
      const w = cy.railK(k0 + r, 1); cy._box(L.concrete, s, 0, w * 1.3, h + 2, 1.5, -1.5 - h - 2); cy._box(L.concrete, s, 0, w * 2 + 0.6, 0.8, 2, -2.2);
    }
  }
  yield 'bridge';
  cy._marks(k0, L); yield 'marks'; yield* buildGore(cy, rt, s0, s1, L, add);
  add(merge(L.steel), M.rail); add(merge(L.post), M.post, false); add(merge(L.refl), M.refl, false); add(merge(L.concrete), M.concrete); add(merge(L.white), M.paintW, false, 1); add(merge(L.yellow), M.paintY, false, 1); yield 'merge';
  yield* tunnel(cy, rt, grp, k0, s0, s1, runs, add); if (rt.snk) yield* trench(cy, rt, k0, runs, add);
  signs(cy, rt, grp, k0, s0, s1, add); overs(rt).forEach((o, k) => { if (o[0] >= s0 && o[0] < s1) hang(cy, grp, rt, o, k); }); yield 'signs';
  powerLine(cy, rt, s0, s1, grp, add); radarIn(cy, rt, s0, s1, grp); yield 'poles';
  yield* buildSide(cy, rt, Math.round(s0 / 100), add);
  { const R = [], W = []; for (const c of closures(rt, s0, s1)) for (const sg of [1, -1]) for (let d = -c.w, i = 0; d < c.w; d += 1.5, i++) cy._box(i % 2 ? R : W, c.s + d + 0.7, sg * (cy.railS(c.s + d, sg) + 0.35), 0.5, 0.85, 1.42, 0); if (W.length) { add(merge(W), signMats(cy).white); add(merge(R), signMats(cy).red); } }
  for (const q of rt.stops) if (q.s >= s0 && q.s < s1) { if (q.kind === 'view') { yield* buildView(cy, grp, q, rt); continue; } if (q.kind === 'toll') buildPlaza(cy, grp, q.s); else if (q.kind === 'rest') { buildRest(cy, grp, q.s, q.name); totem(cy, grp, q.s - 82, q.name, looks(q.name, q.s)); { const L = looks(q.name, q.s), p = cy.at(q.s - 50, -(cy.layout(q.s).eR + 15.6)), o = new THREE.Group(); o.position.set(p[0], p[1], p[2]); o.rotation.y = p[3]; o.userData.c = [p[0], p[2]]; fascia(o, L, 6.5, 12, BAND[L.k] + 0.2, L.k === 1 ? 0.62 : 0.84, q.name); grp.add(o); } } else if (q.kind === 'fuel') filling(cy, grp, q); else gantry(cy, grp, q.s, SIGNS.hgsFree()); yield q.kind; }
  yield* buildScenic(cy, grp, k0, s0, s1, {}); yield 'village';
}

// ---------------------------------------------------------------- tunnels
function* tunnel(cy, rt, grp, k0, s0, s1, runs, add) {
  routeWarm(cy);
  const arch = (w, H = w > 7 ? 9.4 : 7.2) => { const P = [[-w, -0.4], [-w, 2.2]]; for (let i = 1; i < 12; i++) { const a = Math.PI * (1 - i / 12); P.push([Math.cos(a) * w, 2.2 + Math.sin(a) * (H - 2.2)]); } P.push([w, 2.2], [w, -0.4]); return P; };
  for (const [r0, r1] of runs((s) => rt.inTunnel(s))) {
    const low = rt.isUnder(rt.inTunnel(cy.sAt(k0 + ((r0 + r1) >> 1)))), box = (w) => [[-w, -0.4], [-w, 5.1], [-w, 5.1], [w, 5.1], [w, 5.1], [w, -0.4]], prof = low ? box : arch, pos = [], idx = [], N = prof(1).length, kerb = [], lamp = [];
    for (let r = r0; r <= r1; r++) { const k = k0 + r, th = cy.th[k], c = Math.cos(th), sn = Math.sin(th); for (const [d, h] of prof(cy.railK(k, 1) + 0.25)) pos.push(cy.px[k] + c * d, cy.y[k] + h, cy.pz[k] - sn * d); if (r > r0) for (let i = 0; i < N - 1; i++) { const a = (r - r0 - 1) * N + i, b = a + N; idx.push(a, b, a + 1, a + 1, b, b + 1); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); add(g, liner);
    for (const sg of [1, -1]) { cy._ribbon(k0, r0, r1, (k) => sg * (cy.railK(k, 1) + 0.25), [[-0.05, -sg * 1.3], [0.24, -sg * 1.25], [0.24, 0]], kerb); for (let r = r0; r < r1; r++) if ((k0 + r) % 6 === 0) cy._box(lamp, cy.sAt(k0 + r), sg * (cy.railK(k0 + r, 1) * 0.62), 0.35, 0.09, 1.7, low ? 4.95 : cy.railK(k0 + r, 1) > 7 ? 7.6 : 5.85); }
    add(merge(kerb), cy.mats.concrete, false); add(merge(lamp), amber, false); yield 'tunnel';
  }
  // portals: a stone-coloured face with the arch cut out, and wing walls holding back the cut
  for (const t of rt.tunnels) for (const [s, dir] of [[t[0], 1], [t[1], -1]]) {
    if (s < s0 || s >= s1) continue; if (rt.isUnder(t)) {      // an underpass: the edge of the street above, with a striped beam and the height that fits
      const L = { c: [], y: [], k: [] }, w = cy.railS(s, 1) + 0.6, dp = rt.depth(s); cy._box(L.c, s + dir * 0.4, 0, 2 * w, dp + 0.95 - 5.1, 0.8, 5.1); for (let i = 0, d = -w + 0.5; d < w; d += 1, i++) cy._box(i % 2 ? L.y : L.k, s - dir * 0.04, d, 1, 0.42, 0.08, 5.14);
      add(merge(L.c), cy.mats.concrete); add(merge(L.y), cy.mats.paintY, false); add(merge(L.k), cy.mats.post, false); yield 'portal'; continue; } const w = cy.railS(s, 1) + 0.25, W = w + 7, H = w > 7 ? 14.4 : 12, sh = new THREE.Shape(); sh.moveTo(-W, -3); sh.lineTo(-W, 8); sh.lineTo(-w - 1.5, H); sh.lineTo(w + 1.5, H); sh.lineTo(W, 8); sh.lineTo(W, -3); sh.lineTo(-W, -3);
    const h = new THREE.Path(); arch(w).forEach(([x, y], i) => (i ? h.lineTo(x, y) : h.moveTo(x, y))); h.lineTo(-w, -0.4); sh.holes.push(h);
    const g = new THREE.ExtrudeGeometry(sh, { depth: 1.6, bevelEnabled: false }); g.translate(0, 0, -1.2 - (dir < 0 ? -0.8 : 0)); const p = cy.at(s, 0); g.rotateY(p[3]); g.translate(p[0], p[1], p[2]); g.deleteAttribute('uv'); add(g, cy.mats.concrete);
    const wing = []; for (const sg of [1, -1]) for (let i = 0; i < 5; i++) { const o = s - dir * (1.5 + i * 2.6); cy._box(wing, o, sg * (w + 0.75), 0.7, 7.2 - i * 1.45, 2.7, -0.6); } add(merge(wing), cy.mats.concrete); yield 'portal';
  }
}

// the blue disc on the nose of a median: pass on the right
function keepRight(cy, grp, s, e) {
  const t = canvasTex('sagdan', 128, 128, (g, w) => { g.clearRect(0, 0, w, w); g.fillStyle = '#fff'; g.beginPath(); g.arc(64, 64, 62, 0, 7); g.fill(); g.fillStyle = '#1a55a8'; g.beginPath(); g.arc(64, 64, 57, 0, 7); g.fill(); g.strokeStyle = g.fillStyle = '#fff'; g.lineWidth = 13; g.beginPath(); g.moveTo(38, 36); g.lineTo(78, 78); g.stroke(); g.beginPath(); g.moveTo(94, 94); g.lineTo(88, 56); g.lineTo(56, 88); g.fill(); }), p = cy.at(s, 0), m = new THREE.Mesh(new THREE.CircleGeometry(0.36, 20), signMat(t)); m.position.set(p[0] + Math.sin(p[3]) * e * 0.07, p[1] + 2.2, p[2] + Math.cos(p[3]) * e * 0.07); m.rotation.y = p[3] + (e > 0 ? 0 : Math.PI); m.userData.c = [p[0], p[2]]; grp.add(m);
}

// The open part of an underpass: retaining walls with a parapet on them, and round it the pavement of the town above, out to where the ground begins
function* trench(cy, rt, k0, runs, add) {
  const near = (s) => { if (rt.depth(s) < 0.25) return 0; const t = rt.inTunnel(s); return !t ? 1 : rt.isUnder(t) && Math.min(s - t[0], t[1] - s) < 14 ? 2 : 0; }, W = [], tile = [], B = { p: [], u: [], i: [] }; let n = 0, last = [false, false, false];
  for (const [r0, r1] of runs((s) => near(s) === 1)) for (const sg of [1, -1]) {
    const w = (k) => cy.railK(k, sg) + 0.1, dp = (k) => rt.depth(cy.sAt(k)); cy._ribbonVar(k0, r0, r1, (k) => { const h = dp(k); const e = sg > 0 ? cy.lyK(k).eL : cy.lyK(k).eR; return [[0.0, sg * (e - 0.08)], [0.16, sg * (e + 0.05)], [0.18, sg * w(k)], [h + 0.9, sg * w(k)], [h + 0.9, sg * (w(k) + 0.32)], [h - 0.4, sg * (w(k) + 0.32)]]; }, W);
    cy._ribbonVar(k0, r0, r1, (k) => { const h = dp(k); return [[Math.min(1.1, h * 0.5), sg * (w(k) - 0.03)], [Math.min(1.9, h * 0.7), sg * (w(k) - 0.03)]]; }, tile);
  }
  yield 'trench';
  for (let r = 0; r <= CH; r++) {
    const k = k0 + r, s = cy.sAt(k), m = near(s), th = cy.th[k], c = Math.cos(th), sn = Math.sin(th), dp = rt.depth(s), y = cy.y[k] + dp;
    [1, -1, 0].forEach((sg, q) => {
      const go = sg ? m > 0 : m === 2; if (!go) { last[q] = false; return; } const w = cy.railK(k, sg || 1) + 0.42; let a = 3.2; if (sg) for (const o of [0.4, 1.2, 2, 2.8, 3.6]) { const q = [cy.px[k] + c * (w + o) * sg, cy.pz[k] - sn * (w + o) * sg]; if (covered(rt, q[0], q[1], y, -1, true, 3)) { a = Math.max(0.05, o - 1); break; } } const P = sg ? [w, w + a, w + (a < 3.2 ? a + 0.5 : 12)].map((d) => d * sg) : [-w, 0, w], v = P.map((d, i) => { const x = cy.px[k] + c * d, z = cy.pz[k] - sn * d, far = sg && i === 2; return [x, far ? (a < 3.2 ? y - 0.5 : rt.ground(x, z, 4) - 0.1) : y + 0.03, z, d]; });      // the paved strip along the parapet, as far as the next street
      for (const [x, h, z, d] of v) { B.p.push(x, h, z); B.u.push(d / 5, s / 5); }
      if (last[q] && r) { const a = last[q] - 1; for (let i = 0; i < 2; i++) { const [e, f, g, h] = [a + i, a + i + 1, n + i, n + i + 1]; if (sg === 1 || !sg) B.i.push(e, g, f, f, g, h); else B.i.push(e, f, g, f, h, g); } } last[q] = n + 1; n += 3;
    });
    if (r % 16 === 15) yield 'trench';
  }
  add(merge(W), cy.mats.concrete); add(merge(tile), signMats(cy).green, false); if (B.i.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(B.p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(B.u, 2)); g.setIndex(B.i); g.computeVertexNormals(); add(g, urbanMats(cy).pave, false, 1); } yield 'trench';
}

// ---------------------------------------------------------------- filling stations
// the tall sign at the way in, readable from far off
function totem(cy, grp, s, name, L = looks(name, s)) {
  const o = new THREE.Group(), p = cy.at(s, -(cy.layout(s).eR + 2.6)), k = new Kit(cy, o), D = [0.13, 0.135, 0.14]; o.position.set(p[0], p[1], p[2]); o.rotation.y = p[3] + Math.PI;
  if (L.k === 1) { k.box(D, 0.5, 9.2, 0.36, -1.5, 4.6, 0); k.box(L.ca, 0.16, 9.3, 0.4, -1.8, 4.65, 0); } else for (const x of [-0.85, 0.85]) k.box(D, 0.3, 9, 0.3, x, 4.5, 0); k.box(D, 2.62, 5.3, 0.32, 0, 6.6, 0); if (L.k !== 1) k.box(L.cb, 2.7, 0.16, 0.42, 0, 9.3, 0); k.box([0.5, 0.49, 0.47], 2.9, 0.3, 1.1, 0, 0.12, 0); k.done();
  const ls = (name || 'FUEL').split(/\s+/).reduce((a, x) => { if (a.length && (a[a.length - 1] + ' ' + x).length < 12) a[a.length - 1] += ' ' + x; else a.push(x); return a; }, []).slice(0, 3).map(up), t = totemTex(L, name, fitText, ls);
  for (const r of [0, Math.PI]) { const f = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 5), signMat(t)); f.position.set(0, 6.6, r ? -0.17 : 0.17); f.rotation.y = r; o.add(f); } o.userData.c = [p[0], p[2]]; grp.add(o); (grp.userData.statics ||= []).push({ x: p[0], z: p[2], r: 1, name: 'Sign' });
}
// the station's name round the roof over the pumps: on the side to the road and on both ends, where one drives up. hx, hz: half its size, y: middle of the band
export function fascia(o, L, hx, hz, y, h, name) {
  if (!name) return; const m = signMat(bandTex(L, name, fitText));
  for (const [w, x, z, r] of [[Math.min(hz * 1.7, h * 10.6), hx + 0.16, 0, Math.PI / 2], [Math.min(hx * 1.9, h * 10.6), 0, hz + 0.16, 0], [Math.min(hx * 1.9, h * 10.6), 0, -hz - 0.16, Math.PI]]) { const f = new THREE.Mesh(new THREE.PlaneGeometry(w, w / 10.67), m); f.position.set(x, y, z); f.rotation.y = r; o.add(f); }
}
const BAND = [5.22, 5.41, 5.82];      // where that band lies on the three shapes of roof
function filling(cy, grp, q) {
  const S = grp.userData.statics || (grp.userData.statics = []), s = q.s, l = cy.layout(s), din = -(l.eR + 0.6), sm = q.small, dF = din - (sm ? 7.4 : 9), dM = -(l.rR - (sm ? 3.6 : 4.2)), sS = s + (sm ? 21 : 2), L = looks(q.name, s);
  const at = (s1, d) => { const o = new THREE.Group(), p = cy.at(s1, d); o.position.set(p[0], p[1], p[2]); o.rotation.y = p[3]; o.userData.c = [p[0], p[2]]; grp.add(o); return o; }, stop = (s1, d, r, name) => { const p = cy.at(s1, d); S.push({ x: p[0], z: p[2], r, name }); };
  const o = at(s, dF); canopy(cy, o, L, 5.5, 9.5, [0], [-4, 0, 4]); fascia(o, L, 5.5, 9.5, BAND[L.k], L.k === 1 ? 0.62 : 0.84, q.name);
  for (const z of [-7, -5.5, -4, -2, 0, 2, 4, 5.5, 7]) stop(s + z, dF, 0.7, 'Pump');
  shop(cy, at(sS, dM), L, 6, 15, 3.8, ['SHOP  ·  COFFEE  ·  WC', 'SHOP  ·  CAFE', 'SHOP  ·  CAR WASH'][L.h % 3]);
  for (let z = -7; z <= 7; z += 1.6) stop(sS + z, dM + 2.6, 0.9, 'Shop');
  const X = []; for (const z of sm ? [-20] : [-26, 27]) { X.push(['agac', dM + 1 - dF, z], ['lamba', din - 3.5 - dF, z * 0.8]); stop(s + z, dM + 1, 0.4, 'Tree'); } if (!sm) { X.push(['hava', dM + 1.6 - dF, 13.5], ['saksi', dM + 2 - dF, -14]); stop(s + 13.5, dM + 1.6, 0.6, 'Air'); stop(s - 14, dM + 2, 1, 'Planter'); }
  extras(cy, at(s, dF), L, X); totem(cy, grp, s - (sm ? 27 : 38), q.name, L);
}

// ---------------------------------------------------------------- signs
function plan(cy, rt) {
  if (rt._signs) return rt._signs; const out = [], P = rt.places, L = rt.len, free = (s) => !rt.inTunnel(s, 25) && !rt.onBridge(s) && rt.village(s) < 0.02, spot = (s, d) => { for (let i = 0; i < 12; i++) { const q = s + i * d; if (free(q)) return q; } return null; };
  const put = (s, f, d = -12) => { const q = spot(s, d); if (q !== null && q > 30 && q < L - 30 && !out.some((o) => Math.abs(o[0] - q) < 22)) out.push([q, () => f(q)]); };
  // where to stop, announced the way the road does it; motorway signs are green
  const mot = (s) => rt.lay(rt.motw, s) > 0.5, early = (s, f) => { if (s > 30) put(s, f, -14); };
  for (const q of rt.stops) {
    const g = mot(q.s), name = q.name && q.name.length > 2 ? q.name : g ? 'Rest Area' : 'Services';
    if (q.kind === 'toll') { for (const [d, t] of [[2000, '2 km'], [1000, '1 km'], [500, '500 m']]) early(q.s - d, (s) => roadSign(cy, _g, s, SIGNS.toll(t), 3.6, 1.8)); early(q.s - 215, (s) => gantry(cy, _g, s, SIGNS.tollGantry())); }
    if (q.kind === 'rest') { for (const [d, t] of [[2000, '2 km'], [1000, '1 km'], [400, '400 m']]) early(q.s - d, (s) => roadSign(cy, _g, s, SIGNS.named(name, t, g), 3.4, 1.86)); early(q.s - 196, (s) => roadSign(cy, _g, s, SIGNS.restIn(g), 2.4, 1.5)); }
    if (q.kind === 'view') viewSigns(cy, () => _g, early, q);
    if (q.kind === 'fuel') early(q.s - 420, (s) => roadSign(cy, _g, s, SIGNS.fuel('400 m'), 1.5, 1.23));
  }
  { let on = false; for (let s = 60; s < L - 60; s += 40) { const m = mot(s); if (m === on) continue; on = m; if (m) { put(s + 90, (q) => roadSign(cy, _g, q, SIGNS.motorway(), 2.2, 2.2), 14); } else { put(s, (q) => roadSign(cy, _g, q, SIGNS.motorwayEnd(''), 2.6, 2.1), 14); } } }
  for (const p of P) { if (mot(p.s) && p.kind !== 'city' && p.kind !== 'town') continue; const v = rt.villages.find((e) => e.name === p.name && Math.abs((e.s0 + e.s1) / 2 - p.s) < 900), a = v ? v.s0 - 14 : p.s - 160; p.kind === 'hamlet' && P.some((q) => q !== p && Math.abs(q.s - p.s) < 1800) || put(a, (s) => roadSign(cy, _g, s, SIGN.place(p.name), 2.9, 1.13)); }
  // the speed limits, as that country writes them; on a motorway and wherever a new limit begins also on the other side
  if (rt.lim) for (const [s0, v, fresh] of rt.lim.signs) { let s = null; for (let i = 0; i < 14 && s === null; i++) { const q = s0 + i * 12; if (!rt.inTunnel(q, 8) && !rt.onBridge(q) && rt.lim.at(q) === v && !out.some((o) => Math.abs(o[0] - q) < 9)) s = q; } if (s === null || s > L - 60) continue;
    const cc = rt.lim.cc(s), mph = MPH.has(cc), st = v === Infinity ? '' : cc === 'US' || cc === 'PR' ? 'us' : cc === 'CA' ? 'ca' : rt.lim.plain(rt, s, v) ? 'gb' : 'SE FI IS'.includes(cc) && cc ? 'y' : '', two = (mot(s) || fresh || v === Infinity) && rt.lay(rt.divd, s) + rt.lay(rt.motw, s) > 0.5 && !st.startsWith('u') && st !== 'ca'; out.push([s, () => { speedSign(cy, _g, s, shown(v, mph), st); if (two && cy.layout(s).mh > 1) speedSign(cy, _g, s, shown(v, mph), st, 1); }]); }
  const big = P.filter((p) => p.kind === 'city' || p.kind === 'town' || p.kind === 'village');
  for (let s = 420; s < L - 1500; s += 7000) put(s, (q) => { const near = big.find((p) => p.s > q + 1200 && p.name !== rt.to.name), R = []; if (near && near.s < L - 2000) R.push([near.name, Math.max(1, Math.round((near.s - q) / 1000))]); R.push([rt.to.name, Math.max(1, Math.round((L - q) / 1000))]); roadSign(cy, _g, q, SIGN.dist(R, mot(q)), 3.6, 3.6 * (130 * R.length + 40) / 768); });
  // tight bends: red and white markers along the outside
  out.chev = []; for (let s = 40; s < L - 40; s += 2) { const k = rt.curvature(s); if (Math.abs(k) < 1 / 62) continue; const l = out.chev[out.chev.length - 1]; if (l && s - l[0] < 13) continue; if (rt.village(s) > 0.02 || rt.inTunnel(s, 6) || rt.onBridge(s) || besideAt(rt, s, k > 0 ? -1 : 1)) continue; out.chev.push([s, k > 0 ? -1 : 1]); }
  return (rt._signs = out);
}
let _g = null;
function signs(cy, rt, grp, k0, s0, s1, add) {
  const S = plan(cy, rt); _g = grp; for (const [s, f] of S) if (s >= s0 && s < s1) f();
  const face = [], post = [];
  for (const [s, sg] of S.chev) if (s >= s0 && s < s1) for (const dir of [1, -1]) {      // one for each direction of travel, back to back
    const D = sg * (cy.railS(s, sg) + (railed(cy, rt, s, sg) ? 0.55 : -0.1)), p = cy.at(s, D), g = new THREE.PlaneGeometry(0.75, 0.75); if (sg * dir < 0) { g.scale(-1, 1, 1); g.index.array.reverse(); }
    // facing the driver; the arrow points into the bend
    g.rotateY(p[3] + (dir > 0 ? Math.PI : 0) + (dir > 0 ? -1 : 1) * sg * -0.35); g.translate(p[0] - Math.sin(p[3]) * dir * 0.05, p[1] + 1.15, p[2] - Math.cos(p[3]) * dir * 0.05); face.push(g); if (dir > 0) cy._box(post, s, D, 0.08, 1.9, 0.08, -0.4);
  }
  if (face.length) { add(merge(face), chevMat(), false); add(merge(post), cy.mats.post, false); }
  // the ends of the road
  const L = rt.len; if (L - 10 >= s0 && L - 10 < s1) gantry(cy, grp, L - 10, SIGN.end(rt.to.name));
  for (const e of [-41, L + 161]) if (e >= s0 && e < s1) { const B = new Bucket(), w = cy.railS(e, 1), o = new THREE.Group(), p = cy.at(e, 0), m = signMats(cy); o.position.set(p[0], p[1], p[2]); o.rotation.y = p[3]; for (let x = -w; x < w; x += 2.05) B.box(cy.mats.concrete, 2, 0.9, 0.5, x + 1, 0.45, 0); for (const x of [-w * 0.6, 0, w * 0.6]) B.box(m.steel, 0.09, 1.7, 0.09, x, 0.85, 0.3); B.flush(o); for (const x of [-w * 0.6, 0, w * 0.6]) for (const r of [0, Math.PI]) { const q = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.8), chevMat()); q.position.set(x, 1.6, r ? 0.24 : 0.36); q.rotation.y = r; o.add(q); } o.userData.c = [p[0], p[2]]; grp.add(o); }
  void hash; void signMat;
}

// ---------------------------------------------------------------- in town: a pavement along the road, broken where streets join, with lamps
// his road climbs to a bridge in a town: walls with a parapet on both sides instead of banks of earth, one across where the bridge begins
function* retain(cy, rt, k0, add) {
  const p = [], uv = [], ix = []; let n = 0; const quad = (a, b, c, d) => { for (const v of [a, b, c, d]) { p.push(...v); uv.push((v[0] + v[2]) / 5, v[1] / 5); } ix.push(n, n + 1, n + 2, n, n + 2, n + 3, n, n + 2, n + 1, n, n + 3, n + 2); n += 4; };
  for (const sg of [1, -1]) { let a = null; for (let r = 0; r <= CH; r++) {
    const s = cy.sAt(k0 + r); if (rise(rt, s) < 0.15 || rt.onBridge(s) || besideAt(rt, s, sg)) { a = null; continue; } const l = cy.lyK(k0 + r), e = sg > 0 ? l.eL : l.eR, pg = partedAt(rt, s, sg), by = pg && pg[0] < 3 && pg[1] > 0.12 ? pg[0] : 0, soft = rt.soft(s) && !by, d = by ? e + Math.max(0.2, Math.min(WALK, by - 0.35)) : soft ? e + WALK : cy.railK(k0 + r, sg), q = cy.at(s, sg * (d + 0.55)).slice(), H = q[1] - rt.ground(q[0], q[2], 4); if (H < (by ? 0.14 : 0.35)) { a = null; continue; } const on = !by && covered(rt, q[0], q[2], q[1], -1, true, 1.1, 1.3);      // (no parapet across the mouth of another road, but the wall below goes on)
    const top = on ? -0.05 : H > 0.9 ? 0.95 : 0.28, at = (o, h) => { const v = cy.at(s, sg * o); return [v[0], v[1] + h, v[2]]; }, b = [at(soft || on ? d : e - 0.05, on ? -0.05 : 0.02), at(d, on ? -0.05 : 0.04), at(d, top), at(d + 0.25, top), at(d + 0.25, -H - 0.8)]; if (a && !cy.seam(k0 + r - 1)) for (let i = 0; i < 4; i++) quad(a[i], b[i], b[i + 1], a[i + 1]); a = b; if (r % 16 === 15) yield 'wall';
  } }
  for (const [a, b] of rt.bridges) for (const s of [a, b]) if (s >= cy.sAt(k0) && s < cy.sAt(k0 + CH) && rise(rt, s + (s === a ? -12 : 12)) > 0.5) { const t = s + (s === a ? -3.5 : 3.5), w = rt.asph(t) + 1.4, c = cy.at(t, 0).slice(), H = c[1] - rt.ground(c[0], c[2], 4) + 0.8, f = (d, h) => { const v = cy.at(t, d); return [v[0], v[1] + h, v[2]]; }; if (H > 1.4) quad(f(-w, -0.15), f(w, -0.15), f(w, -H), f(-w, -H)); }
  if (n) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); const m = g.toNonIndexed(); m.computeVertexNormals(); add(m, cy.mats.concrete); } yield 'wall';
}
function* kerbs(cy, rt, k0, add) {
  const B = { p: [], u: [], i: [] }, L = { post: [], head: [], pool: [] }; let n = 0;
  for (const sg of [1, -1]) for (let r = 0; r < CH; r++) {
    const s = cy.sAt(k0 + r), l0 = cy.lyK(k0 + r), l1 = cy.lyK(k0 + r + 1); if (!rt.soft(s) || !rt.soft(s + DS) || l0.lot > 0.05 || l0.vr > 0.05 || l0.vl > 0.05) continue; const e = sg > 0 ? l0.eL : l0.eR, f = sg > 0 ? l1.eL : l1.eR, p = cy.at(s + 1, sg * (e + 0.35)), q = cy.at(s + 1, sg * (e + WALK - 0.2)); if (covered(rt, p[0], p[2], p[1], -1, true) || covered(rt, q[0], q[2], q[1], -1, true)) continue;
    for (const P of [[[-0.04, 0.02], [0.02, 0.15]], [[0.02, 0.15], [WALK, 0.13]], [[WALK, 0.13], [WALK + 0.15, -0.8]]]) {
      for (const [k, w] of [[k0 + r, e], [k0 + r + 1, f]]) { const th = cy.th[k], nx = Math.cos(th) * sg, nz = -Math.sin(th) * sg; for (const [d, h] of P) { B.p.push(cy.px[k] + nx * (w + d), cy.y[k] + h, cy.pz[k] + nz * (w + d)); B.u.push((w + d) / 5, cy.sAt(k) / 5); } }
      if (sg > 0) B.i.push(n, n + 2, n + 1, n + 1, n + 2, n + 3); else B.i.push(n, n + 1, n + 2, n + 1, n + 3, n + 2); n += 4;
    }
    if (Math.floor(s / 32) !== Math.floor((s + DS) / 32) && (Math.floor(s / 32) % 2 ? 1 : -1) === sg) { cy._box(L.post, s, sg * (e + 0.55), 0.14, 7.4, 0.14, -0.2); cy._box(L.post, s, sg * (e - 0.35), 1.9, 0.1, 0.1, 7.1); cy._box(L.head, s, sg * (e - 1.3), 0.7, 0.12, 0.3, 7.0); L.pool.push(cy.pool(s, sg * (e - 1.6), 12)); }
    if (r % 12 === 11) yield 'kerb';
  }
  if (n) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(B.p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(B.u, 2)); g.setIndex(B.i); g.computeVertexNormals(); add(g, urbanMats(cy).pave, false, 2); }
  add(merge(L.post), cy.mats.post, false); add(merge(L.head), cy.mats.lampHead, false); if (L.pool.length) add(merge(L.pool), cy.mats.pool, false); yield 'kerb';
}
