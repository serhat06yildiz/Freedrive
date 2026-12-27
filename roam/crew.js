// The others in the room: where they are now, and what passes between their game and ours twenty times a second.
// Everyone drives his own car, so nobody feels the line. What arrives is a moment old; it is carried on to now (speed, and how that is changing), and the
// little that this was wrong by is made up for gently. The traffic they drive goes to roamtraffic.js.
const SIZE = 68, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), now = () => performance.now(), fin = (...v) => v.every(Number.isFinite), lim = (v, m) => Math.max(-m, Math.min(m, v));

export class Crew {
  constructor(net) {
    this.net = net; this.flow = null; this.n = 0; this.t = 0; this.a = [0, 0]; net.on('fast', (v, P) => { const k = v.getUint8(0); if (k === 1) this._state(v, P); else if (k === 2 && P.off !== null) { P.traf = now(); this.flow?.take(v, P.id, P.off); } });
    net.on('say', (d, P) => { if (d.q) P.quit = now(); else this.flow?.told(d, P.id); }); net.on('join', (P) => { P.first = true; P.traf = 0; P.quit = 0; }); net.on('gone', () => { if (this.flow) this.flow.handT = 0; });
  }
  // for the traffic (Flow.link)
  get id() { return this.net.me; }
  say(o, id) { this.net.say(o, id); }
  near(ox, oz) { const L = []; for (const P of this.net.players.values()) { if (!P.on) continue; const h = P.h ??= { id: P.id, send: (b) => this.net.fast(b, P), met: () => { P.first = false; } }; h.x = P.X - ox; h.z = P.Z - oz; h.y = P.y; h.psi = P.psi; h.vx = P.s.vx; h.vz = P.s.vz; h.first = P.first; h.awake = now() - P.s.at < 700; L.push(h); } return L; }
  // since then he has gone, or has let go of his cars
  gone(id, since) { const P = this.net.players.get(id); return !P || (P.gone && P.gone >= since - 50) || P.quit >= since - 50 || now() - P.at > 1300 || !P.on; }
  quiet(id) { const P = this.net.players.get(id); return P ? now() - P.traf : 1e9; }

  // where they are at this moment. level(X, Z, y, P): how high the road is there
  step(dt, me, level) {
    const net = this.net, t = now(); if (!net.room) return;
    for (const P of net.players.values()) {
      const s = P.s, was = P.on; P.on = !!s && !s.away && !P.gone && t - s.at < 2500; if (!P.on) continue; if (!was) { P.first = true; P.ex = P.ez = P.ep = 0; P.y = s.y; }
      const [x, z, h] = this._now(P, t), k = Math.exp(-dt * 9); P.ex *= k; P.ez *= k; P.ep *= k; P.X = x + P.ex; P.Z = z + P.ez; P.psi = wrap(h + P.ep); const y = level(P.X, P.Z, s.y, P); P.y += (y - P.y) * (Math.abs(y - P.y) > 3 ? 1 : Math.min(1, dt * 12)); P.d = Math.hypot(P.X - me.X, P.Z - me.Z);
    }
  }
  // my own car, to everyone, once it has been moved for this picture: often to who is near. me: { X, Z, y, psi, vx, vz, w, delta, slip, brake, lights, beam, away, pc, score, tp, tr }
  tell(dt, me) {
    const net = this.net, t = now(); if (!net.room) return; this.last = me; if (dt > 0 && this.v) { const k = Math.min(1, dt * 10); this.a[0] += (lim((me.vx - this.v[0]) / dt, 14) - this.a[0]) * k; this.a[1] += (lim((me.vz - this.v[1]) / dt, 14) - this.a[1]) * k; } this.v = [me.vx, me.vz];
    if ((this.t += dt) < 0.048) return; this.t = 0; const k = this.n++; let b = null; for (const P of net.players.values()) { const d = P.on ? Math.hypot(P.X - me.X, P.Z - me.Z) : 0; if (k % (me.away ? 10 : d > 3000 ? 10 : d > 700 ? 4 : 1)) continue; net.fast(b ??= this._pack(me, t), P); }
  }
  _now(P, t) { const s = P.s, a = Math.max(0, Math.min(0.6, (t - s.t) / 1000)), q = a * a / 2; return [s.X + s.vx * a + s.ax * q, s.Z + s.vz * a + s.az * q, s.psi + s.w * a]; }
  // off the road for a while (another place is being loaded, or he leaves): the others take his cars over at once
  idle() { this.flow?.quit(); if (!this.last || !this.net.room) return; const b = this._pack({ ...this.last, away: true }, now()); for (const P of this.net.players.values()) this.net.fast(b, P); }
  // [X, Z, heading] of somebody, also while nothing is being drawn here; null: not on the road yet
  where(P) { const s = P.s; return s && !s.away && !P.gone && now() - s.at < 4000 ? this._now(P, now()) : null; }
  _pack(m, t) {
    const b = new ArrayBuffer(SIZE), v = new DataView(b); v.setUint8(0, 1); v.setUint8(1, (m.brake ? 1 : 0) | (m.lights ? 2 : 0) | (m.beam ? 4 : 0) | (m.away ? 8 : 0)); v.setUint16(2, m.pc & 65535); v.setFloat64(4, t); v.setFloat64(12, m.X); v.setFloat64(20, m.Z); v.setFloat32(28, m.y); v.setFloat32(32, m.psi); v.setFloat32(36, m.vx); v.setFloat32(40, m.vz); v.setFloat32(44, this.a[0]); v.setFloat32(48, this.a[1]); v.setFloat32(52, m.w);
    v.setInt8(56, Math.round(lim(m.delta, 1.2) * 100)); v.setUint8(57, Math.round(Math.min(1, Math.max(0, m.slip)) * 255)); v.setInt8(58, Math.round(lim(m.tp, 0.6) * 200)); v.setInt8(59, Math.round(lim(m.tr, 0.6) * 200)); v.setUint32(60, Math.max(0, Math.min(4e9, Math.round(m.score)))); return b;
  }
  _state(v, P) {
    if (v.byteLength < SIZE || P.off === null) return; const t = Math.min(now(), v.getFloat64(4) - P.off), f = v.getUint8(1), s = { t, at: now(), X: v.getFloat64(12), Z: v.getFloat64(20), y: v.getFloat32(28), psi: v.getFloat32(32), vx: lim(v.getFloat32(36), 150), vz: lim(v.getFloat32(40), 150), ax: lim(v.getFloat32(44), 14), az: lim(v.getFloat32(48), 14), w: lim(v.getFloat32(52), 6), brake: !!(f & 1), lights: !!(f & 2), beam: !!(f & 4), away: !!(f & 8), delta: v.getInt8(56) / 100, slip: v.getUint8(57) / 255, tp: v.getInt8(58) / 200, tr: v.getInt8(59) / 200 };
    if (!fin(t, s.X, s.Z, s.y, s.psi, s.vx, s.vz, s.ax, s.az, s.w) || Math.abs(s.X) > 2.1e7 || Math.abs(s.Z) > 2.1e7) return; const o = P.s; if (o && t < o.t) return; P.pc = v.getUint16(2); P.pts = v.getUint32(60); P.s = s; if (!o || !P.on) return; const [x, z, h] = this._now(P, now()); if (Math.hypot(x - P.X, z - P.Z) > 12) { P.ex = P.ez = P.ep = 0; if (Math.hypot(x - P.X, z - P.Z) > 150) P.first = true; P.y = s.y; } else { P.ex = P.X - x; P.ez = P.Z - z; P.ep = wrap(P.psi - h); }
  }
}
