import * as THREE from 'three';
import { loadModel, loadGlb } from './glb.js';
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
    // R34 GT-R: 1540 kg, 55/45, wheelbase 2.665 m; the 2.6 twin-turbo really gave some 330 hp; Getrag's six gears with 3.545 behind them;
    // four-wheel drive that pulls with the rear wheels alone until they slip
    metal: 0.3, id: 'sahin', glb: true, cabin: true, name: 'Midnight R34', engine: '2.6 straight-six, twin-turbo', hp: 330, kg: 1540, color: 0x123f9c,
    plate: '34 GTR 34', awd: true,
    body: { stations: [[-2.35, 0.808, 0.29, 0.91, 0.99], [-1.322, 0.883, 0.2, 0.91, 1.0], [0, 0.878, 0.2, 0.902, 0.95], [1.322, 0.878, 0.2, 0.84, 0.92], [2.25, 0.768, 0.22, 0.7, 0.76]] },
    glass: { ws0: 0.894, ws1: 0.236, rf1: -0.979, rb: -1.621, roof: 1.335, gw: 0.735 },
    accent: '#f2f2f2',
    wheels: { f: 1.322, r: -1.322, R: 0.3265, track: 0.7435, tw: 0.7435, w: 0.245, rimColor: 0x6d7076 },
    exhaust: [[0.49, 0.27, -2.3]],
    phys: { lim: { type: 'fuel', hyst: 250, Ie: 0.21, vd: 2.6, soft: 0, ncyl: 6 }, m: 1540, a: 1.2, b: 1.465, Iz: 2550, mu: 1.1, R: 0.326, gears: [3.827, 2.36, 1.685, 1.312, 1.0, 0.793], final: 3.545, rpmIdle: 950, rpmLimit: 8000, maxSteer: 0.62, hcg: 0.49, dr: { a: 1.27, b: 1.395, Iz: 2250, mu: 0, maxSteer: 0.62 }, ch: { rollF: 0.53, wF: 245, wR: 245, saF: 0.126, saR: 0.132, w: 11.8, split: 0.86, lsdF: 0.05, lsdR: 0.5, pre: 45, coast: 0.6 }, awd: true,
      torque: [[1000, 190], [2000, 262], [3000, 340], [4000, 388], [4400, 398], [5600, 390], [6800, 348], [7600, 300], [8000, 268]], turbo: { spool: 3300, tau: 0.38, base: 0.58 } },
    sound: { eng: { fire: [0, 480, 240, 600, 120, 360], bank: [0, 0, 0, 1, 1, 1], disp: 2.6, cr: 8.5, heat: 15, boost: 0.85, cam: { ex: [134, 376], in: [344, 586], ae: 5.6, ai: 6.8 }, run: [0.3, 0.24, 0.28, 0.27, 0.23, 0.31], runD: 42, coll: [0.18, 0.21], collD: 52, turbine: 9.5, turbLP: 0.42,
      pipe: [[1.8, 80, 0.68, 0.03], [0.5, 120, 0.38, 0.15], [1.3, 76, 0.68, 0.03], [0.55, 134, 0.36, 0.18], [0.35, 76, 0.8, 0.01]], irun: [0.36, 0.35, 0.34, 0.34, 0.35, 0.36], irunD: 45, plen: 4.4, throttle: 70, tract: [2.3, 68], mix: { ex: 21, in: 0.5, bl: 0.5, tick: 0.4, bright: 1.02, body: [152, 1.0, 4], air: [300, 1.2, 4] } },
      drive: 1.5, turbo: 1.15, whistle: [2200, 0.3], bov: 1.1, flutter: 0.8, gain: 1.0, popRate: 0.9 },
  },
  {
    metal: 0.45, id: 'kuzgun', glb: true, cabin: true, name: 'Raven GT', engine: '3.0 straight-six, twin-turbo', hp: 420, kg: 1510, color: 0xa80c14,
    plate: '34 GT 2030',
    body: { stations: [[-2.26, 0.749, 0.3, 0.885, 0.95], [-1.235, 0.899, 0.2, 0.885, 0.96], [0, 0.875, 0.2, 0.885, 0.9], [1.3, 0.9, 0.2, 0.8, 0.88], [2.26, 0.736, 0.19, 0.6, 0.66]] },
    glass: { ws0: 0.77, ws1: 0.04, rf1: -0.91, rb: -1.78, roof: 1.262, gw: 0.735 },
    accent: '#f2c200',
    wheels: { f: 1.3, r: -1.235, R: 0.326, track: 0.7615, tw: 0.7615, w: 0.245, rimColor: 0x8f9296 },
    exhaust: [[0.6, 0.29, -2.24]],
    phys: { lim: { type: 'fuel', hyst: 200, Ie: 0.23, vd: 3.0, soft: 0, ncyl: 6 }, m: 1510, a: 1.2, b: 1.35, Iz: 2400, mu: 1.12, R: 0.335, gears: [3.83, 2.36, 1.69, 1.31, 1.0, 0.79], final: 3.27, rpmIdle: 800, rpmLimit: 7000, maxSteer: 0.62, hcg: 0.49, dr: { a: 1.3, b: 1.25, Iz: 2300, mu: 0, maxSteer: 0.6 }, ch: { rollF: 0.54, wF: 235, wR: 255, saF: 0.128, saR: 0.133, w: 11.5, lsdR: 0.45, pre: 20, coast: 0.6 },
      torque: [[1000, 230], [2000, 300], [3000, 400], [4000, 560], [5000, 585], [6000, 545], [7000, 470]], turbo: { spool: 3600, tau: 0.6, base: 0.5 } },
    sound: { eng: { fire: [0, 480, 240, 600, 120, 360], bank: [0, 0, 0, 1, 1, 1], disp: 3, cr: 8.5, heat: 15, boost: 0.9, cam: { ex: [138, 372], in: [348, 582], ae: 5.8, ai: 7 }, run: [0.34, 0.27, 0.31, 0.3, 0.26, 0.33], runD: 44, coll: [0.22, 0.24], collD: 54, turbine: 11, turbLP: 0.36,
      pipe: [[2, 80, 0.65, 0.03], [0.55, 125, 0.36, 0.16], [1.4, 76, 0.65, 0.03], [0.6, 140, 0.34, 0.2], [0.3, 80, 0.8, 0.01]], irun: [0.42, 0.4, 0.39, 0.39, 0.4, 0.42], irunD: 46, plen: 5, throttle: 74, tract: [2.6, 70], mix: { ex: 21, in: 0.3, bl: 0.4, tick: 0.3, bright: 0.86, body: [125, 1.0, 4], air: [260, 1.2, 4] } },
      drive: 1.3, turbo: 1.7, whistle: [1850, 0.24], bov: 1.35, flutter: 0.85, gain: 1.15, popRate: 0.7 },
  },
  {
    id: 'ruzgar', glb: true, cabin: true, pop: [0.715, 1.52, -0.74, true], name: 'Buzzsaw R2', engine: '1.3 twin-rotor Wankel, twin-turbo', hp: 300, kg: 1290, color: 0xe8b510,
    plate: '34 BZ 213',
    body: { stations: [[-2.2, 0.72, 0.33, 0.83, 0.9], [-1.2175, 0.895, 0.2, 0.83, 0.93], [0, 0.869, 0.2, 0.828, 0.87], [1.2175, 0.882, 0.2, 0.74, 0.79], [2.06, 0.567, 0.23, 0.5, 0.55]] },
    glass: { ws0: 0.7, ws1: -0.027, rf1: -0.907, rb: -1.7, roof: 1.232, gw: 0.71 },
    accent: '#e3242b',
    wheels: { f: 1.2175, r: -1.2175, R: 0.3225, track: 0.7625, tw: 0.7625, w: 0.235, rimColor: 0xe6e6e4 },
    exhaust: [[-0.516, 0.3, -2.15]],
    phys: { lim: { type: 'fuel', hyst: 300, Ie: 0.15, vd: 2.6, soft: 0, ncyl: 2 }, m: 1290, a: 1.24, b: 1.19, Iz: 1760, mu: 1.12, R: 0.32, gears: [3.48, 2.02, 1.39, 1.0, 0.72], final: 4.1, rpmIdle: 1000, rpmLimit: 8500, maxSteer: 0.63, hcg: 0.45, dr: { a: 1.17, b: 1.26, Iz: 1650, mu: -0.02, maxSteer: 0.65 }, ch: { rollF: 0.51, wF: 225, wR: 225, saF: 0.118, saR: 0.123, w: 13, lsdR: 0.45, pre: 20, coast: 1 },
      torque: [[1000, 150], [2500, 220], [4000, 300], [5000, 330], [6500, 325], [8000, 295], [8500, 275]], turbo: { spool: 3200, tau: 0.4, base: 0.6 } },
    sound: { eng: { rot: true, cyc: 1080, fire: [0, 360, 720, 180, 540, 900], eOf: [0, 0, 0, 1, 1, 1], bank: [0, 0], disp: 3.92, cr: 9, heat: 13.5, boost: 0.7, sharp: 2.4, cov: 0.07, skip: 0.35, rough: 0.5, cam: { ex: [196, 586], in: [574, 862], ae: 8, ai: 8.5 }, run: [0.3, 0.34], runD: 50, coll: [0.2], collD: 62, turbine: 11, turbLP: 0.5,
      pipe: [[1.6, 80, 0.75, 0.03], [0.4, 105, 0.5, 0.1], [1.2, 76, 0.75, 0.03], [0.45, 118, 0.45, 0.14], [0.3, 80, 0.85, 0.01]], irun: [0.4, 0.42, 0.41], irunD: 46, plen: 3, throttle: 70, tract: [2, 70], hiss: 0.03, mix: { ex: 5.5, in: 0.3, bl: 0.2, tick: 0.1, bright: 1.15, body: [240, 1.0, 3], air: [420, 1.2, 4] } },
      drive: 2.2, turbo: 1.0, whistle: [2600, 0.27], bov: 1.0, flutter: 0.25, gain: 0.85, popRate: 1.5 },
  },
  {
    metal: 0.55, id: 'kartal', glb: true, cabin: true, name: 'Outlaw GTS', engine: '3.2 straight-six, naturally aspirated', hp: 321, kg: 1460, color: 0x3c2f74,
    plate: '34 GTS 32',
    body: { stations: [[-2.3, 0.744, 0.27, 0.86, 0.96], [-1.338, 0.858, 0.2, 0.86, 0.96], [0, 0.87, 0.17, 0.847, 0.89], [1.338, 0.854, 0.2, 0.76, 0.83], [2.12, 0.669, 0.15, 0.6, 0.64]] },
    glass: { ws0: 0.866, ws1: 0.095, rf1: -1.19, rb: -1.807, roof: 1.295, gw: 0.712 },
    accent: '#4aa8ff',
    wheels: { f: 1.338, r: -1.338, R: 0.315, track: 0.725, tw: 0.725, w: 0.23, lift: 0.018, rimColor: 0xd9dadb }, caliper: 0x34373c,
    exhaust: [[0.49, 0.305, -2.22]],
    phys: { lim: { type: 'fuel', hyst: 150, Ie: 0.2, vd: 3.0, soft: 150, ncyl: 6 }, m: 1460, a: 1.36, b: 1.34, Iz: 2600, mu: 1.08, R: 0.32, gears: [4.23, 2.51, 1.67, 1.23, 1.0, 0.83], final: 3.23, rpmIdle: 850, rpmLimit: 7400, maxSteer: 0.62, hcg: 0.49, dr: { a: 1.33, b: 1.38, Iz: 2250, mu: 0.02, maxSteer: 0.6 }, ch: { rollF: 0.52, wF: 225, wR: 245, saF: 0.13, saR: 0.138, w: 11.5, lsdR: 0.25, pre: 70, coast: 0.6 },
      torque: [[1000, 230], [2500, 290], [3250, 330], [4500, 355], [5500, 350], [6500, 335], [7400, 305]], turbo: null },
    sound: { eng: { fire: [0, 480, 240, 600, 120, 360], bank: [0, 0, 0, 1, 1, 1], disp: 3.2, cr: 11.3, uneven: 0.08, heat: 15, cam: { ex: [120, 384], in: [336, 598], ae: 7, ai: 8.6 }, run: [0.43, 0.47, 0.42, 0.42, 0.46, 0.44], runD: 45, coll: [0.6, 0.63], collD: 52,
      pipe: [[1.3, 78, 0.75, 0.03], [0.5, 118, 0.42, 0.12], [1.3, 74, 0.7, 0.03], [0.55, 135, 0.36, 0.17], [0.3, 78, 0.8, 0.01]], irun: [0.33, 0.33, 0.33, 0.33, 0.33, 0.33], irunD: 50, plen: 6, throttle: 84, tract: [0.7, 90], mix: { ex: 14, in: 2.2, bl: 0.5, tick: 0.4, bright: 1.05, body: [190, 1.0, 3], air: [380, 1.1, 5] } },
      drive: 1.65, turbo: 0, whistle: [2000, 0], bov: 0, flutter: 0, gain: 1.05, popRate: 0.45 },
  },
  {
    id: 'atmaca', glb: true, cabin: true, name: 'Jolt Type K', engine: '2.0 four-cylinder, naturally aspirated, two-stage cams', hp: 215, kg: 1110, color: 0xe9e9e6,
    plate: '34 K 2020', fwd: true,
    body: { stations: [[-1.98, 0.75, 0.3, 0.86, 0.95], [-1.315, 0.898, 0.2, 0.86, 0.97], [0, 0.858, 0.17, 0.849, 0.9], [1.319, 0.855, 0.2, 0.76, 0.85], [2.18, 0.72, 0.17, 0.62, 0.66]] },
    glass: { ws0: 0.921, ws1: 0.218, rf1: -1.246, rb: -1.844, roof: 1.355, gw: 0.75 },
    accent: '#d4202a',
    wheels: { f: 1.319, r: -1.315, R: 0.3, track: 0.747, tw: 0.747, w: 0.198, rimColor: 0xf1f1ee },
    exhaust: [[-0.39, 0.247, -1.99]],
    // front-drive: 61% of the weight on the nose, six close ratios, revs to 8600 with the cam change at 5500
    phys: { lim: { type: 'fuel', hyst: 200, Ie: 0.12, vd: 2.0, soft: 0, ncyl: 4 }, m: 1110, a: 1.01, b: 1.61, Iz: 1840, mu: 1.0, R: 0.31, gears: [3.27, 2.13, 1.52, 1.15, 0.92, 0.74], final: 4.76, rpmIdle: 900, rpmLimit: 8600, maxSteer: 0.6, hcg: 0.52, dr: { a: 1, b: 1.57, Iz: 1500, mu: 0.1, maxSteer: 0.62 }, ch: { rollF: 0.3, wF: 205, wR: 205, saF: 0.13, saR: 0.165, w: 12, lsdF: 0.05, pre: 25, coast: 0.6 }, fwd: true,
      torque: [[1000, 128], [3000, 162], [4800, 170], [5400, 167], [5600, 196], [7000, 207], [8000, 200], [8600, 187]], turbo: null },
    // two-litre with a 4-2-1 manifold, short-runner intake and an open cone filter
    sound: { eng: { fire: [0, 540, 180, 360], bank: [0, 1, 1, 0], disp: 2, cr: 11.5, turb: 0.06, heat: 15, cam: { ex: [150, 366], in: [350, 572], ae: 5.6, ai: 7 }, cam1: { ex: [118, 390], in: [332, 604], ae: 8.6, ai: 11 }, run: [0.36, 0.38, 0.37, 0.35], runD: 45, coll: [0.5, 0.52], collD: 51,
      pipe: [[1.5, 63, 0.75, 0.05], [0.42, 92, 0.42, 0.14], [0.9, 63, 0.7, 0.03], [0.4, 100, 0.4, 0.14], [0.35, 63, 0.8, 0.01]], irun: [0.27, 0.275, 0.27, 0.265], irunD: 46, plen: 3.2, throttle: 64, tract: [0.75, 74], mix: { ex: 10, in: 1.9, bl: 0.5, tick: 0.4, bright: 1.1, body: [260, 1.0, 3], air: [520, 1.1, 5] } },
      cabin: { ex: 1, in: 1, bl: 1, hash: 0.02, gain: 0.38 },
      drive: 2.05, turbo: 0, whistle: [2000, 0], bov: 0, flutter: 0, gain: 1.0, popRate: 0.3,
      vtec: 5500, limHardMin: 1 },
  },
  {
    metal: 0.45, id: 'poyraz', glb: true, cabin: true, name: 'Hailstorm R4', engine: '2.0 flat-four, turbo', hp: 280, kg: 1390, color: 0x123f9e,
    plate: '34 HST 44', awd: true, lampDark: true,
    body: { stations: [[-2.13, 0.79, 0.25, 0.9, 0.95], [-1.26, 0.885, 0.19, 0.92, 1.0], [0, 0.815, 0.18, 0.93, 0.98], [1.26, 0.85, 0.18, 0.84, 0.94], [2.13, 0.76, 0.2, 0.6, 0.66]] },
    glass: { ws0: 0.93, ws1: 0.196, rf1: -0.966, rb: -1.53, roof: 1.385, gw: 0.7 }, accent: '#d4202a',
    wheels: { f: 1.2575, r: -1.2625, R: 0.3175, track: 0.7455, tw: 0.7455, w: 0.225, rimColor: 0xb88a34 },
    exhaust: [[-0.345, 0.33, -2.07]],
    phys: { lim: { type: 'fuel', hyst: 200, Ie: 0.15, vd: 2.3, soft: 0, ncyl: 4 }, m: 1390, a: 1.07, b: 1.47, Iz: 2140, mu: 1.11, R: 0.322, gears: [3.17, 1.88, 1.30, 0.97, 0.74], final: 4.44, rpmIdle: 850, rpmLimit: 7800, maxSteer: 0.6, hcg: 0.49, dr: { a: 1.1, b: 1.44, Iz: 1950, mu: 0.01, maxSteer: 0.6 }, ch: { rollF: 0.53, wF: 225, wR: 225, saF: 0.128, saR: 0.134, w: 12, split: 0.65, lsdF: 0.3, lsdR: 0.4, pre: 40, coast: 0.6 }, awd: true,
      torque: [[1000, 150], [2000, 215], [3000, 330], [3800, 373], [5000, 365], [6400, 312], [7200, 270], [7800, 235]], turbo: { spool: 3100, tau: 0.42, base: 0.5 } },
    // flat four, firing order 1-3-2-4. The headers are unequal: one bank breathes through long pipes that cross under the
    // engine, the other through short ones, so the four pulses of a cycle arrive bunched and at different strength.
    // That puts energy at the half orders below the firing note: the boxer rumble.
    sound: { eng: { fire: [0, 360, 180, 540], bank: [0, 0, 0, 0], own: [1.1, 0.8, 0.98, 0.88], disp: 2, cr: 8.5, heat: 15, boost: 0.9, cam: { ex: [138, 372], in: [348, 582], ae: 5.2, ai: 6.4 }, run: [1.3, 0.45, 1.02, 0.56], runD: 42, coll: [0.3], collD: 55, turbine: 9, turbLP: 0.4,
      pipe: [[1.9, 76, 0.65, 0.03], [0.5, 118, 0.38, 0.15], [1.3, 72, 0.65, 0.03], [0.55, 132, 0.36, 0.18], [0.3, 76, 0.8, 0.01]], irun: [0.4, 0.41, 0.4, 0.41], irunD: 44, plen: 3.5, throttle: 66, tract: [2.3, 64], mix: { ex: 16, in: 0.35, bl: 0.6, tick: 0.4, bright: 0.95, body: [110, 1.0, 4], air: [260, 1.2, 4] } },
      drive: 1.55, turbo: 1.25, whistle: [2150, 0.3], bov: 1.2, flutter: 0.75, gain: 1.0, popRate: 1.15 },
  },
  // A real one: the model is Martin Trafas' Toyota AE86 Sprinter Trueno (CC BY 4.0), cabin and all. Figures of the car as published: 940 kg, 53/47, wheelbase 2.40 m,
  // the T50 gearbox with its own ratios, 4.30 behind it and the rolling radius of the 185/60 R14 it left the factory on (phys.R; the wheels one sees are larger);
  // the engine is the 20-valve 4A-GE that so many of them were given later: four throttles, 165 hp at 7800
  {
    id: 'ae86', glb: true, cabin: true, name: 'Touge 86', engine: '1.6 four-cylinder, 20 valves, naturally aspirated', hp: 165, kg: 950, color: 0xe9e9e6,
    plate: '34 AE 086',
    body: { stations: [[-2.05, 0.76, 0.28, 0.86, 0.93], [-1.164, 0.82, 0.2, 0.87, 0.94], [0, 0.82, 0.2, 0.86, 0.89], [1.225, 0.82, 0.2, 0.8, 0.84], [2.06, 0.76, 0.25, 0.66, 0.7]] },
    glass: { ws0: 0.765, ws1: 0.165, rf1: -0.85, rb: -1.77, roof: 1.235, gw: 0.69 },
    accent: '#111114',
    wheels: { f: 1.2254, r: -1.1637, R: 0.2945, track: 0.731, tw: 0.731, w: 0.194, rimColor: 0x8a8c90 },
    exhaust: [[0.5, 0.25, -2.1]],
    phys: { lim: { type: 'fuel', hyst: 200, Ie: 0.1, vd: 1.7, soft: 0, ncyl: 4 }, m: 950, a: 1.12, b: 1.27, Iz: 1330, mu: 1.03, R: 0.289, gears: [3.587, 2.022, 1.384, 1, 0.861], final: 4.3, rpmIdle: 950, rpmLimit: 8200, maxSteer: 0.64, hcg: 0.49, dr: { a: 1.13, b: 1.26, Iz: 1300, mu: -0.03, maxSteer: 0.66 }, ch: { rollF: 0.58, wF: 185, wR: 185, saF: 0.135, saR: 0.145, w: 11.5, lsdR: 0.45, pre: 60, coast: 0.7 },
      torque: [[1000, 98], [2000, 122], [3000, 140], [4000, 148], [5000, 157], [5600, 162], [6500, 159], [7800, 149], [8200, 139]], turbo: null },
    sound: { eng: { fire: [0, 540, 180, 360], bank: [0, 1, 1, 0], disp: 1.6, cr: 11, turb: 0.05, heat: 15, cam: { ex: [124, 384], in: [336, 594], ae: 8, ai: 9.4 }, run: [0.42, 0.45, 0.44, 0.41], runD: 40, coll: [0.46, 0.48], collD: 46,
      pipe: [[1.5, 54, 0.8, 0.04], [0.4, 84, 0.46, 0.12], [0.9, 54, 0.75, 0.03], [0.45, 104, 0.4, 0.14], [0.3, 60, 0.85, 0.01]], irun: [0.22, 0.22, 0.22, 0.22], irunD: 45, plen: 2.2, throttle: 80, tract: [0.5, 90], mix: { ex: 9.5, in: 2.6, bl: 0.6, tick: 0.55, bright: 1.15, body: [300, 1.0, 3], air: [620, 1.1, 5] } },
      drive: 2.1, turbo: 0, whistle: [2000, 0], bov: 0, flutter: 0, gain: 1.0, popRate: 0.7 },
  },
];
// The bodies these cars had before the real models came are still about, in the traffic (models/<id>_lod.json, _far.json): what one needs to put them on the road
export const ROADCARS = [
  { id: 'sahin', wheels: { f: 1.18, r: -1.27, R: 0.31, track: 0.713, tw: 0.725, w: 0.215, rimColor: 0xc9a050 }, glass: { roof: 1.385 } },
  { id: 'kuzgun', wheels: { f: 1.33, r: -1.22, R: 0.335, track: 0.755, tw: 0.775, w: 0.262, rimColor: 0xd9dde2 }, glass: { roof: 1.265 } },
  { id: 'ruzgar', wheels: { f: 1.2, r: -1.23, R: 0.32, track: 0.732, tw: 0.745, w: 0.242, rimColor: 0xb8bcc2 }, glass: { roof: 1.172 } },
  { id: 'kartal', wheels: { f: 1.37, r: -1.34, R: 0.32, track: 0.728, tw: 0.735, w: 0.238, rimColor: 0xc4c7cc }, glass: { roof: 1.367 } },
  { id: 'atmaca', wheels: { f: 1.3, r: -1.27, R: 0.31, track: 0.738, tw: 0.74, w: 0.22, rimColor: 0xd8d8d8 }, glass: { roof: 1.415 } },
  { id: 'poyraz', wheels: { f: 1.27, r: -1.27, R: 0.322, track: 0.746, tw: 0.765, w: 0.232, rimColor: 0xe9e7e0 }, glass: { roof: 1.44 } },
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
  if (na && stage === 3) { Object.assign(S, { turbo: 1.6, whistle: [1650, 0.21], bov: 1.4, flutter: 0.8 }); Object.assign(S.eng, { turbine: 11, turbLP: 0.5, boost: 0.6 }); }
  else S.turbo *= [1, 1.3, 1.7, 2.4][stage];
  if (stage === 3) S.whistle = [S.whistle[0] * 0.82, S.whistle[1] * 0.85];
  S.bov *= [1, 1.2, 1.4, 1.7][stage];
  S.flutter = Math.min(1, S.flutter + 0.1 * stage);
  S.drive += 0.15 * stage; S.open = [0, 0.35, 0.7, 1][stage]; if (S.eng.turbine) S.eng.turbine *= 1 + 0.12 * stage;
  // stock = factory muffler, soft-cut limiter, recirculating BOV, rare muffled pops; stage 3 = straight pipe, hard cut, dog box
  S.gain *= [0.86, 0.96, 1.03, 1.08][stage];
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
// the red parts of a textured lamp glass at the rear light up with the tail lamps
function litLamp(m, tail) {
  if (m.userData.lit) return; m.userData.lit = true; const u = { value: tail.color }; m.customProgramCacheKey = () => 'litlamp';
  m.onBeforeCompile = (sh) => { sh.uniforms.uTail = u; sh.vertexShader = 'varying float vRear;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vRear = -position.z;'); sh.fragmentShader = 'varying float vRear; uniform vec3 uTail;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  { float r_ = step(0., vRear) * smoothstep(.45, .8, (diffuseColor.r - diffuseColor.g) / (diffuseColor.r + .02)); totalEmissiveRadiance += uTail * r_ * (.06 + .44 * diffuseColor.r * diffuseColor.r); diffuseColor.a = mix(diffuseColor.a, 1., r_ * .7); }'); };
}
const byId = (id) => CARS.find((c) => c.id === id), isGlb = (id) => byId(id)?.glb, loadAny = (id, k) => (isGlb(id) ? loadGlb(new URL(`../models/real/${id}${k}.glb`, import.meta.url).href) : loadModel(new URL(`../models/${id}${k}.json`, import.meta.url).href));
// the cabin of a real model is a file of its own: only who sits in the car needs it
const CABINS = {};
export function loadCabin(id) { if (!byId(id)?.cabin) return Promise.resolve(null); return (CABINS[id] ??= loadAny(id, '_cabin').then((c) => (CABINS[id].scene = c), (e) => { delete CABINS[id]; throw e; })); }
export const cabinModel = (id) => CABINS[id]?.scene || null;
export function loadCarModel(id) {
  if (!MODELS[id]) {
    const p = loadAny(id, '');
    MODELS[id] = p.then((scene) => { MODELS[id].scene = scene; return scene; }, (e) => { delete MODELS[id]; throw e; });
  }
  return MODELS[id];
}
// the version for the road: a quarter of the triangles, same materials, plus the mesh that throws the shadow
const ROAD = {};
export function loadRoadModel(id) {
  if (!ROAD[id]) {
    const p = loadAny(id, '_mid');
    ROAD[id] = p.then((scene) => { ROAD[id].scene = scene; return scene; }, (e) => { delete ROAD[id]; throw e; });
  }
  return ROAD[id];
}
export const roadModelReady = (id) => !!(ROAD[id] && ROAD[id].scene);
function shadowGeo(def) {
  const S = ROAD[def.id] && ROAD[def.id].scene && ROAD[def.id].scene.userData; if (!S || !S.shadow) return null;
  if (S.caster) return S.caster;
  const L = [S.shadow.index ? S.shadow.toNonIndexed() : S.shadow], W = def.wheels;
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
    float d1 = texture2D(nT, luv * vec2(.9, 1.3)).a, d2 = texture2D(nT, luv * vec2(7., 5.) + .3).b, low = smoothstep(1.05, .16, pp.y + (d1 - .5) * .5), wh = exp(-4.41 * (pp.z - uWh.x + .62) * (pp.z - uWh.x + .62)) + exp(-4.41 * (pp.z - uWh.y + .62) * (pp.z - uWh.y + .62));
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
  const D = roadOnly ? { uDirt: { value: new THREE.Vector4(0, 0, 0, 0) } } : DIRT;      // other players' cars are always clean
  const paint = paintMaterial(def, color, livery, env, model.userData.lines, D);
  const headMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.95, 0.85).multiplyScalar(4) });
  const tailMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.06, 0.04).multiplyScalar(1.6) }), brakeMat = new THREE.MeshBasicMaterial({ color: 0x1c0202, side: THREE.DoubleSide });  // the third lamp is dark until the pedal is down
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
  // parts that bring their own picture (real models): the same lacquer, dust and light as all the rest
  if (def.glb) { M.lid = PH({ color: paint.color, metalness: paint.metalness, roughness: paint.roughness, clearcoat: 1, clearcoatRoughness: 0.05 }); M.gloss.envMapIntensity = 1; headMat.side = THREE.DoubleSide; M.tail = A({ color: 0x9a9da3, metalness: 1, roughness: 0.3, envMapIntensity: 0.6 }); tailMat.side = THREE.DoubleSide; M.lit = tailMat; M.brake = brakeMat; M.gold = dusty(A({ color: 0xd9a13c, metalness: 1, roughness: 0.22 }), .5, D); M.red = A({ color: 0xb80a10, roughness: 0.3 }); M.tailglass = PH({ color: 0x7a0608, roughness: 0.05, transparent: true, opacity: 0.55, envMapIntensity: 1.1, depthWrite: false }); M.glass.side = THREE.FrontSide; }
  const own = new Map(), LAMPS = /^t_(lamp|tail|lens|third)/, textured = (m, n) => {
    if (own.has(m)) return own.get(m); const k = LAMPS.test(n) ? PH({ color: 0xffffff, map: m.map, normalMap: m.normalMap, roughness: 0.04, transparent: true, opacity: n === 't_lens' ? 0.4 : n === 't_lamp' && !m.normalMap ? 0.74 : 0.9, envMapIntensity: 1.2, depthWrite: false }) : n === 't_mesh' ? A({ color: 0x3a3a3c, map: m.map, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.5, metalness: 0.4 }) : dusty(A({ color: m.color, map: m.map, normalMap: m.normalMap, roughnessMap: m.roughnessMap, metalnessMap: m.metalnessMap, roughness: m.roughness, metalness: m.metalness, envMapIntensity: n === 't_tire' ? 0.4 : 0.85 }), n === 't_tire' ? 0.62 : 0.5, D);
    k.userData.rim = n === 't_rim'; M[n + own.size] = k; own.set(m, k); return k; };
  const remap = (obj, few) => {
    obj.traverse((o) => {
      if (!o.isMesh) return;
      let n = (o.material && o.material.name || '').replace(/\.\d+$/, ''); if (few && FEW[n]) n = FEW[n];
      o.material = n.startsWith('t_') ? textured(o.material, n) : M[n] || M.trim; if (LAMPS.test(n)) { o.renderOrder = 3; litLamp(o.material, n === 't_third' ? brakeMat : tailMat); }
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
  // lamps that rise out of the bonnet when they are switched on
  const pops = [], stay = []; body.traverse((o) => { if (o.name === 'pop') pops.push(o); if (o.name === 'pop' || o.name === 'wipers') stay.push(o); }); let popK = 1; const pop = pops.length ? (dt, on) => { const t = on ? 1 : 0; for (const o of pops) for (const q of o.children) if (q.material === headMat || q.material === M.lens) q.visible = popK > 0.06; if (popK === t && dt < 9) return; popK = dt > 9 ? t : popK + Math.max(-dt * 1.9, Math.min(dt * 1.9, t - popK)); const e = popK * popK * (3 - 2 * popK); for (const o of pops) { const P = def.pop || [0.735, 1.79, 0.92], a = (P[3] ? e : 1 - e) * P[2], c = Math.cos(a), s = Math.sin(a); o.rotation.x = a; o.position.set(0, P[0] - (P[0] * c - P[1] * s), P[1] - (P[0] * s + P[1] * c)); } } : null;
  const tips = def.exhaust.map(([x, y, z]) => new THREE.Vector3(x, y, z - 0.06));
  const spot = new THREE.SpotLight(0xffe8c0, 130, 70, 0.55, 0.5, 1.6);
  spot.position.set(0, 0.6, zF + 0.2); spot.target.position.set(0, 0, zF + 12);   // in front of the nose, so it never lights the cabin
  body.add(spot, spot.target);
  const flash = new THREE.PointLight(0xff7a28, 0, 14, 1.8);
  flash.position.copy(tips[0]).add(new THREE.Vector3(0, 0.1, -0.5));
  root.add(flash);
  root.traverse((o) => { for (const m of [].concat(o.material || [])) if (m) { m.userData.noTod = true; m.userData.car = true; } });   // cars keep their own lamps
  const lift = Wd.lift || 0; body.position.y += lift;
  return { root, body, lift, wheels, tailMat, brakeMat, headMat, spot, flash, tips, paint, rearZ: def.fwd ? Wd.f : Wd.r, frontZ: def.awd ? Wd.f : 0, track: Wd.track, axF: Wd.f, axR: Wd.r, tyre: Wd.w || 0.24, custom, mats: M, caster, detail, slots: [...sets.flatMap((q) => q[1]), ...stay], pop };
}
