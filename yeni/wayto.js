// The way to any place in free roam: a line on the small map, the next turn, and a new way for whoever drives past it. The world itself does not change.
import { fetchShape } from './route-data.js';

const ICON = { right: 'M7 21v-8.500a4 4 0 0 1 4-4h8.500M15 4l4.500 4.500L15 13', slight: 'M8 21v-6.500L16.500 6M9.500 5.500h7.500V13', sharp: 'M6 21V5.500L17 17M17 9v8H9', uturn: 'M6.500 21V9.500a5 5 0 0 1 10 0V17M12.500 13.500l4 4 4-4', straight: 'M12 21V4M6.500 9.500 12 4l5.500 5.500', round: 'M12 21.500v-5M12 16.500a4.300 4.300 0 1 1 4.300-4.300M16 12h5.500M18.500 9l3 3-3 3', goal: 'M12 21s-6.500-7-6.500-11.500a6.500 6.500 0 0 1 13 0C18.500 14 12 21 12 21zM12 12a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z' };
const ORD = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth'], dist = (m) => (m < 950 ? Math.max(10, Math.round(m / 10) * 10) + ' m' : m < 9950 ? (m / 1000).toFixed(1) + ' km' : Math.round(m / 1000) + ' km');
// what there is to do at a turn: { icon, left, t (on the panel), v (spoken) }, or null where the road just goes on
function act(q) {
  const m = q.mod || '', left = /left/.test(m), side = left ? 'left' : 'right';
  if (q.type === 'arrive') return { icon: 'goal', goal: true };
  if (/roundabout|rotary/.test(q.type)) { if (/exit/.test(q.type)) return null; const n = q.exit; return { icon: 'round', left: false, t: n ? 'Roundabout, exit ' + n : 'Roundabout', v: n && ORD[n] ? `at the roundabout, take the ${ORD[n]} exit` : 'enter the roundabout' }; }
  if (/uturn/.test(m)) return { icon: 'uturn', left: true, t: 'Turn round', v: 'turn round' };
  if (/straight/.test(m) || !m || /^(depart|merge|new name|notification)$/.test(q.type)) return null;
  if (q.type === 'fork') return { icon: 'slight', left, t: 'Keep ' + side, v: 'keep ' + side };
  if (q.type === 'off ramp') return { icon: 'slight', left, t: 'Exit ' + side, v: 'take the exit on the ' + side };
  if (q.type === 'on ramp') return { icon: /slight/.test(m) ? 'slight' : 'right', left, t: 'Slip road ' + side, v: 'take the slip road on the ' + side };
  if (q.type === 'continue' && /slight/.test(m)) return null;
  if (/slight/.test(m)) return { icon: 'slight', left, t: 'Bear ' + side, v: 'bear ' + side };
  return { icon: /sharp/.test(m) ? 'sharp' : 'right', left, t: (/sharp/.test(m) ? 'Sharp ' : 'Turn ') + side, v: 'turn ' + (/sharp/.test(m) ? 'sharp ' : '') + side };
}

export class WayTo {
  constructor({ say, voice }) { this.say = say; this.voice = voice; this.n = 0; this.clear(); }
  get on() { return !!this.goal; }
  clear() { this.n++; this.goal = this.P = null; this.T = []; this.coords = null; this.busy = false; this.now = null; }
  // place: { name, at }; world: the free roam world; sim: the car
  async to(place, world, sim) { this.clear(); this.goal = place; this.say('Looking for the way to ' + place.name + '…'); return this._ask(world, sim, true); }
  async _ask(world, sim, first) {
    const id = ++this.n, from = world.toMap(sim.x, sim.z), deg = (-sim.psi * 180 / Math.PI + 720) % 360; this.busy = true; this.asked = performance.now(); let s = null, err = null;
    for (const head of [deg, null]) { try { s = await fetchShape(from, this.goal.at, [], head); break; } catch (e) { err = e; } if (id !== this.n) return false; } if (id !== this.n) return false; this.busy = false;
    if (!s) { console.warn('way to', err); if (first) { const n = this.goal.name; this.clear(); this.say(/empty|NoRoute|400/.test(String(err?.kind || '') + String(err?.message || '')) ? 'No road leads to ' + n + ' from here' : 'The way could not be found. Check your connection', 'bad'); } return false; }
    const n = s.coords.length, P = this.P = { x: new Float64Array(n), z: new Float64Array(n), c: new Float64Array(n), n }; for (let i = 0; i < n; i++) { const p = world.pl.to(s.coords[i]); P.x[i] = -p[0]; P.z[i] = p[1]; if (i) P.c[i] = P.c[i - 1] + Math.hypot(P.x[i] - P.x[i - 1], P.z[i] - P.z[i - 1]); }
    const len = P.len = P.c[n - 1], k = len / (s.total || len); this.T = s.turns.map((q) => ({ s: q.d * k, name: q.name || q.ref || '', a: act(q), said: 0 })).filter((q) => q.a); if (!this.T.length || !this.T[this.T.length - 1].a.goal) this.T.push({ s: len, a: { icon: 'goal', goal: true }, name: '', said: 0 }); this.T[this.T.length - 1].s = len;
    this.coords = s.coords; this.dur = s.dur; this.i = 0; this.s = 0; this.top = 0; this.off = 0; if (first) { this.say(`${this.goal.name}: ${dist(len)}`, 'gold'); this.voice.say(`${Math.round(len / 1000) > 1 ? Math.round(len / 1000) + ' kilometres' : Math.max(50, Math.round(len / 50) * 50) + ' metres'} to go.`); } return true;
  }
  // the nearest point of the line to an absolute world point, between two nodes: [distance, metres along, node]
  _near(X, Z, a, b) { const P = this.P; let bd = 1e9, bs = 0, bi = 0; for (let i = Math.max(1, a); i <= Math.min(P.n - 1, b); i++) { const ux = P.x[i] - P.x[i - 1], uz = P.z[i] - P.z[i - 1], l2 = ux * ux + uz * uz || 1e-9, t = Math.min(1, Math.max(0, ((X - P.x[i - 1]) * ux + (Z - P.z[i - 1]) * uz) / l2)), d = Math.hypot(P.x[i - 1] + ux * t - X, P.z[i - 1] + uz * t - Z); if (d < bd - 1e-6) { bd = d; bs = P.c[i - 1] + Math.sqrt(l2) * t; bi = i; } } return [bd, bs, bi]; }
  // some thirty times a second, from the panel. Returns what stands on it: { icon, left, a, b, c }
  update(world, sim, dt) {
    if (!this.goal) return null; const P = this.P; if (!P) return { icon: 'straight', a: this.goal.name, b: 'Looking for the way…', c: '' }; const X = sim.x + world.ox, Z = sim.z + world.oz, v = sim.speed || 0;
    let a = this.i, b = this.i; while (a > 1 && P.c[this.i] - P.c[a] < 120) a--; while (b < P.n - 1 && P.c[b] - P.c[this.i] < 260) b++; let [d, s, i] = this._near(X, Z, a, b + 1); if (d > 40) { const q = this._near(X, Z, 1, P.n); if (q[0] < 18) [d, s, i] = q; }
    if (d < 40) { if (Math.abs(s - this.top) > 400) this.top = s; this.i = i; this.s = s; this.top = Math.max(this.top, s); }
    // past a turn, or the other way down the street: another way from here
    this.off = d > 40 || s < this.top - 90 ? this.off + dt : 0; if (this.off > 2.2 && v > 1.5 && !this.busy && performance.now() - this.asked > 7000) { this.off = 0; this._ask(world, sim, false); }
    const left = Math.max(0, P.len - this.s), T = this.T.find((q) => q.s > this.s - 6) || this.T[this.T.length - 1], g = Math.max(0, T.s - this.s), e = Math.hypot(P.x[P.n - 1] - X, P.z[P.n - 1] - Z);
    if (e < 45 || (left < 30 && d < 40)) { const n = this.goal.name; this.clear(); this.say(n + ': you have arrived!', 'gold'); this.voice.say('You have arrived.'); return null; }
    if (this.off < 0.5) { const far = Math.max(220, v * 15), near = Math.max(40, v * 3.4); if (T.said < 2 && g < near) { T.said = 2; if (!T.a.goal) this.voice.say(T.a.v[0].toUpperCase() + T.a.v.slice(1) + '.'); } else if (T.said < 1 && g < far && g > near * 1.8) { T.said = 1; const r = Math.max(50, Math.round(g / 50) * 50); this.voice.say(T.a.goal ? `In ${r} metres you have arrived.` : `In ${r} metres, ${T.a.v}.`); } }
    const min = Math.max(1, Math.round(this.dur * left / P.len / 60)), h = Math.floor(min / 60), time = h ? `${h} h ${min % 60} min` : min + ' min', lost = this.off > 1 || (this.busy && this.P);
    // a long way to the next turn: straight on for now
    const on = g > 1500 && !T.a.goal; return lost ? { icon: 'straight', a: 'Off the way', b: 'Looking for another one…', c: `${this.goal.name} ${dist(left)}` } : T.a.goal ? { icon: 'goal', a: dist(g), b: this.goal.name, c: time } : { icon: on ? 'straight' : T.a.icon, left: !on && T.a.left, a: dist(g), b: T.a.t + (T.name ? ', ' + T.name : ''), c: `${this.goal.name} ${dist(left)}, ${time}` };
  }
  static icon(k) { return ICON[k] || ICON.straight; }
  // on the small map. X, Z: world to picture; rim: how far from the middle a mark may lie
  draw(g, X, Z, world, W, H, sc, box) {
    const P = this.P; if (!P) return; const ox = world.ox, oz = world.oz, far = Math.max(W, H) * 0.75 / sc; g.save(); g.lineJoin = g.lineCap = 'round'; g.beginPath(); let on = false, px = 1e9, py = 1e9; const c0 = P.c[this.i];
    for (let i = Math.max(0, this.i - 1); i < P.n && P.c[i] - c0 < far * 6; i++) { const x = i < this.i ? null : P.x[i] - ox, a = X(x === null ? P.x[i] - ox : x), b = Z(P.z[i] - oz), out = a < -W || a > 2 * W || b < -H || b > 2 * H; if (on && !out && i < P.n - 1 && Math.hypot(a - px, b - py) < 1.5) continue; on ? g.lineTo(a, b) : g.moveTo(a, b); px = a; py = b; on = true; }
    g.strokeStyle = '#10263a'; g.lineWidth = Math.max(6, 15 * sc + 2); g.stroke(); g.strokeStyle = '#ffc21c'; g.lineWidth = Math.max(3.5, 15 * sc - 1); g.stroke();
    let a = X(P.x[P.n - 1] - ox) - W / 2, b = Z(P.z[P.n - 1] - oz) - H / 2; const q = box ? Math.max(Math.abs(a) / (W / 2 - 9), Math.abs(b) / (H / 2 - 9)) : Math.hypot(a, b) / (Math.min(W, H) / 2 - 9); if (q > 1) { a /= q; b /= q; } g.fillStyle = '#ffc21c'; g.strokeStyle = '#10263a'; g.lineWidth = 2.5; g.beginPath(); g.arc(W / 2 + a, H / 2 + b, 6, 0, 7); g.fill(); g.stroke(); g.fillStyle = '#10263a'; g.beginPath(); g.arc(W / 2 + a, H / 2 + b, 2, 0, 7); g.fill(); g.restore();
  }
}
