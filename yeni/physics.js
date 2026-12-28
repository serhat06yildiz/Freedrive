// One car, two set-ups: realistic (as it left the factory) and drift (prepared for sliding). Four tyres with combined slip.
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
// Let go, the wheels stand straight; in the drift set-up caster turns them towards the way the car goes (car.free).
const REAL_MU = 1.14;
const DRIFT = { lock: 1.06, muF: 1.2, muR: 1.38, muAwd: 1.32, muFwd: 1.05, lose: 0.24, s0: 1.4, saR: 0.15, cR: 1.25, tq: 1.25, cast: 0.94, hold: 0.03, castT: 11, damp: 4.6, foot: 0.75, wind: 0.16, loose: 0.15 };
function steerTo(car, steer, v, r, a, u, speed, ap, maxLock) {
  if (u < 1) return steer * maxLock;
  const thv = Math.atan2(v + r * a, Math.max(u, 1.5)), open = clamp((9 - speed) / 5, 0, 1), fast = clamp((speed - 16) / 16, 0, 1);
  const first = ap[0] * (1 - 0.3 * fast), apE = first + (ap[1] * (1 - 0.06 * fast) - first + DRIFT.wind * car.out) * car.dig, base = clamp(car.free, -maxLock, maxLock);
  const hi = clamp(thv + apE, 0.03, maxLock), lo = clamp(thv - apE, -maxLock, -0.03), z = Math.min(1, Math.abs(base) * 6);      // in a slide 'straight on' is no limit any more
  const HI = hi + (clamp(thv + apE, -maxLock, maxLock) - hi) * z, LO = lo + (clamp(thv - apE, -maxLock, maxLock) - lo) * z;
  const capHi = Math.max(base, HI + (maxLock - HI) * open), capLo = Math.min(base, LO + (-maxLock - LO) * open);
  return steer >= 0 ? base + steer * (capHi - base) : base - steer * (capLo - base);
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
  setParams(P) { this.P = P; this.gear = 0; this.rpm = P.rpmIdle; this.w = null; this.S = null; this.ndOn = false; this.tach = this.rpm; }

  reset(x, z, psi) {
    Object.assign(this, {
      x, z, psi, vx: 0, vz: 0, r: 0, steer: 0, gear: 0, rpm: (this.P || CAR).rpmIdle,
      spin: 0, cut: 0, cutting: false, shiftT: 0, u: 0, v: 0, beta: 0, speed: 0,
      slipR: 0, slipF: 0, tcF: 1, tcOn: false, delta: 0, wheelRot: 0, rearRot: 0, reverse: false,
      w: null, throttleEff: 0, comb: 1, cmd: 1, cmdBuf: new Float32Array(64), cmdW: 0, wet: 1, man: 0, freeRev: false, ecuEv: [], tSim: 0, boostLift: 0, driftAmt: 0, prevVelAng: undefined, inDrift: false, clutch: 0, shiftDir: 0, shiftEvent: 0, req: 0, boost: 0, limT: 0, lcOn: false, lcRpm: 0, alsOn: false, alsT: 0, lift: 0, drag: 1,
      nd: 0, ndV: 0, ndOn: false, tach: (this.P || CAR).rpmIdle, dig: 0, digS: 0, free: 0, out: 0, smear: 0, lifted: 0, flat: 0, kick: 0, kickT: 0, S: null, tl: null, rx: 0, rv: 0, wv: 0,
    });
  }

  // Both ways of driving run on the same four tyres and the same car; what differs is how the car is set up.
  //   realistic: the road car as it left the factory (P.ch). Nothing steers, catches or straightens it but the driver.
  //   drift:     the same car prepared for sliding, as people really build them: 60 degrees of lock, grippy front tyres, rear
  //              tyres that let go gently, a locked differential, a hydraulic handbrake. The front wheels run into opposite
  //              lock by their own caster when the wheel is let go, and a light damping of the swing stands in for the feel
  //              of a real seat. There is no target angle: too much gas and too little lock, and it spins.
  setup() {
    const P = this.P, d = this.mode !== 'real'; if (this.S && this.S.P === P && this.S.d === d) return this.S; const c = P.ch || {};
    const base = (w) => 3400 * w / 225, saF = c.saF || 0.13, saR = c.saR || 0.13, D = DRIFT;
    return this.S = d ? {
      P, d, lock: D.lock, ap: [0.15, 0.27], muF: REAL_MU * D.muF, muR: REAL_MU * (P.fwd ? D.muFwd : P.awd ? D.muAwd : D.muR), n0F: base(235), n0R: base(245), saF: 0.155, saR: D.saR, cF: 1.35, cR: D.cR, kl: 0.1,
      rollF: 0.56, w: c.w || 11, z: 0.62, lsdF: P.fwd ? 0.5 : 0.35, lsdR: 0.9, pre: 220, visc: 420, split: 0.88, tq: P.fwd ? 1 : D.tq, sigma: 0.32, lose: P.fwd ? 0.42 : D.lose, coast: 0.3,
    } : {
      P, d, lock: P.maxSteer, ap: [0.885 * saF, 1.24 * saF], muF: REAL_MU, muR: REAL_MU, n0F: base(c.wF || 225), n0R: base(c.wR || 225), saF, saR, cF: 1.45, cR: 1.45, kl: 0.14,
      rollF: c.rollF || 0.57, w: c.w || 11, z: 0.6, lsdF: c.lsdF ?? 0.3, lsdR: c.lsdR ?? 0.35, pre: c.pre ?? 50, visc: 250, split: c.split || 0.6, tq: 1, sigma: 0.38, coast: c.coast ?? 0.4,
    };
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
    this.thr += clamp(thrT - this.thr, -dt * 8, dt * (S.d || speed < 3 ? 4 : 2.6));
    this.brk += clamp(brkT - this.brk, -dt * 10, dt * 7);
    const throttle = this.thr, brake = this.brk;
    if (S.d) {
      // the drift car's rear tyres hold until they are made to let go, by the handbrake, by wheelspin or by sheer angle; then
      // the tread smears and slides on with less grip until it has rolled clean for a moment
      const k = P.fwd ? 0 : Math.max(this.kap[2], this.kap[3]), sl = Math.max(Math.hypot(Math.min(this.kap[2], 0) / 0.11, (this.tl[2] + this.tl[3]) / 2 / S.saR), Math.hypot(Math.max(k, 0) / 0.11, (this.tl[2] + this.tl[3]) / 2 / S.saR));
      const want = speed > 2 && !this.calm ? clamp((sl - DRIFT.s0) / 1.2, 0, 1) : 0; this.smear += (want - this.smear) * Math.min(1, dt * (want > this.smear ? 9 : 1.6));
      // a stab of the gas with the wheel turned is a kick of the clutch: the engine flares for a moment and drops in with all its weight
      // (so is full lock held with the gas down for most of a second at town speed)
      const bend = Math.abs(this.steer) > 0.6 && speed > 7 && !this.reverse && !this.calm && !this.inDrift && !P.fwd;
      this.flat = bend && inp.throttle > 0.9 && speed < 25 ? this.flat + dt : 0;
      if (inp.throttle > 0.4) this.lifted = Math.max(0, this.lifted - dt); else this.lifted = 0.35;
      if (bend && this.kick <= 0 && this.kickT <= 0 && ((inp.throttle > 0.4 && this.lifted > 0) || this.flat > 0.65)) { this.kick = 0.2; this.kickT = 0.9; }
      this.kick = Math.max(0, this.kick - dt); this.kickT = Math.max(0, this.kickT - dt);
    }
    const rs = speed > 1.5 ? Math.atan2(v - this.r * P.b, Math.max(Math.abs(u), 2)) : 0;      // slip angle at the rear axle: how far the tail is out
    // traction control (realistic set-up only): watches the driven wheels' slip ratio and pulls engine torque (throttle and
    // spark) back when it passes the target; cuts fast, gives it back slowly. 0 off, 1 sport (lets the tail move), 2 full.
    // It only ever takes gas away: nothing here steers or straightens the car.
    const tcT = S.d ? 0 : [0, 0.17, 0.09][this.tc | 0] || 0;
    if (tcT && !this.reverse && speed > 0.8 && !this.lcOn) {
      const sl = Math.max(...DR.map((i) => this.kap[i] || 0)), over = sl - tcT * (1 + 2 * clamp((4 - speed) / 4, 0, 1));   // slip ratios read high when crawling
      // the sport setting also lets the car rotate: it only steps in hard once the slide is big
      const slide = this.tc === 1 ? clamp((Math.abs(rs) - 0.1) / 0.12, 0, 1) : clamp((Math.abs(rs) - 0.075) / 0.12, 0, 1);
      const want = Math.min(over > 0 ? 1 - clamp(over * 5, 0, 0.92) : 1, 1 - slide * 0.85);
      this.tcF += (want - this.tcF) * Math.min(1, dt * (want < this.tcF ? 30 : 3));
    } else if (S.d && !this.lcOn && !this.reverse) {
      // drift: a button is a foot to the floor, a driver feathers it. The wheels spin as fast as the slide needs, not as fast as they can
      const over = Math.abs(wd()) * R - Math.abs(u) - Math.max(DRIFT.foot * speed, 7);      // m/s
      const want = over > 0 ? 1 - clamp(over * 0.1, 0, 0.75) : 1; this.tcF += (want - this.tcF) * Math.min(1, dt * (want < this.tcF ? 12 : 5));
    } else this.tcF = 1;
    this.tcOn = !S.d && this.tcF < 0.93;

    // steering
    const beta = speed > 1.5 ? Math.atan2(v, Math.max(Math.abs(u), 0.5)) : 0;
    const vF = Math.max(speed, 1), srate = S.d ? (Math.abs(inp.steer) > 0.05 ? 4.2 : 5.5) : 2.4 + 34 / (vF + 10);                 // hands slow down at speed
    this.steer += clamp(-inp.steer - this.steer, -dt * srate, dt * srate);
    const held = Math.abs(this.steer) > 0.75 && u > 1 && Math.sign(this.steer) === this.digS; if (Math.abs(this.steer) > 0.2) this.digS = Math.sign(this.steer);
    this.dig = held ? Math.min(1, this.dig + dt * 1.9) : Math.max(0, this.dig - dt * 5);
    // caster: with the wheel let go the front tyres trail round towards the way the front of the car goes, most of the way and not at once
    const slid = S.d && u > 1 ? clamp((Math.abs(rs) - 0.1) / 0.14, 0, 1) * clamp((speed - 3) / 4, 0, 1) : 0;
    this.out = slid;
    // (on the gas a driver leaves them a few degrees short of it, which is what carries the slide)
    const thv = Math.atan2(v + this.r * P.a, Math.max(u, 1.5));
    this.free += ((thv * DRIFT.cast - Math.sign(rs) * Math.min(DRIFT.hold * clamp(throttle * 1.4, 0, 1), Math.abs(thv))) * slid - this.free) * Math.min(1, dt * DRIFT.castT);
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
    const roadRpm = (g) => (S.d ? Math.max(Math.abs(u), speed * 0.9) / R : Math.abs(wd())) * ratioOf(g) * toRpm;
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
      if (this.gear < top && this.rpm > P.rpmLimit - 300 && throttle > 0.3 && roadRpm(this.gear + 1) > P.rpmLimit * (S.d && this.inDrift ? 0.45 : 0.5)) doShift(1);
      // coasting through a bend is no moment for a lower gear (the drag would pull the tail out), and first is only for
      // crawling or for pulling hard
      else if (this.gear > 0 && roadRpm(this.gear) < P.rpmLimit * (S.d && this.inDrift && throttle > 0.5 ? 0.42 : 0.36) && roadRpm(this.gear - 1) < P.rpmLimit * (S.d && this.inDrift ? 0.64 : 0.85) && speed > 2
        && (throttle > 0.25 || ((Math.abs(this.ay) < 3.5 || roadRpm(this.gear) < P.rpmLimit * 0.2) && (this.gear > 1 || speed < 7)))) doShift(-1);
      else if (this.gear > 0 && speed < 2.5) doShift(-this.gear);                 // nearly stopped: straight to first
    }
    if (this.reverse) this.gear = 0;
    // time spent on the limiter; wheelspin makes the revs bounce off it, so it bleeds away instead of resetting
    this.limT = this.rpm > P.rpmLimit - 450 && throttle > 0.3 ? (this.limT || 0) + dt : Math.max(0, (this.limT || 0) - dt * 0.6);
    if (this.clutch > 0) { this.clutch -= dt; this.engShift = 0; } else this.engShift = Math.min(1, this.engShift + dt * 9);
    // auto clutch for pulling away (no stalling), clutch held in for standing revs (brake + throttle); the drift car's
    // handbrake opens it too, so that the engine stays on song
    const hyd = S.d && inp.hand && speed > 1.5 && !this.reverse;
    const free = !this.reverse && ((speed < 1 && inp.brake > 0.5 && inp.throttle > 0.1) || this.launchCheck(speed, inp, dt));
    const rpmW = Math.abs(wd() * ratio()) * toRpm;
    // pulling away on full gas the driver lets the engine sing before the clutch bites, or a turbo car would crawl off at idle
    const bite = P.rpmIdle + throttle * throttle * (S.d ? 2600 : 1500), launch = rpmW < bite + 450 ? clamp((this.rpm - bite - 250) / 1300, 0, 1) : 1;
    if (hyd || this.kick > 0) this.engShift = 0; else if (S.d && this.smear > 0.3 && this.clutch <= 0) this.engShift = Math.min(1, this.engShift + dt * 14);
    const eng = free ? 0 : Math.min(this.engShift, launch);
    const Tpeak = P.torque.reduce((m, q) => Math.max(m, q[1]), 0) * S.tq;
    const Tcap = eng * Tpeak * 1.6;
    if (eng < 0.999) this.locked = this.locked && eng > 0.97;

    // turbo
    if (P.turbo) {
      const tgt = this.alsOn ? Math.max(0.95 * Math.min(1, throttle * 1.5), 0) : throttle * clamp((this.rpm - P.turbo.spool * 0.6) / (P.turbo.spool * 0.6), 0, 1);
      this.boost += (tgt - this.boost) * Math.min(1, dt / (tgt > this.boost ? P.turbo.tau * (this.alsOn ? 0.7 : 1) : 0.15));
    } else this.boost = 1;
    const boostF = (P.turbo ? P.turbo.base + (1 - P.turbo.base) * this.boost : 1) * S.tq;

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
      const lsF = awd || fwd ? lsd(0, S.lsdF, awd ? 1 - sp : 1) : 0, lsR = fwd ? (S.d ? 0 : 0) : lsd(2, S.lsdR, awd ? sp : 1);
      // centre clutch: takes torque from the faster axle to the slower one; the handbrake opens it so the tail can be swung
      const cen = awd && !inp.hand ? clamp(((wOld[2] + wOld[3]) - (wOld[0] + wOld[1])) * 110, -(70 + 0.28 * Tax), 70 + 0.28 * Tax) * (S.d ? 0.25 : 1) : 0;
      let Ffwd = 0, Fleft = 0, tq = 0;
      for (let i = 0; i < 4; i++) {
        const front = i < 2, dl = front ? delta : 0, cd = Math.cos(dl), sd = Math.sin(dl);
        const vlon = u - this.r * WX[i], vlat = v + this.r * WZ[i];
        const lon = vlon * cd + vlat * sd, lat = vlat * cd - vlon * sd;
        const D = Math.max(Math.abs(lon), 1.5), tanT = clamp(lat / D, -3, 3);
        // a tyre has to roll a little way before it answers
        this.tl[i] += (tanT - this.tl[i]) * Math.min(1, h * (Math.abs(lon) + 4) / S.sigma); const tA = this.tl[i];
        // the more load on a tyre, the less it grips for each kilo; a wider one minds it less
        const muL = (front ? muF : S.d ? muR * (1 - S.lose * this.smear) : muR) * clamp(1 - S.kl * (N[i] / (front ? S.n0F : S.n0R) - 1), 0.6, 1.2), sa = front ? S.saF : S.saR, CY = front ? S.cF : S.cR;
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
      // drift: the swing of the tail is damped a little, whichever way it goes. It does not choose an angle and does not bring the car back
      if (S.d && speed > 3) tq += (clamp(this.ay / Math.max(speed, 5), -1.8, 1.8) - this.r) * P.Iz * DRIFT.damp * slid * (1 - DRIFT.loose * clamp(this.steer * Math.sign(rs) * 1.3, 0, 1));      // rather less of it while the driver throws the car over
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
        if (hyd || this.kick > 0) we2 += (Math.max(P.rpmLimit * (this.kick > 0 ? 0.88 : 0.62), speed / R * ratioOf(this.gear) * toRpm) / toRpm - we2) * Math.min(1, h * (this.kick > 0 ? 18 : 7));      // ... and holds the revs behind the handbrake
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
