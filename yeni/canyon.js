// Canyon Drift: an endless two-lanes-each-way mountain road, generated as you drive.
// The centre line comes from deterministic noise (same road every time), built in 100 m pieces ahead of the car and
// thrown away behind it. Rock face on the left, guard rail and a drop to the river on the right, light traffic both ways.
import * as THREE from 'three';
import { STYLES } from './towns.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { knockable, slide } from './vehicles.js';
import { signsIn, buildPlaza, buildRest, warm as warmHighway } from './highway.js';
import { buildTown, warm as warmUrban } from './urban.js';
import { detail, asphaltTex, crackTex, SHADOW_ONLY } from './look.js';
import { eifel, Flora, floraMat, floraFar, ID } from './flora.js';
import { groundMaterial, poured, roadSurface, wornPaint } from './ground.js';
import { facade } from './facade.js';
import { Stub, STUB_LEN, Interchange, warm as warmJunction } from './junction.js';
import { warm as warmScenic, SEA, scenicWork, buildScenic, Backdrop, Sea, grit, smooth } from './scenic.js';
import { RouteLand, landMat, STEP } from './route.js';
import { besideAt, covered, deckOpen, rise, SideTraffic, streetOpen } from './sideroads.js';
import { hug, overlaid, partedAt, peelAt } from './peel.js';
import { StreetCars, Walkers, WALK } from './city.js';
import { GuideSigns } from './guidesigns.js';
import { RoamLights } from './roamsignals.js';
import { Flow } from './roamtraffic.js';
import { Row } from './roadtraffic.js';
import { Lights } from './crossings.js';
import { smallMap } from './routemap.js';
import { routeSteps, routeWarm } from './routeside.js';
import { LAP } from './ring.js';
import { ringSteps, warmRing } from './ringroad.js';
import { RingLand } from './ringland.js';
const FAR = 4e6;                  // where the road lies that free roam has not (roam.js)
import { sheepHerd, Crowd, fieldRects, inFields, farmland, warm as warmLife } from './life.js';

const DS = 2;                    // metres between centre-line samples
const CH = 50;                   // samples per chunk (100 m)
export const CAN_HALF = 7.0;     // carriageway half width (2 x 3.5 m lanes each way)
const EDGE = 7.9;                // asphalt incl. shoulder
const RAIL = 8.5;                // guard rail / rock foot: the car's wall
const LANES = [-1.75, -5.25, 1.75, 5.25];   // negative = right of the centre line = direction of increasing s

// ---------------------------------------------------------------- deterministic noise
const hash = (i) => { let x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
function vnoise(t) {
  const i = Math.floor(t), f = t - i, u = f * f * (3 - 2 * f);
  return (hash(i) * 2 - 1) * (1 - u) + (hash(i + 1) * 2 - 1) * u;
}
// heading is a bounded function of distance (|heading| < 83 deg), so the road always makes progress and can never
// loop back over itself; corners come from how fast it changes (tightest ~45 m radius)
// A road made from map data (route.js) takes the place of the endless one: every rule below asks it first.
let RT = null;
let SOFF = 0;                      // random per session: a different stretch of road every time
// motorways, toll plazas and rest areas want sweeping, flat road: the tight high-frequency bends fade out there
function heading(s, ob, oc) { if (RT) return RT.heading(s); const q = s + SOFF, st = straightW(s); return 0.98 * vnoise(q / 165 + 3.7) * (1 - 0.75 * st[1]) + 0.46 * vnoise(q / 58 + 11.3) * (1 - st[0]) + forkOff(s, ob, oc); }
export { heading as headingAt };
export const elevAt = (s) => elev(s);
// ---------------------------------------------------------------- forks (yol ayrımı)
// Every FORKL metres there may be a Y junction on an open plain: the road splits into two full roads that bend
// apart by FTH each. The world is generated along the branch the driver is on ('choice'); the other branch is
// drawn for a few hundred metres (junction.js). Driving into it makes it the main road and the world follows it.
export const FORKL = 5200, FTH = 0.4, FRL = 170;
const FCH = new Map();             // fork block -> chosen side (+1 the road bends left, -1 right)
let FCACHE = new Map(), SCACHE = new Map();
export function forkChoice(b) { return FCH.has(b) ? FCH.get(b) : hash(b * 3.31 + ZSEED * 0.7 + 4) < 0.5 ? 1 : -1; }
export function setForkChoice(b, c) { FCH.set(b, c); }
function baseOpen(s) {            // no motorway, rest area or divided road nearby (s-only rules; the zone is forced to plain)
  const m = motorNear(s); if (m && s > m[0] - 1150 && s < m[1] + 450) return false;
  if (scenicNear(s, 230)) return false;
  return true;
}
export function forkS(b) {        // where fork b splits (null: no fork in this block); with its gore nose distance
  if (RT) return null;
  if (b < 1) return null;
  if (FCACHE.has(b)) return FCACHE.get(b);
  let v = null;
  if (hash(b * 4.71 + ZSEED * 0.13 + 9) < 0.85) {
    for (let t = 0; t < 14 && v === null; t++) {
      const sF = b * FORKL + 700 + hash(b * 2.9 + ZSEED + t * 7.7) * (FORKL - 1400);
      let ok = true; for (let q = sF - 700; q <= sF + 1000 && ok; q += 50) ok = baseOpen(q);
      if (ok) {
        // gore nose: where the two road edges have moved apart (both branches bend away from the shared line)
        let lat = 0, x = 0; while (x < 600 && 2 * lat < 2 * EDGE + 1.6) { x += 2; lat += Math.sin(FTH * ss(0, FRL, x)) * 2; }
        v = { sF, gore: x };
      }
    }
  }
  if (v) { const p = forkS(b - 1); if (p && v.sF - p.sF < 3500) v = null; }
  FCACHE.set(b, v);
  return v;
}
function forkOff(s, ob, oc) {
  let tot = 0;
  for (let b = 1, bM = Math.floor(s / FORKL); b <= bM; b++) {
    const f = forkS(b); if (!f || s <= f.sF) continue;
    tot += (b === ob ? oc : forkChoice(b)) * FTH * ss(f.sF, f.sF + FRL, s);
  }
  return tot;
}
// where each branch of fork b leads (for the signs and the message when you take one)
const CITIES = ['Bursa', 'Ankara', 'İzmir', 'Konya', 'Eskişehir', 'Antalya', 'Sakarya', 'Bolu', 'Kütahya', 'Afyon', 'Isparta', 'Denizli', 'Manisa', 'Balıkesir', 'Çanakkale', 'Kayseri', 'Sivas', 'Samsun', 'Trabzon', 'Erzurum', 'Adana', 'Mersin', 'Muğla', 'Aydın', 'Uşak', 'Bilecik', 'Düzce', 'Zonguldak', 'Kastamonu', 'Çorum', 'Yozgat', 'Niğde', 'Aksaray', 'Karaman', 'Burdur', 'Edirne'];
export function forkNames(b) {
  const i = Math.floor(hash(b * 6.13 + ZSEED * 0.21 + 3) * CITIES.length), j = (i + 1 + Math.floor(hash(b * 2.37 + ZSEED) * (CITIES.length - 1))) % CITIES.length;
  return { left: CITIES[i], right: CITIES[j], kmL: 20 + Math.floor(hash(b * 1.7 + 2) * 180), kmR: 20 + Math.floor(hash(b * 8.3 + 5) * 180) };
}
// a cloverleaf interchange on most motorways, well clear of the toll plaza and the end
export function ixS(b) { const m = motorway(b); if (!m || hash(b * 5.53 + ZSEED * 0.4 + 1) > 0.8) return null; const [sT, sE] = m; if (sE - sT < 2200) return null; return sT + 1000 + hash(b * 9.1 + ZSEED) * (sE - sT - 2000); }
export function ixNear(s) { const b = Math.floor(s / OB); for (const bb of [b - 1, b, b + 1]) { const x = ixS(bb); if (x !== null && Math.abs(s - x) < 1500) return x; } return null; }
export function forkNear(s) { const b = Math.floor(s / FORKL), f = forkS(b); return f ? { b, ...f } : null; }
const curvature = (s) => RT ? RT.curvature(s) : (heading(s + 1) - heading(s - 1)) / 2;
const elev = (s) => {
  if (RT) return RT.elev(s);
  const q = s + SOFF, st = straightW(s), y = 16 * vnoise(q / 420 + 5.1) * (1 - 0.6 * st[1]) + 4.5 * vnoise(q / 140 + 9.4) * (1 - st[0]);
  // the coast road runs a steady 10-16 m above the sea (which is at one fixed height)
  const g = scenicNear(s, 520); if (!g) return y;
  const w = ss(g.s0 - 520, g.s0, s) * (1 - ss(g.s1, g.s1 + 520, s));
  return y * (1 - w) + w * (1.5 + 2.6 * vnoise(q / 210 + 2.2));
};

// ---------------------------------------------------------------- scenic two-lane stretches
// Now and then the road narrows to one lane each way for a few kilometres of scenery: a coast road between the
// mountain and the sea, and a village of stone cottages (some of them under snow). Every OB block opens with both,
// in alternating order; about half of the blocks have another one after the motorway.
export const SEAM = 100;                    // half length of the blend between the two parts of a stretch
function scenicGroup(b, i) {                // {s0, s1, segs: [{kind, s0, s1, snow, id}]} or null
  const h = (k) => hash(b * 6.71 + i * 3.3 + k * 1.93 + ZSEED * 0.29), id = b * 2 + i;
  // which kind of village (towns.js): the four take turns, starting anywhere, so two in a row never look alike
  const style = (n) => (((b * 3 + n + Math.floor(ZSEED)) % 4) + 4) % 4;
  const cL = 1500 + h(1) * 400, vL = 720 + h(2) * 160;
  let a = b * OB + 650 + h(3) * 250, parts = ['stone', 'coast', 'stone'];
  if (i === 1) {
    if (h(5) > 0.75) return null;
    const m = motorway(b); a = (m ? m[1] : b * OB + 11500) + 1400 + h(6) * 200; parts = h(7) < 0.7 ? ['stone'] : ['coast'];
  }
  const segs = []; let q = a;
  let n = i ? 2 : 0;
  for (const k of parts) { const L = k === 'coast' ? (i ? 1500 : cL) : vL; const st = k === 'stone' ? style(n++) : 0;
    segs.push({ kind: k, s0: q, s1: q + L, style: st, snow: k === 'stone' && st !== 3 && h(4 + n * 5.3) < 0.42, id: id + n * 0.31 }); q += L; }
  return { s0: a, s1: q, segs, id };
}
export function scenicNear(s, pad = 0) {    // the group whose range (widened by pad) holds s, or null
  if (RT) { const v = RT.villageNear(s, pad); return v ? (v.group ??= { s0: v.s0, s1: v.s1, segs: [v], id: v.id }) : null; }
  const b = Math.floor(s / OB);
  for (const bb of [b - 1, b, b + 1]) for (let i = 0; i < 2; i++) {
    const key = bb * 2 + i; let g = SCACHE.get(key);
    if (g === undefined) { g = scenicGroup(bb, i); SCACHE.set(key, g); }
    if (g && s > g.s0 - pad && s < g.s1 + pad) return g;
  }
  return null;
}
// weight of each kind at s, with ramps of length r at the ends: [coast, village, snow in the village]
export function scenicW(s, r = 200, out = [0, 0, 0]) {
  out[0] = out[1] = out[2] = 0;
  if (RT) { out[1] = RT.village(s); out[0] = RT.seaAt(s) * (1 - out[1]); return out; }
  const g = scenicNear(s, 0); if (!g) return out;
  g.segs.forEach((q, i) => {
    const up = i === 0 ? ss(q.s0, q.s0 + r, s) : ss(q.s0 - SEAM, q.s0 + SEAM, s);
    const dn = i === g.segs.length - 1 ? 1 - ss(q.s1 - r, q.s1, s) : 1 - ss(q.s1 - SEAM, q.s1 + SEAM, s);
    const w = Math.min(up, dn); if (q.kind === 'coast') out[0] += w; else { out[1] += w; if (q.snow) out[2] += w; }
  });
  return out;
}
const narrowW = (s) => { const g = scenicNear(s, 170); return g ? ss(g.s0 - 170, g.s0 - 20, s) * (1 - ss(g.s1 + 20, g.s1 + 170, s)) : 0; };

// ---------------------------------------------------------------- biomes
// The road runs through 900 m stretches of landscape; the last 260 m of each blend into the next one.
// rock/ground: vertex tints over neutral textures; wall: height scale of the slopes; veg: what grows and how much
const BIOMES = [
  { name: 'Desert canyon', rock: [1.0, 0.6, 0.4], ground: [0.66, 0.47, 0.32], wall: 1.0, snow: 0, water: [0.12, 0.29, 0.32], veg: { shrub: 0.35 } },
  { name: 'Pine forest', rock: [0.52, 0.5, 0.46], ground: [0.27, 0.33, 0.17], wall: 0.75, snow: 0, water: [0.08, 0.2, 0.18], veg: { pine: 1.0, shrub: 0.4 } },
  { name: 'Snowy mountains', rock: [0.55, 0.56, 0.6], ground: [0.9, 0.92, 0.96], wall: 1.35, snow: 1, water: [0.55, 0.62, 0.7], veg: { pine: 0.55 } },
  { name: 'Scrubland', rock: [0.86, 0.82, 0.72], ground: [0.5, 0.48, 0.32], wall: 0.6, snow: 0, water: [0.07, 0.25, 0.3], veg: { maki: 1.0, olive: 0.35 } },
  { name: 'Steppe', rock: [0.78, 0.66, 0.48], ground: [0.74, 0.63, 0.38], wall: 0.2, snow: 0, water: [0.15, 0.28, 0.3], veg: { grass: 1.0, lone: 0.12 } },
  // the three below only belong to the scenic stretches
  { name: 'Coast', rock: [0.74, 0.69, 0.6], ground: [0.36, 0.38, 0.2], wall: 1, snow: 0, water: [0.05, 0.25, 0.32], veg: {} },
  { name: 'Green hills', rock: [0.42, 0.46, 0.26], ground: [0.3, 0.42, 0.15], wall: 1, snow: 0, water: [0.07, 0.2, 0.2], veg: { wood: 1 } },
  { name: 'Snowy hills', rock: [0.6, 0.6, 0.62], ground: [0.9, 0.92, 0.96], wall: 1, snow: 1, water: [0.5, 0.6, 0.7], veg: { wood: 1 } },
];
const NBIO = 5;                             // how many of them the ordinary road chooses from
const BLEN = 900, BFADE = 260;
let BSEED = 0;
function biomeAt(j) {        // never the same biome twice in a row
  const a = Math.floor(hash(j * 1.37 + BSEED) * NBIO);
  const prev = Math.floor(hash((j - 1) * 1.37 + BSEED) * NBIO);
  return a === prev ? (a + 1 + Math.floor(hash(j + 7.7 + BSEED) * (NBIO - 1))) % NBIO : a;
}
export function biomeW(s, out = new Float32Array(BIOMES.length)) {
  out.fill(0);
  if (RT) { out[3] = 1; return out; }
  const j = Math.floor(s / BLEN), t = s - j * BLEN, a = biomeAt(j);
  if (t > BLEN - BFADE) { const f = (t - (BLEN - BFADE)) / BFADE, w = f * f * (3 - 2 * f); out[a] += 1 - w; out[biomeAt(j + 1)] += w; }
  else out[a] = 1;
  const sw = scenicW(s, 200, _sw), tot = sw[0] + sw[1];
  if (tot > 0) { for (let i = 0; i < NBIO; i++) out[i] *= 1 - tot; out[5] = sw[0]; out[6] = sw[1] - sw[2]; out[7] = sw[2]; }
  return out;
}
const _sw = [0, 0, 0];
export const biomeName = (s) => { const w = biomeW(s); let b = 0; for (let i = 1; i < w.length; i++) if (w[i] > w[b]) b = i; return BIOMES[b].name; };
function mixB(w, key) { let r = 0, g = 0, b = 0; for (let i = 0; i < w.length; i++) if (w[i]) { const c = BIOMES[i][key]; r += c[0] * w[i]; g += c[1] * w[i]; b += c[2] * w[i]; } return [r, g, b]; }
function mixS(w, key) { let v = 0; for (let i = 0; i < w.length; i++) v += BIOMES[i][key] * w[i]; return v; }
function vegW(w, kind) { let v = 0; for (let i = 0; i < w.length; i++) v += (BIOMES[i].veg[kind] || 0) * w[i]; return v; }

// ---------------------------------------------------------------- textures
function canvasTex(w, h, draw, repeat = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
let rs = 7; const rnd = () => ((rs = (rs * 16807) % 2147483647) / 2147483647);
// cross-section profiles: [lateral offset (m, + = left), height above road (m), noise amplitude, v texture scale]
// ---------------------------------------------------------------- road scenes
// Independent of the biome, the road passes through stretches of different kinds: canyon (rock face + river drop),
// open plain, a small town, a bridge over a gorge, a viaduct over a dry valley, a city. 650 m each, 140 m blends.
const ZONES = ['canyon', 'plains', 'town', 'bridge', 'viaduct', 'city', 'coast', 'stone'];
const NZ = 6;                              // the ordinary ones; coast and stone village come from scenicW
export const ZNAME = { canyon: 'Canyon', plains: 'Plain', town: 'Town', bridge: 'Bridge', viaduct: 'Viaduct', city: 'City', coast: 'Coast road', stone: 'Stone village' };
const ZPROB = [0.3, 0.18, 0.16, 0.11, 0.12, 0.13];
const ZLEN = 650, ZFADE = 140;
let ZSEED = 0;
function zoneRaw(j) { let h = hash(j * 2.13 + ZSEED + 40), a = 0; for (; a < ZPROB.length - 1; a++) { h -= ZPROB[a]; if (h < 0) break; } return a; }
function zoneAt(j) { const a = zoneRaw(j), p = zoneRaw(j - 1); return a === p ? (a + 1 + Math.floor(hash(j * 3.7 + ZSEED) * (NZ - 1))) % NZ : a; }
export function zoneW(s, out = new Float32Array(ZONES.length)) {
  out.fill(0);
  if (RT) { const v = RT.village(s), c = RT.seaAt(s) * (1 - v); out[7] = v; out[6] = c; out[1] = 1 - v - c; return out; }
  const j = Math.floor(s / ZLEN), t = s - j * ZLEN, a = zoneAt(j);
  if (t > ZLEN - ZFADE) { const f = (t - (ZLEN - ZFADE)) / ZFADE, w = f * f * (3 - 2 * f); out[a] += 1 - w; out[zoneAt(j + 1)] += w; }
  else out[a] = 1;
  // motorways bypass towns and cities; rest areas are built on flat ground, not on a bridge
  const m = motorNear(s);
  const toPlains = (w, ids) => { let mv = 0; for (const i of ids) { mv += out[i] * w; out[i] *= 1 - w; } out[1] += mv; };
  if (m) {
    toPlains(ss(m[0] - 2500, m[0] - 1900, s) * (1 - ss(m[1] + 600, m[1] + 1200, s)), [2, 5]);
    toPlains(1 - ss(350, 650, Math.abs(s - m[0])), [3, 4]);        // the toll plaza stands on solid ground
  }
  const r = restNear(s);
  if (r !== null) toPlains(1 - ss(260, 520, Math.abs(s - r)), [2, 3, 4, 5]);
  // a fork splits on an open plain (no rock wall, river drop, bridge or town in the way of the other branch)
  const ix = m ? ixNear(s) : null;
  if (ix !== null) toPlains(1 - ss(500, 800, Math.abs(s - ix)), [0, 2, 3, 4, 5]);
  const fk = forkS(Math.floor(s / FORKL));
  if (fk) toPlains(ss(fk.sF - 700, fk.sF - 450, s) * (1 - ss(fk.sF + 750, fk.sF + 1000, s)), [0, 2, 3, 4, 5]);
  const sg = scenicNear(s, 520);
  if (sg) {
    toPlains(ss(sg.s0 - 520, sg.s0 - 200, s) * (1 - ss(sg.s1 + 200, sg.s1 + 520, s)), [0, 2, 3, 4, 5]);
    const w = scenicW(s, 200, _swZ), t = w[0] + w[1];
    if (t > 0) { for (let i = 0; i < NZ; i++) out[i] *= 1 - t; out[6] = w[0]; out[7] = w[1]; }
  }
  return out;
}
const _swZ = [0, 0, 0];
const Z = Object.fromEntries(ZONES.map((z, i) => [z, i]));

// ---------------------------------------------------------------- road layout
// Most of the road is two lanes each way. Some stretches are divided (concrete median); rarely (at most one per 16 km)
// the road becomes a 3+3 motorway, entered through a toll plaza with HGS lanes, announced by signs at their true
// distances. Rest areas (fuel, market, parking, a small mosque) sit in a pocket on the right every few kilometres.
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const OB = 17000, DIVL = 1500, RESTL = 6500;
const MCACHE = new Map();
export function motorway(b) { if (RT) return null; let m = MCACHE.get(b); if (m === undefined) { if (MCACHE.size > 60) MCACHE.clear(); MCACHE.set(b, m = motorway0(b)); } return m; }
function motorway0(b) {            // [toll at sT, motorway ends at sE] for block b, or null
  if (hash(b * 3.17 + ZSEED * 0.37 + 5) < 0.15) return null;
  const sT = b * OB + 8200 + hash(b * 5.3 + ZSEED) * 1000;        // the whole stretch (signs to end) fits in its block
  return [sT, sT + 2800 + hash(b * 2.1 + ZSEED) * 1200];
}
function motorNear(s) {
  const b = Math.floor(s / OB);
  for (const bb of [b - 1, b, b + 1]) { const m = motorway(bb); if (m && s > m[0] - 2700 && s < m[1] + 1600) return m; }
  return null;
}
export function restArea(b) {            // centre of the rest area in block b, or null
  if (RT) return null;
  if (hash(b * 7.7 + ZSEED * 0.11 + 2) < 0.15) return null;
  if (RCACHE.has(b)) return RCACHE.get(b);
  let out = null;                        // the first spot in the block that is clear of tolls, junctions, forks and scenery
  for (let t = 0; t < 10 && out === null; t++) {
    const sR = b * RESTL + 900 + hash(b * 4.1 + ZSEED + t * 1.7) * 4700;
    const m = motorNear(sR);
    if (m && (Math.abs(sR - m[0]) < 1300 || Math.abs(sR - m[1]) < 700)) continue;
    const ix = ixNear(sR); if (ix !== null && Math.abs(sR - ix) < 1000) continue;
    if (scenicNear(sR, 760) || forkClose(sR)) continue;
    out = sR;
  }
  if (RCACHE.size > 60) RCACHE.clear();
  RCACHE.set(b, out); return out;
}
const RCACHE = new Map();
function restNear(s) { const b = Math.floor(s / RESTL); for (const bb of [b - 1, b, b + 1]) { const r = restArea(bb); if (r !== null && Math.abs(s - r) < 1300 && !forkClose(r)) return r; } return null; }
function forkClose(r) { for (const fb of [Math.floor(r / FORKL) - 1, Math.floor(r / FORKL), Math.floor(r / FORKL) + 1]) { const f = forkS(fb); if (f && r > f.sF - 1300 && r < f.sF + 1400) return true; } return false; }
// [high-frequency bend damping, overall bend damping]
function urbanW(s) { const z = zoneW(s, _zwU); return ss(0.88, 0.995, z[2] + z[5]); }
const _zwU = new Float32Array(8);
const _swS = [0, 0, 0], _swL = [0, 0, 0];
function straightW(s) {
  const m = motorNear(s), r = restNear(s);
  let a = 0, b = 0;
  { const z = zoneW(s, _zwU), u = z[2] + z[5]; a = 0.9 * u; b = 0.35 * u; }   // town streets bend gently (buildings line them)
  if (m) { a = ss(m[0] - 1700, m[0] - 1300, s) * (1 - ss(m[1] + 300, m[1] + 700, s)); b = 1 - ss(450, 900, Math.abs(s - m[0])); }
  if (r !== null) { const w = 1 - ss(180, 520, Math.abs(s - r)); a = Math.max(a, 0.85 * w); b = Math.max(b, 0.5 * w); }
  { const ix = m ? ixNear(s) : null; if (ix !== null) { const w = 1 - ss(350, 700, Math.abs(s - ix)); a = Math.max(a, w); b = Math.max(b, w); } }
  { const g = scenicNear(s, 260); if (g) { const w = ss(g.s0 - 260, g.s0, s) * (1 - ss(g.s1, g.s1 + 260, s)), v = scenicW(s, 200, _swS)[1]; a = Math.max(a, (0.72 + 0.2 * v) * w); b = Math.max(b, (0.12 + 0.2 * v) * w); } }
  const fb = Math.floor(s / FORKL), f = forkS(fb);
  if (f) { const w = 1 - ss(250, 600, Math.abs(s - f.sF - 60)); a = Math.max(a, 0.95 * w); b = Math.max(b, 0.7 * w); }
  return [a, b];
}
export function layout(s, o = {}) {
  if (RT) {
    if (RT.roam || RT.ring) return RT.sec(s, o);
    RT.sec(s, o); o.stone = o.v; o.l3 = Math.min(1, Math.max(0, o.lan - 2)) * (1 - o.p); o.l4 = Math.min(1, Math.max(0, o.lan - 3)) * (1 - o.p); o.uni = RT.lay(RT.uniw, s) * (1 - o.v); o.gap = o.mh > 0.55 && RT.medianOpen(s) ? 1 : 0; o.mL = besideAt(RT, s, 1); o.mR = besideAt(RT, s, -1); o.coast = o.snowy = o.lay = o.urb = o.city = o.uW = o.fkO = o.fkSide = 0; o.sT = o.sE = o.sR = o.kind = null;
    o.eL = o.eR = o.e; o.rL = o.hl; o.rR = o.hr; o.n = o.l4 > 0.9 ? 4 : o.l3 > 0.9 ? 3 : o.nar > 0.35 ? 1 : 2; return o;
  }
  const m = motorNear(s);
  let mot = 0, p = 0, mz = 0;
  if (m) {
    mot = ss(m[0] - 1000, m[0] - 650, s) * (1 - ss(m[1], m[1] + 350, s));
    p = 1 - ss(35, 300, Math.abs(s - m[0]));
    mz = ss(m[0] - 2700, m[0] - 2400, s) * (1 - ss(m[1] + 1300, m[1] + 1600, s));
  }
  // divided 2+2 stretches, never next to a motorway
  let dv = 0;
  const c = Math.floor(s / DIVL);
  for (const cc of [c - 1, c, c + 1]) if (hash(cc * 1.91 + ZSEED * 0.5 + 9) < 0.3) dv = Math.max(dv, ss(cc * DIVL - 160, cc * DIVL, s) * (1 - ss((cc + 1) * DIVL, (cc + 1) * DIVL + 160, s)));
  dv *= 1 - mz;
  { const f = forkS(Math.floor(s / FORKL)); if (f) dv *= ss(f.sF - 1000, f.sF - 700, s) < 1 ? 1 - ss(f.sF - 1000, f.sF - 700, s) * (1 - ss(f.sF + 900, f.sF + 1200, s)) : ss(f.sF + 900, f.sF + 1200, s); }
  const sR = restNear(s), lot = sR === null ? 0 : 40 * ss(sR - 175, sR - 85, s) * (1 - ss(sR + 85, sR + 175, s));
  const nar = narrowW(s), sw = scenicW(s, 200, _swL);
  if (nar > 0) dv = 0;
  { const g = scenicNear(s, 900); if (g) dv *= s < g.s0 ? 1 - ss(g.s0 - 900, g.s0 - 600, s) : ss(g.s1 + 600, g.s1 + 900, s); }
  const mh = Math.max(1.6 * mot, 1.1 * dv), l3 = mot;
  o.nar = nar; o.coast = sw[0]; o.stone = sw[1]; o.snowy = sw[2];
  // a lay-by on the sea side every ~420 m of coast road
  o.lay = 0;
  if (sw[0] > 0.97) { const c = Math.floor(s / 420), sL = (c + 0.5) * 420; o.lay = 7.5 * (1 - ss(26, 52, Math.abs(s - sL))) * (scenicW(sL - 60)[0] > 0.97 && scenicW(sL + 60)[0] > 0.97 ? 1 : 0); }
  let edge = mh + 7.9 - 3.4 * nar + l3 * 5.1;                     // lanes + shoulder (motorway: third lane + 2.5 m emergency lane)
  edge += (mh + 22.5 - edge) * p;                     // toll plaza: six booth lanes each way
  o.mot = mot; o.p = p; o.dv = dv; o.mh = mh; o.l3 = l3; o.lot = lot; o.sT = m ? m[0] : null; o.sE = m ? m[1] : null; o.sR = sR;
  // towns and cities: the walls step back to the edge of a street block (shops, back street, apartments)
  const urb = lot > 0 || mot > 0 ? 0 : urbanW(s), z = _zwU;
  o.urb = urb; o.city = z[2] + z[5] > 0 ? z[5] / (z[2] + z[5]) : 0;
  // how deep the settlement goes: a village has 2 rows of blocks, a town 3, a city 4 (each row 12 m + an 8.5 m street)
  let uW = 0; o.kind = null;
  if (urb > 0) {
    const zt = z[2], zc = z[5], j = Math.floor(s / ZLEN), tj = zoneAt(j) === Z.town ? j : j + 1;
    const vil = hash(tj * 5.17 + ZSEED * 0.3 + 1) < 0.4, Wt = uwid(vil ? 2 : 3), Wc = uwid(4);
    uW = (zt * Wt + zc * Wc) / Math.max(1e-6, zt + zc); o.kind = zc > zt ? 'city' : vil ? 'village' : 'town';
  }
  o.uW = uW;
  const verge = 3.6 * sw[1];                          // village green strips between the road and the garden walls
  o.eL = edge; o.eR = edge; o.rL = edge + 0.6 + uW * urb + verge + 1.1 * sw[0]; o.rR = edge + 0.6 + lot + uW * urb + verge + o.lay + 0.5 * sw[0];
  o.n = l3 > 0.95 ? 3 : nar > 0.35 ? 1 : 2;           // lanes per direction
  // a fork: no barrier on the side the other branch leaves on, from the split to the gore nose
  const fk = forkNear(s); o.fkO = 0; o.fkSide = 0;
  if (fk && s > fk.sF - 30 && s < fk.sF + fk.gore + 4) { o.fkO = 1; o.fkSide = -forkChoice(fk.b); }
  return o;
}
// urban street grid, per side (sg = +1 left / -1 right), lateral bands measured from the road edge e:
// pavement [0, 3.5], then rows of blocks 12 m deep with an 8.5 m street between them; every 48 m a cross street
// (9 m) runs from the high street through all rows to the front of the last row, which is continuous.
export const UB = 48, USW = 9, UA0 = 3.5, UDEP = 12, UROW = 20.5;
export const UA = [3.5, 15.5], UBK = [24, 36];
export const uwid = (n) => UA0 + n * UROW - (UROW - UDEP) + 2;
// what stands on block (cell g, side sg, row k) of a settlement with N rows
export function btype(g, sg, k, N, kind) {
  const h = hash(g * 7.31 + (sg > 0 ? 3.7 : 0) + k * 13.1 + ZSEED * 0.71 + 2);
  if (kind === 'village') { if (k === 0 && h < 0.12) return 'mosque'; if (k === 0 && h < 0.3) return 'shops'; return h < 0.5 ? 'farm' : 'houses'; }
  if (k === 0) return kind === 'town' && h < 0.12 ? 'square' : 'shops';
  if (k === 1 && btype(g, sg, 0, N, kind) === 'square') return 'townhall';
  if (h < 0.07) return 'park';
  if (h < 0.13) return 'mosque';
  if (h < 0.17) return 'hospital';
  if (h < 0.22) return 'school';
  if (h < 0.27) return 'market';
  return kind === 'city' || h < 0.62 ? 'apts' : 'houses';
}
export const OPEN = { park: 1, square: 1 };
export function ublock(s, sg) {        // the 48 m cell this s falls in and whether it is a side-street mouth
  const off = sg > 0 ? 24 : 0, g = Math.floor((s - off) / UB), t = s - off - g * UB;
  return { g, s0: g * UB + off, street: t < USW };
}
// lateral offset (+ left) of lane li (0 = next to the centre) for traffic going +s (dir 1) or -s (dir -1)
export function laneOff(dir, li, s, ly = layout(s)) { const d = ly.mh + 1.75 + 3.5 * li; return dir > 0 ? -d : d; }
// cross sections, per side: lateral offsets (+ = left), noise amplitude, and the height of each column in each scene
const ZP = {
  // the first left column runs under the road, so on a bridge or viaduct the valley floor continues beneath the deck
  left: { lat: [-EDGE, EDGE, RAIL + 0.3, RAIL + 1.3, RAIL + 2.6, RAIL + 4.5, RAIL + 8, RAIL + 13, RAIL + 21, RAIL + 34], amp: [0, 0, 0, 0.3, 1.2, 2.5, 3.5, 4, 5, 6],
    h: { canyon: [-0.6, 0.02, 0.08, 0.6, 5, 15, 30, 48, 66, 78], plains: [-0.6, 0.02, 0, -0.25, -0.4, -0.3, 0.2, 0.8, 1.8, 3.5], town: [-0.6, 0.02, 0.15, 0.15, 0.12, 0.1, 0.15, 0.3, 0.8, 1.5],
      bridge: [-44, -44, -44, -44, -45, -45, -46, -46, -46, -45], viaduct: [-30, -30, -30, -30.5, -31, -31, -32, -32, -33, -31], city: [-0.6, 0.02, 0.15, 0.15, 0.12, 0.1, 0.15, 0.3, 0.6, 1],
      coast: [-0.6, 0.02, 0.25, 0.9, 2.0, 3.6, 6.2, 9.5, 14, 22], stone: [-0.6, 0.02, 0.06, 0.06, 0.08, 0.1, 0.16, 0.5, 1.5, 3.6] } },
  lgap: { lat: [RAIL + 34, RAIL + 60, RAIL + 85, RAIL + 130], amp: [6, 3, 4, 6], h: { canyon: [78, 80, 82, 85], plains: [3.5, 5, 7, 12], town: [1.5, 2, 3, 8], bridge: [-45, -48, -22, 40], viaduct: [-31, -33, -22, 20], city: [1, 1.5, 2, 6], coast: [22, 35, 46, 62], stone: [3.6, 11, 21, 44] } },
  right: { lat: [-EDGE, -RAIL - 0.4, -RAIL - 2, -RAIL - 6, -RAIL - 13, -RAIL - 22], amp: [0, 0, 0.6, 1.8, 2.6, 2],
    h: { canyon: [0.02, -0.05, -2.5, -10, -21, -29], plains: [0.02, -0.1, -0.4, -0.5, -0.2, 0.3], town: [0.02, 0.15, 0.15, 0.12, 0.1, 0.2],
      bridge: [-44, -44, -45, -45, -45, -46], viaduct: [-30, -30, -30.5, -31, -31.5, -32], city: [0.02, 0.15, 0.15, 0.12, 0.1, 0.2], coast: [0.02, -0.05, -0.9, -3.0, -6.8, -11.2], stone: [0.02, 0.06, 0.06, 0.1, 0.3, 0.9] } },
  rgap: { lat: [-RAIL - 22, -42, -62], amp: [2, 1, 1], h: { canyon: [-29, -45, -30], plains: [0.3, 0.35, 0.4], town: [0.2, 0.25, 0.3], bridge: [-46, -48, -40], viaduct: [-32, -34, -33], city: [0.2, 0.25, 0.3], coast: [-11.2, -14.5, -22], stone: [0.9, 2.2, 4.2] } },
  far: { lat: [-62, -70, -78, -90, -108, -135], amp: [1, 3, 5, 6, 6, 4],
    h: { canyon: [-30, -12, 14, 42, 70, 84], plains: [0.4, 0.6, 1, 2, 4, 8], town: [0.3, 0.5, 0.8, 1.5, 3, 6], bridge: [-40, -25, 0, 25, 50, 65], viaduct: [-33, -25, -10, 10, 30, 45], city: [0.3, 0.5, 0.8, 1.5, 3, 6], coast: [-22, -26, -30, -36, -42, -50], stone: [4.2, 5.6, 7.5, 11, 18, 33] } },
};
// building facades: one tile is 3 m x 3 m; window glow lives in the emissive map so it follows the time of day
function facadeMat(kind, env) {
  const N = 4, S = 64, cv = document.createElement('canvas'), ce = document.createElement('canvas');
  cv.width = cv.height = ce.width = ce.height = N * S;
  const g = cv.getContext('2d'), e = ce.getContext('2d');
  g.fillStyle = kind === 'house' ? '#ffffff' : '#c9ccd0'; g.fillRect(0, 0, N * S, N * S);
  e.fillStyle = '#000'; e.fillRect(0, 0, N * S, N * S);
  let seed = kind === 'house' ? 7 : 3; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const x = i * S, y = j * S;
    if (kind === 'house') {
      if (i === 0 && j === 0) continue;   // the corner tile stays plain wall (roofs and tops sample it)
      g.fillStyle = '#5b4636'; g.fillRect(x + 18, y + 14, 28, 36);
      g.fillStyle = '#1c2530'; g.fillRect(x + 21, y + 17, 22, 30);
      g.fillStyle = '#e8e2d6'; g.fillRect(x + 31, y + 17, 2, 30); g.fillRect(x + 21, y + 30, 22, 2);
      if (rnd() < 0.55) { e.fillStyle = rnd() < 0.5 ? '#ffcf8a' : '#ffe2b0'; e.fillRect(x + 21, y + 17, 22, 30); }
    } else {
      if (i === 0 && j === 0) continue;
      g.fillStyle = '#26323e'; g.fillRect(x + 4, y + 8, S - 8, S - 16);
      g.fillStyle = '#3c4c5c'; g.fillRect(x + 4, y + 8, S - 8, 6);
      if (rnd() < 0.45) { e.fillStyle = ['#fff1c8', '#d8e8ff', '#ffd79a'][Math.floor(rnd() * 3)]; e.globalAlpha = 0.6 + rnd() * 0.4; e.fillRect(x + 4, y + 8, S - 8, S - 16); e.globalAlpha = 1; }
    }
  }
  const tex = (c) => { const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / N, 1 / N); t.colorSpace = c === cv ? THREE.SRGBColorSpace : THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
  const m = new THREE.MeshStandardMaterial({ map: tex(cv), emissiveMap: tex(ce), emissive: 0xffffff, emissiveIntensity: kind === 'house' ? 1.4 : 0.95, vertexColors: true, roughness: kind === 'house' ? 0.9 : 0.35, metalness: kind === 'house' ? 0 : 0.35 });
  if (env) { m.envMap = env; m.envMapIntensity = 0.8; }
  return m;
}
function poolTex() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  // no mipmaps: seen at a grazing angle the smallest mips average the disc into a flat glowing square
  const t = new THREE.CanvasTexture(c); t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; return t;
}
const RIVER = [-RAIL - 22, -62], RIVER_L = [RAIL + 34, RAIL + 85];
// water surface relative to the road, per scene (below the ground where there is no river)
const WL = { canyon: -33, plains: -60, town: -60, bridge: -42, viaduct: -36, city: -60, coast: -90, stone: -60 };

export class Canyon {
  constructor(scene, env, opt = {}) {
    this.group = new THREE.Group(); this.group.visible = false; scene.add(this.group);
    this.env = env; this.opt = opt;
    // centre line samples: index k -> s = (k - this.k0) * DS
    SOFF = Math.floor(Math.random() * 200000); BSEED = Math.random() * 97; ZSEED = Math.random() * 89;
    FCACHE = new Map(); RCACHE.clear(); MCACHE.clear(); SCACHE = new Map(); FCH.clear();
    this.k0 = 0; this.px = []; this.pz = []; this.th = []; this.y = []; this.kap = [];
    this._seed();
    this.chunks = new Map(); this.jobs = [];
    this.mats = {
      road: new THREE.MeshStandardMaterial({ map: asphaltTex(EDGE), roughness: 0.9, metalness: 0 }),
      rock: groundMaterial({ macro: 0.2, macroScale: 1 / 30 }), gravel: groundMaterial({ macro: 0.18, macroScale: 1 / 24 }), far: groundMaterial({ macro: 0.2, macroScale: 1 / 70 }),
      water: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.1, metalness: 0.1, envMap: env, envMapIntensity: 1.2, vertexColors: true }),
      veg: new THREE.MeshLambertMaterial({ vertexColors: true }),
      rail: new THREE.MeshStandardMaterial({ color: 0xc8ccd0, metalness: 0.75, roughness: 0.35, envMap: env, side: THREE.DoubleSide }),
      post: new THREE.MeshStandardMaterial({ color: 0x6f7378, metalness: 0.5, roughness: 0.6, side: THREE.DoubleSide }),
      refl: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffa040, emissiveIntensity: 0.6 }),
      bush: new THREE.MeshLambertMaterial({ color: 0x5d6b38 }),
      concrete: new THREE.MeshLambertMaterial({ color: 0xa9a7a2, side: THREE.DoubleSide }),
      truss: new THREE.MeshStandardMaterial({ color: 0x4f6f7f, metalness: 0.5, roughness: 0.5, envMap: env, side: THREE.DoubleSide }),
      lampHead: new THREE.MeshStandardMaterial({ color: 0x333333, emissive: 0xffd9a0, emissiveIntensity: 2.2 }),
      pool: new THREE.MeshBasicMaterial({ map: poolTex(), transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, color: 0xffc98a }),
      house: facadeMat('house'), roof: new THREE.MeshLambertMaterial({ color: 0x9c4a32 }), tower: facadeMat('tower', env),
      paintW: new THREE.MeshStandardMaterial({ color: 0xc6c6c0, roughness: 0.65, polygonOffset: true, polygonOffsetFactor: -2 }),
      paintY: new THREE.MeshStandardMaterial({ color: 0xd0a035, roughness: 0.65, polygonOffset: true, polygonOffsetFactor: -2 }),
    };
    // world-space variation: no two stretches of road, rock or verge look the same
    detail(this.mats.road, { wet: 1, snow: 0.62, macro: 0.1, macroScale: 1 / 55, fine: 0.05, fineScale: 1 / 2.2, rough: 0.12 }); roadSurface(this.mats.road, crackTex(), 2 * EDGE);
    detail(this.mats.veg, { macro: 0.14, macroScale: 1 / 20, fine: 0.06 }); grit(this.mats.veg, 6.5, 0.17, 0.95);
    detail(this.mats.paintW, { wet: 0.7, snow: 0.4, macro: 0.08, fine: 0.16, fineScale: 1 / 0.35, rough: 0.1 }); wornPaint(this.mats.paintW);
    detail(this.mats.paintY, { wet: 0.7, snow: 0.4, macro: 0.08, fine: 0.16, fineScale: 1 / 0.35, rough: 0.1 }); wornPaint(this.mats.paintY);
    detail(this.mats.concrete, { macro: 0.14, fine: 0.06 }); poured(this.mats.concrete);
    // one empty mesh per material so the time-of-day pass sees every material before any chunk uses it
    this.matHolder = new THREE.Group();
    for (const m of Object.values(this.mats)) { const o = new THREE.Mesh(new THREE.BufferGeometry(), m); o.frustumCulled = false; this.matHolder.add(o); }
    this.group.add(this.matHolder);
    this.ni = 0;              // last nearest index (local search)
    this.traffic = [];
    this.obs = [];
    this.crowd = new Crowd(this.group, 200);
    this.flora = new Flora(this.group, SHADOW_ONLY);      // everything that grows
    this.sea = new Sea(this.group);          // drawn only near a coast stretch
    this.backdrop = null;                    // the mountains behind it
  }

  // ------------------------------------------------------------ centre line
  _seed() {
    this.px = [0]; this.pz = [0]; this.th = [heading(0)]; this.y = [elev(0)]; this.kap = [curvature(0)]; this.k0 = 0;
  }
  sAt(k) { return (k - this.k0) * DS; }
  // road surface height along the centre line at distance s
  yAt(s) { const f = s / DS + this.k0, k = Math.max(0, Math.min(this.y.length - 2, Math.floor(f))), t = Math.min(1, Math.max(0, f - k)); return this.y[k] + (this.y[k + 1] - this.y[k]) * t; }
  _extend(sMin, sMax) {
    if (RT) return;                     // the whole road is there from the start
    // forward
    while (this.sAt(this.px.length - 1) < sMax) {
      const k = this.px.length - 1, s = this.sAt(k), th2 = heading(s + DS), tm = heading(s + DS / 2);
      this.px.push(this.px[k] + Math.sin(tm) * DS); this.pz.push(this.pz[k] + Math.cos(tm) * DS);
      this.th.push(th2); this.y.push(elev(s + DS)); this.kap.push(curvature(s + DS));
    }
    // backward, a good piece at a time (every sample added here moves all the indices)
    if (this.sAt(0) > sMin && this.started) { this._finish(); sMin -= 400; }
    while (this.sAt(0) > sMin) {
      const s = this.sAt(0), th0 = heading(s - DS), tm = heading(s - DS / 2);
      this.px.unshift(this.px[0] - Math.sin(tm) * DS); this.pz.unshift(this.pz[0] - Math.cos(tm) * DS);
      this.th.unshift(th0); this.y.unshift(elev(s - DS)); this.kap.unshift(curvature(s - DS));
      this.k0++; this.ni++;
      for (const c of this.traffic) c.k = undefined;
    }
  }
  // point on the line at arc length s, lateral offset d (+ left): [x, y, z, heading]
  at(s, d = 0, out = [0, 0, 0, 0]) {
    const f = s / DS + this.k0, k = Math.max(0, Math.min(this.px.length - 2, Math.floor(f))), t = Math.min(1, Math.max(0, f - k));
    const th = this.th[k] + (this.th[k + 1] - this.th[k]) * t;
    const x = this.px[k] + (this.px[k + 1] - this.px[k]) * t, z = this.pz[k] + (this.pz[k + 1] - this.pz[k]) * t;
    out[0] = x + Math.cos(th) * d; out[2] = z - Math.sin(th) * d;
    out[1] = this.y[k] + (this.y[k + 1] - this.y[k]) * t; out[3] = th;
    return out;
  }
  // nearest centre-line position for a world point: {s, d (+left), k}
  locate(x, z, hint) {
    let k = hint !== undefined ? hint : this.ni, best = 1e18;
    const n = this.px.length;
    if (k < 0 || k >= n) k = 0;
    const span = hint === -1 ? n : 40;
    let lo = Math.max(0, k - span), hi = Math.min(n - 1, k + span);
    if (hint === -1) { lo = 0; hi = n - 1; }
    let bk = k;
    for (let i = lo; i <= hi; i++) { const dx = x - this.px[i], dz = z - this.pz[i], q = dx * dx + dz * dz; if (q < best) { best = q; bk = i; } }
    const i = Math.min(n - 2, bk), th = this.th[i];
    const dx = x - this.px[i], dz = z - this.pz[i];
    const along = dx * Math.sin(th) + dz * Math.cos(th), lat = dx * Math.cos(th) - dz * Math.sin(th);
    // past a seam (an interchange, Route._lanes) the line has stepped over: seen from the piece that lies there, not from the end of the other one
    if (RT && RT.sk && Math.abs(along) > DS / 2) { const j = along > 0 ? i + 1 : i - 1; if (j >= 0 && j < n && this.seam(along > 0 ? i : j)) { const t = this.th[j], ex = x - this.px[j], ez = z - this.pz[j], s = this.sAt(j) + ex * Math.sin(t) + ez * Math.cos(t), c = this.sAt(Math.min(i, j)) + DS / 2; return { s: j > i ? Math.max(s, c + 0.01) : Math.min(s, c - 0.01), d: ex * Math.cos(t) - ez * Math.sin(t), k: j, dist2: best }; } }
    return { s: this.sAt(i) + along, d: lat, k: bk, dist2: best };
  }

  // ------------------------------------------------------------ geometry
  _strip(k0, key, uScale, kind) {
    const ZPk = ZP[key], ZW = new Float32Array(ZONES.length);
    const prof = ZPk.lat.map((d, c) => [d, 0, ZPk.amp[c]]);
    // a ribbon following the centre line from sample k0 to k0+CH through the given cross-section profile,
    // shaped and coloured by the biome mix at each row
    const cols = prof.length, rows = CH + 1, pos = [], uv = [], col = [], idx = [], snowRow = [];
    const W = new Float32Array(BIOMES.length);
    for (let r = 0; r < rows; r++) {
      const k = Math.min(this.px.length - 1, k0 + r), th = this.th[k], nx = Math.cos(th), nz = -Math.sin(th), s = this.sAt(k);
      biomeW(s, W); zoneW(s, ZW);
      for (let c = 0; c < cols; c++) { let h = 0; for (let zi = 0; zi < ZONES.length; zi++) if (ZW[zi]) h += ZW[zi] * ZPk.h[ZONES[zi]][c]; prof[c][1] = h; }
      const cst = ZW[Z.coast], flat = ZW[Z.plains] + ZW[Z.town] + ZW[Z.city] + ZW[Z.stone] + 0.7 * cst, built = ZW[Z.town] + ZW[Z.city];
      const ampK = 1 - built - 0.7 * ZW[Z.plains] - 0.8 * ZW[Z.stone] - (key === 'left' || key === 'right' ? 0.25 : 0.7) * cst;
      let rockC = mixB(W, 'rock'), gndC = mixB(W, 'ground'), wall = mixS(W, 'wall');
      rockC = rockC.map((v, i) => v + (gndC[i] - v) * flat);
      const paveC = [0.56, 0.56, 0.54];
      snowRow.push(mixS(W, 'snow'));
      // on the inside of a bend the scenery may not reach past the centre of the curve (it would cross the road)
      let ks = 0; for (let q = -30; q <= 30; q += 5) ks += this.kapK(k + q); ks /= 13;
      const inside = Math.sign(ks) === Math.sign(prof[cols - 1][0]), lyF = this.lyK(k), far = Math.abs(prof[cols - 1][0]) + ((prof[cols - 1][0] > 0 ? lyF.rL : lyF.rR) - RAIL);
      const fit = inside && Math.abs(ks) > 1e-4 ? Math.min(1, (0.8 / Math.abs(ks)) / far) : 1;
      const ly = lyF;
      for (let c = 0; c < cols; c++) {
        let [d, hgt, amp] = prof[c]; amp *= ampK;
        // the cross sections are drawn for the plain two-lane road: move each column out with its side's edge / wall
        { const sg = d > 0 ? 1 : -1, ad = Math.abs(d);
          d = ad <= EDGE + 0.01 ? sg * (sg > 0 ? ly.eL : ly.eR) * (ad / EDGE) : d + sg * ((sg > 0 ? ly.rL : ly.rR) - RAIL); }
        const RL = d > 0 ? ly.rL : ly.rR;
        if (d < 0 && ly.lot > 0.05 && -d < ly.rR - 0.1) hgt = Math.min(hgt, -0.35);   // ground stays under the rest-area asphalt
        if (ly.urb > 0.02 && Math.abs(d) < RL + 0.5) hgt = Math.min(hgt, -0.03);      // ...and under the town streets
        if (fit < 1 && Math.abs(d) > RL + 1) d = Math.sign(d) * (RL + 1 + (Math.abs(d) - RL - 1) * Math.max(0.05, (fit * far - RL - 1) / Math.max(1, far - RL - 1)));
        if (hgt > 0 && Math.abs(d) > RL + 1) hgt *= wall;
        if (fit < 1 && hgt > 3) { const f = 1 - Math.max(cst, key === 'lgap' ? 0.8 : 0) * (1 - fit) * 0.75; hgt = 3 + (hgt - 3) * f; amp *= f * f; }      // squeezed on the inside of a bend: lower too, or it would stand up as a wall
        if (kind === 'far') hgt = hgt < 0 ? hgt : hgt * wall;
        const nse = amp ? (vnoise(s / 9 + c * 3.1) * 0.6 + vnoise(s / 3.3 + c * 7.7) * 0.4) * amp * (hgt > 0 ? Math.max(0.4, wall) : 1) : 0;
        const dd = d + (amp ? nse * 0.5 * Math.sign(d) : 0);
        pos.push(this.px[k] + nx * dd, this.y[k] + hgt + nse, this.pz[k] + nz * dd);
        uv.push(s / uScale, (hgt + Math.abs(d)) / 24);
        let ao, tint;
        const cc = key === 'left' ? c - 1 : c;   // the under-road column of the left strip
        if (kind === 'rock') { ao = cc <= 1 ? 0.55 + 0.4 * built : Math.min(1, 0.62 + hgt / 40); tint = cc <= 2 ? gndC : rockC; }
        else if (kind === 'ground') { ao = c === 0 ? 0.75 : 0.9; tint = gndC; }
        else { ao = 0.7 + Math.min(0.3, (hgt + 30) / 300); tint = c === 0 ? gndC : rockC; }
        if (cc <= 2 && (key === 'left' || key === 'right') && built > 0) tint = tint.map((v, i) => v + (paveC[i] - v) * built);   // pavement
        if (cst > 0.02) {   // the shore: dry earth, then pale sand and granite, then dark wet rock at the waterline
          const yw = this.y[k] + hgt + nse - SEA;
          { const v = vnoise(s / 13 + c * 4.1) * 0.5 + 0.5, w = vnoise(s / 5 + c * 9.3) * 0.5 + 0.5, a = cst * (cc <= 1 && d > 0 ? 0.5 : 0.92), g0 = [0.15 + 0.13 * v, 0.2 + 0.1 * v + 0.03 * w, 0.075 + 0.05 * w]; tint = tint.map((q, i) => q + (g0[i] - q) * a); }   // scrub-green earth
          if (d < 0 && ly.lay > 0.3 && -d < ly.rR + 0.5) { const a = Math.min(1, ly.lay / 3); tint = tint.map((q, i) => q + ([0.6, 0.54, 0.44][i] - q) * a); }                        // gravel lay-by
          if (d < 0 || yw < 6) {
            const q = vnoise(s / 7 + c * 5.7), a = (1 - ss(3.2, 6.5, yw + q * 1.5)) * cst, sand = yw < 0.5 ? [0.3, 0.27, 0.22] : q > 0.1 ? [0.78, 0.68, 0.52] : [0.6, 0.54, 0.46];
            tint = tint.map((v, i) => v + (sand[i] - v) * a); ao += (1 - ao) * a;
          }
        }
        col.push(tint[0] * ao, tint[1] * ao, tint[2] * ao);
      }
    }
    for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols - 1; c++) {
      const a = r * cols + c, b = a + cols;
      if (prof[cols - 1][0] > 0) idx.push(a, b, a + 1, a + 1, b, b + 1); else idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx); g.computeVertexNormals(); this._seamless(g, k0, cols);
    // snow settles on whatever faces up
    const N = g.attributes.normal.array, C = g.attributes.color.array;
    for (let r = 0; r < rows; r++) {
      const sw = snowRow[r]; if (sw < 0.01) continue;
      for (let c = 0; c < cols; c++) {
        const v = r * cols + c, up = N[v * 3 + 1], f = sw * Math.min(1, Math.max(0, (up - 0.42) / 0.3)) * (kind === 'ground' ? 1 : 0.95);
        C[v * 3] += (0.93 - C[v * 3]) * f; C[v * 3 + 1] += (0.95 - C[v * 3 + 1]) * f; C[v * 3 + 2] += (1.0 - C[v * 3 + 2]) * f;
      }
    }
    g.userData = { cols, rows };
    return g;
  }
  // plants: scattered over the slopes that are flat enough, by the biome mix of each spot
  *_plants(k0, geos, fr) {
    const list = [], W = new Float32Array(BIOMES.length), tmp = new THREE.Vector3(), one = (k, q) => { const L = ID[k]; return L[Math.floor(hash(q + 5.1) * L.length) % L.length]; };
    const put = (k, x, y, z, s, h, t = [1, 1, 1], sy = 1) => { const v = 0.88 + 0.24 * hash(h * 71); list.push([one(k, h * 13), x, y, z, s, sy * (0.88 + 0.24 * hash(h * 37)), h * 97, t[0] * v, t[1] * v, t[2] * v]); };
    // which trees stand here changes slowly along the road; in the snow they are frosted
    const MAKE = {
      pine: (x, y, z, h, snowy, s) => { const w = Math.sin(s / 610 + 1) * 0.5 + 0.5, f = Math.min(1, snowy * 1.1); put(h * 0.7 + 0.15 < w ? 'goknar' : 'karacam', x, y, z, 0.72 + h * 0.5, h, [1 + 0.75 * f, 1 + 1.0 * f, 1 + 1.5 * f]); },
      wood: (x, y, z, h, snowy, s) => { if (snowy > 0.4) put('goknar', x, y, z, 0.8 + h * 0.45, h, [1.7, 2, 2.4]); else put(h < 0.18 ? 'ahlat' : h < 0.3 ? 'kavak' : Math.sin(s / 430) > h * 1.6 - 1 ? 'mese' : 'cinar', x, y, z, 1.0 + h * 0.7, h, h < 0.16 ? [1.5, 0.95, 0.5] : [1, 1, 1]); },
      shrub: (x, y, z, h) => put(h < 0.6 ? 'diken' : 'mavi', x, y, z, 0.7 + h * 0.6, h), maki: (x, y, z, h) => put(h < 0.45 ? 'maki' : h < 0.7 ? 'kocayemis' : h < 0.85 ? 'katir' : 'mavi', x, y, z, 0.8 + h * 0.7, h),
      olive: (x, y, z, h) => put('zeytin', x, y, z, 0.95 + h * 0.35, h), grass: (x, y, z, h) => put('ot', x, y, z, 0.9 + h * 0.8, h, h < 0.35 ? [1.05, 1, 0.9] : [1.55, 1.12, 0.78]), lone: (x, y, z, h) => put(h < 0.5 ? 'mese' : 'ahlat', x, y, z, 1.25 + h * 0.4, h),
    };
    for (const geo of geos) {
      const P = geo.attributes.position.array, Nn = geo.attributes.normal.array, { cols, rows } = geo.userData;
      for (let r = 0; r < rows - 1; r++) {
        if (r % 5 === 4) yield 'plants';
        const s = this.sAt(k0 + r); biomeW(s, W);
        const snowy = mixS(W, 'snow'), zw = zoneW(s), built = zw[Z.town] + zw[Z.city];
        if (built > 0.4 && hash(s * 0.31) < built) continue;
        for (let c = 1; c < cols - 1; c++) {
          const v = r * cols + c, h = hash(s * 1.71 + c * 13.3), up = Nn[v * 3 + 1];
          if (up < 0.72) continue;                                    // too steep to grow on
          const rk = Math.min(this.px.length - 1, k0 + r), lat = (P[v * 3] - this.px[rk]) * Math.cos(this.th[rk]) - (P[v * 3 + 2] - this.pz[rk]) * Math.sin(this.th[rk]);
          const rly = this.lyK(rk), dr = Math.abs(lat) - ((lat > 0 ? rly.rL : rly.rR) - RAIL);
          if (dr < RAIL + 0.8) continue;                              // nothing on the shoulder, the road or a parking lot
          if (fr && fr.length && inFields(fr, s, lat)) continue;   // nor in a field
          if (this.stub) { const q = this.stub.dist(P[v * 3], P[v * 3 + 2]); if (q && q.d < 15) continue; }   // nor on the other branch
          if (this.ix && Math.hypot(P[v * 3] - this.ix.B[0], P[v * 3 + 2] - this.ix.B[2]) < 760) { const q = this.ix.dist(P[v * 3], P[v * 3 + 2]); if (q && q.d < 15) continue; }
          if (dr > 48 && hash(s * 0.57 + c * 3.9) < 0.45) continue;   // thinner further out, where the haze softens it anyway
          for (const kind of ['wood', 'pine', 'shrub', 'maki', 'olive', 'grass', 'lone']) {
            if (kind === 'wood' && dr < RAIL + 34) continue;              // the woods start behind the village
            if (dr < RAIL + 4 && kind !== 'grass' && kind !== 'shrub') continue;   // trees stand back from the barrier
            const want = vegW(W, kind) * (kind === 'grass' ? 0.9 : kind === 'pine' ? 0.55 : kind === 'wood' ? 0.42 : kind === 'lone' ? 0.05 : 0.35);
            if (hash(s * 0.93 + c * 7.1 + kind.length * 3.3) < want) {
              const j = hash(s + c * 2.2 + kind.length), b = v + cols;
              tmp.set(P[v * 3] + (P[b * 3] - P[v * 3]) * j, P[v * 3 + 1] + (P[b * 3 + 1] - P[v * 3 + 1]) * j, P[v * 3 + 2] + (P[b * 3 + 2] - P[v * 3 + 2]) * j);
              MAKE[kind](tmp.x + (hash(s * 1.3 + c * 5.7) - 0.5) * (kind === 'grass' ? 3.4 : 1.2), tmp.y - 0.15, tmp.z + (hash(s * 2.9 + c * 3.1) - 0.5) * (kind === 'grass' ? 3.4 : 1.2), h, snowy, s);
              break;
            }
          }
        }
      }
    }
    yield 'plants'; return list;
  }
  // Two pieces of road meet in the same row of points, but each works out its normals from its own triangles only, so the light
  // would step along the joint. In the first and the last row the normal comes from what both pieces know: the line across, which
  // they share, and the direction of the road there.
  _seamless(g, k0, cols) {
    const P = g.attributes.position.array, N = g.attributes.normal.array, rows = P.length / 3 / cols;
    for (const r of [0, rows - 1]) {
      const k = k0 + r, a = Math.max(0, Math.min(this.px.length - 1, k) - 1), b = Math.min(this.px.length - 1, k + 1); if (b <= a || this.seam(k) || this.seam(k - 1)) continue; const ax = this.px[b] - this.px[a], ay = this.y[b] - this.y[a], az = this.pz[b] - this.pz[a];
      for (let c = 0; c < cols; c++) {
        const v = (r * cols + c) * 3, p = (r * cols + Math.max(0, c - 1)) * 3, q = (r * cols + Math.min(cols - 1, c + 1)) * 3, cx = P[q] - P[p], cy = P[q + 1] - P[p + 1], cz = P[q + 2] - P[p + 2];
        let nx = ay * cz - az * cy, ny = az * cx - ax * cz, nz = ax * cy - ay * cx; const l = Math.hypot(nx, ny, nz); if (l < 1e-6) continue; const f = (nx * N[v] + ny * N[v + 1] + nz * N[v + 2] < 0 ? -1 : 1) / l; N[v] = nx * f; N[v + 1] = ny * f; N[v + 2] = nz * f;
      }
    }
  }
  _road(k0) {
    const rows = CH + 1, pos = [], uv = [], idx = [], aE = [];
    for (let r = 0; r < rows; r++) {
      const k = Math.min(this.px.length - 1, k0 + r), th = this.th[k], nx = Math.cos(th), nz = -Math.sin(th), s = this.sAt(k);
      const L = this.lyK(k); const lot = L.lot > 0.05 ? 4 : 0; const oL = L.mL ? 4 : 0, oR = L.mR ? 4 : 0; aE.push(oL, L.eL + L.eR + lot + oR, L.eL + L.eR + oL, lot + oR);      // metres to the left and to the right edge (none where another road's asphalt goes on)
      for (const d of [L.eL, -L.eR]) { pos.push(this.px[k] + nx * d, this.y[k] + 0.03, this.pz[k] + nz * d); uv.push(-d / (2 * EDGE), s / 24); }
    }
    for (let r = 0; r < rows - 1; r++) { if (this.seam(k0 + r)) continue; const a = r * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    // where the line steps over at a seam the two rows stand askew to one another: the wedge between them on the outer side
    if (RT && RT.seams?.length) for (let r = 0; r < rows - 1; r++) if (this.seam(k0 + r)) {
      const s = this.sAt(k0 + r) + DS / 2, q = RT.seams.reduce((a, b) => (Math.abs(b.s - s) < Math.abs(a.s - s) ? b : a)), a = q.out ? k0 + r + 1 : k0 + r, b = q.out ? k0 + r : k0 + r + 1, w = -q.side, P = (k, d) => [this.px[k] + Math.cos(this.th[k]) * d, this.y[k] + 0.03, this.pz[k] - Math.sin(this.th[k]) * d], e = (k) => w * (w > 0 ? this.lyK(k).eL : this.lyK(k).eR), l = (this.px[a] - this.px[b]) * Math.cos(this.th[b]) - (this.pz[a] - this.pz[b]) * Math.sin(this.th[b]);
      const V = [[P(a, 0), 0], [P(a, e(a)), e(a)], [P(b, e(b)), e(b)], [P(b, l), l]], o = pos.length / 3, up = (V[1][0][2] - V[0][0][2]) * (V[2][0][0] - V[0][0][0]) - (V[1][0][0] - V[0][0][0]) * (V[2][0][2] - V[0][0][2]) > 0; for (const [p, d] of V) { pos.push(...p); uv.push(-d / (2 * EDGE), s / 24); aE.push(4, 4); } if (up) idx.push(o, o + 1, o + 2, o, o + 2, o + 3); else idx.push(o, o + 2, o + 1, o, o + 3, o + 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('aE', new THREE.Float32BufferAttribute(aE, 2)); g.setIndex(idx); g.computeVertexNormals(); this._seamless(g, k0, 2);
    return g;
  }
  // ------------------------------------------------------------ roadside: barriers, lamps, buildings, bridge and viaduct
  _zw(k) { return zoneW(this.sAt(k)); }
  // layout per centre-line sample, memoised (strips, plants, markings and rails all ask for the same samples)
  kapK(k) { return this.kap[Math.max(0, Math.min(this.kap.length - 1, k))]; }   // curvature per sample, precomputed
  lyK(k) {
    const s = this.sAt(k), key = Math.round(s / DS);
    let v = this._lyc ? this._lyc.get(key) : undefined;
    if (!v) { if (!this._lyc || this._lyc.size > 5000) this._lyc = new Map(); v = layout(s); this._lyc.set(key, v); }
    return v;
  }
  layout(s) { return layout(s); }
  groundTint(s) { const w = biomeW(s), c = [0, 0, 0]; BIOMES.forEach((b, i) => { for (let q = 0; q < 3; q++) c[q] += b.ground[q] * w[i]; }); return c; }
  forksNear(s) { const out = []; const b = Math.floor(s / FORKL); for (const bb of [b - 1, b, b + 1]) { const f = forkS(bb); if (f) out.push({ b: bb, ...f, choice: forkChoice(bb), names: forkNames(bb) }); } return out; }
  // materials made later (town buildings, signs) join the time-of-day pass through the holder group
  // Every material any stretch of road can need, made and handed over for compiling before the drive starts, so that
  // no new kind of scenery stops the game while its shader is being built. The holder itself is never drawn.
  warm() {
    if (this.warmed) return this.matHolder; this.warmed = true;
    warmUrban(this); warmLife(this); warmHighway(this); warmJunction(this); const w = warmScenic(this); this.registerMats([...routeWarm(this), landMat(this), facade()]);
    const eg = new THREE.BufferGeometry(), col = new THREE.Color(1, 1, 1);
    for (const m of [...w.inst, floraMat(), floraFar()]) { const o = new THREE.InstancedMesh(eg, m, 1); o.setColorAt(0, col); o.frustumCulled = false; this.matHolder.add(o); }
    this.matHolder.visible = false;
    return this.matHolder;
  }
  registerMats(list) { for (const m of list) { const o = new THREE.Mesh(new THREE.BufferGeometry(), m); o.frustumCulled = false; this.matHolder.add(o); } this.onMats?.(); }
  ublock(s, sg) { return ublock(s, sg); }
  btype(g, sg, k, N, kind) { return btype(g, sg, k, N, kind); }
  // what the land is like at s (for grazing animals and the ambient sound)
  zoneAt(s) {
    const z = zoneW(s), W = biomeW(s), ly = layout(s), snow = mixS(W, 'snow');
    return { open: z[Z.plains] > 0.8 && snow < 0.2 && ly.urb < 0.05 && ly.mot < 0.05, river: z[Z.canyon] + z[Z.bridge], town: z[Z.town] + z[Z.city], urb: ly.urb, snow, plains: z[Z.plains], motor: ly.mot, coast: z[Z.coast], stone: z[Z.stone] };
  }
  motorwaysNear(s) { const b = Math.floor(s / OB), out = []; for (const bb of [b - 1, b, b + 1]) { const m = motorway(bb); if (m) out.push(m); } return out; }
  // the same rule as the road layout uses (a rest area is dropped next to a fork) so buildings never stand on the road
  restAreasNear(s) { const b = Math.floor(s / RESTL), out = []; for (const bb of [b - 1, b, b + 1]) { const r = restArea(bb); if (r !== null && !forkClose(r)) out.push(r); } return out; }
  // wall offset on one side (+1 left, -1 right) at sample k / distance s
  railK(k, side) { const L = this.lyK(k); return side > 0 ? L.rL : L.rR; }
  railS(s, side) { const L = layout(s); return side > 0 ? L.rL : L.rR; }
  // a ribbon at lateral d following rows [r0, r1] through cross-section points [[hgt, dlat], ...] (drawn double-sided)
  _ribbon(k0, r0, r1, d, prof, list) {
    const pos = [], idx = [], n = prof.length;
    for (let r = r0; r <= r1; r++) {
      const k = Math.min(this.px.length - 1, k0 + r), th = this.th[k], nx = Math.cos(th), nz = -Math.sin(th);
      const d0 = typeof d === 'function' ? d(k) : d;
      for (const [hgt, dl] of prof) { const dd = d0 + dl; pos.push(this.px[k] + nx * dd, this.y[k] + hgt, this.pz[k] + nz * dd); }
    }
    for (let r = 0; r < r1 - r0; r++) if (!this.seam(k0 + r0 + r)) for (let c = 0; c < n - 1; c++) { const a = r * n + c, b = a + n; idx.push(a, b, a + 1, a + 1, b, b + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    if (idx.length) list.push(g.toNonIndexed());
  }
  _put(list, g, uv = false) { g = g.index ? g.toNonIndexed() : g; if (!uv) g.deleteAttribute('uv'); list.push(g); }
  // between this row and the next the line of the road steps over (an interchange, Route._lanes): nothing is drawn across
  seam(k) { return !!(RT && RT.sk && RT.sk.has(Math.round(this.sAt(k) / DS))); }
  // runs of rows where pred(zone weights) holds
  _runs(k0, pred) {
    const out = []; let st = -1;
    for (let r = 0; r <= CH; r++) {
      const ok = pred(this._zw(k0 + r), this.lyK(k0 + r), k0 + r);
      if (ok && st < 0) st = r;
      if (st >= 0 && (!ok || r === CH)) { const e = ok ? r : r - 1; if (e > st) out.push([st, e]); st = -1; }
    }
    return out;
  }
  // the light of a lamp on the road, w metres across: it lies in the slope of the road, or half of it would sink into the asphalt
  pool(s, d, w) {
    const c = this.at(s, d), a = this.yAt(s - w / 2), b = this.yAt(s + w / 2), g = new THREE.PlaneGeometry(w, w, 1, 2); g.rotateX(-Math.PI / 2); g.rotateY(c[3]); const P = g.attributes.position, f = Math.sin(c[3]), h = Math.cos(c[3]);
    for (let i = 0; i < P.count; i++) { const l = P.getX(i) * f + P.getZ(i) * h; P.setY(i, (l < 0 ? (c[1] - a) : (b - c[1])) * l / (w / 2) + 0.12); } g.translate(c[0], c[1], c[2]); return g;
  }
  _beam(list, a, b, w, h) {   // box from point a to point b
    const d = new THREE.Vector3().subVectors(b, a), L = d.length();
    const g = new THREE.BoxGeometry(w, h, L);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), d.normalize()));
    g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); this._put(list, g);
  }
  _box(list, s, d, w, h, dep, y0) {   // a road-aligned box (dep along the road) standing at (s, d)
    const t = [0, 0, 0, 0]; this.at(s, d, t);
    const g = new THREE.BoxGeometry(w, h, dep); g.rotateY(t[3]); g.translate(t[0], t[1] + y0 + h / 2, t[2]); this._put(list, g);
  }
  // rest area: the asphalt pocket between the road edge and the pushed-out wall
  _lot(k0) {
    const pos = [], uv = [], idx = []; let n = 0, prev = false;
    for (let r = 0; r <= CH; r++) {
      const k = Math.min(this.px.length - 1, k0 + r), ly = this.lyK(k), s = this.sAt(k);
      if (ly.lot < 0.05) { prev = false; continue; }
      const th = this.th[k], nx = Math.cos(th), nz = -Math.sin(th);
      for (const d of [-ly.eR + 0.05, -ly.rR + 0.2]) { pos.push(this.px[k] + nx * d, this.y[k] + 0.035, this.pz[k] + nz * d); uv.push(-d / (2 * EDGE), s / 24); }
      if (prev) { const a = (n - 1) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      prev = true; n++;
    }
    if (!idx.length) return null;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    return g;
  }
  *_side(k0) {
    const L = { steel: [], post: [], refl: [], concrete: [], fence: [], truss: [], lampPole: [], lampHead: [], pool: [], wall: [], roof: [], glass: [], white: [], yellow: [] };
    const tmp = [0, 0, 0, 0], tmp2 = [0, 0, 0, 0], V = (p) => new THREE.Vector3(p[0], p[1], p[2]);
    const wbeam = [[0.48, 0], [0.62, 0.06], [0.76, 0]];
    const rail = (side, add = 0) => (k) => side * (this.railK(k, side) + add);
    yield 'side';
    // W-beam guard rail: drop side in canyon and plains, both sides on the plain and on the motorway
    for (const [side, pred] of [[-1, (w, ly) => w[Z.canyon] + w[Z.plains] > 0.5 || ly.mot > 0.5 || ly.lot > 0.5], [1, (w, ly) => w[Z.plains] > 0.5 || ly.mot > 0.5]]) {
      for (const [r0, r1] of this._runs(k0, (w, ly, k) => pred(w, ly) && ly.p < 0.3 && w[Z.bridge] + w[Z.viaduct] < 0.5 && !(ly.fkO && ly.fkSide === side) && !(this.ix && ly.mot > 0.5 && this._ixOpen(k, side)))) {
        this._ribbon(k0, r0, r1, rail(side), wbeam.map(([h, b]) => [h, -side * b]), L.steel);
        for (let r = r0; r <= r1; r += 2) {
          const sv = this.sAt(k0 + r), d = side * (this.railK(k0 + r, side) + 0.12);
          this._box(L.post, sv, d, 0.12, 0.8, 0.12, 0);
          if (r % 12 === 0) this._box(L.refl, sv, d, 0.1, 0.12, 0.06, 0.62);
        }
      }
    }
    yield 'side';
    // canyon: delineator posts at the rock foot
    for (const [r0, r1] of this._runs(k0, (w, ly) => w[Z.canyon] > 0.5 && ly.mot < 0.5)) for (let r = r0; r <= r1; r++) {
      if ((k0 + r) % 12) continue; const sv = this.sAt(k0 + r), d = this.railK(k0 + r, 1) - 0.2;
      this._box(L.post, sv, d, 0.1, 1.0, 0.1, 0); this._box(L.refl, sv, d, 0.1, 0.12, 0.06, 0.8);
    }
    yield 'side';
    // divided road / motorway: New Jersey concrete median
    for (const [r0, r1] of this._runs(k0, (w, ly) => ly.mh > 0.55 && ly.p < 0.25)) {
      this._ribbon(k0, r0, r1, 0, [[0.03, -0.42], [0.28, -0.3], [0.82, -0.11], [0.82, 0.11], [0.28, 0.3], [0.03, 0.42]], L.concrete);
    }
    yield 'side';
    // bridge and viaduct: concrete parapets and the deck slab
    for (const [r0, r1] of this._runs(k0, (w) => w[Z.bridge] + w[Z.viaduct] > 0.5)) {
      for (const side of [1, -1]) this._ribbon(k0, r0, r1, rail(side), [[-1.7, side * 0.9], [-1.7, side * 0.3], [0.95, side * 0.3], [0.95, 0], [0.25, -side * 0.12], [0.02, -side * 0.5]], L.concrete);
      this._ribbonVar(k0, r0, r1, (k) => [[-1.7, this.railK(k, 1) + 0.9], [-1.7, -this.railK(k, -1) - 0.9]], L.concrete);
    }
    yield 'side';
    // bridge: steel through-truss on both sides, cross beams overhead, round piers down into the gorge
    for (const [r0, r1] of this._runs(k0, (w) => w[Z.bridge] > 0.5)) {
      for (const side of [1, -1]) {
        const dF = rail(side, 0.55);
        this._ribbon(k0, r0, r1, dF, [[5.6, -0.22], [5.6, 0.22], [6.05, 0.22], [6.05, -0.22], [5.6, -0.22]], L.truss);
        this._ribbon(k0, r0, r1, dF, [[0.95, -0.2], [0.95, 0.2], [1.3, 0.2], [1.3, -0.2], [0.95, -0.2]], L.truss);
        for (let r = r0; r < r1; r++) {
          if ((k0 + r) % 3) continue;
          const r2 = Math.min(r1, r + 3), s0 = this.sAt(k0 + r), s1 = this.sAt(k0 + r2);
          this.at(s0, dF(k0 + r), tmp); this.at(s1, dF(k0 + r2), tmp2);
          const a = V(tmp), b = V(tmp2), up = (p, h) => p.clone().setY(p.y + h);
          this._beam(L.truss, up(a, 1.1), up(a, 5.8), 0.3, 0.3);
          this._beam(L.truss, up((k0 + r) % 6 ? a : b, 1.2), up((k0 + r) % 6 ? b : a, 5.7), 0.2, 0.2);
          if ((k0 + r) % 6 === 0 && side > 0) { this.at(s0, rail(-1, 0.55)(k0 + r), tmp2); this._beam(L.truss, up(a, 5.85), up(V(tmp2), 5.85), 0.3, 0.45); }
        }
      }
      for (let r = r0; r <= r1; r++) {
        const sv = this.sAt(k0 + r); if (((sv % 40) + 40) % 40 >= DS) continue;
        const ly = this.lyK(k0 + r), sp = ly.eL > 10 ? [-ly.eL * 0.5, ly.eL * 0.5] : [0];
        for (const dd of sp) { this.at(sv, dd, tmp); const g = new THREE.CylinderGeometry(1.4, 2.0, 46, 10); g.translate(tmp[0], tmp[1] - 24.7, tmp[2]); this._put(L.concrete, g); }
      }
    }
    yield 'side';
    // viaduct: twin box piers under a cap beam every 45 m (wider apart under a motorway deck)
    for (const [r0, r1] of this._runs(k0, (w) => w[Z.viaduct] > 0.5)) for (let r = r0; r <= r1; r++) {
      const sv = this.sAt(k0 + r); if (((sv % 45) + 45) % 45 >= DS) continue;
      const e = this.lyK(k0 + r).eL, px = Math.max(4.2, e * 0.55);
      for (const side of [1, -1]) this._box(L.concrete, sv, side * px, 2.4, 36, 1.8, -37.5);
      this._box(L.concrete, sv, 0, 2 * px + 4, 1.4, 2.2, -3.1);
    }
    yield 'side';
    // town and city: railing along the pavement
    for (const [r0, r1] of this._runs(k0, (w, ly) => w[Z.town] + w[Z.city] > 0.5 && ly.lot < 0.5 && ly.urb < 0.05)) for (const side of [1, -1]) {
      this._ribbon(k0, r0, r1, rail(side), [[0.95, 0], [1.03, 0]], L.fence); this._ribbon(k0, r0, r1, rail(side), [[0.45, 0], [0.52, 0]], L.fence);
      for (let r = r0; r <= r1; r++) this._box(L.fence, this.sAt(k0 + r), rail(side)(k0 + r), 0.06, 1.03, 0.06, 0);
    }
    yield 'side';
    // street lamps (every 32 m, alternating sides) in towns, the city, on bridges and along the motorway
    for (const [r0, r1] of this._runs(k0, (w, ly) => (w[Z.town] + w[Z.city] + w[Z.bridge] + w[Z.viaduct] > 0.5 || ly.mot > 0.5) && ly.urb < 0.05)) for (let r = r0; r <= r1; r++) {
      const sv = this.sAt(k0 + r); if (((sv % 32) + 32) % 32 >= DS) continue;
      const ly = this.lyK(k0 + r);
      if (ly.p > 0.2) continue;
      const side = Math.floor(sv / 32) % 2 ? 1 : -1, rr = side > 0 ? ly.rL : ly.rR;
      this.at(sv, side * (rr + 0.35), tmp); this.at(sv, side * (rr - 2.2), tmp2);
      const base = V(tmp), top = base.clone().setY(base.y + 8.5), arm = V(tmp2).setY(tmp2[1] + 8.5);
      this._beam(L.lampPole, base, top, 0.18, 0.18); this._beam(L.lampPole, top, arm, 0.12, 0.12);
      const hd = new THREE.BoxGeometry(0.32, 0.14, 0.7); hd.rotateY(tmp[3]); hd.translate(arm.x, arm.y - 0.1, arm.z); this._put(L.lampHead, hd);
      this.at(sv, side * (rr - 3.2), tmp2);
      this._put(L.pool, this.pool(sv, side * (rr - 3.2), 13), true);
    }
    this._marks(k0, L);
    return L;
  }
  // a ribbon whose cross section is computed per sample (for profiles that span a varying width)
  _ribbonVar(k0, r0, r1, profAt, list) {
    const pos = [], idx = []; let n = 0;
    for (let r = r0; r <= r1; r++) {
      const k = Math.min(this.px.length - 1, k0 + r), th = this.th[k], nx = Math.cos(th), nz = -Math.sin(th), prof = profAt(k); n = prof.length;
      for (const [hgt, dd] of prof) pos.push(this.px[k] + nx * dd, this.y[k] + hgt, this.pz[k] + nz * dd);
    }
    for (let r = 0; r < r1 - r0; r++) if (!this.seam(k0 + r0 + r)) for (let c = 0; c < n - 1; c++) { const a = r * n + c, b = a + n; idx.push(a, b, a + 1, a + 1, b, b + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    if (idx.length) list.push(g.toNonIndexed());
  }
  // painted lines: they follow the lanes as the road widens, splits around a median or opens into the toll plaza
  _marks(k0, L) {
    const flat = (w) => [[0.045, -w / 2], [0.045, w / 2]];
    const sees = RT && RT.gores?.some((G) => Math.abs(G.q.s - this.sAt(k0 + CH / 2)) < G.n + 110) ? (fn, ly, k) => !overlaid(RT, this.sAt(k), fn(ly)) : () => true;      // (under the lanes of the road beside it a ramp has no paint)
    const solid = (fn, list, pred = () => true) => { for (const [r0, r1] of this._runs(k0, (w, ly, k) => pred(ly) && sees(fn, ly, k))) this._ribbon(k0, r0, r1, (k) => fn(this.lyK(k)), flat(0.14), list); };
    const dashed = (fn, list, pred) => {
      for (const [r0, r1] of this._runs(k0, (w, ly, k) => pred(ly) && sees(fn, ly, k))) for (let r = r0; r < r1; r++) if (((k0 + r) % 6 + 6) % 6 === 0) this._ribbon(k0, r, Math.min(r1, r + 2), (k) => fn(this.lyK(k)), flat(0.13), list);
    };
    const road = (ly) => ly.p < 0.3;
    // centre: double yellow on the two-way road, opening out into yellow median edge lines on divided stretches
    for (const sg of [1, -1]) {
      solid((ly) => sg * Math.max(0.13, ly.mh - 0.25), L.yellow, (ly) => road(ly) && ly.nar < 0.6 && !(ly.uni > 0.5) && !ly.gap);
      const three = (ly) => ly.nar > 0.3 && ly.nar < 0.7; if (sg > 0) dashed(() => 0, L.white, (ly) => road(ly) && ly.uni > 0.5 && !three(ly)); dashed(() => sg * 1.75, L.white, (ly) => road(ly) && ly.uni > 0.5 && three(ly));
      // coast road: white double line in the middle, yellow edge lines; the village street has no paint at all
      solid(() => sg * 0.12, L.white, (ly) => ly.nar >= 0.6 && ly.stone < 0.5 && !(ly.uni > 0.5));
      // lane lines (white, dashed) and edge lines (white, solid; dashed past a rest area entrance)
      dashed((ly) => sg * (ly.mh + 3.5), L.white, (ly) => road(ly) && ly.nar < 0.12);
      dashed((ly) => sg * (ly.mh + 7), L.white, (ly) => road(ly) && ly.l3 > 0.6); dashed((ly) => sg * (ly.mh + 10.5), L.white, (ly) => road(ly) && ly.l4 > 0.6);
      const edgeLine = (ly) => sg * (ly.mh + 7 - 3.4 * ly.nar + 3.5 * (ly.l3 + (ly.l4 || 0)) + 0.15);
      const bay = (ly) => (sg > 0 ? ly.vl : ly.vr) > 1.5;      // open towards a bay with a view
      // (a ramp has white ones, broken where it runs along the lanes of the road it leaves or joins)
      const mg = (ly) => { const v = sg > 0 ? ly.mL : ly.mR; return v && v < 3; }, slim = (ly) => ly.nar >= 0.6 && !(ly.uni > 0.5); if (RT) dashed(edgeLine, L.white, (ly) => road(ly) && mg(ly));
      solid(edgeLine, L.yellow, (ly) => slim(ly) && ly.stone < 0.5 && !bay(ly)); dashed(edgeLine, L.yellow, (ly) => slim(ly) && bay(ly));
      const open = (ly) => !(ly.fkO && ly.fkSide === sg) && !mg(ly);
      if (sg > 0) { solid(edgeLine, L.white, (ly) => road(ly) && open(ly) && !slim(ly) && !bay(ly)); dashed(edgeLine, L.white, (ly) => road(ly) && !slim(ly) && bay(ly)); }
      else { solid(edgeLine, L.white, (ly) => road(ly) && ly.lot < 1 && open(ly) && !slim(ly) && !bay(ly)); dashed(edgeLine, L.white, (ly) => road(ly) && (ly.lot >= 1 || (!slim(ly) && bay(ly)))); }
    }
  }
  // buildings: houses in towns, towers in the city; kept off the inside of tight bends
  _buildings(k0, L) {
    const tmp = [0, 0, 0, 0];
    const HOUSE = [[0.93, 0.88, 0.78], [0.95, 0.93, 0.88], [0.86, 0.74, 0.6], [0.92, 0.82, 0.66], [0.8, 0.84, 0.86], [0.96, 0.9, 0.82]];
    const TOWER = [[0.85, 0.9, 0.98], [0.75, 0.8, 0.86], [0.9, 0.88, 0.84], [0.7, 0.78, 0.82]];
    const block = (s0, d, along, dep, h, roof, out, tint) => {
      this.at(s0, d, tmp);
      const th = tmp[3], cx = tmp[0], cy = tmp[1], cz = tmp[2];
      const g = new THREE.BoxGeometry(dep, h, along).toNonIndexed();
      // facade UVs in metres (3 m per window tile); the roof samples the plain corner tile
      const uv = g.attributes.uv, P = g.attributes.position, Nn = g.attributes.normal, n = uv.count, col = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        const nx = Math.abs(Nn.getX(i)), ny = Math.abs(Nn.getY(i));
        const u = nx > 0.5 ? P.getZ(i) + along / 2 : P.getX(i) + dep / 2;
        if (ny > 0.5) uv.setXY(i, 0.1, 0.1); else uv.setXY(i, u / 3 + 0.001, (P.getY(i) + h / 2) / 3 + 0.001);
        const ao = 0.7 + 0.3 * Math.min(1, (P.getY(i) + h / 2) / 3);
        col.set([tint[0] * ao, tint[1] * ao, tint[2] * ao], i * 3);
      }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      g.rotateY(th); g.translate(cx, cy + h / 2 - 0.3, cz); out.push(g);
      if (roof) {
        const r = new THREE.CylinderGeometry(0.01, 0.75, 2.2, 4, 1); r.rotateY(Math.PI / 4); r.scale(dep * 0.96, 1, along * 0.96); r.rotateY(th); r.translate(cx, cy + h + 0.8, cz); this._put(L.roof, r);
      }
    };
    for (let r = 0; r < CH; r++) {
      const k = k0 + r, sv = this.sAt(k), w = this._zw(k);
      let ks = 0; for (let q = -20; q <= 20; q += 5) ks += this.kapK(k + q); ks /= 9;
      const room = (side) => (Math.sign(ks) === side && Math.abs(ks) > 1e-4 ? 0.75 / Math.abs(ks) : 1e9);
      if (w[Z.town] > 0.6) for (const side of [1, -1]) {
        if (((sv % 13) + 13) % 13 >= DS) continue;
        const slot = Math.floor(sv / 13), h0 = hash(slot * 3.1 + side * 7.7);
        if (h0 < 0.15) continue;
        const dep = 8 + h0 * 4, d = side * (this.railS(sv, side) + 4 + dep / 2 + h0 * 3);
        if (Math.abs(d) + dep / 2 > room(side)) continue;
        block(sv + 6.5, d, 9 + h0 * 3, dep, 3 * (2 + Math.floor(h0 * 2.99)), true, L.wall, HOUSE[Math.floor(hash(slot * 9.1 + side) * HOUSE.length)]);
      }
      if (w[Z.city] > 0.6) for (const side of [1, -1]) {
        if (((sv % 24) + 24) % 24 >= DS) continue;
        const slot = Math.floor(sv / 24), h0 = hash(slot * 5.3 + side * 2.9);
        const dep = 14 + h0 * 10, d = side * (this.railS(sv, side) + 6 + dep / 2 + hash(slot + 1) * 6);
        if (Math.abs(d) + dep / 2 > room(side)) continue;
        block(sv + 12, d, 18 + h0 * 4, dep, 3 * (7 + Math.floor(h0 * h0 * 26)), false, L.glass, TOWER[Math.floor(hash(slot * 4.7 + side) * TOWER.length)]);
      }
    }
  }
  _river(k0, side = RIVER) {
    const rows = CH + 1, pos = [], idx = [], col = [];
    for (let r = 0; r < rows; r++) {
      const k = Math.min(this.px.length - 1, k0 + r), th = this.th[k], nx = Math.cos(th), nz = -Math.sin(th);
      const zw = zoneW(this.sAt(k)); let wl = 0; for (let zi = 0; zi < ZONES.length; zi++) wl += zw[zi] * WL[ZONES[zi]];
      if (side[0] > 0) wl = Math.min(wl, zw[Z.bridge] * -42 + zw[Z.viaduct] * -36 + (1 - zw[Z.bridge] - zw[Z.viaduct]) * -60);
      const ly = this.lyK(k);
      for (const d0 of side) { const d = d0 + Math.sign(d0) * ((d0 > 0 ? ly.rL : ly.rR) - RAIL); pos.push(this.px[k] + nx * d, this.y[k] + wl, this.pz[k] + nz * d); }
      const wc = mixB(biomeW(this.sAt(k)), 'water'); col.push(...wc, ...wc);
    }
    for (let r = 0; r < rows - 1; r++) { const a = r * 2; if (side[0] < 0) idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); else idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
    return g;
  }
  _bushes(k0) {
    const list = [], tmp = [0, 0, 0, 0];
    for (let r = 0; r < CH; r += 3) {
      const s = this.sAt(k0 + r);
      if (hash(s * 0.37) < 0.45) { this.at(s, -RAIL - 3 - hash(s) * 12, tmp); const g = new THREE.IcosahedronGeometry(0.6 + hash(s + 1) * 0.9, 0); g.scale(1, 0.7, 1); g.translate(tmp[0], tmp[1] - (3 + hash(s) * 12) * 1.1 + 0.4, tmp[2]); list.push(g); }
      if (hash(s * 0.71 + 3) < 0.25) { this.at(s, RAIL + 1.6 + hash(s + 2) * 2, tmp); const g = new THREE.IcosahedronGeometry(0.5 + hash(s + 5) * 0.5, 0); g.scale(1, 0.65, 1); g.translate(tmp[0], tmp[1] + 0.6 + hash(s + 2) * 3, tmp[2]); list.push(g); }
    }
    return list.length ? mergeGeometries(list) : null;
  }
  // A piece of road is built in small steps. Far ahead the steps are spread over many frames (see _work), so building
  // never holds up a frame; right under the car all of them run at once.
  _buildChunk(ci) { const j = this._startChunk(ci); while (!j.gen.next().done); j.done = true; return j.grp; }
  _startChunk(ci) {
    const grp = new THREE.Group(); this.group.add(grp);
    const j = { ci, grp, done: false, gen: null }; grp.userData.job = j; j.gen = this._steps(ci, grp); return j;
  }
  *_steps(ci, grp) {
    const k0 = ci * CH + this.k0;
    if (RT && RT.ring) { yield* ringSteps(this, RT, grp, this.sAt(k0)); return; }
    if (RT) { yield* routeSteps(this, RT, grp, k0, this.sAt(k0), this.sAt(k0 + CH)); return; }
    const add = (g, m, shadow = true) => { if (!g) return; const mesh = new THREE.Mesh(g, m); mesh.receiveShadow = true; mesh.castShadow = shadow && this.opt.shadows; mesh.matrixAutoUpdate = false; mesh.renderOrder = ORDER.get(m) || 0; grp.add(mesh); };
    // big surfaces last, so whatever stands in front of them has already claimed its pixels
    const ORDER = this._order ??= new Map([[this.mats.gravel, 3], [this.mats.rock, 3], [this.mats.far, 4], [this.mats.road, 2]]);
    const merge = (list) => (list.length ? mergeGeometries(list) : null);
    add(this._road(k0), this.mats.road, false);
    yield 'road';
    const gl = this._strip(k0, 'left', 22, 'rock'), gr = this._strip(k0, 'right', 18, 'ground'); yield 'strips1';
    const gf = this._strip(k0, 'far', 30, 'far');
    const glg = this._strip(k0, 'lgap', 30, 'far'), grg = this._strip(k0, 'rgap', 30, 'ground');
    { const w = scenicW(this.sAt(k0) + CH); add(gl, w[0] + w[1] > 0.5 ? this.mats.gravel : this.mats.rock); } add(gr, this.mats.gravel, false); add(gf, this.mats.far, false); add(glg, this.mats.far, false); add(grg, this.mats.gravel, false);
    if (this.stub) this._carve([gl, gr, gf, glg, grg], this.stub);
    if (this.ix) this._carve([gl, gr, gf, glg, grg], this.ix, true);
    yield 'strips2';
    let fr = fieldRects(this, this.sAt(k0), this.sAt(k0 + CH));
    if (this.stub) { const st = this.stub; fr = fr.filter((r) => !(r.sg === st.side && r.s1 > st.sF - 60 && r.s0 < st.sF + STUB_LEN)); }
    if (this.ix) { const sX = this.ix.sX; fr = fr.filter((r) => r.s1 < sX - 320 || r.s0 > sX + 320); }
    { const im = this.flora.group(yield* this._plants(k0, [gl, gr, gf], fr)); if (im) grp.add(im); } yield 'plants merged';
    farmland(this, grp, k0, this.sAt(k0), this.sAt(k0 + CH), [gr, gl, grg, glg, gf], fr);
    if (!scenicNear(this.sAt(k0) + CH, -60)) { add(this._river(k0, RIVER), this.mats.water, false); add(this._river(k0, RIVER_L), this.mats.water, false); }
    yield 'farm';
    const L = yield* this._side(k0); yield 'side';
    this._buildings(k0, L); yield 'buildings';
    add(merge(L.steel), this.mats.rail); add(merge(L.post), this.mats.post); add(merge(L.refl), this.mats.refl, false);
    add(merge(L.concrete), this.mats.concrete); add(merge(L.truss), this.mats.truss); add(merge(L.fence), this.mats.post, false);
    add(merge(L.lampPole), this.mats.post); add(merge(L.lampHead), this.mats.lampHead, false); add(merge(L.pool), this.mats.pool, false);
    add(merge(L.wall), this.mats.house); add(merge(L.roof), this.mats.roof); add(merge(L.glass), this.mats.tower);
    add(merge(L.white), this.mats.paintW, false); add(merge(L.yellow), this.mats.paintY, false);
    add(this._lot(k0), this.mats.road, false);
    yield 'merge';
    // signs, the toll plaza and rest areas that fall in this piece of road
    const s0 = this.sAt(k0), s1 = this.sAt(k0 + CH);
    signsIn(this, s0, s1, grp); yield 'signs';
    for (const m of this.motorwaysNear((s0 + s1) / 2)) if (m[0] >= s0 && m[0] < s1) { buildPlaza(this, grp, m[0]); yield 'toll'; }
    for (const r of this.restAreasNear((s0 + s1) / 2)) if (r >= s0 && r < s1) { buildRest(this, grp, r); yield 'rest'; }
    yield* buildScenic(this, grp, k0, s0, s1, { gl, gr, grg, gf });
    yield 'scenic';
    yield* buildTown(this, grp, s0, s1); yield 'town';
    { const dm = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), gm = [gl, gr].filter(Boolean).map((g) => new THREE.Mesh(g, dm)); if ((!this.stub || s1 < this.stub.sF - 100 || s0 > this.stub.sF + STUB_LEN) && (!this.ix || Math.abs((s0 + s1) / 2 - this.ix.sX) > 500)) sheepHerd(this, grp, s0, s1, gm); }
  }

  // run unfinished pieces, the nearest to the car first, for a few milliseconds
  _work(ms, sMe) {
    const J = this.jobs; if (!J.length) return;
    for (let i = J.length - 1; i >= 0; i--) if (J[i].done || !J[i].grp.parent) J.splice(i, 1);      // finished, or dropped in the meantime
    if (J.length > 1) J.sort((a, b) => Math.abs((a.ci + 0.5) * CH * DS - sMe) - Math.abs((b.ci + 0.5) * CH * DS - sMe));
    const t = performance.now();
    while (J.length) {
      const j = J[0], near = Math.abs((j.ci + 0.5) * CH * DS - sMe) < 260;
      do { if (j.gen.next().done) { j.done = true; J.shift(); break; } } while (near || performance.now() - t < ms);
      if (!near && performance.now() - t >= ms) return;
    }
  }
  // sample indices are about to move: nothing may be left half built
  _finish() { for (const j of this.jobs) if (!j.done && j.grp.parent) { while (!j.gen.next().done); j.done = true; } this.jobs.length = 0; scenicWork(1e9); }
  _freeChunk(ci, g) {
    this.group.remove(g);
    for (const q of g.userData.crowd || []) if (q.id >= 0) { this.crowd.remove(q.id); q.id = -1; }
    for (const c of g.children.filter((c) => c.userData.parked)) g.remove(c);      // parked cars share the traffic models
    g.traverse((o) => {
      if (o.userData.flora) this.flora.drop(o); else if (o.isInstancedMesh) o.dispose();                                          // its per-instance buffers are not part of the geometry
      if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose();
      const mp = o.material && o.material.map; if (mp && mp.userData && mp.userData.c) { mp.dispose(); o.material.dispose(); }
    });
    this.chunks.delete(ci);
  }

  // ------------------------------------------------------------ per frame
  update(x, z, dt, me) {
    this._lastX = x; this._lastZ = z; if (RT && RT.roam) { RT.update(x, z, dt, this.sliceMs ?? 3); this.guide?.update(x, z, dt, Math.hypot(...RT.v) < 3 && !RT.job ? 6 : 1.5); }
    const L = this.locate(x, z);
    if (L.dist2 > 900) { const G = this.locate(x, z, -1); this.ni = G.k; } else this.ni = L.k;
    if (RT && RT.ring) { const q = RT.wrap(this); if (q) { L.s += q * LAP; L.k += q * LAP / DS; this.onEvent?.('lap', q); } }      // round once: the count of the metres starts again
    let s = this.sAt(this.ni);
    this._extend(s - 600, s + 1100);
    // ---- forks: keep the other branch of a nearby fork drawn; drive into it and it becomes the road
    this._forks(s, x, z);
    s = this.sAt(this.ni);
    // build out to just past the fog wall ahead (view = where the fog is solid), keep a shorter tail behind
    const V = this.view || 600, c0 = Math.floor((s - (RT ? V * 0.9 : Math.min(420, V * 0.75))) / (CH * DS)), c1 = Math.floor((s + V + 280) / (CH * DS));
    // chunk ids are relative to s = 0 so that prepending samples does not move them; far chunks a few per frame
    // missing chunks nearest first (ahead before behind); once running, one per frame plus the one under the car
    const need = [];
    for (let ci = c0; ci <= c1; ci++) if (!this.chunks.has(ci) && !(RT && !RT.ring && (ci < (RT.openA ? 0 : -4) || ci * CH * DS > RT.len + (RT.openB ? -CH * DS : 250)))) { const kk = ci * CH + this.k0; if (kk >= 0 && kk + CH < this.px.length) need.push(ci); }
    const cMe = Math.floor(s / (CH * DS));
    need.sort((a, b) => Math.abs(a - cMe) + (a < cMe ? 0.6 : 0) - Math.abs(b - cMe) - (b < cMe ? 0.6 : 0));
    for (const ci of need) {
      if (!this.started || Math.abs(ci - cMe) < 2) { this.chunks.set(ci, this._buildChunk(ci)); continue; }
      if (this.jobs.length > 1) break;
      const jb = this._startChunk(ci); this.chunks.set(ci, jb.grp); this.jobs.push(jb);
    }
    this._work(this.sliceMs ?? 3, s);
    if (this.land) this.land.update(x, z, (this.far || V) + 30, this.sliceMs ?? 3);
    this.flora.update(x, z, this.opt.shadows ? this.shade : null, this.opt.dens > 0.9 ? 1 : this.opt.dens > 0.5 ? 0.8 : 0.6);
    // the branch the driver turned into keeps drawing the road until the rebuilt road under and ahead of him is there
    if (this._ghost && [cMe, cMe + 1, cMe + 2].every((c) => this.chunks.has(c) && this.chunks.get(c).userData.job.done)) { this._ghost.dispose(); this._ghost = null; }
    this.started = true;
    // chunks past the fog wall are kept built (so nothing pops in) but not drawn: no draw calls, no shadow pass
    const sh = this.shade || { x, z, r: 14 }, shR = (sh.r + 14) ** 2;
    for (const [, g] of this.chunks) for (const m of g.children) {
      if (!m.geometry) {   // a group (sign, toll plaza, rest-area building, parked car, person): cull by its centre
        const c = m.userData.c || [m.position.x, m.position.z]; m.visible = this.noCull || Math.hypot(c[0] - x, c[1] - z) < V + 60;
        continue;
      }
      if (m.userData.cs === undefined) m.userData.cs = m.castShadow;
      if (this.noCull) { m.visible = true; m.castShadow = m.userData.cs; continue; }   // test hook
      let b = m.userData.box; if (!b) { m.geometry.computeBoundingBox(); b = m.userData.box = m.geometry.boundingBox; }
      const dx = Math.max(b.min.x - x, 0, x - b.max.x), dz = Math.max(b.min.z - z, 0, z - b.max.z);
      const d2 = dx * dx + dz * dz;
      m.visible = d2 < (V + 15) * (V + 15);
      // only what can reach the disc covered by the sun's shadow map goes through the shadow pass
      if (m.userData.cs) { const ex = Math.max(b.min.x - sh.x, 0, sh.x - b.max.x), ez = Math.max(b.min.z - sh.z, 0, sh.z - b.max.z); m.castShadow = ex * ex + ez * ez < shR; }
    }
    for (const [ci, g] of this.chunks) if (ci < c0 - 1 || ci > c1 + 1) this._freeChunk(ci, g);
    this.time = (this.time || 0) + dt;
    if (this.lights) this.lights.update(dt, { x, z }); this._traffic(dt, me, s); if (this.cars && me) this.cars.update(dt, { x, z, y: this.yRef ?? this.yAt(s), speed: me.speed }, this.obs); if (this.walkers && me) this.walkers.update(dt, { x, z }); if (RT && RT.city) this._where(x, z, L);
    // toll plazas and rest areas: barriers, screens, people; their fixed obstacles near the car join the collision list
    const meL = me ? L : null;
    for (const [, g] of this.chunks) {
      for (const t of g.userData.ticks || []) t(dt, me, meL);
      for (const o of g.userData.statics || []) if (Math.abs(o.x - x) < 25 && Math.abs(o.z - z) < 25) this.obs.push(o);
    }
    this.crowd.commit();
    if (!this.jobs.length) scenicWork(this.sliceMs ?? 3);
    // the sea and the mountains behind the coast road
    { const g = scenicNear(s, 900), q = g && g.segs.find((e) => e.kind === 'coast' && s > e.s0 - 900 && s < e.s1 + 900);
      if (this.backdrop && (!q || this.backdrop.seg !== q)) { this.backdrop.dispose(); this.backdrop = null; }
      if (q && !this.backdrop && this.sAt(this.px.length - 1) > Math.min(q.s1, s + 1000)) this.backdrop = new Backdrop(this, q);
      this.sea.update(x, z, dt, RT ? RT.anySea && Math.max(RT.seaAt(s), RT.seaAt(s - 700), RT.seaAt(s + 700)) > 0 : !!q); }
    if (this.stub && this.stub.nose && Math.abs(this.stub.nose.x - x) < 25 && Math.abs(this.stub.nose.z - z) < 25) this.obs.push(this.stub.nose);
    if (this.ix) for (const o of this.ix.statics) if (Math.abs(o.x - x) < 25 && Math.abs(o.z - z) < 25) this.obs.push(o);
    if (this.far2) this.far2.update(RT, s, dt, V);
    if (RT && me) this._recentre(x, z);
    return L;
  }
  // lower the road's terrain where the branch runs (it shares the main road's height profile)
  _carve(geos, st, all) {
    const bb = st.bb || [-1e9, 1e9, -1e9, 1e9], [x0, x1, z0, z1] = bb;
    for (const g of geos) {
      if (!g) continue;
      const P = g.attributes.position; let hit = false;
      for (let i = 0; i < P.count; i++) {
        const x = P.getX(i), z = P.getZ(i); if (x < x0 || x > x1 || z < z0 || z > z1) continue;
        if (all && Math.hypot(x - st.B[0], z - st.B[2]) > 780) continue;
        const q = st.dist(x, z); if (!q || q.d > 28) continue;
        const t = q.y - 0.14 - Math.max(0, q.d - 8.6) * 0.2;
        if (P.getY(i) > t) { P.setY(i, t); hit = true; }
      }
      if (hit) { P.needsUpdate = true; g.computeVertexNormals(); }
    }
  }
  _ixOpen(k, side) { const s = this.sAt(k); if (Math.abs(s - this.ix.sX) > 380) return false; const p = this.at(s, side * (this.railK(k, side) + 0.12)); return this.ix.railOpen(p[0], p[2], p[1]); }
  _forks(s, x, z) {
    // which fork is close (the split within ~1.3 km either way)
    let want = null;
    for (const f of this.forksNear(s)) if (s > f.sF - 1350 && s < f.sF + STUB_LEN + 200 && (!want || Math.abs(s - f.sF) < Math.abs(s - want.sF))) want = f;
    if (this.stub && (!want || want.b !== this.stub.b || -want.choice !== this.stub.c)) { this.stub.dispose(); this.stub = null; }
    if (want && !this.stub) {
      // the road itself has to reach past the split first: the branch starts from the road's centre line at the
      // split (built too early, it used to start from wherever the road data ended, a few hundred metres short)
      this._extend(this.sAt(0), want.sF + STUB_LEN + 60);
      this.stub = new Stub(this, want.b, -want.choice);
      // chunks around the split that were built without knowing about the branch: rebuild them
      this._dropChunks(want.sF - 120, want.sF + STUB_LEN);
    }
    // the interchange near a motorway stretch
    const ixs = ixNear(s), wantIx = ixs !== null && Math.abs(s - ixs) < 1300 ? ixs : null;
    if (this.ix && this.ix.sX !== wantIx) { this.ix.dispose(); this.ix = null; }
    if (wantIx !== null && !this.ix && this.sAt(this.px.length - 1) > wantIx + 400 && this.sAt(0) < wantIx - 400) { this.ix = new Interchange(this, wantIx); this._dropChunks(wantIx - 450, wantIx + 450); }
    if (!this.stub) return;
    // committed to the branch: well past the split and nearer its centre line than the road's
    const S = this.stub.locate(x, z);
    if (S && S.s > 40 && S.s < STUB_LEN - 20 && Math.abs(S.d) < EDGE + 1) {
      const L = this.locate(x, z);
      // only once really past the split, on the branch's side, and clearly nearer the branch
      if (L.s > this.stub.sF + 40 && Math.sign(L.d) === this.stub.side && Math.abs(S.d) + 2 < Math.abs(L.d)) this._switchFork();
    }
  }
  _dropChunks(sA, sB) {
    for (const [ci, g] of this.chunks) {
      const a = ci * CH * DS, b = a + CH * DS;
      if (b > sA && a < sB) this._freeChunk(ci, g);
    }
  }
  // the branch becomes the road: the centre line from the split on is generated again along it, the chunks past
  // the split are rebuilt, the old road becomes the branch, traffic that was out there is sent elsewhere
  _switchFork() {
    const st = this.stub, sF = st.sF;
    setForkChoice(st.b, st.c);
    const kF = Math.max(1, Math.floor(sF / DS) + this.k0);
    for (const a of [this.px, this.pz, this.th, this.y, this.kap]) a.length = Math.min(a.length, kF + 1);
    this._lyc = null; this._ub = null;
    this._dropChunks(sF - 100, 1e9);
    if (this._ghost) this._ghost.dispose();
    this._ghost = st; this.stub = null;
    this._extend(sF - 10, sF + 1400);
    const L = this.locate(this._lastX ?? 0, this._lastZ ?? 0, -1); this.ni = L.k;
    for (const c of this.traffic) if (c.obj && (c.s > sF - 20 || c.dyn)) { this._spawn(c, this.sAt(this.ni), true); c.s += 120; }
    this.onEvent?.('fork', { c: st.c, names: forkNames(st.b) });
  }
  // a road from the map (route.js), or null for the endless one
  // keep the zero point of the world within reach of the car (see Route.shift); moves everything that is built with it
  _recentre(x, z) {
    if (RT.ring || Math.max(Math.abs(x), Math.abs(z)) < STEP * 0.8 || this.jobs.length || this.land.job || scenicNear(this.sAt(this.ni), 1100)) return; if (RT.roam) { RT.pause = true; if (RT.job) return; RT.pause = false; }
    const dx = Math.round(x / STEP) * STEP, dz = Math.round(z / STEP) * STEP; scenicWork(1e9); RT.shift(dx, dz); this.land.shift(dx, dz);
    if (!RT.roam) for (let k = 0; k < this.px.length; k++) { this.px[k] -= dx; this.pz[k] -= dz; }
    for (const g of this.chunks.values()) {
      for (const m of g.children) { m.position.x -= dx; m.position.z -= dz; if (!m.matrixAutoUpdate) m.updateMatrix(); m.matrixWorldNeedsUpdate = true; if (m.userData.box) m.userData.box = m.userData.box.clone().translate(new THREE.Vector3(-dx, 0, -dz)); else if (m.geometry) { m.geometry.computeBoundingBox(); m.userData.box = m.geometry.boundingBox.clone().translate(new THREE.Vector3(-dx, 0, -dz)); } if (m.userData.c) m.userData.c = [m.userData.c[0] - dx, m.userData.c[1] - dz]; }
      for (const o of g.userData.statics || []) { o.x -= dx; o.z -= dz; }
    }
    for (const c of this.traffic) { c.x -= dx; c.z -= dz; } this.cars?.shift(dx, dz); this.flow?.shift(dx, dz);
    this.onEvent?.('shift', { dx, dz });
  }
  // rt: a Route, a Roam (free roam: no road of its own; it lies far away, so that nothing ever is on it), or null for the endless road
  setRoute(rt, s = 24) {
    this._finish(); for (const [ci, g] of [...this.chunks]) this._freeChunk(ci, g); if (this.flow) { this.flow.dispose(); this.flow = null; this.traffic = this.own; } if (this.row) { this.row.end(); this.row = null; }
    for (const k of ['stub', 'ix', '_ghost', 'backdrop', 'land', 'far2', 'cars', 'walkers', 'lights', 'guide']) { this[k]?.dispose(); this[k] = null; } this.off = null; this.yRef = undefined;
    if (RT && RT !== rt) RT.more?.close(); RT = this.route = rt; FCACHE = new Map(); RCACHE.clear(); MCACHE.clear(); SCACHE = new Map(); FCH.clear(); this._lyc = null; this._ub = null; this.startS = s; this.started = false; if (rt && !rt.roam) { const p = rt.pos(s), dx = Math.round(p[0] / STEP) * STEP, dz = Math.round(p[1] / STEP) * STEP; if (dx || dz) rt.shift(dx, dz); } this._meS = undefined;
    if (!rt || rt.roam) eifel(false);
    if (rt && rt.roam) {
      const n = 8; this.k0 = 0; this.px = new Array(n).fill(FAR); this.pz = Array.from({ length: n }, (_, k) => FAR + k * DS); this.th = new Array(n).fill(0); this.y = new Array(n).fill(SEA); this.kap = new Array(n).fill(0); this.land = new RouteLand(this, rt); const k = this.opt.dens ?? 1;
      this.cars = new StreetCars(this, rt, { park: Math.round(4 + 10 * k), move: 0 }); this.walkers = new Walkers(this, rt, Math.round(5 + 11 * k)); this.off = { t: 0, name: '', guide: null, way: null, edge: 0 }; this.guide = new GuideSigns(this, rt); this.lights = new RoamLights(this.group, rt.city.signals, rt, this.mats);
      for (const c of this.traffic) { if (c.obj) c.obj.root.visible = false; c.x = 1e9; } this.own = this.traffic; const F = this.flow = new Flow(this, rt); this.traffic = F.L; this.far2 = { mesh: F.mesh, update() {}, dispose() {} };
    } else if (rt) {
      const E = rt.ring ? 900 : 600, n = Math.round(rt.len / DS) + 1; this.k0 = E; for (const a of ['px', 'pz', 'th', 'y', 'kap']) this[a] = new Array(n + 2 * E);
      for (let k = 0; k < n + 2 * E; k++) { const s = (k - E) * DS, p = rt.pos(s); this.px[k] = p[0]; this.pz[k] = p[1]; this.th[k] = rt.heading(s); this.y[k] = rt.elev(s); this.kap[k] = rt.curvature(s); }
      if (rt.ring) warmRing(this); eifel(!!rt.ring); this.land = new (rt.ring ? RingLand : RouteLand)(this, rt); if (rt.others.length) this.far2 = new SideTraffic(this.group, 48); if (rt.city) { const k = this.opt.dens ?? 1; this.cars = new StreetCars(this, rt, { park: Math.round(4 + 10 * k), move: Math.round(3 + 5 * k) }); this.walkers = new Walkers(this, rt, Math.round(5 + 11 * k)); this.lights = new Lights(this.group, rt.city.signals, rt, this.mats); }
    } else this._seed();
    if (rt && !rt.roam) this.row = new Row(this, rt); this.ni = this.k0; for (const c of this.traffic) { c.k = undefined; c.seen = false; this._spawn(c, this.startS, true); }
  }
  biomeHere() { if (RT) return ''; return biomeName(this.sAt(this.ni)); }
  zoneHere() {
    if (RT && RT.roam) { const q = RT.whereName(); return q && q.in ? q.name : null; }
    if (RT) { const q = this.sAt(this.ni); if (RT.inTunnel(q)) return 'Tunnel'; let b = null; for (const p of RT.places) if (Math.abs(p.s - q) < 420) b = p; return b && b.name; }
    const s = this.sAt(this.ni), n = this.zoneName(s); if (n !== ZNAME.stone) return n;
    const g = scenicNear(s, 0), q = g && g.segs.find((e) => e.kind === 'stone' && s > e.s0 - SEAM && s < e.s1 + SEAM); if (!q) return n;
    const t = STYLES[q.style]; return q.snow ? 'Snowy ' + (q.style === 1 ? t : t[0].toLowerCase() + t.slice(1)) : t;
  }
  zoneName(s, th = 0.6) { const w = zoneW(s); let b = 0; for (let i = 1; i < w.length; i++) if (w[i] > w[b]) b = i; return w[b] > th ? ZNAME[ZONES[b]] : null; }
  // ---- town streets: they lie beside the road, so what is under a wheel or in the way there is asked of the town (city.js)
  _on(L, a = 0) {
    if ((RT.openA && L.s < 0) || (RT.openB && L.s > RT.len)) return false; const l = RT.lf && this.yRef !== undefined ? RT.lift(L.s) : 0;
    return !(l > 0.3 && a > 0 && this.yRef < this.yAt(L.s) - Math.max(0.2, l * 0.4));      // below, beside the ramp of his road
  }
  _cityY(x, z, L) {
    const yr = this.yRef, ly = layout(L.s, this._lyC || (this._lyC = {})), sg = L.d >= 0 ? 1 : -1, a = Math.abs(L.d), e = sg > 0 ? ly.eL : ly.eR, h = sg > 0 ? ly.rL : ly.rR, y = this.yAt(L.s), on = this._on(L, a) && (yr === undefined || Math.abs(y - yr) < 3.2), soft = on && RT.soft(L.s);
    if (on && a <= (soft ? e : h)) return null; const st = RT.city.street(x, z, yr ?? null); if (st && st.t < 0) return st.q.r.sm ? hug(RT, x, z, st.y) : st.y; const w = on ? peelAt(RT, L.s, sg) : null; if (w && w[0] > 0 && w[0] < 2.6 && a < RT.asph(L.s) + w[0] + 0.2) return y; if (soft && a < e + 2) return y + 0.12 * Math.min(1, (a - e) / 0.3); if (st) return st.y;
    if (yr === undefined && this._on(L, a) && a <= h) return null; return RT.ground(x, z, 2) + 0.03;
  }
  _cityWall(cx, cz, r, L) {
    if (RT.roam) {      // free roam: houses, the lining of a tunnel, the parapet of a bridge, water. Nothing else stops anyone
      const yr = this.yRef ?? null, st = RT.city.street(cx, cz, yr, 4.6); if (st && st.q.tn) { const o = Math.abs(st.lat) + r - (st.q.w - 0.35), g = Math.sign(st.lat); return o > 0 ? [-st.q.cs * g, st.q.sn * g, o] : null; }
      if (st && st.q.br) { const o = Math.abs(st.lat) + r - (st.q.w - 0.35), g = Math.sign(st.lat); if (o > 0 && o < r + 0.8 && !deckOpen(RT, st.q.r, st.q.i + st.al / 8, g)) return [-st.q.cs * g, st.q.sn * g, o]; return null; }
      if (st && st.q.ra > 0.8 && st.t > -r - 0.5) { const R = st.q.r, g = Math.sign(st.lat) || 1, w = R.hw + (R.ramp || R.cls === 'trunk' ? 0.5 : WALK), o = Math.abs(st.lat) + r - w; if (o > 0 && o < r + 0.8 && !covered(RT, cx + st.q.cs * g * (r + 0.4), cz - st.q.sn * g * (r + 0.4), st.y, st.q.id, false, 1.1, 1.3)) return [-st.q.cs * g, st.q.sn * g, o]; }
      return RT.city.hit(cx, cz, r) || (st && st.t < 0.5 ? null : RT.shore(cx, cz, r));
    }
    const yr = this.yRef, C = RT.city, ly = layout(L.s, this._lyC || (this._lyC = {})), sg = L.d >= 0 ? 1 : -1, a = Math.abs(L.d), h = sg > 0 ? ly.rL : ly.rR, on = this._on(L, a) && (yr === undefined || Math.abs(this.yAt(L.s) - yr) < 3.2), pg = partedAt(RT, L.s, sg), wl = pg && pg[0] < 3 && pg[1] > 0.12 ? (sg > 0 ? ly.eL : ly.eR) + Math.max(0.2, Math.min(WALK, pg[0] - 0.35)) : 0, b = C.hit(cx, cz, r), th = this.th[Math.min(this.th.length - 1, L.k)], X = Math.cos(th) * sg, Z = -Math.sin(th) * sg;
    // a branch that has parted from the ramp of a bridge: the wall between the two, from above and from below
    if (wl && yr !== undefined && L.s > 0 && L.s < RT.len) { if (on && a < wl + 1) { const o = a + r - wl; if (o > 0) return [-X, -Z, o]; } else if (!on && a > wl - 1 && yr < this.yAt(L.s) + 1) { const o = wl + 0.25 + r - a; if (o > 0) return [X, Z, o]; } }
    if (!on || a > h + 1.3) { if (b) return b; const st = C.street(cx, cz, yr ?? null, 4.6);
      // up in the town beside an open underpass: the parapet; on top of its roof: the edge of it
      if (RT.snk && yr !== undefined && this._on(L) && yr > this.yAt(L.s) + 3.2 && a < h + 1.2 + r && !(st && st.t < 0.5) && RT.depth(L.s) > 1) { const t = RT.inTunnel(L.s); if (!t) { const e = a < h - 2 && RT.under.find((q) => L.s > q[0] - 7 && L.s < q[1] + 7); if (!e) return [X, Z, h + 1.2 + r - a]; const f = L.s < e[0] ? 1 : -1; return [Math.sin(th) * f, Math.cos(th) * f, (f > 0 ? e[0] - L.s : L.s - e[1]) + r]; } const g = Math.min(L.s - t[0], t[1] - L.s); if (g < r + 0.9 && a < h) { const f = L.s - t[0] < t[1] - L.s ? 1 : -1; return [Math.sin(th) * f, Math.cos(th) * f, r + 0.9 - g]; } }
      if (st && st.q.ra > 0.8 && st.t > -r - 0.5) { const R = st.q.r, g = Math.sign(st.lat) || 1, w = R.hw + (R.ramp || R.cls === 'trunk' ? 0.5 : WALK), o = Math.abs(st.lat) + r - w; if (o > 0 && o < r + 0.8 && !covered(RT, cx + st.q.cs * g * (r + 0.4), cz - st.q.sn * g * (r + 0.4), st.y, st.q.id, false, 1.1, 1.3)) return [-st.q.cs * g, st.q.sn * g, o]; }
      if (st && st.q.br) { const o = Math.abs(st.lat) + r - (st.q.w - 0.35), g = Math.sign(st.lat); if (o > 0 && o < r + 0.8 && !deckOpen(RT, st.q.r, st.q.i + st.al / 8, g)) return [-st.q.cs * g, st.q.sn * g, o]; } else if (st && st.q.r.city && st.t > 0.5) { const g = Math.sign(st.lat), i = Math.floor(st.q.i + st.al / 8), f = C.fence(st.q.r, i, g); if (f) { const a0 = st.q.r.hw + WALK + 0.35, a1 = a0 + (f === 2 ? 0.24 : 0.85), q = Math.abs(st.lat); if (q < (a0 + a1) / 2) { if (q + r > a0) return [-st.q.cs * g, st.q.sn * g, q + r - a0]; } else if (q - r < a1) return [st.q.cs * g, -st.q.sn * g, a1 - q + r]; } } return null; }
    if (b) return b; for (const o of RT.noses || []) { if (Math.abs(o.s - L.s) > 14 || o.sg !== sg) continue; const f = (L.s - o.s) * o.q, w = a - o.d; if (f < 0 || f > (o.deck ? 1.5 : 10.2)) continue; const t = 0.42 + r - Math.abs(w); if (t > 0) { if (f < 1) return [-Math.sin(th) * o.q, -Math.cos(th) * o.q, Math.min(0.5, f + 0.2)]; const g = w >= 0 ? 1 : -1; return [X * g, Z * g, t]; } }
    const free = RT.soft(L.s) || streetOpen(RT, L.s, sg) || besideAt(RT, L.s, sg) > 1; if (free && RT.upS && rise(RT, L.s) > 0.8 && besideAt(RT, L.s, sg) < 2) { const o = a + r - (sg > 0 ? ly.eL : ly.eR) - WALK; if (o > 0 && o < r + 1 && !covered(RT, cx + X * (r + 0.4), cz + Z * (r + 0.4), this.yAt(L.s), -1, true, 1.1, 1.3)) return [-X, -Z, o]; }
    if (!free && a > h) { if (h + r - a <= 0) return null; const st = C.street(cx, cz, yr ?? null, 4.6); return st && st.q.r.peel && st.t < -0.8 ? null : [X, Z, h + r - a]; } if (!free) return undefined;
    if (ly.mh > 0.55 && ly.p < 0.25 && !ly.gap) { const o = 0.45 + r - a; if (o > 0) return [X, Z, o]; } return null;
  }
  // off the route? what street one is on, and which way it is back
  _where(x, z, L) {
    const ly = layout(L.s, this._lyC || (this._lyC = {})), a = Math.abs(L.d), pe = peelAt(RT, L.s, L.d), on = this._on(L, a) && a < (L.d >= 0 ? ly.rL : ly.rR) + 2.2 + (pe && pe[0] < 2.6 ? Math.max(0, pe[0] + 2 * pe[1].hw - 1) : 0) && (this.yRef === undefined || Math.abs(this.yAt(L.s) - this.yRef) < 3.2); if (on) { this.off = null; return; }
    const st = RT.city.street(x, z, this.yRef ?? null, 40), o = this.off || (this.off = { t: 0, name: '', guide: null, way: null }); o.lost = !st; o.edge = st ? st.t : 99; if (RT.roam) { if (st) { const r = st.q.r; o.cls = r.cls; o.ramp = r.ramp; o.name = r.name || ''; o.v = r.v ? r.v[!r.one && RT.v[0] * Math.sin(r.th[st.q.i]) + RT.v[1] * Math.cos(r.th[st.q.i]) < -1 ? 1 : 0] : 0; } return; } if (!st) { o.guide = null; o.way = null; return; } o.cls = st.q.r.cls; o.name = st.q.r.name || ''; const g = RT.city.guide(st); o.guide = g && { d: g.d, s: g.s, aim: [g.aim[0], g.aim[1]] }; if (!(this._wt > 0)) { this._wt = 12; o.way = g ? RT.city.way(st, 70) : null; } this._wt--;
  }
  height(x, z) {
    if (RT && RT.ring) return RT.height(this, x, z);
    const L = this.locate(x, z); if (RT && RT.city) { const y = this._cityY(x, z, L); if (y !== null) return y; }
    // on the other branch of a fork: its own surface (the nearest point of the main road is elsewhere along it)
    if (this.stub) { const S = this.stub.locate(x, z); if (S && S.s > -2 && Math.abs(S.d) < Math.abs(L.d)) return this.stub.heightAt(S.s); }
    if (this.ix) { const yM = this.yAt(L.s), ly = layout(L.s, this._lyH || (this._lyH = {})), on = Math.abs(L.d) < (L.d > 0 ? ly.rL : ly.rR); const h = this.ix.heightAt(x, z, yM, on, this.yRef); if (h !== null) return h; }
    const f = L.s / DS + this.k0, k = Math.max(0, Math.min(this.y.length - 2, Math.floor(f))), t = f - k; return this.y[k] + (this.y[k + 1] - this.y[k]) * Math.min(1, Math.max(0, t)); }
  wallDist(x, z) {
    if (RT && RT.ring) return RT.room(this.locate(x, z));
    const L = this.locate(x, z); if (RT && RT.city && (this.off || RT.soft(L.s))) return 6; const ly = layout(L.s, this._lyW || (this._lyW = {})), sg = L.d >= 0 ? 1 : -1;
    let d = (sg > 0 ? ly.rL : ly.rR) - Math.abs(L.d);
    if (ly.mh > 0.55 && ly.p < 0.25 && !ly.gap) d = Math.min(d, Math.abs(L.d) - 0.45);
    return d;
  }
  // outer walls follow the road width (and open around a rest area); a divided road adds the median barrier
  wall(cx, cz, r) {
    if (RT && RT.ring) return RT.wall(this, cx, cz, r);
    const L = this.locate(cx, cz); if (RT && RT.city) { const q = this._cityWall(cx, cz, r, L); if (q !== undefined) return q; }
    if (RT) { const o = Math.max(-40 + r - L.s, L.s + r - (RT.len + 160)); if (o > 0) { const t = this.th[Math.min(this.th.length - 1, L.k)], q = L.s < RT.len / 2 ? 1 : -1; return [Math.sin(t) * q, Math.cos(t) * q, o]; } }      // the ends of the road
    if (this.stub && L.s > this.stub.sF - 40) {
      const S = this.stub.locate(cx, cz);
      if (S && S.s > -5 && Math.abs(S.d) < Math.abs(L.d)) return this.stub.wall(cx, cz, r);
      if (S && S.s > 0 && Math.sign(L.d) === this.stub.side && L.s < this.stub.sF + this.stub.gore) return null;   // in the split, toward the branch: open
    }
    const ly = layout(L.s, this._lyW || (this._lyW = {})), sg = L.d >= 0 ? 1 : -1;
    const k = Math.min(this.th.length - 1, L.k), th = this.th[k];
    // a cloverleaf: on one of its roads, its barriers; on the motorway, the barrier opens where a ramp joins
    if (this.ix) {
      const yM = this.yAt(L.s), on = Math.abs(L.d) < (sg > 0 ? ly.rL : ly.rR), q = this.ix.pick(cx, cz, yM, on, this.yRef);
      if (q) return this.ix.wallOn(q, cx, cz, r);
    }
    const over = Math.abs(L.d) + r - (sg > 0 ? ly.rL : ly.rR);
    if (over > 0) {
      if (this.ix) { const p = this.at(L.s, sg * (sg > 0 ? ly.rL : ly.rR)); if (this.ix.railOpen(p[0], p[2], p[1])) return null; }
      return [-Math.cos(th) * sg, Math.sin(th) * sg, over];
    }
    if (ly.mh > 0.55 && ly.p < 0.25 && !ly.gap) { const o2 = 0.45 + r - Math.abs(L.d); if (o2 > 0) return [Math.cos(th) * sg, -Math.sin(th) * sg, o2]; }
    if (ly.urb > 0.5) {
      // town blocks: rectangles in (s, d) — the front row has side streets every 48 m, the back row is continuous
      const a = Math.abs(L.d) - ly.eL, fx = Math.sin(th), fz = Math.cos(th), lx = Math.cos(th) * sg, lz = -Math.sin(th) * sg;
      const box = (s0, s1, d0, d1) => {
        const cs = Math.max(s0, Math.min(s1, L.s)), cd = Math.max(d0, Math.min(d1, a)), ds = L.s - cs, dd = a - cd, q = Math.hypot(ds, dd);
        if (q >= r) return null;
        if (q > 1e-4) return [(fx * ds + lx * dd) / q, (fz * ds + lz * dd) / q, r - q];
        // centre inside: out through the nearest face
        const o = [[L.s - s0 + r, -fx, -fz], [s1 - L.s + r, fx, fz], [a - d0 + r, -lx, -lz], [d1 - a + r, lx, lz]].sort((p, q2) => p[0] - q2[0])[0];
        return [o[1], o[2], o[0]];
      };
      const kc = Math.floor((a - UA0) / UROW);
      for (let k = Math.max(0, kc - 1); k <= kc + 1; k++) {
        const d0 = UA0 + k * UROW, d1 = d0 + UDEP;
        for (const ds of [0, -UB, UB]) {
          const b2 = ublock(L.s + ds, sg), U = this.urbCell(b2.s0 + USW + 1, sg);
          if (!U || k >= U.N || OPEN[btype(b2.g, sg, k, U.N, U.kind)]) continue;
          const h = box(k === U.N - 1 ? b2.s0 : b2.s0 + USW, b2.s0 + UB, d0, d1); if (h) return h;
        }
      }
    }
    return null;
  }
  // a town cell is built only where the town is fully there over the whole 48 m; how many rows deep it goes and
  // what kind of settlement it is come from the narrowest point of the cell
  urbCell(s, sg) {
    const b = ublock(s, sg), key = b.g * 2 + (sg > 0 ? 1 : 0);
    if (!this._ub) this._ub = new Map();
    let v = this._ub.get(key);
    if (v === undefined) {
      const L = [layout(b.s0), layout(b.s0 + UB / 2), layout(b.s0 + UB)];
      v = L.every((l) => l.urb > 0.99) ? { N: Math.max(1, Math.min(4, Math.floor((Math.min(...L.map((l) => l.uW)) + 3) / UROW + 1e-6))), kind: L[1].kind } : null;
      this._ub.set(key, v); if (this._ub.size > 4000) this._ub.clear();
    }
    return v;
  }
  urbBlock(s, sg) { return !!this.urbCell(s, sg); }
  // how far the camera may swing out sideways before it would sit inside the rock / past the rail
  camLimit(s, d) { if (RT && (RT.roam || RT.ring)) return 1e9; if (RT && RT.city && (this.off || RT.soft(s))) return 1e3; if (RT && besideAt(RT, s, d >= 0 ? 1 : -1)) return 1e3; const ly = layout(s); return (d >= 0 ? ly.rL : ly.rR) + 0.7; }
  roadHere() { const ly = layout(this.sAt(this.ni)); return ly.mot > 0.9 && ly.p < 0.1 ? 'Motorway' : ly.dv > 0.9 ? 'Dual carriageway' : null; }
  // on a route: back metres behind a place, for who goes the way psi, in the lane on the right -> [x, z, heading, height]
  standBy(x, z, psi, back) { const L = this.locate(x, z, -1), dir = Math.cos(psi - this.th[Math.min(this.th.length - 1, L.k)]) >= 0 || RT.uni(L.s) ? 1 : -1, s = Math.max(RT.openA ? 4 : -20, Math.min(RT.len - 6, L.s - dir * back)), ly = layout(s), p = this.at(s, laneOff(dir, ly.n - 1, s, ly)); return [p[0], p[2], p[3] + (dir > 0 ? 0 : Math.PI), p[1]]; }
  start(s = 0) { this.yRef = undefined; if (RT && RT.roam) { const q = RT.stand(RT.at[0] - RT.ox, RT.at[1] - RT.oz); this.yRef = q[3]; return q.slice(0, 3); } if (RT) s = Math.max(-30, s + this.startS); this._extend(s - 600, s + 1100); const p = this.at(s, laneOff(1, RT && RT.ring ? 1 : 0, s)); return [p[0], p[2], p[3]]; }
  respawn(x, z, psi = 0) {
    if (RT && RT.roam) { const q = RT.stand(x, z, psi); if (!q) return [x, z, psi]; this.yRef = q[3]; this.cars?.clear(q[0], q[1]); this.flow?.clear(q[0], q[1]); return q.slice(0, 3); }
    if (RT && RT.city && this.off) { const st = RT.city.street(x, z, null, 60); if (st) { const q = st.q, r = q.r, i = Math.min(r.x.length - 2, Math.max(1, q.i)), t = r.th[i], back = !r.one && Math.cos(psi - t) < 0, d = (r.one ? 0 : -Math.min(1.75, r.hw * 0.45)) * (back ? -1 : 1); this.yRef = r.y[i]; this.cars?.clear(r.x[i], r.z[i]); return [r.x[i] + Math.cos(t) * d, r.z[i] - Math.sin(t) * d, t + (back ? Math.PI : 0)]; } }
    this.yRef = undefined; let L = this.locate(x, z); if (!RT || L.dist2 > 900) L = this.locate(x, z, -1); const p = this.at(L.s, laneOff(1, RT && RT.ring ? 1 : 0, L.s)); return [p[0], p[2], p[3]]; }

  // ------------------------------------------------------------ traffic: a few cars each way, keeping lane and distance
  // n: how many cars on a road of its own; k: how dense in free roam (1: as it usually is), most: how many at the same time, near: how many of them as full models
  setTraffic(make, n, k = 1, most = 64, near = 24) { this.make = make; this.nTraffic = n; this.flowK = k; this.flowMax = most; this.flowNear = near; if (this.row?.link) return; const L = this.flow ? this.own : this.traffic; while (L.length > n) this._scrap(L.pop()); }
  _scrap(c) { c.gone = true; c.obj?.root.removeFromParent(); }
  // i: which of the models
  _car(i) { const c = { obj: null, s: 0, v: 0, lane: 0, dir: 1, m: 1300, len: 4.4, wid: 1.8, col: [], x: 1e9, z: 1e9, y: 0, ex: 0, ez: 0, ep: 0, sq: 0, id: 0, own: null }; knockable(c); const knock = c.knock; c.knock = (...a) => { if (c.own) this.row?._mine(c); knock(...a); }; this.traffic.push(c); this._model(c, i); return c; }
  _model(c, i) {
    c.i = i; c.few = (i + 4) % 5 > 0; c.obj?.root.removeFromParent(); c.obj = null; c.flare = null; c.col = [];      // (few: most of them keep off the narrow streets of a town)
    Promise.resolve(this.make(i)).then((o) => {
      if (c.gone || c.i !== i) return; c.obj = o; c.m = o.mass || 1300; c.len = o.len || 4.4; c.wid = o.wid || 1.8; c.circlesA = o.circles || [[1.2, 1.05], [-1.2, 1.05]];
      c.col = c.circlesA.map(([off, r]) => ({ x: 1e9, z: 1e9, r, off, name: 'Traffic', body: c })); o.root.visible = !c.idle; this.group.add(o.root); if (c.len > 7 && !c.own && !c.idle) { if (this.row?.link) { this.row._mind(c); c.li = layout(c.s).n - 1; } else this._spawn(c, this.sAt(this.ni), true); }
    });
  }
  // Traffic at an interchange. The road steps over to the ramp there: who is in the outer lanes may come along, the others stay on the big road (c.ride)
  stepIn(a, b) { if (!RT || !RT.seams?.length) return false; if (a > b) [a, b] = [b, a]; for (const q of RT.seams) if (q.s > a && q.s < b) return true; return false; }
  _jump(q) { if (q.J === undefined) { const a = RT.pos(q.s - 0.9), b = RT.pos(q.s + 0.9), t = RT.heading(q.s - 0.9); q.J = (b[0] - a[0]) * Math.cos(t) - (b[1] - a[1]) * Math.sin(t); } return q.J; }
  _stepOver(c, q) {
    const J = this._jump(q), fw = c.dir > 0, d = fw ? c.lat - J : c.lat + J, ly = layout(c.s), h = ly.e - 1, fits = Math.abs(d) < h && (fw || !(ly.uni > 0.5)); c.lcT = 3;
    if (fits && !(q.out && fw && Math.random() < 0.45)) { let b = 0; for (let i = 1; i < ly.n; i++) if (Math.abs(d - laneOff(c.dir, i, c.s, ly)) < Math.abs(d - laneOff(c.dir, b, c.s, ly))) b = i; c.li = b; c.lat = c.lane = d; return true; }
    return this._onBig(c, RT.heading(q.s));
  }
  // on along the big road, where it is drawn. t: which way the route runs here
  _onBig(c, t) {
    let r = null, at = 0, dd = 9, dl = 0; const x = c.x, z = c.z; for (const o of RT.others) { if (!o.nl) continue; for (let i = 0; i < o.x.length; i++) { const dx = x - o.x[i], dz = z - o.z[i], al = dx * Math.sin(o.th[i]) + dz * Math.cos(o.th[i]), la = dx * Math.cos(o.th[i]) - dz * Math.sin(o.th[i]); if (Math.abs(al) > 14 || Math.abs(la) > o.hw || Math.abs(dx) + Math.abs(dz) > 40) continue; const w = Math.cos(o.th[i] - t) * c.dir; if (w < 0.8 && o.one) continue; const e = Math.abs(al); if (e < dd) { dd = e; r = o; at = i; dl = la; } } }
    if (!r) return false; c.ride = { r, f: at, d: dl, w: r.one || Math.cos(r.th[at] - t) * c.dir > 0 ? 1 : -1 }; c.lane = c.lat = 999; return false;
  }
  _ride(c, dt, me) {
    const q = c.ride, r = q.r, n = r.x.length; let v = this._wish(c, c.s) || 20; for (const o of this.traffic) if (o !== c && o.ride && o.ride.r === r) { const g = (o.ride.f - q.f) * 8 * q.w; if (g > 0 && g < 60 && Math.abs(o.ride.d - q.d) < 2) v = Math.min(v, Math.max(0, (g - 9) * 0.6)); } { const W = this.row?.link ? this.row.H : me ? [me] : []; let near = W.length ? 1e9 : 0; for (const h of W) { const dx = h.x - c.x, dz = h.z - c.z, f = dx * Math.sin(c.psi) + dz * Math.cos(c.psi), l = Math.abs(dx * Math.cos(c.psi) - dz * Math.sin(c.psi)); if (f > 0 && f < 60 && l < 2) v = Math.min(v, Math.max(0, (f - 8) * 0.5)); near = Math.min(near, Math.hypot(dx, dz)); } if (near > 620) return false; }
    c.v += Math.max(-7 * dt, Math.min(1.8 * dt, v - c.v)); q.f += q.w * c.v * dt / 8; if (q.f < 0 || q.f > n - 1.02) return false; const i = Math.floor(q.f), k = q.f - i, th = r.th[i] + Math.atan2(Math.sin(r.th[i + 1] - r.th[i]), Math.cos(r.th[i + 1] - r.th[i])) * k; c.x = r.x[i] + (r.x[i + 1] - r.x[i]) * k + Math.cos(th) * q.d; c.z = r.z[i] + (r.z[i + 1] - r.z[i]) * k - Math.sin(th) * q.d; const y = r.y[i] + (r.y[i + 1] - r.y[i]) * k, a = th + (q.w > 0 ? 0 : Math.PI); c.psi += Math.atan2(Math.sin(a - c.psi), Math.cos(a - c.psi)) * Math.min(1, dt * 5);
    c.vx = Math.sin(c.psi) * c.v; c.vz = Math.cos(c.psi) * c.v; c.y = y + 0.04; c.obj.root.position.set(c.x, c.y, c.z); c.obj.root.rotation.set(-Math.atan((r.y[i + 1] - r.y[i]) / 8) * q.w, c.psi, 0, 'YXZ'); return true;
  }
  _quiet(s) { return RT.urb(s) > 0.4 && RT.lay(RT.wide, s) < 0.3; }
  _reach() { return RT ? 1050 : 750; }
  _spawn(c, sMe, ahead) {
    const dir = Math.random() < 0.5 ? 1 : -1, heavy = c.len > 7;
    // lane index from the centre out; heavy vehicles keep to the outer (slow) lane
    c.ride = null; c.dir = dir; c.dyn = null; c.vr = 0; c.pas = c.side = false; c.wt = 0;
    c.agg = !heavy && Math.random() < 0.16;          // about one in six drives like he is late for something
    // how he takes the speed limit: most within 15 % of it, lorries well below, the hurried far above
    c.lim = heavy ? 0.66 + Math.random() * 0.1 : c.agg ? 1.3 + Math.random() * 0.45 : 0.85 + Math.random() * 0.3;
    // out of sight there is only one natural way in: the slower ones and those coming the other way ahead of the player, the faster ones behind him
    if (c.seen) { const v = this._meV || 0, fw = v >= -0.5 ? 1 : -1; ahead = dir !== fw ? fw > 0 : (c.lim * (c.pace || 26) > Math.abs(v)) !== (fw > 0); }
    for (let tries = 0; tries < 8; tries++) {
      // the first ones anywhere along the road, later ones out in the haze, where nobody sees them appear
      const R = this._reach(), D = c.seen ? R * (0.86 + 0.12 * Math.random()) : 160 + Math.random() * (R - 200); c.s = sMe + (ahead ? 1 : -1) * D;
      const ly = layout(c.s), n = ly.n;
      c.li = n === 1 ? 0 : heavy ? n - 1 : Math.random() < 0.45 ? n - 1 : Math.floor(Math.random() * (n - 1));
      c.lane = c.lat = laneOff(dir, c.li, c.s, ly);
      if (RT && !RT.ring && (c.s < -30 || c.s > RT.len + (RT.openB ? -6 : 150)) && tries < 7) { ahead = c.s < 0; continue; } if (RT && RT.city && c.few && tries < 7 && this._quiet(c.s)) { if (tries > 2) ahead = !ahead; continue; } if (RT && dir < 0 && tries < 7 && RT.uni(c.s)) continue;
      if (!this.traffic.some((o) => o !== c && Math.abs(o.lane - c.lane) < 1 && Math.abs(o.s - c.s) < 30)) break;
    }
    c.v = this._wish(c, c.s);
    c.lcT = 1 + Math.random() * 2; c.yieldT = 0; c.flash = 0;
  }
  // km/h allowed at s. On a real route what the map knows (limits.js; Infinity where there is no limit), else from the kind of road: motorway 130, two lanes each way 110, one lane each way 90, streets 50
  limitAt(s) { const L = this.lyK(Math.max(0, Math.min(this.px.length - 1, Math.round(s / DS) + this.k0))), town = Math.max(L.stone, L.urb); this._town = town; if (RT && RT.lim) return RT.lim.at(s); if (RT && RT.city && L.mot < 0.5 && RT.urb(s) > 0.5) return L.nar > 0.5 ? 50 : L.dv > 0.5 && L.l3 > 0.5 ? 82 : 70; return town > 0.5 ? 50 : L.p > 0.05 ? 90 : L.mot > 0.5 ? 130 : L.nar > 0.5 ? 90 : 110; }
  paceAt(s) { return Math.min(130, this.limitAt(s)); }      // what a sensible driver aims at: 130 where nothing is forbidden
  _wish(c, s) {
    if (RT && RT.ring) return Math.min(64, (this.slow || 1) * 39 * c.lim * (c.fast || 1));
    const k = this.paceAt(s), town = this._town, v = (this.slow || 1) * k * (town > 0.5 ? Math.min(c.lim, 1.25) : c.lim) / 3.6;
    return Math.min(v, c.len > 7 ? 26 : 62);
  }
  // nearest vehicle ahead of and behind c in the lane at lateral lat (other traffic, knocked cars, the player)
  _near(c, lat, meL, meV) {
    const r = { gA: 1e4, vA: 50, who: null, gB: 1e4, vB: 0, whoB: null };
    const one = (os, od, ov, len, who) => {
      if (Math.abs(od - lat) > 1.9) return;
      const g = (os - c.s) * c.dir;
      if (g > 0) { const gap = g - (len + c.len) / 2; if (gap < r.gA) { r.gA = gap; r.vA = ov; r.who = who; } }
      else { const gap = -g - (len + c.len) / 2; if (gap < r.gB) { r.gB = gap; r.vB = ov; r.whoB = who; } }
    };
    for (const o of this.traffic) {
      if (o === c || o.idle || (!o.obj && !o.own)) continue;
      if (o.skid) one(o.s, o.lane, 0, o.len, o); else if (o.dyn) one(o.dS, o.dD, 0, o.len, o);
      else if (o.dir === c.dir) one(o.s, o.lane, o.v, o.len, o);
      else if (Math.abs(o.s - c.s) < 60 && Math.abs(o.lane - lat) < 1.9) one(o.s, o.lane, -o.v, o.len, o);   // a car on the wrong side
    }
    for (const h of this.who) one(h.s, h.d, h.v * c.dir, 4.4, 'me');
    if (r.gA < -1.5) r.gA = -1.5;
    return r;
  }
  _traffic(dt, me, sMe) {
    if (!this.make) return; if (this.flow) { this.obs.length = 0; if (me) me.y = this.yRef; this.flow.update(dt, me, this.obs); return; }
    const x0 = me ? me.x : 0, z0 = me ? me.z : 0;
    const N = this.row?.link && me ? this.row : null; if (!N) while (this.traffic.length < this.nTraffic) { const c = this._car(this.traffic.length + 1); this._spawn(c, sMe, Math.random() < 0.8); }
    const tmp = [0, 0, 0, 0], obs = this.obs; obs.length = 0;
    const meL = me ? this.locate(me.x, me.z) : null;
    // the player's speed along the road (signed: + = towards growing s)
    let meV = 0;
    if (meL) { if (this._meS !== undefined && dt > 0) meV = (meL.s - this._meS) / dt; this._meS = meL.s; this._meV = (this._meV || 0) + (meV - (this._meV || 0)) * Math.min(1, dt * 4); meV = this._meV; }
    if (N && meL) N.begin(dt, me, meL, meV); this.who = N ? N.H : meL ? [{ s: meL.s, d: meL.d, v: meV }] : [];      // everybody who drives a car of his own here
    // knocked vehicles: where they are on the road, once per frame
    for (const o of this.traffic) if (o.dyn && o.obj) { const L = N ? N.loc(o.x, o.z, o) : this.locate(o.x, o.z); o.dS = L.s; o.dD = L.d; }
    this._meL = meL;
    const wall = (x, z, r) => this.wall(x, z, r);
    // off the road he drives on, or too far away from everyone: comes in again somewhere else
    const again = (c, seen = true) => { if (N) return N._away(c); if (seen) c.seen = true; this._spawn(c, sMe, c.s < sMe); };
    for (const c of [...this.traffic]) {
      if (c.idle) continue; if (c.own) N?._ride(c, dt); if (!c.obj) continue;
      let psi; const h0 = c.psi;
      if (c.own) { psi = c.psi; c.obj.root.position.set(c.x, c.y, c.z); c.obj.root.rotation.set(-Math.atan(c.sl), psi, 0, 'YXZ'); } else if (c.dyn) {
        // knocked: slides on its tyres; once stopped and out of the way it rejoins the nearest lane
        const rest = slide(c, dt, wall);
        psi = c.psi;
        const dm = N ? N.off(c) : me ? Math.hypot(c.x - me.x, c.z - me.z) : 99, far = dm > 25 || (c.dyn.rest > 6 && dm > (c.len || 4.4) / 2 + 4.5);      // (close by he takes a moment; if he never went on, whoever waits behind him would wait for ever)
        if (rest && far) {
          const L = N ? N.loc(c.x, c.z, c) : this.locate(c.x, c.z), th = this.th[Math.min(this.th.length - 1, L.k)];
          c.dir = Math.cos(c.psi - th) >= 0 ? 1 : -1;
          const ly = layout(L.s), n = ly.n;
          let bi = 0; for (let i = 1; i < n; i++) if (Math.abs(L.d - laneOff(c.dir, i, L.s, ly)) < Math.abs(L.d - laneOff(c.dir, bi, L.s, ly))) bi = i;
          c.li = bi; c.lat = L.d; c.lane = L.d;
          c.s = L.s; c.v = 0; c.dyn = null;
        }
        // pitch from the ground under the nose and the tail
        const hl = Math.max(1.2, c.len / 2 - 0.8), fx = Math.sin(c.psi) * hl, fz = Math.cos(c.psi) * hl;
        const yf = this.height(c.x + fx, c.z + fz), yb = this.height(c.x - fx, c.z - fz);
        c.y = (yf + yb) / 2 + 0.02; c.obj.root.position.set(c.x, c.y, c.z); c.obj.root.rotation.set(-Math.atan((yf - yb) / (2 * hl)), c.psi, 0, 'YXZ');
      } else if (c.ride) {
        if (!this._ride(c, dt, me)) { c.ride = null; again(c); continue; } psi = c.psi;
      } else {
        const away = N ? N.far(c.s) : Math.abs(c.s - sMe); if (away > this._reach() || (RT && !RT.ring && (c.s < (RT.openA ? -2 : -36) || c.s > RT.len + (RT.openB ? -4 : 156))) || (RT && c.dir < 0 && away > 80 && RT.uni(c.s)) || (c.few && RT && RT.city && away > (N ? 320 : 170) && this._quiet(c.s))) { c.pace = this._wish({ lim: 1, len: 4 }, sMe); again(c); continue; }
        // speed for the curve ahead (0.3 g); the driver's own wish on top
        // the road's speed, less where it soon bends, narrows or enters a town: he brakes in time for it
        const track = RT && RT.ring, latA = track ? (c.agg ? 9 : 6.3) : c.len > 7 ? 2.2 : c.agg ? 3.6 : 2.9, brk = track ? (c.agg ? 6.5 : 4.6) : c.agg ? 3.4 : 2.3, reach = Math.min(420, 30 + c.v * c.v / (2 * brk)); let v0 = this._wish(c, c.s);
        for (let a = 10; a <= reach; a += a < 60 ? 10 : 25) { const f = (c.s + c.dir * a) / DS + this.k0, k = Math.max(0, Math.min(this.kap.length - 1, Math.round(f))), kp = Math.abs(this.kap[k]) + 1e-4; let q = latA / kp; if (a > 55 && a % 50 < 25) { const w = this._wish(c, c.s + c.dir * a); q = Math.min(q, w * w); } v0 = Math.min(v0, Math.sqrt(q + 2 * brk * Math.max(0, a - 10))); }
        // slow through the toll plaza (HGS lanes, barriers lift as they arrive)
        const kc = Math.round(c.s / DS) + this.k0, ly = this.lyK(kc), step = this.stepIn(c.s, c.s + c.dir * 155), lyA = step ? ly : this.lyK(kc + c.dir * 35);
        const pA = Math.max(ly.p, lyA.p);
        if (pA > 0.05) v0 = Math.min(v0, 9 + (1 - pA) * 25);
        const lyB = step ? ly : this.lyK(kc + c.dir * 75);
        const n = Math.min(ly.n, lyA.n), heavy = c.len > 7;
        if (c.li > n - 1) c.li = n - 1;                                  // a lane ends: merge now
        else if (lyB.n < n && c.li > lyB.n - 1 && c.li > 0) {            // it ends soon: take the first gap, ease off until there is one
          const M = this._near(c, laneOff(c.dir, c.li - 1, c.s, ly), meL, meV);
          if (M.gB > 7 + Math.max(0, M.vB - c.v) * 1.2 && M.gA > 7) { c.li--; c.lcT = 6; } else v0 *= 0.7;
        }
        // ---- who is around: ahead and behind in my lane and in the lanes either side
        const lane = (li) => this._near(c, laneOff(c.dir, li, c.s, ly), meL, meV);
        let mine = lane(c.li);
        // one lane each way and something standing in it (the player, a wreck): wait, then go round it when nobody is coming
        if (c.pas && n > 1) c.pas = false;
        if (n !== 1) c.side = false;
        if (n === 1 && ly.nar > 0.5) {
          const own = laneOff(c.dir, 0, c.s, ly), opp = -own * 0.72;
          // somebody is coming round an obstacle on my side: hug the edge and let him by
          c.side = false; if (!c.pas) for (const o of this.traffic) if (o.pas && o.dir !== c.dir) { const g = (o.s - c.s) * c.dir; if (g > -8 && g < 75) c.side = true; }
          if (c.side) { mine = this._near(c, own + Math.sign(own) * 1.95, meL, meV); v0 = Math.min(v0, 6); }
          if (c.pas) {
            if (mine.gA > 16 && mine.gB > 2.5) { c.pas = false; c.wt = 0; } else { mine = this._near(c, opp, meL, meV); v0 = Math.min(v0, 7.5); }
          } else {
            const w = mine.who, still = mine.gA < 11 && Math.abs(mine.vA) < 0.8 && (w === 'me' || (w && (w.dyn || w.skid)));
            c.wt = still && c.v < 1.5 ? (c.wt || 0) + dt : 0;
            if (c.wt > 2.5) {
              let free = this._near(c, opp, meL, meV).gA > 40; for (const o of this.traffic) if (free && o !== c && o.obj && !o.dyn) { const g = (o.s - c.s) * c.dir; if (o.dir !== c.dir ? g > -6 && g < 130 : o.pas && Math.abs(g) < 60) free = false; }
              if (free) c.pas = true;
            }
          }
        }
        // car following (IDM): keeps a time gap, brakes smoothly, closes up on a slower car without hitting it
        const T = c.agg ? 0.6 : heavy ? 1.8 : 1.4, s0 = c.agg ? 2.2 : 3.5, aM = track ? (c.agg ? 5 : 3.4) : heavy ? 0.9 : c.agg ? 2.8 : 1.7, bC = 2.6;
        const idm = (g) => { const dv = c.v - g.vA, ss = s0 + c.v * T + Math.max(0, c.v * dv / (2 * Math.sqrt(aM * bC))); return aM * (1 - (c.v / Math.max(1, v0)) ** 4 - (ss / Math.max(0.5, g.gA)) ** 2); };
        let acc = idm(mine); if (RT && RT.city) { const d = RT.city.signals.stopOwn(c.s + c.dir * c.len / 2, c.dir, c.v); if (d !== null) acc = Math.min(acc, idm({ gA: d + 1.6, vA: 0 })); }
        // ---- lane choice (a simple MOBIL): pass slower traffic on the left, go back right once past it
        c.lcT = (c.lcT || 0) - dt; c.yieldT = Math.max(0, (c.yieldT || 0) - dt);
        const settled = Math.abs(c.lat - laneOff(c.dir, c.li, c.s, ly)) < 0.4;
        if (c.lcT <= 0 && settled && pA < 0.05 && !c.pas) {
          const minLi = heavy ? Math.max(0, n - 2) : 0;
          if (c.li > minLi) {      // overtake: blocked by something slower and the left lane is free
            const L = lane(c.li - 1), aL = idm(L);
            const blocked = mine.gA < 60 + Math.max(0, c.v - mine.vA) * 5 && mine.vA < v0 - 2.5;
            if (blocked && aL > acc + 0.3 && L.gB > 9 + Math.max(0, L.vB - c.v) * 2.6 && L.gA > 14) { c.li--; c.lcT = 3; }
          }
          if (c.lcT <= 0 && c.li < Math.min(n, lyB.n) - 1) {   // keep right: the lane to the right lets me keep my speed for a while
            const Rr = lane(c.li + 1), aR = idm(Rr);
            const roomy = Rr.gA > (c.agg ? 70 : 38) + Math.max(0, c.v - Rr.vA) * 3.5 && Rr.gB > 10 + Math.max(0, Rr.vB - c.v) * 2.6;
            if ((roomy && aR > -0.4) || (c.yieldT > 0 && Rr.gB > 7 && Rr.gA > 10)) { c.li++; c.lcT = c.yieldT > 0 ? 2 : 3.5; c.yieldT = 0; }
          }
        }
        // ---- an impatient driver sits on the bumper of whoever holds him up in the fast lane and flashes his lights
        if (c.agg && mine.gA < 24 && mine.vA < v0 - 1.5) {
          c.tailT = (c.tailT || 0) + dt;
          if (c.tailT > 1.2 && (c.flashCD || 0) <= 0) { c.flash = 0.75; c.flashCD = 3 + Math.random() * 2.5; if (mine.who && mine.who !== 'me') mine.who.yieldT = 5; else if (mine.who === 'me') this.onEvent?.('flashed', 1); }
        } else c.tailT = 0;
        c.flashCD = (c.flashCD || 0) - dt;
        c.v = Math.max(0, c.v + Math.max(-8, Math.min(aM, acc)) * dt);
        { const s0 = c.s; c.s += c.v * c.dir * dt; if (RT && RT.seams?.length) { const q = RT.seams.find((e) => (s0 - e.s) * (c.s - e.s) <= 0 && s0 !== c.s); if (q && !this._stepOver(c, q)) { if (!c.ride) again(c); continue; } } }
        let tgt = laneOff(c.dir, c.li ?? 0, c.s, ly); if (c.pas) tgt *= -0.72; else if (c.side) tgt += Math.sign(tgt) * 1.95;
        c.lat = (c.lat ?? tgt) + Math.max(-2.2 * dt, Math.min(2.2 * dt, tgt - (c.lat ?? tgt)));     // lane changes take ~1.6 s
        c.lane = c.lat;
        this.at(c.s, c.lat, tmp);
        // ease back after a knock (heading blends in)
        psi = tmp[3] + (c.dir > 0 ? 0 : Math.PI);
        if (c.psi !== undefined) { let d = psi - c.psi; d = Math.atan2(Math.sin(d), Math.cos(d)); psi = c.psi + d * Math.min(1, dt * 5); }
        c.x = tmp[0]; c.z = tmp[2]; c.psi = psi;
        c.vx = Math.sin(psi) * c.v * c.dir * (c.dir > 0 ? 1 : -1); c.vz = Math.cos(psi) * c.v;
        c.vx = Math.sin(psi) * c.v; c.vz = Math.cos(psi) * c.v;
        // sit on the slope: pitch from the road height under the front and rear axles
        const hl = Math.max(1.2, c.len / 2 - 0.8), yf = track ? RT.top(c.s + hl, c.lat) : this.yAt(c.s + c.dir * hl), yb = track ? RT.top(c.s - hl, c.lat) : this.yAt(c.s - c.dir * hl);
        c.y = (yf + yb) / 2 + 0.02; c.obj.root.position.set(tmp[0], c.y, tmp[2]); c.obj.root.rotation.set(-Math.atan((yf - yb) / (2 * hl)), psi, track ? Math.atan((RT.top(c.s, c.lat + 0.75) - RT.top(c.s, c.lat - 0.75)) / 1.5) : 0, 'YXZ');
      }
      if (N && !c.own && dt > 0 && h0 !== undefined) c.om = (c.om || 0) * 0.7 + Math.max(-2, Math.min(2, Math.atan2(Math.sin(psi - h0), Math.cos(psi - h0)) / dt)) * 0.3;
      c.obj.root.visible = Math.hypot(c.x - x0, c.z - z0) < (this.view || 600) + 10;
      // headlight flash (selektör): two short blinks of glare sprites over the lamps
      if (c.flash > 0 || c.flare) {
        if (!c.flare) c.flare = this._flare(c);
        c.flash = Math.max(0, (c.flash || 0) - dt);
        const on = c.flash > 0 && Math.floor(c.flash / 0.19) % 2 === 0;
        for (const f of c.flare) f.visible = on;
      }
      c.wheel = (c.wheel || 0) + c.v * dt / 0.4;
      { const nr = (c.x - x0) ** 2 + (c.z - z0) ** 2 < 170 * 170; for (const w of c.obj.wheels || []) { w.pivot.visible = nr; if (nr) w.spin.rotation.x = c.wheel; } }     // a wheel is not visible from further off
      const sx = Math.sin(c.psi), sz = Math.cos(c.psi);
      const level = !RT || Math.abs(c.obj.root.position.y - this.yAt(sMe)) < 3.8 || Math.abs((c.dyn ? c.dS : c.s) - sMe) < 60;      // not the ones on the bridge overhead
      for (const q of c.col) { q.x = c.x + sx * q.off; q.z = c.z + sz * q.off; if (level) obs.push(q); }
    }
    // the player flashes his lights at the one before him in a passing lane: he moves over as soon as there is room
    if (this.beam) {
      this.beam = false; let b = null, bg = 50; if (meL) { const dir = meV >= 0 ? 1 : -1; for (const c of this.traffic) { if (!c.obj || c.idle || c.dyn || c.dir !== dir || Math.abs(meL.d - c.lane) > 1.7) continue; const gap = (c.s - meL.s) * dir - (c.len + 4.4) / 2; if (gap > 0 && gap < bg) { bg = gap; b = c; } } }
      if (b?.own) N?.link.say({ y: b.id }, b.own); else if (b && b.li < layout(b.s).n - 1) { b.yieldT = 7; b.lcT = Math.min(b.lcT || 0, 0.35); }
    }
    if (N && (N.sendT -= dt) <= 0) { N.sendT = Math.max(0, N.sendT + 0.1); N._send(); }
  }
  _flare(c) {
    if (!Canyon.flareMat) {
      const cv = document.createElement('canvas'); cv.width = cv.height = 64; const g = cv.getContext('2d');
      const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.2, 'rgba(255,250,230,0.85)'); gr.addColorStop(1, 'rgba(255,240,200,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
      Canyon.flareMat = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
      Canyon.flareMat.userData.fx = true;
    }
    const out = [], hw = (c.wid || 1.8) / 2 - 0.32, y = c.len > 7 ? 0.9 : 0.68;
    for (const sx of [-1, 1]) { const sp = new THREE.Sprite(Canyon.flareMat); sp.position.set(sx * hw, y, (c.len || 4.4) / 2 + 0.1); sp.scale.set(2.2, 2.2, 1); sp.visible = false; c.obj.root.add(sp); out.push(sp); }
    return out;
  }

  // ------------------------------------------------------------ minimap: the road around the car, north up
  drawMap(g, W, H, me, span = 300, box = false) {
    const sc = Math.min(W, H) / span, up = RT ? -1 : 1, X = (x) => W / 2 + (x - me.x) * sc * up, Z = (z) => H / 2 + (z - me.z) * sc * up;
    g.save(); g.beginPath(); box ? g.rect(0, 0, W, H) : g.arc(W / 2, H / 2, Math.min(W, H) / 2, 0, 7); g.clip();
    g.fillStyle = 'rgba(20,42,60,0.88)'; g.fillRect(0, 0, W, H);
    const k = this.ni, n = this.px.length, span2 = RT ? Math.min(900, Math.round(span * 0.6)) : 200;
    g.strokeStyle = 'rgba(64,128,160,0.75)'; g.lineWidth = 30 * sc; g.beginPath();
    for (let i = Math.max(0, k - span2); i < Math.min(n, k + span2); i += 2) { const x = this.px[i] - Math.cos(this.th[i]) * 45, z = this.pz[i] + Math.sin(this.th[i]) * 45; i === Math.max(0, k - span2) ? g.moveTo(X(x), Z(z)) : g.lineTo(X(x), Z(z)); }
    if (!RT) g.stroke();
    if (RT && RT.city) RT.city.draw(g, X, Z, me, span * (box ? 1.1 : 0.75), this.off && this.off.way);
    g.strokeStyle = '#ffc21c'; g.lineWidth = Math.max(3, 14 * sc); g.lineJoin = 'round'; g.beginPath();
    for (let i = Math.max(0, k - span2); i < Math.min(RT && RT.openB ? this.k0 + RT.n : n, k + span2); i += 2) i === Math.max(0, k - span2) ? g.moveTo(X(this.px[i]), Z(this.pz[i])) : g.lineTo(X(this.px[i]), Z(this.pz[i]));
    g.stroke();
    if (this.stub) { const st = this.stub; g.beginPath(); for (let i = 0; i < st.n; i += 2) i ? g.lineTo(X(st.px[i]), Z(st.pz[i])) : g.moveTo(X(st.px[i]), Z(st.pz[i])); g.stroke(); }
    for (const c of this.traffic) { g.fillStyle = 'rgba(255,255,255,0.85)'; g.beginPath(); g.arc(X(c.x), Z(c.z), RT ? 1.5 : 2.2, 0, 7); g.fill(); }
    if (RT) smallMap(g, RT, W, H, X, Z, this.sAt(k), Math.max(8, Math.min(W, H) * 0.075));
    // friends: a dot, at the rim when they are further off
    for (const m of this.mates || []) { let a = X(m.x) - W / 2, b = Z(m.z) - H / 2; const d = Math.hypot(a, b) || 1, R = Math.min(W, H) / 2 - 8, far = box ? Math.max(Math.abs(a) / (W / 2 - 9), Math.abs(b) / (H / 2 - 9)) : d / R; if (far > 1) { a /= far; b /= far; } g.fillStyle = m.col; g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); if (far > 1) { const t = Math.atan2(b, a); g.moveTo(W / 2 + a + Math.cos(t) * 7, H / 2 + b + Math.sin(t) * 7); for (const q of [2.5, -2.5]) g.lineTo(W / 2 + a + Math.cos(t + q) * 7, H / 2 + b + Math.sin(t + q) * 7); g.closePath(); } else g.arc(W / 2 + a, H / 2 + b, 5, 0, 7); g.stroke(); g.fill(); }
    g.restore();
  }
}
