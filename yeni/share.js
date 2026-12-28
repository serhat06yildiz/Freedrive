// Online: one traffic for everybody, on whatever kind of road (roamtraffic.js: free roam, roadtraffic.js: a route).
// Every car is driven by one phone, its owner: the one whose player is nearest, or who has just hit it. He tells the others where it is, those only move it on
// in between (_ride), and it changes hands without anyone noticing (_hands). link: who else is there (crew.js), or null while one drives alone.
// What is left to the kind of road: live(c), held(c), _away, _free, _guest, _mine, _seat, _ride, _yield.
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
// a car as it goes over the line, 21 bytes: who, looks, how often it has changed hands, state, place (from the receiver, 5 cm), heading, speed, turning
const PACK = 21, NEAR2 = 150, newer = (a, b) => { const d = (a - b) & 255; return d > 0 && d < 128; }, i16 = (v) => Math.max(-32767, Math.min(32767, Math.round(v)));
export const LOOKS = 220, hash = (n, k) => { const v = Math.sin((n % 100003) * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v); };

export class Shared {
  // reach: from how far off one is told of a car, in metres
  constructor(rt, reach) { this.rt = rt; this.reach = reach; this.L = []; this.H = []; this.link = null; this.ids = new Map(); this.ban = new Map(); this.sendT = this.handT = 0; this.beatN = 0; this.hold = 0; }
  // room for somebody who is put down here
  clear(x, z) { const G = new Map(); for (const c of this.L) if (Math.hypot(c.x - x, c.z - z) < 14) { if (c.own) { G.get(c.own)?.push(c.id) ?? G.set(c.own, [c.id]); this.ban.set(c.id, performance.now() + 1500); } this._away(c); } for (const [id, x1] of G) this.link?.say({ x: x1 }, id); }
  // he sets off for another place, or leaves: whoever is nearest takes over his cars at once
  quit() { const N = this.link; if (N && this.L.some((c) => this.live(c) && !c.own)) N.say({ q: 1 }); }
  // out of the room: what is around goes on with drivers of our own
  part() { this.link = null; this.hold = 0; for (const c of this.L) if (c.own) { if (c.rs) this._mine(c); else this._away(c); } }
  // and from now on somebody else does
  _his(c, id) { const ox = this.rt.ox, oz = this.rt.oz; c.own = id; c.rs = { X: c.x + ox, Z: c.z + oz, y: c.y, psi: c.psi, vx: c.vx || 0, vz: c.vz || 0, w: 0, t: performance.now(), dyn: !!c.dyn }; c.hb = c.rs.t; c.dyn = c.tn = c.nx = c.gw = c.ride = null; c.pas = false; c.vr = 0; c.ex = c.ez = c.ep = 0; }
  // three times a second: cars to hand on, and cars nobody drives any more
  _hands(dt) {
    if ((this.handT -= dt) > 0) return; this.handT = 0.3; const N = this.link, H = this.H, now = performance.now(), G = new Map(); for (const [id, t] of this.ban) if (t < now) this.ban.delete(id);
    for (const c of this.L) {
      if (!c.own) { if (H.length < 2 || !c.id || this.held(c)) continue; const d = Math.hypot(c.x - H[0].x, c.z - H[0].z); let b = null, bd = d - 25; for (let i = 1; i < H.length; i++) { const e = Math.hypot(c.x - H[i].x, c.z - H[i].z); if (e < bd && H[i].awake) { bd = e; b = H[i]; } } if (!b) continue; this._his(c, b.id); c.sq = (c.sq + 1) & 255; c.gave = now; const g = G.get(b.id); if (g) g.push(c.id, c.sq); else G.set(b.id, [c.id, c.sq]); continue; }
      const age = now - c.hb; if (c.gave) { if (age > 1100) this._mine(c); continue; }
      if (N.gone(c.own, c.hb) || (age > 2500 && N.quiet(c.own) > 2500 && c.d < this.reach * 0.87)) { let b = 0, bd = 1e9; for (let i = 0; i < H.length; i++) { if (H[i].id === c.own) continue; const e = Math.hypot(c.x - H[i].x, c.z - H[i].z); if (e < bd) { bd = e; b = i; } } if (b === 0 && bd < this.reach * 1.4) this._mine(c); else if (age > 3500) { if (bd < 260) this._mine(c); else this._away(c); } } else if (age > 1500 && (N.quiet(c.own) < 600 || c.d > this.reach * 0.87 || age > 6000)) this._away(c);
    }
    for (const [id, g] of G) N.say({ g }, id);
  }
  // his cars, to each of the others: those near him ten times a second, those further off less often
  _send() {
    const N = this.link, { ox, oz } = this.rt, k = this.beatN++; for (const p of N.near(ox, oz)) { const T = []; let first = p.first; for (const c of this.L) { if (c.own || !c.id || !this.live(c)) continue; const d = Math.hypot(c.x - p.x, c.z - p.z); if (d > this.reach || (!first && d > NEAR2 && (k + c.i) % (d > 320 ? 4 : 2))) continue; T.push(c); } if (first && T.length) p.met();
      for (let a = 0; a < T.length; a += 52) { const n = Math.min(52, T.length - a), b = new ArrayBuffer(36 + n * PACK), v = new DataView(b), X = Math.round(p.x + ox), Z = Math.round(p.z + oz), Y = Math.round(p.y || 0); v.setUint8(0, 2); v.setUint8(1, n); v.setFloat64(4, performance.now()); v.setFloat64(12, X); v.setFloat64(20, Z); v.setFloat32(28, Y);
        for (let i = 0; i < n; i++) { const c = T[a + i], o = 36 + i * PACK; v.setUint32(o, c.id); v.setUint16(o + 4, c.i); v.setUint8(o + 6, c.sq); v.setUint8(o + 7, (c.dyn ? 1 : 0) | (c.grow < 0.5 ? 2 : 0) | (c.flash > 0 ? 4 : 0)); v.setInt16(o + 8, i16((c.x + ox - X) * 20)); v.setInt16(o + 10, i16((c.z + oz - Z) * 20)); v.setInt16(o + 12, i16((c.y - Y) * 50)); v.setInt16(o + 14, i16(wrap(c.psi) / Math.PI * 32767)); v.setInt16(o + 16, i16((c.vx || 0) * 100)); v.setInt16(o + 18, i16((c.vz || 0) * 100)); v.setInt8(o + 20, Math.max(-127, Math.min(127, Math.round((c.dyn ? c.vr : c.om || 0) * 40)))); }
        p.send(b); } }
  }
  // what comes from another phone: off is how far its clock is ahead of ours
  take(v, from, off) {
    const n = v.getUint8(1), now = performance.now(); if (v.byteLength < 36 + n * PACK) return; const X = v.getFloat64(12), Z = v.getFloat64(20), Y = v.getFloat32(28), t = Math.min(now, v.getFloat64(4) - off); if (![X, Z, Y, t].every(Number.isFinite) || now - t > 4000) return; if (this.hold > 0) this.hold = Math.min(this.hold, 0.25); const { ox, oz } = this.rt, me = this.me; if (!me) return;
    for (let i = 0; i < n; i++) {
      const o = 36 + i * PACK, id = v.getUint32(o), sq = v.getUint8(o + 6); if (!id || this.ban.has(id)) continue; const px = X + v.getInt16(o + 8) / 20, pz = Z + v.getInt16(o + 10) / 20; let c = this.ids.get(id);
      if (!c) { if (Math.hypot(px - ox - me.x, pz - oz - me.z) > this.reach * 1.19) continue; c = this._free(v.getUint16(o + 4) % 60000); if (!c) continue; c.id = id; this.ids.set(id, c); c.own = from; c.sq = sq; c.grow = v.getUint8(o + 7) & 2 ? 0.02 : 1; c.rs = null; this._guest(c); }
      else if (!c.own) { if (!newer(sq, c.sq) && !(sq === c.sq && from < this.link.id)) continue; this._his(c, from); c.sq = sq; }
      else if (c.own !== from) { if (!newer(sq, c.sq) && !(sq === c.sq && from < c.own)) continue; c.own = from; c.sq = sq; }
      else if (c.rs && t < c.rs.t - 1 && sq === c.sq) continue;
      { const fl = v.getUint8(o + 7) & 4; if (fl && !c.fl) c.flash = 0.75; c.fl = fl; } const was = c.rs ? [c.x, c.z, c.psi] : null; c.sq = sq; c.gave = 0; c.hb = now; const s = c.rs ??= {}; s.X = px; s.Z = pz; s.y = Y + v.getInt16(o + 12) / 50; s.psi = v.getInt16(o + 14) / 32767 * Math.PI; s.vx = v.getInt16(o + 16) / 100; s.vz = v.getInt16(o + 18) / 100; s.w = v.getInt8(o + 20) / 40; s.t = t; s.dyn = !!(v.getUint8(o + 7) & 1);
      const a = Math.min(0.7, Math.max(0, (now - t) / 1000)), P = this._on(s, a), x = P[0] - ox, z = P[1] - oz; if (was && Math.hypot(was[0] - x, was[1] - z) < 9) { c.ex = was[0] - x; c.ez = was[1] - z; c.ep = wrap(was[2] - P[2]); } else { c.ex = c.ez = c.ep = 0; c.y = s.y; c.psi = P[2]; } if (!was) { c.x = x; c.z = z; } this._seat(c, x, z, P[2]);
    }
  }
  // where it is a seconds later: on along the bend it is in
  _on(s, a) { const h = s.w * a / 2, c = Math.cos(h), n = Math.sin(h), k = s.dyn ? a * Math.max(0.4, 1 - a) : a; return s.dyn ? [s.X + s.vx * k, s.Z + s.vz * k, s.psi + s.w * k] : [s.X + (s.vx * c + s.vz * n) * a, s.Z + (s.vz * c - s.vx * n) * a, s.psi + s.w * a]; }
  // short messages: cars handed over, asked to go, flashed at; the owner of them has left
  told(d, from) {
    const mine = (id) => { const c = this.ids.get(id); return c && !c.own ? c : null; }; if (Array.isArray(d.g)) for (let i = 0; i + 1 < d.g.length && i < 600; i += 2) { const c = this.ids.get(d.g[i]); if (c && c.own === from) this._mine(c, d.g[i + 1] & 255); }
    if (Array.isArray(d.x)) for (const id of d.x.slice(0, 60)) { const c = mine(id); if (c) this._away(c); } if (Number.isFinite(d.y)) { const c = mine(d.y); if (c) this._yield(c); }
  }
}
