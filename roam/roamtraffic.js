// Free roam: the traffic. Cars on every street around the player, from the motorway down to the lanes of a village, as many as that kind of street has per
// kilometre and lane. They keep to their lane, the limit and their distance, stop at red lights, give way where they turn off or join, overtake where
// there is a lane for it, and go on from street to street as the map joins them (roamcity.js, links).
// In canyon.js they stand in for the cars of a route: the same list (canyon.traffic), so lamps, close passes, bumps and the small map know them too.
// Online (this.link, crew.js) the traffic is one and the same for everybody. Every car is driven by one phone, its owner: the one whose player is nearest, or
// who has just hit it. He tells the others where it is, those only move it on in between (_ride), and it changes hands without anyone noticing (_hands).
import * as THREE from 'three';
import { SideTraffic } from './sideroads.js';
import { knockable, slide } from './vehicles.js';
import { laneOf as laneAt, ST } from './roads.js';

const DENS = { motorway: 11, trunk: 12, primary: 11, secondary: 9.5, tertiary: 6, minor: 1.8 }, RAMP = 5.5;      // cars per kilometre of lane, at "normal"
const RANK = { motorway: 6, trunk: 5, primary: 4, secondary: 3, tertiary: 2, minor: 1, service: 0 }, rank = (r) => (r.loop && r.one ? 7 : r.ramp ? 1.5 : RANK[r.cls] ?? 0);      // (who is on a roundabout goes first)
const COL = [0xe8e8e6, 0xe8e8e6, 0xb9bcc0, 0x3b3f46, 0x8e1f24, 0x27496d, 0xd9d4c5, 0x5c6066];
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), rnd = Math.random, clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lanes = (r, dir) => (r.one ? r.nl || (r.hw > 4.6 ? 3 : r.hw > 3.9 ? 2 : 1) : r.nb ? r.nb[dir > 0 ? 0 : 1] : 1);      // (as they are painted, city.js)
const laneOf = (r, k, dir) => { if (!r.one || r.nl) return laneAt(r, k, dir); const n = lanes(r, dir); return (k - (n - 1) / 2) * 2 * r.hw / n; };
const sees = (r) => r.cls !== 'service' && DENS[r.cls] !== undefined && r.x.length > 3;

// how fast a bend lets one go, point by point: metres a second
function bend(r) {
  const n = r.x.length, V = new Float32Array(n).fill(60); for (let i = 0; i < n; i++) { const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), k = Math.abs(wrap(r.th[b] - r.th[a])) / ((b - a) * ST || 1); V[i] = Math.min(60, Math.sqrt(2.7 / (k + 1e-4))); } return V;
}

// online: a car as it goes over the line, 21 bytes: who, looks, how often it has changed hands, state, place (from the receiver, 5 cm), heading, speed, turning
const PACK = 21, NEAR2 = 150, REACH2 = 640, LOOKS = 220, newer = (a, b) => { const d = (a - b) & 255; return d > 0 && d < 128; }, i16 = (v) => Math.max(-32767, Math.min(32767, Math.round(v))), hash = (n, k) => { const v = Math.sin((n % 100003) * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v); };

export class Flow {
  constructor(cy, rt) {
    this.cy = cy; this.rt = rt; this.L = []; this.t = 0; this.fresh = true; this.on = new Map(); this.R = 400; this.want = 0; this.ring = []; this.made = 0; this.cap = 150; this.H = []; this.link = null; this.ids = new Map(); this.ban = new Map(); this.sendT = this.handT = 0; this.beatN = 0; this.hold = 0;
    this.far = new SideTraffic(cy.group, 300); this.mesh = this.far.mesh; this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(0, 0, 0, 'YXZ'); this.p = new THREE.Vector3(); this.k = new THREE.Vector3(); this.c = new THREE.Color();
  }
  dispose() { this.far.dispose(); for (const c of this.L) c.obj?.root.removeFromParent(); this.L.length = 0; this.dead = true; }
  shift(dx, dz) { for (const c of this.L) if (c.tn) for (let i = 0; i < 8; i += 2) { c.tn.p[i] -= dx; c.tn.p[i + 1] -= dz; } }      // (x and z of the car itself: canyon.js, _recentre)
  clear(x, z) { const G = new Map(); for (const c of this.L) if (Math.hypot(c.x - x, c.z - z) < 14) { if (c.own) { G.get(c.own)?.push(c.id) ?? G.set(c.own, [c.id]); this.ban.set(c.id, performance.now() + 1500); } this._away(c); } for (const [id, x1] of G) this.link?.say({ x: x1 }, id); }

  // ---------------------------------------------------------------- where on the street
  // a point lt metres to the left of the middle, as seen by who drives in direction dir
  _at(r, f, dir, lt, o = this._o ??= {}) {
    const n = r.x.length, i = clamp(Math.floor(f), 0, n - 2), t = f - i, th = r.th[i] + wrap(r.th[i + 1] - r.th[i]) * t, d = lt * dir; o.x = r.x[i] + (r.x[i + 1] - r.x[i]) * t + Math.cos(th) * d; o.z = r.z[i] + (r.z[i + 1] - r.z[i]) * t - Math.sin(th) * d; o.y = r.y[i] + (r.y[i + 1] - r.y[i]) * t; o.psi = th + (dir < 0 ? Math.PI : 0); o.sl = (r.y[i + 1] - r.y[i]) / ST * dir; return o;
  }
  // the other way round: where on r, somewhere near its point i, a place is
  _in(r, i, x, z, dir) { let b = 1e9, f = i, l = 0; for (let k = Math.max(0, i - 3); k <= Math.min(r.x.length - 2, i + 3); k++) { const ux = r.x[k + 1] - r.x[k], uz = r.z[k + 1] - r.z[k], t = clamp(((x - r.x[k]) * ux + (z - r.z[k]) * uz) / (ux * ux + uz * uz || 1), 0, 1), dx = x - r.x[k] - ux * t, dz = z - r.z[k] - uz * t, d = Math.hypot(dx, dz); if (d < b) { b = d; f = k + t; const th = r.th[k]; l = dx * Math.cos(th) - dz * Math.sin(th); } } return [f, l * dir]; }
  _lim(r, dir) { const q = dir > 0 ? 0 : 1; r.lm ??= [0, 0]; if (!r.lm[q] || r.lmT !== this.town) { if (r.lmT !== this.town) { r.lm[0] = r.lm[1] = 0; r.lmT = this.town; } r.lm[q] = Math.min(130, this.rt.limitAt({ cls: r.cls, ramp: r.ramp, v: r.v ? r.v[q] : 0, edge: 0 })) / 3.6; if (r.cls === 'minor') r.lm[q] = Math.min(r.lm[q], 9.5); } return r.lm[q]; }

  // ---------------------------------------------------------------- how many, and where they come from
  // What is there of streets around the player; how far out that can be filled with the cars there are; places to come in at, out of sight
  _census(me) {
    const C = this.rt.cells2, D = 580, B = 29, k = this.cy.flowK ?? 1, n = Math.ceil(D / 48), s0 = this.sc ??= { i: -n, w: new Float32Array(B), all: [], cx: Math.floor(me.x / 48), cz: Math.floor(me.z / 48), ox: this.rt.ox, oz: this.rt.oz }; if (s0.ox !== this.rt.ox || s0.oz !== this.rt.oz) { this.sc = null; return false; } const { w, all, cx, cz } = s0;
    // (a strip of it with every picture, so that nobody notices)
    const to = this.fresh ? n : Math.min(n, s0.i + 1); if (k > 0) for (let i = s0.i; i <= to; i++) for (let j = -n; j <= n; j++) for (const q of C.get((cx + i) * 100003 + cz + j) || []) { const r = q.r; if (!sees(r) || q.i < 1 || q.i > r.x.length - 3) continue; const d = Math.hypot(q.x - me.x, q.z - me.z); if (d >= D) continue; const m = (r.ramp ? RAMP : DENS[r.cls]) * (r.one ? lanes(r, 1) : r.nb ? r.nb[0] + r.nb[1] : r.cls === 'minor' ? 1.6 : 2) * ST / 1000 * k; w[Math.floor(d / 20)] += m; all.push(q, d, m); }
    s0.i = to + 1; if (to < n) return false; this.sc = null; this._all = all;
    const most = this.most = Math.min(this.cap, Math.round((this.cy.flowMax || 64) * clamp(k, 0.5, 1.6))); let s = 0, b = 0; for (; b < B && (s + w[b] <= most || b < 10); b++) s += w[b]; this.R = b * 20; this.want = Math.min(most, Math.round(s));
    // (weighted draw of a few places near the rim of that; at the very start anywhere)
    const lo = this.fresh ? 22 : Math.max(150, this.R * 0.72), sp = Math.hypot(this.rt.v[0], this.rt.v[1]), sx = sp > 4 ? this.rt.v[0] / sp : 0, sz = sp > 4 ? this.rt.v[1] / sp : 0; let sum = 0; const P = []; for (let i = 0; i < all.length; i += 3) { const q = all[i], d = all[i + 1]; if (d < lo || d > this.R) continue; const a = this.fresh ? 1 : 1 + 0.8 * ((q.x - me.x) * sx + (q.z - me.z) * sz) / d; sum += all[i + 2] * a; P.push(q, sum); }
    this.ring = []; this.rv = [this.rt.ox, this.rt.oz]; for (let t = 0; t < (this.fresh ? 400 : 24) && P.length; t++) { const v = rnd() * sum; let a = 0, e = P.length / 2 - 1; while (a < e) { const m = (a + e) >> 1; if (P[m * 2 + 1] < v) a = m + 1; else e = m; } this.ring.push(P[a * 2]); } return true;
  }
  _away(c) { if (c.id) { this.ids.delete(c.id); c.id = 0; } c.own = null; c.rs = null; c.gave = 0; c.ex = c.ez = c.ep = 0; c.skid = false; c.r = null; c.tn = null; c.nx = null; c.gw = null; c.dyn = null; c.vr = 0; c.x = c.z = 1e9; if (c.obj) c.obj.root.visible = false; for (const q of c.col) q.x = 1e9; }
  // i: what it looks like (the same number is the same car on every phone)
  _new(i = this.link ? this.made++ % LOOKS : this.made++) {
    const c = { obj: null, x: 1e9, z: 1e9, y: 0, psi: 0, v: 0, col: [], r: null, grow: 1, own: null, id: 0, sq: 0, ex: 0, ez: 0, ep: 0 }; this._looks(c, i); knockable(c); const knock = c.knock; c.knock = (...a) => { if (c.own) this._mine(c); knock(...a); }; this.L.push(c); return c;
  }
  _looks(c, i) { const heavy = i % 11 === 6; c.obj?.root.removeFromParent(); c.obj = null; c.i = i; c.m = heavy ? 9000 : 1300; c.len = heavy ? 8.7 : 4.4; c.wid = heavy ? 2.5 : 1.8; c.col = []; c.heavy = heavy; c.color = heavy ? 0xe4e5e6 : COL[i * 5 % COL.length]; if (heavy) c.n = [1, 7, 3, 13, 19, 1][i % 6] + 12 * (i % 5); else { c.n = i; while ([1, 3, 7].includes(c.n % 12)) c.n += 13; } }
  // what kind of driver: goes with the car when it changes hands
  _mind(c) { const h = (k) => hash(c.id, k); c.agg = !c.heavy && h(1) < 0.14; c.lim = c.heavy ? 0.78 + h(2) * 0.12 : c.agg ? 1.18 + h(2) * 0.3 : 0.88 + h(2) * 0.22; c.keep = h(3) < 0.45; c.lcT = 1 + rnd() * 4; c.yieldT = 0; c.wait = c.stuck = 0; c.go = 0; c.look = null; c.tried = []; c.laps = 0; c.nx = c.gw = c.tn = c.dyn = null; c.vr = 0; c.ac = c.held = 0; c.by = false; c.sh = null; c.to = undefined; c.lost = false; }
  // its model, once it comes near for the first time; one with every picture
  _dress(c) {
    if (c.obj || c.job || !this.cy.make || this.busy) return; c.job = true; this.busy = true; const look = c.i; Promise.resolve(this.cy.make(c.n)).then((o) => {
      c.job = false; if (this.dead || !o || c.i !== look) return; c.obj = o; c.m = o.mass || 1300; c.len = o.len || 4.4; c.wid = o.wid || 1.8; c.circlesA = o.circles || [[1.2, 1.05], [-1.2, 1.05]]; c.col = c.circlesA.map(([off, r]) => ({ x: 1e9, z: 1e9, r, off, name: 'Traffic', body: c })); o.root.visible = false; o.root.traverse((m) => { if (m.material?.metalness === 0.3 && m.material.roughness === 0.35) c.color = m.material.color.getHex(); }); this.cy.group.add(o.root);
    }).catch(() => { c.job = false; });
  }
  _enter(c, q) {
    const r = q.r, dir = r.one || rnd() < 0.5 ? 1 : -1, n = lanes(r, dir), li = c.heavy ? 0 : Math.min(n - 1, Math.floor(rnd() * n)), lt = laneOf(r, li, dir), f = q.i + rnd() * 0.9; for (const o of this.L) if (o.r === r && o.dir === dir && Math.abs(o.f - f) * ST < 9 + (o.len + c.len) / 2 && Math.abs(o.lt - lt) < 1.9) return false; if (this.rt.city.signals.by.get(r)?.some((h) => h.dir === dir && (h.f - f) * dir * ST > -14 && (h.f - f) * dir * ST < 12)) return false;
    const P = this._at(r, f, dir, lt); if (this.L.some((o) => o.r && o.r !== r && Math.hypot(o.x - P.x, o.z - P.z) < 9)) return false; if (this.fresh && Math.hypot(P.x - this.me.x, P.z - this.me.z) < 18) return false; for (let i = 1; i < this.H.length; i++) if (Math.hypot(P.x - this.H[i].x, P.z - this.H[i].z) < 150) return false;      // (nor before the eyes of the others)
    c.r = r; c.f = f; c.dir = dir; c.li = li; c.lt = lt; c.x = P.x; c.z = P.z; c.y = P.y; c.psi = P.psi; c.sl = P.sl; c.id = 1 + Math.floor(rnd() * 4294967294); c.sq = 0; c.own = null; this.ids.set(c.id, c); this._mind(c); c.grow = this.fresh ? 1 : 0.02; c.d = Math.hypot(P.x - this.me.x, P.z - this.me.z); c.v = this._lim(r, dir) * c.lim * 0.9; r.bv ??= bend(r); c.v = Math.min(c.v, r.bv[Math.round(f)]); return true;
  }

  // ---------------------------------------------------------------- picture by picture. me: { x, z, y, psi, vx, vz } or null
  update(dt, me, obs) {
    const rt = this.rt, L = this.L, N = this.link, H = this.H; if (!me) return; this.me = me; this.town = rt.town > 0.5 || rt.built > 0.5 ? 1 : 0; H.length = 0; H.push(me); if (N) for (const p of N.near(rt.ox, rt.oz)) if (Math.hypot(p.x - me.x, p.z - me.z) < 1500) H.push(p);
    if (this.last && Math.hypot(me.x - this.last[0], me.z - this.last[1]) > 150 && this.ox === rt.ox && this.oz === rt.oz) { this.quit(); this.fresh = true; this.hold = N ? 2 : 0; for (const c of L) this._away(c); } this.last = [me.x, me.z]; this.ox = rt.ox; this.oz = rt.oz;
    if (N) this._hands(dt); const far = (c) => { let d = 1e9; for (const h of H) d = Math.min(d, Math.hypot(c.x - h.x, c.z - h.z)); return d; };
    if ((this.t -= dt) < 0 || this.fresh) {
      if (this._census(me)) this.t = 0.4; let n = 0; const out = this.R * 1.15 + 50; for (const c of L) { if (c.r?.gone) { if (c.own) c.r = null; else this._away(c); } if (!c.r && !c.dyn && !c.own) continue; const d = Math.hypot(c.x - me.x, c.z - me.z); if (d <= out) n++; else if (!c.own && (H.length < 2 || far(c) > out)) this._away(c); }
      if (n > this.want + 6) for (const c of L.filter((c) => c.r && !c.dyn && !c.own).sort((a, b) => Math.hypot(b.x - me.x, b.z - me.z) - Math.hypot(a.x - me.x, a.z - me.z))) { if (n <= this.want || (far(c) < 130 && (this.cy.flowK ?? 1) > 0)) break; this._away(c); n--; } this.n = n;
    }
    // (online the first ones to come are those that are there already)
    if (this.fresh && N && this.hold > 0) this.hold -= H.length > 1 ? dt : 9; const start = this.fresh; if (this.ring.length && this.n < this.want && !(start && N && this.hold > 0)) { let left = start ? 1e3 : 2; while (this.ring.length && this.n < this.want && left-- > 0) { const q = this.ring.pop(); if (q.r.gone) continue; const c = this._free(); if (!c) break; if (this._enter(c, q)) this.n++; } } if (start && this._all?.length && !(N && this.hold > 0)) this.fresh = false;
    // who is on which street
    const on = this.on; on.clear(); const put = (r, c) => { const l = on.get(r); if (l) l.push(c); else on.set(r, [c]); }; for (const c of L) if (c.r) put(c.r, c);
    for (const h of H) { const s = rt.city.street(h.x, h.z, h.y ?? null, 1), a = h.psi ?? 0; h.q = s && s.t < 0.6 ? { r: s.q.r, f: s.q.i + s.al / ST, l: s.lat } : null; h.vf = (h.vx ?? 0) * Math.sin(a) + (h.vz ?? 0) * Math.cos(a); if (h.q) h.q.dir = Math.cos(a - h.q.r.th[s.q.i]) >= 0 ? 1 : -1; } this.mq = me.q;
    const wall = (x, z, r) => this.cy.wall(x, z, r);
    this.odd = !this.odd; for (const c of L) {
      if (c.own) { this._ride(c, dt); continue; } const who = H.length < 2 ? me : this._by(c);
      if (c.d > 170 && c.d < 1e8 && !c.dyn && c.r && !start && (c.i & 1) === (this.odd ? 1 : 0)) { c.ac = (c.ac || 0) + dt; c.x += c.vx * dt; c.z += c.vz * dt; continue; }      // (far off every other one only rolls on)
      if (c.dyn) { this._slide(c, dt, who, wall); continue; } if (!c.r) continue; if (c.r.gone || !this._drive(c, dt + (c.ac || 0), who)) { this._away(c); continue; } c.ac = 0; if (!c.r) continue;
      const P = c.tn ? this._curve(c) : this._at(c.r, c.f, c.dir, c.lt), k = c.tn ? 1 : Math.min(1, dt * (3 + c.v * 0.25)); let a = P.psi; if (!c.tn && c.v > 1) a -= clamp((c.lv || 0) / c.v, -0.2, 0.2) * -1; const h0 = c.psi; c.psi += wrap(a - c.psi) * k; if (dt > 0) c.om = (c.om || 0) * 0.7 + clamp(wrap(c.psi - h0) / dt, -2, 2) * 0.3; c.psi = wrap(c.psi); c.x = P.x; c.z = P.z; if (c.ex || c.ez) { const q = Math.exp(-dt * 2.5); c.ex *= q; c.ez *= q; if (Math.abs(c.ex) + Math.abs(c.ez) < 0.01) c.ex = c.ez = 0; c.x += c.ex; c.z += c.ez; } c.y += (P.y - c.y) * Math.min(1, dt * 14 + (Math.abs(P.y - c.y) > 1.5 ? 1 : 0)); c.sl += (P.sl - c.sl) * Math.min(1, dt * 6); c.vx = Math.sin(c.psi) * c.v; c.vz = Math.cos(c.psi) * c.v;
    }
    if (N && (this.sendT -= dt) <= 0) { this.sendT = Math.max(0, this.sendT + 0.1); this._send(); } this._show(dt, me, obs);
  }
  _by(c) { let b = this.H[0], bd = 1e9; for (const h of this.H) { const d = Math.hypot(c.x - h.x, c.z - h.z); if (d < bd) { bd = d; b = h; } } return b; }
  _free(look) { const idle = (c) => !c.r && !c.dyn && !c.own; if (look === undefined) { let c = this.L.find(idle); if (c || this.L.length >= (this.link ? 320 : this.cap)) return c || null; return this._new(); } let c = this.L.find((c) => c.i === look && idle(c)); if (c) return c; if (this.L.length < 320) return this._new(look); c = this.L.find((c) => idle(c) && !c.obj && !c.job) || this.L.find((c) => idle(c) && !c.job); if (c) this._looks(c, look); return c || null; }

  // ---------------------------------------------------------------- online: one traffic for everybody
  // he sets off for another place, or leaves: whoever is nearest takes over his cars at once
  quit() { const N = this.link; if (N && this.L.some((c) => (c.r || c.dyn) && !c.own)) N.say({ q: 1 }); }
  // out of the room: what is around goes on with drivers of our own
  part() { this.link = null; this.hold = 0; for (const c of this.L) if (c.own) { if (c.rs) this._mine(c); else this._away(c); } }
  // from now on this phone drives it: the nearest one, or he has just run into it
  _mine(c, sq = (c.sq + 1) & 255) {
    const s = c.rs, v = Math.hypot(c.vx || 0, c.vz || 0); c.own = null; c.sq = sq; c.rs = null; c.gave = 0; this._mind(c); if (s?.dyn || !c.r || c.r.gone) { c.dyn = { t: 0, rest: 0 }; c.vr = s?.w || 0; c.r = null; return; }
    const n = lanes(c.r, c.dir); let b = 0; for (let i = 1; i < n; i++) if (Math.abs(laneOf(c.r, i, c.dir) - c.lt) < Math.abs(laneOf(c.r, b, c.dir) - c.lt)) b = i; c.li = b; c.v = v; const P = this._at(c.r, c.f, c.dir, c.lt); c.ex = c.x - P.x; c.ez = c.z - P.z; if (Math.hypot(c.ex, c.ez) > 6) c.ex = c.ez = 0;
  }
  // and from now on somebody else does
  _his(c, id) { const ox = this.rt.ox, oz = this.rt.oz; c.own = id; c.rs = { X: c.x + ox, Z: c.z + oz, y: c.y, psi: c.psi, vx: c.vx || 0, vz: c.vz || 0, w: 0, t: performance.now(), dyn: !!c.dyn }; c.hb = c.rs.t; c.dyn = c.tn = c.nx = c.gw = null; c.vr = 0; c.ex = c.ez = c.ep = 0; }
  // three times a second: cars to hand on, and cars nobody drives any more
  _hands(dt) {
    if ((this.handT -= dt) > 0) return; this.handT = 0.3; const N = this.link, H = this.H, now = performance.now(), G = new Map(); for (const [id, t] of this.ban) if (t < now) this.ban.delete(id);
    for (const c of this.L) {
      if (!c.own) { if (H.length < 2 || !c.r || c.tn || c.dyn || c.go > 0) continue; const d = Math.hypot(c.x - H[0].x, c.z - H[0].z); let b = null, bd = d - 25; for (let i = 1; i < H.length; i++) { const e = Math.hypot(c.x - H[i].x, c.z - H[i].z); if (e < bd && H[i].awake) { bd = e; b = H[i]; } } if (!b) continue; this._his(c, b.id); c.sq = (c.sq + 1) & 255; c.gave = now; const g = G.get(b.id); if (g) g.push(c.id, c.sq); else G.set(b.id, [c.id, c.sq]); continue; }
      const age = now - c.hb; if (c.gave) { if (age > 1100) this._mine(c); continue; }
      if (N.gone(c.own, c.hb) || (age > 2500 && N.quiet(c.own) > 2500 && c.d < 560)) { let b = 0, bd = 1e9; for (let i = 0; i < H.length; i++) { if (H[i].id === c.own) continue; const e = Math.hypot(c.x - H[i].x, c.z - H[i].z); if (e < bd) { bd = e; b = i; } } if (b === 0 && bd < 900) this._mine(c); else if (age > 3500) { if (bd < 260) this._mine(c); else this._away(c); } } else if (age > 1500 && (N.quiet(c.own) < 600 || c.d > 560 || age > 6000)) this._away(c);
    }
    for (const [id, g] of G) N.say({ g }, id);
  }
  // his cars, to each of the others: those near him ten times a second, those further off less often
  _send() {
    const N = this.link, { ox, oz } = this.rt, k = this.beatN++; for (const p of N.near(ox, oz)) { const T = []; let first = p.first; for (const c of this.L) { if (c.own || !c.id || (!c.r && !c.dyn)) continue; const d = Math.hypot(c.x - p.x, c.z - p.z); if (d > REACH2 || (!first && d > NEAR2 && (k + c.i) % (d > 320 ? 4 : 2))) continue; T.push(c); } if (first && T.length) p.met();
      for (let a = 0; a < T.length; a += 52) { const n = Math.min(52, T.length - a), b = new ArrayBuffer(36 + n * PACK), v = new DataView(b), X = Math.round(p.x + ox), Z = Math.round(p.z + oz), Y = Math.round(p.y || 0); v.setUint8(0, 2); v.setUint8(1, n); v.setFloat64(4, performance.now()); v.setFloat64(12, X); v.setFloat64(20, Z); v.setFloat32(28, Y);
        for (let i = 0; i < n; i++) { const c = T[a + i], o = 36 + i * PACK; v.setUint32(o, c.id); v.setUint16(o + 4, c.i); v.setUint8(o + 6, c.sq); v.setUint8(o + 7, (c.dyn ? 1 : 0) | (c.grow < 0.5 ? 2 : 0)); v.setInt16(o + 8, i16((c.x + ox - X) * 20)); v.setInt16(o + 10, i16((c.z + oz - Z) * 20)); v.setInt16(o + 12, i16((c.y - Y) * 50)); v.setInt16(o + 14, i16(wrap(c.psi) / Math.PI * 32767)); v.setInt16(o + 16, i16((c.vx || 0) * 100)); v.setInt16(o + 18, i16((c.vz || 0) * 100)); v.setInt8(o + 20, Math.max(-127, Math.min(127, Math.round((c.dyn ? c.vr : c.om || 0) * 40)))); }
        p.send(b); } }
  }
  // what comes from another phone: off is how far its clock is ahead of ours
  take(v, from, off) {
    const n = v.getUint8(1), now = performance.now(); if (v.byteLength < 36 + n * PACK) return; const X = v.getFloat64(12), Z = v.getFloat64(20), Y = v.getFloat32(28), t = Math.min(now, v.getFloat64(4) - off); if (![X, Z, Y, t].every(Number.isFinite) || now - t > 4000) return; if (this.hold > 0) this.hold = Math.min(this.hold, 0.25); const { ox, oz } = this.rt, me = this.me; if (!me) return;
    for (let i = 0; i < n; i++) {
      const o = 36 + i * PACK, id = v.getUint32(o), sq = v.getUint8(o + 6); if (!id || this.ban.has(id)) continue; const px = X + v.getInt16(o + 8) / 20, pz = Z + v.getInt16(o + 10) / 20; let c = this.ids.get(id);
      if (!c) { if (Math.hypot(px - ox - me.x, pz - oz - me.z) > 760) continue; c = this._free(v.getUint16(o + 4) % 60000); if (!c) continue; c.id = id; this.ids.set(id, c); c.own = from; c.sq = sq; c.r = null; c.grow = v.getUint8(o + 7) & 2 ? 0.02 : 1; c.rs = null; c.f = 0; c.dir = 1; c.lt = 0; c.li = 0; c.sl = 0; }
      else if (!c.own) { if (!newer(sq, c.sq) && !(sq === c.sq && from < this.link.id)) continue; this._his(c, from); c.sq = sq; }
      else if (c.own !== from) { if (!newer(sq, c.sq) && !(sq === c.sq && from < c.own)) continue; c.own = from; c.sq = sq; }
      else if (c.rs && t < c.rs.t - 1 && sq === c.sq) continue;
      const was = c.rs ? [c.x, c.z, c.psi] : null; c.sq = sq; c.gave = 0; c.hb = now; const s = c.rs ??= {}; s.X = px; s.Z = pz; s.y = Y + v.getInt16(o + 12) / 50; s.psi = v.getInt16(o + 14) / 32767 * Math.PI; s.vx = v.getInt16(o + 16) / 100; s.vz = v.getInt16(o + 18) / 100; s.w = v.getInt8(o + 20) / 40; s.t = t; s.dyn = !!(v.getUint8(o + 7) & 1);
      const a = Math.min(0.7, Math.max(0, (now - t) / 1000)), P = this._on(s, a), x = P[0] - ox, z = P[1] - oz; if (was && Math.hypot(was[0] - x, was[1] - z) < 9) { c.ex = was[0] - x; c.ez = was[1] - z; c.ep = wrap(was[2] - P[2]); } else { c.ex = c.ez = c.ep = 0; c.y = s.y; c.psi = P[2]; } if (!was) { c.x = x; c.z = z; } this._seat(c, x, z, P[2]);
    }
  }
  // where it is a seconds later: on along the bend it is in
  _on(s, a) { const h = s.w * a / 2, c = Math.cos(h), n = Math.sin(h), k = s.dyn ? a * Math.max(0.4, 1 - a) : a; return s.dyn ? [s.X + s.vx * k, s.Z + s.vz * k, s.psi + s.w * k] : [s.X + (s.vx * c + s.vz * n) * a, s.Z + (s.vz * c - s.vx * n) * a, s.psi + s.w * a]; }
  // on which street that is: the drivers here have to know him too
  _seat(c, x, z, psi) {
    if (c.rs.dyn) { c.r = null; c.skid = true; return; } c.skid = false; const r = c.r; if (r && !r.gone) { const [f, l] = this._in(r, Math.round(c.f), x, z, c.dir), i = clamp(Math.floor(f), 0, r.x.length - 2), h = r.th[i] + (c.dir < 0 ? Math.PI : 0); if (f > 0.01 && f < r.x.length - 1.01 && Math.abs(l) < r.hw + 0.8 && Math.abs(wrap(psi - h)) < 0.5) { c.f = f; c.lt = l; return; } }
    const s = this.rt.city.street(x, z, c.rs.y, 0.8); if (!s || !sees(s.q.r)) { c.r = null; return; } const R = s.q.r, a = Math.cos(psi - R.th[s.q.i]); if (Math.abs(a) < 0.6) { c.r = null; return; } c.r = R; c.dir = a >= 0 ? 1 : -1; c.f = clamp(s.q.i + s.al / ST, 0.01, R.x.length - 1.01); c.lt = s.lat * c.dir;
  }
  // a car somebody else drives: on from where he last said it was
  _ride(c, dt) {
    const s = c.rs; if (!s) return; const { ox, oz } = this.rt, a = Math.min(0.7, Math.max(0, (performance.now() - s.t) / 1000)), P = this._on(s, a), k = Math.exp(-dt * 7); c.ex *= k; c.ez *= k; c.ep *= k; c.x = P[0] - ox + c.ex; c.z = P[1] - oz + c.ez; c.psi = wrap(P[2] + c.ep); c.vx = s.vx; c.vz = s.vz; c.v = Math.max(0, s.vx * Math.sin(P[2]) + s.vz * Math.cos(P[2]));
    let y = s.y, sl = 0; if (c.r && !c.r.gone) { c.f = clamp(c.f + c.dir * c.v * dt / ST, 0.01, c.r.x.length - 1.01); const q = this._at(c.r, c.f, c.dir, c.lt); if (Math.abs(q.y - y) < 2.5) { y = q.y; sl = q.sl; } } c.y += (y - c.y) * Math.min(1, dt * 14 + (Math.abs(y - c.y) > 1.5 ? 1 : 0)); c.sl += (sl - c.sl) * Math.min(1, dt * 6);
  }
  // short messages: cars handed over, asked to go, flashed at; the owner of them has left
  told(d, from) {
    const mine = (id) => { const c = this.ids.get(id); return c && !c.own ? c : null; }; if (Array.isArray(d.g)) for (let i = 0; i + 1 < d.g.length && i < 600; i += 2) { const c = this.ids.get(d.g[i]); if (c && c.own === from) this._mine(c, d.g[i + 1] & 255); }
    if (Array.isArray(d.x)) for (const id of d.x.slice(0, 60)) { const c = mine(id); if (c) this._away(c); } if (Number.isFinite(d.y)) { const c = mine(d.y); if (c) this._yield(c); }
  }
  _yield(c) { if (c.li > 0) { c.yieldT = 7; c.lcT = Math.min(c.lcT, 0.35); } }

  // ---------------------------------------------------------------- one driver
  // the nearest one before and behind him on r, in the lane lt metres to the left of its middle
  _near(c, r, f, dir, lt, o = {}) {
    o.gA = 1e4; o.vA = 60; o.who = null; o.gB = 1e4; o.vB = 0; for (const q of this.on.get(r) || []) { if (q === c || q.dir !== dir) continue; if (Math.abs(q.lt - lt) > 1.9 && !(q.to !== undefined && Math.abs(q.to - lt) < 1)) continue; const g = (q.f - f) * dir * ST, h = Math.abs(g) - (q.len + c.len) / 2; if (g > 0 || (g === 0 && q.i < c.i)) { if (h < o.gA) { o.gA = h; o.vA = q.v; o.who = q; } } else if (h < o.gB) { o.gB = h; o.vB = q.v; } }
    for (const p of this.H) { const m = p.q; if (!m || m.r !== r || Math.abs(m.l * dir - lt) >= 1.95) continue; const g = (m.f - f) * dir * ST, h = Math.abs(g) - (4.4 + c.len) / 2, v = p.vf * m.dir * dir; if (g > 0) { if (h < o.gA) { o.gA = h; o.vA = v; o.who = 'me'; } } else if (h < o.gB) { o.gB = h; o.vB = v; } } return o;
  }
  // Is somebody coming who goes first where he wants to cross or join R at its point i? way: 0 both ways, or the one he will drive; t: seconds he leaves them
  _busy(c, R, i, way, t) {
    const G = [R.hw + 4, 0]; for (const q of this.on.get(R) || []) { if (q === c || (way && q.dir !== way)) continue; const g = (i - q.f) * q.dir * ST; if (g > -G[0] && g < Math.max(q.v < 1.5 ? 6 : 13, q.v * t)) return true; }
    for (const p of this.H) { const m = p.q; if (m && m.r === R) { const v = p.vf * m.dir, g = (i - m.f) * Math.sign(v || 1) * ST; if (g > -G[0] && g < Math.max(Math.abs(v) < 1 ? 7 : 14, Math.abs(v) * t)) return true; } } return false;
  }
  _lit(r, j, dir) { return !!this.rt.city.signals.by.get(r)?.some((h) => h.dir === dir && (j - h.f) * dir > -0.5 && (j - h.f) * dir < 6.5); }

  // What lies ahead, looked at once, point by point, a good way before he is there: streets he crosses, streets he may turn into, the end of this one
  _plan(c) {
    const r = c.r, n = r.x.length, city = this.rt.city, dir = c.dir, far = 16, end = dir > 0 ? n - 1 : 0; if (c.look === null) c.look = clamp(Math.round(c.f) + dir * 2, 0, n - 1);
    while (!c.nx && (c.look - c.f) * dir < far && c.look >= 0 && c.look < n) {
      const j = c.look; c.look += dir; const last = j === end; if (last && r.loop) break;
      const O = this._ways(c, r, j, dir, last); if (last) { this._end(c, O, j); break; }
      for (const o of O) {
        const { R, i, a } = o; if (c.tried.includes(R.id)) continue; const big = rank(R) > rank(r), steep = Math.abs(a) > 0.5;
        if (steep && !r.ramp && (big || rank(R) === rank(r)) && i > 1 && i < R.x.length - 2 && !c.gw && !this._lit(r, j, dir) && !(r.loop && r.one)) c.gw = { j, R, i, all: big };      // (he has to let them pass)
        if (o.bad) continue; c.tried.push(R.id); if (c.tried.length > 12) c.tried.shift();
        let p = R.ramp ? (steep ? 0.12 : 0.2) : rank(R) >= rank(r) ? 0.24 : { secondary: 0.2, tertiary: 0.13, minor: 0.05 }[R.cls] || 0.1; if (a > 0.5) p *= r.one || rank(r) < 3 ? 0.8 : 0.35; if (r.loop && r.one) p = c.laps > 0 ? 0.8 : 0.4; if (c.heavy && R.cls === 'minor') p = 0; if (rnd() > p) continue; if (this._take(c, o, j)) break;
      }
    }
  }
  // the streets that can be turned into at point j of r
  _ways(c, r, j, dir, last) {
    const city = this.rt.city, h = r.th[j] + (dir < 0 ? Math.PI : 0), out = []; for (const g of city.links.get(r.g0 + j) || []) {
      const R = city.R[city.of[g]]; if (!R || R === r || !sees(R)) continue; const i = g - R.g0, m = R.x.length; for (const d of R.one ? [1] : [1, -1]) { const left = d > 0 ? m - 1 - i : i, a = wrap(R.th[i] + (d < 0 ? Math.PI : 0) - h); if (Math.abs(a) > (last ? 2.3 : 2)) continue; out.push({ R, i, d, a, bad: left < 3 && !(last && left > 0) }); }
    } return out;
  }
  _end(c, O, j) {
    let s = 0; const r = c.r, W = O.filter((o) => !o.bad).map((o) => { const w = (o.R.cls === r.cls && Math.abs(o.a) < 0.5 ? 14 : o.R.ramp ? 2 : 1 + rank(o.R)) * Math.exp(-Math.abs(o.a) * 1.1); s += w; return [w, o]; }); if (!W.length) { c.nx = { at: j, end: true }; return; } let v = rnd() * s, b = W[W.length - 1][1]; for (const [w, o] of W) if ((v -= w) <= 0) { b = o; break; } this._take(c, b, j, true);
  }
  // makes up his mind: into R at i (o), from point j of his own street on
  _take(c, o, j, last) {
    const r = c.r, { R, i, d, a } = o, dir = c.dir, n = r.x.length; let at = j, k = i;
    if (Math.abs(a) < 0.55) {      // they run together for a while: over as soon as they do
      if (last) for (let q = j - dir; q >= 0 && q < n && Math.abs(q - j) < 9 && (q - c.f) * dir > 0.5; q -= dir) { const g = (this.rt.city.links.get(r.g0 + q) || []).find((g) => g >= R.g0 && g < R.g0 + R.x.length); if (g === undefined) break; const w = R.th[g - R.g0] + (d < 0 ? Math.PI : 0) - r.th[q] - (dir < 0 ? Math.PI : 0); if (Math.abs(wrap(w)) > 0.5) break; at = q; k = g - R.g0; }
      c.nx = { at, R, i: k, d, soft: true, join: rank(R) > rank(r) || (r.ramp && !R.ramp) || (d > 0 ? k > 2 : k < R.x.length - 3), lane: last ? -1 : a < 0 || R.ramp ? 0 : 9 }; return true;
    }
    const e = Math.sign(a), f0 = j - dir * (R.hw + 3.2 + Math.max(0, Math.abs(a) - 1.6) * 3) / ST, f1 = clamp(i + d * (r.hw + 3.4) / ST, 0.05, R.x.length - 1.05); if ((f0 - c.f) * dir < 0.6 && !last) return false;
    c.nx = { at: clamp(f0, 0.02, n - 1.02), j, R, i, d, f1, li: e < 0 ? 0 : lanes(R, d) - 1, left: e > 0, big: rank(R) > rank(r) || rank(R) === rank(r), lit: this._lit(r, j, dir), lane: last && lanes(r, dir) < 2 ? -1 : e < 0 ? 0 : 9 }; return true;
  }

  _drive(c, dt, me) {
    if (c.tn) return this._turn(c, dt, me); const mq = me.q || null, r = c.r, n = r.x.length, dir = c.dir, city = this.rt.city; r.bv ??= bend(r); this._plan(c); const nl = lanes(r, dir), pd = Math.hypot(c.x - me.x, c.z - me.z), brk = c.agg ? 3.2 : 2.3; let v0 = this._lim(r, dir) * c.lim * (this.cy.slow || 1); if (c.heavy) v0 = Math.min(v0, 25);
    // bends ahead, and those of the street he goes on into
    const see = Math.min(150, 12 + c.v * c.v / (2 * brk)) / ST, nx = c.nx; for (let a = 0; a <= see; a += a < 4 ? 1 : 2) { const f = c.f + dir * a; let v; if (nx && !nx.end && (f - nx.at) * dir > 0) { if (!nx.soft) break; const b = nx.i + nx.d * (f - nx.at) * dir, V = nx.R.bv ??= bend(nx.R); v = Math.min(V[clamp(Math.round(b), 0, V.length - 1)], this._lim(nx.R, nx.d) * c.lim * 1.15); } else v = r.bv[clamp(Math.round(f), 0, n - 1)]; if (c.heavy) v *= 0.85; v0 = Math.min(v0, Math.sqrt(v * v + 2 * brk * Math.max(0, a * ST - 4))); }
    // who is before him: in his lane, on the street he goes on into, or across his way
    const o = this._near(c, r, c.f, dir, c.lt, this._oa ??= {}); o.me = false; const stop = (g, v = 0) => { if (g < o.gA) { o.gA = Math.max(-1, g); o.vA = v; o.who = null; } };
    if (nx && !nx.end) { const left = (nx.at - c.f) * dir * ST; if (left < 70) { const p = nx.soft ? this._in(nx.R, nx.i, ...this._xy(r, nx.at, dir, c.lt), nx.d) : null, q = this._near(c, nx.R, (p ? p[0] : nx.f1) - nx.d * 0.45, nx.d, p ? p[1] : laneOf(nx.R, nx.li, nx.d), this._ob ??= {}), g = left + q.gA - 3.6 + (nx.soft ? 0 : 9); if (q.gA < 1e3 && g < o.gA) { o.gA = g; o.vA = q.vA; o.who = q.who; } } }
    const sx = Math.sin(c.psi), sz = Math.cos(c.psi), go = c.go > 0; for (const q of this.L) { if (q === c || q.x > 1e8 || (q.r === r && !q.dyn && !q.tn)) continue; const hurt = q.dyn || q.skid; const dx = q.x - c.x, dz = q.z - c.z; if (dx > 45 || dx < -45 || dz > 45 || dz < -45 || Math.abs(q.y - c.y) > 3) continue; const f = dx * sx + dz * sz; if (f < 0.5 || f > (hurt ? 42 : 17)) continue; const l = Math.abs(dx * sz - dz * sx), w = Math.abs(Math.sin(q.psi - c.psi)); if (l > 1 + q.wid / 2 + w * (q.len - q.wid) * 0.35) continue; if (go && !hurt && f > 5) continue; stop(f - c.len / 2 - (q.wid / 2 + (1 - w) * (q.len - q.wid) / 2) - 0.6, Math.max(0, q.v * Math.cos(q.psi - c.psi))); }
    for (const h of this.H) if (!h.q || h.q.r !== r) { const dx = h.x - c.x, dz = h.z - c.z, f = dx * sx + dz * sz, l = Math.abs(dx * sz - dz * sx); if (f > 0 && f < 24 && l < 2.1 && Math.abs((h.y ?? c.y) - c.y) < 3) { stop(f - c.len / 2 - 2.4, Math.max(0, (h.vx || 0) * sx + (h.vz || 0) * sz)); if (o.who === null) o.me = true; } }
    // Something stands at the kerb, or he stands in the way himself: round it, when nobody is coming
    c.sh = null; if (nl === 1) {
      if ((o.who === 'me' || o.me) && Math.abs(me.vf) < 0.8 && !c.by) o.gA = Math.max(0.1, o.gA - 3);
      const w = laneOf(r, 0, dir); let sh = null, g0 = 0, by = false; const past = (g, l, len, room = 1.98, reach = 9) => { if (g < -(len + c.len) / 2 - 1.5 || g > reach + c.v * 1.5 || Math.abs(l - w) > 2) return; const right = l - room; if (sh === null && right > 0.95 - r.hw) sh = Math.min(w, right); else sh = Math.max(sh ?? w, l + room); g0 = g - (len + c.len) / 2; };
      for (const p of this.cy.cars?.P || []) if (p.x < 1e8 && p.q?.r === r) past((p.q.i - c.f) * dir * ST, p.sg * (r.hw - 0.95) * dir, 4.4);
      const m = mq, mx = me.x - c.x, mz = me.z - c.z, mg = mx * sx + mz * sz, ml = c.lt + mx * sz - mz * sx; if (Math.abs(me.vf) < 0.8 && pd < 16 && Math.abs((me.y ?? c.y) - c.y) < 3) { c.held = city.signals.stopStreet(r, c.f, dir, 0) !== null ? 0 : mg > 0 && mg < 15 && c.v < 0.6 ? (c.held || 0) + dt : c.by ? 9 : c.held || 0; if (c.held > 3.5) { const s0 = sh; past(mg, ml, 4.4, 2.55, 13); if (sh !== s0 && sh <= r.hw - 0.6) by = true; else sh = s0; } } else c.held = 0;
      if (sh !== null) { const wide = r.hw - (by ? 0.6 : 0.95); let free = sh < -0.95 || r.one; if (!free && !(c.lt > -0.4)) { free = true; for (const q of this.on.get(r) || []) if (q.dir !== dir) { const g = (q.f - c.f) * dir * ST; if (g > -5 && g < 26 + c.v * 2 + q.v * 2.5) free = false; } if (m && m.r === r && m.dir !== dir && !by && me.vf > 0.8) { const g = (m.f - c.f) * dir * ST; if (g > -5 && g < 30 + me.vf * 3) free = false; } } else free = true; if (free) { c.sh = Math.min(sh, wide); v0 = Math.min(v0, by ? 3.5 : 7); if (by && (o.who === 'me' || o.me) && Math.abs(ml - c.lt) > 2.35) { o.gA = 40; o.vA = v0; } } else stop(g0 - 1.5); } c.by = by;
      // (in a narrow street one keeps to the edge while somebody comes the other way)
      if (c.sh === null && !r.one && r.hw < 4) { let near = m && m.r === r && Math.abs((m.f - c.f) * ST) < 26 && (m.f - c.f) * dir > -0.5; if (!near) for (const q of this.on.get(r) || []) if (q.dir !== dir && Math.abs(q.f - c.f) * ST < 26) { near = true; break; } if (near) { c.sh = Math.min(w, -(r.hw - 1)); if (c.sh < w - 0.05) v0 = Math.min(v0, 8); } }
    }
    if ((o.who === 'me' || o.me) && !c.by) o.gA = Math.max(0.1, o.gA - (nl > 1 || Math.abs(me.vf) >= 0.8 ? 4 : 1.5));      // (not so close that he sits in the picture)
    // red lights; streets where others go first
    { const d = city.signals.stopStreet(r, c.f + dir * c.len / 2 / ST, dir, c.v); if (d !== null) { stop(d + 1.2); if (d < 12) { c.stuck = 0; c.wait = 0; } } }
    if (c.gw) { const d = (c.gw.j - c.f) * dir * ST - c.gw.R.hw - 1.8 - c.len / 2; if (d < -1.5) c.gw = null; else if (d < 30) { if (c.wait < 9 && this._busy(c, c.gw.R, c.gw.i, 0, c.wait > 5 ? 1.8 : c.gw.all ? 3.4 : 2)) { stop(d + 1.6); if (d < 7) c.wait += dt; } else if (d < 4) { c.wait = 0; c.gw = null; } else if (!c.gw.all) v0 = Math.min(v0, 8); } }
    if (nx) {
      const d = (nx.at - c.f) * dir * ST; if (nx.end) { if (d < 60) { stop(d - c.len / 2); if (d < 25 && pd > 70) return false; } }
      else if (nx.soft) { if (nx.join && d < 45 && d > 0) { const p = this._in(nx.R, nx.i, ...this._xy(r, nx.at, dir, c.lt), nx.d), q = this._near(c, nx.R, p[0], nx.d, p[1], this._ob ??= {}); if (q.gB < Math.max(3, (q.vB - c.v) * 2.2 + 3) && c.wait < 7) { stop(d + 1.5); if (c.v < 2) c.wait += dt; } } }
      else { v0 = Math.min(v0, Math.sqrt((nx.left ? 36 : 25) + 2 * brk * Math.max(0, d))); if (d < 26) { const t = c.wait > 6 ? 1.6 : 3.2; let b = c.wait < 12 && ((nx.big && !nx.lit && this._busy(c, nx.R, nx.i, nx.left && !nx.R.one ? 0 : nx.d, t)) || (nx.left && !r.one && this._oncoming(c, r, nx.j, -dir, t))); if (b) { stop(d + 1); if (d < 6) { c.wait += dt; } } } }
    }
    // an ordinary driver's gas and brake (IDM)
    const aM = c.heavy ? 1.1 : c.agg ? 3 : 2, T = c.agg ? 0.75 : 1.15, idm = (q) => { const s = 2 + Math.max(0, c.v * T + c.v * (c.v - q.vA) / (2 * Math.sqrt(aM * 2.6))); return aM * (1 - (c.v / Math.max(0.5, v0)) ** 4 - (q.gA < 1e3 ? (s / Math.max(0.4, q.gA)) ** 2 : 0)); }, own = idm(o); let acc = own;
    // ---- which lane: the one he has to turn off from; past who is slower; back again
    c.lcT -= dt; c.yieldT = Math.max(0, c.yieldT - dt); if (c.li > nl - 1) c.li = nl - 1; const w = laneOf(r, c.li, dir), there = Math.abs(c.lt - w) < 0.5; if (there) c.to = undefined; else if (nl > 1 || Math.abs(c.lt - w) > 1.2) c.to = w;
    // (on the way over: behind who is there already, and not into who is beside him)
    let hold = false; if (c.to !== undefined) { const q = this._near(c, r, c.f, dir, c.to, this._oc ??= {}); acc = Math.min(acc, Math.max(idm(q), -2.6)); hold = q.gA < 0.4 || q.gB < 0.4; }
    if (nl > 1 && there && (c.lcT <= 0 || c.lost)) {
      let turn = nx && nx.lane >= 0 && (nx.at - c.f) * dir * ST < 130 ? Math.min(nl - 1, nx.lane) : -1; c.lost = false;
      if (turn < 0 && nx && nx.soft && lanes(nx.R, nx.d) < nl && (nx.at - c.f) * dir * ST < 140) {      // fewer lanes further on: is his one of them?
        const [, l] = this._in(nx.R, nx.i, ...this._xy(r, nx.at, dir, c.lt), nx.d), n = lanes(nx.R, nx.d), off = (li) => { let b = 9; for (let i = 0; i < n; i++) b = Math.min(b, Math.abs(l + laneOf(r, li, dir) - c.lt - laneOf(nx.R, i, nx.d))); return b; }; let b = c.li; for (let i = 0; i < nl; i++) if (off(i) < off(b) - 0.6) b = i; if (b !== c.li) { turn = b; c.lost = true; } else turn = c.li;
      }
      const open = (li, k = 1) => { const q = this._near(c, r, c.f, dir, laneOf(r, li, dir), this._oc ??= {}); return q.gB > (4 + Math.max(0, q.vB - c.v) * 2.4) * k && q.gA > (4 + Math.max(0, c.v - q.vA) * 1.5) * k ? q : null; }; let li = c.li;
      if (turn >= 0) { if (turn !== li) { const q = open(li + Math.sign(turn - li), 0.6); if (q) li += Math.sign(turn - li); } } else if (c.v > 3 || o.who === 'me') {
        const slow = o.gA < 45 + Math.max(0, c.v - o.vA) * 5 && o.vA < v0 - (c.agg ? 1 : 2.4); if (slow && li < nl - 1 && !(c.heavy && li > 0)) { const q = open(li + 1); if (q && idm(q) > acc + 0.25) li++; } if (li === c.li && slow && c.agg && li > 0) { const q = open(li - 1); if (q && idm(q) > acc + 0.4) li--; }
        if (li === c.li && li > 0 && (c.keep || c.yieldT > 0 || c.heavy)) { const q = open(li - 1); if (q && (c.yieldT > 0 || c.heavy || (q.gA > 45 + Math.max(0, c.v - q.vA) * 5 && idm(q) > acc - 0.3))) li--; }
      }
      if (li !== c.li) { c.li = li; c.to = laneOf(r, li, dir); c.lcT = c.agg ? 1.6 : 3; }
    }
    c.go = Math.max(0, c.go - dt); c.stuck = c.v < 0.3 ? c.stuck + dt : 0; if (c.stuck > 6 && pd > 7) c.go = 3; if (c.stuck > 28 && (pd > 60 || (pd > 9 && this.H.length < 2 && (c.x - me.x) * Math.sin(me.psi ?? 0) + (c.z - me.z) * Math.cos(me.psi ?? 0) < 0))) return false;      // (stuck for good, and out of sight)
    c.v = Math.max(0, c.v + clamp(acc, -8, aM) * dt); if (o.gA < 0.3 && o.vA < 0.5) c.v = Math.min(c.v, 0.4); const m = (c.sh ?? laneOf(r, c.li, dir)) - c.lt, s = hold ? 0 : Math.min(2.1, (c.by ? 0.6 : 0.2) + c.v * 0.28) * dt, l0 = c.lt; c.lt += clamp(m, -s, s); c.lv = dt > 0 ? (c.lt - l0) / dt : 0; c.f += dir * c.v * dt / ST;
    if (nx && !nx.end && (c.f - nx.at) * dir >= 0) {
      c.wait = 0; if (nx.soft) { const P = this._xy(r, c.f, dir, c.lt), [f, lt] = this._in(nx.R, nx.i, ...P, nx.d), q = this._near(c, nx.R, f - nx.d * 0.2, nx.d, lt, this._ob ??= {}); if (q.gA < 1.9) { if (q.vA < 3) { c.v = 0; c.f = nx.at; return true; } c.v = Math.min(c.v, q.vA * 0.9); } this._onto(c, nx.R, f, nx.d, lt); return true; }
      const A = this._at(r, c.f, dir, c.lt), p = [A.x, A.z], y0 = A.y, h0 = A.psi, lt = laneOf(nx.R, nx.li, nx.d), E = this._at(nx.R, nx.f1, nx.d, lt), k = Math.hypot(E.x - p[0], E.z - p[1]) * 0.39; c.tn = { p: [p[0], p[1], p[0] + Math.sin(h0) * k, p[1] + Math.cos(h0) * k, E.x - Math.sin(E.psi) * k, E.z - Math.cos(E.psi) * k, E.x, E.z], y0, y1: E.y, u: 0, L: k * 2.85, R: nx.R, f1: nx.f1, d: nx.d, li: nx.li, lt, v: Math.max(3.2, Math.sqrt(k * 6.2)) }; return true;
    }
    if (r.loop && r.one && c.f >= n - 1) { c.f -= n - 1; c.look = Math.round(c.f) + 1; c.tried = []; if (++c.laps > 2) return pd < 60; } return c.f >= 0 && c.f <= n - 1;
  }
  _xy(r, f, dir, lt) { const P = this._at(r, f, dir, lt, this._p ??= {}); return [P.x, P.z]; }
  _oncoming(c, r, j, way, t) { for (const q of this.on.get(r) || []) { if (q.dir !== way) continue; const g = (j - q.f) * way * ST; if (g > -6 && g < Math.max(q.v < 1.5 ? 4 : 12, q.v * t)) return true; } for (const p of this.H) { const m = p.q; if (m && m.r === r && m.dir === way) { const g = (j - m.f) * way * ST; if (g > -6 && g < Math.max(6, p.vf * t)) return true; } } return false; }
  _onto(c, R, f, d, lt) { c.r = R; c.f = clamp(f, 0.01, R.x.length - 1.01); c.dir = d; c.lt = lt; c.nx = c.gw = null; c.look = null; c.laps = 0; c.to = undefined; const n = lanes(R, d); let b = 0; for (let i = 1; i < n; i++) if (Math.abs(laneOf(R, i, d) - lt) < Math.abs(laneOf(R, b, d) - lt)) b = i; c.li = b; c.lcT = Math.max(c.lcT, 1); if (c.tried.length > 6) c.tried.splice(0, c.tried.length - 6); }
  // round the corner on a curve of its own
  _turn(c, dt, me) {
    const t = c.tn, sx = Math.sin(c.psi), sz = Math.cos(c.psi); let v0 = t.v, g = 1e3, vA = 0; const look = (x, z, y, v, len, psi) => { const dx = x - c.x, dz = z - c.z; if (Math.abs(dx) > 14 || Math.abs(dz) > 14 || Math.abs(y - c.y) > 3) return; const f = dx * sx + dz * sz, l = Math.abs(dx * sz - dz * sx); if (f > 1 && f < 12 && l < 1.9) { const q = f - c.len / 2 - len / 2 + 0.6; if (q < g) { g = q; vA = Math.max(0, v * Math.cos(psi - c.psi)); } } };
    for (const q of this.L) if (q !== c && q.x < 1e8 && !(c.go > 0 && q.v < 0.5 && q.tn)) look(q.x, q.z, q.y, q.v, q.len, q.psi); for (const h of this.H) look(h.x, h.z, h.y ?? c.y, h.vf || 0, 4.4, h.psi || 0); { const q = this._near(c, t.R, t.f1 - t.d * (1 - t.u) * t.L / ST, t.d, t.lt, this._ob ??= {}); if (q.who !== c && q.gA < g) { g = q.gA; vA = q.vA; } }
    const s = 1.6 + Math.max(0, c.v * 0.9 + c.v * (c.v - vA) / 4.5), a = 2 * (1 - (c.v / v0) ** 4 - (g < 100 ? (s / Math.max(0.4, g)) ** 2 : 0)); c.v = Math.max(0, c.v + clamp(a, -8, 2) * dt); c.go = Math.max(0, c.go - dt); c.stuck = c.v < 0.3 ? c.stuck + dt : 0; if (c.stuck > 4) c.go = 3; if (c.stuck > 20 && Math.hypot(c.x - me.x, c.z - me.z) > 40) return false; if (t.R.gone) return false;
    const u = t.u, w = 1 - u, p = t.p, bx = 3 * (w * w * (p[2] - p[0]) + 2 * w * u * (p[4] - p[2]) + u * u * (p[6] - p[4])), bz = 3 * (w * w * (p[3] - p[1]) + 2 * w * u * (p[5] - p[3]) + u * u * (p[7] - p[5])); t.u = Math.min(1, u + c.v * dt / Math.max(2, Math.hypot(bx, bz)));
    // (halfway round he belongs to the other street: who comes along there sees him)
    if (t.u > 0.45 && c.r !== t.R) { c.r = t.R; c.dir = t.d; } if (c.r === t.R) { c.f = t.f1 - t.d * (1 - t.u) * t.L / ST; c.lt = t.lt; } else c.f = clamp(c.f, 0, c.r.x.length - 1);
    if (t.u >= 1) { c.tn = null; this._onto(c, t.R, t.f1, t.d, t.lt); c.li = t.li; } return true;
  }
  _curve(c) { const { p, u, y0, y1, L } = c.tn, w = 1 - u, a = w * w * w, b = 3 * w * w * u, d = 3 * w * u * u, e = u * u * u, o = this._o ??= {}; o.x = p[0] * a + p[2] * b + p[4] * d + p[6] * e; o.z = p[1] * a + p[3] * b + p[5] * d + p[7] * e; o.y = y0 + (y1 - y0) * u; o.sl = (y1 - y0) / L; const bx = w * w * (p[2] - p[0]) + 2 * w * u * (p[4] - p[2]) + u * u * (p[6] - p[4]), bz = w * w * (p[3] - p[1]) + 2 * w * u * (p[5] - p[3]) + u * u * (p[7] - p[5]); o.psi = Math.atan2(bx, bz); return o; }
  // bumped: it slides on its tyres; once it stands and he is out of the way it finds its street again
  _slide(c, dt, me, wall) {
    c.r = null; c.tn = c.nx = c.gw = null; const rest = slide(c, dt, wall), d = Math.hypot(c.x - me.x, c.z - me.z), st = this.rt.city.street(c.x, c.z, c.y, 6); c.y = st ? st.y : this.cy.height(c.x, c.z); c.sl = 0; if (d > this.R + 200) { this._away(c); return; } if (c.ex || c.ez) c.ex = c.ez = 0; if (!rest || !(d > 22 || (c.dyn.rest > 5 && d > c.len / 2 + 4.5))) return;
    if (!st || !sees(st.q.r)) { if (d > 60) this._away(c); return; } const r = st.q.r, dir = r.one || Math.cos(c.psi - r.th[st.q.i]) >= 0 ? 1 : -1; if (r.one && Math.cos(c.psi - r.th[st.q.i]) < 0 && d < 60) return; c.dyn = null; c.v = 0; this._onto(c, r, st.q.i + st.al / ST, dir, st.lat * dir);
  }

  // ---------------------------------------------------------------- what is seen of them, and what can be run into
  _show(dt, me, obs) {
    const near = this._nr ??= []; near.length = 0; this.busy = false; for (const c of this.L) { c.d = c.x < 1e8 ? Math.hypot(c.x - me.x, c.z - me.z) : 1e9; if (c.d < 135) near.push(c); else if (c.d < 190 && !c.obj && !this.busy) this._dress(c); } near.sort((a, b) => a.d - b.d); const max = this.cy.flowNear || 24; let k = 0; for (const c of this.L) c.full = false; for (const c of near) { if (k++ >= max && c.d > 40) break; c.full = true; this._dress(c); }
    let n = 0; const M = this.mesh; for (const c of this.L) {
      if (c.d > 1e8) { if (c.obj) c.obj.root.visible = false; continue; } c.wheel = (c.wheel || 0) + c.v * dt / 0.34; c.grow = Math.min(1, c.grow + dt * 1.6); const full = c.full && c.obj, y = c.y + 0.03, e = this.cy.eye; if (e && c.d < 20) { const dx = e.x - c.x, dz = e.z - c.z, s = Math.sin(c.psi), k = Math.cos(c.psi); if (Math.abs(dx * k - dz * s) < c.wid / 2 + 0.4 && Math.abs(dx * s + dz * k) < c.len / 2 + 0.8 && e.y - c.y > -1 && e.y - c.y < (c.heavy ? 4 : 2)) { if (c.obj) c.obj.root.visible = false; for (const q of c.col) { q.x = c.x + s * q.off; q.z = c.z + k * q.off; obs.push(q); } continue; } }      // (nobody looks out from inside of him)
      if (full) { const o = c.obj; o.root.visible = true; o.root.position.set(c.x, y, c.z); o.root.rotation.set(-Math.atan(c.sl), c.psi, 0, 'YXZ'); if (c.d < 60) for (const w of o.wheels || []) w.spin.rotation.x = c.wheel; } else { if (c.obj) c.obj.root.visible = false; if (n < 300) { this.p.set(c.x, y, c.z); this.e.set(-Math.atan(c.sl), c.psi, 0); this.k.set(c.wid / 1.8, c.heavy ? 2.1 : 1, c.len / 4.4).multiplyScalar(c.grow); M.setMatrixAt(n, this.m.compose(this.p, this.q.setFromEuler(this.e), this.k)); M.setColorAt(n, this.c.setHex(c.color)); n++; } }
      if (c.d < 28 && Math.abs(c.y - (me.y ?? c.y)) < 3) { const s = Math.sin(c.psi), z = Math.cos(c.psi); for (const q of c.col) { q.x = c.x + s * q.off; q.z = c.z + z * q.off; obs.push(q); } }
    }
    M.count = n; M.instanceMatrix.needsUpdate = true; if (M.instanceColor) M.instanceColor.needsUpdate = true;
    // he flashes his lights at the one before him in a passing lane: that one moves over as soon as there is room
    if (this.cy.beam) { this.cy.beam = false; const q = this.mq; let b = null, bg = 50; if (q) for (const c of this.on.get(q.r) || []) { if (c.dir !== q.dir || c.dyn || c.tn || Math.abs(q.l * q.dir - c.lt) > 1.7) continue; const g = (c.f - q.f) * q.dir * ST - (c.len + 4.4) / 2; if (g > 0 && g < bg) { bg = g; b = c; } } if (b?.own) this.link?.say({ y: b.id }, b.own); else if (b) this._yield(b); }
  }
}
