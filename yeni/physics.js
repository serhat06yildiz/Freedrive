// Two ways of driving. Realistic: the car as it left the factory on four tyres with combined slip. Drift: two axles and a controller that carries the slide.
// World: x/z ground plane, y up. Car faces local +z; local +x is the car's LEFT.
export const CAR = {
  m: 1250, a: 1.18, b: 1.27, Iz: 1750, mu: 1.08, R: 0.31,
  gears: [3.3, 2.15, 1.55, 1.18, 0.95], final: 3.9,
  rpmIdle: 950, rpmLimit: 7600, maxSteer: 0.62,
};
const G = 9.81;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const sgn = (x) => (x < 0 ? -1 : 1);

export function torqueAt(curve, rpm) {
  if (rpm <= curve[0][0]) return curve[0][1];
  for (let i = 1; i < curve.length; i++) if (rpm <= curve[i][0]) {
    const [r0, t0] = curve[i - 1], [r1, t1] = curve[i];
    return t0 + (t1 - t0) * (rpm - r0) / (r1 - r0);
  }
  return curve[curve.length - 1][1];
}

// tyre: combined slip, normalised to the peak slip ratio 0.11 and the peak slip angle sa (tangent; ~0.13 = 7.4 deg for a
// low road tyre). Magic formula shape: C = 1.45 leaves ~0.76 of the peak when it slides sideways, a smaller C lets go more
// gently. Longitudinally a tyre loses much less past its peak (~0.88 at full wheelspin), so the shape blends towards 1.3.
const MF_CX = 1.3;
function tyreF(kappa, tanA, N, mu, out, sa, CY) {
  const sx = kappa / 0.11, sy = tanA / sa, sl = Math.hypot(sx, sy);
  if (sl < 1e-7) { out[0] = 0; out[1] = 0; return out; }
  const wx = sx * sx / (sl * sl), C = CY + (Math.min(CY, MF_CX) - CY) * wx, B = Math.tan(Math.PI / (2 * C));
  const F = mu * N * Math.sin(C * Math.atan(B * sl));
  out[0] = F * sx / sl; out[1] = -F * sy / sl;
  return out;
}

// Friction + pumping torque at open throttle (Nm), textbook SI-engine fmep correlation scaled for modern engines.
// fmep[bar] = 0.97 + 0.15 N + 0.05 N^2 (N in 1000 rpm);  T = fmep * Vd / (4 pi)
export function frictionTq(vd, rpm) { const n = rpm / 1000; return 0.8 * (0.97 + 0.15 * n + 0.05 * n * n) * 1e5 * vd * 1e-3 / (4 * Math.PI); }
const LIM0 = { type: 'fuel', hyst: 200, Ie: 0.18, vd: 2.0, soft: 0, ncyl: 4 };

// Steering for on/off buttons, keys and the sliding wheel. The driver's hand sets an angle to either side of the way the
// front of the car is really going, so that a button is worth as much at any speed and in any slide.
//   first: what a touch gives at once, a little short of the tyre's best angle, so a flick of a lane stays calm
//   dig:   while the wheel is held over it winds on, up to the best angle and somewhat past it, where the nose pushes wide
// Let go, the wheels stand straight.
const REAL_MU = 1.14;
function steerTo(car, steer, v, r, a, u, speed, ap, maxLock) {
  if (u < 1) return steer * maxLock;
  const thv = Math.atan2(v + r * a, Math.max(u, 1.5)), open = clamp((9 - speed) / 5, 0, 1), fast = clamp((speed - 16) / 16, 0, 1);
  const first = ap[0] * (1 - 0.3 * fast), apE = first + (ap[1] * (1 - 0.06 * fast) - first) * car.dig;
  const hi = clamp(thv + apE, 0.03, maxLock), lo = clamp(thv - apE, -maxLock, -0.03);
  return steer >= 0 ? steer * (hi + (maxLock - hi) * open) : -steer * (lo + (-maxLock - lo) * open);
}

// progressive tyre: peak near 16-19 deg, gentle fall-off after (predictable breakaway)
function tire(alpha, D, B) {
  return D * Math.sin(1.4 * Math.atan(B * alpha));
}

// Steering assist for on/off buttons and keys: full input would put the front tyres far past their peak slip angle
// (and point their force backwards), so the car ploughs on. The lock is capped so that the front axle runs at about
// its peak slip angle: the wheels point where the front of the car is going, plus alphaP. It adapts by itself to the
// speed, the slide and the yaw already built up; below walking-to-jogging pace the cap fades and full lock is free.
const DRIFT_AP = 0.17;
// The drift model's tyres: no more than a road car's, and the front a touch more than the rear. (Until 2 January 2027 the rear had 1.42 times the grip,
// more than the realistic mode, and a weak car could not be got sideways at all.)
// How free the tail is ('loose', 0..1): gas with full steering works it loose in about a second, the handbrake at once and for 'hold' seconds after; in a slide
// the gas alone keeps it so and opposite lock lets it come round. spin: wheelspin that goes with it, m/s; fade: side grip it costs, 'deep' of which comes back past 43 degrees;
// take, gain, lag: how the tail comes in line once everything is let go, in two seconds and not in one; push, k0, k1: how well the slide keeps its speed;
// s0, sk: where a soft stop begins (rad) and how hard it is.
const ARC_F = 1.14, ARC_R = 1.1, LOOSE = { on: 1.5, off: 3.5, hold: 1.1, opp: 1, spin: 4, fade: 0.33, deep: 0.8, take: 1.6, gain: 3.6, lag: 3, push: 1.1, k0: 0.2, k1: 0.4, s0: 0.92, sk: 12 };
function steerCap(steer, v, r, a, u, speed, ap, maxLock) {
  // input is a fraction of the best angle in that direction (keys and buttons give the whole of it)
  if (u < 1) return steer * maxLock;
  const thv = Math.atan2(v + r * a, Math.max(u, 1.5)), open = clamp((9 - speed) / 5, 0, 1);
  // a little less than peak slip at motorway speeds: the rear has time to follow, the car does not snap round
  const apE = ap * (1 - 0.3 * clamp((speed - 16) / 16, 0, 1));
  const hi = clamp(thv + apE, 0.03, maxLock), lo = clamp(thv - apE, -maxLock, -0.03);
  const capHi = hi + (maxLock - hi) * open, capLo = lo + (-maxLock - lo) * open;
  return steer >= 0 ? steer * capHi : -steer * capLo;
}

// The limiter bounces the same way in every mode and every gear, as it does with the wheels spinning: the revs swing down
// a few hundred rpm and climb back, three to five times a second. With the tyres gripping, the weight of the whole car
// hangs on the crank and would hold the revs nearly still (a flat buzz, or a stutter once a second), so there the swing
// is made here: 'tach' is what the needle, the ear and the ECU see; the road speed keeps its own revs in 'rpm'.
const ND_DOWN = 9500, ND_UP = 11500;
export class Car {
  // the needle and the figures of a speedometer are damped a little
  dial(dt, v) { this.wv += (v - this.wv) * Math.min(1, dt / 0.05); if (this.wv < 0.05) this.wv = 0; }
  // -> the revs the ECU works with. grip: the tyres hold the crank
  needle(h, P, grip, thr) {
    const lim = P.rpmLimit;
    if (!grip || this.clutch > 0) { this.ndOn = false; return this.tach = this.rpm; }
    if (!this.ndOn) { if (this.cmd > 0 && this.rpm >= lim - 2) { this.ndOn = true; this.nd = this.rpm; this.ndV = 1500; } else return this.tach = this.rpm; }
    if (thr < 0.12) { this.nd += (this.rpm - this.nd) * Math.min(1, h / 0.05); if (Math.abs(this.rpm - this.nd) < 40) this.ndOn = false; return this.tach = this.nd; }      // off the gas: back to the road speed
    this.ndV += ((this.comb > 0.5 ? ND_UP : -ND_DOWN) - this.ndV) * Math.min(1, h / (P.lim && P.lim.type !== 'fuel' ? 0.075 : 0.045)); this.nd += this.ndV * h;
    if (this.cmd > 0 && this.ndV > 0 && this.nd >= this.rpm && this.rpm < lim) this.ndOn = false;      // off the limiter again
    this.nd = Math.max(lim - 1400, Math.min(lim + 480, this.nd)); return this.tach = this.ndOn ? this.nd : this.rpm;
  }

  constructor(P = CAR) { this.P = P; this.reset(0, 0, 0); }
  get quick() { return this.steerK || 1; }      // how fast the keys turn the wheel: a setting, 1 as it always was
  setParams(P) { this.P = P; this.gear = 0; this.rpm = P.rpmIdle; this.w = null; this.S = null; this.ndOn = false; this.tach = this.rpm; }

  reset(x, z, psi) {
    Object.assign(this, {
      x, z, psi, vx: 0, vz: 0, r: 0, steer: 0, gear: 0, rpm: (this.P || CAR).rpmIdle,
      spin: 0, cut: 0, cutting: false, shiftT: 0, u: 0, v: 0, beta: 0, speed: 0,
      slipR: 0, slipF: 0, tcF: 1, tcOn: false, delta: 0, wheelRot: 0, rearRot: 0, reverse: false,
      w: null, throttleEff: 0, comb: 1, cmd: 1, cmdBuf: new Float32Array(64), cmdW: 0, wet: 1, man: 0, freeRev: false, ecuEv: [], tSim: 0, boostLift: 0, driftAmt: 0, prevVelAng: undefined, inDrift: false, clutch: 0, shiftDir: 0, shiftEvent: 0, req: 0, boost: 0, limT: 0, lcOn: false, lcRpm: 0, alsOn: false, alsT: 0, lift: 0, drag: 1,
      nd: 0, ndV: 0, ndOn: false, tach: (this.P || CAR).rpmIdle, loose: 0, looseT: 0, dig: 0, digS: 0, S: null, tl: null, rx: 0, rv: 0, wv: 0,
    });
  }

  // the road car as it left the factory (P.ch). Nothing steers, catches or straightens it but the driver
  setup() {
    const P = this.P; if (this.S && this.S.P === P) return this.S; const c = P.ch || {}, base = (w) => 3400 * w / 225, saF = c.saF || 0.13, saR = c.saR || 0.13;
    return this.S = { P, lock: P.maxSteer, ap: [0.885 * saF, 1.24 * saF], muF: REAL_MU, muR: REAL_MU, n0F: base(c.wF || 225), n0R: base(c.wR || 225), saF, saR, cF: 1.45, cR: 1.45, kl: 0.14,
      rollF: c.rollF || 0.57, w: c.w || 11, z: 0.6, lsdF: c.lsdF ?? 0.3, lsdR: c.lsdR ?? 0.35, pre: c.pre ?? 50, visc: 250, split: c.split || 0.6, sigma: 0.38, coast: c.coast ?? 0.4 };
  }
  // launch control with anti-lag: handbrake + throttle at a standstill. The clutch stays in, a two-step limiter
  // (spark cut, fast) holds the revs at the launch point, and on turbo cars the retarded ignition keeps the turbine
  // spinning so full boost is there the moment the handbrake comes off.
  launchCheck(speed, inp, dt) {
    const P = this.P, was = this.lcOn;
    this.lcOn = !this.reverse && speed < 1.5 && !!inp.hand && inp.throttle > 0.5;
    // after the launch the anti-lag stays armed for a few seconds: boost does not collapse when the clutch drags the
    // revs down, so the car leaves on full boost with the rears lit up. Lifting off disarms it.
    if (was && !this.lcOn) this.alsT = 3.5;
    this.alsT = inp.throttle > 0.4 ? Math.max(0, (this.alsT || 0) - dt) : 0;
    this.alsOn = this.lcOn || this.alsT > 0;
    // the handbrake really holds the car on the two-step (also on a slope)
    if (this.lcOn) { this.vx = 0; this.vz = 0; this.r = 0; if (this.w) this.w.fill(0); }
    this.lcRpm = P.launch || Math.round(P.turbo ? Math.min(P.rpmLimit - 1500, Math.max(4300, P.turbo.spool * 1.4)) : P.rpmLimit * 0.66);
    return this.lcOn;
  }
  ecuSub(h, P, LIM, free) {
    this.tSim += h;
    const rpm = Math.max(300, this.needle(h, P, !free, this.thr)), cyc = 120 / rpm, lc = this.lcOn, lim = lc ? this.lcRpm : P.rpmLimit, spark = lc || LIM.type !== 'fuel';
    if (this.cmd > 0 && rpm >= lim) this.cmd = 0;
    else if (this.cmd === 0 && rpm <= lim - (lc ? 160 : LIM.hyst)) { this.cmd = 1; if (!spark) this.wet = 0.6; }
    let lvl = this.cmd;
    if (LIM.soft > 0 && lvl > 0 && free) lvl *= clamp((lim - rpm) / LIM.soft, 0.15, 1);
    this.cmdW = (this.cmdW + 1) & 63; this.cmdBuf[this.cmdW] = lvl;
    const back = Math.min(63, Math.round((spark ? cyc / LIM.ncyl : 0.9 * cyc) / h));
    const cmdD = this.cmdBuf[(this.cmdW - back + 64) & 63];
    this.wet += (1 - this.wet) * Math.min(1, h / cyc);
    this.comb += (cmdD * (cmdD > 0 ? this.wet : 1) - this.comb) * Math.min(1, h / (cyc / LIM.ncyl));
    const prevCut = this.cutting;
    this.cutting = this.comb < 0.5;
    if (this.cutting !== prevCut && this.ecuEv.length < 64) this.ecuEv.push([this.tSim, this.cutting ? 0 : 1]);
    return this.comb;
  }
  init() {
    this.w = [0, 0, 0, 0]; this.kap = [0, 0, 0, 0]; this.N = [0, 0, 0, 0]; this.tl = [0, 0, 0, 0];
    this.locked = false; this.thr = 0; this.brk = 0; this.ax = 0; this.ay = 0; this.engShift = 1;
    this.w.fill((this.vx * Math.sin(this.psi) + this.vz * Math.cos(this.psi)) / this.P.R);
  }
  // Four independent tyres with load sensitivity and a relaxation length, wheel spin dynamics (solved implicitly so the
  // stiff tyre does not blow up at low speed), a body on springs that hands the load over, limited-slip differentials,
  // a clutch, ABS, aero drag.
  step(dt, inp) {
    if (this.mode !== 'real') return this.stepDrift(dt, inp);
    if (!this.w) this.init();
    const P = this.P, S = this.setup(), LIM = P.lim || LIM0, top = P.gears.length - 1;
    const fwd = !!P.fwd, awd = !!P.awd, sp = S.split, tw = P.tw || 0.76, hcg = P.hcg || 0.5, L = P.a + P.b, W = P.m * G, R = P.R;
    const Iw = 1.1, Ie = LIM.Ie, eta = 0.88, muF = P.mu * S.muF, muR = P.mu * S.muR;
    const s0 = Math.sin(this.psi), c0 = Math.cos(this.psi);
    let u = this.vx * s0 + this.vz * c0, v = this.vx * c0 - this.vz * s0;
    const speed = Math.hypot(this.vx, this.vz);
    const DR = awd ? [0, 1, 2, 3] : fwd ? [0, 1] : [2, 3];
    // speed at the gearbox output: a planetary centre differential averages the axles by their torque shares
    const wd = awd ? () => ((1 - sp) * (this.w[0] + this.w[1]) + sp * (this.w[2] + this.w[3])) / 2 : () => (this.w[DR[0]] + this.w[DR[1]]) / 2;

    // pedals: keys and touch buttons are on/off, a foot is not
    if (speed < 1.0 && inp.brake > 0.5 && inp.throttle < 0.1 && Math.abs(wd()) * R < 0.5) this.reverse = true;
    if (inp.throttle > 0.1) this.reverse = false;
    const thrT = this.reverse ? inp.brake : inp.throttle, brkT = this.reverse ? 0 : inp.brake;
    this.thr += clamp(thrT - this.thr, -dt * 8, dt * (speed < 3 ? 4 : 2.6));
    this.brk += clamp(brkT - this.brk, -dt * 10, dt * 7);
    const throttle = this.thr, brake = this.brk;
    const rs = speed > 1.5 ? Math.atan2(v - this.r * P.b, Math.max(Math.abs(u), 2)) : 0;      // slip angle at the rear axle: how far the tail is out
    // traction control : watches the driven wheels' slip ratio and pulls engine torque (throttle and
    // spark) back when it passes the target; cuts fast, gives it back slowly. 0 off, 1 sport (lets the tail move), 2 full.
    // It only ever takes gas away: nothing here steers or straightens the car.
    const tcT = [0, 0.17, 0.09][this.tc | 0] || 0;
    if (tcT && !this.reverse && speed > 0.8 && !this.lcOn) {
      const sl = Math.max(...DR.map((i) => this.kap[i] || 0)), over = sl - tcT * (1 + 2 * clamp((4 - speed) / 4, 0, 1));   // slip ratios read high when crawling
      // the sport setting also lets the car rotate: it only steps in hard once the slide is big
      const slide = this.tc === 1 ? clamp((Math.abs(rs) - 0.1) / 0.12, 0, 1) : clamp((Math.abs(rs) - 0.075) / 0.12, 0, 1);
      const want = Math.min(over > 0 ? 1 - clamp(over * 5, 0, 0.92) : 1, 1 - slide * 0.85);
      this.tcF += (want - this.tcF) * Math.min(1, dt * (want < this.tcF ? 30 : 3));
    } else this.tcF = 1;
    this.tcOn = this.tcF < 0.93;

    // steering
    const beta = speed > 1.5 ? Math.atan2(v, Math.max(Math.abs(u), 0.5)) : 0;
    const vF = Math.max(speed, 1), srate = 2.4 + 34 / (vF + 10);                 // hands slow down at speed
    this.steer += clamp(-inp.steer - this.steer, -dt * srate * this.quick, dt * srate * this.quick);
    const held = Math.abs(this.steer) > 0.75 && u > 1 && Math.sign(this.steer) === this.digS; if (Math.abs(this.steer) > 0.2) this.digS = Math.sign(this.steer);
    this.dig = held ? Math.min(1, this.dig + dt * 1.9) : Math.max(0, this.dig - dt * 5);
    let aim = this.assist === false ? this.steer * P.maxSteer : steerTo(this, this.steer, v, this.r, P.a, u, speed, S.ap, S.lock);
    this.delta += clamp(aim - this.delta, -dt * 7, dt * 7);
    const delta = this.delta;
    if (!this.inDrift && Math.abs(beta) > 0.12 && speed > 4.5 && u > 0 && Math.abs(rs) > 0.1) this.inDrift = true;
    if (this.inDrift && (Math.abs(beta) < 0.05 && Math.abs(rs) < 0.08 || speed < 3.5 || u <= 0)) this.inDrift = false;
    this.driftAmt += ((this.inDrift ? 1 : 0) - this.driftAmt) * Math.min(1, dt * 6);

    // gearbox, the clutch here is a real one
    const ratioOf = (g) => P.gears[g] * P.final;
    const ratio = () => (this.reverse ? -P.gears[0] * P.final * 1.1 : ratioOf(this.gear));
    const toRpm = 60 / (2 * Math.PI);
    const roadRpm = (g) => Math.abs(wd()) * ratioOf(g) * toRpm;
    this.shiftT -= dt; this.shiftEvent = 0;
    const doShift = (d) => {
      const ng = this.gear + d;
      if (ng < 0 || ng > top || this.clutch > 0 || this.reverse) return false;
      if (d < 0 && roadRpm(ng) > P.rpmLimit + 200) return false;
      this.gear = ng; this.shiftDir = d; this.clutch = d > 0 ? 0.16 : 0.14; this.shiftT = 0.5; this.shiftEvent = d; this.locked = false;
      return true;
    };
    if (this.req) { doShift(this.req); this.req = 0; }
    if (!this.manual && this.shiftT <= 0 && this.clutch <= 0 && !this.reverse) {
      if (this.gear < top && this.rpm > P.rpmLimit - 300 && throttle > 0.3 && roadRpm(this.gear + 1) > P.rpmLimit * 0.5) doShift(1);
      // coasting through a bend is no moment for a lower gear (the drag would pull the tail out), and first is only for
      // crawling or for pulling hard
      else if (this.gear > 0 && roadRpm(this.gear) < P.rpmLimit * 0.36 && roadRpm(this.gear - 1) < P.rpmLimit * 0.85 && speed > 2
        && (throttle > 0.25 || ((Math.abs(this.ay) < 3.5 || roadRpm(this.gear) < P.rpmLimit * 0.2) && (this.gear > 1 || speed < 7)))) doShift(-1);
      else if (this.gear > 0 && speed < 2.5) doShift(-this.gear);                 // nearly stopped: straight to first
    }
    if (this.reverse) this.gear = 0;
    // time spent on the limiter; wheelspin makes the revs bounce off it, so it bleeds away instead of resetting
    this.limT = this.rpm > P.rpmLimit - 450 && throttle > 0.3 ? (this.limT || 0) + dt : Math.max(0, (this.limT || 0) - dt * 0.6);
    if (this.clutch > 0) { this.clutch -= dt; this.engShift = 0; } else this.engShift = Math.min(1, this.engShift + dt * 9);
    // auto clutch for pulling away (no stalling), clutch held in for standing revs (brake + throttle)
    const free = !this.reverse && ((speed < 1 && inp.brake > 0.5 && inp.throttle > 0.1) || this.launchCheck(speed, inp, dt));
    const rpmW = Math.abs(wd() * ratio()) * toRpm;
    // pulling away on full gas the driver lets the engine sing before the clutch bites, or a turbo car would crawl off at idle
    const bite = P.rpmIdle + throttle * throttle * 1500, launch = rpmW < bite + 450 ? clamp((this.rpm - bite - 250) / 1300, 0, 1) : 1;
    const eng = free ? 0 : Math.min(this.engShift, launch);
    const Tpeak = P.torque.reduce((m, q) => Math.max(m, q[1]), 0);
    const Tcap = eng * Tpeak * 1.6;
    if (eng < 0.999) this.locked = this.locked && eng > 0.97;

    // turbo
    if (P.turbo) {
      const tgt = this.alsOn ? Math.max(0.95 * Math.min(1, throttle * 1.5), 0) : throttle * clamp((this.rpm - P.turbo.spool * 0.6) / (P.turbo.spool * 0.6), 0, 1);
      this.boost += (tgt - this.boost) * Math.min(1, dt / (tgt > this.boost ? P.turbo.tau * (this.alsOn ? 0.7 : 1) : 0.15));
    } else this.boost = 1;
    const boostF = P.turbo ? P.turbo.base + (1 - P.turbo.base) * this.boost : 1;

    // brakes: ~1.2 g available, 68 % front; hand brake on the rears
    const Tbt = 1.2 * W * R, TbF = 0.34 * Tbt, TbR = 0.16 * Tbt, Thand = inp.hand ? 0.9 * W * R * 0.5 : 0;
    const NS = 8, h = dt / NS;
    const Nst = [W * P.b / L / 2, W * P.b / L / 2, W * P.a / L / 2, W * P.a / L / 2];
    const WX = [tw, -tw, tw, -tw], WZ = [P.a, P.a, -P.b, -P.b];
    const out = [0, 0], o2 = [0, 0];
    let combSum = 0, rotF = 0, rotR = 0, slF = 0, slR = 0;
    for (let it = 0; it < NS; it++) {
      const sn = Math.sin(this.psi), cs = Math.cos(this.psi);
      u = this.vx * sn + this.vz * cs; v = this.vx * cs - this.vz * sn;
      // the body leans on its springs: a third of the sideways load goes over at once through the links, the rest follows the
      // roll, a moment late and with a small swing, which is what a flick from side to side plays with
      this.rv += ((this.ay - this.rx) * S.w * S.w - 2 * S.z * S.w * this.rv) * h; this.rx += this.rv * h;
      const dLon = P.m * this.ax * hcg / L / 2, dLat = P.m * (0.33 * this.ay + 0.67 * this.rx) * hcg / (2 * tw);
      const N = this.N, rf = S.rollF;
      N[0] = Math.max(40, Nst[0] - dLon - dLat * rf); N[1] = Math.max(40, Nst[1] - dLon + dLat * rf);
      N[2] = Math.max(40, Nst[2] + dLon - dLat * (1 - rf)); N[3] = Math.max(40, Nst[3] + dLon + dLat * (1 - rf));
      // engine
      const comb = this.ecuSub(h, P, LIM, free); combSum += comb;
      this.man += ((free ? throttle : throttle * this.tcF) - this.man) * Math.min(1, h / 0.05);
      const rpm = this.rpm, Tf = frictionTq(LIM.vd, rpm);
      // engine drag control: when the drag of a closed throttle starts to slip the driven tyres, the ECU holds it open a crack
      if (throttle < 0.1) { let kn = 0; for (const i of DR) kn = Math.min(kn, this.kap[i]); const w = inp.hand ? 1 : clamp(1 + (kn + 0.025) / 0.04, S.coast, 1); this.drag += (w - this.drag) * Math.min(1, h * (w < this.drag ? 40 : 6)); } else this.drag = 1;
      let Te = torqueAt(P.torque, rpm) * boostF * this.man * comb * (this.ndOn ? clamp((P.rpmLimit + 90 - rpm) / 180, 0, 1) : 1) - Tf * (1 - this.man * comb) * 0.9 * this.drag;
      if (rpm < P.rpmIdle + 60) Te += Math.min(90, (P.rpmIdle + 60 - rpm) * 0.2);       // idle control
      const rt = ratio();
      const we = this.rpm / toRpm;
      // per-wheel solve
      let Tc = 0;
      if (!this.locked) { const slip = we - wd() * rt; Tc = clamp(slip * 60, -Tcap, Tcap); }
      const wOld = this.w.slice();
      const Tax = Math.abs((this.locked ? Te : Tc) * rt), lsd = (i, k, sh) => { const m = S.pre + k * Tax * sh; return clamp((wOld[i + 1] - wOld[i]) * S.visc, -m, m); };
      const lsF = awd || fwd ? lsd(0, S.lsdF, awd ? 1 - sp : 1) : 0, lsR = fwd ? 0 : lsd(2, S.lsdR, awd ? sp : 1);
      // centre clutch: takes torque from the faster axle to the slower one; the handbrake opens it so the tail can be swung
      const cen = awd && !inp.hand ? clamp(((wOld[2] + wOld[3]) - (wOld[0] + wOld[1])) * 110, -(70 + 0.28 * Tax), 70 + 0.28 * Tax) : 0;
      let Ffwd = 0, Fleft = 0, tq = 0;
      for (let i = 0; i < 4; i++) {
        const front = i < 2, dl = front ? delta : 0, cd = Math.cos(dl), sd = Math.sin(dl);
        const vlon = u - this.r * WX[i], vlat = v + this.r * WZ[i];
        const lon = vlon * cd + vlat * sd, lat = vlat * cd - vlon * sd;
        const D = Math.max(Math.abs(lon), 1.5), tanT = clamp(lat / D, -3, 3);
        // a tyre has to roll a little way before it answers
        this.tl[i] += (tanT - this.tl[i]) * Math.min(1, h * (Math.abs(lon) + 4) / S.sigma); const tA = this.tl[i];
        // the more load on a tyre, the less it grips for each kilo; a wider one minds it less
        const muL = (front ? muF : muR) * clamp(1 - S.kl * (N[i] / (front ? S.n0F : S.n0R) - 1), 0.6, 1.2), sa = front ? S.saF : S.saR, CY = front ? S.cF : S.cR;
        const driven = awd || i === DR[0] || i === DR[1], share = awd ? (front ? 1 - sp : sp) / 2 : 0.5;
        let Td = 0, Ieff = Iw;
        if (driven) {
          if (this.locked) { Td = Te * rt * eta * share; Ieff += Ie * rt * rt * share; }
          else Td = Tc * rt * eta * share;
          Td += (i & 1 ? -1 : 1) * (front ? lsF : lsR) + (front ? cen : -cen) / 2;
        }
        const k0 = (this.w[i] * R - lon) / D;
        tyreF(k0, tA, N[i], muL, out, sa, CY);
        tyreF(k0 + 0.004, tA, N[i], muL, o2, sa, CY); const fp = o2[0];
        tyreF(k0 - 0.004, tA, N[i], muL, o2, sa, CY);
        const Kx = Math.max(0, (fp - o2[0]) / 0.008);
        const den = Ieff + h * R * R * Kx / D;
        let wn = (Ieff * this.w[i] + h * (Td - R * out[0]) + h * R * Kx * (k0 + lon / D)) / den;
        // brakes and rolling resistance as dry friction on the wheel (can stop it, never reverse it)
        let Tb = 0.012 * N[i] * R;
        let bt = brake * (front ? TbF : TbR);
        if (bt > 0 && !front) bt = Math.min(bt, 0.85 * muL * N[i] * R);                        // EBD: rears never lock first
        if (bt > 0 && this.kap[i] < -0.14 && Math.abs(lon) > 2.5) bt *= 0.35;                // ABS
        Tb += bt + (front ? 0 : Thand);
        const dB = Tb * h / den;
        wn = Math.abs(wn) <= dB ? 0 : wn - Math.sign(wn) * dB;
        this.w[i] = wn;
        const kap = (wn * R - lon) / D; this.kap[i] = kap;
        tyreF(kap, tA, N[i], muL, out, sa, CY);
        const flon = out[0] * cd - out[1] * sd, flat = out[0] * sd + out[1] * cd;
        Ffwd += flon; Fleft += flat; tq += WZ[i] * flat - WX[i] * flon;
        if (front) { rotF += wn * h / 2; slF += Math.atan(tanT) / 2; } else { rotR += wn * h / 2; slR += Math.atan(tanT) / 2; }
      }
      // engine / clutch
      const wdN = wd(), weCoupled = wdN * rt;
      if (this.locked) {
        const TcNeed = Te - Ie * (weCoupled - we) / h;
        if (Math.abs(TcNeed) > Tcap * 1.02 || eng < 0.97) { this.locked = false; this.rpm = weCoupled * toRpm; }
        else this.rpm = Math.max(300, weCoupled * toRpm);
      } else {
        let we2 = we + h * (Te - Tc) / Ie;
        // downshift: the gearbox ECU blips the throttle while the clutch is open, so the engine meets the lower gear at
        // road speed instead of yanking the driven wheels (which locks them mid-corner and snaps the tail out)
        if (this.clutch > 0 && this.shiftDir < 0 && weCoupled > we2) we2 += (weCoupled - we2) * Math.min(1, h * 30);
        if (eng > 0.97 && Math.sign(we2 - weCoupled) !== Math.sign(we - wd() * rt) || (eng > 0.97 && Math.abs(we2 - weCoupled) < 2)) { this.locked = true; we2 = weCoupled; }
        this.rpm = Math.max(300, we2 * toRpm);
      }
      // aero drag + body
      const Fd = 0.5 * 1.2 * (P.cda || 0.68) * speed;
      let Fwx = Ffwd * sn + Fleft * cs - this.vx * Fd, Fwz = Ffwd * cs - Fleft * sn - this.vz * Fd;
      this.vx += Fwx / P.m * h; this.vz += Fwz / P.m * h;
      this.r += tq / P.Iz * h;
      this.psi += this.r * h;
      this.x += this.vx * h; this.z += this.vz * h;
      const tl = Math.min(1, h / 0.05);
      this.ax += (Ffwd / P.m - this.ax) * tl; this.ay += (Fleft / P.m - this.ay) * Math.min(1, h / 0.02);
    }
    if (speed < 0.3 && throttle < 0.05 && this.w.every((q) => Math.abs(q) * R < 0.3)) { this.vx *= 0.9; this.vz *= 0.9; this.r *= 0.9; }
    this.combAvg = combSum / NS;
    this.rpm = Math.min(this.rpm, P.rpmLimit + 900); if (!this.ndOn) this.tach = this.rpm;
    this.throttleEff = throttle * this.combAvg * (this.clutch > 0 ? 0 : 1);
    this.freeRev = free;
    const s2 = Math.sin(this.psi), c2 = Math.cos(this.psi);
    this.u = this.vx * s2 + this.vz * c2; this.v = this.vx * c2 - this.vz * s2;
    this.speed = Math.hypot(this.vx, this.vz);
    this.beta = this.speed > 1.5 ? Math.atan2(this.v, Math.max(Math.abs(this.u), 0.5)) : 0;
    this.slipR = slR / NS; this.slipF = slF / NS;
    this.spin = Math.max(0, Math.abs(wd()) * R - Math.abs(this.u));
    this.wheelRot += rotF; this.rearRot += rotR; this.dial(dt, Math.abs(wd()) * R);      // the speedometer reads the driven wheels
  }

  // ======================================================================== drift
  // The first way of driving this game had, and the one that stays: two axles, a driver's hand on the wheel for him, and a controller that carries a slide.
  // Its cars keep their own numbers (P.dr), easier to turn than the road cars.
  drifter() { const P = this.P; if (this.of !== P) { this.of = P; this.dp = Object.assign(Object.create(P), P.dr); } const m = P.mu0 ?? P.mu; this.dp.mu = (m + (P.dr?.mu || 0)) * (P.mu / m); return this.dp; }
  stepDrift(dt, inp) {
    const P = this.drifter();
    const top = P.gears.length - 1;
    const s = Math.sin(this.psi), c = Math.cos(this.psi);
    let u = this.vx * s + this.vz * c;
    let v = this.vx * c - this.vz * s;
    const speed = Math.hypot(this.vx, this.vz);

    // reverse handling (arcade): hold brake at standstill to reverse
    if (speed < 1.0 && inp.brake > 0.5 && inp.throttle < 0.1) this.reverse = true;
    if (inp.throttle > 0.1) this.reverse = false;
    let throttle = inp.throttle, brake = inp.brake;
    if (this.reverse) { throttle = 0; brake = 0; }

    // steering (+ = left)
    const target = -inp.steer;
    const rate = (Math.abs(target) > Math.abs(this.steer) ? 3.6 : 5) * (this.inDrift ? 0.85 : 1);
    this.steer += clamp(target - this.steer, -dt * rate * this.quick, dt * rate * this.quick);
    const beta = speed > 1.5 ? Math.atan2(v, Math.max(Math.abs(u), 0.5)) : 0;
    const footBrake = brake > 0.3 && !inp.hand;
    if (!this.inDrift && !footBrake && Math.abs(beta) > 0.12 && speed > 4.5 && u > 0 && beta * this.r < -0.02) this.inDrift = true;
    if (this.inDrift && (Math.abs(beta) < 0.05 || speed < 3.5 || u <= 0)) this.inDrift = false;
    const drifting = this.inDrift;
    const gasK = clamp((throttle - 0.3) / 0.4, 0, 1), turnK = clamp((Math.abs(this.steer) - 0.5) / 0.35, 0, 1) * clamp((speed - 4) / 4, 0, 1);
    this.looseT = inp.hand && speed > 5 ? LOOSE.hold : Math.max(0, this.looseT - dt);
    // a front-drive car is the other way round: the gas pulls it straight, lifting off keeps the tail out
    const wantL = this.calm || this.reverse || footBrake || speed < 3 ? 0 : inp.hand ? 1 : (P.fwd ? (this.looseT > 0 ? 1 : 1 - gasK) : gasK) * Math.max(this.looseT > 0 ? 1 : 0, drifting ? (P.fwd ? 0.8 : 1) * (1 - LOOSE.opp * clamp(this.steer * sgn(beta) * 1.3 - 0.3, 0, 1)) : 0, P.fwd ? 0 : turnK);
    this.loose += (wantL - this.loose) * Math.min(1, dt * (wantL < this.loose ? LOOSE.off : inp.hand ? 9 : LOOSE.on));
    let lock = P.maxSteer * (1 - 0.5 * clamp((speed - 8) / 40, 0, 1));
    // drift-style lock: steering toward the slide (countersteer) gets the full angle, more the bigger the slide
    if (this.steer * beta > 0) lock += (0.95 - lock) * clamp(Math.abs(beta) / 0.45, 0, 1);
    let delta = this.steer * lock;
    // countersteer assist: front wheels follow the slide
    delta += clamp(beta * 0.08, -0.08, 0.08) * clamp(speed / 10, 0, 1) * (u > 0 ? 1 : 0);
    if (this.assist !== false) delta = steerCap(this.steer, v, this.r, P.a, u, speed, DRIFT_AP * (P.apK || 1) * (this.steer * this.r < 0 && Math.abs(beta) > 0.1 ? 1.6 : 1), Math.max(lock, P.maxSteer));
    delta = clamp(delta, -1.0, 1.0);
    this.delta = delta;

    // loads (simple longitudinal transfer from throttle/brake)
    const W = P.m * G, L = P.a + P.b;
    const tr = (throttle * 0.06 - brake * 0.04) * W;
    const Nf = W * P.b / L - tr, Nr = W * P.a / L + tr;
    const fwd = !!P.fwd, awd = !!P.awd;
    // four-wheel drive: 'sp' is the share of the torque sent to the rear axle. Once the car slides, the centre clutch
    // hands more of it to the rear, so the slide can be held on the throttle; when it grips again all four pull.
    const da = awd ? clamp(this.driftAmt / 0.75, 0, 1) : 0, sp = (P.split || 0.6) + (0.9 - (P.split || 0.6)) * da;
    const Tmax = awd ? P.mu * ((Nf + Nr) * 0.86 * (1 - da) + Nr * 1.12 * da) : P.mu * (fwd ? Nf : Nr);            // traction limit of the driven axle(s)

    // gearbox: clutch-in / rev drop (or blip) / engage
    const ratioOf = (g) => P.gears[g] * P.final;
    const ratio = () => ratioOf(this.gear);
    const k = 60 / (2 * Math.PI * P.R);
    const roadV = u > 0 ? Math.max(u, speed * 0.92) : Math.abs(u);
    const roadRpm = (g) => roadV * k * ratioOf(g);
    this.shiftT -= dt;
    this.shiftEvent = 0;
    const doShift = (d) => {
      const ng = this.gear + d;
      if (ng < 0 || ng > top || this.clutch > 0 || this.reverse) return false;
      if (d < 0 && roadRpm(ng) > P.rpmLimit + 200) return false;        // over-rev protection
      this.spin *= ratioOf(ng) > 0 ? Math.min(1, ratioOf(this.gear) / ratioOf(ng)) : 1;
      this.gear = ng; this.shiftDir = d; this.clutch = d > 0 ? 0.2 : 0.16; this.shiftT = 0.65; this.shiftEvent = d;
      return true;
    };
    if (this.req) { doShift(this.req); this.req = 0; }
    if (!this.manual && this.shiftT <= 0 && this.clutch <= 0 && !this.reverse) {
      if (this.gear < top && this.rpm > P.rpmLimit - 350 && throttle > 0.3 && (roadRpm(this.gear + 1) > P.rpmLimit * 0.5 || (this.limT > 0.35 && roadRpm(this.gear + 1) > P.rpmLimit * 0.33))) doShift(1);
      else if (this.gear > 0 && roadRpm(this.gear) < P.rpmLimit * 0.36 && roadRpm(this.gear - 1) < P.rpmLimit * 0.9 && speed > 2) doShift(-1);
    }
    if (this.reverse) this.gear = 0;
    // time spent on the limiter; wheelspin makes the revs bounce off it, so it bleeds away instead of resetting
    this.limT = this.rpm > P.rpmLimit - 450 && throttle > 0.3 ? (this.limT || 0) + dt : Math.max(0, (this.limT || 0) - dt * 0.6);
    const shifting = this.clutch > 0;
    if (shifting) this.clutch -= dt;

    // ---- engine + ECU rev limiter, integrated at 1 kHz inside the physics step.
    // The ECU compares crank speed with the limit; the cut reaches the cylinders only after the fuel already in the
    // ports (fuel cut, ~1 engine cycle) or the next coil firing (spark cut) is used up; fuel coming back has to wet the
    // port walls again, so the first cycle is lean. Fuel stays off until the engine falls 'hyst' rpm below the limit.
    const LIM = P.lim || LIM0;
    // stationary, brake held + throttle: clutch in, the engine revs free (rev-bouncing on the spot); let go = clutch dump
    const free = !this.reverse && !shifting && ((speed < 1 && brake > 0.5 && throttle > 0.1) || this.launchCheck(speed, inp, dt));
    // let go: clutch dump, the revs go into the tyres
    if (this.freeRev && !free && !shifting) this.spin = clamp(this.rpm / (k * ratio()) - Math.abs(u), 0, 18) * (this.lcWas ? 0.75 : 0.6) * (awd ? 0.45 : 1);   // four driven tyres: the clutch slips more than they do
    this.lcWas = this.lcOn;
    this.freeRev = free;
    let rpmT0 = Math.max(P.rpmIdle + throttle * (this.speed < 1 ? 2500 : 0), (Math.abs(u) + this.spin) * k * ratio());
    // first second after a launch: the clutch slips and keeps the engine near the launch revs
    if (this.alsT > 2.5 && this.gear === 0) rpmT0 = Math.max(rpmT0, this.lcRpm * (0.78 + 0.22 * (this.alsT - 2.5)));
    const NS = 8, h = dt / NS;
    let combSum = 0, TfSum = 0;
    for (let i = 0; i < NS; i++) {
      this.tSim += h;
      const rpm = Math.max(300, this.needle(h, P, !free && this.spin < (this.ndOn ? 10 : 7), throttle)), cyc = 120 / rpm;                 // seconds per 4-stroke cycle
      const lc = this.lcOn, lim = lc ? this.lcRpm : P.rpmLimit, spark = lc || LIM.type !== 'fuel';
      if (this.cmd > 0 && rpm >= lim) { this.cmd = 0; }
      else if (this.cmd === 0 && rpm <= lim - (lc ? 160 : LIM.hyst)) { this.cmd = 1; if (!spark) this.wet = 0.6; }
      let lvl = this.cmd;
      if (LIM.soft > 0 && lvl > 0 && free) lvl *= clamp((lim - rpm) / LIM.soft, 0.15, 1);  // OEM soft cut: drop cylinders progressively
      // transport delay: ring buffer of the command, read 'delay' seconds back
      this.cmdW = (this.cmdW + 1) & 63; this.cmdBuf[this.cmdW] = lvl;
      const delay = spark ? cyc / LIM.ncyl : 0.9 * cyc;
      const back = Math.min(63, Math.round(delay / h));
      const cmdD = this.cmdBuf[(this.cmdW - back + 64) & 63];
      this.wet += (1 - this.wet) * Math.min(1, h / cyc);
      // torque comes in firing by firing
      this.comb += (cmdD * (cmdD > 0 ? this.wet : 1) - this.comb) * Math.min(1, h / (cyc / LIM.ncyl));
      const prevCut = this.cutting;
      this.cutting = this.comb < 0.5;
      if (this.cutting !== prevCut && this.ecuEv.length < 64) this.ecuEv.push([this.tSim, this.cutting ? 0 : 1]);
      const Tf = frictionTq(LIM.vd, rpm);
      this.man += (throttle - this.man) * Math.min(1, h / 0.05);            // manifold filling
      if (free) {
        const Tc = torqueAt(P.torque, rpm) * (P.turbo ? P.turbo.base + (1 - P.turbo.base) * this.boost : 1) * this.man;
        this.rpm += (Tc * this.comb - Tf * (0.35 + 0.65 * (1 - this.comb * this.man))) / LIM.Ie * h * 9.5493;
        if (this.rpm < P.rpmIdle) this.rpm += (P.rpmIdle - this.rpm) * Math.min(1, h * 10);
      } else {
        let rpmT = rpmT0, rr = 14;
        if (shifting) { rr = this.shiftDir > 0 ? 6 : 16; if (this.shiftDir < 0) rpmT += 350; }
        this.rpm += (rpmT - this.rpm) * Math.min(1, h * rr);
      }
      combSum += this.comb; TfSum += Tf;
    }
    const comb = combSum / NS, TfAvg = TfSum / NS;
    this.combAvg = comb;
    const fire = !shifting && !free;

    // drive
    let drive = 0;
    if (P.turbo) {
      const tgt = this.alsOn ? Math.max(0.95 * Math.min(1, throttle * 1.5), 0) : throttle * Math.max(0, Math.min(1, (this.rpm - P.turbo.spool * 0.6) / (P.turbo.spool * 0.6)));
      this.boost += (tgt - this.boost) * Math.min(1, dt / (tgt > this.boost ? P.turbo.tau * (this.alsOn ? 0.7 : 1) : 0.15));
    } else this.boost = 1;
    const engTq = torqueAt(P.torque, this.rpm) * (P.turbo ? P.turbo.base + (1 - P.turbo.base) * this.boost : 1);
    if (this.reverse) drive = -inp.brake * 3800;
    else if (fire) {
      // fuel on: the usual net torque; fuel off with the throttle open: friction drags the car (engine braking)
      const net = throttle * engTq * comb * (this.ndOn ? clamp((P.rpmLimit + 90 - this.rpm) / 180, 0, 1) : 1) - (1 - comb) * TfAvg * Math.min(1, throttle * 2);
      drive = net * ratio() * 0.86 / P.R * (this.shiftT > 0.42 ? 0.6 + 0.4 * (0.65 - this.shiftT) / 0.23 : 1);
    }
    this.throttleEff = fire ? throttle * comb : 0;
    let Fx;
    // wheelspin settles to a level set by how much the drive exceeds traction (no runaway)
    const ar0 = Math.atan2(v - this.r * P.b, Math.max(Math.abs(u), 3));
    const excess = drive / Tmax - 0.85;
    let spinT = clamp(excess * 14, 0, 22) + (fire ? throttle * comb * (Math.min(1, Math.abs(ar0)) * 4 + (P.fwd ? 0 : LOOSE.spin * this.loose)) : 0);
    if (free) { spinT = 0; this.spin = 0; }
    if (spinT > this.spin) this.spin += (spinT - this.spin) * Math.min(1, dt * 4.5);
    else {
      // spinning wheels without drive: tyre friction + engine drag stop wheels and engine (reflected inertia)
      const rt = ratio(), Irefl = LIM.Ie * rt * rt + 2.4;
      const aDec = (Tmax * P.R + TfAvg * rt * 0.86) / Irefl * P.R;
      const expo = (this.spin - spinT) * Math.min(1, dt * 3);
      if (throttle < 0.12 && !inp.hand) this.spin *= Math.exp(-dt * 7);      // no drive: the tyres find the road again quickly
      this.spin -= Math.max(expo, Math.min(this.spin - spinT, aDec * dt * (1 - comb)));
    }
    Fx = Math.min(drive, Tmax * 0.95);
    this.rpm = Math.min(this.rpm, P.rpmLimit + 700); if (!this.ndOn) this.tach = this.rpm;

    // brakes
    let Fb = 0;
    if (brake > 0 && Math.abs(u) > 0.3) Fb = -sgn(u) * brake * P.mu * W * 0.85;
    let FxR = awd ? Fx * sp : fwd ? 0 : Fx, FxF = awd ? Fx * (1 - sp) : fwd ? Fx : 0;
    // handbrake
    // rear lateral grip fades smoothly with drive force and wheelspin -> throttle sets the angle
    const util = clamp(Fx / Tmax, 0, 1), spinF = clamp(this.spin / 9, 0, 1);
    // rear-drive: the rear lets go with power; front-drive: the rear stays planted, the front washes out instead
    // lateral grip uses the throttle weight shift only; braking shares the tyres' grip equally front and rear
    const trL = throttle * 0.06 * W, NrL = W * P.a / L + trL, NfL = W * P.b / L - trL;
    const bk = brake > 0 && !inp.hand && !this.reverse ? Math.sqrt(Math.max(0.25, 1 - (brake * 0.8) ** 2)) : 1;
    const utR = clamp(Fx * sp / (P.mu * Nr), 0, 1), utF = clamp(Fx * (1 - sp) / (P.mu * Nf), 0, 1), spS = spinF * spinF * (3 - 2 * spinF);
    let Dr = (awd ? P.mu * NrL * Math.sqrt(1 - 0.42 * utR * utR) * (1 - 0.40 * spS) : fwd ? P.mu * NrL : P.mu * NrL * Math.sqrt(1 - 0.4 * util * util) * (1 - 0.42 * spinF * spinF * (3 - 2 * spinF))) * bk;
    if (inp.hand) {
      Dr *= 0.25;
      if (awd) { FxF *= 0.35; FxR = 0; }          // the centre clutch opens with the handbrake, as rally cars do
      if (Math.abs(u) > 0.5) FxR += -sgn(u) * (awd ? P.mu * Nr : Tmax) * 0.55;
      this.spin = 0;
    }
    const Df = (awd ? P.mu * NfL * Math.sqrt(1 - 0.35 * utF * utF) * (1 - 0.14 * spS) : fwd ? P.mu * NfL * Math.sqrt(1 - 0.45 * util * util) * (1 - 0.3 * spinF) : P.mu * NfL) * bk * ARC_F;
    Dr *= ARC_R * (1 - LOOSE.fade * this.loose * (1 - LOOSE.deep * clamp((Math.abs(beta) - 0.75) / 0.45, 0, 1)));

    // tyre slip angles in tyre frames
    const vfl = v + this.r * P.a;
    const cd = Math.cos(delta), sd = Math.sin(delta);
    const latF = vfl * cd - u * sd, lonF = u * cd + vfl * sd;
    const af = Math.atan2(latF, Math.max(Math.abs(lonF), 2.5));
    const latR = v - this.r * P.b;
    const ar = Math.atan2(latR, Math.max(Math.abs(u), 2.5));
    const Fyf = -tire(af, Df, 8);
    const Fyr = -tire(ar, Dr, 9.5);          // the rear tyres are the stiffer pair: the tail follows instead of swinging out
    this.slipF = af; this.slipR = ar;

    // body forces
    let Ffwd = FxR + Fb - Fyf * sd + FxF * cd;
    let Fleft = Fyf * cd + Fyr + FxF * sd;
    let tq = P.a * Fyf * cd - P.b * Fyr + P.a * FxF * sd;

    // world-frame force
    let Fwx = Ffwd * s + Fleft * c;
    let Fwz = Ffwd * c - Fleft * s;

    // ---- the drift controller
    const velAng = Math.atan2(this.vx, this.vz);
    let pathRate = 0;
    if (this.prevVelAng !== undefined && speed > 2) {
      let d = velAng - this.prevVelAng;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      pathRate = d / dt;
    }
    this.prevVelAng = velAng;
    // off the gas (and off the handbrake) the slide is over: the tail comes back in line at its own pace instead of
    // swinging further out. Nothing of this acts while there is gas on.
    const off = !this.reverse && !inp.hand && throttle < 0.12 && u > 2 ? 1 : 0;
    this.lift += (off - this.lift) * Math.min(1, dt * (off ? LOOSE.lag : 25));
    this.driftAmt += ((drifting ? (fwd ? 0.25 : awd ? 0.75 : 1) : 0) - this.driftAmt) * Math.min(1, dt * 6);
    if (this.driftAmt > 0.05) {
      const sd2 = sgn(beta), st = this.steer;
      const into = -st * sd2;
      // no target angle: only damp how fast the angle changes, and a soft stop from about 53 deg on
      tq += P.Iz * 2.5 * (clamp(pathRate, -3, 3) - this.r) * this.driftAmt;
      const ab = Math.abs(beta);
      if (ab > LOOSE.s0) tq += sd2 * (ab - LOOSE.s0) * P.Iz * LOOSE.sk;
      // keep momentum: soften force component that opposes velocity
      if (speed > 1) {
        const ex = this.vx / speed, ez = this.vz / speed;
        const par = Fwx * ex + Fwz * ez;
        if (par < 0) {
          const keep = 1 - this.driftAmt * (LOOSE.k0 + LOOSE.k1 * throttle);
          Fwx -= par * ex * (1 - keep); Fwz -= par * ez * (1 - keep);
        }
        const grip = P.m * 0.6 * this.driftAmt * (0.3 + 0.7 * clamp(into, 0, 1));
        Fwx += -sd2 * grip * ez; Fwz += -sd2 * grip * -ex;
        if (throttle > 0.05) {
          const push = throttle * comb * P.m * LOOSE.push * this.driftAmt;
          Fwx += ex * push; Fwz += ez * push;
        }
      }
    }
    if (this.lift > 0.02 && speed > 3) {
      // measured at the rear axle: a tight, slow turn also points the car across its path, but there the tail is not sliding
      const rs = Math.atan2(v - this.r * P.b, Math.max(u, 1)), k = this.lift * clamp((Math.abs(rs) - 0.09) / 0.12, 0, 1), help = this.steer * beta > 0 ? 1.35 : 1;      // countersteering brings it back sooner
      // yaw rate that takes the angle out at an easy pace, on top of the turn the car is making
      const want = clamp(pathRate, -2, 2) + clamp(rs * LOOSE.take * help, -1.3, 1.3);
      tq += (want - this.r) * P.Iz * LOOSE.gain * k;
    }
    if (speed < 4) tq -= this.r * P.Iz * 3 * (1 - speed / 4);
    // braking (foot brake, not the hand brake): the car tracks its steering instead of swapping ends
    if (brake > 0.05 && !inp.hand && u > 2 && !this.reverse) {
      const rMax = 0.8 * P.mu * bk * G / Math.max(u, 3), rRef = clamp(u * Math.tan(delta) / L, -rMax, rMax);
      tq += (rRef - this.r) * P.Iz * 14 * brake * (1 - this.driftAmt * 0.5);
      if (Math.abs(beta) > 0.05) tq -= sgn(beta) * Math.min(1, Math.abs(beta) * 4) * P.Iz * 1.5 * brake * (1 - this.driftAmt);
    }

    // world integration
    const drag = 0.43 * speed + 14;
    Fwx -= this.vx * drag; Fwz -= this.vz * drag;
    this.vx += Fwx / P.m * dt;
    this.vz += Fwz / P.m * dt;
    this.r += tq / P.Iz * dt;
    this.r = clamp(this.r, -4.5, 4.5);
    this.psi += this.r * dt;
    if (Math.hypot(this.vx, this.vz) < 0.25 && throttle < 0.05 && !this.reverse) {
      this.vx *= 0.8; this.vz *= 0.8; this.r *= 0.8;
    }
    this.x += this.vx * dt;
    this.z += this.vz * dt;

    // outputs
    const s2 = Math.sin(this.psi), c2 = Math.cos(this.psi);
    this.u = this.vx * s2 + this.vz * c2;
    this.v = this.vx * c2 - this.vz * s2;
    this.speed = Math.hypot(this.vx, this.vz);
    this.beta = this.speed > 1.5 ? Math.atan2(this.v, Math.max(Math.abs(this.u), 0.5)) : 0;
    const spinV = this.spin * (this.reverse ? -1 : 1);
    this.wheelRot += (this.u + (fwd || awd ? spinV : 0)) / P.R * dt;
    this.rearRot += (this.u + (fwd ? 0 : spinV)) / P.R * dt; this.dial(dt, Math.abs(this.u + spinV));
  }

  // circle obstacles [{x,z,r}], bounds {x0,x1,z0,z1}; returns impact speed
  // Arcade-racer contacts (NFSU2 feel): only the part of the velocity going into the obstacle is reflected (with a
  // little bounce); along the wall the car keeps nearly all its speed, so a glancing touch is a scrape, not a stop.
  // Circles that carry a 'body' (traffic) take an impulse by mass ratio and get knocked away.
  collide(obs, B, wall = null) {
    const s = Math.sin(this.psi), c = Math.cos(this.psi), m1 = this.P.m;
    let hit = 0;
    const hitBodies = new Set();
    for (const off of [1.25, 0, -1.25]) {
      const cx = this.x + s * off, cz = this.z + c * off, cr = 0.95;
      const push = (nx, nz, pen, o) => {
        const body = o && o.body;
        if (body && !hitBodies.has(body)) {
          // two bodies: positional split and an impulse along the normal
          const m2 = body.m || 1300, inv = 1 / m1 + 1 / m2, fr = (1 / m1) / inv;
          this.x += nx * pen * fr; this.z += nz * pen * fr;
          body.x -= nx * pen * (1 - fr); body.z -= nz * pen * (1 - fr);
          const rvn = (this.vx - (body.vx || 0)) * nx + (this.vz - (body.vz || 0)) * nz;
          if (rvn >= 0) return;
          hitBodies.add(body);
          const e = 0.25, j = -(1 + e) * rvn / inv;
          this.vx += j / m1 * nx; this.vz += j / m1 * nz;
          // friction along the contact, mild
          const tx = -nz, tz = nx, rvt = (this.vx - (body.vx || 0)) * tx + (this.vz - (body.vz || 0)) * tz, jt = -Math.sign(rvt) * Math.min(Math.abs(rvt) / inv, 0.3 * j);
          this.vx += jt / m1 * tx; this.vz += jt / m1 * tz;
          if (body.knock) body.knock(-(j * nx + jt * tx), -(j * nz + jt * tz), cx - nx * cr, cz - nz * cr);
          this.r += off * rvn * 0.05 * (nx * c - nz * s) * (m2 / (m1 + m2));
          hit = Math.max(hit, -rvn * Math.min(1, m2 / m1));
          this.spin *= 0.9;
          return;
        }
        this.x += nx * pen; this.z += nz * pen;
        const vn = this.vx * nx + this.vz * nz;
        if (vn >= 0) return;
        hit = Math.max(hit, -vn);
        const e = 0.18 + 0.12 * Math.min(1, -vn / 15), jn = -(1 + e) * vn;
        this.vx += jn * nx; this.vz += jn * nz;
        // scrape: tangential speed loses only a little (Coulomb friction on the impulse)
        const tx = -nz, tz = nx, vt = this.vx * tx + this.vz * tz, dv = Math.min(Math.abs(vt), 0.18 * jn);
        this.vx -= Math.sign(vt) * dv * tx; this.vz -= Math.sign(vt) * dv * tz;
        // the hit turns the car away from the wall a little
        this.r += off * vn * 0.06 * (nx * c - nz * s);
        if (-vn > 8) this.r *= 0.85;
        this.spin *= 0.85;
      };
      for (const o of obs) {
        const dx = cx - o.x, dz = cz - o.z, d = Math.hypot(dx, dz), m = o.r + cr;
        if (d < m && d > 1e-4) push(dx / d, dz / d, m - d, o);
      }
      if (B) {
        if (cx < B.x0 + cr) push(1, 0, B.x0 + cr - cx);
        if (cx > B.x1 - cr) push(-1, 0, cx - (B.x1 - cr));
        if (cz < B.z0 + cr) push(0, 1, B.z0 + cr - cz);
        if (cz > B.z1 - cr) push(0, -1, cz - (B.z1 - cr));
      }
      if (wall) { const w = wall(cx, cz, cr, off); if (w) push(w[0], w[1], w[2]); }
    }
    return hit;
  }
}
