// Real-time engine, tyre and backfire sound. Runs as an AudioWorklet (preferred) or on the main thread.
//
// What gives a synthetic engine away is repetition: measured against recordings of real cars, 40 to 100 % of the sound
// above 600 Hz changes from one cycle to the next, and the two ears hear little of the same thing there. So nothing here
// is a loop or a sum of tones: the engine is worked out sample by sample from gas flow, and the rest is noise and
// oscillators that wander.
const TAU = Math.PI * 2, G = 1.34, TR = 2;                         // TR: table steps per degree of crank

class Biquad {
  constructor(type, f, q, sr, db) { this.x1 = this.x2 = this.y1 = this.y2 = 0; this.sr = sr; this.set(type, f, q, db); }
  set(type, f, q, db = 0) {
    const w = TAU * Math.min(f, this.sr * 0.45) / this.sr, cw = Math.cos(w), al = Math.sin(w) / (2 * q);
    let b0, b1, b2, a0 = 1 + al, a1 = -2 * cw, a2 = 1 - al;
    if (type === 'lp') { b0 = (1 - cw) / 2; b1 = 1 - cw; b2 = b0; }
    else if (type === 'hp') { b0 = (1 + cw) / 2; b1 = -(1 + cw); b2 = b0; }
    else if (type === 'pk') { const A = 10 ** (db / 40); b0 = 1 + al * A; b1 = a1; b2 = 1 - al * A; a0 = 1 + al / A; a2 = 1 - al / A; }
    else { b0 = al; b1 = 0; b2 = -al; }
    this.b0 = b0 / a0; this.b1 = b1 / a0; this.b2 = b2 / a0; this.a1 = a1 / a0; this.a2 = a2 / a0;
  }
  run(x) {
    const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1; this.x1 = x; this.y2 = this.y1; this.y1 = y;
    return y;
  }
}

// ---------------------------------------------------------------- the engine
// A small gas-dynamic engine, one step per audio sample. Every cylinder has its own pressure and volume; the valves are
// orifices between that pressure and the waves in the pipes, so the pipes hear the piston and the piston hears the
// pipes. No two cycles burn alike, strong pulses steepen on their way out, hot gas carries them faster than cool gas.
// Pressures in atmospheres (waves relative to 1), flows in m3/s, areas in m2, lengths in m.
let seed = 22222;
const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
const nz = () => rnd() * 2 - 1;
const gs = () => (rnd() + rnd() + rnd() + rnd() - 2) * 1.73;       // about normal, spread 1
class Line {                                                       // a wave travelling down a pipe
  constructor(n) { this.b = new Float32Array(n); this.m = n - 1; this.w = 0; this.lp = 0; }
  put(x) { this.b[this.w] = x; this.w = (this.w + 1) & this.m; }
  get(d) { const i = d | 0, f = d - i, a = this.b[(this.w - 1 - i) & this.m]; return a + (this.b[(this.w - 2 - i) & this.m] - a) * f; }
}
// flow through an opening of strength K with a pressure difference D and a pipe resistance R behind it (closed form)
const flow = (K, D, R) => { const k = K * K * 0.5; return D >= 0 ? Math.sqrt(k * R * k * R + 2 * k * D) - k * R : k * R - Math.sqrt(k * R * k * R - 2 * k * D); };
const bump = (x, sharp) => (x <= 0 || x >= 1 ? 0 : Math.min(1, sharp * Math.sin(Math.PI * x)));

export class Motor {
  constructor(sr, g) {
    this.sr = sr; this.g = g; this.dt = 1 / sr; const cyc = this.cyc = g.cyc || 720, n = this.n = g.fire.length, N = this.N = cyc * TR;
    // ---- tables over one working cycle, 0 = top dead centre of the power stroke
    const Vd = g.disp / n * (g.rot ? 1 : 1) * 1e-3, Vc = Vd / (g.cr - 1); this.Vd = Vd;
    const T = () => new Float32Array(N + 2); this.vol = T(); this.dv = T(); this.wie = T(); this.ex0 = T(); this.in0 = T(); this.ex1 = T(); this.in1 = T();
    const V = (a) => (g.rot ? Vc + Vd * 0.5 * (1 - Math.cos(a * Math.PI / 270)) : Vc + Vd * (0.5 * (1 - Math.cos(a * Math.PI / 180)) + 0.5 * 0.29 * Math.sin(a * Math.PI / 180) ** 2 * 0.5));
    const cam = (t, c, area) => { const [o, e] = c; for (let i = 0; i < N + 2; i++) { const a = i / TR; t[i] = area * bump((a - o) / (e - o), g.sharp || 1.25); } };
    for (let i = 0; i < N + 2; i++) { const a = i / TR; this.vol[i] = V(a); this.dv[i] = (V(a + 0.25) - V(a - 0.25)) * 2; const x = (a + 4) / (g.rot ? 85 : 52), w = (y) => 1 - Math.exp(-5 * Math.max(0, y) ** 3); this.wie[i] = x < 1.3 ? (w(x + 0.5 / (g.rot ? 85 : 52)) - w(x)) * 2 : 0; }
    const c0 = g.cam, c1 = g.cam1 || c0; cam(this.ex0, c0.ex, c0.ae * 1e-4 * 0.7); cam(this.in0, c0.in, c0.ai * 1e-4 * 0.7); cam(this.ex1, c1.ex, c1.ae * 1e-4 * 0.7); cam(this.in1, c1.in, c1.ai * 1e-4 * 0.7);
    this.ivc = c0.in[1];
    // ---- cylinders
    this.p = new Float64Array(n).fill(1); this.burn = new Float64Array(n); this.last = new Float64Array(n); this.uE = new Float64Array(n); this.uI = new Float64Array(n);
    this.own = Array.from({ length: n }, (_, i) => (g.own ? g.own[i] : 1) * (1 + gs() * (g.uneven ?? 0.03))); this.bt = new Float64Array(n);
    // ---- pipes
    const S = 340 / sr, H = (g.cE || 560) / sr, A = (mm) => Math.PI * (mm / 2000) ** 2; this.H = H;
    const nr = g.run.length, zE = 250 / 101325, zI = 410 / 101325;
    this.eOf = g.eOf || g.fire.map((_, i) => i); this.nr = nr; this.dR = g.run.map((l) => l / H); this.aR = A(g.runD); this.rR = zE / this.aR; this.rF = g.run.map(() => new Line(1024)); this.rB = g.run.map(() => new Line(1024)); this.inF = new Float64Array(nr); this.inB = new Float64Array(nr); this.sE = new Float64Array(nr);
    const nb = this.nb = Math.max(...g.bank) + 1; this.bank = g.bank; this.dC = g.coll.map((l) => l / H); this.aC = A(g.collD); this.cF = g.coll.map(() => new Line(1024)); this.cB = g.coll.map(() => new Line(1024)); this.cf = new Float64Array(nb); this.cb = new Float64Array(nb); this.cnt = new Float64Array(nb); for (const b of g.bank) this.cnt[b]++;
    this.seg = g.pipe.map(([L, d, hf, loss]) => ({ d: L / H, a: A(d), hf, k: 1 - loss, F: new Line(2048), B: new Line(2048), f: 0, b: 0 })); this.rP = zE / this.seg[0].a; this.rCt = zE / (this.aC * nb);
    this.tail = 0; this.tLP = 0; this.oE = 0;
    this.ni = g.fire.length; this.dI = (g.irun || [0.3]).map((l) => l / S); this.aI = A(g.irunD); this.rI = zI / this.aI; this.iF = g.fire.map(() => new Line(512)); this.iB = g.fire.map(() => new Line(512)); this.pl = 0; this.vPl = g.plen * 1e-3;
    this.dT = g.tract[0] / S; this.aT = A(g.tract[1]); this.rT = zI / this.aT; this.tF = new Line(1024); this.tB = new Line(1024); this.oI = 0; this.mLP = 0; this.tfl = 0; this.kT = g.turbine ? 0.45 : 0.82;           // a compressor and an intercooler in the way swallow most of it
    this.kTh = A(g.throttle) * 0.8 * 414;
    this.th = 0; this.heat = 0.4; this.tn = 0; this.tn2 = 0; this.wob = 0; this.wv = 0; this.jet = 0; this.miss = 0; this.bark = 0; this.blk = 0; this.tick = 0;
    this.ex = 0; this.in = 0; this.bl = 0; this.clk = 0; this.rich = 0;
  }
  // rpm, throttle 0..1, fuel on/off, cam change-over 0..1, boost 0..1
  step(rpm, thr, fire, vt, boost) {
    const g = this.g, dt = this.dt, N = this.N, n = this.n, cyc = this.cyc;
    // the crank does not turn evenly: slow drift plus the kick of every burn
    this.wv += (gs() * 0.004 - this.wv) * 0.0006; this.wob += -this.wob * 0.0009;
    const dth = rpm * 6 * dt * (1 + this.wv * 1.2 + this.wob); let th = this.th + dth; if (th >= cyc) th -= cyc; this.th = th;
    this.heat += (0.25 + 0.75 * thr * (fire ? 1 : 0.2) - this.heat) * 0.00005; const hs = 1.07 - 0.12 * this.heat;     // colder gas: slower waves, lower notes
    const n0 = nz(); this.tn += (n0 - this.tn) * 0.16; this.tn2 += (n0 - this.tn2) * 0.12; const turb = this.tn * (g.turb ?? 0.1);
    const inF = this.inF, sE = this.sE, sup = 1 + (g.boost || 0) * boost; let bl = 0;
    for (let r = 0; r < this.nr; r++) { inF[r] = this.rB[r].get(this.dR[r] * hs); sE[r] = 0; }
    let sumI = 0; const rI = this.rI, kE = 580, kI = 414;
    for (let i = 0; i < n; i++) {
      let a = th - g.fire[i]; if (a < 0) a += cyc; const x = a * TR, k = x | 0, f = x - k;
      const V = this.vol[k] + (this.vol[k + 1] - this.vol[k]) * f, dV = this.dv[k] * dth; let p = this.p[i];
      const la = this.last[i]; this.last[i] = a;
      if (la > a) { if (!fire) { this.burn[i] = 0; this.miss++; } else this.burn[i] *= 1 + 0.25 * this.rich; }      // no spark, no burn: the cylinder only pumps
      // charge trapped when the intake valve shuts decides this cycle's burn; no two are the same
            if (la < this.ivc && a >= this.ivc) {
        const ch = p * V / (this.Vd * 1.1), lean = Math.max(0, 0.62 - ch), cov = (g.cov ?? 0.06) + lean * (g.rough ?? 0.45);
        let b = this.own[i] * (1 + gs() * cov); if (lean > 0.1 && rnd() < lean * (g.skip ?? 0.12)) b *= 0.35 * rnd();       // light charge: some cycles burn badly
        this.burn[i] = Math.max(0, b) * g.heat * ch * this.Vd * 1.1 * (G - 1); this.bt[i] = gs() * (2.2 + 5 * lean); this.clk = 0.6 + 0.4 * rnd();
        this.wob += (b - 1) * 0.0022 * Math.min(1, 3000 / rpm);
      }
      let dp = 0;
      if (this.burn[i] > 0) { const q = x + this.bt[i] * TR; if (q >= 0 && q < 200) { const w = this.wie[q | 0] * dth; dp = this.burn[i] * w / V; bl += w * this.burn[i]; } }
      p += dp;
      // valves
      let uE = 0, uI = 0; const e0 = this.ex0[k], aE = e0 + (this.ex1[k] - e0) * vt, i0 = this.in0[k], aI = i0 + (this.in1[k] - i0) * vt;
      if (aE > 0) {
        const r = this.eOf[i], D = p - 1 - 2 * inF[r]; uE = flow(aE * kE, D, this.rR); const cap = aE * 460 * (p > 1 ? p : 1); if (uE > cap) uE = cap;
        uE *= 1 + turb * (D > 0 ? Math.min(1, D) : 0.3); sE[r] += uE;
      }
      const iw = this.iB[i], fi = iw.get(this.dI[i % this.dI.length]);
      if (aI > 0) { uI = flow(aI * kI, 1 + 2 * fi + (sup - 1) - p, rI) * (1 + turb * 0.5); }
      // wave back up the intake runner, and its other end in the plenum
      const lf = this.iF[i], up = lf.get(this.dI[i % this.dI.length]); lf.put(fi - rI * uI);
      const dn = this.pl - up; iw.lp += (dn - iw.lp) * 0.45; iw.put(iw.lp * 0.985); sumI += (this.pl - 2 * up) / rI;
      p -= G * p * (dV + (uE - uI) * dt / (p > 0.2 ? p : 0.2)) / V; if (p < 0.02) p = 0.02; this.p[i] = p;
      // walls: the charge loses heat, more so without a burn
      p = this.p[i];
    }
    // ---- intake: plenum, throttle plate, tract, open mouth
    const tb = this.tB.get(this.dT), kt = this.kTh * (g.leak ?? 0.0022) * (1 + rpm * rpm / 6e6) + this.kTh * Math.pow(thr, 1.6), uT = flow(kt, 2 * tb - this.pl, this.rT) * (1 + this.tn * 0.02);
    this.pl += 1.4 * dt / this.vPl * (uT - sumI); if (this.pl > 1) this.pl = 1; else if (this.pl < -0.92) this.pl = -0.92;
    this.tfl += (tb - this.rT * uT - this.tfl) * 0.55; this.tF.put(this.tfl); const mo = this.tF.get(this.dT); this.mLP += (mo - this.mLP) * 0.15; this.tB.put(-this.mLP * this.kT);
    const uM = (mo + this.mLP * this.kT) / this.rT, dI = uM - this.oI; this.oI = uM; this.in = dI * 100 + this.tn2 * uM * uM * (g.suck ?? 0.06);
    // ---- exhaust: runners, collectors, pipe with silencers, tail
    const bn = this.bank, cf = this.cf, cb = this.cb, aR = this.aR, aC = this.aC;
    for (let b = 0; b < this.nb; b++) { cb[b] = this.cB[b].get(this.dC[b] * hs); cf[b] = cb[b] * aC; }
    const inB = this.inB;
    for (let r = 0; r < this.nr; r++) {
      this.rF[r].put(inF[r] + this.rR * sE[r]); const L = this.rF[r], d = this.dR[r] * hs; let v = L.get(d * (1 - Math.max(-0.2, Math.min(0.4, (g.steep ?? 0.45) * L.lp))));       // a strong wave overtakes itself: the front gets steeper
      L.lp += (v - L.lp) * 0.5; v *= 0.95 / (1 + 0.8 * v * v); inB[r] = v; cf[bn[r]] += v * aR;
    }
    let pj = 0;
    for (let b = 0; b < this.nb; b++) { cf[b] = 2 * cf[b] / (this.cnt[b] * aR + aC); }                                        // pressure at the junction
    for (let r = 0; r < this.nr; r++) { const L = this.rB[r], v = cf[bn[r]] - inB[r]; L.lp += (v - L.lp) * 0.3; L.put(L.lp * 0.9); }
    const s0 = this.seg[0]; let sum = 0;
    for (let b = 0; b < this.nb; b++) { this.cF[b].put(cf[b] - cb[b]); const L = this.cF[b]; let v = L.get(this.dC[b] * hs * (1 - Math.max(-0.2, Math.min(0.4, (g.steep ?? 0.45) * L.lp)))); L.lp += (v - L.lp) * 0.5; v /= 1 + 0.8 * v * v; inB[b] = v; sum += v; }
    const back = s0.B.get(s0.d * hs); let into;
    if (g.turbine) {                                                 // the turbine: a tight nozzle that swallows the sharp edges
      const up = sum / this.nb, u = flow(g.turbine * 1e-4 * kE, 2 * up - 2 * back, this.rCt + this.rP) * (1 + this.tn * 0.03); for (let b = 0; b < this.nb; b++) { const L = this.cB[b], v = 2 * up - this.rCt * u - inB[b]; L.lp += (v - L.lp) * 0.3; L.put(L.lp * 0.95); } into = back + this.rP * u; this.tt = (this.tt || 0) + (into - (this.tt || 0)) * (g.turbLP ?? 0.35); into = this.tt;
    } else { pj = 2 * (sum * aC + back * s0.a) / (this.nb * aC + s0.a); for (let b = 0; b < this.nb; b++) { const L = this.cB[b], v = pj - inB[b]; L.lp += (v - L.lp) * 0.3; L.put(L.lp * 0.96); } into = (pj - back) * 0.97; }
    const sg = this.seg; let f = into;
    for (let j = 0; j < sg.length; j++) {
      const s = sg[j]; s.F.put(f); let v = s.F.get(s.d * hs * (1 - Math.max(-0.2, Math.min(0.3, 0.3 * s.F.lp)))); s.F.lp += (v - s.F.lp) * s.hf; v = s.F.lp * s.k;
      const nx = sg[j + 1];
      if (nx) { const b2 = nx.B.get(nx.d * hs), pp = 2 * (s.a * v + nx.a * b2) / (s.a + nx.a), w = pp - v; s.B.lp += (w - s.B.lp) * s.hf * 0.45; s.B.put(s.B.lp * s.k); f = pp - b2; }
      else { this.tLP += (v - this.tLP) * 0.12; const w = -this.tLP * 0.92; s.B.lp += (w - s.B.lp) * s.hf * 0.45; s.B.put(s.B.lp * s.k); const u = (v - w) * s.a / (250 / 101325); const sp = u / s.a * 0.01; this.jet = sp;
        const d = u - this.oE * 0.975; this.oE = u; this.ex = d * 30 + n0 * (Math.min(2, sp * sp)) * (g.hiss ?? 0.006) + this.tn2 * Math.abs(sp) * (g.blow ?? 0.01); }
    }
    this.bl = bl * 1e4; this.clk = this.clk > 0 ? -this.clk * 0.6 - 1e-3 : 0;
  }
}

// ---------------------------------------------------------------- the whole car
// Early reflections: ground, walls, the car's own body. Each ear gets its own set, and the paths breathe with the air.
class Ears {
  constructor(sr, tl, tr, lp, dg) { this.dg = dg; this.low = 0; this.kl = 1 - Math.exp(-TAU * 420 / sr); this.b = new Float32Array(4096); this.w = 0; this.sr = sr; this.L = tl; this.R = tr; this.k = lp; this.lpL = 0; this.lpR = 0; this.wv = new Float64Array(tl.length * 2); this.l = 0; this.r = 0; this.c = 0; this.dl = new Float64Array(tl.length); this.dr = new Float64Array(tr.length); }
  run(x, amt) {       // the lows bend round everything and reach both ears alike; only what lies above is scattered
    this.low += (x - this.low) * this.kl; const hi = x - this.low, b = this.b, w = this.w; b[w] = hi; this.w = (w + 1) & 4095; const n = this.L.length;
    if ((this.c++ & 31) === 0) for (let i = 0; i < n; i++) { const v = this.wv; v[i] += nz() * 0.012 - v[i] * 0.0008; v[n + i] += nz() * 0.012 - v[n + i] * 0.0008; this.dl[i] = this.L[i][0] * this.sr * (1 + 0.02 * v[i]) + 1; this.dr[i] = this.R[i][0] * this.sr * (1 + 0.02 * v[n + i]) + 1; }
    let l = 0, r = 0;
    for (let i = 0; i < n; i++) {
      let d = this.dl[i], k = d | 0, f = d - k, a = b[(w - k) & 4095]; l += (a + (b[(w - k - 1) & 4095] - a) * f) * this.L[i][1];
      d = this.dr[i]; k = d | 0; f = d - k; a = b[(w - k) & 4095]; r += (a + (b[(w - k - 1) & 4095] - a) * f) * this.R[i][1];
    }
    this.lpL += (l - this.lpL) * this.k; this.lpR += (r - this.lpR) * this.k; const c = this.low + hi * this.dg; this.l = c + this.lpL * amt; this.r = c + this.lpR * amt;
  }
}
// a slow random walk around zero, for anything a real part never does twice the same way
class Drift { constructor(k) { this.k = k; this.v = 0; this.g = Math.sqrt(6 / k) * k * 0.7; } run() { return this.v += nz() * this.g - this.v * this.k; } }

export class Synth {
  constructor(sr) {
    this.sr = sr;
    this.p = { rpm: 950, thr: 0, slip: 0, speed: 0, limit: 7600, on: 0, lim: 0, cab: 0, small: 0 };
    this.rpm = 950; this.rpmT = 950; this.rpmV = 0; this.rpmN = 0; this.gap = sr / 60; this.since = 0; this.load = 0; this.slip = 0; this.on = 0; this.cab = 0;
    this.t = 0; this.k = 0; this.vt = 0;
    const B = (t, f, q, db) => new Biquad(t, f, q, sr, db);
    this.exLP = B('lp', 4000, 0.6); this.exLP2 = B('lp', 6000, 0.6); this.exHP = B('hp', 34, 0.7); this.body = B('pk', 210, 1.1, 3); this.inLP = B('lp', 2600, 0.6); this.inBP = B('pk', 420, 1.2, 4);
    this.bl1 = B('bp', 780, 1.6); this.bl2 = B('bp', 1750, 1.8); this.tick = B('bp', 4300, 1.4); this.ears = new Ears(sr, [[0.00171, 0.3], [0.00393, -0.27], [0.00717, 0.25], [0.01129, 0.22], [0.01763, -0.2], [0.02511, 0.17]], [[0.00233, -0.3], [0.00477, 0.27], [0.00849, 0.24], [0.01367, -0.22], [0.02039, 0.2], [0.02903, 0.17]], 0.75, 1);
    this.dc = 0; this.lo = 0; this.kLo = 1 - Math.exp(-TAU * 190 / sr); this.pe = 0; this.kPe = 1 - Math.exp(-TAU * 260 / sr); this.rL = B('bp', 2700, 0.6); this.rR = B('bp', 2700, 0.6); this.rL2 = B('lp', 6000, 0.6); this.rR2 = B('lp', 6000, 0.6); this.mid = 0; this.kMid = 1 - Math.exp(-TAU * 650 / sr); this.vb = B('hp', 170, 0.7); this.lv = 0.02; this.lift = 1;
    // inside: what the bulkhead, the floor and the air in the cabin let through
    this.cEx = B('lp', 420, 0.7); this.cEx2 = B('lp', 2600, 0.6); this.cIn = B('lp', 2700, 0.7); this.cHP = B('hp', 85, 0.7); this.cLP = B('lp', 8500, 0.6); this.cM = [B('pk', 74, 2, 1), B('pk', 128, 2.2, 3), B('pk', 208, 2.4, -3), B('pk', 335, 1.6, 4), B('pk', 760, 1.3, 5), B('pk', 1450, 1.5, 3)];
    this.cBl = B('bp', 260, 0.9); this.cBl2 = B('bp', 1150, 1.3); this.room = new Ears(sr, [[0.0013, 0.5], [0.0031, -0.4], [0.0054, 0.36], [0.0088, -0.26]], [[0.0017, -0.48], [0.0038, 0.42], [0.0063, -0.34], [0.0099, 0.26]], 0.6, 0.8); this.agc = 0.3; this.cMid = 0; this.cRoad = B('lp', 160, 0.8); this.cRoad2 = B('bp', 420, 0.8); this.hash = B('bp', 2300, 1.1);
    // tyres
    this.scrHP = B('hp', 700, 0.8); this.scrLP = B('lp', 2400, 0.7); this.scrubLP = B('lp', 320, 0.8); this.sq = [0, 1].map((i) => ({ ph: 0, a: 0, slow: new Drift(0.00004), fast: new Drift(0.006), amp: new Drift(0.0009), f: [980, 1290][i] }));
    // turbo, gearbox, road
    this.bovHP = B('hp', 1900, 0.7); this.bovBP = B('bp', 850, 0.9); this.srg = B('bp', 1500, 1.1); this.tbBP = B('bp', 3000, 6); this.tbAir = B('bp', 3000, 1.1); this.wj = new Drift(0.004); this.wj2 = new Drift(0.03); this.gj = new Drift(0.002);
    this.roadLP = B('lp', 220, 0.7); this.roadBP = B('bp', 620, 0.6); this.windBP = B('bp', 750, 0.55); this.gust = new Drift(0.00003);
    this.shaft = 0; this.wph = 0; this.whph = 0; this.fph = 0; this.spd = 0; this.boost = 0; this.bov = 0; this.bovAmp = 0; this.sp = 0; this.spf = 0; this.prevLoad = 0;
    // limiter
    this.limT = 0; this.limFire = true; this.bark = 0; this.gate = 1;
    this.q = []; this.ns = 0; this.odd = 0;              // ECU cut/resume events from the physics, scheduled to the sample
    this.pops = []; this.hits = [];
    // ambience
    this.brown = 0; this.crowdBP = B('bp', 650, 1.2); this.crowdBP2 = B('bp', 1500, 1.5);
    this.crowdMod = 0; this.cheer = 0;
    this.eng = null; this.pr = { gain: 1, turbo: 0, whistle: [2000, 0], bov: 0, flutter: 0, popGain: 1, crack: 1, limPop: 0, limHard: 1, bovType: 0, whine: 0.2, open: 0 };
  }

  setProf(pr) {
    this.pr = Object.assign({ popGain: 1, crack: 1, limPop: 0.45, limHard: 1, bovType: 1, whine: 0.2, open: 0 }, pr);
    if (pr.eng) {
      const g = JSON.parse(JSON.stringify(pr.eng)), o = this.pr.open;                    // a freer exhaust: the silencers take less away
      g.pipe = g.pipe.map(([L, d, hf, loss]) => [L, d > 80 ? d * (1 - 0.18 * o) : d, hf + (0.9 - hf) * (0.4 + 0.4 * o), loss * (1 - 0.6 * o)]); g.hiss = (g.hiss ?? 0.02) * (1 + o); if (g.turbLP) g.turbLP += (0.7 - g.turbLP) * 0.5 * o;
      this.eng = new Motor(this.sr, g); this.mix = Object.assign({ ex: 1, in: 0.1, bl: 1, tick: 1, bright: 1, body: [210, 1.1, 3], air: [420, 1.2, 4] }, g.mix);
      this.body.set('pk', ...this.mix.body); this.inBP.set('pk', ...this.mix.air);
      for (let i = 0; i < this.sr * 0.04; i++) this.eng.step(900, 0.05, true, 0, 0);       // let the pipes settle before anyone hears them
    }
    this.boost = 0; this.bov = 0;
  }

  msg(d) {
    if (d.p) {
      Object.assign(this.p, d.p);
      // the game speaks once a frame: glide from one value to the next at an even rate instead of stepping
      if (d.p.rpm !== undefined) { if (this.since > 0) this.gap += (Math.min(this.sr * 0.1, Math.max(64, this.since)) - this.gap) * 0.15; this.since = 0; this.rpmN = Math.max(32, Math.round(this.gap)); this.rpmV = (this.p.rpm - this.rpmT) / this.rpmN; if (Math.abs(this.p.rpm - this.rpmT) > 4000) { this.rpmT = this.p.rpm; this.rpmN = 0; } }
    }
    if (d.prof) this.setProf(d.prof);
    if (d.pop) this.addPop(d.pop, d.pan || 0);
    if (d.hit) this.hits.push({ t: 0, a: Math.min(1.2, d.hit), ph: 0, lp: 0 });
    if (d.clunk) { this.hits.push({ t: 0, a: 0.1 * d.clunk, ph: 0, lp: 0 }); if (this.p.thr > 0.5) this.bark = Math.max(this.bark, (0.25 + 0.35 * this.pr.open) * d.clunk); }       // the next gear bites: a nudge through the car, and the engine catches its breath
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
    const sr = this.sr, P = this.p, dt = 1 / sr, pr = this.pr, eng = this.eng, mx = this.mix;
    const kr = 1 - Math.exp(-dt / 0.005), kl = 1 - Math.exp(-dt / 0.014), ks = 1 - Math.exp(-dt / 0.07);
    for (let i = 0; i < n; i++) {
      this.t += dt; const k = this.k = (this.k + 1) & 1023; this.since++;
      this.on += (P.on - this.on) * 0.0005; this.cab += (P.cab - this.cab) * 0.0006;
      if (this.rpmN > 0) { this.rpmT += this.rpmV; this.rpmN--; }
      this.rpm += (this.rpmT - this.rpm) * kr;
      this.load += (P.thr - this.load) * kl;
      this.slip += (P.slip - this.slip) * ks;
      const rpm = this.rpm, load = this.load, cab = this.cab;

      // ---------- limiter: the real one lives in the physics, its cut and resume moments arrive here
      this.ns++;
      if (P.ext) {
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
          this.limFire = !this.limFire; this.limT = this.limFire ? 0.024 + rnd() * 0.008 : 0.034 + rnd() * 0.012;
          if (this.limFire) { this.bark = pr.limHard; if (rnd() < pr.limPop) this.addPop(0.18 + rnd() * 0.25, (rnd() - 0.5) * 0.6); }
        }
      } else { this.limFire = true; this.limT = 0; }
      const gT = this.limFire ? 1 : 0.1 + 0.2 * (1 - pr.limHard);
      this.gate += (gT - this.gate) * (gT > this.gate ? 0.35 : 0.02);
      this.bark *= 0.9985;

      // ---------- boost
      const bTarget = pr.turbo > 0 ? (P.als ? 0.95 : load * Math.max(0, Math.min(1, (rpm - 2800) / 4000))) : 0;   // anti-lag holds boost on the two-step
      this.boost += (bTarget - this.boost) * (bTarget > this.boost ? 0.00004 / (pr.lag || 1) : 0.0003);
      if (pr.bov > 0 && this.prevLoad > 0.6 && load < 0.35 && this.boost > 0.35 && this.bov < 0.05) { this.bov = 1; this.bovAmp = this.boost; this.boost *= 0.2; this.sp = 0; this.spf = 24 + rnd() * 5; }
      this.prevLoad = load;

      // ---------- engine
      let eL = 0, eR = 0, e0 = 0;
      if (eng) {
        // two-stage cams: above the switch point, under load, the big cam takes over within a turn or two of the crank
        const vtT = pr.vtec ? Math.min(1, Math.max(0, (rpm - pr.vtec + 60) / 120)) * Math.min(1, load * 1.6) : 0; this.vt += (vtT - this.vt) * 0.006; const vt = this.vt;
        eng.rich = this.bark; eng.step(rpm, load, this.limFire, vt, this.boost);
        if (eng.miss) { if (pr.limSpark && rnd() < pr.limPop * 0.18 * eng.miss) this.addPop(0.1 + rnd() * 0.22, (rnd() - 0.5) * 0.6); eng.miss = 0; }
        const top = Math.min(1.25, rpm / P.limit), swell = 0.8 + 0.5 * top * top, cl = load * (0.4 + 0.6 * this.gate);             // the closer to the red, the harder it sings
        if ((k & 63) === 0) { const f = (900 + 700 * pr.open + 2600 * cl * (0.45 + 0.75 * top) + 1700 * vt * cl + 2200 * this.bark * pr.limHard) * mx.bright * (1 + 0.05 * this.gust.v); this.exLP.set('lp', f * 1.9, 0.6); this.exLP2.set('lp', f * 3.2, 0.6); this.inLP.set('lp', 1100 + 2300 * cl + 1200 * vt, 0.6); }
        let ex = this.exHP.run(eng.ex) * mx.ex; this.lo += (ex - this.lo) * this.kLo; ex -= this.lo * 0.2; if (P.small) ex += this.vb.run(Math.abs(this.lo)) * 0.7;       // a phone cannot play the lowest notes: give the ear their overtones, it fills in the rest
         this.mid += (ex - this.mid) * this.kMid; ex += (ex - this.mid) * (1.5 - 0.9 * top); const inn = eng.in * mx.in, hit = eng.bl;
        const hi = 1 + 0.45 * vt * cl, knock = (this.bl1.run(hit) + this.bl2.run(hit) * 0.6) * mx.bl * (0.7 + 0.6 * load), tk = this.tick.run(eng.clk) * mx.tick;
        if (cab < 0.999) {
          const x = this.body.run(this.exLP2.run(this.exLP.run(ex))) * (0.8 + 0.2 * this.gate) + this.inBP.run(this.inLP.run(inn)) * hi + knock + tk;
          const drive = (pr.drive ?? 1.3) * (1 + 0.25 * vt * cl) * (0.75 + 0.55 * cl * swell + this.bark * 1.2);
          const s = x * drive * swell * 0.42; this.lv += (s * s - this.lv) * 0.00006;                                  // even out the deepest holes and the tallest peaks over the rev range, about half way
          if ((k & 63) === 0) { const want = 0.1 + (0.16 + 0.28 * top * top) * cl; this.lift += (Math.max(0.45, Math.min(2.4, (want / Math.sqrt(this.lv + 1e-5)) ** 0.75)) - this.lift) * 0.02; }
          e0 = Math.tanh(s * this.lift + 0.05) * pr.gain * 0.5 * (1 + Math.max(0, 0.9 - rpm / 2000) * (P.small ? 2.6 : 1)) * (0.35 + 0.65 * this.gate);
          this.dc += (e0 - this.dc) * 0.002; e0 -= this.dc; this.ears.run(e0, 0.8); // the crackle of torn air at the pipe: it swells and dies with every pulse, and each ear hears its own
          const a = Math.abs(e0); this.pe += (a - this.pe) * (a > this.pe ? 0.35 : this.kPe); const rs = this.pe * (0.2 + 0.36 * load) * (0.6 + 0.4 * top) * (mx.rasp ?? 1);
          eL = (this.ears.l + this.rL2.run(this.rL.run(nz())) * rs) * (1 - cab); eR = (this.ears.r + this.rR2.run(this.rR.run(nz())) * rs) * (1 - cab); e0 *= 1 - cab;
        }
        if (cab > 0.001) { this.inside(ex, inn * (0.85 + 0.75 * vt * cl), hit, tk, load, cl, vt, rpm, top); eL += this.cL * cab; eR += this.cR * cab; e0 += this.c0 * cab; }
      }

      // decel burble
      if (load < 0.15 && rpm > 3200 && P.speed > 2 && rnd() < dt * 5.5 * (rpm / 7600) * (pr.popRate ?? 1)) this.addPop(0.08 + rnd() * 0.16, (rnd() - 0.5) * 0.5);

      // ---------- turbo: the shaft is heard once per turn, never quite steady, inside a rush of air
      this.shaft += (this.boost - this.shaft) * (this.boost > this.shaft ? 0.0004 : 0.000035);
      const n1 = nz(), wf = ((pr.whistle[0] + 6500 * pr.whistle[1]) * (0.32 + 0.68 * this.shaft) + rpm * pr.whistle[1] * 0.12) * (1 + 0.004 * this.wj.run() + 0.0015 * this.wj2.run());
      let turbo = 0;
      if (pr.turbo > 0) {
        this.wph += TAU * wf * dt; if (this.wph > 1e4) this.wph -= TAU * 1000;
        if ((k & 63) === 0) { this.tbBP.set('bp', wf, 9); this.tbAir.set('bp', wf * 0.8, 1.1); }
        const sh = this.shaft * Math.sqrt(this.shaft) * pr.turbo * (0.45 + 0.55 * load);
        turbo = sh * (0.013 * Math.sin(this.wph) * (1 + 0.4 * this.wj2.v) + 0.03 * this.tbBP.run(n1) + 0.01 * this.tbAir.run(n1) * (0.4 + 0.6 * this.boost));
      }
      if (this.bov > 0.001) {
        const vent = pr.bovType !== 0; this.bov *= Math.exp(-dt / (vent ? 0.2 : 0.11));
        // the compressor stalls and gulps: sharp puffs, slower and lower as the pressure goes
        this.spf = Math.max(9, this.spf - 38 * dt); this.sp += this.spf * dt * (1 + 0.2 * this.gj.v); const pf = this.sp - (this.sp | 0), puff = Math.exp(-pf * 5) * Math.min(1, pf * 22);
        if ((k & 63) === 0) this.srg.set('bp', 700 + 1300 * this.bov, 1.1);
        turbo += this.srg.run(n1) * puff * this.bovAmp * pr.flutter * (vent ? 0.95 : 0.22) * Math.sqrt(this.bov);
        turbo += vent ? this.bovHP.run(n1) * this.bov * this.bovAmp * 0.5 * pr.bov * (1 - 0.6 * pr.flutter * (1 - puff)) : this.bovBP.run(n1) * this.bov * this.bovAmp * 0.36 * pr.bov;
      }
      // ---------- gears: input shaft and final drive mesh, every tooth a little different; straight-cut boxes scream
      this.spd += ((P.speed || 0) - this.spd) * 0.0005; const sp = this.spd, gj = this.gj.run();
      this.whph += TAU * rpm / 60 * dt; if (this.whph > 1e4) this.whph -= TAU * 1000; this.fph += TAU * sp * 0.51 * dt; if (this.fph > 1e4) this.fph -= TAU * 1000;
      const wl = pr.whine * Math.min(1, sp / 6) * (0.35 + 0.65 * (1 - load)) * Math.min(1, rpm / 2500), sf = this.whph, ff = this.fph;
      const whine = wl * 0.011 * (Math.sin(23 * sf + 0.5 * Math.sin(sf) + 0.35 * gj) * (0.75 + 0.35 * Math.sin(sf + 1)) + 0.3 * Math.sin(46 * sf + gj)) + pr.whine * 0.005 * Math.min(1, sp / 20) * Math.sin(61 * ff + 0.6 * Math.sin(ff) + 0.5 * gj) * (0.7 + 0.4 * Math.sin(ff * 0.5));
      // road and wind
      const gu = this.gust.run(), rn = nz(), road = this.roadLP.run(rn) * sp * 0.011 * (1 + 0.15 * gu) + this.roadBP.run(rn) * sp * 0.0008, wind = this.windBP.run(n1) * sp * sp * 0.00004 * (1 + 0.35 * gu);

      // ---------- tyres: rubber grips and lets go at a pitch that wanders with load; harder sliding turns it to a roar
      let tone = 0; const sl = this.slip;
      if (sl > 0.003) for (const o of this.sq) {
        const s = o.slow.run(), q = o.fast.run(), am = o.amp.run(); o.ph += TAU * o.f * (1 + 0.06 * s + 0.005 * q - 0.12 * Math.max(0, sl - 0.5)) * dt; if (o.ph > 1e4) o.ph -= TAU * 1000;
        o.a += ((am > -0.5 ? 1 : 0.25) - o.a) * 0.0012; const z = Math.sin(o.ph + 0.7 * Math.sin(o.ph)); tone += (z + 0.3 * Math.sin(2 * o.ph + q)) * o.a * (0.75 + 0.25 * am);
      }
      const sn = this.scrLP.run(this.scrHP.run(rn)), scrub = this.scrubLP.run(n1) * Math.min(1, sp / 10);
      const scr = ((0.14 - 0.04 * Math.min(1, sl)) * tone + (0.17 + 0.1 * sl) * sn * (1 + 0.25 * this.sq[0].amp.v) + 0.75 * scrub * (1 + 0.2 * this.sq[1].amp.v)) * sl;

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
      pL = Math.tanh(pL * 2.4) * 0.62; pR = Math.tanh(pR * 2.4) * 0.62;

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
      const cr = this.cheer > 0.004 ? (this.crowdBP.run(nz()) + 0.6 * this.crowdBP2.run(nz())) * this.cheer * 0.22 * (0.7 + 0.6 * this.crowdMod) : 0;
      const amb = (this.brown * 0.16 + cr) * (P.amb ?? 1);

      const on = this.on, dull = 1 - 0.55 * cab;
      const mono = (turbo * (1 - 0.3 * cab) + (scr + whine * (1 + 1.2 * cab) + (road + wind) * (1 - 0.35 * cab))) * on * (cab > 0.5 ? 1 : 1) + hv * 0.7;
      L[i] = mono + (eL + pL * dull) * on + amb * dull + sn * sl * 0.08 * on;
      R[i] = mono + (eR + pR * dull) * on + amb * dull - sn * sl * 0.08 * on;
      SL[i] = (e0 * 0.14 + scr * 0.1 + hv * 0.2) * on + pL * 0.9 * on * dull;
      SR[i] = (e0 * 0.14 + scr * 0.1 + hv * 0.2) * on + pR * 0.9 * on * dull;
    }
  }

  // sitting in it: the intake shouts through the bulkhead, the exhaust is a push from behind, the shell hums along
  inside(ex, inn, hit, tk, load, cl, vt, rpm, top) {
    const c = this.pr.cabin || {}, k = this.k;
    if ((k & 63) === 0) { this.cIn.set('lp', 2400 + 3200 * cl * (0.5 + 0.6 * top) + 2600 * vt * cl, 0.8); }
    this.cMid += (inn - this.cMid) * this.kMid; inn += (inn - this.cMid) * 1.6; let x = (this.cEx.run(ex) * (c.ex ?? 1) + this.cEx2.run(ex) * 0.75) * (0.85 + 0.15 * this.gate) + this.cIn.run(inn) * (c.in ?? 1) * (0.7 + 1.1 * load);
    x += (this.cBl.run(hit) * 0.9 + this.cBl2.run(hit) * 0.5) * (c.bl ?? 1) + this.hash.run(nz()) * (c.hash ?? 0.01) * Math.min(1.4, rpm / 6000) + tk * 0.25;
    for (const m of this.cM) x = m.run(x);
    x = this.cLP.run(this.cHP.run(x)) * (0.58 + 0.8 * top * top) * (1 + 0.35 * vt * cl);
    // a microphone or an ear in a loud car: quick to flinch, slow to relax
    const a = Math.abs(x); this.agc += (a - this.agc) * (a > this.agc ? 0.0009 : 0.00006); x *= 1 / (0.55 + 0.9 * this.agc);
    x = Math.tanh(x * (1.15 + 0.5 * cl * top)) * (c.gain ?? 0.38) * (0.62 + 0.38 * cl) * (0.4 + 0.6 * this.gate); this.room.run(x, 0.8); const y = Math.abs(x); this.pe += (y - this.pe) * (y > this.pe ? 0.35 : this.kPe); const rs = this.pe * (0.12 + 0.3 * load + 0.12 * vt * cl) * (0.6 + 0.4 * top); this.cL = this.room.l + this.rL2.run(this.rL.run(nz())) * rs; this.cR = this.room.r + this.rR2.run(this.rR.run(nz())) * rs; this.c0 = x * 0.2;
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
