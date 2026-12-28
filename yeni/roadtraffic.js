// A route driven together: the cars on it, one traffic for everybody (share.js). How they drive is in canyon.js (_traffic); here is what is needed besides:
// how many there are to be, where they come in, and where on the road one is that somebody else drives. Alone on the road none of this is in use (link: null).
import { Shared, hash } from './share.js';
import { layout, laneOff } from './canyon.js';

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), LOOKS = 60, MOST = 110;

export class Row extends Shared {
  constructor(cy, rt) { super(rt, 1100); this.cy = cy; this.L = cy.traffic; this.fresh = false; this.t = 0; this.made = 0; this.tmp = [0, 0, 0, 0]; }
  live(c) { return !c.idle && !!(c.obj || c.own); }
  held(c) { return c.idle || !c.obj || c.dyn || c.ride || c.pas; }
  // together from now on. fresh: he has just come, and the first cars he sees are those that are there already
  join(link, fresh) { this.link = link; this.made = Math.floor(Math.random() * LOOKS); this.fresh = fresh; this.hold = fresh ? 2 : 0; for (const c of this.L) { c.own = null; if (fresh) this._away(c); else if (!c.id) this._name(c); } }
  _name(c) { c.id = 1 + Math.floor(Math.random() * 4294967294); c.sq = 0; c.own = null; this.ids.set(c.id, c); }
  // alone again, or off this road: what is not needed any more goes
  part() { super.part(); this.end(); }
  end() { this.link = null; this.ids.clear(); const L = this.L; for (let i = L.length - 1; i >= 0; i--) { const c = L[i]; if (c.idle || c.own) { this.cy._scrap(c); L.splice(i, 1); } else c.id = 0; } }
  // how many there are to be round one: the same for every phone, so that nobody brings more than the others can draw
  get want() { const k = this.cy.flowK ?? 1; return Math.round(24 * Math.min(k, 1.7)); }

  // before the cars are moved. me: { x, z, vx, vz }, L: where on the road that is, v: his speed along it
  begin(dt, me, L, v) {
    const N = this.link, H = this.H, { ox, oz } = this.rt, cy = this.cy; this.me = me; H.length = 0; H.push(me); me.s = L.s; me.d = L.d; me.v = v;
    for (const p of N.near(ox, oz)) { if (Math.hypot(p.x - me.x, p.z - me.z) > 2600) continue; const q = this.loc(p.x, p.z, p), th = cy.th[q.k]; p.s = q.s; p.d = q.d; p.v = p.vx * Math.sin(th) + p.vz * Math.cos(th); H.push(p); }
    if (this.last && Math.hypot(me.x - this.last[0], me.z - this.last[1]) > 150 && this.ox === ox && this.oz === oz) { this.quit(); for (const c of this.L) this._away(c); this.fresh = true; this.hold = 2; } this.last = [me.x, me.z]; this.ox = ox; this.oz = oz;
    for (const c of this.L) c.d = c.idle ? 1e9 : Math.hypot(c.x - me.x, c.z - me.z); this._hands(dt);
    if (this.fresh && this.hold > 0) { this.hold -= H.length > 1 ? dt : 9; if (this.hold > 0) return; } if (!this.fresh && (this.t -= dt) > 0) return; this.t = 0.4;
    const R = cy._reach() + 40; let n = 0; for (const c of this.L) if (!c.idle && c.d < R) n++; const want = this.want;
    for (let left = this.fresh ? 60 : 3; n < want && left > 0; left--) if (this._enter(L.s)) n++;
    if (n > want + 3) for (const c of this.L.filter((c) => !c.idle && !c.own && !c.dyn).sort((a, b) => b.d - a.d)) { if (n <= want || (this.off(c) < 520 && want)) break; this._away(c); n--; } this.n = n; this.fresh = false;
  }
  // metres along the road to whoever is nearest
  far(s) { let b = 1e9; for (const h of this.H) b = Math.min(b, Math.abs(s - h.s)); return b; }
  off(c) { let b = 1e9; for (const h of this.H) b = Math.min(b, Math.hypot(c.x - h.x, c.z - h.z)); return b; }
  by(c) { let b = this.H[0], e = 1e9; for (const h of this.H) { const d = Math.hypot(c.x - h.x, c.z - h.z); if (d < e) { e = d; b = h; } } return b; }
  // Where on the road a place is. o keeps where it was last (lk): on a hairpin the next loop may be nearer
  loc(x, z, o) {
    const cy = this.cy, n = cy.px.length; if (o.lk !== undefined && o.lk < n) { const q = cy.locate(x, z, o.lk); if (q.dist2 < 900) { o.lk = q.k; return q; } }
    let b = 1e18, k = cy.ni; for (let i = Math.max(0, cy.ni - 1400); i < Math.min(n, cy.ni + 1400); i += 8) { const e = (x - cy.px[i]) ** 2 + (z - cy.pz[i]) ** 2; if (e < b) { b = e; k = i; } } const q = cy.locate(x, z, k); o.lk = q.k; return q;
  }

  // (most cars do not come through the narrow streets of a town: if there is nothing else around, one of the few that do)
  _enter(sMe) {
    const cy = this.cy, rt = this.rt; let c = this._free(); if (!c) return false; if (c.few && this.shy > 2 && this.L.filter((o) => !o.idle && !o.few).length < this.want / 5) c = this.L.find((o) => o.idle && !o.few) || (this.L.length < MOST ? this._free([4, 9, 14, 19, 24, 29][Math.floor(Math.random() * 6)] + 2) : c);
    let ok = false; for (let t = 0; t < 12 && !ok; t++) { c.idle = false; c.seen = !this.fresh; cy._spawn(c, sMe, Math.random() < 0.8); ok = !(c.s < 0 || c.s > rt.len || (c.few && rt.city && cy._quiet(c.s)) || (c.dir < 0 && rt.uni(c.s)) || this.H.some((h, i) => i && Math.abs(h.s - c.s) < 260) || this.L.some((o) => o !== c && !o.idle && Math.abs(o.lane - c.lane) < 1.5 && Math.abs(o.s - c.s) < 14)); }
    if (!ok) { this._away(c); this.shy = (this.shy || 0) + 1; return false; } this.shy = 0;
    this._name(c); this._mind(c); c.v = cy._wish(c, c.s); const p = cy.at(c.s, c.lat, this.tmp); c.x = p[0]; c.z = p[2]; c.y = p[1]; c.psi = p[3] + (c.dir > 0 ? 0 : Math.PI); c.vx = Math.sin(c.psi) * c.v; c.vz = Math.cos(c.psi) * c.v; c.d = Math.hypot(c.x - this.me.x, c.z - this.me.z); return true;
  }
  _away(c) { if (c.id) { this.ids.delete(c.id); c.id = 0; } c.own = null; c.rs = null; c.gave = 0; c.ex = c.ez = c.ep = 0; c.skid = false; c.idle = true; c.dyn = c.ride = null; c.pas = c.side = false; c.vr = 0; c.v = 0; c.flash = 0; c.x = c.z = 1e9; c.d = 1e9; c.s = -1e9; c.lane = c.lat = 999; c.lk = undefined; if (c.obj) c.obj.root.visible = false; for (const q of c.col) q.x = 1e9; }
  _free(look) {
    let c = this.L.find((c) => c.idle && (look === undefined || c.i === look)); if (c) return c; if (look === undefined) look = this.made++ % LOOKS; if (this.L.length < MOST) { c = this.cy._car(look); this._away(c); return c; } c = this.L.find((c) => c.idle); if (c) this.cy._model(c, look); return c || null;
  }
  _guest(c) { c.idle = false; c.dir = 1; c.li = 0; c.sl = 0; c.s = -1e9; c.lane = c.lat = 999; c.lk = undefined; }
  // what kind of driver: goes with the car when it changes hands
  _mind(c) { const h = (k) => hash(c.id, k), heavy = c.i % 12 === 1 || c.len > 7; c.agg = !heavy && h(1) < 0.16; c.lim = heavy ? 0.66 + h(2) * 0.1 : c.agg ? 1.3 + h(2) * 0.45 : 0.85 + h(2) * 0.3; c.lcT = 1 + h(3) * 2; c.yieldT = 0; c.flash = 0; c.pas = c.side = false; c.wt = 0; c.tailT = 0; c.ride = null; c.dyn = null; c.vr = 0; }
  _mine(c, sq = (c.sq + 1) & 255) {
    const s = c.rs, v = Math.hypot(c.vx || 0, c.vz || 0), cy = this.cy; c.own = null; c.sq = sq; c.rs = null; c.gave = 0; this._mind(c); const q = this.loc(c.x, c.z, c); c.s = q.s; c.lat = q.d; c.v = v; if (s?.dyn) { c.dyn = { t: 0, rest: 0 }; c.vr = s.w || 0; return; }
    const ly = layout(q.s), half = q.d > 0 ? ly.eL : ly.eR; if (Math.abs(q.d) > half + 0.5) { if (!cy._onBig(c, cy.th[q.k])) c.dyn = { t: 0, rest: 0 }; return; }      // (on the big road beside this one, or anywhere else)
    let b = 0; for (let i = 1; i < ly.n; i++) if (Math.abs(q.d - laneOff(c.dir, i, q.s, ly)) < Math.abs(q.d - laneOff(c.dir, b, q.s, ly))) b = i; c.li = b; c.lane = c.lat;
  }
  _seat(c, x, z, psi) { const q = this.loc(x, z, c), ly = layout(q.s, this._l ??= {}); c.s = q.s; c.dir = Math.cos(psi - this.cy.th[q.k]) >= 0 ? 1 : -1; c.lat = c.lane = Math.abs(q.d) < (q.d > 0 ? ly.eL : ly.eR) + 1 ? q.d : 999; c.skid = !!c.rs.dyn; }
  // a car somebody else drives: on from where he last said it was
  _ride(c, dt) {
    const s = c.rs; if (!s) return; const { ox, oz } = this.rt, cy = this.cy, a = Math.min(0.7, Math.max(0, (performance.now() - s.t) / 1000)), P = this._on(s, a), k = Math.exp(-dt * 7); c.ex *= k; c.ez *= k; c.ep *= k; c.x = P[0] - ox + c.ex; c.z = P[1] - oz + c.ez; c.psi = wrap(P[2] + c.ep); c.vx = s.vx; c.vz = s.vz; c.v = Math.max(0, s.vx * Math.sin(P[2]) + s.vz * Math.cos(P[2]));
    c.s += c.dir * c.v * dt; let y = s.y, sl = 0; if (c.lane < 900) { const q = cy.yAt(c.s) + 0.02; if (Math.abs(q - y) < 2) { y = q; sl = (cy.yAt(c.s + c.dir * 3) - cy.yAt(c.s - c.dir * 3)) / 6; } } c.y += (y - c.y) * Math.min(1, dt * 14 + (Math.abs(y - c.y) > 1.5 ? 1 : 0)); c.sl += (sl - c.sl) * Math.min(1, dt * 8);
  }
  _yield(c) { if (c.li < layout(c.s).n - 1) { c.yieldT = 7; c.lcT = Math.min(c.lcT || 0, 0.35); } }
}
