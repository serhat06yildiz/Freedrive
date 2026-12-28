import * as THREE from 'three';
import { loadModel } from './glb.js';
import { fitCustom } from './mods.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SHADOW_ONLY } from './look.js';
import { RF, RF_PARS, RF_GLSL, DIRT } from './real.js';
// player-supplied models (mods.js), keyed by car id: { scene, flip, gameWheels, scale, lift, name }
export const CUSTOM = {};

// ------------------------------------------------------------------ car definitions
// body stations: [z, halfWidth, bottomY, belt height, topY]  (rear -> front); glass: windscreen base/top, roof rear end,
// rear-glass base, roof height, cabin half width. The shapes themselves come from the model files (car3/cars.py).
export const CARS = [
  {
    id: 'sahin', name: 'Havoc RS', engine: '2.5 straight-six, turbo', hp: 330, kg: 1250, color: 0xc8121c,
    plate: '34 RS 25',
    body: { stations: [[-2.145, 0.8, 0.3, 0.86, 0.905], [-1.27, 0.82, 0.21, 0.875, 0.935], [0, 0.822, 0.19, 0.9, 0.93], [1.18, 0.815, 0.2, 0.85, 0.9], [2.085, 0.795, 0.26, 0.78, 0.81]] },
    glass: { ws0: 0.94, ws1: 0.30, rf1: -0.94, rb: -1.39, roof: 1.385, gw: 0.77 },
    accent: '#f2f2f2',
    wheels: { f: 1.18, r: -1.27, R: 0.31, track: 0.713, tw: 0.725, w: 0.215, rimColor: 0xc9a050 },
    exhaust: [[-0.475, 0.255, -2.2]],
    phys: { lim: { type: 'fuel', hyst: 250, Ie: 0.21, vd: 2.5, soft: 0, ncyl: 6 }, m: 1250, a: 1.12, b: 1.37, Iz: 1880, mu: 1.04, R: 0.31, gears: [3.3, 2.15, 1.55, 1.18, 0.95], final: 3.9, rpmIdle: 950, rpmLimit: 7600, maxSteer: 0.63, hcg: 0.54, ch: { rollF: 0.57, wF: 205, wR: 215, saF: 0.15, saR: 0.165, w: 9.5, lsdR: 0.4, pre: 80, coast: 0.6 },
      torque: [[1000, 200], [2000, 260], [3000, 340], [4500, 425], [5500, 436], [6500, 400], [7600, 350]], turbo: { spool: 3000, tau: 0.35, base: 0.62 } },
    sound: { wg: { fire: [0, 480, 240, 600, 120, 360], bank: [0, 0, 0, 1, 1, 1], cyc: 720, runner: [0.62, 0.66, 0.6, 0.64, 0.67, 0.61], rr: 0.45, coll: 0.35, pipe: [2.6, 0.35], helm: [110, 1.4], helmMix: 0.35, mufLP: 1800, hiss: 0.08, intake: [260, 2.5], intakeAmt: 0.06, mech: 0.05, knock: 0.04, width: 22, gain: 1, vol: 4.6 }, fireDiv: 20, ncyc: 3, ncyl: 6, harm: [1, 0.7, 0.55, 0.38, 0.3, 0.22, 0.16, 0.12], sub: [0.45, 0.3], pulse: 0.55, ptau: 0.22, f1: 170, q1: 3, f2: 900, q2: 2.5,
      rasp: 3.0, drive: 1.5, lp: [1800, 4200], turbo: 1.0, whistle: [2300, 0.3], bov: 1.0, flutter: 0.6, intake: 0, lope: 0, cylVar: 0.06, gain: 1.0, popRate: 1.0 },
  },
  {
    metal: 0.45, id: 'kuzgun', name: 'Raven GT', engine: '3.0 straight-six, twin-turbo', hp: 420, kg: 1510, color: 0x1d4fa8,
    plate: '34 GT 2030',
    body: { stations: [[-2.265, 0.76, 0.28, 0.86, 0.945], [-1.22, 0.875, 0.155, 0.875, 0.94], [0, 0.845, 0.145, 0.87, 0.92], [1.33, 0.875, 0.145, 0.81, 0.845], [2.265, 0.71, 0.175, 0.51, 0.555]] },
    glass: { ws0: 1.02, ws1: 0.12, rf1: -0.80, rb: -1.95, roof: 1.265, gw: 0.75 },
    accent: '#f2c200',
    wheels: { f: 1.33, r: -1.22, R: 0.335, track: 0.755, tw: 0.775, w: 0.262, rimColor: 0xd9dde2 },
    exhaust: [[-0.375, 0.305, -2.25], [0.375, 0.305, -2.25]],
    phys: { lim: { type: 'fuel', hyst: 200, Ie: 0.23, vd: 3.0, soft: 0, ncyl: 6 }, m: 1510, a: 1.2, b: 1.35, Iz: 2400, mu: 1.12, R: 0.335, gears: [3.83, 2.36, 1.69, 1.31, 1.0, 0.79], final: 3.27, rpmIdle: 800, rpmLimit: 7000, maxSteer: 0.62, hcg: 0.49, ch: { rollF: 0.54, wF: 235, wR: 255, saF: 0.128, saR: 0.133, w: 11.5, lsdR: 0.45, pre: 20, coast: 0.6 },
      torque: [[1000, 230], [2000, 300], [3000, 400], [4000, 560], [5000, 585], [6000, 545], [7000, 470]], turbo: { spool: 3600, tau: 0.6, base: 0.5 } },
    sound: { wg: { fire: [0, 480, 240, 600, 120, 360], bank: [0, 0, 0, 1, 1, 1], cyc: 720, runner: [0.7, 0.72, 0.69, 0.71, 0.73, 0.7], rr: 0.42, coll: 0.42, pipe: [3.0, 0.3], helm: [95, 1.3], helmMix: 0.38, mufLP: 1600, hiss: 0.07, intake: [240, 2.5], intakeAmt: 0.05, mech: 0.04, knock: 0.035, width: 23, gain: 1, vol: 4.6 }, fireDiv: 20, ncyc: 3, ncyl: 6, harm: [1, 0.62, 0.42, 0.3, 0.2, 0.15, 0.1, 0.07], sub: [0.22, 0.14], pulse: 0.5, ptau: 0.2, f1: 130, q1: 3.5, f2: 720, q2: 2.2,
      rasp: 1.9, drive: 1.3, lp: [1300, 3000], turbo: 1.7, whistle: [1850, 0.24], bov: 1.35, flutter: 0.85, intake: 0.15, lope: 0, cylVar: 0.025, gain: 1.15, popRate: 0.7 },
  },
  {
    id: 'ruzgar', name: 'Buzzsaw R2', engine: '1.3 twin-rotor Wankel, twin-turbo', hp: 300, kg: 1290, color: 0xe8b510,
    plate: '34 BZ 213',
    body: { stations: [[-2.135, 0.72, 0.28, 0.775, 0.845], [-1.23, 0.845, 0.155, 0.795, 0.86], [0, 0.81, 0.14, 0.79, 0.835], [1.2, 0.853, 0.14, 0.75, 0.76], [2.135, 0.655, 0.17, 0.42, 0.465]] },
    glass: { ws0: 0.80, ws1: 0.0, rf1: -0.66, rb: -1.70, roof: 1.172, gw: 0.72 },
    accent: '#e3242b',
    wheels: { f: 1.2, r: -1.23, R: 0.32, track: 0.732, tw: 0.745, w: 0.242, rimColor: 0xb8bcc2 },
    exhaust: [[0, 0.3, -2.14]],
    phys: { lim: { type: 'fuel', hyst: 300, Ie: 0.15, vd: 2.6, soft: 0, ncyl: 2 }, m: 1290, a: 1.24, b: 1.19, Iz: 1760, mu: 1.12, R: 0.32, gears: [3.48, 2.02, 1.39, 1.0, 0.72], final: 4.1, rpmIdle: 1000, rpmLimit: 8500, maxSteer: 0.63, hcg: 0.45, ch: { rollF: 0.51, wF: 225, wR: 225, saF: 0.118, saR: 0.123, w: 13, lsdR: 0.45, pre: 20, coast: 1 },
      torque: [[1000, 150], [2500, 220], [4000, 300], [5000, 330], [6500, 325], [8000, 295], [8500, 275]], turbo: { spool: 3200, tau: 0.4, base: 0.6 } },
    sound: { wg: { fire: [0, 180], bank: [0, 0], cyc: 360, runner: [0.3, 0.33], rr: 0.5, coll: 0.2, pipe: [2.4, 0.4], helm: [140, 1.2], helmMix: 0.25, mufLP: 2200, hiss: 0.15, intake: [420, 2], intakeAmt: 0.05, mech: 0.015, knock: 0.02, width: 46, lope: 0.3, gain: 1, vol: 2.7 }, fireDiv: 30, ncyc: 2, ncyl: 2, harm: [1, 0.85, 0.75, 0.62, 0.55, 0.48, 0.42, 0.36], sub: [0.08, 0.0], pulse: 0.95, ptau: 0.42, f1: 260, q1: 2.5, f2: 1500, q2: 2.0,
      rasp: 4.0, drive: 2.2, lp: [2500, 5600], turbo: 1.0, whistle: [2600, 0.27], bov: 1.0, flutter: 0.25, intake: 0, lope: 0.6, cylVar: 0.1, gain: 0.85, popRate: 1.5 },
  },
  {
    metal: 0.55, id: 'kartal', name: 'Outlaw GTS', engine: '3.2 straight-six, naturally aspirated', hp: 321, kg: 1460, color: 0x2b3a33,
    plate: '34 GTS 32',
    body: { stations: [[-2.215, 0.79, 0.27, 0.875, 0.93], [-1.34, 0.842, 0.175, 0.905, 0.98], [0, 0.84, 0.155, 0.925, 0.955], [1.37, 0.836, 0.155, 0.82, 0.885], [2.215, 0.785, 0.18, 0.69, 0.72]] },
    glass: { ws0: 1.08, ws1: 0.22, rf1: -0.88, rb: -1.54, roof: 1.367, gw: 0.76 },
    accent: '#4aa8ff',
    wheels: { f: 1.37, r: -1.34, R: 0.32, track: 0.728, tw: 0.735, w: 0.238, rimColor: 0xc4c7cc }, caliper: 0x34373c,
    exhaust: [[0.5, 0.262, -2.25], [0.4, 0.262, -2.25]],
    phys: { lim: { type: 'fuel', hyst: 150, Ie: 0.2, vd: 3.0, soft: 150, ncyl: 6 }, m: 1460, a: 1.36, b: 1.34, Iz: 2600, mu: 1.08, R: 0.32, gears: [4.2, 2.49, 1.66, 1.24, 1.0], final: 3.15, rpmIdle: 850, rpmLimit: 7400, maxSteer: 0.62, hcg: 0.49, ch: { rollF: 0.52, wF: 225, wR: 245, saF: 0.13, saR: 0.138, w: 11.5, lsdR: 0.25, pre: 70, coast: 0.6 },
      torque: [[1000, 230], [2500, 290], [3250, 330], [4500, 355], [5500, 350], [6500, 335], [7400, 305]], turbo: null },
    sound: { wg: { fire: [0, 480, 240, 600, 120, 360], bank: [0, 0, 0, 1, 1, 1], cyc: 720, runner: [0.76, 0.78, 0.75, 0.77, 0.79, 0.76], rr: 0.4, coll: 0.38, pipe: [2.8, 0.32], helm: [120, 1.5], helmMix: 0.3, mufLP: 2000, hiss: 0.09, intake: [300, 3], intakeAmt: 0.16, mech: 0.05, knock: 0.03, width: 20, gain: 1, vol: 2.7 }, fireDiv: 20, ncyc: 3, ncyl: 6, harm: [1, 0.55, 0.6, 0.35, 0.45, 0.28, 0.32, 0.16], sub: [0.28, 0.18], pulse: 0.5, ptau: 0.18, f1: 210, q1: 3, f2: 1150, q2: 2.8,
      rasp: 2.4, drive: 1.65, lp: [2100, 5800], turbo: 0, whistle: [2000, 0], bov: 0, flutter: 0, intake: 0.9, lope: 0, cylVar: 0.03, gain: 1.05, popRate: 0.45 },
  },
  {
    id: 'atmaca', name: 'Jolt Type K', engine: '2.0 four-cylinder, naturally aspirated, two-stage cams', hp: 215, kg: 1190, color: 0xe9e9e6,
    plate: '34 K 2020', fwd: true,
    body: { stations: [[-1.84, 0.785, 0.27, 0.93, 1.0], [-1.27, 0.845, 0.185, 0.93, 1.0], [0, 0.844, 0.16, 0.94, 0.985], [1.3, 0.836, 0.158, 0.8, 0.92], [2.135, 0.75, 0.185, 0.62, 0.665]] },
    glass: { ws0: 1.26, ws1: 0.17, rf1: -1.46, rb: -1.76, roof: 1.415, gw: 0.765 },
    accent: '#d4202a',
    wheels: { f: 1.3, r: -1.27, R: 0.31, track: 0.738, tw: 0.74, w: 0.22, rimColor: 0xd8d8d8 },
    exhaust: [[-0.42, 0.285, -1.88]],
    // front-drive: 61% of the weight on the nose, six close ratios, revs to 8600 with the cam change at 5500
    phys: { lim: { type: 'fuel', hyst: 200, Ie: 0.12, vd: 2.0, soft: 0, ncyl: 4 }, m: 1190, a: 0.99, b: 1.58, Iz: 1840, mu: 1.0, R: 0.31, gears: [3.27, 2.13, 1.52, 1.15, 0.92, 0.74], final: 4.76, rpmIdle: 900, rpmLimit: 8600, maxSteer: 0.6, hcg: 0.52, ch: { rollF: 0.3, wF: 205, wR: 205, saF: 0.13, saR: 0.165, w: 12, lsdF: 0.05, pre: 25, coast: 0.6 }, fwd: true,
      torque: [[1000, 128], [3000, 162], [4800, 170], [5400, 167], [5600, 196], [7000, 207], [8000, 200], [8600, 187]], turbo: null },
    sound: { wg: { fire: [0, 540, 180, 360], bank: [0, 1, 1, 0], cyc: 720, runner: [0.45, 0.48, 0.48, 0.45], rr: 0.46, coll: 0.5, pipe: [2.2, 0.34], helm: [150, 1.4], helmMix: 0.14, mufLP: 3000, hiss: 0.17, intake: [520, 3], intakeAmt: 0.12, vtecAmt: 0.12, mech: 0.06, knock: 0.03, width: 16, gain: 1, vol: 1.7 }, fireDiv: 30, ncyc: 2, ncyl: 4, harm: [1, 0.78, 0.5, 0.46, 0.34, 0.28, 0.2, 0.14], sub: [0.1, 0.05], pulse: 0.6, ptau: 0.16, f1: 320, q1: 2.6, f2: 1600, q2: 2.4,
      rasp: 2.8, drive: 2.05, lp: [2600, 6200], turbo: 0, whistle: [2000, 0], bov: 0, flutter: 0, intake: 0.45, lope: 0, cylVar: 0.03, gain: 1.0, popRate: 0.3,
      vtec: 5500, vtecIntake: 1.8, vtecHowl: 0.4, vtecDrive: 0.45, limHardMin: 1 },
  },
  {
    metal: 0.6, id: 'poyraz', name: 'Hailstorm R4', engine: '2.0 flat-four, turbo', hp: 280, kg: 1390, color: 0x7d868f,
    plate: '34 HST 44', awd: true, lampDark: true,
    body: { stations: [[-2.285, 0.80, 0.27, 0.90, 0.93], [-1.27, 0.85, 0.185, 0.915, 1.0], [0, 0.846, 0.165, 0.93, 0.98], [1.27, 0.842, 0.165, 0.84, 0.92], [2.175, 0.79, 0.17, 0.66, 0.69]] },
    glass: { ws0: 1.02, ws1: 0.16, rf1: -0.92, rb: -1.66, roof: 1.44, gw: 0.76 }, accent: '#d4202a',
    wheels: { f: 1.27, r: -1.27, R: 0.322, track: 0.746, tw: 0.765, w: 0.232, rimColor: 0xe9e7e0 },
    exhaust: [[0.47, 0.262, -2.30]],
    phys: { lim: { type: 'fuel', hyst: 200, Ie: 0.15, vd: 2.3, soft: 0, ncyl: 4 }, m: 1390, a: 1.07, b: 1.47, Iz: 2140, mu: 1.11, R: 0.322, gears: [3.17, 1.88, 1.30, 0.97, 0.74], final: 4.44, rpmIdle: 850, rpmLimit: 7800, maxSteer: 0.6, hcg: 0.49, ch: { rollF: 0.53, wF: 225, wR: 225, saF: 0.128, saR: 0.134, w: 12, split: 0.65, lsdF: 0.3, lsdR: 0.4, pre: 40, coast: 0.6 }, awd: true,
      torque: [[1000, 150], [2000, 215], [3000, 330], [3800, 373], [5000, 365], [6400, 312], [7200, 270], [7800, 235]], turbo: { spool: 3100, tau: 0.42, base: 0.5 } },
    // flat four, firing order 1-3-2-4. The headers are unequal: one bank breathes through long pipes that cross under the
    // engine, the other through short ones, so the four pulses of a cycle arrive bunched and at different strength.
    // That puts energy at the half orders below the firing note: the boxer rumble.
    sound: { wg: { fire: [0, 360, 180, 540], bank: [0, 1, 0, 1], cyc: 720, runner: [1.42, 0.46, 1.12, 0.58], amp: [1.12, 0.62, 0.92, 0.74], skew: [16, -10, 10, -4], rr: 0.34, coll: 0.55, pipe: [2.9, 0.38], helm: [92, 1.5], helmMix: 0.36, mufLP: 1500, hiss: 0.07, intake: [230, 2.4], intakeAmt: 0.07, mech: 0.06, knock: 0.06, width: 27, gain: 1, vol: 4.0 }, fireDiv: 30, ncyc: 2, ncyl: 4, harm: [1, 0.7, 0.5, 0.36, 0.26, 0.18, 0.12, 0.08], sub: [0.4, 0.35], pulse: 0.6, ptau: 0.3, f1: 140, q1: 3, f2: 620, q2: 2.2,
      rasp: 1.9, drive: 1.55, lp: [1500, 3600], turbo: 1.25, whistle: [2150, 0.3], bov: 1.2, flutter: 0.75, intake: 0.1, lope: 0.12, cylVar: 0.06, gain: 1.0, popRate: 1.15 },
  },
];
export const STAGES = [['Stock', 'factory'], ['Stage 1', 'Remap and exhaust'], ['Stage 2', 'Intercooler, downpipe and more boost'], ['Stage 3', 'Big turbo and fuel system']];
// returns tuned copies of phys + sound for a stage (0..3)
export function tune(def, stage) {
  const na = !def.phys.turbo;
  const tq = na ? [1, 1.1, 1.22, 1.75][stage] : [1, 1.2, 1.45, 1.85][stage];
  const P = JSON.parse(JSON.stringify(def.phys)), S = JSON.parse(JSON.stringify(def.sound));
  P.torque = P.torque.map(([r, t]) => [r, t * tq]);
  P.rpmLimit += [0, 0, 200, 400][stage];
  P.torque.push([P.rpmLimit, P.torque[P.torque.length - 1][1] * 0.95]);
  P.mu += 0.03 * stage; P.m -= 20 * stage;
  P.tw = def.wheels.tw || def.wheels.track; 
  // stage 2+: standalone ECU with an ignition-cut limiter (tight hysteresis, unburnt fuel lights off in the exhaust)
  if (stage >= 2) Object.assign(P.lim, { type: 'spark', hyst: stage === 2 ? 100 : 60, soft: 0 });
  if (stage === 3) P.lim.Ie *= 0.8;          // lightened flywheel
  if (na && stage === 3) { P.turbo = { spool: 3800, tau: 0.55, base: 0.55 }; P.torque = P.torque.map(([r, t]) => [r, t]); }
  if (P.turbo && stage >= 2) { P.turbo.spool += 300 * (stage - 1); P.turbo.tau *= 1 + 0.3 * (stage - 1); if (stage === 3) P.turbo.base *= 0.85; }
  if (na && stage === 3) Object.assign(S, { turbo: 1.6, whistle: [1650, 0.21], bov: 1.4, flutter: 0.8 });
  else S.turbo *= [1, 1.3, 1.7, 2.4][stage];
  if (stage === 3) S.whistle = [S.whistle[0] * 0.82, S.whistle[1] * 0.85];
  S.bov *= [1, 1.2, 1.4, 1.7][stage];
  S.flutter = Math.min(1, S.flutter + 0.1 * stage);
  S.drive += 0.15 * stage; S.lp = [S.lp[0] + 150 * stage, S.lp[1] + 600 * stage];
  // stock = factory muffler, soft-cut limiter, recirculating BOV, rare muffled pops; stage 3 = straight pipe, hard cut, dog box
  S.rasp *= [0.72, 0.95, 1.12, 1.3][stage]; S.gain *= [0.86, 0.96, 1.03, 1.08][stage];
  S.lp = [S.lp[0] * [0.82, 0.95, 1, 1][stage], S.lp[1] * [0.72, 0.9, 1.02, 1.1][stage]];
  S.popRate *= [0.22, 0.6, 1.2, 2.0][stage];
  S.popGain = [0.45, 0.7, 0.9, 1.0][stage]; S.crack = [0.2, 0.5, 0.8, 1.0][stage];
  S.limPop = [0.02, 0.08, 0.22, 0.42][stage]; S.limHard = [0.35, 0.6, 0.85, 1.0][stage];
  S.limSpark = stage >= 2; S.bovType = stage >= 2 ? 1 : 0; S.whine = [0.12, 0.15, 0.3, 1.0][stage];
  S.flame = [0.25, 0.55, 0.85, 1.0][stage]; S.upPop = [0, 0.08, 0.35, 0.75][stage];
  S.lag = [1, 1, 1.25, 1.7][stage];
  if (def.sound.limHardMin) S.limHard = Math.max(S.limHard, def.sound.limHardMin);
  const hp = Math.round(def.hp * tq * (P.rpmLimit / def.phys.rpmLimit) ** 0.3);
  return { phys: P, sound: S, hp };
}
export const LIVERIES = [['plain', 'Plain'], ['stripes', 'Stripes'], ['drift', 'Drift'], ['twotone', 'Two-tone']];
export const COLORS = [0xc8121c, 0x1d4fa8, 0xe8b510, 0x2b3a33, 0xe9e9e6, 0x111114, 0xd8611a, 0x6f2da8];

// ------------------------------------------------------------------ helpers
function plateTex(txt) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 56;
  const g = c.getContext('2d');
  g.fillStyle = '#f4f4f0'; g.fillRect(0, 0, 256, 56);
  g.fillStyle = '#1f3fa0'; g.fillRect(0, 0, 30, 56);
  g.fillStyle = '#fff'; g.font = 'bold 16px sans-serif'; g.fillText('TR', 3, 44);
  g.fillStyle = '#111'; g.font = `bold ${txt.length > 8 ? 30 : 36}px sans-serif`; g.fillText(txt, 38, 42);
  g.strokeStyle = '#111'; g.lineWidth = 3; g.strokeRect(1, 1, 254, 54);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// ------------------------------------------------------------------ paint / livery textures
const hex = (c) => '#' + c.toString(16).padStart(6, '0');
// ------------------------------------------------------------------ models (built by car3/build.py)
const MODELS = {};
export function loadCarModel(id) {
  if (!MODELS[id]) {
    const p = loadModel(new URL(`../models/${id}.json`, import.meta.url).href);
    MODELS[id] = p.then((scene) => { MODELS[id].scene = scene; return scene; }, (e) => { delete MODELS[id]; throw e; });
  }
  return MODELS[id];
}
// the version for the road: a quarter of the triangles, same materials, plus the mesh that throws the shadow
const ROAD = {};
export function loadRoadModel(id) {
  if (!ROAD[id]) {
    const p = loadModel(new URL(`../models/${id}_mid.json`, import.meta.url).href);
    ROAD[id] = p.then((scene) => { ROAD[id].scene = scene; return scene; }, (e) => { delete ROAD[id]; throw e; });
  }
  return ROAD[id];
}
export const roadModelReady = (id) => !!(ROAD[id] && ROAD[id].scene);
function shadowGeo(def) {
  const S = ROAD[def.id] && ROAD[def.id].scene && ROAD[def.id].scene.userData; if (!S || !S.shadow) return null;
  if (S.caster) return S.caster;
  const L = [S.shadow.toNonIndexed()], W = def.wheels;
  for (const z of [W.f, W.r]) for (const s of [1, -1]) { const g = new THREE.CylinderGeometry(W.R, W.R, W.w, 14).rotateZ(Math.PI / 2).translate(s * W.track, W.R, z).toNonIndexed(); g.deleteAttribute('uv'); g.deleteAttribute('normal'); L.push(g); }
  return (S.caster = mergeGeometries(L));
}
export const carModelReady = (id) => !!(MODELS[id] && MODELS[id].scene);

// Panel gaps (doors, bonnet, boot, fuel flap) come with the model as outlines in metres. They are drawn once into a small
// one-channel texture: side view, top view, nose and tail, 2.5 mm per pixel. Being a texture they stay clean at any distance.
const LW = 1920, LH = 1440, LMM = 0.0025, LINETEX = {};
function lineTexture(id, lines) {
  if (LINETEX[id]) return LINETEX[id];
  const c = document.createElement('canvas'); c.width = LW; c.height = LH; const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#000'; g.fillRect(0, 0, LW, LH); g.strokeStyle = '#fff'; g.lineJoin = 'round'; g.lineCap = 'round'; g.lineWidth = 2;
  const put = (list, X, Y) => {
    for (const l of list || []) {
      g.beginPath();
      if (l.ring) { const [z, y, a, b] = l.ring; g.ellipse(X(z, y), Y(z, y), a / LMM, b / LMM, 0, 0, 7); g.stroke(); continue; }
      const p = l.map(([a, b]) => [X(a, b), Y(a, b)]);
      g.moveTo(p[0][0], p[0][1]);       // corners are rounded a little, as pressed panels are
      for (let k = 1; k < p.length - 1; k++) { const L = Math.hypot(p[k][0] - p[k - 1][0], p[k][1] - p[k - 1][1]), M = Math.hypot(p[k + 1][0] - p[k][0], p[k + 1][1] - p[k][1]); g.arcTo(p[k][0], p[k][1], p[k + 1][0], p[k + 1][1], Math.min(16, L * 0.45, M * 0.45)); }
      g.lineTo(p[p.length - 1][0], p[p.length - 1][1]); g.stroke();
    }
  };
  put(lines.side, (z) => (z + 2.4) / LMM, (z, y) => y / LMM);
  put(lines.top, (x, z) => (z + 2.4) / LMM, (x) => 600 + Math.abs(x) / LMM);
  put(lines.front, (x) => Math.abs(x) / LMM, (x, y) => 1000 + y / LMM);
  put(lines.rear, (x) => 480 + Math.abs(x) / LMM, (x, y) => 1000 + y / LMM);
  const d = g.getImageData(0, 0, LW, LH).data, r = new Uint8Array(LW * LH); for (let k = 0; k < r.length; k++) r[k] = d[k * 4];
  const t = new THREE.DataTexture(r, LW, LH, THREE.RedFormat); t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 8; t.unpackAlignment = 1; t.needsUpdate = true;
  return (LINETEX[id] = t);
}
// the occlusion baked into the vertices darkens the reflections too, so gaps, arches and sills do not shine
// a sun glint on lacquer or glass is thousands of times brighter than the paint; one such pixel is enough to make the
// glow pass draw a white blob. The camera would clip it long before that, so the material does.
const CLIP_GLSL = `outgoingLight = min(outgoingLight, vec3(1.35));\n#include <opaque_fragment>`;
const AO_GLSL = `#include <aomap_fragment>
  { float ao_ = smoothstep(0.05, 0.85, vColor.r); reflectedLight.indirectSpecular *= ao_;
  #ifdef USE_CLEARCOAT
    clearcoatSpecularIndirect *= ao_;
  #endif
  }`;
function withAO(m) {
  m.vertexColors = true;
  m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <aomap_fragment>', AO_GLSL).replace('#include <opaque_fragment>', CLIP_GLSL); };
  m.customProgramCacheKey = () => 'carao'; return m;
}
// parts outside, near the road: the same with dust on them
function dusty(m, k, D) {
  const prev = m.onBeforeCompile; m.onBeforeCompile = (sh) => { prev(sh); Object.assign(sh.uniforms, D, { uDk: { value: k } }); sh.fragmentShader = 'uniform vec4 uDirt; uniform float uDk;\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n  float dm = uDirt.w * uDk; diffuseColor.rgb = mix(diffuseColor.rgb, uDirt.rgb * .5 * vColor.r, dm);').replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = mix(roughnessFactor, .9, dm);').replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n  metalnessFactor *= 1. - dm;'); };
  m.customProgramCacheKey = () => 'cardust'; return m;
}
// paint: liveries are drawn in the car's own space, so they follow any body shape
const PAINT_GLSL = `
  vec3 pp = vOP; float dm = 0.; vec3 nn = normalize(vON);
  float side = smoothstep(0.5, 0.75, abs(nn.x));
  float top = smoothstep(0.3, 0.6, nn.y);
  float u = clamp((pp.z - uLen.x) / (uLen.y - uLen.x), 0.0, 1.0);
  vec3 col = diffuseColor.rgb;
  if (uLiv == 1) {                                   // twin racing stripes over the top surfaces
    float ax = abs(pp.x);
    float s = smoothstep(0.073, 0.077, ax) * (1.0 - smoothstep(0.168, 0.172, ax)) + smoothstep(0.193, 0.197, ax) * (1.0 - smoothstep(0.208, 0.212, ax));
    col = mix(col, uAcc, s * (1.0 - side));
  } else if (uLiv == 2) {                            // drift: rising side sweep with slashes
    float edge = 0.3 + 0.32 * (1.0 - u);
    float band = step(pp.y, edge) * step(0.26, pp.y);
    float slash = step(0.42, fract(pp.z * 1.6 - pp.y * 2.4));
    col = mix(col, uAcc, side * band * mix(1.0, slash, step(0.55, u)));
    col = mix(col, uAcc, top * step(0.88, u) * step(abs(pp.x), 0.25));
  } else if (uLiv == 3) {                            // two-tone: darker lower body below the beltline
    float low = 1.0 - smoothstep(uBelt - 0.135, uBelt - 0.13, pp.y);
    col = mix(col, uAcc, low);
  }
  vec3 an = abs(nn); vec2 luv = an.x > max(an.y, an.z) ? vec2(pp.z + 2.4, pp.y) : an.y > an.z ? vec2(pp.z + 2.4, 1.5 + abs(pp.x)) : vec2(abs(pp.x) + (nn.z > 0.0 ? 0.0 : 1.2), 2.5 + pp.y);
  luv /= vec2(${(LW * LMM).toFixed(4)}, ${(LH * LMM).toFixed(4)});
  float gap = texture2D(uLines, luv).r * step(0.15, nn.y + 0.75);
  diffuseColor.rgb = col * (1.0 - 0.9 * clamp(gap * 1.25, 0.0, 1.0));
  if (uDirt.w > .01) {      // dust: thickest low down, behind the wheels and on the tail, a thin veil on what faces up
    float d1 = texture2D(nT, luv * vec2(.9, 1.3)).a, d2 = texture2D(nT, luv * vec2(7., 5.) + .3).b, low = smoothstep(1.05, .16, pp.y + (d1 - .5) * .5), wh = exp(-pow((pp.z - uWh.x + .62) * 2.1, 2.)) + exp(-pow((pp.z - uWh.y + .62) * 2.1, 2.));
    dm = clamp(low * (.62 + .5 * wh * side) + (1. - smoothstep(.02, .3, u)) * (1. - top) * .5 + top * .3 * d1, 0., 1.) * smoothstep(0., 1., uDirt.w * 1.25) * (.5 + .9 * d2); dm = min(dm, .9); diffuseColor.rgb = mix(diffuseColor.rgb, uDirt.rgb * .62, dm); }
`;
// lacquer is never quite flat: a fine ripple as on orange peel, and scratches from washing that dull it in patches
const COAT_GLSL = `#include <clearcoat_normal_fragment_maps>
  #ifdef USE_CLEARCOAT
  { float cf = wxQ.w * smoothstep(11., 4., length(vViewPosition)); if (cf > .01) { vec2 cq = vOP.xy * vec2(1., .8) + vOP.z * vec2(.7, 1.); vec2 op = texture2D(nT, cq * 3.1).rg - .5; clearcoatNormal = normalize(clearcoatNormal + (viewMatrix * vec4(op.x, op.y * .6, op.x - op.y, 0.)).xyz * .013 * cf); } }
  #endif`;
const LACQUER_GLSL = `#include <lights_physical_fragment>
  #ifdef USE_CLEARCOAT
  { float sw = wxQ.w * smoothstep(.42, .72, texture2D(nT, vOP.zy * vec2(.31, .43) + vOP.x * .23).a); material.clearcoatF0 = vec3(.058); material.clearcoat *= 1. - dm * .92; material.clearcoatRoughness = min(1., material.clearcoatRoughness + sw * .07 + dm * .5); }
  #endif`;
function paintMaterial(def, color, livery, env, lines, D) {
  const m = new THREE.MeshPhysicalMaterial({ color, clearcoat: 1, clearcoatRoughness: 0.05, envMap: env, envMapIntensity: 1.0, vertexColors: true });
  // solid colours: a matt pigment under clear lacquer; metallic ones: flakes that catch the light at an angle
  const mt = color === def.color ? def.metal || 0 : 0.2; m.metalness = mt; m.roughness = 0.62 - 0.35 * mt; m.specularIntensity = 0.25 + 0.75 * mt;
  { const h = {}; m.color.getHSL(h); m.color.setHSL(h.h, Math.min(1, h.s * 1.06), h.l * (h.s > 0.25 ? 0.80 : h.l > 0.7 ? 0.73 : 0.94)); }        // the filmic curve lifts and bleaches strong colours: start deeper
  const st = def.body.stations, zR = st[0][0], zF = st[st.length - 1][0], belt = st[st.length >> 1][3];
  const liv = Math.max(0, LIVERIES.findIndex((l) => l[0] === livery));
  // second tone for two-tone: accent if it contrasts, otherwise charcoal
  const accent = liv === 3 ? new THREE.Color(0x1b1d21) : new THREE.Color(def.accent);
  const U = { uAcc: { value: accent }, uLiv: { value: liv }, uBelt: { value: belt }, uLen: { value: new THREE.Vector2(zR, zF) }, uLines: { value: lineTexture(def.id, lines || {}) }, uWh: { value: new THREE.Vector2(def.wheels.f, def.wheels.r) }, ...D, ...RF };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = 'varying vec3 vOP; varying vec3 vON;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vOP = OBJ_POS; vON = normal;'.replace('OBJ_POS', '(uPosM * vec4(position, 1.0)).xyz')).replace('#include <common>', '#include <common>\nuniform mat4 uPosM;');
    sh.uniforms.uPosM = m.userData.posM;
    sh.fragmentShader = 'uniform vec3 uAcc; uniform int uLiv; uniform float uBelt; uniform vec2 uLen, uWh; uniform vec4 uDirt; uniform sampler2D uLines;\nvarying vec3 vOP; varying vec3 vON;\n' + RF_PARS +
      sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n' + PAINT_GLSL).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = mix(roughnessFactor, .92, dm);').replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n  metalnessFactor *= 1. - dm;')
        .replace('#include <clearcoat_normal_fragment_maps>', COAT_GLSL).replace('#include <lights_physical_fragment>', LACQUER_GLSL).replace('#include <lights_fragment_maps>', RF_GLSL).replace('#include <aomap_fragment>', AO_GLSL).replace('#include <opaque_fragment>', CLIP_GLSL);
  };
  m.userData.posM = { value: new THREE.Matrix4() };       // quantized models carry their scale in the node: back to metres
  m.customProgramCacheKey = () => 'carpaint';
  return m;
}

// Lacquer is a second reflecting layer over the paint and costs about as much again per pixel. Below the high quality level
// the paint does with one layer, polished enough to look the same from the driver's distance.
export function setGloss(paint, full) {
  const u = paint.userData; u.rough ??= paint.roughness; u.spec ??= paint.specularIntensity;
  paint.clearcoat = full ? 1 : 0; paint.roughness = full ? u.rough : 0.16 + 0.1 * paint.metalness; paint.specularIntensity = full ? u.spec : 1;
}
// the wheel as it was modelled, for the picture of it spinning (real.js)
export const carWheel = (id) => { const m = MODELS[id] || ROAD[id]; return m && m.scene ? m.scene.getObjectByName('wheel') : null; };
// roadOnly: just the lighter model (other players' cars)
export function buildCar(def, color, env, livery = 'plain', roadOnly = false) {
  const road = ROAD[def.id] && ROAD[def.id].scene, fine = MODELS[def.id] && MODELS[def.id].scene, model = roadOnly ? road || fine : fine || road;
  if (!model) throw new Error('car model not loaded: ' + def.id);
  let root = new THREE.Group();
  let body = new THREE.Group(); root.add(body);
  const Wd = def.wheels;
  const st = def.body.stations, zF = st[st.length - 1][0];
  const D = roadOnly ? { uDirt: { value: new THREE.Vector4() } } : DIRT;      // other players' cars are always clean
  const paint = paintMaterial(def, color, livery, env, model.userData.lines, D);
  const headMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.95, 0.85).multiplyScalar(4) });
  const tailMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.06, 0.04).multiplyScalar(1.6) });
  const plateMap = plateTex(def.plate); plateMap.flipY = false;
  const S = (o) => new THREE.MeshStandardMaterial({ envMap: env, ...o });
  const A = (o) => withAO(S(o)), PH = (o) => { const m = new THREE.MeshPhysicalMaterial({ envMap: env, ...o }); m.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, RF); sh.fragmentShader = RF_PARS + sh.fragmentShader.replace('#include <lights_fragment_maps>', RF_GLSL).replace('#include <opaque_fragment>', CLIP_GLSL); }; m.customProgramCacheKey = () => 'carclip'; return m; };
  const M = {
    paint, head: headMat, tail: tailMat,
    glass: PH({ color: 0x07090b, metalness: 0, roughness: 0.02, transparent: true, opacity: 0.62, envMapIntensity: 1.25, depthWrite: false }),
    lens: PH({ color: 0xffffff, roughness: 0.02, transparent: true, opacity: 0.12, envMapIntensity: 1.3, depthWrite: false }),
    tailglass: PH({ color: 0x8a0a0c, roughness: 0.05, transparent: true, opacity: 0.6, envMapIntensity: 1.1, emissive: 0x2a0202, depthWrite: false }),
    trim: dusty(A({ color: 0x101113, roughness: 0.52, metalness: 0.1, envMapIntensity: 0.7 }), .5, D),
    gloss: A({ color: 0x08090a, roughness: 0.12, metalness: 0.1 }),
    interior: A({ color: 0x1d1e22, roughness: 0.85, envMapIntensity: 0.35 }),
    seat: A({ color: 0x26272d, roughness: 0.92, envMapIntensity: 0.3 }),
    chrome: A({ color: 0xe4e6ea, metalness: 1, roughness: 0.09 }),
    mirror: S({ color: 0xaebbc6, metalness: 1, roughness: 0.02 }),
    rubber: dusty(A({ color: 0x141416, roughness: 0.86, envMapIntensity: 0.4 }), .62, D),
    rim: dusty(A({ color: Wd.rimColor, metalness: 0.9, roughness: 0.27 }), .5, D),
    disc: dusty(A({ color: 0x8a8c90, metalness: 0.95, roughness: 0.36 }), .25, D),
    caliper: dusty(A({ color: new THREE.Color(def.caliper ?? def.accent), roughness: 0.38, metalness: 0.1 }), .45, D),
    cav: A({ color: 0x08080a, roughness: 0.95, envMapIntensity: 0.15 }),
    cavl: A({ color: def.lampDark ? 0x24262a : 0xa9adb3, metalness: 0.85, roughness: 0.3 }),
    amber: PH({ color: 0xd8690a, roughness: 0.12, emissive: 0x5a2400 }),
    drl: new THREE.MeshBasicMaterial({ color: new THREE.Color(1.15, 1.2, 1.3) }),
    plate: S({ map: plateMap, roughness: 0.5, envMapIntensity: 0.2 }),
    under: dusty(A({ color: 0x08080a, roughness: 0.95, envMapIntensity: 0.15 }), .6, D),
    accent: A({ color: new THREE.Color(def.accent), roughness: 0.35 }),
  };
  // on the road the parts of a wheel share two materials instead of six: fewer draw calls, no visible difference
  const FEW = { cav: 'rubber', trim: 'rubber', disc: 'rim', chrome: 'rim' };
  const remap = (obj, few) => {
    obj.traverse((o) => {
      if (!o.isMesh) return;
      let n = (o.material && o.material.name || '').replace(/\.\d+$/, ''); if (few && FEW[n]) n = FEW[n];
      o.material = M[n] || M.trim;
      if (n === 'glass' || n === 'lens' || n === 'tailglass') o.renderOrder = n === 'glass' ? 2 : 3;
      o.castShadow = false; o.receiveShadow = false;
      if (n === 'paint') { o.updateMatrix(); let q = o; const m4 = new THREE.Matrix4(); while (q && q !== obj.parent) { q.updateMatrix(); m4.premultiply(q.matrix); q = q.parent; } paint.userData.posM.value.copy(m4); }
    });
    return obj;
  };
  const wheelSrc = model.getObjectByName('wheel');
  // [model, the groups that hold it]: the detailed one for the garage, the lighter one for the road
  const sets = [[model, []]]; if (road && model !== road) sets.push([road, []]);
  const slot = (parent, k) => { const g = new THREE.Group(); parent.add(g); sets[k][1].push(g); return g; };
  const cu = CUSTOM[def.id];
  let wheels = [], custom = null;
  if (cu) {
    custom = fitCustom(cu, def, env, () => { const g = new THREE.Group(); g.add(remap(wheelSrc.clone())); return g; }, tailMat, headMat);
    root = custom.root; body = custom.body; wheels = custom.wheels;
  } else sets.forEach(([m], k) => slot(body, k).add(remap(m.getObjectByName('body').clone())));
  if (!cu) for (const [z, front] of [[Wd.f, true], [Wd.r, false]]) for (const sx of [1, -1]) {
    const pivot = new THREE.Group(); pivot.position.set(sx * Wd.track, Wd.R, z); root.add(pivot);
    const spin = new THREE.Group(); pivot.add(spin);
    sets.forEach(([m], k) => {
      const w = slot(spin, k), c = slot(pivot, k);
      w.add(remap(m.getObjectByName('wheel').clone(), m === road)); c.add(remap(m.getObjectByName('caliper').clone()));
      if (sx < 0) { w.scale.x = -1; c.scale.x = -1; }      // wheels are modelled facing +x (the car's left)
    });
    wheels.push({ pivot, spin, front });
  }
  let caster = null;
  if (!cu) { const g = shadowGeo(def); if (g) { caster = new THREE.Mesh(g, SHADOW_ONLY); caster.castShadow = true; body.add(caster); } }
  const detail = (fine) => { if (sets.length > 1) sets.forEach(([, gs], k) => { for (const g of gs) g.visible = (k === 0) === fine; }); };
  detail(false);
  const tips = def.exhaust.map(([x, y, z]) => new THREE.Vector3(x, y, z - 0.06));
  const spot = new THREE.SpotLight(0xffe8c0, 130, 70, 0.55, 0.5, 1.6);
  spot.position.set(0, 0.6, zF + 0.2); spot.target.position.set(0, 0, zF + 12);   // in front of the nose, so it never lights the cabin
  body.add(spot, spot.target);
  const flash = new THREE.PointLight(0xff7a28, 0, 14, 1.8);
  flash.position.copy(tips[0]).add(new THREE.Vector3(0, 0.1, -0.5));
  root.add(flash);
  root.traverse((o) => { for (const m of [].concat(o.material || [])) if (m) { m.userData.noTod = true; m.userData.car = true; } });   // cars keep their own lamps
  return { root, body, wheels, tailMat, headMat, spot, flash, tips, paint, rearZ: def.fwd ? Wd.f : Wd.r, frontZ: def.awd ? Wd.f : 0, track: Wd.track, axF: Wd.f, axR: Wd.r, tyre: Wd.w || 0.24, custom, mats: M, caster, detail, slots: sets.flatMap((q) => q[1]) };
}
