// The two ways of driving. Drift: bicycle model with combined slip; in a slide the wheel commands how the angle changes.
// Realistic: four tyres (stepReal).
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

// progressive tyre: peak near 16-19 deg, gentle fall-off after (predictable breakaway)
function tire(alpha, D, B) {
  return D * Math.sin(1.4 * Math.atan(B * alpha));
}

// realistic tyre: combined slip, normalised to peak slip ratio 0.11 and peak slip angle ~7.4 deg; sliding friction
// settles near 78 % of peak (magic formula shape, C = 1.45, peak at s = 1)
const MF_C = 1.45, MF_B = Math.tan(Math.PI / (2 * 1.45));
// Longitudinally a road tyre loses much less past its peak than sideways (~0.88 of peak at full wheelspin versus
// ~0.76 sliding sideways), so the shape factor blends from C = 1.3 (pure drive/brake slip) to 1.45 (pure side slip).
const MF_CX = 1.3, MF_BX = Math.tan(Math.PI / (2 * 1.3));
function tyreF(kappa, tanA, N, mu, out) {
  const sx = kappa / 0.11, sy = tanA / 0.13, sl = Math.hypot(sx, sy);
  if (sl < 1e-7) { out[0] = 0; out[1] = 0; return out; }
  const wx = sx * sx / (sl * sl), C = MF_C + (MF_CX - MF_C) * wx, B = MF_B + (MF_BX - MF_B) * wx;
  const F = mu * N * Math.sin(C * Math.atan(B * sl));
  out[0] = F * sx / sl; out[1] = -F * sy / sl;
  return out;
}

// Friction + pumping torque at open throttle (Nm), textbook SI-engine fmep correlation scaled for modern engines.
// fmep[bar] = 0.97 + 0.15 N + 0.05 N^2 (N in 1000 rpm);  T = fmep * Vd / (4 pi)
export function frictionTq(vd, rpm) { const n = rpm / 1000; return 0.8 * (0.97 + 0.15 * n + 0.05 * n * n) * 1e5 * vd * 1e-3 / (4 * Math.PI); }
const LIM0 = { type: 'fuel', hyst: 200, Ie: 0.18, vd: 2.0, soft: 0, ncyl: 4 };

// Steering for on/off buttons, keys and the sliding wheel. The front wheels work from the direction in which the front of
// the car is really going: that is where they point by themselves when the tail is out and the wheel is let go (caster:
// they run into opposite lock on their own), and the driver's hand adds an angle to either side of it.
//   first: what a touch gives at once, a little short of the tyre's best angle, so a flick of a lane stays calm
//   dig:   while the wheel is held over it winds on, up to the best angle and a little past it: the tyre gives all it has,
//          and asked for more the nose starts to push wide
export const STEER_AP = { drift: [0.15, 0.285], real: [0.115, 0.148] };
// arcade cornering grip for the drift model (NFSU2-like: well above a road car), the front a touch more so the nose
// bites instead of washing wide; the realistic model runs sticky performance road tyres
const ARC_F = 1.3, ARC_R = 1.42, REAL_MU = 1.17, FRONT_K = 1.0;
function steerTo(car, steer, v, r, a, u, speed, ap, k, maxLock, bias) {
  if (u < 1) return steer * maxLock;
  const thv = Math.atan2(v + r * a, Math.max(u, 1.5)), open = clamp((9 - speed) / 5, 0, 1), fast = clamp((speed - 16) / 16, 0, 1);
  const first = ap[0] * (1 - 0.3 * fast), full = ap[1] * (1 - 0.06 * fast), apE = (first + (full - first) * car.dig * (1 - 0.8 * car.cast)) * k, z = car.cast * 2 - 0.03;
  const hi = clamp(thv + apE, -z, maxLock), lo = clamp(thv - apE, -maxLock, z), base = clamp((thv + bias) * car.cast, -maxLock, maxLock);
  const capHi = Math.max(base, hi + (maxLock - hi) * open), capLo = Math.min(base, lo + (-maxLock - lo) * open);
  return steer >= 0 ? base + steer * (capHi - base) : base - steer * (capLo - base);
}
// how far the wheel has been wound on, and how freely the front wheels follow the slide
function feel(car, dt, rs, speed, u) {
  const held = Math.abs(car.steer) > 0.75 && u > 1 && Math.sign(car.steer) === car.digS; if (Math.abs(car.steer) > 0.2) car.digS = Math.sign(car.steer);
  car.dig = held ? Math.min(1, car.dig + dt * 1.9) : Math.max(0, car.dig - dt * 5);
  const c = u > 1 ? clamp((Math.abs(rs) - 0.13) / 0.12, 0, 1) * clamp((speed - 3) / 4, 0, 1) : 0; car.cast += (c - car.cast) * Math.min(1, dt * 14);
}

// The slide of the drift mode. The wheel commands how fast the angle changes, with the weight of the car behind it: held
// into the slide the tail comes round to 'max' and stays there; let go, the gas holds the angle; held the other way the
// car swings through straight and out to the other side, so one bend links into the next. The path comes from the tyres.
const SLIDE = { on: 2.4, r: 0.44, f: 0.5, a0: 0.3, a1: 0.5, spin: 5, max: 0.84, rate: 2.7, lag: 0.08, k: 13, keep: 0.16, bias: 0.09, eat: 0.3, warm: 1.4 };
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
  setParams(P) { this.P = P; this.gear = 0; this.rpm = P.rpmIdle; this.w = null; this.ndOn = false; this.tach = this.rpm; }

  reset(x, z, psi) {
    Object.assign(this, {
      x, z, psi, vx: 0, vz: 0, r: 0, steer: 0, gear: 0, rpm: (this.P || CAR).rpmIdle,
      spin: 0, cut: 0, cutting: false, shiftT: 0, u: 0, v: 0, beta: 0, speed: 0,
      slipR: 0, slipF: 0, tcF: 1, tcOn: false, delta: 0, wheelRot: 0, rearRot: 0, reverse: false,
      w: null, throttleEff: 0, comb: 1, cmd: 1, cmdBuf: new Float32Array(64), cmdW: 0, wet: 1, man: 0, freeRev: false, ecuEv: [], tSim: 0, boostLift: 0, driftAmt: 0, prevVelAng: undefined, inDrift: false, clutch: 0, shiftDir: 0, shiftEvent: 0, req: 0, boost: 0, limT: 0, lcOn: false, lcRpm: 0, alsOn: false, alsT: 0, lift: 0, drag: 1,
      nd: 0, ndV: 0, ndOn: false, tach: (this.P || CAR).rpmIdle, loose: 0, looseT: 0, dig: 0, digS: 0, cast: 0, bd: 0, still: 0, sideT: 0, warm: 0, turned: 0, wv: 0, lockR: 0,
    });
  }

  step(dt, inp) {
    if (this.mode === 'real') return this.stepReal(dt, inp);
    const P = this.P;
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
    const rate = this.inDrift ? (Math.abs(target) > Math.abs(this.steer) ? 4 : 6.5) : Math.abs(target) > Math.abs(this.steer) ? 3.6 : 5;
    this.steer += clamp(target - this.steer, -dt * rate, dt * rate);
    const beta = speed > 1.5 ? Math.atan2(v, Math.max(Math.abs(u), 0.5)) : 0;
    const footBrake = brake > 0.3 && !inp.hand, fw = !!P.fwd;
    const rs = u > 1 ? Math.atan2(v - this.r * P.b, u) : 0;          // slip angle at the rear axle: whether the tail is out
    // Working the tail loose (0..1): the handbrake does it at once and leaves it loose for a moment; so does a stab of the
    // brake in a bend; full steering with the gas down takes half a second at town speed, and at speed the tyres hold.
    // The autopilot (calm) never does.
    const gasK = clamp((throttle - 0.35) / 0.4, 0, 1), turnK = clamp((Math.abs(this.steer) - 0.55) / 0.35, 0, 1) * clamp((speed - 3) / 4, 0, 1);
    this.sideT = footBrake && turnK > 0.6 && speed > 9 && !this.inDrift ? Math.min(0.5, this.sideT + dt) : Math.max(0, this.sideT - dt * 0.8);
    this.looseT = inp.hand && speed > 5 ? 1.1 : this.sideT > 0.12 && !footBrake && gasK > 0.5 && turnK > 0.6 && !fw ? 0.7 : Math.max(0, this.looseT - dt);
    const wantL = this.calm || this.reverse || footBrake || speed < 3 ? 0 : inp.hand ? 1 : (fw && this.looseT > 0 ? 1 : gasK) * Math.max(this.looseT > 0 || this.inDrift ? 1 : 0, turnK * (this.warm > 0 ? 1 : (fw ? 0.25 : 1) * (1 - 0.85 * clamp((speed - 23) / 9, 0, 1))));
    this.loose += (wantL - this.loose) * Math.min(1, dt * (wantL < this.loose ? 4 : inp.hand || this.looseT > 0 || this.warm > 0 ? 10 : SLIDE.on));
    // For a moment after a slide the next one comes at a touch of the wheel, so bends with a straight between them link too.
    this.warm = this.inDrift ? SLIDE.warm : Math.max(0, this.warm - dt);
    // sliding or not. It starts when the tail is out, or when it is loose and the wheel is held over; it lasts through the
    // straight-ahead moment of a change of sides, and ends when the car runs straight with the wheel let go
    if (!this.inDrift && !footBrake && speed > 4.5 && u > 0 && ((Math.abs(rs) > 0.2 && beta * this.r < -0.02 && (gasK > 0.6 || inp.hand || this.looseT > 0) && !this.calm) || (!this.calm && this.loose > 0.68 && turnK > 0.6 && (gasK > 0.5 || inp.hand || this.looseT > 0)))) { this.inDrift = true; this.bd = beta * this.r < 0 ? clamp(-this.r * 0.5, -1.2, 1.2) : 0; this.still = 0; }
    if (this.inDrift) {
      this.still = Math.abs(beta) < 0.07 && (Math.abs(this.steer) < 0.3 || gasK < 0.3) ? this.still + dt : 0;
      if (speed < 1.8 || u <= -0.5 || this.still > 0.1) this.inDrift = false;
    }
    const drifting = this.inDrift;
    feel(this, dt, rs, speed, u);
    const maxLock = P.maxSteer + (0.98 - P.maxSteer) * this.cast;
    let aim = steerTo(this, this.steer, v, this.r, P.a, u, speed, STEER_AP.drift, P.apK || 1, maxLock, -sgn(beta) * SLIDE.bias * gasK * clamp(Math.abs(beta) / 0.62, 0, 1));
    if (this.assist === false) aim = this.steer * P.maxSteer;
    this.delta += clamp(clamp(aim, -1, 1) - this.delta, -dt * 8, dt * 8);      // the rack has a speed of its own
    const delta = this.delta;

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
      if (LIM.soft > 0 && lvl > 0 && free) lvl *= clamp((lim - rpm) / LIM.soft, 0.15, 1);  // OEM soft cut: drop cylinders progressively (in gear it would hang there without a bounce)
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
    let spinT = clamp(excess * 14, 0, 22) + (fire ? throttle * comb * (Math.min(1, Math.abs(ar0)) * 4 + (drifting && !fwd ? SLIDE.spin * this.loose : 0)) : 0);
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
    // a tyre that slides sideways has less left to push with: at a big angle the gas holds the speed rather than building it
    if (Fx > 0) Fx *= 1 - this.driftAmt * clamp(Math.abs(beta) / 0.6, 0, 1) * (SLIDE.eat * clamp((speed - 7) / 9, 0, 1) + 0.2 * clamp((speed - 20) / 14, 0, 1));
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
    // the deeper the angle the harder the tyres dig in: a small one runs wide, a big one turns tight
    const deep = clamp((Math.abs(beta) - SLIDE.a0) / SLIDE.a1, 0, 1);
    Dr *= ARC_R * (1 - (fwd ? SLIDE.f : SLIDE.r) * this.loose * (1 - deep));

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

    // ---- arcade drift controller (NFSU2 feel)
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
    this.lift += (off - this.lift) * Math.min(1, dt * (off ? 7 : 25));
    this.driftAmt += ((drifting ? 1 : 0) - this.driftAmt) * Math.min(1, dt * (drifting ? 9 : 7));
    if (this.driftAmt > 0.05) {
      const sd2 = sgn(beta), st = this.steer, w = clamp(this.driftAmt, 0, 1), as = Math.abs(st);
      const into = -st * sd2;
      // against the slide: a tap trims the angle, holding on swings the car over
      this.turned = as > 0.4 && (st * beta > 0 || (this.turned > 0.28 && this.bd * st < 0)) ? this.turned + dt : 0;
      const quick = SLIDE.rate * (1 - 0.36 * clamp((speed - 14) / 24, 0, 1)) * (fwd ? 0.85 : 1) * (inp.hand ? 1.25 : 1);
      const most = (inp.hand ? 1.15 : SLIDE.max * (0.72 + 0.28 * throttle)) * (fwd ? 0.72 : 1), hold = clamp((as - 0.05) / 0.3, 0, 1);
      const byHand = clamp((-st * most - beta) * 3.4, -quick, quick) * (st * beta > 0 ? clamp(as * 1.15, 0, 1) * (0.5 + 0.5 * clamp(this.turned / 0.28, 0, 1)) : 1), alone = -beta * (SLIDE.keep + 0.9 * clamp((0.42 - Math.abs(beta)) / 0.2, 0, 1) + (fwd ? 0.7 : 0) + 1.6 * (1 - gasK));      // a small angle dies out, a proper one stays
      const want = alone + (byHand - alone) * hold * hold * (3 - 2 * hold);
      this.bd += (want - this.bd) * Math.min(1, dt / SLIDE.lag);
      tq *= 1 - 0.85 * w;
      tq += P.Iz * SLIDE.k * (clamp(pathRate, -2.6, 2.6) - this.bd - this.r) * w * (1 - this.lift);
      // keep momentum: soften force component that opposes velocity
      if (speed > 1) {
        const ex = this.vx / speed, ez = this.vz / speed;
        const par = Fwx * ex + Fwz * ez;
        if (par < 0) {
          const keep = 1 - this.driftAmt * (0.12 + 0.2 * throttle + 0.64 * throttle * clamp((8.5 - speed) / 4, 0, 1));
          Fwx -= par * ex * (1 - keep); Fwz -= par * ez * (1 - keep);
        }
        const grip = P.m * 0.6 * this.driftAmt * (0.3 + 0.7 * clamp(into, 0, 1));
        Fwx += -sd2 * grip * ez; Fwz += -sd2 * grip * -ex;
        if (throttle > 0.05) {
          const push = throttle * comb * P.m * 0.35 * this.driftAmt * (1 - 0.7 * clamp((speed - 18) / 14, 0, 1));
          Fwx += ex * push; Fwz += ez * push;
        }
      }
    }
    // gripping: the nose does not turn faster than the tyres can bend the path, so the car takes its set in one go
    if (speed > 6 && !inp.hand) {
      const lim = 1.12 * P.mu * ARC_F * G / speed, over = Math.abs(this.r) - lim, g = (1 - this.driftAmt) * (1 - this.loose);
      if (over > 0) tq -= Math.sign(this.r) * over * P.Iz * 14 * g;
      const near = clamp((Math.abs(rs) - 0.06) / 0.08, 0, 1); tq += (clamp(pathRate, -2, 2) - this.r) * P.Iz * 5 * near * g;
    }
    if (this.lift > 0.02 && speed > 3) {
      // measured at the rear axle: a tight, slow turn also points the car across its path, but there the tail is not sliding
      const rs = Math.atan2(v - this.r * P.b, Math.max(u, 1)), k = this.lift * clamp((Math.abs(rs) - 0.09) / 0.12, 0, 1), help = this.steer * beta > 0 ? 1.35 : 1;      // countersteering brings it back sooner
      // yaw rate that takes the angle out in about 0.45 s, on top of the turn the car is making
      const want = clamp(pathRate, -2, 2) + clamp(rs * 2.3 * help, -1.9, 1.9);
      tq += (want - this.r) * P.Iz * 9 * k;
    }
    if (speed < 4) tq -= this.r * P.Iz * 3 * (1 - speed / 4) * (1 - this.driftAmt);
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
    // the handbrake stops the rear wheels
    this.lockR += ((inp.hand && !this.lcOn ? 1 : 0) - this.lockR) * Math.min(1, dt * (inp.hand ? 22 : 12)); const rear = this.u * (1 - this.lockR);
    this.rearRot += (rear + (fwd ? 0 : spinV)) / P.R * dt;
    // what the speedometer reads, as in a real car: the driven wheels, not the road (m/s)
    this.dial(dt, fwd ? Math.abs(this.u) + this.spin : awd ? (Math.abs(this.u) + Math.abs(rear)) / 2 + this.spin : Math.abs(rear) + this.spin);
  }

  // ======================================================================== realistic mode (LFS-style)
  // Four independent tyres with combined slip and load sensitivity, wheel spin dynamics (solved implicitly so the
  // stiff tyre does not blow up at low speed), lagged load transfer, clutch-type LSD, auto clutch, ABS, aero drag.
  // No drift help of any kind: what the tyres give is what you get.
  initReal() {
    this.w = [0, 0, 0, 0]; this.kap = [0, 0, 0, 0]; this.N = [0, 0, 0, 0];
    this.locked = false; this.eng = 0; this.thr = 0; this.brk = 0; this.ax = 0; this.ay = 0; this.engShift = 1;
    const k = 1 / this.P.R, u = this.vx * Math.sin(this.psi) + this.vz * Math.cos(this.psi);
    this.w.fill(u * k);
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
  stepReal(dt, inp) {
    const P = this.P, LIM = P.lim || LIM0, top = P.gears.length - 1;
    if (!this.w) this.initReal();
    const fwd = !!P.fwd, awd = !!P.awd, sp = P.split || 0.6, tw = P.tw || 0.76, hcg = P.hcg || 0.5, L = P.a + P.b, W = P.m * G, R = P.R;
    const Iw = 1.1, Ie = LIM.Ie, eta = 0.88, mu = P.mu * REAL_MU;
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
    this.thr += clamp(thrT - this.thr, -dt * 8, dt * 2.6);
    this.brk += clamp(brkT - this.brk, -dt * 10, dt * 7);
    const throttle = this.thr, brake = this.brk;
    // traction control: watches the driven wheels' slip ratio and pulls engine torque (throttle and spark) back when
    // it passes the target; cuts fast, gives it back slowly. 0 off, 1 sport (lets the tail move), 2 full
    const tcT = [0, 0.17, 0.09][this.tc | 0] || 0;
    // how far the tail is out, measured at the rear axle: on full lock at walking pace the middle of the car also points
    // across its path, and taking that for a slide would hold the car at a crawl
    const beta0 = speed > 1.5 ? Math.atan2(v - this.r * P.b, Math.max(Math.abs(u), 2)) : 0;
    if (tcT && !this.reverse && speed > 0.8 && !this.lcOn) {
      const sl = Math.max(...DR.map((i) => this.kap[i] || 0)), over = sl - tcT * (1 + 2 * clamp((4 - speed) / 4, 0, 1));   // slip ratios read high when crawling
      // the sport setting also lets the car rotate: it only steps in hard once the slide is big
      const slide = this.tc === 1 ? clamp((Math.abs(beta0) - 0.1) / 0.12, 0, 1) : clamp((Math.abs(beta0) - 0.075) / 0.12, 0, 1);
      const want = Math.min(over > 0 ? 1 - clamp(over * 5, 0, 0.92) : 1, 1 - slide * 0.85);
      this.tcF += (want - this.tcF) * Math.min(1, dt * (want < this.tcF ? 30 : 3));
    } else this.tcF = 1;
    this.tcOn = this.tcF < 0.93;

    // steering: buttons and keys give the best angle for the moment (steerTo), full lock when countersteering
    const beta = speed > 1.5 ? Math.atan2(v, Math.max(Math.abs(u), 0.5)) : 0;
    const vF = Math.max(speed, 1), srate = 2.4 + 34 / (vF + 10);                 // hands slow down at speed
    this.steer += clamp(-inp.steer - this.steer, -dt * srate, dt * srate);
    let lock = P.maxSteer;
    let aim = this.steer * lock;
    feel(this, dt, u > 1 ? Math.atan2(v - this.r * P.b, u) : 0, speed, u);
    if (this.assist !== false) aim = steerTo(this, this.steer, v, this.r, P.a, u, speed, STEER_AP.real, P.apK || 1, P.maxSteer + (0.85 - P.maxSteer) * this.cast, 0);
    this.delta += clamp(aim - this.delta, -dt * 7, dt * 7);
    const delta = this.delta;
    if (!this.inDrift && Math.abs(beta) > 0.12 && speed > 4.5 && u > 0 && beta * this.r < -0.02) this.inDrift = true;
    if (this.inDrift && (Math.abs(beta) < 0.05 || speed < 3.5 || u <= 0)) this.inDrift = false;
    this.driftAmt += ((this.inDrift ? 1 : 0) - this.driftAmt) * Math.min(1, dt * 6);

    // gearbox (same rules as drift mode), the clutch here is a real one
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
    const launch = rpmW < P.rpmIdle + 450 ? clamp((this.rpm - P.rpmIdle - 250) / 1300, 0, 1) : 1;
    const eng = free ? 0 : Math.min(this.engShift, launch);
    const Tpeak = P.torque.reduce((m, q) => Math.max(m, q[1]), 0) * (P.turbo ? 1 : 1);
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
      // loads: static + lagged longitudinal / lateral transfer (55 % of roll stiffness at the front)
      const dLon = P.m * this.ax * hcg / L / 2, dLat = P.m * this.ay * hcg / (2 * tw);
      const N = this.N;
      N[0] = Math.max(60, Nst[0] - dLon - dLat * 0.6); N[1] = Math.max(60, Nst[1] - dLon + dLat * 0.6);
      N[2] = Math.max(60, Nst[2] + dLon - dLat * 0.4); N[3] = Math.max(60, Nst[3] + dLon + dLat * 0.4);
      // engine
      const comb = this.ecuSub(h, P, LIM, free); combSum += comb;
      this.man += ((free ? throttle : throttle * this.tcF) - this.man) * Math.min(1, h / 0.05);
      const rpm = this.rpm, Tf = frictionTq(LIM.vd, rpm);
      // engine drag control: when the drag of a closed throttle starts to slip the driven tyres, the ECU holds it open a crack
      if (throttle < 0.1) { let kn = 0; for (const i of DR) kn = Math.min(kn, this.kap[i]); const w = inp.hand ? 1 : clamp(1 + (kn + 0.025) / 0.04, 0.1, 1); this.drag += (w - this.drag) * Math.min(1, h * (w < this.drag ? 40 : 6)); } else this.drag = 1;
      let Te = torqueAt(P.torque, rpm) * boostF * this.man * comb * (this.ndOn ? clamp((P.rpmLimit + 90 - rpm) / 180, 0, 1) : 1) - Tf * (1 - this.man * comb) * 0.9 * this.drag;
      if (rpm < P.rpmIdle + 60) Te += Math.min(90, (P.rpmIdle + 60 - rpm) * 0.2);       // idle control
      const rt = ratio();
      const we = this.rpm / toRpm;
      // per-wheel solve
      let Tc = 0;
      if (!this.locked) { const slip = we - wd() * rt; Tc = clamp(slip * 60, -Tcap, Tcap); }
      const wOld = this.w.slice();
      const Tax = Math.abs(Te * rt), lsd = (i, sh) => clamp((wOld[i + 1] - wOld[i]) * 250, -(60 + 0.35 * Tax * sh), 60 + 0.35 * Tax * sh);
      const lsF = awd || fwd ? lsd(0, awd ? 1 - sp : 1) : 0, lsR = fwd ? 0 : lsd(2, awd ? sp : 1);
      // centre clutch: takes torque from the faster axle to the slower one; the handbrake opens it so the tail can be swung
      const cen = awd && !inp.hand ? clamp(((wOld[2] + wOld[3]) - (wOld[0] + wOld[1])) * 110, -(70 + 0.28 * Tax), 70 + 0.28 * Tax) : 0;
      let Ffwd = 0, Fleft = 0, tq = 0;
      for (let i = 0; i < 4; i++) {
        const front = i < 2, dl = front ? delta : 0, cd = Math.cos(dl), sd = Math.sin(dl);
        const vlon = u - this.r * WX[i], vlat = v + this.r * WZ[i];
        const lon = vlon * cd + vlat * sd, lat = vlat * cd - vlon * sd;
        const D = Math.max(Math.abs(lon), 1.5), tanA = clamp(lat / D, -3, 3);
        // load sensitivity; rear-drive cars run wider rear tyres
        const muL = mu * (1 - 0.1 * (N[i] / Nst[i] - 1)) * (!front ? (fwd ? 1.07 : awd ? 1.055 : 1.04) : 1.02);
        const tA = front ? tanA * FRONT_K : tanA;            // front tyres a little stiffer than the rears: mild understeer, not a push
        const driven = awd || i === DR[0] || i === DR[1], share = awd ? (front ? 1 - sp : sp) / 2 : 0.5;
        let Td = 0, Ieff = Iw;
        if (driven) {
          if (this.locked) { Td = Te * rt * eta * share; Ieff += Ie * rt * rt * share; }
          else Td = Tc * rt * eta * share;
          Td += (i & 1 ? -1 : 1) * (front ? lsF : lsR) + (front ? cen : -cen) / 2;
        }
        const k0 = (this.w[i] * R - lon) / D;
        tyreF(k0, tA, N[i], muL, out);
        tyreF(k0 + 0.004, tA, N[i], muL, o2); const fp = o2[0];
        tyreF(k0 - 0.004, tA, N[i], muL, o2);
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
        tyreF(kap, tA, N[i], muL, out);
        const flon = out[0] * cd - out[1] * sd, flat = out[0] * sd + out[1] * cd;
        Ffwd += flon; Fleft += flat; tq += WZ[i] * flat - WX[i] * flon;
        if (front) { rotF += wn * h / 2; slF += Math.atan(tanA) / 2; } else { rotR += wn * h / 2; slR += Math.atan(tanA) / 2; }
      }
      // stability aid, part of the traction control (none when that is off): off the gas it eases the tail back in line
      { const off = this.tc && !this.reverse && !inp.hand && throttle < 0.1 && u > 4 ? 1 : 0; this.lift += (off - this.lift) * Math.min(1, h * (off ? 7 : 25));
        if (this.lift > 0.02) { const be = Math.atan2(v - this.r * P.b, Math.max(u, 1)), k = this.lift * clamp((Math.abs(be) - 0.09) / 0.12, 0, 1) * (this.tc === 1 ? 4 : 6);
          tq += (clamp(this.ay / Math.max(speed, 4), -1.6, 1.6) + clamp(be * 2, -1.4, 1.4) - this.r) * P.Iz * k; }
        // the same aid keeps the nose from turning in faster than the tyres can carry the car round; sport only takes the edge off
        if (this.tc && speed > 8 && !inp.hand && !this.reverse) { const over = Math.abs(this.r) - (this.tc === 1 ? 1.16 : 1.05) * mu * G / speed; if (over > 0) tq -= Math.sign(this.r) * over * P.Iz * (this.tc === 1 ? 7 : 12); } }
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
      const tl = Math.min(1, h / 0.07);                                                        // suspension lag
      this.ax += (Ffwd / P.m - this.ax) * tl; this.ay += (Fleft / P.m - this.ay) * tl;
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
    this.wheelRot += rotF; this.rearRot += rotR; this.dial(dt, Math.abs(wd()) * R);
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
