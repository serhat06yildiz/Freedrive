// Real-time engine / tyre / backfire synth. Runs as an AudioWorklet (preferred) or on the main thread.
const TAU = Math.PI * 2;

class Biquad {
  constructor(type, f, q, sr) { this.x1 = this.x2 = this.y1 = this.y2 = 0; this.sr = sr; this.set(type, f, q); }
  set(type, f, q) {
    const w = TAU * Math.min(f, this.sr * 0.45) / this.sr, cw = Math.cos(w), al = Math.sin(w) / (2 * q);
    let b0, b1, b2, a0, a1, a2;
    if (type === 'lp') { b0 = (1 - cw) / 2; b1 = 1 - cw; b2 = b0; }
    else if (type === 'hp') { b0 = (1 + cw) / 2; b1 = -(1 + cw); b2 = b0; }
    else { b0 = al; b1 = 0; b2 = -al; }
    a0 = 1 + al; a1 = -2 * cw; a2 = 1 - al;
    this.b0 = b0 / a0; this.b1 = b1 / a0; this.b2 = b2 / a0; this.a1 = a1 / a0; this.a2 = a2 / a0;
  }
  run(x) {
    const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1; this.x1 = x; this.y2 = this.y1; this.y1 = y;
    return y;
  }
}

// ---------------------------------------------------------------- physical engine model
// Crank-angle driven: each cylinder blows a pressure pulse into its own runner when its exhaust valve opens (in real
// firing order), runners are tuned delay lines with reflections, they merge in collectors, run down the pipe (with its
// own standing waves) into a two-chamber silencer and out of the tailpipe. The intake side gets its own valve events
// through an airbox resonance. Character (V8 burble, I6 smoothness, I4 buzz, rotary brap) falls out of the geometry.
class Comb {                 // delay line with damped feedback: a pipe section with an open/closed end reflection
  constructor(len) { this.b = new Float32Array(4096); this.w = 0; this.set(len, 0.4, 0.4); this.lp = 0; }
  set(d, r, damp) { this.d = Math.max(2, Math.min(4000, d | 0)); this.r = r; this.damp = damp; }
  run(x) {
    const b = this.b, i = (this.w - this.d + 4096) & 4095, y = b[i];
    this.lp += (y - this.lp) * (1 - this.damp);            // wall losses: high frequencies die faster
    b[this.w] = x + this.lp * this.r; this.w = (this.w + 1) & 4095;
    return y;
  }
}
class Delay { constructor() { this.b = new Float32Array(4096); this.w = 0; this.d = 2; } run(x) { const b = this.b; b[this.w] = x; const y = b[(this.w - this.d + 4096) & 4095]; this.w = (this.w + 1) & 4095; return y; } }
export class Engine {
  constructor(sr, g) {
    this.sr = sr; this.g = g; this.th = 0;
    const n = g.fire.length, C = 510 / sr;                  // speed of sound in hot exhaust gas, m per sample
    this.cyl = g.fire.map((f, i) => ({ evo: (f + 140 + (g.skew ? g.skew[i] : 0)) % g.cyc, ivo: (f + g.cyc / 2 + 10) % g.cyc, fire: f, ph: 1e9, a: 0, iph: 1e9, ia: 0, tick: 0,
      run: new Comb(0), var: (1 + (rnd() - 0.5) * 0.06) * (g.amp ? g.amp[i] : 1) }));
    this.cyl.forEach((c, i) => { c.bank = g.bank[i]; const L = g.runner[i % g.runner.length]; c.run.set(L / C, g.rr, 0.35); c.dl = new Delay(); c.dl.d = Math.max(2, (L / C) | 0); });
    this.nb = Math.max(...g.bank) + 1;
    this.coll = Array.from({ length: this.nb }, () => new Comb(0));
    this.coll.forEach((c) => c.set(g.coll / C, 0.3, 0.45));
    this.pipe = new Comb(0); this.pipe.set(g.pipe[0] / C, g.pipe[1], 0.5);
    this.helm = new Biquad('bp', g.helm[0], g.helm[1], sr);
    this.muf = new Biquad('lp', g.mufLP, 0.6, sr); this.muf2 = new Biquad('lp', g.mufLP * 1.4, 0.6, sr);
    this.hissHP = new Biquad('hp', 1800, 0.7, sr);
    this.turbLP = new Biquad('lp', 2500, 0.7, sr);
    this.air = new Biquad('bp', g.intake[0], g.intake[1], sr); this.tb = new Biquad('bp', g.intake[0] * 5.5, 1.2, sr);
    this.click = new Biquad('bp', 4800, 2.5, sr); this.block = new Biquad('bp', 420, 1.8, sr);
    this.tail = 0; this.cl = 0; this.blk = 0; this.cbuf = new Float32Array(this.nb); this.tn = 0; this.miss = 0;
  }
  setLP(f) { this.muf.set('lp', f, 0.6); this.muf2.set('lp', f * 1.45, 0.6); }
  // blowdown: the valve cracks open onto ~5 bar of gas -> near-instant rise, then an exponential emptying and a small
  // scavenging suction once the cylinder pressure drops below the runner pressure
  pulse(ph, w) { return ph < 3 ? ph / 3 : Math.exp(-(ph - 3) / w) - 0.22 * Math.exp(-(ph - 3) / (w * 2.2)) * Math.min(1, (ph - 3) / w); }
  step(rpm, load, dth, fire, turbo, vt) {
    const g = this.g, cyc = g.cyc, th0 = this.th;
    this.th = (this.th + dth) % cyc;
    const crossed = (a) => (th0 <= this.th ? a > th0 && a <= this.th : a > th0 || a <= this.th);
    const coll = this.cbuf; coll.fill(0); let intake = 0, mech = 0;
    // closed throttle: the cylinders still pump (manifold vacuum, a small charge still burns), so the exhaust keeps
    // a clear, hollower note rather than dropping to a hum
    const press = 0.42 + 0.58 * load;
    this.tn += (nz() - this.tn) * 0.18;                    // band-limited flow turbulence
    for (const c of this.cyl) {
      if (crossed(c.evo)) {
        c.ph = 0; c.a = fire ? press * c.var * (0.94 + rnd() * 0.12) * (1 + 0.22 * vt) : 0.04;    // cut: the cylinder only pumps air
        if (!fire) this.miss++;
        if (g.lope && rpm < 2400 && load < 0.3) c.a *= 1 - g.lope * rnd();
        c.tick = 1; this.blk = fire ? press : 0.1;
      }
      if (crossed(c.ivo)) { c.iph = 0; c.ia = (0.25 + 0.75 * load) * (1 + 0.8 * vt); c.tick = Math.max(c.tick, 0.7); }
      let u = 0;
      const wd = g.width * (1 - 0.38 * vt);                 // high-lift cam: the valve snaps open further, a steeper, shorter blowdown
      if (c.ph < wd * 6) {
        const p = this.pulse(c.ph, wd);
        u = c.a * p * (1 + this.tn * 0.09 * p);                // gas flow with a little turbulence on the peak
        c.ph += dth;
      }
      const ru = c.run.run(c.dl.run(u));
      coll[c.bank] += ru + u * 0.15;
      if (c.iph < 140) { intake -= c.ia * Math.sin(Math.PI * c.iph / 140) * (1 + nz() * 0.2); c.iph += dth; }
      if (c.tick > 0.01) { mech += nz() * c.tick; c.tick *= 0.82; }
    }
    let x = 0;
    for (let b = 0; b < this.nb; b++) x += this.coll[b].run(coll[b]);
    if (turbo > 0) { const t = this.turbLP.run(x); x = x + (t - x) * Math.min(0.85, turbo * 0.7); }   // the turbine soaks up the sharp edges
    x = this.pipe.run(x);
    // two-chamber silencer: Helmholtz chamber + absorptive pass, perforated core hiss
    const flow = Math.abs(x);
    let m = this.muf2.run(this.muf.run(x)) * (1 - g.helmMix) + this.helm.run(x) * g.helmMix * 2.2;
    m += this.hissHP.run(nz()) * flow * g.hiss * 0.3;
    // radiation from the tail pipe ~ derivative of the volume velocity
    const out = m - this.tail * 0.86; this.tail = m;
    // intake: airbox resonance + throttle body hiss (louder on the high cam)
    const ia = this.air.run(intake) * (g.intakeAmt + vt * (g.vtecAmt || 0)) + this.tb.run(nz() * Math.abs(intake)) * 0.12 * (g.intakeAmt + vt * (g.vtecAmt || 0)) * (load + vt);
    // valvetrain clicks and block knock, mostly heard at low revs
    const mk = this.click.run(mech) * g.mech * Math.min(1, rpm / 3000) + this.block.run(nz() * this.blk) * g.knock;
    this.blk *= 0.996;
    return out * g.gain + ia + mk;
  }
}

let seed = 22222;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const nz = () => rnd() * 2 - 1;

export class Synth {
  constructor(sr) {
    this.sr = sr;
    this.p = { rpm: 950, thr: 0, slip: 0, speed: 0, limit: 7600, on: 0, lim: 0 };
    this.rpm = 950; this.load = 0; this.slip = 0; this.on = 0;
    this.ph = 0; this.wph = 0; this.sph = 0; this.t = 0;
    this.raspHP = new Biquad('hp', 450, 0.7, sr); this.raspLP = new Biquad('lp', 4200, 0.7, sr);
    this.engLP = new Biquad('lp', 4000, 0.6, sr); this.engHP = new Biquad('hp', 38, 0.7, sr);
    this.scrHP = new Biquad('hp', 850, 0.8, sr); this.scrLP = new Biquad('lp', 3000, 0.8, sr);
    this.bovHP = new Biquad('hp', 1900, 0.7, sr); this.tbBP = new Biquad('bp', 3000, 2, sr); this.bovBP = new Biquad('bp', 850, 0.9, sr);
    this.roadLP = new Biquad('lp', 220, 0.7, sr); this.windBP = new Biquad('bp', 750, 0.55, sr); this.scrubLP = new Biquad('lp', 320, 0.8, sr);
    this.shaft = 0; this.whph = 0; this.sph2 = 0; this.sq = 0; this.spd = 0;
    this.wob = 0; this.amod = 0;
    this.boost = 0; this.bov = 0; this.bovAmp = 0; this.prevLoad = 0;
    // limiter
    this.limT = 0; this.limFire = true; this.bark = 0; this.gate = 1;
    this.q = []; this.ns = 0; this.odd = 0;              // ECU cut/resume events from the physics, scheduled to the sample
    this.pops = []; this.hits = [];
    // ambience
    this.brown = 0; this.crowdBP = new Biquad('bp', 650, 1.2, sr); this.crowdBP2 = new Biquad('bp', 1500, 1.5, sr);
    this.crowdMod = 0; this.cheer = 0;
    // pulse-train exhaust model
    this.fp = 0; this.cyl = 0; this.penv = 0; this.cv = [];
    this.res1 = new Biquad('bp', 170, 3, sr); this.res2 = new Biquad('bp', 900, 2.5, sr);
    this.intBP = new Biquad('bp', 600, 6, sr); this.howl = new Biquad('bp', 1200, 5, sr); this.howl2 = new Biquad('bp', 2400, 4, sr); this.pLP = new Biquad('lp', 3000, 0.7, sr);
    this.setProf({ fireDiv: 20, ncyc: 3, ncyl: 6, harm: [1, 0.7, 0.55, 0.38, 0.3, 0.22, 0.16, 0.12], sub: [0.45, 0.3], pulse: 0.55, ptau: 0.22, f1: 170, q1: 3, f2: 900, q2: 2.5,
      rasp: 3.0, drive: 1.5, lp: [1800, 4200], turbo: 1.0, whistle: [2300, 0.3], bov: 1.0, flutter: 0.6, intake: 0, lope: 0, cylVar: 0.06, gain: 1.0,
      popGain: 1, crack: 1, limPop: 0.45, limHard: 1, bovType: 1, whine: 0.2 });
  }

  setProf(pr) {
    this.pr = Object.assign({ popGain: 1, crack: 1, limPop: 0.45, limHard: 1, bovType: 1, whine: 0.2 }, pr);
    pr = this.pr;
    this.eng = pr.wg ? new Engine(this.sr, pr.wg) : null;
    this.res1.set('bp', pr.f1, pr.q1); this.res2.set('bp', pr.f2, pr.q2);
    this.cv = Array.from({ length: pr.ncyl }, () => (rnd() * 2 - 1) * pr.cylVar);
    this.boost = 0; this.bov = 0;
  }

  msg(d) {
    if (d.p) Object.assign(this.p, d.p);
    if (d.prof) this.setProf(d.prof);
    if (d.pop) this.addPop(d.pop, d.pan || 0);
    if (d.hit) this.hits.push({ t: 0, a: Math.min(1.2, d.hit), ph: 0, lp: 0 });
    if (d.cheer) this.cheer = Math.min(1.5, this.cheer + d.cheer);
    if (d.ecu) {                            // [[seconds relative to now (<= 0), fire 0/1], ...] -> play 30 ms later, sample exact
      // always in the order they happened: two frames close together must not let a 'resume' overtake the cut before it,
      // or the engine stays muted (and spits unburnt fuel) until the next time the limiter is reached
      let lo = this.q.length ? this.q[this.q.length - 1][0] + 1 : 0;
      for (const [off, f] of d.ecu) { const at = Math.max(lo, this.ns + Math.max(0, (0.03 + off) * this.sr)); this.q.push([at, f]); lo = at + 1; }
      if (this.q.length > 128) this.q.splice(0, this.q.length - 128);
    }
  }

  addPop(a, pan) {
    if (this.pops.length > 14) this.pops.shift();
    const cr = this.pr.crack;
    a *= this.pr.popGain;
    const micro = [];
    let tm = 0.03 + rnd() * 0.03;
    const n = rnd() < 0.25 + 0.4 * cr ? 1 + Math.floor(rnd() * 2 * Math.min(1, a)) : 0;
    for (let i = 0; i < n; i++) { micro.push([tm, (0.15 + rnd() * 0.3) * a, 0.0008 + rnd() * 0.0012]); tm += 0.025 + rnd() * 0.05; }
    this.pops.push({
      t: 0, a, pan, cr, f0: 70 + rnd() * 40 + 25 * cr, bt: 0.03 + rnd() * 0.02 + 0.015 * (1 - cr), nw: 0.0007 + rnd() * 0.0005 + 0.0008 * (1 - cr),
      bph: 0, hp: new Biquad('hp', 900, 0.6, this.sr), bp: new Biquad('bp', (1100 + rnd() * 900) * (0.6 + 0.4 * cr), 0.9, this.sr), lp: new Biquad('lp', 900 + 1500 * cr, 0.7, this.sr),
      micro, mi: 0, menv: 0, mtau: 0.001,
    });
  }

  render(L, R, SL, SR, n) {
    const sr = this.sr, P = this.p, dt = 1 / sr;
    const kr = 1 - Math.exp(-dt / 0.012), kl = 1 - Math.exp(-dt / 0.02), ks = 1 - Math.exp(-dt / 0.07);
    const pr = this.pr, eng0 = this.eng;
    for (let i = 0; i < n; i++) {
      this.t += dt;
      this.on += (P.on - this.on) * 0.0005;
      this.rpm += (P.rpm - this.rpm) * kr;
      this.load += (P.thr - this.load) * kl;
      this.slip += (P.slip - this.slip) * ks;
      const rpm = this.rpm, load = this.load;

      // ---------- limiter: hard fuel-cut, ~14 Hz "brap"
      this.ns++;
      if (P.ext) {
        // the real limiter lives in the physics: apply its fuel/spark cut and resume moments
        while (this.q.length && this.q[0][0] <= this.ns) {
          const f = this.q.shift()[1];
          if (f && !this.limFire) { this.bark = pr.limHard; if (rnd() < pr.limPop * 0.6) this.addPop(0.18 + rnd() * 0.25, (rnd() - 0.5) * 0.6); }
          this.limFire = !!f;
        }
        // whatever got lost on the way (car reset, another car, a pause): the state the physics reports wins
        if (this.q.length || P.cut === undefined || this.limFire === !P.cut) this.odd = 0; else if (++this.odd > 0.06 * sr) { this.limFire = !P.cut; this.odd = 0; }
      } else if (P.lim > 0.5 || rpm > P.limit - 40) {
        this.limT -= dt;
        if (this.limT <= 0) {
          this.limFire = !this.limFire;
          this.limT = this.limFire ? 0.024 + rnd() * 0.008 : 0.034 + rnd() * 0.012;
          if (this.limFire) {
            this.bark = pr.limHard;
            if (rnd() < pr.limPop) this.addPop(0.18 + rnd() * 0.25, (rnd() - 0.5) * 0.6);
          }
        }
      } else { this.limFire = true; this.limT = 0; }
      const gT = this.limFire ? 1 : (eng0 ? 0.3 : 0.06) + 0.42 * (1 - pr.limHard);   // stock ECUs cut softly
      this.gate += (gT - this.gate) * (gT > this.gate ? 0.35 : 0.02);
      this.bark *= 0.9985;

      // ---------- engine: harmonic body + pulse train through exhaust resonances
      const nc = pr.ncyc, H = pr.harm, eng = this.eng;
      // cam change-over (VTEC style): above the switch point, under load, the high-lift cam opens up a hard intake howl
      const vtT = pr.vtec ? Math.min(1, Math.max(0, (rpm - pr.vtec + 120) / 240)) * Math.min(1, load * 1.6) : 0;
      this.vt = (this.vt || 0) + (vtT - (this.vt || 0)) * 0.004;
      const vt = this.vt;
      const f = rpm / pr.fireDiv;
      this.ph += TAU * f * dt; if (this.ph > TAU * nc) this.ph -= TAU * nc;
      const ph = this.ph;
      let h = 0;
      if (!eng) for (let k = 0; k < 8; k++) h += H[k] * (1 + vt * (k >= 3 ? 0.9 : 0.15)) * Math.sin((k + 1) * ph + (k + 1) * 0.7);
      const sub = pr.sub[0] * Math.sin(ph / nc) + pr.sub[1] * Math.sin(2 * ph / nc + 1.1);
      const pl = 0.5 + 0.5 * Math.sin(ph); const pulse = pl * pl * pl * pl * pl * pl;
      const rasp = this.raspLP.run(this.raspHP.run(nz())) * pulse * pr.rasp;
      const cl = load * (0.4 + 0.6 * this.gate);
      // firing events
      this.fp += f * dt;
      if (this.fp >= 1) {
        this.fp -= 1; this.cyl = (this.cyl + 1) % pr.ncyl;
        let a = (1 + this.cv[this.cyl]) * (0.95 + rnd() * 0.1) * (0.45 + 0.75 * cl);
        if (pr.lope > 0 && rpm < 2600 && load < 0.35) a *= 1 - pr.lope * rnd() * (1 - rpm / 2600);
        if (!this.limFire) a *= 0.05;
        this.penv = a;
      }
      this.penv *= Math.exp(-f * dt / pr.ptau);
      const ps = this.pLP.run(this.penv * (0.7 + 0.3 * nz()));
      const exh = this.res1.run(ps) * 2.2 + this.res2.run(ps) * 1.3 + ps * 0.35;
      let x;
      if (eng) {
        if ((this.t * sr & 63) === 0) eng.setLP(pr.lp[0] * 1.3 + pr.lp[1] * (0.75 + 0.45 * cl) + 2000 * vt + 2500 * this.bark);
        x = eng.step(rpm, cl, rpm * 6 * dt, this.limFire, pr.turbo > 0 ? 0.4 + 0.6 * this.boost : 0, vt) * 7 + rasp * 0.25 * this.bark;
      } else x = h * (0.3 + 0.55 * cl) + rasp * (0.35 + 0.9 * cl + this.bark * 1.2) + sub + exh * pr.pulse * 2.2;
      if (!eng && (pr.intake > 0 || vt > 0)) {
        if ((this.t * sr & 63) === 0) this.intBP.set('bp', Math.min(5600, f * 2.02), 7 + vt * 5);
        x += this.intBP.run(ps * 2 + nz() * 0.25) * (pr.intake + vt * (pr.vtecIntake || 0)) * (0.3 + 1.4 * load) * Math.min(1, rpm / 4000) * 1.6;
      }
      if (eng && vt > 0.01 && pr.vtecHowl) {
        // the high cam's intake howl: induction pulses ringing in the runners at the 6th and 12th firing order
        if ((this.t * sr & 63) === 0) { this.howl.set('bp', Math.min(5000, f * 6), 6 + vt * 4); this.howl2.set('bp', Math.min(9000, f * 12), 5); }
        const ex = ps * 3 + nz() * 0.35 * (0.3 + load);
        x += (this.howl.run(ex) + this.howl2.run(ex) * 0.45) * vt * pr.vtecHowl * (0.35 + 0.9 * load) * this.gate;
      }
      if (eng && eng.miss) {            // spark cut: fuel still goes in, unburnt charge lights off in the hot exhaust
        if (pr.limSpark && rnd() < pr.limPop * 0.18 * eng.miss) this.addPop(0.1 + rnd() * 0.22, (rnd() - 0.5) * 0.6);
        eng.miss = 0;
      }
      x *= eng ? 0.6 + 0.4 * this.gate : 0.25 + 0.75 * this.gate;
      x += nz() * 0.06 * (1 - this.gate);                 // air rushing during the cut
      const drive = (eng ? 0.55 : 1) * (pr.drive + this.bark * 2.6 + cl * 0.6) * (1 + (pr.vtecDrive || 0) * vt);
      let e = Math.tanh(x * drive * 0.75);
      if ((this.t * sr & 31) === 0) this.engLP.set('lp', eng ? 9000 : pr.lp[0] + pr.lp[1] * cl + 2500 * this.bark + 2800 * vt, 0.6);
      e = this.engHP.run(this.engLP.run(e));
      e *= (eng ? 0.2 + 0.08 * cl : 0.13 + 0.15 * cl) * (rpm < 1500 ? 0.8 : 1) * (1 + this.bark * 0.45 + vt * 0.35) * pr.gain;
      if (eng) e *= pr.wg.vol || 1;

      // decel burble
      if (load < 0.15 && rpm > 3200 && P.speed > 2 && rnd() < dt * 5.5 * (rpm / 7600) * (pr.popRate ?? 1)) this.addPop(0.08 + rnd() * 0.16, (rnd() - 0.5) * 0.5);

      // ---------- turbo + blow-off with flutter
      const bTarget = pr.turbo > 0 ? (P.als ? 0.95 : load * Math.max(0, Math.min(1, (rpm - 2800) / 4000))) : 0;   // anti-lag holds boost on the two-step
      this.boost += (bTarget - this.boost) * (bTarget > this.boost ? 0.00004 / (pr.lag || 1) : 0.0003);
      if (pr.bov > 0 && this.prevLoad > 0.6 && load < 0.35 && this.boost > 0.35 && this.bov < 0.05) { this.bov = 1; this.bovAmp = this.boost; this.boost *= 0.2; }
      this.prevLoad = load;
      // turbine shaft speed: follows boost up, coasts down slowly after a lift (whine falls away instead of stopping)
      this.shaft += (this.boost - this.shaft) * (this.boost > this.shaft ? 0.0004 : 0.000035);
      const wf = (pr.whistle[0] + 6500 * pr.whistle[1]) * (0.32 + 0.68 * this.shaft) + rpm * pr.whistle[1] * 0.12;
      this.wph += TAU * wf * dt; if (this.wph > 1e4) this.wph -= TAU * 1000;
      const sh = this.shaft * Math.sqrt(this.shaft);
      let turbo = 0.026 * pr.turbo * sh * (0.45 + 0.55 * load) * (Math.sin(this.wph) + 0.3 * Math.sin(this.wph * 1.51));
      if (pr.turbo > 0) {
        if ((this.t * sr & 63) === 0) this.tbBP.set('bp', wf * 0.75, 1.6);
        turbo += this.tbBP.run(nz()) * 0.05 * pr.turbo * this.boost * this.boost;      // spool rush
      }
      if (this.bov > 0.001) {
        if (pr.bovType === 0) {                     // factory recirculating valve: soft, low, short whoosh
          this.bov *= Math.exp(-dt / 0.1);
          turbo += this.bovBP.run(nz()) * this.bov * this.bovAmp * 0.28 * pr.bov;
        } else {                                    // vent-to-atmosphere valve with compressor flutter
          this.bov *= Math.exp(-dt / 0.2);
          const flutter = 1 - pr.flutter * 0.5 * (1 - Math.sin(TAU * 21 * this.t));
          turbo += this.bovHP.run(nz()) * this.bov * this.bovAmp * 0.42 * pr.bov * flutter;
        }
      }
      // gearbox whine (input shaft mesh), loudest on the overrun; straight-cut boxes scream
      this.spd += ((P.speed || 0) - this.spd) * 0.0005;
      this.whph += TAU * rpm / 60 * 23 * dt; if (this.whph > 1e4) this.whph -= TAU * 1000;
      const wl = pr.whine * Math.min(1, this.spd / 6) * (0.35 + 0.65 * (1 - load)) * Math.min(1, rpm / 2500);
      const whine = (Math.sin(this.whph) + 0.25 * Math.sin(2 * this.whph + 0.5)) * wl * 0.011;
      // road roar + wind
      const sp = this.spd;
      const road = this.roadLP.run(nz()) * sp * 0.011;
      const wind = this.windBP.run(nz()) * sp * sp * 0.00006;

      // ---------- tyres
      this.wob += (nz() - this.wob) * 0.0004;
      this.amod += (nz() - this.amod) * 0.002;
      this.sph += TAU * (1120 + 70 * Math.sin(TAU * 5.3 * this.t) + this.wob * 2500) * dt;
      this.sq += (nz() - this.sq) * 0.0009;
      this.sph2 += TAU * (1120 * 1.47 + this.sq * 380 + this.wob * 1800) * dt;
      if (this.sph > 1e4) this.sph -= TAU * 1000; if (this.sph2 > 1e4) this.sph2 -= TAU * 1000;
      const tone = Math.sin(this.sph) + 0.35 * Math.sin(2 * this.sph) + 0.15 * Math.sin(3 * this.sph + 0.4) + 0.3 * Math.sin(this.sph2);
      const sn = this.scrLP.run(this.scrHP.run(nz()));
      const scrub = this.scrubLP.run(nz()) * Math.min(1, sp / 10);
      const scr = (0.075 * tone + 0.5 * sn + 0.9 * scrub) * this.slip * Math.max(0.35, Math.min(1.3, 0.8 + this.amod * 8));

      // ---------- backfire pops: gunshot-style N-wave crack + body + slap
      let pL = 0, pR = 0;
      for (let k = this.pops.length - 1; k >= 0; k--) {
        const q = this.pops[k];
        const tt = q.t * dt;
        let v = 0;
        // N-wave: instant positive peak, linear swing to negative, back to zero
        if (tt < q.nw) v += (1 - 2 * (tt / q.nw)) * (0.3 + 0.7 * q.cr);
        else if (tt < q.nw * 1.4) v += (-1 + (tt - q.nw) / (q.nw * 0.4)) * (0.3 + 0.7 * q.cr);
        // bright crack (very short broadband burst) - only tuned cars really crack, stock ones just "pop"
        if (tt < 0.02) { const n0 = nz(); v += q.hp.run(n0) * 3.2 * q.cr * q.cr * Math.exp(-tt / 0.0035) + q.bp.run(n0) * 2.2 * (0.35 + 0.65 * q.cr) * Math.exp(-tt / 0.008); }
        // chest punch
        const bf = 38 + (q.f0 - 38) * Math.exp(-tt / 0.02);
        q.bph += TAU * bf * dt;
        v += Math.sin(q.bph) * Math.exp(-tt / q.bt) * 1.3 * Math.min(1, tt / 0.0006);
        if (tt < 0.06) v += q.lp.run(nz()) * Math.exp(-tt / 0.012) * (1.1 + 0.8 * (1 - q.cr));
        // sparse crackle tail
        if (q.mi < q.micro.length && tt >= q.micro[q.mi][0]) { q.menv = q.micro[q.mi][1] / Math.max(q.a, 0.01); q.mtau = q.micro[q.mi][2]; q.mi++; }
        if (q.menv > 0.001) { v += nz() * q.menv * 2.2; q.menv *= Math.exp(-dt / q.mtau); }
        v *= q.a;
        pL += v * (1 - q.pan) * 0.5; pR += v * (1 + q.pan) * 0.5;
        q.t++;
        if (tt > 0.35) this.pops.splice(k, 1);
      }
      pL = Math.tanh(pL * 3.0) * 1.0; pR = Math.tanh(pR * 3.0) * 1.0;

      // ---------- impacts
      let hv = 0;
      for (let k = this.hits.length - 1; k >= 0; k--) {
        const q = this.hits[k], tt = q.t * dt;
        q.lp += (nz() - q.lp) * 0.08;
        q.ph += TAU * (55 + 30 * Math.exp(-tt / 0.05)) * dt;
        hv += (q.lp * 3 * Math.exp(-tt / 0.07) + Math.sin(q.ph) * Math.exp(-tt / 0.12) + nz() * 0.5 * Math.exp(-tt / 0.01)) * q.a;
        q.t++;
        if (tt > 0.5) this.hits.splice(k, 1);
      }

      // ---------- ambience + crowd
      this.brown = this.brown * 0.996 + nz() * 0.02;
      this.crowdMod += (rnd() - this.crowdMod) * 0.00008;
      this.cheer *= 0.99997;
      const cr = (this.crowdBP.run(nz()) + 0.6 * this.crowdBP2.run(nz())) * (0.05 + this.cheer * 0.22 * (0.7 + 0.6 * this.crowdMod));
      const amb = this.brown * 0.35 + cr;

      const on = this.on;
      const mono = (e + turbo + scr + whine + road + wind) * on + hv * 0.7;
      L[i] = mono + pL * on + amb;
      R[i] = mono + pR * on + amb;
      SL[i] = (e * 0.12 + scr * 0.1 + hv * 0.2) * on + pL * 0.9 * on;
      SR[i] = (e * 0.12 + scr * 0.1 + hv * 0.2) * on + pR * 0.9 * on;
    }
  }
}

if (typeof registerProcessor === 'function') {
  class SynthProc extends AudioWorkletProcessor {
    constructor() {
      super();
      this.s = new Synth(sampleRate);
      this.port.onmessage = (e) => this.s.msg(e.data);
    }
    process(inputs, outputs) {
      const o = outputs[0], w = outputs[1];
      const n = o[0].length;
      this.s.render(o[0], o[1] || o[0], w[0], w[1] || w[0], n);
      return true;
    }
  }
  registerProcessor('sahin-synth', SynthProc);
}
