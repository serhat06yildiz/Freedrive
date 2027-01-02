import * as THREE from 'three';
import { drawWord, setCC, WORDW } from './brand.js';
import { Meter, ADKEY, showAds } from './ads.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Net, clean } from './net.js';
import { Crew } from './crew.js';
import { Online, far } from './online.js';
import { Car, CAR } from './physics.js';
import { makeSky } from './world.js';
import { BOUNCE, SOUND, envGround, shadowOnlyHooks, shadowTarget } from './look.js';
import { makeTrafficCar, MODERN, streetPick } from './trafficcars.js';
import { CARS, COLORS, LIVERIES, STAGES, tune, buildCar, loadCabin, cabinModel, ROADCARS, loadCarModel, carModelReady, loadRoadModel, roadModelReady, setGloss, carWheel, CUSTOM } from './cars.js';
import { parseModel, modSave, modDelete, modLoadAll } from './mods.js';
import { Canyon } from './canyon.js';
import { Trip } from './trip.js';
import { RoamTrip } from './roamtrip.js';
import { load as mapLoad } from './roam.js';
import { Ring, mod } from './ring.js';
import { Ride, RingLap, ringMap, STARTS, time as lapTime } from './ringlap.js';
import { fetchLand } from './route-data.js';
import { Atmos, Rain, Lamps, WEATHER } from './atmos.js';
import { FarLand, TownLights, Grass, farU } from './farland.js';
import { Turbines } from './scenery.js';
import { Wonders } from './wonders.js';
import { Walk } from './walk.js';
import { album, sharePhoto } from './album.js';
import { Journey, Voice, pilot, NEON, NEONTL, JOBS } from './journey.js';
import { Tuner, countryName } from './tuner.js';
import { WX } from './look.js';
import { quicken } from './quick.js';
import { bake, rebake } from './bake.js';
import { bakeFar, reshoot } from './flora.js';
import { setRegion, GU } from './ground.js';
import { SkyLight, sunHaze, RF, Dirt, WheelBlur, forgetWheels, Beam, fx, LADDER } from './real.js';
import { wholeMap, STOPNAME } from './routemap.js';
import { Birds } from './life.js';
import { Glass, WIPE } from './glass.js';
import { Head, SMEAR, BEAM, Streak, LampSpots, Flakes } from './cine.js';
import { seaUniforms, backUniforms, setVillageGlow, rememberGlow } from './scenic.js';
import { scenicW, scenicNear, headingAt } from './canyon.js';
import { Cockpit } from './cockpit.js';
import { MPH } from './limits.js';
import { Keys, ACTIONS, HOLD } from './keys.js';
import { WayTo } from './wayto.js';
import { PickMap } from './pickmap.js';
import { makeVehicle } from './vehicles.js';
import { Smoke, Marks, Flame } from './fx.js';
import { Synth } from './synth.js';

const $ = (id) => document.getElementById(id);
const store = { get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
// (a laptop with a touch screen is a PC: what counts is what one mainly points with. It changes over when somebody puts a finger on it, or takes the keys)
let isTouch = matchMedia('(pointer: coarse)').matches || ('ontouchstart' in window && !matchMedia('(any-pointer: fine)').matches);
document.body.classList.toggle('touch', isTouch);
const QUALS = ['low', 'medium', 'high'], QNAME = { low: 'Low', medium: 'Medium', high: 'High' };
// 'auto' starts at the best picture and steps down by itself on a phone that cannot keep up; the result is remembered
let qPick = store.get('sd-quality4', 'auto'); if (qPick !== 'auto' && !QUALS.includes(qPick)) qPick = 'auto';
let quality = qPick === 'auto' ? store.get('fd-autoq', 'high') : qPick;
if (!QUALS.includes(quality)) quality = 'medium';

// ------------------------------------------------------------ renderer / scene
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: quality === 'low',   /* the other levels smooth edges in their own buffer; doing it twice is wasted work */
  powerPreference: 'high-performance' });
renderer.debug.checkShaderErrors = false;   // asking for the compile log makes the page wait for every shader
renderer.localClippingEnabled = true;   // the in-car view cuts the car's own cabin away
renderer.toneMapping = THREE.ACESFilmicToneMapping;      // the curve of cinema film; EXPO and the grade below keep it from crushing shade and burning colours
const EXPO = 0.78;
renderer.toneMappingExposure = 0.9 * EXPO;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
bake(renderer, quality !== 'low'); bakeFar(renderer);
// a phone may throw the graphics memory away while the game waits in the background: what was drawn into it is drawn again
canvas.style.background = '#000';      // on the low level the cabin's mark (cine.js) lies in the page's own picture: behind it there must be nothing but black
canvas.addEventListener('webglcontextrestored', () => { shadowTarget(sun); setTimeout(() => {
  glass.clear(); rebake(); reshoot(); forgetWheels(); if (car) wheelBlur(); for (const E of [envs, carEnvs]) for (const k in E) { oldEnv.push(E[k]); delete E[k]; }
  setTod(todMode, true); still = true;
}, 0); });
      // the close-up pictures of the ground
const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0x3f2c42, 150, 500);
const camera = new THREE.PerspectiveCamera(62, 1, 0.1, 2000); quicken(scene, camera);

const sky = makeSky();
const skyScene = new THREE.Scene(); skyScene.add(sky.clone());
const pmrem = new THREE.PMREMGenerator(renderer);
const env = pmrem.fromScene(skyScene, 0.02).texture;
scene.add(sky);
// ------------------------------------------------------------ time of day: sky, lights, fog, window glow, lamp pools
const C3 = (r, g, b) => new THREE.Color(r, g, b);
const TOD = {
  day: { sky: { cTop: C3(0.1, 0.25, 0.58), cMid: C3(0.33, 0.5, 0.76), cHor: C3(0.86, 0.87, 0.86), cHz: C3(0.66, 0.74, 0.84), cLow: C3(0.32, 0.31, 0.3), cGlow: C3(1, 0.95, 0.85), stars: 0, glow: 0.35, moonA: 0, hazeY: 0.35, cloud: 0.5, cloudC: C3(0.97, 0.97, 0.98) },
    sunDir: [-0.5, 0.72, -0.36], sunCol: 0xfff0d8, sunI: 4.2, hemi: [0xb4cdef, 0x6e604c, 0.95], amb: [0x5a5a5a, 0.12], fill: [0xcfe0ff, 0.22], fog: 0xb3c3d2, fogK: 0.5, exp: 1.14, sat: 1.08, glowAt: 1.75, win: 0.06, base: 0.22, pools: 0 },
  dusk: { sky: { cTop: C3(0.012, 0.016, 0.06), cMid: C3(0.17, 0.08, 0.21), cHor: C3(1.0, 0.42, 0.18), cHz: C3(0.42, 0.2, 0.3), cLow: C3(0.08, 0.05, 0.08), cGlow: C3(1.0, 0.55, 0.25), stars: 1, glow: 0.8, moonA: 1, hazeY: 0.22, cloud: 0.45, cloudC: C3(0.42, 0.26, 0.34) },
    sunDir: [-0.94, 0.44, -0.28], sunCol: 0xffa060, sunI: 2.7, hemi: [0x7a68b0, 0x2a1d1c, 0.85], amb: [0x3c2c3c, 0.14], fill: [0x9fb0ff, 0.38], fog: 0x3f2c42, fogK: 1, exp: 1.12, glowAt: 1.15, win: 1, base: 1, pools: 1 },
  night: { sky: { cTop: C3(0.004, 0.007, 0.028), cMid: C3(0.02, 0.03, 0.075), cHor: C3(0.09, 0.1, 0.16), cHz: C3(0.05, 0.06, 0.11), cLow: C3(0.02, 0.02, 0.03), cGlow: C3(0.5, 0.6, 0.8), stars: 1.4, glow: 0, moonA: 1.3, hazeY: 0.18, cloud: 0.3, cloudC: C3(0.05, 0.06, 0.09) },
    sunDir: [0.5, 0.55, 0.6], sunCol: 0xa8b8e0, sunI: 1.15, hemi: [0x35456e, 0x14131c, 0.95], amb: [0x15161e, 0.16], fill: [0x5a6488, 0.16], fog: 0x0b0f17, fogK: 1, exp: 1.1, glowAt: 1.3, win: 1.15, base: 0.4, pools: 1.3 },
};
let todMode = TOD[store.get('sd-tod', 'dusk')] ? store.get('sd-tod', 'dusk') : 'dusk';
const envs = { dusk: env };
// the cars reflect the same sky, but with ground and a dark horizon below it: that is what makes paint look like metal
const carEnvs = {}, carSky = new THREE.Scene(); carSky.add(skyScene.children[0].clone());
const CAR_GROUND = { day: [[0.20, 0.195, 0.185], [0.10, 0.11, 0.10]], dusk: [[0.055, 0.042, 0.045], [0.022, 0.016, 0.024]], night: [[0.014, 0.014, 0.017], [0.006, 0.007, 0.010]] };
const todSeen = new WeakSet();
function todMaterials(root, envOnly = false) {
  const T = TOD[todMode], E = envs[todMode] || env, EC = carEnvs[todMode] || E, all = new Set(Object.values(envs).concat(Object.values(carEnvs), env, oldEnv));
  root.traverse((o) => {
    for (const m of [].concat(o.material || [])) {
      if (!m) continue;
      if (!todSeen.has(m)) { todSeen.add(m); m.userData.e0 ??= m.emissiveIntensity; m.userData.o0 = m.opacity; }
      if (m.envMap && all.has(m.envMap)) m.envMap = m.userData.car ? EC : E;
      if (envOnly) continue;
      if (m.emissive && m.userData.e0 !== undefined && !m.userData.noTod) m.emissiveIntensity = m.userData.e0 * (m.emissiveMap ? T.win : T.base);
      if (m.blending === THREE.AdditiveBlending && m.isMeshBasicMaterial && !m.userData.noTod && !m.userData.fx) { m.opacity = m.userData.o0 * T.pools; o.visible = T.pools > 0.01 || !o.isMesh; }
    }
  });
}
// The scenic stretches have their own light. Each mood only lists what differs from the time of day; 'dir' is the sun
// relative to the road there: [right of travel, up, ahead]. Everything blends as you drive in and out.
const MOOD = {
  coast: {
    day: { sky: { cTop: C3(0.02, 0.17, 0.6), cMid: C3(0.1, 0.4, 0.92), cHz: C3(0.5, 0.74, 0.98), cHor: C3(0.84, 0.9, 0.93), hazeY: 0.3, cloud: 0.36, cloudC: C3(1, 1, 1), cloudS: C3(0.62, 0.7, 0.82), glow: 0.5 },
      dir: [0.62, 0.78, -0.35], sunCol: 0xfff1da, sunI: 4.9, hemi: [0xa9ccf5, 0x7d7458, 1.05], fill: [0xcfe4ff, 0.2], fog: 0x93bbe0, exp: 1.12, sat: 1.2, bloom: 0.4, glowAt: 2.0 },
    dusk: { sky: { cTop: C3(0.03, 0.05, 0.17), cMid: C3(0.3, 0.17, 0.32), cHz: C3(0.75, 0.36, 0.3), cHor: C3(1.2, 0.56, 0.2), hazeY: 0.3, cloud: 0.52, cloudC: C3(1.0, 0.46, 0.3), cloudS: C3(0.2, 0.11, 0.2), glow: 1.1, stars: 0.4 },
      dir: [0.8, 0.2, 0.5], sunCol: 0xff9a50, sunI: 3.6, hemi: [0x9c84c0, 0x4a3430, 1.05], fog: 0x9a5f5c, exp: 1.12, sat: 1.14, glowAt: 1.45 },
    night: { sky: { cloud: 0.2 }, dir: [0.7, 0.5, 0.4], sunI: 1.5, hemi: [0x3a4c80, 0x15151e, 1.1], fog: 0x101a2a, sat: 1.05 },
  },
  stone: {
    day: { sky: { cTop: C3(0.13, 0.27, 0.55), cMid: C3(0.42, 0.52, 0.7), cHz: C3(0.86, 0.64, 0.52), cHor: C3(1.05, 0.74, 0.46), hazeY: 0.34, cloud: 0.6, cloudC: C3(1.08, 0.66, 0.46), cloudS: C3(0.36, 0.33, 0.42), glow: 0.7 },
      dir: [0.72, 0.42, -0.5], sunCol: 0xffc58c, sunI: 4.4, hemi: [0xa9bdf0, 0xa8937c, 1.75], fill: [0xc9d4ff, 0.45], fog: 0xb9b3c2, exp: 1.06, sat: 1.12, glowW: 0.75, bloom: 0.36, glowAt: 1.9 },
    dusk: { sky: { cTop: C3(0.02, 0.035, 0.13), cMid: C3(0.17, 0.13, 0.3), cHz: C3(0.5, 0.27, 0.34), cHor: C3(1.0, 0.5, 0.26), cloud: 0.55, cloudC: C3(0.7, 0.34, 0.34), cloudS: C3(0.12, 0.1, 0.19), glow: 0.8 },
      dir: [0.7, 0.3, -0.5], sunCol: 0xffa468, sunI: 2.4, hemi: [0x7f86c8, 0x4a3b40, 0.85], fog: 0x4e4560, exp: 1.12, sat: 1.12, glowW: 1 },
    night: { sky: { cloud: 0.35 }, dir: [0.5, 0.6, 0.4], sunI: 1.3, hemi: [0x43548a, 0x1f1c26, 1.1], fog: 0x141a2a, sat: 1.05, glowW: 1.05 },
  },
};
// on a road made from the map the sun stands where it really does: south at midday, west in the evening (x = west, z = north)
const REALSUN = { day: [0.5, 0.8, -0.62], dusk: [0.93, 0.24, -0.2], night: [0.5, 0.6, -0.5] };
const ROUTEAIR = { day: 0.8, dusk: 0.6, night: 0.3, get live() { return 0.8 - 0.2 * atm.d - 0.5 * atm.n; } };
const atm = new Atmos(TOD, MOOD), lerpN = (a, b, t) => a + (b - a) * t; REALSUN.live = [0, 1, 0];
const mood = { sea: 0, c: -1, v: -1, dir: new THREE.Vector3(0, 1, 0), exp: 1, sat: 1 };
const _cA = new THREE.Color(), _cB = new THREE.Color(), _vA = new THREE.Vector3();
function segDir(seg, rel, out) {   // world direction from a road-relative one, by the mean heading of that stretch
  if (seg.hx === undefined) { let x = 0, z = 0; for (let i = 0; i <= 24; i++) { const h = headingAt(seg.s0 + (seg.s1 - seg.s0) * i / 24); x += Math.sin(h); z += Math.cos(h); } const l = Math.hypot(x, z) || 1; seg.hx = x / l; seg.hz = z / l; }
  return out.set(-seg.hz * rel[0] + seg.hx * rel[2], rel[1], seg.hx * rel[0] + seg.hz * rel[2]).normalize();
}
let moodDirC = new THREE.Vector3(0, 1, 0), moodDirV = new THREE.Vector3(0, 1, 0);
function applyMood(kc, kv, force) {
  if (!force && Math.abs(kc - mood.c) < 0.004 && Math.abs(kv - mood.v) < 0.004 && (kc > 0.002 || mood.c === 0) && (kv > 0.002 || mood.v === 0)) return;
  if (kc < 0.002) kc = 0; if (kv < 0.002) kv = 0;
  mood.c = kc; mood.v = kv;
  const T = TOD[todMode], A = MOOD.coast[todMode], B = MOOD.stone[todMode], w = 1 - kc - kv, u = sky.material.uniforms;
  const num = (f, d) => { const t = f(T) ?? d; return t * w + (f(A) ?? t) * kc + (f(B) ?? t) * kv; };
  const mix = (f, d, out) => { const t = f(T) ?? d, q = (v, o) => (v && v.isColor ? o.copy(v) : o.set(v)); q(t, out).multiplyScalar(w); out.add(q(f(A) ?? t, _cA).multiplyScalar(kc)); out.add(q(f(B) ?? t, _cB).multiplyScalar(kv)); return out; };
  for (const [k, v] of Object.entries(T.sky)) { if (v.isColor) mix((M) => M.sky[k], v, u[k].value); else u[k].value = num((M) => M.sky[k], v); }
  mix((M) => M.sky.cloudS ?? (M === T ? null : undefined), T.sky.cloudC.clone().multiplyScalar(0.4), u.cloudS.value);
  if (atm.live) { REALSUN.live = atm.dir.toArray(); moodDirC.copy(atm.dir); moodDirV.copy(atm.dir); }
  if (canyon.route) { moodDirC.set(...REALSUN[todMode]).normalize(); moodDirV.copy(moodDirC); }
  mood.dir.set(...(canyon.route || atm.live ? REALSUN[todMode] : T.sunDir)).normalize().multiplyScalar(w).addScaledVector(moodDirC, kc).addScaledVector(moodDirV, kv).normalize();
  u.sun.value.copy(atm.live ? atm.sun : mood.dir);
  mix((M) => M.fog, 0, scene.fog.color); u.fogC.value.copy(scene.fog.color);      // seen from a height, the land ends in haze, not in bare ground
  renderer.toneMappingExposure = num((M) => M.exp, 1) * EXPO * (1 + (film ? 0.3 : 0.42) * atm.n + 0.24 * atm.d + 0.26 * atm.now.gloom * (film ? 1 - 0.7 * atm.n : 1)); if (grade) grade.uniforms.con.value = 0.12 - (film ? 0.06 : 0.17) * atm.n;      // the film curve is hard on shade: at night it gets more light and less contrast
  mix((M) => M.hemi && M.hemi[0], 0, hemi.color); mix((M) => M.hemi && M.hemi[1], 0, hemi.groundColor); baseLight.hemi = num((M) => M.hemi && M.hemi[2], 1);
  ambient.color.set(T.amb[0]); ambient.intensity = T.amb[1];
  mix((M) => M.fill && M.fill[0], 0, baseLight.fillCol); baseLight.fill = num((M) => M.fill && M.fill[1], 0);
  mix((M) => M.sunCol, 0, sun.color); baseLight.sun = num((M) => M.sunI, 1);
  if (grade) grade.uniforms.sat.value = num((M) => M.sat, 1) * (1 - 0.14 * atm.d);
  if (grade) grade.uniforms.vig.value = 0.32 - 0.14 * Math.min(1, kc + kv);
  if (bloom) { bloom.strength = num((M) => M.bloom, quality === 'high' ? 0.55 : 0.5); bloom.threshold = num((M) => M.glowAt, 1); }
  atm.tint(u, scene, baseLight, grade); { const F = film ? Math.min(1, atm.n + 0.3 * atm.d) : 0; baseLight.hemi *= 1 - 0.56 * F; baseLight.fill *= 1 - 0.6 * F; baseLight.sun *= 1 - 0.3 * F * atm.n; if (grade) { grade.uniforms.film.value = film ? 0.22 + 0.78 * F : 0; grade.uniforms.sat.value *= 1 - 0.16 * F; grade.uniforms.vig.value += 0.16 * F; } lens.k = (film ? 1.5 : 0.5) * Math.min(1, atm.n + 0.45 * atm.d + 0.25 * atm.now.gloom) + (film ? 0.06 : 0); lens.limit = (bloom?.threshold || 1.3) * 1.25; }      // the night of a film: little light but that of lamps
  if (canyon.route) u.cLow.value.copy(scene.fog.color);      // seen from a height, the land ends in haze, not in bare ground
  // the sea and the mountain take the same sun, sky and haze
  backUniforms().k.value = Math.min(1, kc * 1.6);
  if (kc > 0) {
    const q = seaUniforms(), b = backUniforms(), N = atm.n, D = atm.d, S = A.sky;
    q.sun.value.copy(mood.dir); b.sun.value.copy(mood.dir); q.sunC.value.copy(sun.color); q.sunK.value = lerpN(1 - 0.1 * D, 0.12, N) * (1 - 0.9 * atm.now.gloom);
    q.skyT.value.copy(S.cTop ?? T.sky.cTop).multiplyScalar(1.15 + 0.45 * N); q.skyH.value.copy(S.cHz ?? T.sky.cHz).lerp(S.cHor ?? T.sky.cHor, D).multiplyScalar(1 - 0.2 * D).lerp(scene.fog.color, atm.now.gloom);
    q.haze.value.copy(scene.fog.color); b.haze.value.copy(scene.fog.color);
    const l = (1 - 0.66 * D) * (1 - N) + 0.05 * N; q.deep.value.setRGB(0.004, 0.06, 0.15).multiplyScalar(l * 1.1); q.mid.value.setRGB(0.006, 0.17, 0.27).multiplyScalar(l * 1.15); q.shal.value.setRGB(0.1, 0.46, 0.46).multiplyScalar(l * 1.1); q.foamC.value.setRGB(0.95, 0.98, 1).multiplyScalar((1 - 0.38 * D) * (1 - N) + 0.12 * N); if (atm.now.gloom > 0.01) for (const c of [q.deep.value, q.mid.value, q.shal.value]) { const l = c.r * 0.3 + c.g * 0.5 + c.b * 0.2; c.lerp(_cA.setRGB(l * 0.62, l * 0.78, l * 0.86), atm.now.gloom * 0.72); }      // no turquoise water under a grey sky
    b.sunC.value.copy(sun.color).multiplyScalar(baseLight.sun / Math.PI); b.amb.value.copy(hemi.color).multiplyScalar(baseLight.hemi / Math.PI * 1.25); b.lit.value = 1.6 * N + 0.8 * D * (1 - N);
  }
  setVillageGlow(kv * (B.glowW ?? 0));
  if (atm.now.gloom > 0.01) for (const c of [hemi.color, hemi.groundColor]) { const l = c.r * 0.3 + c.g * 0.55 + c.b * 0.15; c.lerp(_cA.setRGB(l * 0.96, l, l * 1.06), atm.now.gloom * 0.62); }      // under a closed sky the light is grey
  sunHaze(u.sun.value, u.cHor.value, u.cGlow.value, u.glow.value, scene.fog.color, (1 - atm.now.gloom) * (1 - 0.7 * atm.n));
  baseLight.side = lerpN(0.16, 0.27, atm.d) * (1 - 0.6 * atm.n);
  applyFog(); farLight();
}
// the light of the hour, for what works out its own shading: the far mountains and the grass
function farLight() {
  { const k = baseLight.sun / Math.PI * Math.max(0, mood.dir.y) * 0.2 * (1 - 0.3 * WX.wxA.value.z); BOUNCE[0] = sun.color.r * k; BOUNCE[1] = sun.color.g * k * 0.95; BOUNCE[2] = sun.color.b * k * 0.86; }
  smoke.mesh.material.uniforms.tint.value.setRGB(0.56, 0.52, 0.58).multiplyScalar(1 - 0.8 * atm.n - 0.25 * atm.d * (1 - atm.n));
  farU.sun.value.copy(mood.dir); farU.sunC.value.copy(sun.color).multiplyScalar(baseLight.sun / Math.PI * (1 - 0.25 * WX.wxA.value.z)); farU.amb.value.copy(hemi.color).multiplyScalar(baseLight.hemi / Math.PI * 1.15); farU.haze.value.copy(scene.fog.color).lerp(HAZE, 0.6 * Math.max(0, 1 - atm.n - atm.d) * (1 - atm.now.gloom)); farU.snow.value = atm.white;
  const f = scene.fog, x = Math.min(viewRange(), f.far); farU.hz.value.set(x, Math.min(1, Math.max(0, (x - f.near) / (f.far - f.near))), 21000 * (1 - 0.9 * Math.min(1, atm.now.fog + atm.now.rain * 0.6)) + 250, 1 - atm.n * 0.7);
}
// the reflections follow a sky that changes: drawn anew now and then, never while nothing changes
let envKey = null, winKey = null, matT = 0; const oldEnv = [];
function liveEnv(dt) {
  if (!atm.live) return; const T = TOD.live; matT += dt; if (matT < 1.6) return; const k = atm.mixKey;
  if (envKey === null || Math.abs(k - envKey) > 0.11) { envKey = k; matT = 0; const u2 = skyScene.children[0].material.uniforms; for (const [n, v] of Object.entries(T.sky)) { if (v.isColor) u2[n].value = v.clone(); else u2[n].value = v; } u2.sun.value = atm.sun.clone(); u2.fogC.value = T.fog.clone(); oldEnv.push(envs.live, carEnvs.live); envs.live = pmrem.fromScene(skyScene, 0.02).texture; const c = lerpN(1 - 0.72 * atm.d, 0.07, atm.n); envGround(carSky, [0.2 * c, 0.195 * c, 0.185 * c], [0.1 * c, 0.11 * c, 0.1 * c]); carEnvs.live = pmrem.fromScene(carSky, 0.015).texture; todMaterials(scene); rememberGlow(); if (car) todMaterials(car.root, true); while (oldEnv.length) oldEnv.shift()?.dispose(); winKey = T.win; }
  else if (winKey === null || Math.abs(T.win - winKey) > 0.07) { winKey = T.win; matT = 0; todMaterials(scene); rememberGlow(); }
}
let autoLamp = null;
let roomI = null;      // in a room of friends: what its host has set, for as long as one is in it (one's own settings stay as they are)
function setClock(m) { if (!roomI) store.set('fd-time', m); atm.setTime(m); envKey = winKey = null; autoLamp = null; setTod(atm.live ? 'live' : m, true); }
function setSky(k, quick = true) { if (!roomI) store.set('fd-weather', k); atm.setWeather(k, quick); }
function setTod(mode, force) {
  if (!TOD[mode] || (mode === todMode && !force)) return;
  todMode = mode; if (mode !== 'live' && !roomI) store.set('sd-tod', mode);
  const T = TOD[mode], u = sky.material.uniforms, u2 = skyScene.children[0].material.uniforms;
  if (!envs[mode] || !carEnvs[mode]) {        // reflections of this sky (rendered once, from its own copy of the sky)
    for (const [k, v] of Object.entries(T.sky)) { if (v.isColor) u2[k].value = v.clone(); else u2[k].value = v; }
    u2.sun.value = mode === 'live' ? atm.sun.clone() : new THREE.Vector3(...T.sunDir).normalize(); u2.fogC.value = C3(1, 1, 1).set(T.fog);
    if (!envs[mode]) envs[mode] = pmrem.fromScene(skyScene, 0.02).texture;
    envGround(carSky, ...(CAR_GROUND[mode] || (atm.n > 0.5 ? CAR_GROUND.night : atm.d > 0.5 ? CAR_GROUND.dusk : CAR_GROUND.day))); carEnvs[mode] = pmrem.fromScene(carSky, 0.015).texture;
  }
  if (mode === 'live') envKey = atm.mixKey;
  todMaterials(scene); rememberGlow();
  if (car) todMaterials(car.root, true);
  if (MOOD.coast[mode].dir && mood.segC) segDir(mood.segC, MOOD.coast[mode].dir, moodDirC);
  if (MOOD.stone[mode].dir && mood.segV) segDir(mood.segV, MOOD.stone[mode].dir, moodDirV);
  applyMood(Math.max(0, mood.c), Math.max(0, mood.v), true);
}
const _mw = [0, 0, 0];
let snowK = 0, regT = 9;
// the colours of earth and rock belong to the country one drives through
function region() {
  const r = canyon.route; if (r) { r.clim(sim.x, sim.z); setRegion(r.med, r.wet, r.g1 * 0.5 + 0.5, r.g2 * 0.5 + 0.5); GU.uSt.value = 0.1 * r.wet * r.away; GU.uO.value.set(r.ox, r.oz); }
  else { const s = canyon.sAt(canyon.ni); setRegion(0.4, 0.35, 0.5 + 0.5 * Math.sin(s / 2300), 0.5 + 0.5 * Math.sin(s / 1700 + 2), 0); GU.uO.value.set(0, 0); }
}
// what stands beside the road just here (for the mirror image in the paint), whether the car has left the asphalt (for the dust)
const side = { l: 3, r: 3, u: 0, off: false, c: new THREE.Color(), t: 1 };
function roadside(dt) {
  if ((side.t += dt) > 0.4) { side.t = 0;
    if (loc === 'canyon') {
      const s = canyon.sAt(canyon.ni), L = canyon.locate(sim.x, sim.z), y = canyon.lyK(canyon.ni), f = Math.sin(sim.psi), c = Math.cos(sim.psi), h = (q) => Math.max(-5, Math.min(26, groundH(sim.x + c * q, sim.z - f * q) - carY));
      side.u = canyon.route ? canyon.route.urb(s) : canyon.zoneAt(s) === 'town' ? 0.7 : 0; side.off = canyon.off ? canyon.off.edge > 2.6 : L.d > y.eL + 0.5 || -L.d > y.eR + 0.5; side.gl = Math.max(0.5, h(15) + 2.2) * (1 - side.u) + 9 * side.u; side.gr = Math.max(0.5, h(-15) + 2.2) * (1 - side.u) + 9 * side.u;
      GU.uEd.value = lerpN(y.eL + y.eR > 20 ? 0.6 : 1, 0.4, side.u);
    }
  }
  const k = Math.min(1, dt * 1.6), A = RF.rfA.value, u = side.u, a = GU.uSA.value; side.l += ((tunF > 0.5 ? 14 : side.gl) - side.l) * k; side.r += ((tunF > 0.5 ? 14 : side.gr) - side.r) * k;
  A.set(Math.sin(sim.psi), Math.cos(sim.psi), (A.z + (sim.vx * Math.sin(sim.psi) + sim.vz * Math.cos(sim.psi)) * dt + 100) % 100, running || photo.on ? 0.9 : 0.55); RF.rfB.value.set(side.l, side.r, 0, 0);
  const E = baseLight.sun * 0.3 * (1 - tunF), H = baseLight.hemi * 0.7 * (1 - 0.8 * tunF), C = (al, q) => al * (sun.color[q] * E + hemi.color[q] * H + sodium[q] * tunF * 0.8) / Math.PI; RF.rfC.value.setRGB(C(lerpN(0.12 + a.r * 0.3, 0.5, u), 'r'), C(lerpN(0.15 + a.g * 0.3, 0.46, u), 'g'), C(lerpN(0.06 + a.b * 0.3, 0.4, u), 'b'));
  if (running) dirt.step(dt, sim.speed, side.off && sim.speed > 3, atm.wet, atm.now.rain);
}
const _amb = new THREE.Color(), _skyIn = new THREE.Color();
function snowStep(dt) {
  const b = baseLight, n = lamps.near || [], own = hudCache.incar && cockpit?.room?.m; _amb.copy(hemi.color).multiplyScalar(b.hemi * 0.42).add(_cB.copy(sun.color).multiplyScalar(b.sun * 0.1)); _amb.r = Math.min(1.1, _amb.r + 0.02); _amb.g = Math.min(1.1, _amb.g + 0.02); _amb.b = Math.min(1.1, _amb.b + 0.025);
  snowfall.update(dt, camera, snowK, renderer.domElement.height, running ? sim.vx : 0, 0, running ? sim.vz : 0, _amb, WX.wxL.value, WX.wxD.value, n, Math.max(0, Math.min(1, (atm.dark - 0.3) / 0.35)), own ? cockpit.room : null);
}
function moodStep(dt) {
  if (loc !== 'canyon') { if (mood.c || mood.v) applyMood(0, 0); snowK = atm.now.snow; snowStep(dt); return; }
  const s = canyon.sAt(canyon.ni), g = scenicNear(s, 0); scenicW(s, 260, _mw);
  if (canyon.route) { _mw[1] *= lerpN(0.25 + 0.25 * atm.d, 1, atm.n); mood.segC = mood.segV = null; mood.sea = _mw[0]; }
  else if (g) for (const q of g.segs) if (s > q.s0 - 120 && s < q.s1 + 120) {
    if (q.kind === 'coast' && mood.segC !== q) { mood.segC = q; q.hx = undefined; segDir(q, MOOD.coast[todMode].dir, moodDirC); }
    if (q.kind === 'stone' && mood.segV !== q) { mood.segV = q; q.hx = undefined; segDir(q, MOOD.stone[todMode].dir, moodDirV); }
  }
  // away from the sea a real road keeps the same clear air and blue sky, only less of it
  applyMood(canyon.route ? Math.max(_mw[0], ROUTEAIR[todMode] * (1 - _mw[1])) : _mw[0], _mw[1]);
  snowK += (Math.max(_mw[2], atm.now.snow) - snowK) * Math.min(1, dt * 1.5);
  snowStep(dt);
  birds.mesh.material.color.setHex(_mw[0] > 0.4 ? 0xe9edf0 : 0x1d1d22);
}

const hemi = new THREE.HemisphereLight(0x7a68b0, 0x2a1d1c, 0.75), skyLight = new SkyLight(scene);      // hemi only holds the colours; the light itself comes from the probe (real.js)
const ambient = new THREE.AmbientLight(0x3c2c3c, 0.3); scene.add(ambient);
const fill = new THREE.DirectionalLight(0x9fb0ff, 0.55);
const sun = new THREE.DirectionalLight(0xffa060, 2.0);
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { near: 1, far: 300 });
scene.add(sun, sun.target); shadowOnlyHooks(scene, sun);
// Where the sun's shadow map lies. Driving: a disc that starts just behind the camera and reaches ~75 m ahead of the car
// (its rim fades, see look.js). In the garage: only around the car, and much sharper.
const shade = { r: 0, x: 0, z: 0 }, _sx = new THREE.Vector3(), _sy = new THREE.Vector3(), _sc = new THREE.Vector3(), UPV = new THREE.Vector3(0, 1, 0);
function aimSun(dir, yaw) {
  const r = !running ? 14 : quality === 'high' ? 48 : 42, ahead = running ? r * 0.62 : 0, c = sun.shadow.camera;
  if (shade.r !== r) { shade.r = r; c.left = c.bottom = -r; c.right = c.top = r; c.updateProjectionMatrix(); }
  const texel = 2 * r / sun.shadow.mapSize.x; sun.shadow.normalBias = 0.01 + texel * 2.4; sun.shadow.bias = -0.00015 - texel * 0.0055;
  if (walk.on) _sc.set(walk.x + Math.sin(walk.yaw) * 14, walk.y, walk.z + Math.cos(walk.yaw) * 14); else _sc.set(sim.x + Math.sin(yaw) * ahead, carY, sim.z + Math.cos(yaw) * ahead); shade.x = _sc.x; shade.z = _sc.z;
  // move in whole shadow pixels, or the edges of standing shadows crawl
  _sx.crossVectors(UPV, dir).normalize(); _sy.crossVectors(dir, _sx);
  const a = _sc.dot(_sx), b = _sc.dot(_sy); _sc.addScaledVector(_sx, Math.round(a / texel) * texel - a).addScaledVector(_sy, Math.round(b / texel) * texel - b);
  sun.target.position.copy(_sc); sun.position.copy(_sc).addScaledVector(dir, 140);
  canyon.shade = shade;
}

const canyon = new Canyon(scene, env, { shadows: quality !== 'low', dens: { high: 1, medium: 0.7, low: 0.4 }[quality] ?? 0.7 });
// what a real route brings along: the far country, lights of towns, grass, turbines
const extras = { far: null, town: null, grass: null, wind: null };
function dropExtras() { for (const k in extras) { extras[k]?.dispose(); extras[k] = null; } }
function makeExtras(r) { dropExtras(); if (r.horizon) extras.far = new FarLand(scene, r, r.horizon.mid, r.horizon.far); extras.town = new TownLights(scene, r); extras.wind = new Turbines(scene, r); extras.life = new Wonders(scene, r); setGrass(); }
function setGrass() { extras.grass?.dispose(); extras.grass = null; if (canyon.route && quality !== 'low') extras.grass = new Grass(scene, canyon.route, canyon.land, quality === 'high' ? 1 : 0.6); }
const glass = new Glass(renderer);
const rain = new Rain(scene, isTouch ? 1800 : 2600), lamps = new Lamps(scene, 420), gLight = { sun: new THREE.Color(), amb: new THREE.Color() };
const birds = new Birds(scene), snowfall = new Flakes(scene, isTouch ? 2000 : 2800), spots = new LampSpots(scene, canyon.mats.lampHead), head = new Head();
const HAZE = new THREE.Color(0xa3bfd9);
const baseLight = { hemi: hemi.intensity, sun: sun.intensity, fill: fill.intensity, fillCol: fill.color.clone(), side: 0.2 };
const sodium = new THREE.Color(1.0, 0.6, 0.3);
let carEnvMats = [], tunF = 0;
const smoke = new Smoke(scene, isTouch ? 1100 : 1800);
const marks = new Marks(scene, 4600);
let car = null, flames = [], carIdx = store.get('sd-car', 0), colorIdx = store.get('sd-color', null), loc = 'none', livery = store.get('sd-livery', 'plain'), stages = store.get('sd-stages', {});
if (!(carIdx >= 0 && carIdx < CARS.length)) carIdx = 0;
const stageOf = (i = carIdx) => stages[CARS[i].id] || 0;
let tuned = tune(CARS[carIdx], stageOf());
const def = () => ({ ...CARS[carIdx], phys: tuned.phys, sound: tuned.sound });

let composer, bloom, film = store.get('fd-film', true), headK = store.get('fd-head', 1), handsOn = store.get('fd-hands', true);      // film: the picture of a night film; headK: how much the head moves in the cockpit (0, 0.5, 1)
const lens = new Streak();
function setupComposer() {
  const rt = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, samples: 4 });
  composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.55, 0.55, 0.82);
  // Only lamps glow. A white wall in full sun is brighter than a lit window at dusk, so the limit follows the light of the
  // hour (glowAt, a little above sunlit white), and it goes by the strongest channel, so that brake lights still count.
  bloom.materialHighPassFilter.fragmentShader = `uniform sampler2D tDiffuse; uniform float luminosityThreshold; varying vec2 vUv; ${SOUND}
    void main() { vec4 t = min( sound( tDiffuse, vUv ), vec4( 9000. ) ); float m = max( t.r, max( t.g, t.b ) ); gl_FragColor = vec4( t.rgb * smoothstep( luminosityThreshold, luminosityThreshold * 1.35, m ), t.a ); }`;
  { const set = bloom.setSize.bind(bloom); bloom.setSize = (w, h) => { set(Math.ceil(w / 2), Math.ceil(h / 2)); lens.setSize(bloom.renderTargetBright.width, bloom.renderTargetBright.height); }; }     // a glow is soft anyway: a quarter of the pixels does it
  // the pass normally blends its glow back over the picture, which makes the anti-aliased buffer resolve twice;
  // here the glow stays in its own small buffer and the output pass adds it
  bloom.render = function (rd, _w, rb) {
    const ac = rd.autoClear, q = this.fsQuad; rd.getClearColor(this._oldClearColor); this.oldClearAlpha = rd.getClearAlpha(); rd.autoClear = false; rd.setClearColor(this.clearColor, 0);
    this.highPassUniforms.tDiffuse.value = rb.texture; this.highPassUniforms.luminosityThreshold.value = this.threshold;
    q.material = this.materialHighPassFilter; rd.setRenderTarget(this.renderTargetBright); rd.clear(); q.render(rd);
    let src = this.renderTargetBright;
    for (let i = 0; i < this.nMips; i++) {
      const m = q.material = this.separableBlurMaterials[i];
      m.uniforms.colorTexture.value = src.texture; m.uniforms.direction.value = UnrealBloomPass.BlurDirectionX; rd.setRenderTarget(this.renderTargetsHorizontal[i]); rd.clear(); q.render(rd);
      m.uniforms.colorTexture.value = this.renderTargetsHorizontal[i].texture; m.uniforms.direction.value = UnrealBloomPass.BlurDirectionY; rd.setRenderTarget(this.renderTargetsVertical[i]); rd.clear(); q.render(rd);
      src = this.renderTargetsVertical[i];
    }
    q.material = this.compositeMaterial; this.compositeMaterial.uniforms.bloomStrength.value = this.strength; this.compositeMaterial.uniforms.bloomRadius.value = this.radius; this.compositeMaterial.uniforms.bloomTintColors.value = this.bloomTintColors;
    rd.setRenderTarget(this.renderTargetsHorizontal[0]); rd.clear(); q.render(rd);
    lens.render(rd, this.renderTargetBright.texture, this.renderTargetsHorizontal[0]);
    grade.uniforms.tGlow.value = this.renderTargetsHorizontal[0].texture;
    rd.setClearColor(this._oldClearColor, this.oldClearAlpha); rd.autoClear = ac;
  };
  composer.addPass(bloom);
  // tone mapping, colour space and the final grade (vignette, gentle S-curve, fine grain against banding) in one pass
  const out = grade = new OutputPass();
  Object.assign(out.uniforms, { t: { value: 0 }, vig: { value: 0.32 }, sat: { value: 1 }, drops: { value: 0 }, mblur: { value: 0 }, asp: { value: 1 }, look: { value: 0 }, con: { value: 0.12 }, film: { value: 0 }, tGlow: { value: null } }, SMEAR.uniforms(), BEAM.uniforms(), Glass.uniforms());
  const src = out.material.fragmentShader, end = src.lastIndexOf('}');
  out.material.fragmentShader = src.slice(0, end).replace('gl_FragColor = texture2D( tDiffuse, vUv );', `vec2 uv = vUv;
        if (drops > .01) { vec2 g = uv * vec2(asp, 1.) * 11.; vec2 id = floor(g), f = fract(g) - .5; float n = gh0(id), life = fract(t * .02 + n * 7.); vec2 o = (vec2(gh0(id + 3.), gh0(id + 7.)) - .5) * .5; float r = (.1 + .17 * n) * step(n, drops * .75) * smoothstep(0., .08, life) * (1. - life); o.y -= life * life * .22; float m = r > .01 ? 1. - smoothstep(r * .5, r, length((f - o) * vec2(1., .85))) : 0.; uv -= (f - o) * m * .13 * smoothstep(.4, .5, uv.y); }
        gl_FragColor = texture2D( tDiffuse, uv );
        if (mblur > .002) { vec2 q = vUv - vec2(.5, .46); float k = smoothstep(.07, .32, dot(q, q)); if (k > .01) { vec2 s = q * mblur * k; vec3 a = gl_FragColor.rgb; for (int i = 1; i < 5; i++) a += texture2D(tDiffuse, uv - s * float(i)).rgb; gl_FragColor.rgb = a / 5.; } }
        ${SMEAR.glsl}${BEAM.glsl}${Glass.glsl}gl_FragColor.rgb += texture2D( tGlow, vUv ).rgb;`).replace('void main() {', `uniform float t, vig, sat, drops, mblur, asp, look, con, film; uniform sampler2D tGlow; ${SMEAR.pars}
      float gh0(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
      ${BEAM.pars}${Glass.pars}      float gh(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)) + t) * 43758.5453); }
      void main() {`) + `
        vec3 c = clamp(gl_FragColor.rgb, 0.0, 1.0);
        c = mix(c, c*c*(3.0-2.0*c), con);
        if (film > .01) c = mix(c, c * c / (c + .045) * 1.05, film * .62);      // the foot of the film curve: what is nearly dark goes black
        float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
        c = max(vec3(0.), mix(vec3(l), c, sat));                              // colour strength of the place
        c *= mix(vec3(0.97, 0.99, 1.04), vec3(1.03, 1.0, 0.96), smoothstep(0.15, 0.75, l));   // cool shade, warm sun
        vec2 d = vUv - 0.5; c *= 1.0 - vig * dot(d, d) * 2.2;
        if (look > .5) { float g = dot(c, vec3(.3, .59, .11)); c = look < 1.5 ? c * vec3(1.09, 1.0, .86) + vec3(.02, .008, 0.) : look < 2.5 ? vec3(g * g * (3. - 2. * g)) : look < 3.5 ? mix(vec3(g), c, .72) * vec3(.95, 1.0, 1.04) + vec3(.045, .03, .05) * (1. - g) : mix(vec3(g), c, 1.35); }
        c += (gh(gl_FragCoord.xy) - 0.5) * (0.018 + 0.014 * film);
        gl_FragColor = vec4(c, 1.0); }`;
  { const f = out.material.fragmentShader, k = f.indexOf('uniform float t, vig'); out.material.fragmentShader = 'precision highp float; precision highp int; precision highp sampler2D;\nout highp vec4 fragOut;\n' + (f.slice(0, k) + SOUND + f.slice(k).replace(/texture2D\(\s*(tDiffuse|tGlow)/g, 'sound($1')).replace(/\bvarying\b/g, 'in').replace(/\btexture2D\b/g, 'texture').replace(/\bgl_FragColor\b/g, 'fragOut');
    // (this pass is written in the old shader language, which cannot look at the bits of a number)
    out.material.vertexShader = out.material.vertexShader.replace(/\battribute\b/g, 'in').replace(/\bvarying\b/g, 'out'); out.material.glslVersion = THREE.GLSL3; }
  composer.addPass(out);
}
let grade;
setupComposer();
const DARK = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); DARK.needsUpdate = true;
function setFx() { fx.apply(QUALS.indexOf(quality)); bloom.enabled = fx.glow; if (!fx.glow) grade.uniforms.tGlow.value = DARK; }      // with the glow off the picture must not keep the last one

// resolution: the quality level sets the ceiling, resK is what the frame-rate governor allows of it at the moment
let resK = 1;
const pixelRatio = () => Math.max(0.6, Math.min(devicePixelRatio, { high: 2, medium: 1.5, low: 1 }[quality]) * resK);
function applyQuality() {
  const hi = quality === 'high', lo = quality === 'low';
  applyShadowFlags(); setFx();
  if (car) setGloss(car.paint, hi); for (const r of remotes.values()) setGloss(r.car.paint, hi);
  canyon.opt.shadows = !lo; canyon.opt.dens = hi ? 1 : lo ? 0.4 : 0.7;
  renderer.shadowMap.enabled = !lo; sun.castShadow = !lo;
  if (car) car.flash.visible = !lo; if (canyon.make) canyonTraffic();
  { const sz = hi ? 2048 : 1536; if (sun.shadow.mapSize.x !== sz) { sun.shadow.mapSize.set(sz, sz); shadowTarget(sun); } }
  { const n = hi && devicePixelRatio < 2 ? 4 : 2; for (const t of [composer.renderTarget1, composer.renderTarget2]) if (t.samples !== n) { t.samples = n; t.dispose(); } }   // dense phone screens need less smoothing
  bloom.strength = hi ? 0.55 : 0.5;
  applyFog(); if (canyon.route && (quality === 'low') === !!extras.grass) setGrass();
  resize();
}
// The size of the screen, also while an iPhone has enlarged the page (then innerWidth is that of the piece one sees)
const eye = window.visualViewport, page = document.documentElement, zoomed = () => !!eye && eye.scale > 1.01, viewW = () => (zoomed() ? page.clientWidth : innerWidth), viewH = () => (zoomed() ? page.clientHeight : innerHeight);
// A canvas that gets another size is empty, that is black, until the next picture is drawn. So the new size is only noted here and taken right before
// that picture (fit): done after it, every step of the frame-rate governor showed as a black flash.
let refit = false;
function resize() { refit = true; still = true; camera.aspect = viewW() / viewH(); camera.updateProjectionMatrix(); }
function fit() {
  refit = false; const w = viewW(), h = viewH(), k = pixelRatio(), s = renderer.domElement; renderer.setPixelRatio(k); if (s.width !== Math.floor(w * k) || s.height !== Math.floor(h * k)) renderer.setSize(w, h, false);
  if (quality !== 'low') { composer._pixelRatio = k; composer.setSize(w, h); }
}
addEventListener('resize', resize);
let still = false;      // a paused picture that has to be drawn once more

// ------------------------------------------------------------ input
// iPhones do not keep to "no zoom" in the head of the page: two thumbs on the glass are a pinch to them, two quick taps on the gas a double tap. So no touch on
// the picture and its buttons gets as far as that. Should the page be enlarged all the same, it is drawn smaller by as much, and nothing of it is lost
{
  const stop = (e) => { if (e.cancelable) e.preventDefault(); }, opt = { passive: false }, playing = () => running && $('intro').hidden, own = 'button:not(.btn),input,select,a,#rbox,#panes';
  for (const n of ['gesturestart', 'gesturechange', 'gestureend', 'dblclick']) document.addEventListener(n, stop, opt);
  document.addEventListener('touchstart', (e) => { if (e.touches.length > 1 || (playing() && !e.target.closest?.(own))) stop(e); }, opt);
  document.addEventListener('touchmove', (e) => { if (e.touches.length > 1 || (e.scale && e.scale !== 1) || (playing() && !e.target.closest?.(own))) stop(e); }, opt);
  const fit = () => { const b = document.body.style, z = zoomed(); if (!z && !b.transform) return; b.transformOrigin = '0 0'; b.transform = z ? `translate(${eye.pageLeft}px,${eye.pageTop}px) scale(${1 / eye.scale})` : ''; if (!z) resize(); }; for (const n of ['resize', 'scroll']) eye?.addEventListener(n, fit);
}
const inp = { throttle: 0, brake: 0, hand: false, steer: 0 };
const held = new Set();
const keys = new Keys(); let keyAsk = null;      // keyAsk: the key being chosen in Settings, { id, i }
// what a key does once, while the car (or whoever stands beside it) is on the road
const ONCE = {
  out: () => { if (walk.on) getIn(); else if (walk.can()) getOut(); }, photo: () => { if (walk.on) footPhoto(true); }, map: () => openMap(),
  reset: () => { if (!walk.on) resetCar(true); }, cam: () => { if (!walk.on) toggleCam(); }, mute: () => { if (!walk.on) toggleMute(); }, lights: () => { if (!walk.on) { lampKey = !lightsOn; setLights(!lightsOn); } }, gearbox: () => { if (!walk.on) setManual(!sim.manual); },
  up: () => { if (walk.on) return; sim.req = 1; if (!sim.manual) setManual(true); }, down: () => { if (walk.on) return; sim.req = -1; if (!sim.manual) setManual(true); },
};
addEventListener('keydown', (e) => {
  if (keyAsk) return; const k = keys.by[e.code];
  if (e.target.tagName === 'INPUT' && e.target.type !== 'range') { held.clear(); return; }
  if (e.ctrlKey || e.metaKey) return;
  if (running && !paused && k) { if (HOLD.has(k)) { held.add(k); if (isTouch) setTouch(false); } e.preventDefault(); }
  if (e.code === 'Escape' && !e.repeat) { if (photo.on) setPhoto(false); else if (paused) resume(); else if (running) pause(); }
  if (e.code === 'Enter' && !running && e.target === document.body) $('start').click();
  if (!running || paused || !k) return;
  if (k === 'flash') { if (!walk.on) beam(true); } else if (!e.repeat) ONCE[k]?.();
});
addEventListener('keyup', (e) => { const k = keys.by[e.code]; if (HOLD.has(k)) held.delete(k); if (k === 'flash') beam(false); });
addEventListener('blur', () => { held.clear(); beam(false); });
// (not one of the driving keys: flashing does not take the wheel from the autopilot)
{ const el = $('bf'); el.addEventListener('pointerdown', (e) => { e.preventDefault(); el.setPointerCapture?.(e.pointerId); beam(true); }); for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(n, () => beam(false)); el.addEventListener('contextmenu', (e) => e.preventDefault()); }
for (const [id, d] of [['gu', 1], ['gd', -1]]) $(id).addEventListener('pointerdown', (e) => { e.preventDefault(); sim.req = d; $(id).classList.add('on'); setTimeout(() => $(id).classList.remove('on'), 120); });
function setManual(m) {
  sim.manual = m; store.set('sd-manual', m);
  document.body.classList.toggle('manual', m);
  if (running && !paused) say(m ? (isTouch ? 'Manual gears: + and −' : `Manual gears: ${keys.first('up') || '–'} / ${keys.first('down') || '–'}`) : 'Automatic gears');
}
for (const el of document.querySelectorAll('[data-k]')) {
  const k = el.dataset.k;
  const down = (e) => { e.preventDefault(); el.setPointerCapture?.(e.pointerId); held.add(k); el.classList.add('on'); };
  const up = (e) => { e.preventDefault(); held.delete(k); el.classList.remove('on'); };
  el.addEventListener('pointerdown', down);
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  el.addEventListener('lostpointercapture', up);
  el.addEventListener('contextmenu', (e) => e.preventDefault());
}
// sliding wheel: touch anywhere on it and slide; the further, the more lock (a little slide = a little steering)
let slide = null;
{ const sw = $('sw'), knob = sw.firstElementChild; let id = null, x0 = 0;
  const set = (x) => { const R = sw.clientWidth * 0.36, v = Math.max(-1, Math.min(1, (x - x0) / R)); slide = Math.sign(v) * Math.pow(Math.abs(v), 1.25); knob.style.transform = `translateX(${v * R}px) rotate(${v * 70}deg)`; };
  sw.addEventListener('pointerdown', (e) => { e.preventDefault(); if (id !== null) return; id = e.pointerId; sw.setPointerCapture?.(id); x0 = e.clientX; set(x0); });
  sw.addEventListener('pointermove', (e) => { if (e.pointerId === id) set(e.clientX); });
  const up = (e) => { if (e.pointerId !== id) return; id = null; slide = null; knob.style.transform = ''; };
  for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) sw.addEventListener(n, up);
}
let thrRamp = 0;
function readInput(dt = 1 / 60) {
  // throttle ramps (0.3 s up, 0.17 s down) so short taps feather the angle
  const want = held.has('gas') ? 1 : 0;
  thrRamp += Math.sign(want - thrRamp) * Math.min(Math.abs(want - thrRamp), dt * (want > thrRamp ? 3.3 : 6));
  inp.throttle = thrRamp;
  inp.brake = held.has('brake') ? 1 : 0;
  inp.hand = held.has('hand');
  inp.steer = slide ?? (held.has('right') ? 1 : 0) - (held.has('left') ? 1 : 0);
}

// ------------------------------------------------------------ audio
let cabinAir = false, shifting = false, echoT = 0, audio = null, muted = store.get('sd-muted', false), volume = store.get('sd-vol', 0.8); if (!(volume > 0 && volume <= 1)) volume = 0.8;
async function startAudio() {
  if (audio) { audio.ctx.resume(); return; }
  const ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
  const master = ctx.createGain(); master.gain.value = muted ? 0 : volume;
  // The last stage stays out of the way: a light, slow squeeze and a curve that is straight up to 0.7. Peaks of the engine
  // stay below that, so nothing breaks up. A phone's speaker cannot play the lowest notes and rattles when it is made to.
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.knee.value = 14; comp.ratio.value = 2.5; comp.attack.value = 0.02; comp.release.value = 0.25;
  const hp = [-2.3, 2.3].map((q) => { const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.Q.value = q; return f; }), post = ctx.createGain();
  const clip = ctx.createWaveShaper(), cv = new Float32Array(4097);
  for (let i = 0; i < 4097; i++) { const x = i / 2048 - 1, m = Math.abs(x); cv[i] = Math.sign(x) * (m < 0.7 ? m : 0.7 + 0.27 * Math.tanh((m - 0.7) / 0.27)); }
  clip.curve = cv; clip.oversample = '4x';
  master.connect(hp[0]); hp[0].connect(hp[1]); hp[1].connect(comp); comp.connect(post); post.connect(clip); clip.connect(ctx.destination);
  const conv = ctx.createConvolver(); conv.buffer = makeIR(ctx);
  const wet = ctx.createGain(); wet.gain.value = 0.9; conv.connect(wet); wet.connect(master);
  // slapback from nearby walls: short feedback delay, its level follows the surroundings (street canyon, tunnel)
  const slapIn = ctx.createGain(), dly = ctx.createDelay(0.2), fb = ctx.createGain(), slapLP = ctx.createBiquadFilter(), slap = ctx.createGain();
  dly.delayTime.value = 0.034; fb.gain.value = 0.38; slapLP.type = 'lowpass'; slapLP.frequency.value = 2600; slap.gain.value = 0.1;
  slapIn.connect(dly); dly.connect(slapLP); slapLP.connect(fb); fb.connect(dly); slapLP.connect(slap); slap.connect(master);
  let send, mode;
  try {
    await ctx.audioWorklet.addModule(new URL('./synth.js', import.meta.url));
    const node = new AudioWorkletNode(ctx, 'sahin-synth', { numberOfInputs: 0, numberOfOutputs: 2, outputChannelCount: [2, 2] });
    node.connect(master, 0); node.connect(conv, 1); node.connect(slapIn, 0);
    send = (m) => node.port.postMessage(m); mode = 'worklet';
  } catch (err) {
    mode = 'script:' + err;
    const s = new Synth(ctx.sampleRate);
    const sp = ctx.createScriptProcessor(2048, 0, 2);
    let sl = new Float32Array(2048), sr = new Float32Array(2048);
    sp.onaudioprocess = (e) => {
      const L = e.outputBuffer.getChannelData(0), R = e.outputBuffer.getChannelData(1), n = L.length;
      if (sl.length < n) { sl = new Float32Array(n); sr = new Float32Array(n); }
      s.render(L, R, sl, sr, n);
      for (let i = 0; i < n; i++) { L[i] += sl[i] * 0.25; R[i] += sr[i] * 0.25; }
    };
    sp.connect(master); sp.connect(slapIn);
    send = (m) => s.msg(m);
  }
  await ctx.resume();
  audio = { ctx, master, send, mode, wet, slap, fb, dly, hp, post }; setSpk(spk);
  send({ prof: def().sound, p: { on: 1, limit: def().phys.rpmLimit } });
}
// what the sound comes out of: the phone's own small speaker, or headphones and anything bigger
let spk = store.get('sd-spk', isTouch ? 'phone' : 'big');
function setSpk(v) { spk = v; store.set('sd-spk', v); if (!audio) return; const small = v === 'phone'; for (const f of audio.hp) f.frequency.value = small ? 95 : 28; audio.post.gain.value = small ? 0.9 : 0.8; audio.send({ p: { small: small ? 1 : 0 } }); }
function makeIR(ctx) {
  const len = Math.floor(ctx.sampleRate * 1.8), b = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch); let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / ctx.sampleRate;
      const k = 0.15 + 0.85 * Math.exp(-t / 0.5);
      lp += ((Math.random() * 2 - 1) - lp) * k;
      d[i] = t < 0.012 ? 0 : lp * Math.exp(-t / 0.42) * 0.6;
    }
    for (const [t, a] of [[0.068, 0.5], [0.11, 0.35], [0.163, 0.3], [0.24, 0.2]]) { const i = Math.floor((t + ch * 0.007) * ctx.sampleRate); d[i] += a; d[i + 1] += a * 0.6; }
  }
  return b;
}
function toggleMute() {
  muted = !muted; store.set('sd-muted', muted);
  if (audio) audio.master.gain.setTargetAtTime(muted ? 0 : volume, audio.ctx.currentTime, 0.05); tuner.level();
  $('vol').value = muted ? 0 : Math.round(volume * 100);
  if (running) say(muted ? 'Sound off' : 'Sound on');
}
document.addEventListener('visibilitychange', () => { if (!audio) return; document.hidden || paused ? audio.ctx.suspend() : audio.ctx.resume(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && running && !paused && !net.room) pause(); if (document.hidden) tuner.hold(); else if (net.room && running) tuner.start(); });
// a call or another app may have stopped the game's sound: the next touch brings it back
addEventListener('pointerdown', () => { if (audio && running && !paused && audio.ctx.state !== 'running') audio.ctx.resume().catch(() => {}); }, { passive: true });

// ------------------------------------------------------------ game state
const sim = new Car(tuned.phys);
let physMode = store.get('sd-phys', 'drift') === 'real' ? 'real' : 'drift';
sim.mode = physMode;
function setPhys(m) { physMode = m; store.set('sd-phys', m); sim.mode = m; sim.w = sim.S = null; sim.ndOn = false; sim.tc = tcLevel; }
// traction control (realistic physics only): 0 off, 1 sport, 2 on
let tcLevel = +store.get('sd-tc', 1); if (![0, 1, 2].includes(tcLevel)) tcLevel = 1; sim.tc = tcLevel;   // Spor by default
function setTC(l) { tcLevel = l; store.set('sd-tc', l); sim.tc = l; }
// car meshes come from Blender-built GLB files, loaded on first use (the rest preload in the background)
let carReq = 0;
const disposeOwn = (root) => root.traverse((o) => { if (o.userData.own) o.geometry.dispose(); });
let modelsJob = null;
const allModels = () => (modelsJob ??= Promise.all(CARS.map((c) => loadCarModel(c.id).catch(() => {}))));
// traffic: the game's own car models in everyday colours, some of them taxis
const TCOL = [0xcfcfca, 0xcfcfca, 0x111114, 0x8a8d92, 0x5d6066, 0x1d2f55, 0x6b1218, 0xc9c3b4, 0x2b3a33];
const CK = ['car', 'truck', 'car', 'lorry', 'car', 'minibus', 'car', 'bus', 'car', 'van', 'car', 'car'];
const OLDIES = [3, 4, 0, 5, 1, 2];                                    // the player's own cars also turn up now and then
const VANCOL = [0xeceded, 0xeceded, 0x9da1a5, 0x1f3a66, 0xeceded, 0xc9702a];
// on a visitors' day at the Nordschleife: sports cars, and what people came in
const OWNCARS = ROADCARS;
function ringCar(i) { const e = envNow(), k = (i * 7919 >>> 2) % 100; if (k < 62) return makeTrafficCar(OWNCARS[(i * 5 + 1) % OWNCARS.length], COLORS[(i * 3 + 2) % COLORS.length], e).then((o) => (o.fast = 1.12, o)); const p = ['kirlangic', 'turna', 'toygar', 'turna', 'keklik'][i % 5]; return makeTrafficCar(MODERN[p], streetPick(i).color, e); }
function streetCar(i) {
  if (canyon.route?.ring) return ringCar(i);
  const k = CK[i % 12], e = envNow(), n = i / 12 | 0, ad = k === 'lorry' ? n % 2 === 0 : k === 'truck' ? n % 2 === 1 : k === 'bus', old = () => makeVehicle(k === 'truck' || k === 'lorry' || k === 'bus' ? k : 'truck', e, (i * 7919 >>> 3) % 30, ad ? { c: (n + (k === 'bus' ? 1 : k === 'truck' ? 1 : 0)) % 3, small: quality === 'low' } : null);      // every second lorry, and the buses, carry a poster (ads.js)
  if (k === 'minibus') return makeTrafficCar(MODERN.turacm, i % 24 < 12 ? 0xe3b21a : 0xeceded, e).catch(old);
  if (k === 'van') return makeTrafficCar(MODERN.turac, VANCOL[(i / 12 | 0) % VANCOL.length], e).catch(old);
  if (k !== 'car') return old();
  const taxi = i % 7 === 3, p = taxi ? { id: i % 2 ? 'turna' : 'leylek', color: 0xf2c200 } : streetPick(i), was = () => makeTrafficCar(ROADCARS[taxi ? 0 : OLDIES[i % OLDIES.length]], taxi ? 0xf2c200 : TCOL[(i * 4 + 1) % TCOL.length], e, taxi);
  return p.id === 'old' ? was() : makeTrafficCar(MODERN[p.id], p.color, e, taxi).catch(was);
}
const envNow = () => envs[todMode] || env;
const TRAF = [['No traffic', 0], ['Very light', 0.35], ['Light', 0.65], ['Normal', 1], ['Busy', 1.5], ['Heavy', 2.1], ['Rush hour: gaps to weave through', 3]]; let trafK = +store.get('fd-traffic', 3); if (!TRAF[trafK]) trafK = 3; const trafNow = () => (roomI && TRAF[roomI.traf] ? roomI.traf : trafK);
async function setCar(i, ci = colorIdx, lv = livery) {
  carIdx = i; colorIdx = ci; livery = lv; store.set('sd-car', i); store.set('sd-color', ci); store.set('sd-livery', lv);
  const d = CARS[i];
  tuned = tune(d, stageOf(i));
  const req = ++carReq;
  if (!carModelReady(d.id) || !roadModelReady(d.id) || (d.cabin && !cabinModel(d.id))) {
    $('carinfo').textContent = 'Loading the car…';
    // without the road model the detailed one is driven
    try { await Promise.all([loadCarModel(d.id), loadRoadModel(d.id).catch((e) => console.warn(e)), loadCabin(d.id).catch((e) => console.warn(e))]); } catch (e) { console.error(e); $('carinfo').textContent = 'The car did not load. Check your connection and pick it again.'; return; }
    renderGarage();
    if (req !== carReq) return;
  }
  if (car) { scene.remove(car.root); car.blur?.dispose(); car.beam?.dispose(); car.mats?.plate?.map?.dispose(); disposeOwn(car.root); }
  try { car = buildCar(d, ci === null ? d.color : COLORS[ci], env, lv); }
  catch (e) { console.error(e); delete CUSTOM[d.id]; say('Your model did not fit this car, so the original is used'); car = buildCar(d, ci === null ? d.color : COLORS[ci], env, lv); }
  if (!car.custom || !car.custom.anims) mergeCar(car);
  wheelBlur(); car.beam = new Beam(car, d); dirt.clean();
  setLights(lightsOn, true, false); car.pop?.(10, lampsUp());
  todMaterials(car.root, true);
  scene.add(car.root);
  if (cockpit) cockpit.dispose();
  cockpit = new Cockpit(d, car); cockpit.active = camMode === 2 && running;
  flames = car.tips.map((p) => new Flame(car.body, p));
  carEnvMats = []; car.root.traverse((o) => { if (o.material) for (const m of [].concat(o.material)) if (m.envMap && !m.userData.cab && !carEnvMats.some((q) => q[0] === m)) carEnvMats.push([m, m.envMapIntensity]); });
  sim.setParams(tuned.phys);
  audio?.send({ prof: tuned.sound, p: { limit: tuned.phys.rpmLimit } });
  applyShadowFlags(); setGloss(car.paint, quality === 'high'); car.flash.visible = quality !== 'low';
  still = true;
}
const dirt = new Dirt();
function wheelBlur() { car.blur?.dispose(); if (car.blur) for (const q of car.blur.list) q.m.removeFromParent(); car.blur = new WheelBlur(renderer, car, CARS[carIdx], carWheel(CARS[carIdx].id), carEnvs[todMode] || env); }
// headlights: L key / HUD button; a custom model's own animation (pop-up lamps...) follows them
let lightsOn = store.get('sd-lights', true) !== false, lampKey = false;
// lamps that rise out of the bonnet: up when it is dark, when the driver asks for them, and for a flash
const lampsUp = () => beamOn || (lightsOn && (lampKey || atm.dark > 0.42));
function setLights(on, instant = false, keep = true) {
  lightsOn = on; if (keep) store.set('sd-lights', on);
  if (!car) return;
  car.spotOn = on;          // the lamp itself always stays in the scene: adding or removing a light rebuilds every shader
  car.headMat.color.setRGB(1, 0.95, 0.85).multiplyScalar(on ? 4 : 0.25);
  car.custom?.lights?.(on, instant);
  $('lightsBtn').setAttribute('aria-checked', on); still = true;
}
// collapse the car's static parts into one mesh per material (≈75 draw calls -> ≈20); moving parts keep their own groups
function mergeCar(c) {
  const holders = [c.root, c.body, ...(c.slots || [])]; for (const w of c.wheels) holders.push(w.pivot, w.spin);
  const stop = new Set(holders);
  c.root.updateMatrixWorld(true);
  for (const h of holders) {
    const inv = new THREE.Matrix4().copy(h.matrixWorld).invert(), groups = new Map(), found = [];
    const walk = (o) => { for (const ch of o.children) { if (stop.has(ch)) continue; if (ch === c.caster) continue; if (ch.isMesh && !Array.isArray(ch.material) && !ch.material.transparent && ch.renderOrder === 0 && !ch.isInstancedMesh) found.push(ch); walk(ch); } };
    walk(h);
    for (const m of found) {
      if (m.children.some((q) => !q.isMesh)) continue;
      const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      // the models store positions as whole numbers, which cannot hold metres: expand before transforming
      for (const k of ['position', 'normal']) { const t = g.attributes[k]; if (!t || (t.array instanceof Float32Array && !t.isInterleavedBufferAttribute)) continue; const f = new Float32Array(t.count * 3); for (let i = 0; i < t.count; i++) { f[i * 3] = t.getX(i); f[i * 3 + 1] = t.getY(i); f[i * 3 + 2] = t.getZ(i); } g.setAttribute(k, new THREE.BufferAttribute(f, 3)); }
      g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
      for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
      if (!g.attributes.normal) g.computeVertexNormals();
      const key = m.material.uuid + '|' + Object.keys(g.attributes).sort().join(',');
      if (!groups.has(key)) groups.set(key, { mat: m.material, list: [], src: [] });
      groups.get(key).list.push(g); groups.get(key).src.push(m);
    }
    for (const { mat, list, src } of groups.values()) {
      if (src.length < 2) continue;
      const merged = mergeGeometries(list); if (!merged) continue;
      for (const m of src) m.parent.remove(m);
      const mesh = new THREE.Mesh(merged, mat); mesh.userData.own = true; h.add(mesh);
    }
  }
}
// the simple stand-in throws the shadow; a car without one (the player's own model) throws its own
function applyShadowFlags() { car?.root.traverse((o) => { if (o.isMesh) o.castShadow = quality !== 'low' && (!car.caster || o === car.caster); }); }
function startPos() {
  if (loc === 'canyon') return canyon.start(0);
  return [0, 0, 0];          // before a place is chosen
}
// How far the world is drawn. The fog is fully opaque at that distance, so whatever is built or culled out there
// appears and disappears inside the haze, and the camera's far plane stops the GPU from drawing beyond it.
function viewRange(l = loc) {
  const q = quality === 'high' ? 0 : quality === 'medium' ? 1 : 2;
  if (l === 'canyon' && canyon.route) return [960, 720, 500][q];       // real mountains want to be seen from further off
  return [620, 480, 360][q];
}
function applyFog() {
  const R = viewRange(), T = TOD[todMode], l0 = loc;
  // a light haze close up (thinner by day), thickening to solid fog colour at the edge of the drawn world
  // on the coast road the air is clear: the haze only takes over far out, and the sea runs to the horizon
  const k = l0 !== 'canyon' ? 0 : canyon.route ? mood.sea : Math.max(0, mood.c), e = k * k * (3 - 2 * k), rt = !!canyon.route, FK = rt ? 1.45 : 2.1, Rc = R * (1 + 0.4 * e), near = R * (T && T.fogK < 1 ? 0.42 : 0.3);
  scene.fog.near = near + (Rc * 0.42 - near) * e; scene.fog.far = R + (Rc * FK - R) * e;
  camera.far = e > 0.001 || rt ? 9000 : R + 40; camera.updateProjectionMatrix();
  { const q = seaUniforms(), b = backUniforms(); q.hN.value = R * 0.5 + e * 150; q.hF.value = R + (6500 - R) * e; q.hMax.value = 1 - 0.12 * e; b.hN.value = scene.fog.near; b.hF.value = scene.fog.far * 1.25; b.hMax.value = 0.7; }
  // weather draws the fog in; with mountains on the horizon it only starts to veil the land where the near country ends
  { const f = scene.fog, w = atm.now, v = (1 - 0.86 * Math.min(1, w.fog)) * (1 - 0.22 * Math.min(1, w.rain)); if (rt && extras.far) { f.near = R * 0.12; f.far = R * 4; } if (rt && canyon.route.roam && canyon.route.clear < R + 60) { const c = Math.max(90, canyon.route.clear - 40); f.far = Math.min(f.far, c * 1.1); f.near = Math.min(f.near, c * 0.3); } f.near *= v * v; f.far *= v; if (rt) { canyon.view = Math.min(R, f.far); canyon.far = Math.min(R * (1 + 0.25 * e), f.far); WX.wxB.value.x = Math.min(canyon.far + 20, 715); try { sky.material.uniforms.fogH.value = extras.far ? 0.62 + 0.38 * Math.min(1, w.fog * 2) : 1; } catch (err) { /* later */ } return; } WX.wxB.value.x = 1e6; sky.material.uniforms.fogH.value = 1; }
  try { canyon.view = Rc; canyon.far = scene.fog.far; } catch (err) { /* not built yet */ }
}
let locReq = 0;
const nextPaint = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
function busy(text, p = 0) {
  const el = $('splash');
  if (text === null) { el.querySelector('i').style.width = '100%'; el.classList.add('gone'); return; }
  el.classList.remove('gone'); el.querySelector('i').style.width = Math.round(8 + p * 90) + '%'; $('loadmsg').textContent = text;
}
async function setLoc(l) {
  const my = ++locReq, boot = loc === 'none';
  if (!canyon.warmed) {
    if (!boot) $('splash').classList.add('over');
    busy('Preparing the road…', 0.35); await nextPaint();
    try { canyon.warm(); }
    catch (e) { console.error(e); busy(null); say('This place did not load. Check your connection.', 'bad'); return; }
    if (my !== locReq) return;
  }
  loc = l; store.set('sd-loc', l);
  canyon.group.visible = canyon.group.matrixWorldAutoUpdate = true;
  document.body.classList.toggle('routemode', l === 'canyon' && !!canyon.route);
  applyFog();
  resetCar();
  if (car) {
    if (l === 'canyon') { canyon.update(sim.x, sim.z, 0, null); }
    busy('Almost ready…', 0.75); await nextPaint(); await precompile();
    if (my !== locReq) return;
  }
  gov.reset(); busy(null);
}
// build every shader of the place before the first frame of it is shown, instead of stopping the game later on
async function precompile() {
  let job; const rt = renderer.getRenderTarget();
  try { renderer.setRenderTarget(quality === 'low' ? null : composer.renderTarget1); job = renderer.compileAsync(scene, camera); }
  catch (e) { console.warn(e); } finally { renderer.setRenderTarget(rt); }
  await Promise.race([job, new Promise((r) => setTimeout(r, 15000))]);
}
// The view from the driver's seat is made ready in quiet moments, so that changing to it does not stop the picture: the cabin is built piece by piece, its pictures and
// shapes are handed to the graphics chip, and the shaders for it and for the car's body as it is cut away around the driver are compiled alongside.
const cabin = { c: null, L: null, t: 0, q: '' };
function warmCabin(dt) {
  const c = cockpit, q = quality === 'low' ? 'l' : 'h'; if (!c || (c.ready && cabin.c === c && cabin.q === q)) return; if (cabin.c !== c || cabin.q !== q) { cabin.t = cabin.c === c ? 0 : 0.35; cabin.c = c; cabin.q = q; cabin.L = null; cabin.w = 0; }
  if ((cabin.t -= dt) > 0) return; cabin.t = running ? 0.05 : 0; if (!c.done && cabin.w++ < 200 && document.fonts?.check && !document.fonts.check('700 20px Overpass')) { document.fonts.load('700 20px Overpass').catch(() => {}); return; }      // the dials are printed in the game's own letters
  if (!c.done) { c.step(); return; }
  try { const L = cabin.L ??= cabinJobs(c); if (L.length && L[0]() !== false) L.shift(); if (!L.length) c.ready = true; } catch (e) { console.warn('cabin', e); c.ready = true; }
}
function cabinJobs(c) {
  const L = [], T = new Set(), tiny = cabin.rt ??= new THREE.WebGLRenderTarget(4, 4);
  c.g.traverse((o) => { if (!o.isMesh) return; for (const m of [].concat(o.material)) for (const k of ['map', 'normalMap']) if (m[k]) T.add(m[k]); }); for (const t of T) L.push(() => renderer.initTexture(t));
  const draw = (sc) => { const r = renderer.getRenderTarget(), sh = renderer.shadowMap, n = sh.needsUpdate, a = sh.autoUpdate; sh.autoUpdate = sh.needsUpdate = false; renderer.setRenderTarget(tiny); renderer.render(sc, camera); renderer.setRenderTarget(r); sh.autoUpdate = a; sh.needsUpdate = n; };
  const compile = (M) => { const r = renderer.getRenderTarget(); renderer.setRenderTarget(quality === 'low' ? null : composer.renderTarget1); renderer.compile({ traverse: (f) => M.forEach(f), traverseVisible() {} }, camera, scene); renderer.setRenderTarget(r); };
  const mirror = (on) => { if (quality === 'low') return; rearRT ||= new THREE.WebGLRenderTarget(416, 120, { type: THREE.HalfFloatType }); c.rear(on ? rearRT.texture : null); };
  L.push(() => { if (c.on) return; mirror(true); const M = [...(c.side || [])]; c.g.traverse((o) => { if (o.isMesh) M.push(o); }); compile(M); mirror(false); });
  // three.js counts the cutting planes of whatever it drew last: a scrap cut by the same ones is drawn just before
  const K = new THREE.Scene(), d = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ clippingPlanes: c.cut, clipIntersection: true })); d.frustumCulled = false; K.add(d); L.unshift(() => draw(K));
  L.push(() => { if (c.on) return; mirror(true); const M = []; draw(K); car.root.traverse((o) => { if (o.isMesh && !Array.isArray(o.material) && c.carMats.includes(o.material)) M.push(o); }); compile(M); mirror(false); d.geometry.dispose(); d.material.dispose(); });
  // when they are all there: one small picture from the driver's seat that nobody sees, and one in the mirror
  let n = 0; L.push(() => (n++ < 240 && !renderer.info.programs.every((p) => !p.isReady || p.isReady()) ? false : undefined));
  if (quality !== 'low') { L.push(() => { if (c.on) return; const C = camera.clone(), rt = new THREE.WebGLRenderTarget(160, 74, { type: THREE.HalfFloatType, samples: composer.renderTarget1.samples }), r = renderer.getRenderTarget(), sh = renderer.shadowMap, a = sh.autoUpdate, u = sh.needsUpdate; c.active = true; try { mirror(true); c.update(0.016, sim, wheelRange, dashInfo()); c.eyeWorld(C.position, sim); C.lookAt(C.position.x + Math.sin(sim.psi) * 10, C.position.y - 0.85, C.position.z + Math.cos(sim.psi) * 10); C.updateMatrixWorld(); sh.autoUpdate = sh.needsUpdate = false; renderer.setRenderTarget(rt); renderer.render(scene, C); } finally { renderer.setRenderTarget(r); sh.autoUpdate = a; sh.needsUpdate = u; mirror(false); c.active = false; rt.dispose(); } });
    L.push(() => { if (c.on) return; c.active = true; try { mirrorShot(); } finally { mirror(false); c.active = false; } }); }
  return L;
}
let running = false, camMode = 0, total = 0, best = store.get('sd-best', 0);
const drift = { active: false, pts: 0, time: 0, cool: 0, near: 0, mult: 1 };
const nearCD = new Map();
let fresh = true;
// at: [x, z, heading, height] of a place that has been looked for already
function resetCar(inPlace = false, at = null) { journey.P = null; getIn(true); if (at) { canyon.yRef = at[3]; canyon.cars?.clear(at[0], at[1]); (canyon.flow || (canyon.row?.link ? canyon.row : null))?.clear(at[0], at[1]); }
  camPrev.ok = false;
  const START = at?.slice(0, 3) || (inPlace && loc === 'canyon' && canyon.respawn(sim.x, sim.z, sim.psi)) || startPos(); fresh = loc === 'canyon' && canyon.yRef === undefined; if (loc === 'canyon' && !fresh) carY = canyon.yRef;      // (known where: then not the ground under a road on a bank)
  sim.reset(...START);
  smoke.clear(); marks.clear();
  drift.active = false; drift.pts = 0; drift.time = 0;
  camYaw = START[2];
  ride.reset(); if (canyon.route) canyon.ni = canyon.locate(START[0], START[1], -1).k;
}
let camYaw = 0;
let cockpit = null, wheelRange = store.get('sd-wheel', 540);
const CAMN = ['Close', 'Far', 'Cockpit', 'Cinema'];
function toggleCam() { camMode = (camMode + 1) % 4; cine.t = 0; $('camname').textContent = CAMN[camMode]; if (running && !paused) say('Camera: ' + CAMN[camMode].toLowerCase()); still = true; if (cockpit) cockpit.active = camMode === 2 && running; }

// messages
const msgBox = $('msgs');
function say(text, cls = '') {
  const d = document.createElement('div'); d.className = 'msg ' + cls; d.textContent = text;
  msgBox.prepend(d);
  setTimeout(() => d.classList.add('out'), 1500);
  setTimeout(() => d.remove(), 2100);
  while (msgBox.children.length > 2) msgBox.lastChild.remove();
}
const NF = new Intl.NumberFormat('en-GB');
const fmt = (n) => NF.format(Math.round(n));

// ------------------------------------------------------------ backfire
const pops = [];
let prevLc = false, prevThr = 0, prevGas = false, prevGear = 0, prevCut = false, shake = 0, cheer = 0, flashV = 0;
// stock cars only burble now and then; the louder, flame-spitting behaviour comes with each stage
function popNow(s, flameMin = 0) {
  const S = tuned.sound, vis = Math.max(s * S.flame, flameMin * s);
  if (vis > 0.18) { for (const f of flames) f.fire(vis); myPc++; }
  flashV = Math.max(flashV, vis > 0.18 ? vis : 0);
  shake = Math.max(shake, 0.1 * vis);
  audio?.send({ pop: s, pan: -0.25 });
  if (vis < 0.3) return;
  const w = new THREE.Vector3().copy(car.tips[0]).add(new THREE.Vector3(0, 0, -0.3)).applyMatrix4(car.root.matrixWorld);
  const bx = -Math.sin(sim.psi), bz = -Math.cos(sim.psi);
  for (let i = 0; i < 3; i++) smoke.emit(w.x, carY + 0.35, w.z, sim.vx * 0.5 + bx * 3 + (Math.random() - 0.5), 0.4, sim.vz * 0.5 + bz * 3 + (Math.random() - 0.5), 0.35, 1.6, 1.2, 0.35 * vis, 1.2 * vis);
}
function backfires(t, dt) {
  const thr = inp.throttle, rpm = sim.rpm, S = tuned.sound, pr = S.popRate, L = sim.P.rpmLimit;
  const gasNow = held.has('gas');
  if (prevGas && !gasNow && thr > 0.5 && rpm > L * 0.6 && Math.random() < Math.min(0.9, 0.38 * pr)) {
    const n = 1 + (Math.random() * (0.6 + 1.6 * pr) | 0);
    let tt = t + 0.04 + Math.random() * 0.05;
    for (let i = 0; i < n; i++) { pops.push([tt, 0.55 + Math.random() * 0.4]); tt += 0.07 + Math.random() * 0.14; }
  }
  if (thr < 0.1 && rpm > L * 0.5 && sim.speed > 3 && Math.random() < dt * 1.6 * pr) pops.push([t, 0.25 + Math.random() * 0.35]);
  if (sim.gear > prevGear && Math.random() < S.upPop) pops.push([t + 0.02, 0.8 + Math.random() * 0.2]);
  if (sim.gear > prevGear && sim.alsOn && !sim.lcOn) pops.push([t + 0.02, 0.7 + Math.random() * 0.3, 0.9]);   // anti-lag bang on the shift
  if (sim.cutting && !prevCut && Math.random() < 0.2 * pr && !sim.lcOn) pops.push([t, 0.45 + Math.random() * 0.35]);
  // launch control / anti-lag: the retarded spark keeps lighting fuel in the manifold -> bangs and flames on the two-step
  if (sim.lcOn) {
    if (sim.cutting && !prevCut && Math.random() < 0.6) pops.push([t + Math.random() * 0.03, 0.55 + Math.random() * 0.45, 0.9]);
    if (Math.random() < dt * (sim.P.turbo ? 7 : 4)) pops.push([t, 0.4 + Math.random() * 0.5, 0.8]);
  }
  if (sim.lcOn !== prevLc) { if (sim.lcOn && running) say('LAUNCH CONTROL · ' + fmt(sim.lcRpm) + ' rpm' + (sim.P.turbo ? ' · anti-lag' : ''), 'gold'); prevLc = sim.lcOn; }
  prevThr = thr; prevGas = gasNow; prevGear = sim.gear; prevCut = sim.cutting;
  for (let i = pops.length - 1; i >= 0; i--) if (pops[i][0] <= t) { popNow(pops[i][1], pops[i][2] || 0); pops.splice(i, 1); }
}

// ------------------------------------------------------------ scoring
function scoring(dt, hit) {
  const kmh = sim.speed * 3.6, ang = Math.abs(sim.beta) * 57.3;
  if (hit > 3.5) {
    audio?.send({ hit: Math.min(1.2, hit / 12) });
    shake = Math.max(shake, Math.min(0.35, hit * 0.02));
    if (drift.active && drift.pts > 50) say('CRASH! ' + fmt(drift.pts * drift.mult) + ' points lost', 'bad');
    drift.active = false; drift.pts = 0; drift.time = 0; drift.near = 0;
  }
  if (sim.inDrift && kmh > 20 && ang > 10 && sim.u > 0) {
    if (!drift.active) { drift.active = true; drift.pts = 0; drift.time = 0; drift.near = 0; }
    drift.cool = 0; drift.time += dt;
    drift.pts += kmh * ang * 0.32 * dt;
    // near misses
    const nearList = loc === 'canyon' ? canyon.traffic.filter((c) => Math.hypot(c.x - sim.x, c.z - sim.z) < 8).map((c, i) => ({ x: c.x, z: c.z, r: 1.6, name: 'Traffic ' + canyon.traffic.indexOf(c) })) : [];
    for (const c of nearList) {
      const d = Math.hypot(sim.x - c.x, sim.z - c.z) - c.r;
      const cd = nearCD.get(c.name) || 0;
      if (d < 2.4 && performance.now() > cd) {
        nearCD.set(c.name, performance.now() + 2500);
        drift.pts += 900; drift.near++;
        say('CLOSE PASS ' + c.name + ' +900', 'good');
        cheer = Math.min(1.5, cheer + 0.4); audio?.send({ cheer: 0.4 });
      }
    }
    const wall = canyon.wallDist(sim.x, sim.z);
    if (wall < 2.6 && performance.now() > (nearCD.get('wall') || 0)) {
      nearCD.set('wall', performance.now() + 2000);
      drift.pts += 600; drift.near++;
      say('WALL RIDE +600', 'good');
      cheer = Math.min(1.5, cheer + 0.5); audio?.send({ cheer: 0.5 });
    }
    drift.mult = Math.min(8, 1 + Math.floor(drift.time / 2.5) + Math.floor(drift.near / 2));
  } else if (drift.active) {
    drift.cool += dt;
    if (drift.cool > 0.9) {
      const g = Math.round(drift.pts * drift.mult);
      total += g;
      if (g > best) { best = g; store.set('sd-best', best); if (g > 1500) say('NEW RECORD!', 'gold'); }
      if (g > 200) say('+' + fmt(g) + (g > 20000 ? '  LEGENDARY DRIFT' : g > 8000 ? '  SUPER DRIFT' : ''), 'bank');
      cheer = Math.min(1.5, cheer + g / 15000); audio?.send({ cheer: Math.min(1, g / 15000) });
      drift.active = false; drift.pts = 0;
    }
  }
}

// ------------------------------------------------------------ HUD
const tach = $('tach'), tg = tach.getContext('2d');
const map = $('map'), mg = map.getContext('2d');
let hudCache = {};
const hudSize = { t: 0, th: 0, w: 0, h: 0 };
const measureHud = () => { hudSize.t = tach.clientWidth; hudSize.th = tach.clientHeight; hudSize.w = map.clientWidth; hudSize.h = map.clientHeight; };
if (window.ResizeObserver) { const ro = new ResizeObserver(measureHud); ro.observe(tach); ro.observe(map); }
function setText(id, v) { if (hudCache[id] !== v) { hudCache[id] = v; $(id).textContent = v; } }
// on a phone: the speed, the gear and a thin line for the revs along the lower edge, nothing behind them, so that the car stays in sight
function drawStrip(dpr, W, H) {
  if (tach.width !== Math.round(W * dpr) || tach.height !== Math.round(H * dpr)) { tach.width = Math.round(W * dpr); tach.height = Math.round(H * dpr); }
  const g = tg, L = sim.P.rpmLimit, top = L + 300, x0 = 10, x1 = W - 10, X = (r) => x0 + (x1 - x0) * Math.max(0, Math.min(1, r / top)), y = H - 7, cx = W / 2, hot = sim.tach > L - 600, blink = (performance.now() / 70 | 0) % 2;
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H); g.shadowColor = 'rgba(6,16,26,.8)'; g.shadowBlur = 5 * dpr; g.shadowOffsetY = 1; g.lineCap = 'round';
  g.fillStyle = loc === 'canyon' && journey.over ? '#ffb45a' : '#fff'; g.font = '900 36px Overpass, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; const v = String(Math.round(sim.wv * (mph ? 2.236936 : 3.6))), tw = 7 + g.measureText(v).width / 2; g.fillText(v, cx, H - 16);
  g.font = '700 12px Overpass, sans-serif'; g.fillStyle = 'rgba(255,255,255,.75)'; g.textAlign = 'left'; g.fillText(mph ? 'mph' : 'km/h', cx + tw, H - 17);
  g.font = '900 24px Overpass, sans-serif'; g.textAlign = 'right'; g.fillStyle = sim.cutting ? '#ff4a3c' : sim.manual && sim.tach > L - 550 && !sim.reverse && sim.gear < sim.P.gears.length - 1 && blink ? '#4dd2ff' : '#ffd35c'; g.fillText(sim.reverse ? 'R' : String(sim.gear + 1), cx - tw - 5, H - 17);
  if (physMode === 'real' && tcLevel && sim.tcOn && (performance.now() / 90 | 0) % 2) { g.font = '800 12px Overpass, sans-serif'; g.textAlign = 'left'; g.fillStyle = '#ffb020'; g.fillText('TC', cx + 74, H - 17); }
  const line = (a, b, c, w) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(a, y); g.lineTo(b, y); g.stroke(); };
  line(x0, x1, 'rgba(255,255,255,.26)', 3); g.shadowColor = 'transparent'; line(X(L - 600), x1, 'rgba(255,74,60,.75)', 3); line(x0, X(sim.tach), hot ? '#ff4a3c' : '#fff', 3.5);
}
function drawTach() {
  const dpr = Math.min(2, devicePixelRatio), S = hudSize.t; if (hudSize.th && hudSize.th < S * 0.6) return drawStrip(dpr, S, hudSize.th);
  if (tach.width !== S * dpr) { tach.width = tach.height = S * dpr; }
  const g = tg; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, S, S);
  const cx = S / 2, cy = S / 2, R = S * 0.44;
  const L = sim.P.rpmLimit, top = Math.ceil(L / 1000) + 1;
  const a0 = Math.PI * 0.75, a1 = Math.PI * 2.25, ang = (r) => a0 + (a1 - a0) * Math.min(r, top * 1000) / (top * 1000);
  g.lineWidth = S * 0.05; g.lineCap = 'butt';
  g.strokeStyle = 'rgba(255,255,255,0.12)'; g.beginPath(); g.arc(cx, cy, R, a0, a1); g.stroke();
  g.strokeStyle = 'rgba(255,74,60,0.6)'; g.beginPath(); g.arc(cx, cy, R, ang(L - 600), a1); g.stroke();
  const rpm = sim.tach;
  g.strokeStyle = rpm > L - 600 ? '#ff4a3c' : '#ffc21c'; g.beginPath(); g.arc(cx, cy, R, a0, ang(rpm)); g.stroke();
  g.fillStyle = 'rgba(255,255,255,0.75)'; g.font = `700 ${S * 0.07}px Overpass, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let i = 0; i <= top; i++) { const a = ang(i * 1000); g.fillText(i, cx + Math.cos(a) * R * 0.76, cy + Math.sin(a) * R * 0.76); }
  g.fillStyle = '#fff'; g.font = `800 ${S * 0.25}px Overpass, sans-serif`;
  g.fillText(Math.round(sim.wv * (mph ? 2.236936 : 3.6)), cx, cy + S * 0.02);
  g.font = `700 ${S * 0.065}px Overpass, sans-serif`; g.fillStyle = 'rgba(255,255,255,0.6)'; g.fillText(mph ? 'mph' : 'km/h', cx, cy + S * 0.17);
  g.font = `800 ${S * 0.13}px Overpass, sans-serif`; g.fillStyle = sim.cutting ? '#ff4a3c' : '#ffd35c';
  g.fillText(sim.reverse ? 'R' : String(sim.gear + 1), cx, cy + S * 0.33);
  g.font = `700 ${S * 0.055}px Overpass, sans-serif`; g.fillStyle = 'rgba(255,255,255,0.55)';
  g.fillText(sim.manual ? 'Manual' : 'Auto', cx, cy - S * 0.2);
  if (physMode === 'real' && tcLevel) {   // traction control lamp: dim when armed, amber flashing when it is cutting
    const on = sim.tcOn && (performance.now() / 90 | 0) % 2;
    g.font = `800 ${S * 0.06}px Overpass, sans-serif`; g.fillStyle = on ? '#ffb020' : 'rgba(255,255,255,0.3)';
    g.fillText(tcLevel === 1 ? 'TC S' : 'TC', cx + S * 0.26, cy + S * 0.33);
  }
  if (sim.manual && rpm > L - 550 && !sim.reverse && sim.gear < sim.P.gears.length - 1 && (performance.now() / 70 | 0) % 2) {
    g.fillStyle = '#4dd2ff'; for (const dx of [-0.12, 0, 0.12]) { g.beginPath(); g.arc(cx + dx * S, cy - S * 0.31, S * 0.03, 0, 7); g.fill(); }
  }
}
// the car on the small map
function arrow(g) { g.fillStyle = '#fff'; g.strokeStyle = '#10263a'; g.lineWidth = 2.5; g.lineJoin = 'round'; g.beginPath(); g.moveTo(0, -9); g.lineTo(6.5, 7.5); g.lineTo(0, 4); g.lineTo(-6.5, 7.5); g.closePath(); g.stroke(); g.fill(); }
function drawMap() {
  const dpr = Math.min(2, devicePixelRatio), W = hudSize.w, H = hudSize.h;
  if (map.width !== W * dpr) { map.width = W * dpr; map.height = H * dpr; }
  const g = mg; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
  canyon.drawMap(g, W, H, { x: sim.x, z: sim.z }, canyon.route?.roam ? (canyon.route.town > 0.35 ? 480 : 900) : canyon.route ? (canyon.route.city && (canyon.off || canyon.route.urb(canyon.sAt(canyon.ni)) > 0.4) ? 440 : 1100) : isTouch ? 260 : 340);
  g.save(); g.translate(W / 2, H / 2); g.rotate((canyon.route ? 0 : Math.PI) - sim.psi);
  arrow(g); g.restore();
}
let hudT = 0, hudN = 0, shownT = -1, shownB = -1;
// "back on the road" comes out from behind the three dots by itself when the car pushes against something or stands in a field
let stuckT = 0, stuckOn = false; function stuckHud() { const lost = loc === 'canyon' && canyon.off?.lost, push = inp.throttle > 0.4 && sim.speed < 1.2 && !inp.hand && !auto.on; stuckT = lost || push ? stuckT + 0.033 : Math.max(0, Math.min(stuckT, 4) - 0.033); const on = stuckT > (stuckOn ? 0 : 2.6); if (on !== stuckOn) { stuckOn = on; $('tools').classList.toggle('stuck', on); } }
function updateHud(dt = 1 / 60) {
  // the numbers and dials are redrawn ~30 times a second, the map ~15: nobody sees more, and canvas drawing is not free
  if ((hudT += dt) < 0.03) return; hudT = 0; hudN++;
  if (shownT !== total) { shownT = total; setText('total', fmt(total)); }
  if (shownB !== best) { shownB = best; setText('best', fmt(best)); }
  const show = drift.active && drift.pts > 30;
  if (hudCache.dshow !== show) { hudCache.dshow = show; $('drift').classList.toggle('show', show); }
  if (show) {
    setText('dpts', fmt(drift.pts));
    setText('dmult', '×' + drift.mult);
    setText('dang', Math.round(Math.abs(sim.beta) * 57.3) + '°');
  }
  if (loc === 'canyon' && canyon.route) tripHud(); stuckHud();
  if (!(hudN & 3)) miniHud();
  if (!hudCache.incar) drawTach(); if (hudN & 1) drawMap();
}

// ------------------------------------------------------------ camera + visuals
const tmpV = new THREE.Vector3(), look = new THREE.Vector3();
const menuBox = { w: 0, h: 0, x: 0, y: 0, up: false };
let carY = 0, tiltP = 0, tiltR = 0, camBase = 0; const ride = new Ride();
const camPrev = { x: 0, z: 0, y: 0, ok: false };
let puffF = false, sprayT = 0;
// Rubber left on the road. How dark it gets follows from how hard the tyre is scrubbed: the speed at which the tread slides over the asphalt against the
// speed at which the road goes by underneath. A tyre that only pulls leaves nothing, one at its limit a grey breath, a spinning or locked one goes black.
const ramp = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function skids() {
  const v = sim.speed, u = sim.u, base = Math.max(v, 2.5), real = !!sim.w, P = sim.P, wetK = loc === 'canyon' ? (1 - 0.72 * Math.min(1, atm.wet)) * (1 - 0.8 * atm.white) : 1;
  for (let k = 0; k < 4; k++) {
    const front = k < 2, driven = front ? P.fwd || P.awd : !P.fwd, sa = Math.abs(front ? sim.slipF : sim.slipR), lx = (k & 1 ? -1 : 1) * car.track;
    const long = real ? Math.abs(sim.w[k] * P.R - u) : !front && inp.hand ? Math.abs(u) : driven ? sim.spin : 0, lat = v * Math.sin(Math.min(1.4, sa));
    const q = v < 0.6 && long < 1 ? 0 : Math.hypot(long / base / 0.11, lat / base / 0.17) - 1.05, load = Math.max(0.5, Math.min(1.3, 1 - Math.sign(lx) * accL * 0.05));      // the outer tyres carry the car
    const a = q > 0 ? 0.8 * (1 - Math.exp(-0.32 * q)) * load * wetK : 0; if (a < 0.02) { marks.break(k); continue; }
    tmpV.set(lx, 0.1, front ? car.axF : car.axR).applyMatrix4(car.root.matrixWorld); marks.add(k, tmpV.x, tmpV.z, Math.min(0.85, a), car.tyre * (0.72 + 0.28 * Math.cos(Math.min(1.5, sa))), loc === 'canyon' ? groundH(tmpV.x, tmpV.z) + 0.05 : 0.015);
  }
}
let fogged = 0, smY = null, roll = 0, pitch = 0, fov = 62, emitAcc = [0, 0], accF = 0, accL = 0;
const prevV = [0, 0];
const lerpAng = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;
function visuals(dt, t) {
  {
    if (loc === 'canyon') canyon.yRef = fresh ? undefined : carY; fresh = false;          // which surface we are on where roads cross over each other; just put down on the road: that one
    const sp = Math.sin(sim.psi), cp = Math.cos(sim.psi), y = groundH(sim.x, sim.z);
    const pf = Math.atan((groundH(sim.x + sp * 1.3, sim.z + cp * 1.3) - groundH(sim.x - sp * 1.3, sim.z - cp * 1.3)) / 2.6);
    const rl = Math.atan((groundH(sim.x + cp * 0.8, sim.z - sp * 0.8) - groundH(sim.x - cp * 0.8, sim.z + sp * 0.8)) / 1.6);
    const ring = loc === 'canyon' && canyon.route?.ring; if (ring && running) { const f = (a, b) => groundH(sim.x + sp * a + cp * b, sim.z + cp * a - sp * b), t = car.track || 0.75; carY = ride.step((f(1.3, t) + f(1.3, -t) + f(-1.3, t) + f(-1.3, -t)) / 4, dt, sim.speed); if (ride.hitDown > 1.6) { shake = Math.max(shake, Math.min(0.22, ride.hitDown * 0.05)); audio?.send({ hit: Math.min(0.5, ride.hitDown * 0.07) }); } } else { ride.reset(); carY += (y - carY) * (Math.abs(y - carY) > 3 ? 1 : Math.min(1, dt * 30)); }
    tiltP += (-pf - tiltP) * Math.min(1, dt * 12); tiltR += (rl - tiltR) * Math.min(1, dt * 12);
    car.root.position.set(sim.x, carY, sim.z);
    car.root.rotation.set(tiltP, sim.psi, tiltR, 'YXZ');
  }
  // body lean from the real acceleration in the car's frame: leans to the outside of the turn, squats under power
  const idt = 1 / Math.max(dt, 1e-3);
  const awx = (sim.vx - prevV[0]) * idt, awz = (sim.vz - prevV[1]) * idt; prevV[0] = sim.vx; prevV[1] = sim.vz;
  const sp = Math.sin(sim.psi), cp = Math.cos(sim.psi);
  accF += ((awx * sp + awz * cp) - accF) * Math.min(1, dt * 8);
  accL += ((awx * cp - awz * sp) - accL) * Math.min(1, dt * 8);
  // the lean of the body is the one the tyres feel: the physics carries it on its springs, a moment late and with a small swing
  if (running && sim.w) roll += (Math.max(-0.1, Math.min(0.1, sim.rx * (0.62 + (sim.P?.hcg || 0.5) * 0.5) * 0.01)) - roll) * Math.min(1, dt * 22); else roll += (Math.max(-0.075, Math.min(0.075, accL * 0.008)) - roll) * Math.min(1, dt * 7);
  pitch += (Math.max(-0.03, Math.min(0.022, -accF * 0.0028)) - pitch) * Math.min(1, dt * 6);
  car.detail(!running); car.pop?.(dt, lampsUp());
  car.body.rotation.set(pitch, 0, roll);
  car.body.position.y = Math.sin(t * 31) * 0.004 * Math.min(1, sim.tach / 7000) + ride.off + (car.lift || 0);
  for (const w of car.wheels) {
    if (w.front) w.pivot.rotation.y = sim.delta;
    w.spin.rotation.x = w.front ? sim.wheelRot : sim.rearRot;
  }
  car.blur.step(dt, sim.wheelRot, sim.rearRot, running);
  const braking = inp.brake > 0 && !sim.reverse || inp.hand;
  car.tailMat.color.setRGB(1, 0.06, 0.04).multiplyScalar(braking ? 5 : 1.6); car.brakeMat?.color.setRGB(1, 0.06, 0.04).multiplyScalar(braking ? 5 : 0.02);
  if (car.custom && car.custom.mixer) car.custom.mixer.update(dt);
  car.root.updateMatrixWorld();

  // tyre smoke + marks
  // (a tyre that pulls hard always turns a few per cent faster than the road: that is grip, not wheelspin, and neither smokes nor squeals)
  const slip = Math.max(0, Math.min(1, (Math.abs(sim.slipR) - 0.1) * 2.4), Math.min(1, sim.spin / 7) * ramp(0.07, 0.17, sim.spin / Math.max(sim.speed, 3)), inp.hand && sim.speed > 3 ? 0.6 : 0);
  // the front tyres past their best angle: no smoke, but a low scrub that says the car is turning as hard as it can
  const scrub = sim.w && sim.speed > 5 && sim.u > 0 ? Math.max(0, Math.min(0.34, (Math.abs(sim.slipF) - Math.atan(sim.S?.saF || 0.13)) * 3.4)) : 0;
  mySlip = slip; myBrake = braking;
  const rate = (quality === 'high' ? 85 : 50) * slip * (loc === 'canyon' ? 1 - 0.72 * Math.min(1, atm.wet) - 0.5 * atm.white : 1);   // wet tyres hardly smoke
  // four-wheel drive: under power the front tyres smoke too (every other puff, so the total stays the same)
  const front = car.frontZ && sim.spin > 1.2 && slip > 0.12 && (puffF = !puffF);
  for (let i = 0; i < 2; i++) {
    const lx = i ? -car.track : car.track;
    tmpV.set(lx, 0.1, front ? car.frontZ : car.rearZ).applyMatrix4(car.root.matrixWorld);
    emitAcc[i] += rate * dt;
    while (emitAcc[i] >= 1) {
      emitAcc[i] -= 1;
      const r = () => Math.random() - 0.5;
      smoke.emit(tmpV.x + r() * 0.4, carY + 0.25 + Math.random() * 0.2, tmpV.z + r() * 0.4,
        sim.vx * 0.22 + r() * 2.4, 0.5 + Math.random() * 1.1, sim.vz * 0.22 + r() * 2.4,
        0.7 + Math.random() * 0.5, 2.2 + Math.random() * 1.8, 2.4 + Math.random() * 1.4, 0.1 + slip * 0.16, loc === 'canyon' && atm.wet > 0.4 ? -1 : 0);      // on a wet road it is steam
    }
  }
  skids();
  marks.flush();
  smoke.update(dt, { x: 0.6, z: 0.2 });
  let fk = 0; for (const f of flames) fk = Math.max(fk, f.update(dt));
  flashV *= Math.exp(-dt * 22);
  car.flash.intensity = Math.max(fk, flashV) * 22;
  cheer *= Math.exp(-dt * 0.6);
  // a car with a cabin sound of its own is heard from the driver's seat; the next gear going in gives a small nudge
  cabinAir = running && camMode === 2 && !!cockpit && !photo.on && !walk.on && !!tuned.sound.cabin;
  const bite = shifting && !(sim.clutch > 0) && sim.speed > 3; shifting = sim.clutch > 0;
  // tyres that merely lean into a bend are quiet; they are heard once they are past their best angle
  const loose = Math.max(0, Math.min(1, (Math.abs(sim.slipR) - Math.atan(sim.S?.saR || 0.15) * 0.95) * 2.4), Math.min(1, sim.spin / 7) * ramp(0.07, 0.17, sim.spin / Math.max(sim.speed, 3)), inp.hand && sim.speed > 3 ? 0.6 : 0);
  audio?.send({ p: { speed: sim.speed, rpm: sim.tach, thr: sim.reverse ? inp.brake * 0.6 : (sim.clutch > 0 ? (sim.shiftDir < 0 ? 0.75 : 0) : inp.throttle), slip: sim.speed > 1.5 || sim.spin > 2 ? Math.max(loose, scrub) : 0, ext: 1, als: sim.alsOn ? 1 : 0, cut: sim.cutting ? 1 : 0, cab: cabinAir ? 1 : 0 }, clunk: bite ? Math.min(1, 0.4 + inp.throttle * 0.6) : undefined, ecu: sim.ecuEv.length ? sim.ecuEv.map(([t, f]) => [t - sim.tSim, f]) : undefined });
  sim.ecuEv.length = 0;

  // camera
  const foot = walk.on, inCar = running && camMode === 2 && cockpit && !photo.on && !foot;
  if (cockpit) { cockpit.active = !!inCar; if (inCar) cockpit.update(dt, sim, wheelRange, dashInfo()); }
  if (hudCache.incar !== !!inCar) { hudCache.incar = !!inCar; document.body.classList.toggle('incar', !!inCar); }
  { const d = atm.dark > 0.7; if (hudCache.dusky !== d) { hudCache.dusky = d; document.body.classList.toggle('dusky', d); } }
  const velAng = Math.atan2(sim.vx, sim.vz);
  const target = sim.speed > 3 && sim.u > 0 ? lerpAng(sim.psi, velAng, sim.w ? 0.55 + 0.13 * (sim.driftAmt || 0) : 0.55) : sim.psi;      // in a slide it looks along the way the car goes, and the car turns in front of it
  if (running) camYaw = lerpAng(camYaw, target, 1 - Math.exp(-dt * 3.5)); else camYaw += dt * 0.22;
  const dist = running ? (camMode ? 8.8 : 6.1) : menuBox.up ? 11 : innerHeight < 520 ? 7.6 : 6.4, hgt = running ? (camMode ? 3.5 : 2.2) : 1.35;
  camBase += (carY - camBase) * (Math.abs(carY - camBase) > 4 ? 1 : Math.min(1, dt * 6));
  tmpV.set(sim.x - Math.sin(camYaw) * dist, hgt + camBase, sim.z - Math.cos(camYaw) * dist);
  if (loc === 'canyon') {   // keep the chase camera out of the rock face and off the drop
    const L = canyon.locate(tmpV.x, tmpV.z);
    const lim = canyon.camLimit(L.s, L.d);
    if (Math.abs(L.d) > lim) { const p = canyon.at(L.s, Math.sign(L.d) * lim); tmpV.x = p[0]; tmpV.z = p[2]; }
  }
  { const C = loc === 'canyon' && canyon.route && canyon.route.city; if (C && running) {      // between houses: closer rather than inside a wall
    let f = 1; for (let k = 2; k <= 8; k++) if (C.hit(sim.x + (tmpV.x - sim.x) * k / 8, sim.z + (tmpV.z - sim.z) * k / 8, 0.5)) { f = Math.max(0.3, (k - 1) / 8); break; } if (f < 1) { tmpV.x = sim.x + (tmpV.x - sim.x) * f; tmpV.z = sim.z + (tmpV.z - sim.z) * f; tmpV.y += (1 - f) * 1.5; } } }
  tmpV.y = Math.max(tmpV.y, groundH(tmpV.x, tmpV.z) + 0.9);
  // the camera travels with the car (no speed-dependent lag), only its swing around the car is smoothed
  if (running && camPrev.ok && Math.hypot(sim.x - camPrev.x, sim.z - camPrev.z) < 20) { camera.position.x += sim.x - camPrev.x; camera.position.z += sim.z - camPrev.z; camera.position.y += camBase - camPrev.y; }
  camPrev.x = sim.x; camPrev.z = sim.z; camPrev.y = camBase; camPrev.ok = true;
  if (running && camera.position.distanceToSquared(tmpV) < 3600) camera.position.lerp(tmpV, 1 - Math.exp(-dt * 7)); else camera.position.copy(tmpV);
  if (inCar) {
    // driver's eye: the head hangs on springs (cine.js), looks into the bend and, in a slide, along the road
    car.root.updateMatrixWorld(true);
    const beta = sim.speed > 3 && sim.u > 0 ? Math.atan2(Math.sin(velAng - sim.psi), Math.cos(velAng - sim.psi)) : 0;
    head.step(dt, sim, carY, beta, headK, side.off && loc === 'canyon' ? 1 : 0); cockpit.eyeWorld(camera.position, sim, headK ? head : null);
    peekStep(dt); const hy = sim.psi + head.yaw + peek.x, fw = tmpV.set(Math.sin(hy), 0, Math.cos(hy));
    look.copy(camera.position).addScaledVector(fw, 10); look.y -= 0.85 - peek.y * 10 - head.pitch * 10 - Math.tan(tiltP) * -10 * 0.55 * headK;
    camPrev.ok = false;
  }
  if (camMode === 3 && running && !foot) cinema(dt); if (photo.on) photoCam(); else if (foot) { walk.cam(dt, camera, look); camPrev.ok = false; }
  const W = viewW(), Hh = viewH();
  if (!running && !photo.on) {      // keep the car in the middle of what the menu leaves free
    if (menuBox.w !== W || menuBox.h !== Hh) { const r = document.querySelector('.menu').getBoundingClientRect(); menuBox.w = W; menuBox.h = Hh; menuBox.up = r.width > W * 0.9; menuBox.x = menuBox.up ? 0 : -r.width / 2; menuBox.y = menuBox.up ? r.height / 2 : 0; }
    camera.setViewOffset(W, Hh, menuBox.x, menuBox.y, W, Hh);
  } else if (camera.view) camera.clearViewOffset();
  shake *= Math.exp(-dt * 9);
  camera.position.x += (Math.random() - 0.5) * shake; camera.position.y += (Math.random() - 0.5) * shake;
  if (!inCar && !photo.on && !foot && !(camMode === 3 && running)) { if (running) look.set(sim.x + Math.sin(sim.psi) * 1.3, 0.85 + carY, sim.z + Math.cos(sim.psi) * 1.3); else look.set(sim.x, 0.55 + carY, sim.z); }
  camera.lookAt(look);
  if (inCar) camera.rotateZ(-(car.body.rotation.z || 0) * 0.6 - head.roll - tiltR * 0.5 * headK);      // the cabin rolls with the body, the head a little against it
  if (!inCar && head.on) head.reset(); head.on = !!inCar;
  fov += ((inCar ? (camera.aspect > 1.4 ? (film ? 63 : 58) : film ? 71 : 68) : 60) + Math.min(inCar ? 4 + 3 * headK : 7, sim.speed * 0.14) - fov) * Math.min(1, dt * 3);
  const near = inCar ? 0.04 : 0.1;
  if (camera.near !== near) camera.near = near;
  camera.fov = photo.on ? photo.fov : foot ? (camera.aspect < 1 ? 72 : 58) : camMode === 3 && running ? cine.fov : fov; camera.updateProjectionMatrix();
  { const sd = mood.dir; if (car && car.spot) { car.spot.userData.k ??= car.spot.intensity; car.spot.intensity = car.spotOn ? car.spot.userData.k * (car.spotK || 1) * iris * (film ? 1 + 0.35 * atm.n : 1) * (1 - 0.55 * atm.white) * (0.12 + 0.88 * Math.min(1, atm.dark * 1.5)) : 0; } aimSun(sd, inCar ? sim.psi : camYaw); }
  sky.position.copy(camera.position);
  // tunnel: daylight drops away, sodium lamps strobe overhead, the engine gets boomy
  let along = 0, tw = 0;
  if (loc === 'canyon' && canyon.route?.roam) { along = sim.x + sim.z; tw = canyon.route.inBore(sim.x, sim.z, carY); } else if (loc === 'canyon' && canyon.route) { along = canyon.sAt(canyon.ni); const q = canyon.route.inTunnel(along); if (q) tw = Math.min(1, Math.min(along - q[0], q[1] - along) / 25); }
  tunF += (tw - tunF) * Math.min(1, dt * 6);
  const strobe = 0.7 + 0.3 * Math.cos(along / 4 * Math.PI * 2);
  skyLight.set(hemi, baseLight.hemi * (1 + 0.6 * atm.n), baseLight.fillCol, baseLight.fill, mood.dir, sun.color, baseLight.side * (1 - atm.now.gloom), tunF, sodium, strobe);
  sun.intensity = baseLight.sun * (1 - 0.94 * tunF);
  for (const [m, k] of carEnvMats) m.envMapIntensity = k * (1 - 0.75 * tunF);
  if (audio) {
    const T = audio.ctx.currentTime;
    const shut = cabinAir ? 0.3 : 1; echoT += 0.016; const sway = 0.003 * Math.sin(echoT * 0.21) + 0.001 * Math.sin(echoT * 0.53 + 1);       // what is around the car never stands at one distance: a still echo rings like a pipe
    audio.wet.gain.setTargetAtTime((0.3 + 1.5 * tunF) * shut, T, 0.08);
    audio.slap.gain.setTargetAtTime((0.09 + 0.55 * tunF) * shut, T, 0.08);
    audio.fb.gain.setTargetAtTime(0.18 + 0.37 * tunF, T, 0.1);
    audio.dly.delayTime.setTargetAtTime(0.03 - 0.01 * tunF + sway, T, 0.4);
  }
  if (grade) { const g = grade.uniforms; g.t.value = (t * 7.31) % 100; g.asp.value = camera.aspect; g.drops.value = 0; if (inCar && quality !== 'low' && cockpit.pane) { const N = atm.now, snow = Math.max(N.snow, snowK), air = 1 - tunF, sunny = atm.lightK * (1 - N.gloom) * (1 - atm.n) * air * (mood.dir.y > 0.02 ? 1 : 0); fogged += (Math.min(1, N.fog * 0.62 + N.rain * 0.3 + snow * 0.42) * (0.75 + 0.25 * atm.dark) - fogged) * Math.min(1, dt * 0.5); glass.fit(cockpit.pane); glass.step(dt, Math.min(1.3, N.rain) * air, snow * air, sim.speed, N.fog * air * (1 - Math.min(1, N.rain + snow)), running ? accF / 9.81 : 0, running ? accL / 9.81 : 0); cockpit.wipe(glass.th); camera.updateMatrixWorld(); glass.look(g, camera, car.body, mood.dir, sunny, sun.color, fogged, _amb); } else { g.gQ.value.x = 0; if (inCar) { const air = 1 - tunF; glass.beat(dt, Math.min(1.3, atm.now.rain) * air, Math.max(atm.now.snow, snowK) * air); cockpit.wipe(glass.th); } } const sm = running && !photo.on && blurOn && fx.smear, h = camera.position.y - carY; SMEAR.set(g, camera, dt, sim.vx, (carY - (smY ?? carY)) / Math.max(dt, 0.008), sim.vz, h, Math.cos(sim.psi), -Math.sin(sim.psi), inCar && sm ? 1 : 0, film ? 0.021 : 0.014, side.u > 0.5 ? 9 : 7); smY = carY; g.mblur.value = sm && !inCar && camMode !== 3 ? Math.max(0, Math.min(1, (sim.speed - 17) / 45)) * 0.034 : 0; g.look.value = photo.on ? photo.look : 0; }
  around(dt, inCar);
}

// ------------------------------------------------------------ main loop
const DT = 1 / 120;
const groundH = (x, z) => (loc === 'canyon' ? canyon.height(x, z) : 0);
// gravity along the slope: the car rolls back on a hill, climbs slower, runs away downhill
function slopePush(dt) {
  if (inp.hand && sim.speed < 1.5) return;                 // a pulled handbrake holds the car on the hill
  const e = 1.5, gx = (groundH(sim.x + e, sim.z) - groundH(sim.x - e, sim.z)) / (2 * e), gz = (groundH(sim.x, sim.z + e) - groundH(sim.x, sim.z - e)) / (2 * e);
  sim.vx -= 9.81 * gx * dt; sim.vz -= 9.81 * gz * dt;
}
let verge = 0;      // on the Nordschleife: how far on the grass (0..1)
let acc = 0, last = performance.now(), tAll = 0, fpsShow = store.get('sd-fps', false);
let frozen = false;
// ------------------------------------------------------------ sky, weather and what stands around, frame by frame
// a finger (or the mouse) drawn across the picture turns the head; let go and it comes back to the road
const peek = { x: 0, y: 0, tx: 0, ty: 0, id: null, px: 0, py: 0, t: 0 };
function peekStep(dt) { if (peek.id === null && (peek.t -= dt) < 0) peek.tx = peek.ty = 0; const k = 1 - Math.exp(-dt * (peek.id === null ? 5 : 16)); peek.x += (peek.tx - peek.x) * k; peek.y += (peek.ty - peek.y) * k; }
canvas.addEventListener('pointerdown', (e) => { if (!hudCache.incar || peek.id !== null) return; peek.id = e.pointerId; peek.px = e.clientX; peek.py = e.clientY; canvas.setPointerCapture?.(e.pointerId); });
canvas.addEventListener('pointermove', (e) => { if (e.pointerId !== peek.id) return; const w = Math.min(innerWidth, innerHeight * 2.2); peek.tx = Math.max(-1.5, Math.min(1.35, peek.tx - (e.clientX - peek.px) / w * 3)); peek.ty = Math.max(-0.42, Math.min(0.3, peek.ty - (e.clientY - peek.py) / w * 2)); peek.px = e.clientX; peek.py = e.clientY; });
for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(n, (e) => { if (e.pointerId === peek.id) { peek.id = null; peek.t = 0.5; } });
const _dz = { x: 0, y: 0, z: 0, k: 0 }; let iris = 1;      // iris: the eye closes down before a car close ahead in one's own headlights
let wxT = 0, blurOn = store.get('fd-blur', true), neon = store.get('fd-neon', ''), rainSnd = null, thunderAt = 0;
let adsOn = store.get('fd-adson', true); showAds(adsOn); const meter = new Meter(store.get(ADKEY, null)); const voice = new Voice(); voice.on = store.get('fd-voice', true); const guide = canyon.navi = new WayTo({ say: (t, c) => { if (running) say(t, c); }, voice }); const journey = new Journey((t, c) => { if (running) say(t, c); }, voice); journey.useFuel = store.get('fd-fuel', true); voice.duck = (on) => tuner.duck(on);
const tuner = new Tuner({ store, say: (t) => { if (running) say(t, 'blue'); else $('rmsg2').textContent = t; }, sound: () => audio, vol: () => (muted ? 0 : volume), on: () => drawRadio() });
function skyStep(dt) {
  if (canyon.route && (atm.geoT = (atm.geoT || 0) - dt) < 0) { atm.geoT = 20; const m = canyon.route.toMap(sim.x, sim.z); atm.lon = m[0]; atm.lat = m[1]; }
  const ch = atm.step(dt, running); wxT += dt; if (ch && (wxT > 0.13 || atm.flash > 0.02)) { wxT = 0; applyMood(Math.max(0, mood.c), Math.max(0, mood.v), true); } liveEnv(dt); if (atm.said) { atm.said = false; if (running) say(atm.name(), 'blue'); }
  if (sim.P) { if (sim.P.mu0 === undefined) sim.P.mu0 = sim.P.mu; sim.P.mu = sim.P.mu0 * (loc === 'canyon' ? atm.grip : 1) * (loc === 'canyon' && canyon.route?.ring && running ? ride.grip * (1 - 0.42 * verge) : 1); } canyon.slow = 1 - 0.12 * Math.min(1, atm.wet) - 0.35 * atm.white;
  const on = atm.dark > 0.42; if (car && on !== autoLamp) { if (autoLamp !== null || on) setLights(on, true, false); autoLamp = on; }
}
let t0b = 0, run = 0, wakeT = 0; const _sun = {};
// what the others throw up behind them: water from a wet road, powder from a white one
function wake(dt, wet) {
  wakeT += dt; if (wakeT < 0.05) return; const n = wakeT; wakeT = 0; const S = atm.white > 0.35 ? atm.white : 0, r = () => Math.random() - 0.5;
  for (const c of canyon.traffic) { if (!c.obj || c.dyn || !c.obj.root.visible || !(c.v > 8)) continue; const dx = c.x - sim.x, dz = c.z - sim.z, D = dx * dx + dz * dz; if (D > 6400) continue; const big = c.len > 7 ? 1.7 : 1; if (Math.random() > n * (quality === 'high' ? 16 : 8) * big * Math.min(1, c.v / 20)) continue;
    const s = Math.sin(c.psi), k = Math.cos(c.psi), e = Math.random() < 0.5 ? 1 : -1, y = c.obj.root.position.y, b = c.len / 2 + 0.2, w = c.wid * 0.38 * e; smoke.emit(c.x - s * b + k * w + r() * 0.3, y + 0.15 + 0.2 * Math.random(), c.z - k * b - s * w + r() * 0.3, s * c.v * 0.62 + r() * 1.4, 0.4 + Math.random() * 0.7, k * c.v * 0.62 + r() * 1.4, 0.6 * big, (S ? 2.9 : 2.5) * big, S ? 1.1 : 0.75, (S ? 0.085 * S : 0.05 * wet) * Math.min(1, c.v / 18), -1); }
}
function around(dt, inCar) {
  rain.update(dt, camera, atm.now.rain, scene.fog.color, running ? sim.vx : 0, running ? sim.vz : 0);
  const dark = atm.dark, on = Math.max(0, Math.min(1, (dark - 0.3) / 0.35)), wet = atm.wet; lamps.begin(carY);
  { const L = WX.wxL.value, k = car && (lightsOn || high) ? Math.max(0.02, on) * (high ? 1.7 : 1) : 0; if (k) { const f = Math.sin(sim.psi), c = Math.cos(sim.psi); L.set(sim.x + f * 2, carY + 0.75, sim.z + c * 2, k * 1.15); WX.wxD.value.set(f, -tiltP - 0.012, c).normalize(); } else L.w = 0; }
  const haze = Math.min(1, 0.16 + 0.75 * atm.now.fog + 0.45 * Math.max(atm.now.snow, snowK) + 0.3 * atm.now.rain); lamps.haze(haze * (film ? 0.6 + 0.4 * atm.n : 0.5), film ? 1 : 0.4); lamps.near = loc === 'canyon' && on > 0.02 ? spots.step(dt, walk.on ? walk.x : sim.x, walk.on ? walk.z : sim.z) : null; let dazzle = null, gap = 30;
  if (lamps.near) for (const e of lamps.near) lamps.street(e.x, e.y - 0.12, e.z, on * Math.min(1, (320 - e.d) / 80), haze);
  if (loc === 'canyon') {
    const cam = camera.position;
    if (on > 0.02) { for (const c of canyon.traffic) if (c.obj && !c.dyn && c.obj.root.visible) { const y = c.obj.root.position.y; { const dx = c.x - sim.x, dz = c.z - sim.z, a = dx * Math.sin(sim.psi) + dz * Math.cos(sim.psi) - c.len / 2 - 2; if (a > -1 && a < gap && Math.abs(dx * Math.cos(sim.psi) - dz * Math.sin(sim.psi)) < 1.6 + a * 0.3) gap = Math.max(0, a); } if (inCar) { const dx = sim.x - c.x, dz = sim.z - c.z, D = Math.hypot(dx, dz); if (D < 42 && D > 2) { const f = (Math.sin(c.psi) * dx + Math.cos(c.psi) * dz) / D, k = (f - 0.35) * 1.9 * (1 - D / 42); if (k > 0.02 && k > (dazzle?.k || 0)) { _dz.x = c.x; _dz.y = y; _dz.z = c.z; _dz.k = k; dazzle = _dz; } } } const sl = canyon.flow ? c.sl : (canyon.yAt(c.s + c.dir * 6) - canyon.yAt(c.s - c.dir * 6)) / 12; lamps.car(c.x, y, c.z, c.psi, c.len, c.wid, sl, cam, on, wet, 1, true, false, canyon.flow ? c.sl : (canyon.yAt(c.s + c.dir * (c.len / 2 + 19)) - canyon.yAt(c.s + c.dir * c.len / 2)) / 19); }
      if (canyon.far2) { const M = canyon.far2.mesh.instanceMatrix.array; for (let i = 0; i < canyon.far2.mesh.count; i++) { const e = i * 16; lamps.car(M[e + 12], M[e + 13], M[e + 14], Math.atan2(M[e + 8], M[e + 10]), 4.4, 1.8, 0, cam, on, 0, 1, false); } } }
    if (car && !inCar && (on > 0.02 || wet > 0.3)) lamps.car(sim.x, carY, sim.z, sim.psi, 4.3, 1.75, -tiltP, cam, Math.max(on, 0.2) * (lightsOn || myBrake ? 1 : 0), wet * (0.35 + 0.65 * on), myBrake ? 2 : 0.8, false, true);
    for (const r of remotes.values()) if (r.car.root.visible && (on > 0.02 || r.beam || r.brake) && r.lit) lamps.car(r.x, r.y, r.z, r.psi, 4.3, 1.75, -r.tp, cam, Math.max(on * (r.lights ? 1 : 0.15), r.beam ? 0.9 : 0, r.brake ? 0.25 : 0) * (r.beam ? 1.5 : 1), wet, r.brake ? 2 : 0.8, on > 0.02 && r.lights, false);
    if ((regT += dt) > 0.4) { regT = 0; region(); }
    const x = extras; if (x.far) x.far.update(sim.x, sim.z, !x.far.at); if (x.town) x.town.update(on * (0.4 + 0.6 * atm.n), 7000 * (1 - 0.9 * Math.min(1, atm.now.fog)), renderer.getPixelRatio() * 1.5); if (x.wind) x.wind.update(sim.x, sim.z, dt, WX.wxB.value.y, lamps, dark);
    if (x.life) x.life.update(canyon.sAt(canyon.ni), dt, { hour: atm.live ? atm.hour : { day: 13, dusk: 18.6, night: 1 }[atm.time] ?? 13, wind: WX.wxB.value.y, rain: atm.now.rain, dark, fog: atm.now.fog, cloud: atm.now.cloud }, scene.fog.color, lamps);
    if (x.grass) { gLight.sun.copy(sun.color).multiplyScalar(baseLight.sun / Math.PI * 0.85 * (1 - 0.9 * tunF)); gLight.amb.copy(hemi.color).multiplyScalar(baseLight.hemi / Math.PI * 1.1); x.grass.update(walk.on ? walk.x : sim.x, walk.on ? walk.z : sim.z, dt, x.grass.i0 === null ? 60 : 0.8, { wind: WX.wxB.value.y, snow: atm.white }, gLight); }
  }
  iris += (Math.min(1, ((gap + 2.5) / 19) ** 1.4) - iris) * Math.min(1, dt * 7);
  lens.f = inCar ? 1 : 0.4;
  if (inCar && cockpit?.U) { camera.updateMatrixWorld(); cockpit.U.uRd.value.setRGB(1, 0.92, 0.8).multiplyScalar((lightsOn ? 1 : 0) * Math.max(atm.n, tunF) * (0.16 + 0.5 * atm.white)); _sun.dir = mood.dir; _sun.col = sun.color; _sun.k = sun.intensity / Math.PI * 0.85 * (1 - 0.6 * atm.n); _sun.m = sun.shadow.matrix; cockpit.light(camera, lamps.near || [], on, dazzle, _sun, atm.flash, _skyIn.copy(_amb).multiplyScalar(0.62 * (1 - tunF) * (1 - 0.55 * atm.n))); }
  if (grade) { const N = atm.now, k = inCar && fx.beam && (lightsOn || high) && quality !== 'low' ? on * Math.min(1, N.fog * 0.85 + N.rain * 0.16 + Math.max(N.snow, snowK) * 0.2) * (1 - tunF) * (high ? 1.5 : 1) * 0.06 : 0; run += sim.speed * dt; BEAM.set(grade.uniforms, camera, k, WX.wxL.value, WX.wxD.value, run, high); }
  if (loc === 'canyon' && (wet > 0.35 || atm.white > 0.35)) wake(dt, wet);
  roadside(dt); if (car?.beam) car.beam.step(t0b += dt, fx.beam && car.spotOn && !inCar ? on * Math.min(0.5, 0.035 + 0.42 * atm.now.fog + 0.13 * atm.now.rain + 0.1 * Math.max(atm.now.snow, snowK)) * (1 - 0.7 * tunF) * (high ? 1.7 : 1) : 0);
  lamps.end(500 + 500 * (1 - atm.now.fog));
  // spray behind the wheels on a wet road
  if (running && wet > 0.35 && sim.speed > 9 && car) { sprayT = Math.min(5, sprayT + dt * (quality === 'high' ? 100 : 55)); const r = () => Math.random() - 0.5, v = Math.min(1, (sim.speed - 9) / 26); while (sprayT > 1) { sprayT--; for (const s of [-1, 1]) { tmpV.set(s * car.track, 0.1, car.rearZ - 0.35).applyMatrix4(car.root.matrixWorld); smoke.emit(tmpV.x + r() * 0.35, carY + 0.1 + Math.random() * 0.15, tmpV.z + r() * 0.35, sim.vx * 0.72 + r() * 1.6, 0.5 + Math.random() * (0.6 + v), sim.vz * 0.72 + r() * 1.6, 0.5 + 0.35 * Math.random(), 2.2 + 1.8 * v, 0.55 + 0.45 * Math.random(), (0.03 + 0.05 * wet) * (0.4 + 0.6 * v), -1); } } }
  // neon under the car
  if (car) { const k = neon && NEON.find((n) => n[0] === neon); if (k && !car.neon) { car.neon = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 7), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, uniforms: { c: { value: new THREE.Color() } }, vertexShader: 'varying vec2 u; void main(){ u = uv - .5; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_Position.z -= .0003 * gl_Position.w; }', fragmentShader: 'uniform vec3 c; varying vec2 u; void main(){ vec2 q = abs(u) * vec2(4.4, 7.); float d = length(max(q - vec2(.72, 1.85), 0.)); gl_FragColor = vec4(c * exp(-d * d * 2.7), 1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n }' })); car.neon.rotation.x = -Math.PI / 2; car.neon.position.y = 0.05; car.neon.userData.noTod = car.neon.material.userData.fx = true; car.root.add(car.neon); } if (car.neon) { car.neon.visible = !!k; if (k) car.neon.material.uniforms.c.value.setHex(k[2]).multiplyScalar(0.3 + 0.4 * dark); } }
  weatherSound(dt);
}
function weatherSound() {
  const ctx = audio && audio.ctx; if (!ctx) return; if (!rainSnd) { const b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (0.6 + 0.4 * Math.random()); const s = ctx.createBufferSource(), h = ctx.createBiquadFilter(), l = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = b; s.loop = true; h.type = 'highpass'; h.frequency.value = 700; l.type = 'lowpass'; l.frequency.value = 6500; g.gain.value = 0; s.connect(h); h.connect(l); l.connect(g); g.connect(audio.master); s.start(); rainSnd = { g, l, b }; }
  const in1 = camMode === 2 && running, T = ctx.currentTime; rainSnd.g.gain.setTargetAtTime(running ? Math.min(1.2, atm.now.rain) * (in1 ? 0.075 : 0.055) * (1 - tunF * 0.9) + atm.wet * Math.min(1, sim.speed / 45) * 0.05 : 0, T, 0.25); rainSnd.l.frequency.setTargetAtTime(in1 ? 2600 : 6500, T, 0.3);
  // from the seat: single drops on roof and glass, the rubber of the wipers and the small knock where they turn
  if (in1 && !rainSnd.p && (atm.now.rain > 0.05 || glass.hum)) { const n = ctx.sampleRate * 4, b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0); for (let i = 0; i < 520; i++) { const at = Math.floor(Math.random() * n), roof = Math.random() < 0.6, f = roof ? 170 + 260 * Math.random() : 900 + 1500 * Math.random(), k = roof ? 55 + 40 * Math.random() : 190 + 160 * Math.random(), a = (0.1 + 0.9 * Math.random() ** 3) * (roof ? 1 : 0.34), L = Math.floor(ctx.sampleRate * (roof ? 0.07 : 0.024)); for (let j = 0; j < L; j++) { const t = j / ctx.sampleRate; d[(at + j) % n] += a * Math.exp(-t * k) * Math.sin(6.2832 * f * t) * Math.min(1, j / 24); } } const mk = (buf, type, fr, q) => { const s = ctx.createBufferSource(), l = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = buf; s.loop = true; l.type = type; l.frequency.value = fr; l.Q.value = q; g.gain.value = 0; s.connect(l); l.connect(g); g.connect(audio.master); s.start(0, Math.random()); return { g, l }; }; rainSnd.p = mk(b, 'lowpass', 3800, 0.5); rainSnd.w = mk(rainSnd.b, 'bandpass', 360, 1.4); }
  if (rainSnd.p) { const sw = in1 && glass.hum && running ? Math.abs(Math.sin(glass.s / WIPE.WD * Math.PI * 2)) : 0; rainSnd.p.g.gain.setTargetAtTime(in1 ? Math.min(1.2, atm.now.rain) * 0.2 * (1 - tunF) : 0, T, 0.3); rainSnd.w.g.gain.setTargetAtTime(sw * (0.022 + 0.02 * (1 - glass.wet)), T, 0.03); rainSnd.w.l.frequency.setTargetAtTime(300 + 260 * sw, T, 0.05);
    if (in1 && glass.ticks && running) { const s = ctx.createBufferSource(), l = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = rainSnd.b; l.type = 'lowpass'; l.frequency.value = glass.ticks > 1 ? 210 : 150; g.gain.setValueAtTime(0, T); g.gain.linearRampToValueAtTime(0.1, T + 0.004); g.gain.exponentialRampToValueAtTime(0.0008, T + 0.075); s.connect(l); l.connect(g); g.connect(audio.master); s.start(T, Math.random()); s.stop(T + 0.09); } }
  if (atm.bolt && running) { const t = T + atm.bolt, s = ctx.createBufferSource(), l = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = rainSnd.b; s.playbackRate.value = 0.3; l.type = 'lowpass'; l.frequency.setValueAtTime(420, t); l.frequency.exponentialRampToValueAtTime(70, t + 3); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.5, t + 0.08); g.gain.exponentialRampToValueAtTime(0.001, t + 3.8); s.connect(l); l.connect(g); g.connect(audio.master); s.start(t); s.stop(t + 4); }
}
// the radio's list: on the road it opens over the picture, before that it lies among the settings
document.fonts?.load?.('800 20px Overpass', 'Ağşı').catch(() => {});      // road signs and dials are painted with it
let rTick = 0; function drawRadio() { if (rTick) return; rTick = 1; queueMicrotask(() => { rTick = 0; $('radio').classList.toggle('lit', tuner.lit); const open = !$('rbox').hidden; if (open) $('rlist').innerHTML = tuner.html(); if (!$('intro').hidden) { $('radioRow').innerHTML = tuner.html(); $('ccwhy').textContent = tuner.auto ? (landNow ? 'Changes at the border. Now: ' : 'The country your route runs through. Now: ') + countryName(tuner.cc) : 'Stays with this country wherever you drive'; if (!$('radiocc').options.length) $('radiocc').innerHTML = tuner.options(); } }); }
function radioBox(on) { $('rbox').hidden = !on; $('radio').setAttribute('aria-expanded', on); if (on) { tuner.load(); drawRadio(); } }

// ------------------------------------------------------------ the pilot, the journey, the instruments that belong to them
const auto = { on: false };
const walk = new Walk({ canyon, sim, carY: () => carY, say: (t, c) => say(t, c), audio: () => audio });
function setAuto(on) { if (on && loc === 'canyon' && canyon.route?.roam) { say('The autopilot only knows routes'); return; } auto.on = on; auto.li = undefined; auto.grace = 0.6; $('auto').classList.toggle('lit', on); if (running) say(on ? 'Autopilot on. Touch gas, brake or steering to take over' : 'Autopilot off', on ? 'good' : ''); voice.say(on ? 'Autopilot is on.' : 'You have control.'); if (!on) held.clear(); }
function drive(dt) {
  if (loc === 'canyon' && canyon.route?.ring) { const r = canyon.route, L = canyon.locate(sim.x, sim.z), i = mod(Math.round(L.s)), o = Math.abs(L.d) - (L.d > 0 ? r.eL[i] : r.eR[i]) - 0.5; verge = Math.max(0, Math.min(1, o / 0.9)); journey.empty = false; laps.step(r, L.s, dt, CARS[carIdx].id, auto.on); } else verge = 0;
  if (auto.on && canyon.off) setAuto(false);
  if (auto.on) { auto.grace -= dt; if (auto.grace < 0 && (held.size || slide !== null)) setAuto(false); else if (journey.empty) setAuto(false); else { pilot(auto, canyon, sim, inp, dt, canyon.paceAt(canyon.sAt(canyon.ni)), atm.grip); if (auto.still > 10) { auto.still = 0; resetCar(true); } } }
  if (journey.empty && canyon.route) inp.throttle = 0;
  if (loc === 'canyon' && canyon.route?.roam) { journey.empty = false; if (canyon.route.hold) { inp.throttle = 0; inp.brake = sim.speed > 0.5 ? 1 : 0; } }      // the map is late: wait for it
}
function journeyStep(dt) {
  if (loc !== 'canyon') return; const s = canyon.sAt(canyon.ni), r = canyon.route, L = r && canyon.locate(sim.x, sim.z); if (r && !r.ring && s > r.len + 5 && !canyon.off) { journey.empty = false; return; }
  journey.step(dt, { rt: canyon.off || r?.ring ? null : r, s: L ? L.s : s, d: L ? L.d : 0, y: r ? r.elev(s) + 11 : null, v: sim.speed, throttle: inp.throttle, limit: r?.ring ? Infinity : r?.roam ? r.limitAt(canyon.off) : canyon.off ? 50 : canyon.limitAt(s), mph, vx: sim.vx, vz: sim.vz, slide: Math.abs(sim.v || 0), dark: atm.dark, wet: atm.wet, white: atm.white });
  if (journey.flash) { journey.flash = 0; const f = $('flash'); f.classList.remove('go'); void f.offsetWidth; f.classList.add('go'); }
}
function miniHud() {
  if (loc !== 'canyon') return; const j = journey, h = atm.hour, t = atm.live ? String(Math.floor(h)).padStart(2, '0') + ':' + String(Math.floor(h % 1 * 60)).padStart(2, '0') : TODNAME[atm.time]; setText('jlim', j.limit === Infinity ? '–' : j.limit ? String(mph ? Math.round(j.limit / 1.609344 / 5) * 5 : Math.round(j.limit)) : ''); $('jlim').classList.toggle('over', !!j.over); $('jlim').classList.toggle('free', j.limit === Infinity); $('jlim').classList.toggle('long', hudCache.jlim.length > 2); setText('jinfo', t + ', ' + (atm.name() || WXNAME[atm.pick]).toLowerCase()); setText('jcash', fmt(j.j.money) + ' cr'); { const q = canyon.route && !canyon.route.roam && !canyon.route.ring ? j.jobText() : null; $('jjob').hidden = !q; if (q) { setText('jjob', q[0]); $('jjob').classList.toggle('low', !!q[1]); } }
  const f = canyon.route && !canyon.route.roam && !canyon.route.ring && j.useFuel; const low = f && (j.j.fuel < 0.25 || j.pumping); $('jfuel').hidden = !low; if (low) { $('jfuel').firstElementChild.style.width = Math.round(j.j.fuel * 100) + '%'; $('jfuel').classList.toggle('low', j.j.fuel < 0.15); $('jfuel').classList.toggle('fill', !!j.pumping); } const sos = !!(f && j.empty && sim.speed < 1.5); if ($('sos').hidden === sos) $('sos').hidden = !sos;
}

// what the instruments of the car show besides the engine (cockpit.js)
const two = (v) => String(Math.floor(v)).padStart(2, '0'), DI = { map: (g, w, h) => {
  if (loc !== 'canyon') { g.fillStyle = '#10161d'; g.fillRect(0, 0, w, h); g.drawImage(map, 0, 0, map.width, map.height, (w - h) / 2, 0, h, h); return; }
  canyon.drawMap(g, w, h, { x: sim.x, z: sim.z }, canyon.route ? (canyon.route.city && (canyon.off || canyon.route.urb(canyon.sAt(canyon.ni)) > 0.4) ? 300 : 800) : 300, true); g.save(); g.translate(w / 2, h / 2); g.rotate((canyon.route ? 0 : Math.PI) - sim.psi); g.fillStyle = '#ff4338'; g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, -17); g.lineTo(12, 14); g.lineTo(0, 7); g.lineTo(-12, 14); g.closePath(); g.fill(); g.stroke(); g.restore();
} };
function dashInfo() {
  const n = new Date(), live = loc === 'canyon' && atm.live, h = atm.hour; DI.dark = atm.dark; DI.cine = film; DI.hands = handsOn; DI.tunnel = tunF > 0.4; DI.fuel = loc === 'canyon' && canyon.route && journey.useFuel ? journey.j.fuel : 0.78; DI.clock = live ? two(h) + ':' + two(h % 1 * 60) : two(n.getHours()) + ':' + two(n.getMinutes()); DI.out = atm.name?.() || WXNAME[atm.pick] || ''; DI.brake = inp.hand; DI.lights = lightsOn; DI.high = high;
  DI.radio = tuner.s.mode === 'live' ? tuner.s.name : tuner.s.mode === 'made' ? 'Night radio' : tuner.s.mode === 'own' ? 'From the phone' : ''; if (loc === 'canyon' && canyon.route?.roam) DI.next = canyon.route.whereName()?.name || ''; else if (loc === 'canyon' && canyon.route?.ring) DI.next = canyon.route.corner(canyon.sAt(canyon.ni)).name + '\n' + (laps.t >= 0 ? lapTime(laps.t) : ''); else if (loc === 'canyon' && canyon.route) { const r = canyon.route, s = Math.max(0, canyon.sAt(canyon.ni)), p = r.places.find((q) => q.s > s + 250 && q.kind !== 'hamlet') || { name: r.to.name, s: r.len }, m = Math.max(0, p.s - s); DI.next = p.name + '\n' + (m < 9950 ? (m / 1000).toFixed(1) : Math.round(m / 1000)) + ' km'; } else DI.next = ''; return DI;
}

// ------------------------------------------------------------ cinema: the camera looks for its own places
const cine = { t: 0, k: 0, fov: 40, p: new THREE.Vector3(), l: new THREE.Vector3() };
function cinema(dt) {
  const cp = Math.cos(sim.psi), sp = Math.sin(sim.psi), at = (f, r, u, o) => o.set(sim.x + sp * f + cp * r, carY + u, sim.z + cp * f - sp * r), new1 = (cine.t -= dt) < 0; if (new1) { cine.k = (cine.k + 1 + Math.floor(Math.random() * 3)) % 7; cine.t = 6 + Math.random() * 3; cine.a = Math.random() * 6; cine.s = Math.random() < 0.5 ? 1 : -1; }
  const k = cine.k, P = cine.p; cine.a += dt * 0.16; look.set(sim.x, carY + 0.7, sim.z); let fv = 42;
  if (k === 0 || k === 5) { if (new1 && canyon.route?.roam) { const a = 30 + sim.speed * 2.6, b = (k ? 15 : 6.5) * (cine.s || 1), sn = Math.sin(sim.psi), cs = Math.cos(sim.psi), x = sim.x + sn * a + cs * b, z = sim.z + cs * a - sn * b; P.set(x, Math.max(carY + (k ? 7 : 0.9), canyon.route.ground(x, z) + 1.2), z); } else if (new1) { const s = canyon.sAt(canyon.ni) + (sim.u >= 0 ? 1 : -1) * (30 + sim.speed * 2.6), w = canyon.railS(s, cine.s) + (k ? 9 : -0.6), q = canyon.at(s, cine.s * w); P.set(q[0], Math.max(q[1] + (k ? 7 : 0.9), (canyon.route ? canyon.route.ground(q[0], q[2]) : q[1]) + 1.2), q[2]); } const d = P.distanceTo(look); fv = Math.max(9, Math.min(46, 620 / d)); if (d > 260) cine.t = -1; }
  else if (k === 1) { at(-13, cine.s * 5, 8.5, P); look.x += sp * 14; look.z += cp * 14; fv = 48; } else if (k === 2) { at(5.6, cine.s * 2.2, 0.75, P); fv = 44; } else if (k === 3) { at(-30, cine.s * 26, 24, P); look.x += sp * 30; look.z += cp * 30; fv = 50; } else if (k === 4) { at(0.4, cine.s * 3.1, 0.55, P); look.x += sp * 1.4; look.z += cp * 1.4; look.y = carY + 0.5; fv = 50; } else { P.set(sim.x + Math.sin(cine.a) * 7.5, carY + 1.7, sim.z + Math.cos(cine.a) * 7.5); fv = 40; }
  if (loc === 'canyon' && canyon.route) P.y = Math.max(P.y, canyon.route.ground(P.x, P.z) + 0.9); camera.position.copy(P); cine.fov = fv; camPrev.ok = false;
}

// ------------------------------------------------------------ photo mode
const photo = { on: false, a: 0, e: 0.18, d: 7, h: 0.7, fov: 45, look: 0 }, PH = document.createElement('canvas');
function photoCam() { if (photo.foot) { walk.eye(camera, look, photo.self); walk.pose(!photo.self); if (camera.view) camera.clearViewOffset(); return; }  const c = Math.cos(photo.e); look.set(sim.x, carY + photo.h, sim.z); camera.position.set(sim.x + Math.sin(photo.a) * c * photo.d, carY + photo.h + Math.sin(photo.e) * photo.d, sim.z + Math.cos(photo.a) * c * photo.d); camera.position.y = Math.max(camera.position.y, (loc === 'canyon' && canyon.route ? canyon.route.ground(camera.position.x, camera.position.z) : groundH(camera.position.x, camera.position.z)) + 0.35); if (camera.view) camera.clearViewOffset(); camPrev.ok = false; }
function setPhoto(on) {
  if (photo.foot || (on && walk.on)) return footPhoto(on); photo.on = on; document.body.classList.toggle('photo', on); $('pshare').hidden = $('pself').hidden = true; photo.self = false; $('pfov').min = 14; $('pfov').max = 75; $('pfov').value = photo.fov = 45;
  if (on) { photo.a = sim.psi + Math.PI * 0.8; photo.e = 0.12; photo.d = 7 * Math.max(1, 1.05 / camera.aspect); $('intro').hidden = true; $('hud').hidden = true; relax(); paused = !net.room; } else { camPrev.ok = false; openPanel(true, 'pause'); } $('photo').hidden = !on; still = true;
}
// on foot the world goes on while one looks through the camera; glass: the coin telescope
function footPhoto(on, glass = false) {
  if (on && paused) resume();
  photo.on = photo.foot = on; photo.self = false; walk.arm(false); photo.glass = glass; document.body.classList.toggle('photo', on); document.body.classList.toggle('glass', on && glass); $('hud').hidden = on; $('photo').hidden = !on; $('pshare').hidden = true; $('pself').hidden = !on || glass; $('pself').classList.remove('sel');
  if (on) { held.clear(); walk.jx = walk.jy = 0; $('pfov').min = glass ? 4 : 14; $('pfov').max = glass ? 22 : 75; $('pfov').value = photo.fov = glass ? 11 : 58; if (glass) { walk.pitch = -0.02; aimGlass(); } } else { photo.look = 0; for (const q of $('plook').children) q.classList.toggle('sel', q.dataset.v === '0'); walk.pose(); walk.first = true; } still = true;
}
{ const P = new Map(), el = $('photo'); let pin = 0; const dist = () => { const [a, b] = [...P.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
  el.addEventListener('pointerdown', (e) => { if (e.target.closest('.pbar, button')) return; el.setPointerCapture?.(e.pointerId); P.set(e.pointerId, [e.clientX, e.clientY]); if (P.size === 2) pin = dist(); });
  el.addEventListener('pointermove', (e) => { const p = P.get(e.pointerId); if (!p) return; if (P.size === 1 && photo.foot) walk.drag((e.clientX - p[0]) * (photo.self ? -1 : 1), e.clientY - p[1], photo.fov / 62); else if (P.size === 1) { photo.a -= (e.clientX - p[0]) * 0.006; photo.e = Math.max(-0.05, Math.min(1.35, photo.e + (e.clientY - p[1]) * 0.005)); } P.set(e.pointerId, [e.clientX, e.clientY]); if (P.size === 2 && photo.foot) { const d = dist(); photo.fov = Math.max(+$('pfov').min, Math.min(+$('pfov').max, photo.fov * pin / d)); $('pfov').value = photo.fov; pin = d; } else if (P.size === 2) { const d = dist(); photo.d = Math.max(2.6, Math.min(45, photo.d * pin / d)); pin = d; } still = true; });
  for (const n of ['pointerup', 'pointercancel']) el.addEventListener(n, (e) => P.delete(e.pointerId)); el.addEventListener('wheel', (e) => { photo.d = Math.max(2.6, Math.min(45, photo.d * (1 + e.deltaY * 0.001))); still = true; }, { passive: true });
  $('pfov').addEventListener('input', () => { photo.fov = +$('pfov').value; still = true; }); $('plook').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; photo.look = +b.dataset.v; for (const q of $('plook').children) q.classList.toggle('sel', q === b); still = true; });
  $('pclose').addEventListener('click', () => setPhoto(false)); $('pshare').addEventListener('click', () => photo.last && sharePhoto(photo.last)); $('pself').addEventListener('click', () => { photo.self = !photo.self; walk.arm(photo.self); walk.yaw += Math.PI; $('pself').classList.toggle('sel', photo.self); photo.fov = photo.self ? 64 : 58; $('pfov').value = photo.fov; }); $('pshot').addEventListener('click', async () => {
    if (photo.busy) return; photo.busy = true; walk.snd('shutter'); const fl = $('flash'); const pr = renderer.getPixelRatio(); renderer.setPixelRatio(Math.min(3, Math.max(2, devicePixelRatio))); renderer.setSize(innerWidth, innerHeight, false); if (quality !== 'low') { composer._pixelRatio = renderer.getPixelRatio(); composer.setSize(innerWidth, innerHeight); } visuals(0.0001, tAll); render(); const c = renderer.domElement; PH.width = c.width; PH.height = c.height; const g = PH.getContext('2d'); g.drawImage(c, 0, 0); renderer.setPixelRatio(pr); resize();
    const u = c.width / 1000; g.textAlign = 'right'; g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 8 * u; g.fillStyle = '#fff'; { const h = Math.max(13, 17 * u); drawWord(g, PH.width - 24 * u - h * WORDW, PH.height - 24 * u - h, h); } { const T = photoPlace(); if (T) { g.font = `600 ${Math.max(11, 14 * u)}px Overpass,sans-serif`; g.fillStyle = '#fff'; g.textBaseline = 'alphabetic'; g.fillText(T, PH.width - 24 * u, PH.height - 24 * u - Math.max(13, 17 * u) - 9 * u); } } fl.classList.remove('go'); void fl.offsetWidth; fl.classList.add('go');
    const b = await new Promise((r) => PH.toBlob(r, 'image/jpeg', 0.92)), t = document.createElement('canvas'), k = 420 / PH.width; t.width = 420; t.height = Math.round(PH.height * k); t.getContext('2d').drawImage(PH, 0, 0, t.width, t.height); photo.last = b; photo.busy = false; $('pshare').hidden = false; $('pthumb').src = t.toDataURL('image/jpeg', 0.75);
    try { await album.add({ t: Date.now(), place: photoPlace(), blob: b, thumb: $('pthumb').src }); journey.shot(); } catch (e) { console.warn('album', e); sharePhoto(b); }
  }); }
// ------------------------------------------------------------ out of the car
function photoPlace() { const r = canyon.route; if (loc !== 'canyon') return LOCNAME[loc] || ''; if (r?.roam) return r.whereName()?.name || r.title; if (!r) return canyon.zoneHere() || 'Free drive'; const s = canyon.sAt(canyon.ni), q = r.view(s); if (q && !q.name.startsWith('Viewpoint')) return q.name; const p = r.places.filter((e) => Math.abs(e.s - s) < 6000).sort((a, b) => Math.abs(a.s - s) - Math.abs(b.s - s))[0]; return p ? p.name : r.title; }
let outT = 0, outShown = false;
function outHud(dt) { if ((outT -= dt) > 0) return; outT = 0.2; const ok = loc === 'canyon' && !net.room && !auto.on && walk.can(); if (ok !== outShown) { outShown = ok; $('out').hidden = !ok; } }
function getOut() {
  if (walk.on || !running || !walk.can()) return; if (auto.on) setAuto(false); held.clear(); walk.enter(); outShown = false; $('out').hidden = true; document.body.classList.add('foot'); $('foot').hidden = false; audio?.send({ p: { on: 0 } }); footT = 0;
  const r = canyon.route, q = r && r.view(canyon.locate(sim.x, sim.z).s); if (q) journey.view(q);
  if (!store.get('fd-foot')) { store.set('fd-foot', 1); say(document.body.classList.contains('touch') ? 'Walk with your left thumb, look round with your right' : 'Walk with W A S D, drag to look, F gets you back in the car', 'blue'); }
}
function getIn(quiet) { if (!walk.on) return; if (photo.foot) footPhoto(false); walk.leave(); document.body.classList.remove('foot'); $('foot').hidden = true; held.clear(); camPrev.ok = false; audio?.send({ p: { on: 1 } }); if (!quiet) { camera.position.set(sim.x - Math.sin(sim.psi) * 6, carY + 2.4, sim.z - Math.cos(sim.psi) * 6); } }
// what is within reach: the telescope, a glass of tea, the car
let footT = 0, footAct = null;
function footHud() {
  if ((footT -= 1) > 0) return; footT = 6; const r = canyon.route, q = r && r.view(canyon.locate(walk.x, walk.z).s), near = (p, d) => p && Math.hypot(p[0] - walk.x, p[1] - walk.z) < d; let a = null;
  if (q && q.at) { if (near(q.at.scope, 1.7)) a = ['glass', 'Look through the telescope']; else if (near(q.at.tea, 2.9)) a = ['tea', 'Have a tea, 20 cr']; } if ((a && a[0]) !== (footAct && footAct[0])) { $('fact').hidden = !a; if (a) $('fact').textContent = a[1]; } footAct = a;
  const far = walk.carDist() > 5.5; setText('fcar', far ? 'Back to the car' : 'Get in');
}
// the telescope starts out on the nearest boat, if one is about; else straight out over the water
function aimGlass() { const r = canyon.route, L = canyon.locate(walk.x, walk.z), q = r && r.view(L.s), out = canyon.at(L.s, 0)[3] + (q ? q.side : 1) * Math.PI / 2, o = extras.life?.K?.boat, M = new THREE.Matrix4(); walk.yaw = out; if (!o) return; let best = 1300; for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, M); const dx = M.elements[12] - walk.x, dz = M.elements[14] - walk.z, d = Math.hypot(dx, dz), a = Math.atan2(dx, dz); if (d < best && d > 60 && Math.cos(a - out) > 0.35) { best = d; walk.yaw = a; walk.pitch = Math.atan2(M.elements[13] + 4 - walk.y - 1.6, d); } } }
const footDo = () => { if (!footAct) return; if (footAct[0] === 'glass') footPhoto(true, true); else { walk.snd('tea'); journey.tea(); } };
const canyonWall = (cx, cz, r) => canyon.wall(cx, cz, r);
let lastBiome = null, lastZone = null, lastRoad, flashedMsgT = 0;
// selektör: the high beam as long as the button (or H) is held, a short press is a short blink. Whoever dawdles in a passing lane ahead moves over (canyon.beam)
let beamOn = false, beamT = 0, high = false;
function beam(on) { if (on === beamOn || (on && (!running || paused || walk.on || !car))) return; beamOn = on; $('bf').classList.toggle('on', on); if (on) { beamT = 0.13; canyon.beam = true; } }
function lightFlash(dt) {
  beamT = Math.max(0, beamT - dt); const on = beamOn || beamT > 0; if (!car || on === high) return; high = on;
  if (on) { car.spotOn = true; car.spotK = 2.2; car.headMat.color.setRGB(1, 0.95, 0.85).multiplyScalar(9); } else { car.spotK = 1; setLights(lightsOn, true, false); }
}
canyon.onMats = () => todMaterials(canyon.group);
// HGS: the booth reads the tag as you roll through -> a short beep and the vehicle class
canyon.onEvent = (e, cls) => {
  if (e === 'shift') { for (const o of [sim, camera.position, camPrev]) { o.x -= cls.dx; o.z -= cls.dz; } marks.clear(); smoke.clear(); walk.shift(cls.dx, cls.dz); for (const k in extras) extras[k]?.shift(cls.dx, cls.dz); return; }
  if (!running) return;
  if (e === 'fork') { const N = cls.names; say('You turned towards ' + (cls.c > 0 ? N.left : N.right), 'blue'); return; }
  if (e === 'flashed') { if (tAll > flashedMsgT) { say('The car behind is flashing its lights', 'gold'); flashedMsgT = tAll + 12; } return; }
  if (e !== 'hgs') return;
  say('Toll paid, class ' + cls + '. Have a good trip', 'good');
  const ctx = audio && audio.ctx; if (!ctx) return;
  try {
    const o = ctx.createOscillator(), gn = ctx.createGain(); o.type = 'sine'; o.frequency.value = 2200;
    gn.gain.setValueAtTime(0.0001, ctx.currentTime); gn.gain.exponentialRampToValueAtTime(0.08, ctx.currentTime + 0.01); gn.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.18);
    o.connect(gn).connect(ctx.destination); o.start(); o.stop(ctx.currentTime + 0.2);
  } catch (err) { /* audio not available */ }
};
// ------------------------------------------------------------ canyon ambience: wind, river, town murmur, birdsong, crickets
// built from one looped noise buffer and a few oscillators; levels follow the land around the car and the time of day
let amb = null, ambT = 0;
function ambience(dt) {
  const ctx = audio && audio.ctx; if (!ctx || !audio.master) return;
  if (!amb) {
    const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
    const chain = (type, f, q) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; };
    const out = ctx.createGain(); out.gain.value = 0.9; out.connect(audio.master);
    const mk = (nodes) => { const g = ctx.createGain(); g.gain.value = 0; let n = src; for (const x of nodes) { n.connect(x); n = x; } n.connect(g); g.connect(out); return g; };
    amb = { out, wind: mk([chain('lowpass', 380, 0.7)]), river: mk([chain('bandpass', 1100, 0.6), chain('lowpass', 2600, 0.7)]), town: mk([chain('bandpass', 520, 1.2)]), birdT: 0, crT: 0 };
    src.start();
  }
  const z = canyon.zoneAt(canyon.sAt(canyon.ni)), night = atm.n > 0.6, t = ctx.currentTime, on = running && !muted ? 1 : 0;
  const set = (g, v) => g.gain.setTargetAtTime(v * on, t, 0.6);
  set(amb.wind, 0.012 + 0.02 * (1 - z.urb) * (z.snow > 0.5 ? 1.6 : 1));
  set(amb.river, 0.045 * Math.min(1, z.river) * (1 - z.urb) + 0.055 * z.coast * (0.62 + 0.38 * Math.sin(tAll * 0.62) * Math.sin(tAll * 0.23 + 1)));     // breakers come and go
  set(amb.town, 0.03 * z.urb * (0.7 + 0.3 * Math.sin(tAll * 0.37) * Math.sin(tAll * 0.61)));
  if (!on) return;
  // birdsong by day away from towns and motorways; crickets at night where it is not snowing
  if (!night && z.urb < 0.5 && z.motor < 0.5 && z.snow < 0.6 && (amb.birdT -= dt) < 0) {
    amb.birdT = 0.7 + Math.random() * 3.2;
    const o = ctx.createOscillator(), g = ctx.createGain(), f0 = 2600 + Math.random() * 2400, n = 2 + Math.floor(Math.random() * 4);
    o.type = 'sine'; g.gain.value = 0; o.connect(g); g.connect(amb.out);
    for (let k = 0; k < n; k++) { const tk = t + k * 0.11; o.frequency.setValueAtTime(f0 * (1 + 0.25 * Math.random()), tk); o.frequency.exponentialRampToValueAtTime(f0 * (0.7 + 0.6 * Math.random()), tk + 0.08); g.gain.setValueAtTime(0, tk); g.gain.linearRampToValueAtTime(0.012, tk + 0.015); g.gain.linearRampToValueAtTime(0, tk + 0.085); }
    o.start(t); o.stop(t + n * 0.11 + 0.05);
  }
  if (!night && z.coast > 0.5 && (amb.gullT = (amb.gullT ?? 2) - dt) < 0) {      // gulls: a few falling cries
    amb.gullT = 3 + Math.random() * 7;
    const o = ctx.createOscillator(), g = ctx.createGain(), n = 2 + Math.floor(Math.random() * 4), f = 1250 + Math.random() * 350; o.type = 'sawtooth'; const lp = ctx.createBiquadFilter(); lp.type = 'bandpass'; lp.frequency.value = 2100; lp.Q.value = 1.4; g.gain.value = 0; o.connect(lp); lp.connect(g); g.connect(amb.out);
    for (let k = 0; k < n; k++) { const tk = t + k * 0.3; o.frequency.setValueAtTime(f * 0.9, tk); o.frequency.linearRampToValueAtTime(f * 1.25, tk + 0.05); o.frequency.exponentialRampToValueAtTime(f * 0.72, tk + 0.24); g.gain.setValueAtTime(0, tk); g.gain.linearRampToValueAtTime(0.016 * (1 - k * 0.12), tk + 0.04); g.gain.linearRampToValueAtTime(0, tk + 0.26); }
    o.start(t); o.stop(t + n * 0.3 + 0.1);
  }
  if (night && z.snow < 0.3 && z.urb < 0.8 && (amb.crT -= dt) < 0) {
    amb.crT = 0.35 + Math.random() * 0.9;
    const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine'; o.frequency.value = 4300 + Math.random() * 500; g.gain.value = 0; o.connect(g); g.connect(amb.out);
    for (let k = 0; k < 4; k++) { const tk = t + k * 0.045; g.gain.setValueAtTime(0, tk); g.gain.linearRampToValueAtTime(0.006, tk + 0.008); g.gain.linearRampToValueAtTime(0, tk + 0.03); }
    o.start(t); o.stop(t + 0.22);
  }
}
function update(dt) {
  tAll += dt;
  let hit = 0;
  moodStep(dt); skyStep(dt);
  if (net.room) { iam(); crew.step(dt, meNow(), levelAt); }
  if (loc === 'canyon') {
    canyon.eye = camera.position; canyon.update(sim.x, sim.z, dt, walk.on ? { x: walk.x, z: walk.z, speed: walk.v } : { x: sim.x, z: sim.z, speed: sim.speed, psi: sim.psi, vx: sim.vx, vz: sim.vz });
    birds.update(dt, camera, canyon.height(sim.x, sim.z), atm.n < 0.5 && atm.now.rain < 0.3);
    ambience(dt);
    const bn = canyon.biomeHere();
    if (bn !== lastBiome) { if (bn && lastBiome && running && _mw[0] + _mw[1] < 0.3) say(bn, 'gold'); lastBiome = bn; }
    const zn = canyon.zoneHere();
    if (zn && zn !== lastZone) { if (lastZone && running) say(zn, 'blue'); lastZone = zn; }
    const rn = canyon.roadHere();
    if (rn !== lastRoad) { if (rn && lastRoad !== undefined && running) say(rn, 'blue'); lastRoad = rn; }
  }
  if (running && walk.on) { acc = 0; inp.throttle = inp.brake = inp.steer = 0; sim.vx = sim.vz = 0; walk.step(dt, held, photo.on); footHud(); updateHud(dt); }
  else if (running) {
    outHud(dt); readInput(dt); drive(dt);
    lightFlash(dt);
    acc += dt;
    const near = remoteObs.length ? canyon.obs.concat(remoteObs) : canyon.obs;
    sim.calm = auto.on; while (acc >= DT) {
      sim.step(DT, inp);
      slopePush(DT); if (verge > 0) { const k = 1 - DT * verge * (0.35 + sim.speed * 0.012); sim.vx *= k; sim.vz *= k; } if (canyon.off && canyon.off.edge > 2.6 && loc === 'canyon') { const k = 1 - DT * (0.9 + sim.speed * 0.06); sim.vx *= k; sim.vz *= k; }      // grass and earth
      hit = Math.max(hit, sim.collide(near, null, canyonWall));
      acc -= DT;
    }
    backfires(tAll, dt);
    scoring(dt, hit); journeyStep(dt);
    updateHud(dt);
  }
  visuals(dt, tAll);
  if (running && adsOn && loc === 'canyon' && meter.tick(dt, camera, canyon.traffic)) store.set(ADKEY, meter.v);
  updateRemotes(dt); if (net.room) { crew.tell(dt, meNow()); net.fps = gov.fps; if ((boardT += dt) > 0.5) { boardT = 0; renderBoard(); } }
}
// the driver's mirrors show what is behind: drawn small, every third picture (every fifth on the middle level, never on the low one)
let rearRT = null, rearN = 0; const rearCam = new THREE.PerspectiveCamera(18, 3.47, 2.7, 700);
function mirrorShot() {
  rearRT ||= new THREE.WebGLRenderTarget(416, 120, { type: THREE.HalfFloatType }); cockpit.rear(rearRT.texture); cockpit.rearCam(rearCam); const m = renderer.shadowMap, a = m.autoUpdate, n = m.needsUpdate, t = renderer.getRenderTarget(); m.autoUpdate = m.needsUpdate = false; cockpit.g.visible = false; renderer.setRenderTarget(rearRT); renderer.clear(); renderer.render(scene, rearCam); renderer.setRenderTarget(t); cockpit.g.visible = true; m.autoUpdate = a; m.needsUpdate = n;
}
function rearView() {
  const on = hudCache.incar && quality !== 'low' && cockpit?.g; if (!on) { if (cockpit?.g) cockpit.rear(null); return; } if (rearRT && cockpit.rt && ++rearN % (quality === 'high' ? 3 : 5)) return;
  mirrorShot();
}
function render() { if (refit) fit(); rearView(); if (quality !== 'low') composer.render(); else renderer.render(scene, camera); }
// Frame-rate governor. Too slow: draw fewer pixels first, then (automatic quality only) step the quality down. Fast for a
// while: go back up. If fewer pixels do not help, the limit is elsewhere (or the phone caps the rate itself, as in
// battery saver), so it puts the sharp picture back and leaves it alone.
const gov = {
  t: 0, n: 0, fps: 60, good: 0, hold: 0, trial: null, stop: false,
  reset() { this.t = this.n = 0; this.good = 0; this.trial = null; this.hold = 2; },
  restart() { this.stop = false; this.cap = 1; resK = 1; this.shed(0); this.floor = 0; this.reset(); },
  // the finer effects go one by one (LADDER in real.js says which first); they come back the same way
  floor: 0, calm: 0, shed(n) { fx.step = Math.max(0, Math.min(LADDER.length, n)); setFx(); },
  cap: 1,
  tick(dt) {
    this.t += dt; this.n++;
    if (this.t < 1.5) return;
    const f = this.fps = this.n / this.t; this.t = this.n = 0;
    if (fpsShow) $('fps').textContent = Math.round(f) + ' fps · ' + Math.round(renderer.domElement.width) + '×' + Math.round(renderer.domElement.height) + ' · ' + QNAME[quality];
    if (this.stop || this.hold-- > 0) return; this.hold = 0;
    if (this.trial) {      // did the last step down buy anything?
      const { was, back } = this.trial; this.trial = null;
      if (f < was * 1.07 && f < 50) { back(); this.fails = (this.fails || 0) + 1; if (this.fails > 1 || qPick !== 'auto' || quality === 'low') { this.stop = true; return; } this.lower(f); return; }
      this.fails = 0;
    }
    if (f < 48) {
      this.good = 0; this.calm = 0; const x0 = fx.step; if (quality !== 'low' && x0 < LADDER.length && (f < 42 || resK < 0.9)) { this.shed(x0 + (f < 32 ? 2 : 1)); this.floor = x0; }
      if (resK > 0.62) { const k0 = resK, c0 = this.cap; resK = Math.max(0.6, resK * (f < 32 ? 0.75 : 0.86)); this.cap = resK; resize(); this.hold = 1; this.trial = { was: f, back: () => { resK = k0; this.cap = c0; this.shed(x0); resize(); this.hold = 1; } }; }
      else this.lower(f);
    } else if (f > 56 && resK < 1) { if (++this.good > (resK < this.cap - 0.01 ? 3 : 14)) { this.good = 0; resK = Math.min(1, resK * 1.12); resize(); this.hold = 1; } }
    else if (f > 56 && fx.step > 0 && ++this.calm > (fx.step > this.floor + 1 ? 6 : 40)) { this.calm = 0; this.shed(fx.step - 1); }      // the step that proved too much is only tried again after a minute
  },
  lower(f) {
    if (qPick !== 'auto' || quality === 'low' || f > 40) return;
    quality = QUALS[QUALS.indexOf(quality) - 1]; store.set('fd-autoq', quality); resK = 0.8; applyQuality(); this.hold = 3; renderSettings();
    say('Graphics lowered for smoothness: ' + QNAME[quality].toLowerCase());
  },
};
let paused = false, skip = false;
function frame(now) {
  requestAnimationFrame(frame);
  const real = (now - last) / 1000, dt = Math.min(0.05, real);
  if (frozen || !car || loc === 'none') { last = now; return; }
  if (paused) { last = now; if (still) { still = false; visuals(0.0001, tAll); render(); } return; }      // a paused game costs nothing
  // the slow orbit behind the menu runs at half rate: cooler phone, same look
  if (!running && !refit && (skip = !skip)) return;
  last = now; still = false;
  update(dt);
  render(); if (!paused) warmCabin(dt);
  if (running && real < 0.5) gov.tick(real);
}

// ------------------------------------------------------------ UI
const segHTML = (rows, cur) => rows.map(([v, n]) => `<button class="opt${v === cur ? ' sel' : ''}" data-v="${v}" aria-pressed="${v === cur}">${n}</button>`).join('');
const LOCNAME = { canyon: 'Free drive' };
const place = () => (loc === 'canyon' && canyon.route ? (canyon.route.roam ? 'roam' : canyon.route.ring ? 'ring' : 'route') : loc);
const placeName = () => (place() === 'route' || place() === 'roam' || place() === 'ring' ? canyon.route.title : LOCNAME[loc] || '');
// how far it still is, where the next town is; and the moment of arrival
let tripT = 0, arrived = false;
// the country the road is in here: what the radio plays, and a word of welcome at the border
let landNow = null;
// where signs are in miles the speed is too
let mph = false;
function landAt(r, s) { mph = r.roam ? MPH.has(r.lands[0]?.[1]) : !!r.lim && MPH.has(r.lim.cc(s)); const L = r.lands; if (!L?.length) return; let cc = L[0][1]; for (const [a, c] of L) if (a <= s) cc = c; if (cc === landNow) return; const first = landNow === null; landNow = cc; setCC(cc); tuner.follow(cc); if (!first && running) { const n = countryName(cc); say('Welcome to ' + n, 'gold'); voice.say('Welcome to ' + n + '.'); } }
// the next filling station, rest area and toll, the nearest first
// one thing only, the nearest: a town, a filling station, a rest area, a toll
function nextUp(r, s) { let b = null; for (const q of r.stops) if (q.s > s - 20 && !(q.kind === 'view' && q.s < s + 60) && q.kind !== 'gantry') { b = [STOPNAME[q.kind], q.s]; break; } if (journey.useFuel && journey.j.fuel < 0.2) { const q = r.stops.find((e) => e.s > s && (e.kind === 'fuel' || e.kind === 'rest')); if (q) return [STOPNAME.fuel, q.s]; } const p = r.places.find((e) => e.s > s + 250 && e.kind !== 'hamlet' && e.name !== r.to.name && e.s < r.len - 1500); return p && (!b || p.s < b[1]) ? [p.name, p.s] : b; }
function showRouteMap() { const r = canyon.route; if (r?.ring) { $('rmapD').parentElement.hidden = true; $('rmapP').parentElement.hidden = false; $('rmapP').parentElement.classList.add('plain'); ringMap($('rmapP'), r, canyon.sAt(canyon.ni)); return; } $('rmapP').parentElement.classList.remove('plain'); for (const id of ['rmapP', 'rmapD']) { const c = $(id), on = !!r && !r.roam && loc === 'canyon'; c.parentElement.hidden = !on; if (on) wholeMap(c, r, running ? Math.max(0, canyon.sAt(canyon.ni)) : canyon.startS); } }
// off the route, in the streets of a town: what street this is and which way it is back
let offT = 0, offSaid = false, offOn = false;
function offHud(r, s) {
  const o = canyon.off, on = !!o; if (on !== offOn) { offOn = on; document.body.classList.toggle('offroute', on); if (!on) { offT = 0; offSaid = false; } } if (!o) return;
  const g = o.guide, el = $('navarrow'), km = (m) => (m < 950 ? Math.max(10, Math.round(m / 10) * 10) + ' m' : (m / 1000).toFixed(1) + ' km'), free = arrived || s > r.len - 5; setText('navtop', o.lost ? 'Off the road' : free || !g ? 'Free roaming' : 'Back to route ' + km(g.d + Math.hypot(g.aim[0] - sim.x, g.aim[1] - sim.z) * 0.3)); setText('navname', o.name || (o.lost ? 'Use the Back on the road button' : 'Side street'));
  el.hidden = !g || free; if (g && !free) el.style.transform = `rotate(${(-(Math.atan2(g.aim[0] - sim.x, g.aim[1] - sim.z) - camYaw) * 180 / Math.PI).toFixed(1)}deg)`;
  if (!free && !offSaid && ++offT > 90) { offSaid = true; voice.say('You left the route. The arrow shows the way back.'); }
}
// free roam: the street, and the town it is in; every few seconds the place is kept to go on from. With the frame rate on, what the map has cost so far
let roamSaid = 0; const ROADNAME = { motorway: 'Motorway', trunk: 'Main road', primary: 'Main road', secondary: 'Road', tertiary: 'Road', minor: 'Street', service: 'Lane' };
function roamHud(r) {
  guideHud(r); const o = canyon.off, p = r.whereName(), street = o && !o.lost && o.edge < 3 ? o.name || ROADNAME[o.cls] || 'Road' : 'Off the road'; setText('waytop', street); setText('waysub', (p ? (p.in ? '' : 'Near ') + p.name : '') + (fpsShow ? ` (${r.T.size} squares, ${(mapLoad.bytes / 1048576).toFixed(1)} MB)` : '')); landAt(r, 0); { const c = Math.min(r.clear, 1100); if (Math.abs(c - (r.fogC ?? 1100)) > 25) { r.fogC = c; applyFog(); } }      // what is not loaded yet stays behind the haze
  if (r.hold && running && performance.now() > roamSaid + 4000) { roamSaid = performance.now(); say('Waiting for the map…'); } if (running && performance.now() > tripT + 5000) { tripT = performance.now(); roam.save(r); }
}
// the corner one is in, the time, and the time to beat
function ringHud(r) { const s = canyon.sAt(canyon.ni), c = r.corner(s), n = r.next(s), id = CARS[carIdx].id; setText('waytop', n.d < 90 ? n.name : c.name); setText('waysub', laps.hud(r, s, id)); landAt(r, 0); }
function tripHud() {
  if (canyon.route.roam) return roamHud(canyon.route); if (canyon.route.ring) return ringHud(canyon.route);
  const r = canyon.route, s = Math.max(0, canyon.sAt(canyon.ni)), left = Math.max(0, r.len - s), km = (m) => (m < 950 ? Math.round(m / 50) * 50 + ' m' : m < 9950 ? (m / 1000).toFixed(1) + ' km' : Math.round(m / 1000) + ' km'), nx = nextUp(r, s);
  setText('waytop', r.to.name + ' ' + km(left)); setText('waysub', nx ? nx[0] + ' ' + km(Math.max(0, nx[1] - s)) : '');
  landAt(r, s); offHud(r, s); if (!arrived && left < 60 && !(canyon.off && Math.hypot(...[0, 1].map((i) => [sim.x, sim.z][i] - r.pos(r.len)[i])) > 150)) { arrived = true; say(r.to.name + ': you have arrived!', 'gold'); trip.save(0); tripT = 1e12; }
  if (running && performance.now() > tripT + 5000 && !arrived) { tripT = performance.now(); trip.save(s); }
}
const TODNAME = { day: 'Day', dusk: 'Sunset', night: 'Night', flow: 'Day and night', real: 'Right now' }, WXNAME = { ...Object.fromEntries(Object.entries(WEATHER).map(([k, v]) => [k, v.ad])), degisken: 'Changing', canli: 'Live weather' };
const QUICK = { calm: ['Calm', 0.62, 'The wheel turns slower: gentle on long bends'], usual: ['Usual', 1, 'As the game was made'], quick: ['Quick', 1.6, 'The wheel turns at once: lively, and easier to overdo'] }; let quick = store.get('fd-quick', 'usual'); if (!QUICK[quick]) quick = 'usual';
let btnSize = store.get('sd-bsize', 1), steerKind = store.get('sd-steer', 'keys');
let routeOpen = false, roamOpen = false;
const PLACEWHY = { ring: 'The 20.8 km of the Green Hell, built from a laser survey: every bump, crest and camber is where it really is.', roam: 'Pick only where you start, then drive wherever you like. The map loads around the car as you go.', route: 'Pick any two places. The real road between them is fetched and built while you wait.', canyon: 'Coast, villages, a small town, motorway and canyon. A new road every time.' };
// the sheet is printed for day or for night, like the sky over the car
function paper() { const h = atm.hour, n = atm.time === 'night' || (atm.live && (h < 6.5 || h > 19.5)); if (n === document.body.classList.contains('night')) return; document.body.classList.toggle('night', n); document.querySelector('meta[name=theme-color]').content = n ? '#10202d' : '#10263a'; }
function renderGarage() {
  paper();
  $('cars').innerHTML = CARS.map((c, i) => `<button class="opt carb${i === carIdx ? ' sel' : ''}" data-i="${i}" aria-pressed="${i === carIdx}"><b>${c.name}</b><span>${tune(c, stageOf(i)).hp} hp</span></button>`).join('');
  const d = def(), st = stageOf();
  const eng = !CARS[carIdx].phys.turbo && st === 3 ? d.engine.replace('naturally aspirated', 'turbo kit') : d.engine;
  $('carinfo').textContent = `${eng}, ${tuned.hp} hp, ${d.kg - 20 * st} kg, ${CARS[carIdx].awd ? 'all-wheel drive' : CARS[carIdx].fwd ? 'front-wheel drive' : 'rear-wheel drive'}`;
  $('stages').innerHTML = segHTML(STAGES.map(([n], k) => [k, n]), st);
  $('stagewhy').textContent = st ? STAGES[st][1] + (!CARS[carIdx].phys.turbo && st === 3 ? ', turbo kit' : '') : 'As it left the factory';
  $('swatches').innerHTML = [null, ...COLORS.map((_, i) => i)].map((ci) => {
    const col = '#' + (ci === null ? d.color : COLORS[ci]).toString(16).padStart(6, '0');
    return `<button class="sw${ci === colorIdx ? ' sel' : ''}" data-c="${ci}" style="background:${col}" aria-label="${ci === null ? 'Factory colour' : 'Colour ' + (ci + 1)}" aria-pressed="${ci === colorIdx}"></button>`;
  }).join('');
  $('livs').innerHTML = segHTML(LIVERIES, livery);
  for (const b of document.querySelectorAll('.place')) { const on = b.dataset.l === (roamOpen ? 'roam' : routeOpen ? 'route' : place()); b.classList.toggle('sel', on); b.setAttribute('aria-pressed', on); b.disabled = !!net.room; }
  const MP = roamOpen || (place() === 'roam' && !routeOpen), RP = !MP && (routeOpen || place() === 'route'); $('route').hidden = !RP && formOn !== 'route'; $('roam').hidden = !MP && formOn !== 'roam'; $('placewhy').textContent = PLACEWHY[MP ? 'roam' : RP ? 'route' : place()] || ''; $('placewhy').hidden = RP && !!canyon.route; $('ring').hidden = MP || RP || place() !== 'ring'; if (!$('ring').hidden) ringPane(); showRouteMap();
  $('todRow').innerHTML = segHTML(Object.entries(TODNAME), atm.time); $('wxRow').innerHTML = segHTML(Object.entries(WXNAME), atm.pick); $('wxwhy').textContent = atm.pick === 'canli' ? 'Uses the weather right now at the place you are driving through.' : atm.pick === 'degisken' ? 'Clears, clouds over and rains by itself along the way.' : atm.time === 'flow' ? 'A day in the game takes about an hour.' : ''; $('neon').innerHTML = [['', 'None'], ...NEON.map(([k, n]) => [k, n + (journey.j.neon.includes(k) ? '' : ', ' + fmt(NEONTL) + ' cr')])].map(([k, n]) => `<button class="opt${neon === k ? ' sel' : ''}" data-v="${k}">${n}</button>`).join('')
  $('physRow').innerHTML = segHTML([['drift', 'Drift'], ['real', 'Realistic']], physMode);
  $('optwhy').textContent = physMode === 'real' ? 'The road car, with its own balance. Traction control is in Settings.' : 'Easy to slide. Hold the angle with the throttle.';
  $('sumcar').textContent = CARS[carIdx].name; $('sumloc').textContent = (roamOpen && place() !== 'roam' ? 'Free roam' : routeOpen && place() !== 'route' ? 'Real route' : placeName()) + ', ' + TODNAME[atm.time].toLowerCase() + (atm.pick === 'acik' ? '' : ', ' + WXNAME[atm.pick].toLowerCase());
  renderMod(); renderSettings();
}
function renderSettings() {
  $('qRow').innerHTML = segHTML([['auto', 'Auto'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High']], qPick);
  $('qwhy').textContent = qPick === 'auto' ? 'Adapts to your device, now ' + QNAME[quality].toLowerCase() : { low: 'Smoothest, no shadows', medium: 'Balanced', high: 'Best picture, most battery' }[qPick];
  $('quickRow').innerHTML = segHTML(Object.entries(QUICK).map(([k, q]) => [k, q[0]]), quick); $('quickwhy').textContent = QUICK[quick][2];
  $('steerRow').innerHTML = segHTML([['keys', 'Buttons'], ['slide', 'Slide']], steerKind);
  for (const [id, v] of [['voiceBtn', voice.on], ['fuelBtn', journey.useFuel], ['blurBtn', blurOn], ['handsBtn', handsOn], ['adsBtn', adsOn]]) $(id).setAttribute('aria-checked', v); $('adsmsg').textContent = meter.text(); $('adsZero').hidden = !meter.v.t; drawRadio();
  $('sizeRow').innerHTML = segHTML([[0.85, 'Small'], [1, 'Normal'], [1.18, 'Large']], btnSize);
  $('gearRow').innerHTML = segHTML([[0, 'Auto'], [1, 'Manual']], sim.manual ? 1 : 0);
  $('tcLine').hidden = physMode !== 'real';
  $('tcRow').innerHTML = segHTML([[0, 'Off'], [1, 'Sport'], [2, 'On']], tcLevel);
  $('tcwhy').textContent = ['You manage the throttle in bends', 'Lets the car slide a little, cuts power before it spins', 'Stops wheelspin and spins right away'][tcLevel];
  $('filmRow').innerHTML = segHTML([[1, 'Film'], [0, 'Clear']], film ? 1 : 0); $('headRow').innerHTML = segHTML([[0, 'Off'], [0.5, 'Light'], [1, 'Full']], headK);
  $('spkRow').innerHTML = segHTML([['phone', isTouch ? 'Phone speaker' : 'Small speaker'], ['big', 'Headphones']], spk);
  $('wheelRow').innerHTML = segHTML([180, 360, 540, 900].map((v) => [v, v + '°']), wheelRange);
  $('vol').value = muted ? 0 : Math.round(volume * 100);
  $('traf').value = trafNow(); $('traf').disabled = !!roomI && !net.lead; $('trafwhy').textContent = TRAF[trafNow()][0] + (roomI && !net.lead ? '. The host sets this' : ''); $('lightsBtn').setAttribute('aria-checked', lightsOn); $('fpsBtn').setAttribute('aria-checked', fpsShow); $('fps').hidden = !fpsShow;
  $('camname').textContent = CAMN[camMode];
}
function applyControls() { document.body.style.setProperty('--bs', btnSize); document.body.classList.toggle('slide', isTouch && steerKind === 'slide'); sim.steerK = isTouch ? 1 : QUICK[quick][1]; }
// the page for fingers or the page for a keyboard
function setTouch(on) { if (on === isTouch) return; isTouch = on; document.body.classList.toggle('touch', on); applyControls(); showFull(); measureHud(); if (!$('intro').hidden) renderSettings(); still = true; }
addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') setTouch(true); else if (e.pointerType === 'mouse' && matchMedia('(any-pointer: fine)').matches) setTouch(false); }, true);
// ---- the keys: click one, press another
const keyNames = () => { const t = (id) => { const k = keys.first(id); return k ? ` (${k})` : ''; }; for (const [id, n, k] of [['reset', 'Back on the road', 'reset'], ['cam', 'Camera', 'cam'], ['goto', 'Map: go anywhere', 'map']]) $(id).title = n + t(k); $('keyHelp').innerHTML = ''; for (const [id, n] of ACTIONS) { const a = document.createElement('dt'), b = document.createElement('dd'); a.textContent = keys.text(id); b.textContent = n; $('keyHelp').append(a, b); } const a = document.createElement('dt'), b = document.createElement('dd'); a.textContent = 'Esc'; b.textContent = 'Pause'; $('keyHelp').append(a, b); };
const keyMsg = (t, bad) => { $('keymsg').textContent = t; $('keymsg').classList.toggle('bad', !!bad); }, KEYHINT = 'Click a key, then press the one you want in its place.';
function renderKeys() { $('keyRows').replaceChildren(...ACTIONS.map(([id, n]) => { const r = document.createElement('div'), t = document.createElement('span'); r.className = 'krow'; t.textContent = n; r.append(t, ...[0, 1].map((i) => { const b = document.createElement('button'), c = keys.of[id][i], ask = keyAsk?.id === id && keyAsk.i === i; b.className = 'kb' + (ask ? ' ask' : c ? '' : ' none'); b.textContent = ask ? 'Press a key' : c ? keys.key(c) : i && keys.of[id].length ? 'Add' : 'None'; b.setAttribute('aria-label', `${n}, key ${i + 1}: ${c ? keys.key(c) : 'none'}. Change`); b.addEventListener('click', () => { keyAsk = ask ? null : { id, i }; keyMsg(keyAsk ? `Press the key for “${n}”. Esc leaves it as it is, Delete takes the key away.` : KEYHINT); renderKeys(); }); return b; })); return r; })); $('keysDef').disabled = !keys.own; keyNames(); }
addEventListener('keydown', (e) => {
  if (!keyAsk) return; e.preventDefault(); e.stopImmediatePropagation(); if (e.repeat) return; const { id, i } = keyAsk; if (e.code === 'Escape') { keyAsk = null; keyMsg(KEYHINT); return renderKeys(); }
  if (e.code === 'Delete' || e.code === 'Backspace') { keys.drop(id, i); keyAsk = null; keyMsg(keys.of[id].length ? KEYHINT : `“${keys.label(id)}” has no key now.`, !keys.of[id].length); return renderKeys(); }
  const r = keys.set(id, i, e.code); if (r.bad) return keyMsg('The browser needs that key for itself. Press another one.', true); keyAsk = null; held.clear(); const none = r.lost && !keys.of[r.lost].length; keyMsg(r.lost ? `${keys.key(e.code)} was “${keys.label(r.lost)}” until now${none ? ', which has no key left' : ''}.` : KEYHINT, none); renderKeys();
}, true);
addEventListener('pointerdown', (e) => { if (keyAsk && !e.target.closest?.('.kb')) { keyAsk = null; keyMsg(KEYHINT); renderKeys(); } }, true);
$('keysBtn').addEventListener('click', () => { const on = $('keyBox').hidden; $('keyBox').hidden = !on; $('keysBtn').setAttribute('aria-expanded', on); $('keysBtn').textContent = on ? 'Done' : 'Change'; keyAsk = null; if (on) { keyMsg(KEYHINT); renderKeys(); } });
$('keysDef').addEventListener('click', () => { keys.reset(); keyAsk = null; keyMsg('The usual keys are back.'); renderKeys(); }); keys.onname = () => { if ($('keyBox').hidden) keyNames(); else renderKeys(); }; keyNames();
let shots = [], shotI = 0;
async function renderAlbum() { shots = await album.all(); const el = $('shots'); if (!el) return; el.innerHTML = '<h2>Photos</h2>' + (shots.length ? '<div class="shots"></div>' : '<p class="why">Pull over, get out of the car and take a photo. It will be kept here.</p>'); const g = el.querySelector('.shots'); shots.forEach((p, i) => { const b = document.createElement('button'), m = new Image(); m.src = p.thumb; m.alt = p.place || 'Photo'; b.append(m); b.addEventListener('click', () => openShot(i)); g.append(b); }); }
let shotUrl = null;
function openShot(i) { shotI = i; const p = shots[i]; if (shotUrl) URL.revokeObjectURL(shotUrl); shotUrl = null; $('shot').hidden = !p; if (!p) return; shotUrl = URL.createObjectURL(p.blob); $('shotimg').src = shotUrl; $('shotcap').textContent = (p.place ? p.place + ' · ' : '') + new Date(p.t).toLocaleString('en-GB', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }); $('sprev').disabled = i <= 0; $('snext').disabled = i >= shots.length - 1; }
$('sclose').addEventListener('click', () => openShot(-1)); $('sprev').addEventListener('click', () => openShot(shotI - 1)); $('snext').addEventListener('click', () => openShot(shotI + 1)); $('sshare').addEventListener('click', () => shots[shotI] && sharePhoto(shots[shotI].blob));
$('sdel').addEventListener('click', async () => { const p = shots[shotI]; if (!p) return; if (!$('sdel').classList.contains('sure')) { $('sdel').classList.add('sure'); $('sdel').textContent = 'Delete it?'; setTimeout(() => { $('sdel').classList.remove('sure'); $('sdel').textContent = 'Delete'; }, 2500); return; } $('sdel').classList.remove('sure'); $('sdel').textContent = 'Delete'; await album.del(p.t); await renderAlbum(); openShot(shots.length ? Math.min(shotI, shots.length - 1) : -1); });
function showTab(t) {
  if (t === 'garage') allModels();
  for (const b of document.querySelectorAll('#tabs button')) b.setAttribute('aria-selected', b.dataset.tab === t);
  for (const p of document.querySelectorAll('#panes section')) p.hidden = p.dataset.pane !== t;
  $('panes').scrollTop = 0;
  online.show(t === 'online'); if (t === 'settings') { renderSettings(); if (!tuner.list) tuner.load(); }
  if (t === 'book') { $('book').innerHTML = '<div id="shots"></div>' + journey.book(); renderAlbum(); }
  showRouteMap();
}
// ------------------------------------------------------------ own models (mods.js): stay in this browser only
const modRecs = {};
const modsReady = modLoadAll().then(async (recs) => {
  for (const [id, rec] of Object.entries(recs)) {
    try { const { scene, animations } = await parseModel(rec.buf, renderer); modRecs[id] = rec; CUSTOM[id] = { ...rec, buf: undefined, scene, animations }; }
    catch (e) { console.warn('mod', id, e); }
  }
});
function renderMod() {
  const id = CARS[carIdx].id, cu = CUSTOM[id], c = car && car.custom;
  $('mod').innerHTML = cu
    ? [['flip', 'Swap front and back'], ['wheels', cu.gameWheels ? 'Wheels: game' : 'Wheels: model'], ...(c && c.anims ? [['anim', 'Reverse animation']] : []), ['big', 'Bigger'], ['small', 'Smaller'], ['up', 'Up'], ['down', 'Down'], ['load', 'Replace'], ['del', 'Remove']]
      .map(([k, n]) => `<button class="opt" data-m="${k}">${n}</button>`).join('')
    : `<button class="opt" data-m="load">Load your own model (.glb)</button>`;
  $('modinfo').textContent = cu
    ? `${cu.name} · ${(cu.tris / 1000).toFixed(0)}k triangles${cu.tris > 1.5e6 ? ' (heavy for a phone)' : ''} · ` + (c ? (c.anims ? `${c.anims} animations follow the headlights, ` : '') + (c.useOwn ? 'its own wheels turn and steer' : c.four ? 'using the game\'s wheels' : 'no wheels found, using the game\'s') + `, length ${c.len.toFixed(2)} m` : '')
    : 'Puts a .glb car model from your device on this chassis. The file stays in this browser.';
}
async function modUpdate(patch) {
  const id = CARS[carIdx].id;
  Object.assign(CUSTOM[id], patch);
  if (modRecs[id]) { Object.assign(modRecs[id], patch); modSave(id, modRecs[id]).catch(() => {}); }
  await setCar(carIdx, colorIdx, livery); renderGarage();
}
$('lightsBtn').addEventListener('click', () => { lampKey = !lightsOn; setLights(!lightsOn); });
$('mod').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-m]'); if (!b) return;
  const id = CARS[carIdx].id, cu = CUSTOM[id], m = b.dataset.m;
  if (m === 'load') { $('modfile').value = ''; $('modfile').click(); return; }
  if (!cu) return;
  if (m === 'flip') modUpdate({ flip: !cu.flip });
  else if (m === 'wheels') modUpdate({ gameWheels: !cu.gameWheels });
  else if (m === 'anim') modUpdate({ animRev: !cu.animRev });
  else if (m === 'big' || m === 'small') modUpdate({ scale: (cu.scale || 1) * (m === 'big' ? 1.03 : 1 / 1.03) });
  else if (m === 'up' || m === 'down') modUpdate({ lift: (cu.lift || 0) + (m === 'up' ? 0.02 : -0.02) });
  else if (m === 'del') { delete CUSTOM[id]; delete modRecs[id]; modDelete(id).catch(() => {}); await setCar(carIdx, colorIdx, livery); renderGarage(); }
});
$('modfile').addEventListener('change', async () => {
  const f = $('modfile').files[0]; if (!f) return;
  const id = CARS[carIdx].id;
  $('modinfo').textContent = 'Reading the model…';
  try {
    if (f.size > 120e6) throw new Error('the file is too large (over 120 MB)');
    const buf = await f.arrayBuffer();
    const { scene, animations, tris } = await parseModel(buf, renderer);
    const rec = { buf, name: f.name.replace(/\.(glb|gltf)$/i, ''), flip: false, gameWheels: false, scale: 1, lift: 0, tris };
    modRecs[id] = rec; CUSTOM[id] = { ...rec, buf: undefined, scene, animations };
    modSave(id, rec).catch(() => say('The model could not be saved and will last for this session only'));
    await setCar(carIdx, colorIdx, livery); renderGarage();
  } catch (e) {
    console.error(e);
    $('modinfo').textContent = 'The model did not open: ' + (e.message || e) + '. It has to be a .glb, or a .gltf with its textures inside.';
  }
});
const onSeg = (id, f) => $(id).addEventListener('click', (e) => { const b = e.target.closest('.opt'); if (b) { f(b.dataset.v, b); still = true; } });
onSeg('todRow', (v) => { setClock(v); renderGarage(); });
onSeg('wxRow', (v) => { setSky(v); renderGarage(); });
for (const id of ['radioRow', 'rlist']) $(id).addEventListener('click', (e) => { const b = e.target.closest('[data-r]'); if (!b) return; const act = b.dataset.r; if (tuner.tap(act) && id === 'rlist') radioBox(false); if (act === 'spotify' || act === 'ytm') { if (running && !paused && !net.room) pause(); } });
$('radiocc').addEventListener('change', (e) => tuner.country(e.target.value)); $('rclose').addEventListener('click', () => radioBox(false));
onSeg('physRow', (v) => { setPhys(v); renderGarage(); });
onSeg('stages', (v) => { stages[CARS[carIdx].id] = +v; store.set('sd-stages', stages); setCar(carIdx, colorIdx, livery); renderGarage(); });
onSeg('livs', (v) => { setCar(carIdx, colorIdx, v); renderGarage(); });
onSeg('cars', (_, b) => { setCar(+b.dataset.i, null); renderGarage(); });
$('swatches').addEventListener('click', (e) => { const b = e.target.closest('.sw'); if (!b) return; setCar(carIdx, b.dataset.c === 'null' ? null : +b.dataset.c); renderGarage(); });
onSeg('qRow', (v) => { qPick = v; store.set('sd-quality4', v); if (v === 'auto') store.set('fd-autoq', 'high'); quality = v === 'auto' ? 'high' : v; gov.restart(); applyQuality(); renderSettings(); });
onSeg('steerRow', (v) => { steerKind = v; store.set('sd-steer', v); applyControls(); renderSettings(); });
onSeg('quickRow', (v) => { quick = v; store.set('fd-quick', v); applyControls(); renderSettings(); });
onSeg('sizeRow', (v) => { btnSize = +v; store.set('sd-bsize', btnSize); applyControls(); renderSettings(); });
onSeg('gearRow', (v) => { setManual(v === '1'); renderSettings(); });
onSeg('tcRow', (v) => { setTC(+v); renderSettings(); });
onSeg('filmRow', (v) => { film = v === '1'; store.set('fd-film', film); document.body.classList.toggle('film', film); applyMood(Math.max(0, mood.c), Math.max(0, mood.v), true); renderSettings(); }); document.body.classList.toggle('film', film);
onSeg('headRow', (v) => { headK = +v; store.set('fd-head', headK); renderSettings(); });
onSeg('spkRow', (v) => { setSpk(v); renderSettings(); });
onSeg('wheelRow', (v) => { wheelRange = +v; store.set('sd-wheel', wheelRange); renderSettings(); });
$('vol').addEventListener('input', () => { const v = +$('vol').value / 100; muted = v === 0; if (v) { volume = v; store.set('sd-vol', v); } store.set('sd-muted', muted); tuner.level(); if (audio) audio.master.gain.setTargetAtTime(v, audio.ctx.currentTime, 0.05); });
$('traf').addEventListener('input', () => { const k = +$('traf').value; if (roomI) { if (net.lead) net.set({ traf: k }); renderSettings(); return; } trafK = k; store.set('fd-traffic', trafK); $('trafwhy').textContent = TRAF[trafK][0]; if (canyon.make) canyonTraffic(); });
$('fpsBtn').addEventListener('click', () => { fpsShow = !fpsShow; store.set('sd-fps', fpsShow); renderSettings(); });
for (const b of document.querySelectorAll('#tabs button')) b.addEventListener('click', () => showTab(b.dataset.tab));
for (const b of document.querySelectorAll('.place')) b.addEventListener('click', async () => {
  const l = b.dataset.l; if (net.room) return;
  if (l === 'roam') { roamOpen = true; routeOpen = false; renderGarage(); $('roam').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); return; }
  if (l === 'ring') { if (place() === 'ring' && !roamOpen && !routeOpen) return; roamOpen = routeOpen = false; if (place() === 'ring') return renderGarage(); await openRing(); return; }
  roamOpen = false; if (l === 'route') { routeOpen = true; renderGarage(); $('route').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); return; }
  routeOpen = false; if (l === place()) return renderGarage();
  if (l === 'canyon' && canyon.route) { const was = canyon.route.ring; canyon.setRoute(null); if (was) newTraffic(); mph = false; dropExtras(); document.body.classList.remove('routemode', 'offroute', 'roammode', 'ringmode'); offOn = false; trip.route = null; roam.world = null; roam.show(); trip.msg(''); trip.show(); if (loc === 'canyon') { applyMood(0, 0, true); return void setLoc('canyon').then(renderGarage); } }
  await setLoc(l); renderGarage();
});

const renderJobs = () => { const id = journey.j.pick || 'gez'; $('jobRow').innerHTML = segHTML(JOBS.map((q) => [q[0], q[1]]), id); $('jobwhy').textContent = JOBS.find((q) => q[0] === id)[2]; }; renderJobs(); onSeg('jobRow', (v) => { journey.j.pick = v; journey.save(); renderJobs(); });

// ---- a road between two real places
const trip = new Trip({
  busy: (t, p) => { if (t !== null) $('splash').classList.add('over'); busy(t, p); }, guest: () => !!net.room,
  go: async (r, s) => {
    if (!canyon.warmed) canyon.warm(); const was = canyon.route?.ring; canyon.setRoute(r, s ? Math.min(s, r.len - 200) : 24); if (was) newTraffic(); linkFlow(true); makeExtras(r); journey.begin(r, s, (q) => canyon.paceAt(q)); { const m = r.toMap(...r.pos(s || 0)); atm.lon = m[0]; atm.lat = m[1]; if (atm.pick === 'canli') atm.ask(true); } arrived = false; tripT = performance.now(); lastZone = null; routeOpen = true; landNow = null; landAt(r, s || 0);
    roam.world = null; roamOpen = false; roam.show(); document.body.classList.remove('roammode', 'ringmode', 'offroute'); offOn = false; document.body.classList.add('routemode'); mood.sea = r.seaAt(canyon.startS); applyMood(Math.max(mood.sea, ROUTEAIR[todMode]), 0, true); await setLoc('canyon'); renderGarage();
  },
});

// ---- free roam: a place to start from, and no route
const roam = new RoamTrip({
  busy: (t, p) => { if (t !== null) $('splash').classList.add('over'); busy(t, p); }, guest: () => !!net.room,
  go: async (w) => {
    unguide(); if (!canyon.warmed) canyon.warm(); const was = canyon.route?.ring; canyon.setRoute(w); if (was) newTraffic(); linkFlow(true); trip.route = null; dropExtras(); extras.far = new FarLand(scene, w, w.horizon.mid, w.horizon.far); setGrass(); journey.done = true; atm.lon = w.start.at[0]; atm.lat = w.start.at[1]; if (atm.pick === 'canli') atm.ask(true); arrived = true; tripT = performance.now(); lastZone = null; roamOpen = true; routeOpen = false; landNow = null; landAt(w, 0); offOn = false;
    document.body.classList.remove('offroute', 'ringmode'); document.body.classList.add('routemode', 'roammode'); mood.sea = w.seaAt(); applyMood(Math.max(mood.sea, ROUTEAIR[todMode]), 0, true); await setLoc('canyon'); renderGarage();
  },
});

// ---- the Nordschleife
const laps = new RingLap({ say: (t, c) => { if (running) say(t, c); }, voice }); let ringBusy = false;
const newTraffic = () => { canyon.setTraffic(streetCar, 0); if (canyon.make) canyonTraffic(); };      // other cars than on the road before
async function openRing(from = laps.from) {
  if (ringBusy || net.room) return; ringBusy = true; const say1 = (t, p) => { if (t !== null) $('splash').classList.add('over'); busy(t, p); }; $('ringmsg').textContent = '';
  try {
    const w = canyon.route?.ring ? canyon.route : await Ring.open(say1); if (!canyon.warmed) canyon.warm(); laps.from = from; laps.stop(); canyon.setRoute(w, STARTS[from][1]); newTraffic(); trip.route = null; roam.world = null; roam.show(); trip.msg(''); trip.show(); dropExtras(); setGrass(); journey.done = true; { const m = w.toMap(...w.pos(0)); atm.lon = m[0]; atm.lat = m[1]; if (atm.pick === 'canli') atm.ask(true); } arrived = true; tripT = 1e12; lastZone = null; roamOpen = routeOpen = false; landNow = null; landAt(w, 0); offOn = false;
    document.body.classList.remove('offroute', 'roammode'); document.body.classList.add('routemode', 'ringmode'); mood.sea = 0; applyMood(ROUTEAIR[todMode], 0, true); await setLoc('canyon'); renderGarage(); ringHills(w);
  } catch (e) { console.warn('ring', e); busy(null); roamOpen = routeOpen = false; renderGarage(); const t = e.say || 'The Nordschleife did not load. Check your connection and try again.'; $('placewhy').textContent = t; }
  ringBusy = false;
}
// the Eifel on the horizon: comes over the net, and is not missed much when it does not
async function ringHills(w) { if (!w.horizon) { try { const C = [0, 5200, 10400, 15600].map((s) => w.toMap(...w.pos(s))), [mid, far] = await Promise.all([fetchLand(C, null, { z: 9, pad: 28000, q: 4 }), fetchLand(C, null, { z: 7, pad: 66000, q: 4 })]); if (mid && far) w.horizon = { mid, far }; } catch (e) { console.warn('horizon', e.message); } } if (w.horizon && canyon.route === w && !extras.far) { extras.far = new FarLand(scene, w, w.horizon.mid, w.horizon.far); applyFog(); } }
function ringPane() { const id = CARS[carIdx].id, b = laps.all[id]; $('ringgo').innerHTML = STARTS.map(([n, , t], i) => `<button class="opt${i === laps.from ? ' sel' : ''}" data-v="${i}" aria-pressed="${i === laps.from}">${n}</button>`).join(''); $('ringbest').innerHTML = `<div><dt>Bridge to gantry</dt><dd>${b?.t ? lapTime(b.t) : '–'}</dd></div><div><dt>Full lap</dt><dd>${b?.full ? lapTime(b.full) : '–'}</dd></div><div><dt>With</dt><dd>${CARS[carIdx].name}</dd></div>`; if (canyon.route?.ring) requestAnimationFrame(() => ringMap($('rmapR'), canyon.route, STARTS[laps.from][1])); }
$('ringgo').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b && !running) openRing(+b.dataset.v); });

// ---- menu <-> play <-> pause
const relax = () => { held.clear(); slide = null; for (const b of document.querySelectorAll('.btn.on')) b.classList.remove('on'); audio?.send({ p: { thr: 0 } }); };
function openPanel(play, tab) { document.body.classList.toggle('inplay', play); paper(); $('start').textContent = play ? 'Resume' : 'Drive'; $('intro').hidden = false; $('hud').hidden = true; menuBox.w = 0; showTab(tab); showRouteMap(); }
function pause() { radioBox(false); beam(false);
  if (!running || paused) return;
  relax(); paused = !net.room;                  // with friends in the game the world keeps going, only the panel opens
  const w = net.room ? 'Menu' : 'Paused'; $('ptitle').textContent = $('ptab').textContent = w; $('gsub').textContent = net.room ? 'You leave the server' : 'Change car or place'; renderSettings(); openPanel(true, 'pause'); if (paused) audio?.ctx.suspend();
}
// ---- full screen: phones drop it when the screen goes off or another app comes up, so ask for it again on the way back
const FS = { el: () => document.fullscreenElement || document.webkitFullscreenElement, req: (document.fullscreenEnabled ?? document.webkitFullscreenEnabled) === false ? null : document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen, app: matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches || !!navigator.standalone, on: store.get('fd-full', true) !== false, want: false, seen: 0 };
async function fullScreen() {
  if (!isTouch || !FS.on || !FS.req || FS.el() || FS.busy) return; FS.busy = true; try { await FS.req.call(document.documentElement, { navigationUI: 'hide' }); FS.want = true; await screen.orientation?.lock?.('landscape'); } catch {}  FS.busy = false;
}
function showFull() { const b = $('full'); b.hidden = !isTouch || FS.app; b.querySelector('small').textContent = FS.req ? (FS.el() ? 'On, tap to leave' : 'Off, tap to turn on') : 'See how on this phone'; $('tip').hidden = !isTouch || FS.app || !!FS.req || store.get('fd-tip', false); }
// (iPhones have it only for films; a page started from the Home Screen comes without the bars of the browser)
$('tipok').addEventListener('click', () => { store.set('fd-tip', true); showFull(); });
document.addEventListener('visibilitychange', () => { FS.seen = performance.now(); });
for (const n of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(n, () => { showFull(); if (FS.el()) return; setTimeout(() => { if (!document.hidden && !FS.el() && performance.now() - FS.seen > 4000) FS.want = false; }, 1200); });   // left on purpose: leave it be
addEventListener('pointerup', () => { if (running && !paused) tuner.poke(); if (FS.want && running && !paused && !FS.el()) fullScreen(); }, true);
$('full').addEventListener('click', () => { if (!FS.req) { $('fullwhy').hidden = !$('fullwhy').hidden; return; } if (FS.el()) { FS.on = FS.want = false; (document.exitFullscreen || document.webkitExitFullscreen).call(document); } else { FS.on = true; fullScreen(); } store.set('fd-full', FS.on); });
showFull();
// ---- free roam: the map while driving. Be guided to a place, or go on from there
function openMap() {
  const w = canyon.route; if (!running || photo.on || loc !== 'canyon' || !w?.roam || roam.working) return; const was = !$('intro').hidden; radioBox(false); beam(false); relax(); if (!was) { paused = !net.room; if (paused) audio?.ctx.suspend(); }
  const me = { at: w.toMap(sim.x, sim.z), psi: sim.psi }, back = () => { if (!was) resume(); }; roam.map ??= new PickMap(); roam.map.show({
    title: 'Where to?', ok: 'Guide me there', at: me.at, zoom: 14.2, me, line: guide.coords, other: guide.goal?.at || null, shut: back,
    done: (p) => { resume(); guide.to(p, canyon.route, sim); }, stop: guide.on ? { label: 'Stop guiding', done: () => { guide.clear(); voice.stop(); resume(); } } : null,
    alt: net.room ? null : { label: 'Start from there', done: async (p) => { roam.pick = p; $('sfrom').value = p.name; if (await roam.build()) resume(); else { resume(); say($('smsg').textContent || 'That did not work. Try again.', 'bad'); } } },
  });
}
for (const id of ['goto', 'goto2', 'nav']) $(id).addEventListener('click', () => { if (id !== 'nav' || guide.on) openMap(); });
let guided = false, navI = '', navT = 0; function guideHud(r) {
  const now = performance.now(), dt = Math.min(0.5, (now - navT) / 1000); navT = now; const q = guide.update(r, sim, dt); if (!!q !== guided) { guided = !!q; document.body.classList.toggle('guided', guided); } if (!q) return; setText('navtop', q.a); setText('navname', q.b); setText('navleft', q.c); const k = q.icon + (q.left ? 'L' : ''); if (k !== navI) { navI = k; $('navturn').firstElementChild.setAttribute('d', WayTo.icon(q.icon)); $('navturn').style.transform = q.left ? 'scaleX(-1)' : ''; }
}
const unguide = () => { guide.clear(); guided = false; document.body.classList.remove('guided'); };
function resume() { fullScreen(); paused = false; $('intro').hidden = true; $('hud').hidden = false; audio?.ctx.resume(); tuner.start(); acc = 0; last = performance.now(); gov.reset(); }
function toMenu() { unguide(); if (net.room) online.leave(); getIn(true); if (auto.on) setAuto(false); voice.stop(); journey.save(); paused = false; running = false; relax(); audio?.ctx.resume(); openPanel(false, 'drive'); renderGarage(); }
let mapTold = store.get('fd-maptold', false);
async function startGame() {
  if (!car || loc === 'none') return;
  if (!running && !routeOpen && ((roamOpen && place() !== 'roam') || (place() === 'roam' && roam.other))) {      // a start is filled in, but nothing has been loaded there yet
    if (!$('sfrom').value.trim()) { showTab('drive'); roam.msg('Fill in where you want to start, or pick a place below.', true); $('roam').scrollIntoView({ block: 'nearest' }); return; }
    fullScreen(); if (!await roam.build()) return;
  } else if (!running && ((routeOpen && place() !== 'route') || (place() === 'route' && trip.other))) {      // the form is open, but the road in it has not been built yet
    if (!$('rfrom').value.trim() || !$('rto').value.trim()) { showTab('drive'); trip.msg('Fill in where you start and where you are going, or pick a road below.', true); $('route').scrollIntoView({ block: 'nearest' }); return; }
    fullScreen(); if (!await trip.build()) return;
  }
  fullScreen(); $('intro').hidden = true; $('hud').hidden = false; measureHud();
  if (running) { resume(); return; }
  document.body.classList.add('inplay');
  running = true; paused = false; acc = 0; hudCache = {}; shownT = shownB = -1; gov.reset();
  renderBoard();
  try { await startAudio(); tuner.start(); } catch (e) { say('Sound could not start'); }
  voice.mute = false; if (canyon.route && !canyon.route.roam && !canyon.route.ring && loc === 'canyon' && canyon.sAt(canyon.ni) < 300) voice.say(`${canyon.route.from.name} to ${canyon.route.to.name}. ${Math.round(canyon.route.len / 1000)} kilometres. Have a good trip.`);
  if (canyon.route?.roam && !mapTold) { mapTold = true; store.set('fd-maptold', true); say(isTouch || !keys.first('map') ? 'The pin at the top guides you anywhere' : `${keys.first('map')}: the map, to be guided anywhere`, 'gold'); }
}
$('start').addEventListener('click', startGame);
$('garage').addEventListener('click', toMenu);
$('pause').addEventListener('click', pause);
$('cam').addEventListener('click', toggleCam); $('cam2').addEventListener('click', toggleCam);
$('reset').addEventListener('click', () => resetCar(true));
// (a second finger's tap makes no click, so these answer to the finger itself)
for (const [id, fn] of [['out', getOut], ['fcar', () => getIn()], ['fcam', () => footPhoto(true)], ['fact', footDo]]) { $(id).addEventListener('touchend', (e) => { e.preventDefault(); fn(); }, { passive: false }); $(id).addEventListener('click', fn); }
{ // left thumb: a stick that appears where it is put down; right thumb: look round
  const el = $('fpad'), J = $('joy'), K = J.firstElementChild; let id = null, x0 = 0, y0 = 0; const L = new Map(), R = 46;
  el.addEventListener('pointerdown', (e) => { e.preventDefault(); el.setPointerCapture?.(e.pointerId); if (id === null && e.pointerType !== 'mouse' && e.clientX < innerWidth * 0.45) { id = e.pointerId; x0 = e.clientX; y0 = e.clientY; J.style.left = x0 + 'px'; J.style.top = y0 + 'px'; J.classList.add('on'); } else { L.set(e.pointerId, [e.clientX, e.clientY]); walk.look.add(e.pointerId); } });
  el.addEventListener('pointermove', (e) => { if (e.pointerId === id) { let dx = e.clientX - x0, dy = e.clientY - y0; const d = Math.hypot(dx, dy); if (d > R) { dx *= R / d; dy *= R / d; } K.style.transform = `translate(${dx}px,${dy}px)`; walk.jx = dx / R; walk.jy = -dy / R; return; } const p = L.get(e.pointerId); if (!p) return; walk.drag(e.clientX - p[0], e.clientY - p[1]); L.set(e.pointerId, [e.clientX, e.clientY]); });
  for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(n, (e) => { if (e.pointerId === id) { id = null; walk.jx = walk.jy = 0; K.style.transform = ''; J.classList.remove('on'); J.style.left = J.style.top = ''; } L.delete(e.pointerId); walk.look.delete(e.pointerId); });
}
// the buttons one seldom needs lie behind three dots and go back there by themselves
let moreT = 0; const more = (on) => { $('tools').classList.toggle('open', on); $('moreb').setAttribute('aria-expanded', on); clearTimeout(moreT); if (on) moreT = setTimeout(() => more(false), 6000); }; $('moreb').addEventListener('click', () => more(!$('tools').classList.contains('open'))); for (const k of ['auto', 'radio', 'reset']) $(k).addEventListener('click', () => more(false));
$('auto').addEventListener('click', () => setAuto(!auto.on)); $('radio').addEventListener('click', () => radioBox($('rbox').hidden)); $('photo2').addEventListener('click', () => setPhoto(true)); $('sos').addEventListener('click', () => journey.help());
for (const [id, f] of [['voiceBtn', () => { voice.on = !voice.on; store.set('fd-voice', voice.on); if (!voice.on) voice.stop(); }], ['fuelBtn', () => { journey.useFuel = !journey.useFuel; store.set('fd-fuel', journey.useFuel); journey.empty = false; }], ['blurBtn', () => { blurOn = !blurOn; store.set('fd-blur', blurOn); }], ['handsBtn', () => { handsOn = !handsOn; store.set('fd-hands', handsOn); }], ['adsBtn', () => { adsOn = !adsOn; store.set('fd-adson', adsOn); showAds(adsOn); }], ['adsZero', () => { meter.reset(); store.set(ADKEY, meter.v); }]]) $(id).addEventListener('click', () => { f(); renderSettings(); });
$('neon').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; const v = b.dataset.v; if (v && !journey.buyNeon(v)) { $('neonwhy').textContent = `This costs ${fmt(NEONTL)} cr and you have ${fmt(journey.j.money)} cr. You earn more by driving.`; return; } neon = v; store.set('fd-neon', v); $('neonwhy').textContent = ''; renderGarage(); });
$('reset2').addEventListener('click', () => { resetCar(true); resume(); });
$('restart').addEventListener('click', async () => { if (canyon.route?.roam && loc === 'canyon') { const w = canyon.route; roam.pick = w.start; $('sfrom').value = w.start.name; if (net.room) return online.again(w.start); if (await roam.build()) resume(); return; } if (canyon.route) { canyon.startS = 24; arrived = false; } resetCar(); resume(); });
applyControls();

// ------------------------------------------------------------ online
let mySlip = 0, myBrake = false, myPc = 0, boardT = 0, remoteObs = [], formOn = '';
let nick = clean(store.get('sd-nick', ''), 16), spare = store.get('fd-spare', 0); if (!spare) store.set('fd-spare', spare = 10 + Math.floor(Math.random() * 90));
const myNick = () => nick || 'Driver ' + spare; $('nick').placeholder = myNick();
const testRelays = new URLSearchParams(location.search).get('relay');
const net = new Net(testRelays ? [testRelays] : null), crew = new Crew(net);
const iam = () => net.who({ n: myNick(), c: carIdx, k: colorIdx, l: livery, s: stageOf() });
// the traffic and the lights here run together with those of the others, once this is the world of the room
// (fresh: a world that has just been loaded, in which somebody else may be driving already)
function linkFlow(fresh) { const F = canyon.flow || canyon.row; crew.flow = null; if (!F || !net.room) return; if (F === canyon.row) F.join(crew, fresh); else { F.link = crew; F.hold = F.fresh ? 2 : 0; F.made = Math.floor(Math.random() * 200); } crew.flow = F; if (canyon.route.city) canyon.route.city.signals.sync = () => (net.room ? net.clock : null); }
const linked = () => !!crew.flow && (canyon.flow || canyon.row) === crew.flow;
// how high the road is under somebody else, near the height he says he is at
function levelAt(X, Z, y, P) { const rt = canyon.route; if (!rt) return y; const x = X - rt.ox, z = Z - rt.oz; if (Math.hypot(x - sim.x, z - sim.z) > 700) return y; if (!rt.roam) { const L = canyon.row?.loc(x, z, P); if (L && Math.abs(L.d) < 15) { const h = canyon.yAt(L.s); if (Math.abs(h - y) < 2.5) return h; } const s = rt.city?.street(x, z, y, 1); return s && Math.abs(s.y - y) < 2.5 ? s.y : y; } const s = rt.city.street(x, z, y, 1); if (s && Math.abs(s.y - y) < 2.5) return s.y; const h = canyon.height(x, z); return Math.abs(h - y) < 2.5 ? h : y; }
const meNow = () => { const rt = canyon.route, o = rt || { ox: 0, oz: 0 }; return { X: sim.x + o.ox, Z: sim.z + o.oz, y: carY, psi: sim.psi, vx: sim.vx, vz: sim.vz, w: sim.r || 0, delta: sim.delta || 0, slip: mySlip, brake: myBrake, lights: lightsOn, beam: high, away: !running || !linked() || online.busy, pc: myPc, score: total, tp: tiltP, tr: tiltR }; };
// what the host has set comes into force; null: out of the room, and back to one's own
function applyRoom(I, lead) {
  document.body.classList.toggle('inroom', !!I); if (!I) { if (!roomI) return; roomI = null; atm.guest = false; atm.sync = null; crew.flow = null; for (const F of [canyon.flow, canyon.row]) if (F?.link) F.part(); const w = store.get('fd-weather', 'acik'), t = store.get('fd-time', todMode); if (w !== atm.pick) setSky(WXNAME[w] ? w : 'acik'); if (t !== atm.time) setClock(TODNAME[t] ? t : 'dusk'); canyonTraffic(); syncRemotes(); renderBoard(); renderGarage(); return; }
  const was = roomI; roomI = { ...I }; atm.guest = !lead; if (lead) atm.sync = null; if (was ? was.wx !== I.wx : I.wx !== atm.pick) setSky(WXNAME[I.wx] ? I.wx : 'acik'); if (was ? was.tod !== I.tod : I.tod !== atm.time) setClock(TODNAME[I.tod] ? I.tod : 'day'); if (!was || was.traf !== I.traf) canyonTraffic(); renderSettings();
}
net.on('beat', (m) => { if (!net.lead) return; m.h = Math.round(atm.hour * 1e4) / 1e4; if (atm.pick === 'canli' || atm.pick === 'degisken') { const g = atm.goal; m.g = [g.cloud, g.gloom, g.rain, g.snow, g.fog, g.storm].map((v) => Math.round((v || 0) * 100) / 100); m.w = g.ad; } });
net.on('host', (d) => { if (net.lead) return; if (Number.isFinite(d.h)) atm.sync = { h: ((d.h % 24) + 24) % 24, at: performance.now() }; if (Array.isArray(d.g) && d.g.length === 6 && d.g.every(Number.isFinite) && (roomI?.wx === 'canli' || roomI?.wx === 'degisken')) { const [cloud, gloom, rain, snow, fog, storm] = d.g.map((v) => Math.max(0, Math.min(1, v))); atm.goal = { cloud, gloom, rain, snow, fog, storm, ad: clean(d.w, 24) }; } });
net.on('players', () => syncRemotes());

const remotes = new Map(), PCOL = ['#ff9f1c', '#3ec1ff', '#ff5ea8', '#7ee081', '#c79bff', '#ffd84d', '#ff7b54', '#5eead4'];   // peer -> the car of another player, as it is drawn here
function nameTag() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 80; const g = c.getContext('2d'), t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, depthTest: false, fog: false })); sp.renderOrder = 30; sp.material.userData.fx = true; sp.userData.noTod = true;
  sp.write = (a, b, col) => { const k = a + '|' + b; if (k === sp.k) return; sp.k = k; g.clearRect(0, 0, 256, 80); g.font = '800 30px Overpass, Arial, sans-serif'; const w0 = g.measureText(a).width; g.font = '700 24px Overpass, Arial, sans-serif'; const w1 = b ? g.measureText(b).width + 14 : 0, w = Math.min(250, w0 + w1 + 44), x = (256 - w) / 2; g.fillStyle = 'rgba(16,38,58,.8)'; g.beginPath(); g.roundRect(x, 6, w, 46, 10); g.fill(); g.beginPath(); g.moveTo(118, 52); g.lineTo(138, 52); g.lineTo(128, 66); g.fill(); g.fillStyle = col; g.beginPath(); g.arc(x + 19, 29, 7, 0, 7); g.fill(); g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillStyle = '#fff'; g.font = '800 30px Overpass, Arial, sans-serif'; g.fillText(a, x + 33, 31, w - w1 - 40); if (b) { g.fillStyle = '#c9d6e0'; g.font = '700 24px Overpass, Arial, sans-serif'; g.textAlign = 'right'; g.fillText(b, x + w - 10, 31); } t.needsUpdate = true; };
  return sp;
}
function disposeRemote(r) { scene.remove(r.car.root, r.tag); disposeOwn(r.car.root); r.tag.material.map.dispose(); r.tag.material.dispose(); }
function syncRemotes() {
  for (const [peer, r] of remotes) if (!net.players.has(peer)) { disposeRemote(r); remotes.delete(peer); }
  for (const [peer, P] of net.players) {
    if (!P.known) continue; const d = CARS[P.car] || CARS[0], col = P.col === null || !COLORS[P.col] ? null : P.col, key = [d.id, col, P.liv].join('|'); let r = remotes.get(peer); if (r && r.key === key) continue;
    if (!carModelReady(d.id) && !roadModelReady(d.id)) { loadRoadModel(d.id).catch(() => loadCarModel(d.id)).then(syncRemotes, () => {}); continue; } if (r) disposeRemote(r);
    const c = buildCar(d, col === null ? d.color : COLORS[col], env, P.liv, true); mergeCar(c); setGloss(c.paint, quality === 'high'); todMaterials(c.root, true);
    // no real lights on other players' cars: every extra light costs every pixel of the scene
    c.spot.parent.remove(c.spot, c.spot.target); c.flash.parent.remove(c.flash); c.root.traverse((o) => { if (o.isMesh) o.castShadow = quality !== 'low' && (!c.caster || o === c.caster); });
    const tag = nameTag(), used = new Set([...remotes].filter(([k]) => k !== peer).map(([, q]) => q.col)); c.root.visible = tag.visible = false; scene.add(c.root, tag);
    remotes.set(peer, { car: c, key, tag, col: r?.col || PCOL.find((q) => !used.has(q)) || PCOL[0], flames: c.tips.map((p) => new Flame(c.body, p)), pc: P.pc ?? 0, fw: 0, rw: 0, acc: [0, 0], x: 0, y: 0, z: 0, psi: 0, tp: 0, body: { m: d.phys?.m || 1300, x: 0, z: 0, vx: 0, vz: 0 } });
  }
}
function updateRemotes(dt) {
  remoteObs.length = 0; const rt = canyon.route, M = canyon.mates = []; if (!net.room || !remotes.size) return; const see = viewRange() * 1.35, here = linked() && !online.busy;
  for (const [peer, r] of remotes) {
    const P = net.players.get(peer), c = r.car, on = here && !!P?.on; if (!on) { c.root.visible = r.tag.visible = r.lit = false; continue; } const s = P.s, x = r.x = P.X - rt.ox, z = r.z = P.Z - rt.oz, y = r.y = P.y, psi = r.psi = P.psi, d = Math.hypot(x - camera.position.x, z - camera.position.z); M.push({ x, z, col: r.col });
    // his name, over the car, or where he is behind the haze
    r.tag.visible = running && !photo.on && d < 6000; if (r.tag.visible) { const k = Math.min(1, 420 / Math.max(1, d)), e = Math.min(d, 420), v = 2.7 + 0.1 * e; r.tag.position.set(camera.position.x + (x - camera.position.x) * k, camera.position.y + (y + 1.75 - camera.position.y) * k + 0.31 * v * 0.5 + 0.1, camera.position.z + (z - camera.position.z) * k); r.tag.scale.set(v, v * 80 / 256, 1); r.tag.write(P.nick, P.d > 90 ? far(P.d) : '', r.col); }
    c.root.visible = r.lit = d < see; r.tp += (s.tp - r.tp) * Math.min(1, dt * 10); r.lights = s.lights; r.beam = s.beam; r.brake = s.brake; if (!r.lit) continue;
    c.root.position.set(x, y, z); c.root.rotation.set(r.tp, psi, s.tr, 'YXZ'); const vx = s.vx, vz = s.vz, slip = s.slip, fwd = vx * Math.sin(psi) + vz * Math.cos(psi); r.fw += (fwd / 0.31 + (c.frontZ ? slip * 30 : 0)) * dt; r.rw += (fwd / 0.31 + slip * 30) * dt; for (const w of c.wheels) { if (w.front) w.pivot.rotation.y = s.delta; w.spin.rotation.x = w.front ? r.fw : r.rw; }
    c.tailMat.color.setRGB(1, 0.06, 0.04).multiplyScalar(s.brake ? 5 : 1.6); c.brakeMat?.color.setRGB(1, 0.06, 0.04).multiplyScalar(s.brake ? 5 : 0.02); c.headMat?.color.setRGB(1, 0.95, 0.85).multiplyScalar(s.beam ? 7 : s.lights ? 4 : 0.25); c.pop?.(dt, s.beam || (s.lights && atm.dark > 0.42)); c.root.updateMatrixWorld();
    if (P.pc !== r.pc) { r.pc = P.pc; for (const f of r.flames) f.fire(0.8); } for (const f of r.flames) f.update(dt);
    if (slip > 0.12 && d < 260) for (let i = 0; i < 2; i++) { tmpV.set(i ? -c.track : c.track, 0.1, c.rearZ).applyMatrix4(c.root.matrixWorld); r.acc[i] = Math.min(4, r.acc[i] + (quality === 'high' ? 65 : 38) * slip * dt); while (r.acc[i] >= 1) { r.acc[i] -= 1; const q = () => Math.random() - 0.5; smoke.emit(tmpV.x + q() * 0.4, y + 0.25 + Math.random() * 0.2, tmpV.z + q() * 0.4, vx * 0.22 + q() * 2.4, 0.5 + Math.random() * 1.1, vz * 0.22 + q() * 2.4, 0.7 + Math.random() * 0.5, 2.2 + Math.random() * 1.8, 2.4 + Math.random() * 1.4, 0.1 + slip * 0.16, 0); } }
    // (each of us works out his own half of a bump)
    if (d < 60 && Math.abs(y - carY) < 2.5) { const sn = Math.sin(psi), cs = Math.cos(psi), b = r.body; b.x = x; b.z = z; b.vx = vx; b.vz = vz; for (const off of [1.25, 0, -1.25]) remoteObs.push({ x: x + sn * off, z: z + cs * off, r: 0.95, off, name: P.nick, body: b }); }
  }
}
// who is there and how far off (their names are their own text: textContent only)
function renderBoard() {
  const e = $('board'), on = !!net.room?.ready && linked(); e.hidden = !on; if (!on) return; const rows = [{ n: myNick(), sc: total, me: true, col: '#fff' }]; for (const [id, P] of net.players) if (P.known) rows.push({ n: P.nick, sc: P.pts || 0, d: P.on ? far(P.d) : '…', col: remotes.get(id)?.col || '#fff', away: !P.on }); rows.sort((a, b) => b.sc - a.sc);
  while (e.children.length > rows.length) e.lastChild.remove(); while (e.children.length < rows.length) { const d = document.createElement('div'); d.append(document.createElement('i'), document.createElement('span'), document.createElement('small'), document.createElement('b')); e.append(d); }
  rows.forEach((r, i) => { const d = e.children[i], [a, b, c, f] = d.children; d.className = 'brow' + (r.me ? ' me' : '') + (r.away ? ' away' : ''); a.style.background = r.col; b.textContent = r.n; c.textContent = r.d || ''; f.textContent = fmt(r.sc); });
}
// behind somebody in his lane, where there is room
function putBy(P) {
  const rt = canyon.route, p = P && crew.where(P); if (!p) return resetCar(); const x = p[0] - rt.ox, z = p[1] - rt.oz, h = p[2], all = [...net.players.values()].map((q) => crew.where(q)).filter(Boolean).map((q) => [q[0] - rt.ox, q[1] - rt.oz]); let b = null;
  for (const e of [15, 23, 31, 40, 52, 66]) { const q = rt.roam ? rt.stand(x - Math.sin(h) * e, z - Math.cos(h) * e, h, 45) : canyon.standBy(x, z, h, e); if (q && (!rt.roam || Math.abs(q[3] - P.s.y) < 6) && all.every((a) => Math.hypot(a[0] - q[0], a[1] - q[1]) > 7)) { b = q; break; } } b ||= rt.roam ? rt.stand(x, z, h) : canyon.standBy(x, z, h, 90); if (b) resetCar(false, b); else resetCar();
}
const trafName = (k) => (TRAF[k] ? (k === 0 || k === TRAF.length - 1 ? TRAF[k][0].split(':')[0] : TRAF[k][0] + ' traffic') : ''), rowNow = {};
const online = new Online(net, crew, {
  say, roam, trip, segHTML, seg: onSeg, app: FS.app, world: () => canyon.route, running: () => running, kind: () => (place() === 'route' || (!running && routeOpen) ? 'route' : 'roam'), needPlace: (k) => place() !== k || (!running && (k === 'roam' ? roam : trip).other), nick: myNick, setNick: (v) => { nick = clean(v, 16); store.set('sd-nick', nick); iam(); }, start: startGame, put: putBy, room: applyRoom, traf: trafName,
  wait: (t, p) => { $('splash').classList.add('over'); busy(t, p); }, mine: () => { iam(); return { traf: trafNow(), tod: atm.time, wx: atm.pick }; }, open: () => { if (running) pause(); if ($('intro').hidden) openPanel(running, 'online'); else showTab('online'); },
  near: (P) => { const rt = canyon.route, p = crew.where(P); if (!rt || !p) return false; if (!rt.roam) return linked(); const d = Math.hypot(p[0] - rt.ox - sim.x, p[1] - rt.oz - sim.z); return d < 120 || d < rt.clear - 80; }, names: (I) => [TODNAME[I.tod] || 'Day', WXNAME[I.wx] || 'Clear', trafName(I.traf)],
  // the form for a place to start from is the one of free roam: it moves over here while this page is up
  form: (k) => { if (document.body.classList.contains('inplay')) k = ''; if (k === formOn) return; if (formOn) document.querySelector('[data-pane=drive] .sec').append($('roam'), $('route')); formOn = k; if (k) { $('owhere').append($(k)); $(k).hidden = false; } renderGarage(); },
  worldRows: () => { const I = net.room.info; for (const [id, rows, v] of [['otod', Object.entries(TODNAME), I.tod], ['owx', Object.entries(WXNAME), I.wx], ['otraf', TRAF.map((q, i) => [String(i), q[0].split(':')[0]]), String(I.traf)]]) if (rowNow[id] !== v) { rowNow[id] = v; $(id).innerHTML = segHTML(rows, v); } },
}); crew.link = linkFlow;
onSeg('otod', (v) => net.set({ tod: v })); onSeg('owx', (v) => net.set({ wx: v })); onSeg('otraf', (v) => net.set({ traf: +v }));

renderGarage();
setManual(store.get('sd-manual', false));
applyQuality();
setSky(WXNAME[store.get('fd-weather', 'acik')] ? store.get('fd-weather', 'acik') : 'acik'); setClock(TODNAME[store.get('fd-time', todMode)] ? store.get('fd-time', todMode) : 'dusk');
camera.position.set(-30, 6, -80);
requestAnimationFrame(frame);
busy('Loading the car…', 0.15);
// canyon: mostly cars, with a lorry, bus, box truck, dolmuş and van in every dozen
// how much of it: the slider in the settings
function canyonTraffic() { const q = quality === 'low' ? 0 : quality === 'medium' ? 1 : 2, k = TRAF[trafNow()][1]; canyon.setTraffic(streetCar, Math.round([16, 24, 32][q] * Math.min(k, 2.2) * (canyon.route?.ring ? 0.36 : 1)), k, [44, 70, 95][q], [12, 20, 30][q]); }
modsReady.then(() => setCar(carIdx, colorIdx)).then(async () => {
  if (!car) { busy('The car did not load. Reload the page and try again.'); return; }
  await setLoc('canyon');
  renderGarage(); openPanel(false, 'drive'); online.invited();
  canyonTraffic();          // the traffic has its own small models; the other garage cars load when the garage is opened
});
window.__game = { guide, keys, openMap, glass, peek, spots, head, roam, mapLoad, dirt, fx, meter, trip, walk, getOut, getIn, footPhoto, footDo, album, atm, extras, journey, auto, photo, cine, lamps, voice, setClock, setSky, setAuto, setPhoto, tuner, radioBox, warmCabin, get cockpit() { return cockpit; }, cam: (m) => { camMode = m; cine.t = 0; if (cockpit) cockpit.active = m === 2; }, get comp() { return composer; }, gov, get loc() { return loc; }, get running() { return running; }, reset: resetCar, net, crew, online, remotes, get remoteObs() { return remoteObs; }, putBy, pause, resume, showTab, toMenu, renderer, scene, setCar, setLoc, get car() { return car; }, audioMode: () => audio && audio.mode + ' ' + audio.ctx.state, renderOnly: () => render(), camera, sim, inp, held, freeze: (f) => { frozen = f; }, tick: (sec) => { for (let i = 0; i < Math.round(sec * 30); i++) update(1 / 30); render(); }, upd: (n = 1) => { for (let i = 0; i < n; i++) update(1 / 30); }, setQuality: (q) => { quality = qPick = q; gov.stop = true; applyQuality(); }, start: () => $('start').click(), setTod, setPhys, get canyon() { return typeof canyon !== 'undefined' ? canyon : null; } };
