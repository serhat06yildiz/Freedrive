// A lap of the Nordschleife the way visitors time it: from the bridge at the Antoniusbuche to the gantry on the Döttinger Höhe ("bridge to gantry"), and the whole lap for those who
// drive on. The best run of every car is kept with its time at every 100 m, so that one sees all the way round what one wins or loses. Also: how a car rides over the bumps and jumps.
import { LAP, mod } from './ring.js';

const KEY = 'fd-ring', $ = (id) => document.getElementById(id);
export const time = (t) => { const m = Math.floor(t / 60), s = t - m * 60; return m + ':' + (s < 9.95 ? '0' : '') + s.toFixed(1); };
export const STARTS = [['Döttinger Höhe', 19440, 'As visitors do'], ['T13', 20700, 'Start of the race lap'], ['Flugplatz', 2180], ['Fuchsröhre', 4010], ['Wehrseifen', 7130], ['Bergwerk', 8640], ['Karussell', 11830], ['Brünnchen', 14120], ['Pflanzgarten', 14860], ['Mini-Karussell', 16840]];
export class RingLap {
  constructor({ say, voice }) { this.say = say; this.voice = voice; this.all = {}; try { this.all = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* storage blocked */ } this.from = 0; this.stop(); }
  stop() { this.t = -1; this.full = -1; this.S = []; this.last = null; this.ok = false; this.cur = null; }
  save() { try { localStorage.setItem(KEY, JSON.stringify(this.all)); } catch { /* storage full */ } }
  best(car) { return this.all[car]?.t || 0; }
  // s: where the car is on the line, dt: game time gone by; pilot: somebody else is driving, that does not count
  step(r, s, dt, car, pilot) {
    s = mod(s); const A = mod(r.meta.over[1][0]), Z = r.meta.gantry, go = this.last === null ? 0 : ((s - this.last + LAP * 1.5) % LAP) - LAP / 2; if (this.last !== null && Math.abs(go) > 60) { this.stop(); this.last = s; return; } const was = this.last; this.last = s; if (this.t >= 0) this.t += dt; if (this.full >= 0) this.full += dt; if (was === null || !go) return; if (pilot) this.ok = false;
    const over = (q) => { const a = ((was - q + LAP * 1.5) % LAP) - LAP / 2, b = a + go; return a < 0 && b >= 0 ? b / go : -1; }, k = over(A);
    if (k >= 0) { const rest = k * dt; if (this.full > 60 && this.ok) { const t = this.full - rest, B = this.all[car] ??= {}; if (!B.full || t < B.full) { B.full = +t.toFixed(2); this.save(); } this.say('Full lap ' + time(t), 'gold'); } this.t = this.full = rest; this.S = []; this.ok = !pilot; this.car = car; this.say('Timing started', 'blue'); return; }
    if (this.t < 0) return; const way = mod(s - A), n = Math.floor(way / 100); if (go < 0) return; while (this.S.length <= n && this.S.length < 400) this.S.push(+this.t.toFixed(2));
    const e = over(Z); if (e >= 0) { const t = this.t - e * dt, B = this.all[car] ??= {}, old = B.t; this.S.length = Math.min(this.S.length, n + 1); if (this.ok && car === this.car && t > 200) { if (!old || t < old) { B.t = +t.toFixed(2); B.S = this.S.slice(); this.save(); this.say('Bridge to gantry ' + time(t) + (old ? ', ' + (old - t).toFixed(1) + ' s faster' : ''), 'gold'); this.voice?.say(old ? 'New best time.' : 'Lap finished.'); } else this.say('Bridge to gantry ' + time(t) + ', +' + (t - old).toFixed(1), 'blue'); } this.t = -1; }
  }
  // against the best run at the same place: below 0 is faster
  delta(r, s, car) { const S = this.all[car]?.S; if (!S || this.t < 0) return null; const f = mod(s - r.meta.over[1][0]) / 100, i = Math.floor(f); if (i < 1 || i + 1 >= S.length) return null; return this.t - (S[i] + (S[i + 1] - S[i]) * (f - i)); }
  hud(r, s, car) { const q = this.delta(r, s, car), d = mod(r.meta.over[1][0] - s); return this.t >= 0 ? time(this.t) + (q === null ? '' : '  ' + (q < 0 ? '−' : '+') + Math.abs(q).toFixed(1)) : d < 2600 ? 'Timing starts in ' + (d < 950 ? Math.round(d / 50) * 50 + ' m' : (d / 1000).toFixed(1) + ' km') : this.best(car) ? 'Best ' + time(this.best(car)) : (mod(s) / 1000).toFixed(1) + ' km'; }
}

// A car on its springs, going over the measured ground: it dives in a dip, gets light over a crest and may leave the road there. What the springs press on the road is the grip it has.
export class Ride {
  constructor() { this.reset(); }
  reset() { this.y = null; this.v = 0; this.h = 0; this.hv = 0; this.load = 1; this.air = 0; this.off = 0; this.hitDown = 0; }
  // h: the ground under the car; -> the height of its wheels
  // vel: how fast the car goes; ground that moves faster than that explains means the car was put somewhere else
  step(h, dt, vel = 60) {
    if (this.y === null || Math.abs(h - this.h) > Math.min(2.5, 0.03 + (0.3 + 0.6 * vel) * dt)) { this.y = h; this.v = this.hv = 0; this.h = h; this.load = 1; this.at = h; this.off = 0; this.fresh = true; return h; } if (dt < 0.002) return this.at ?? h;
    const n = Math.max(2, Math.ceil(dt / 0.004)), e = dt / n, w = (h - this.h) / dt; if (this.fresh) { this.fresh = false; const top = 0.5 + 0.3 * vel; this.v = this.hv = Math.max(-top, Math.min(top, w)); } const h0 = this.h, hv0 = this.hv; let F = 9.81, sum = 0; this.hitDown = 0;
    for (let i = 1; i <= n; i++) { const H = h0 + (h - h0) * i / n, V = hv0 + (w - hv0) * i / n, x = H - this.y; F = Math.max(0, 9.81 + 118 * x + 9.5 * (V - this.v)); if (x > 0.075) F += 900 * (x - 0.075); this.v += (F - 9.81) * e; this.y += this.v * e; if (H - this.y > 0.13) { this.hitDown = Math.max(this.hitDown, V - this.v); this.y = H - 0.13; this.v = Math.max(this.v, V); } sum += F; }
    this.h = h; this.hv = w; const L = sum / n / 9.81; this.load += (Math.min(2, L) - this.load) * Math.min(1, dt * 14); const up = this.y - 0.085 > h + 0.004; this.air = up ? this.air + dt : 0; this.at = up ? this.y - 0.085 : h; this.off = Math.max(-0.1, Math.min(0.085, this.y - this.at)); return this.at;
  }
  get grip() { return Math.max(0.04, Math.min(1.45, this.load)) ** 0.86; }
}

// the lap from above, with its corners
export function ringMap(cv, r, s) {
  if (!r?.ring) return;      // another place was chosen in the meantime
  const dpr = Math.min(2, devicePixelRatio || 1), W = cv.clientWidth, H = cv.clientHeight; if (!W) return; cv.width = W * dpr; cv.height = H * dpr; const g = cv.getContext('2d'); g.scale(dpr, dpr); const cs = getComputedStyle(cv), ink = cs.getPropertyValue('--ink').trim(), paper = cs.getPropertyValue('--sea').trim(); let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (let i = 0; i < LAP; i += 20) { a = Math.min(a, r.px[i]); b = Math.max(b, r.px[i]); c = Math.min(c, r.pz[i]); d = Math.max(d, r.pz[i]); }
  const P = 24, k = Math.min((W - 2 * P) / (b - a), (H - 2 * P) / (d - c)), X = (x) => W / 2 - (x - (a + b) / 2) * k, Y = (z) => H / 2 - (z - (c + d) / 2) * k; g.lineJoin = g.lineCap = 'round'; for (const [col, w] of [['#10263a', 7], ['#ffc21c', 3.6]]) { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); for (let i = 0; i <= LAP; i += 20) i ? g.lineTo(X(r.px[i % LAP]), Y(r.pz[i % LAP])) : g.moveTo(X(r.px[0]), Y(r.pz[0])); g.stroke(); }
  const M = r.names.map((q) => [X(r.px[q.s]), Y(r.pz[q.s]), q.name]), used = [], R = []; for (let i = 0; i < LAP; i += 60) R.push([X(r.px[i]), Y(r.pz[i])]); g.font = `700 ${W < 420 ? 10 : 11.5}px Overpass, sans-serif`; g.textBaseline = 'middle';
  const first = ['Karussell', 'Döttinger Höhe', 'T13', 'Flugplatz', 'Fuchsröhre', 'Bergwerk', 'Brünnchen', 'Pflanzgarten', 'Breidscheid', 'Aremberg', 'Schwedenkreuz', 'Hatzenbach', 'Adenauer Forst', 'Wehrseifen', 'Kesselchen', 'Hohe Acht', 'Mini-Karussell', 'Metzgesfeld', 'Tiergarten']; M.sort((p, q) => (first.indexOf(p[2]) + 100) % 100 - (first.indexOf(q[2]) + 100) % 100);
  for (const [x, y, t] of M) { const w = g.measureText(t).width; let best = null; for (const [u, v] of [[x + 8, y], [x - 8 - w, y], [x - w / 2, y - 12], [x - w / 2, y + 12], [x + 6, y - 10], [x + 6, y + 10], [x - 6 - w, y - 10], [x - 6 - w, y + 10]]) { if (u < 3 || u + w > W - 3 || v < 7 || v > H - 7) continue; if (used.some((q) => u < q[0] + q[2] + 5 && u + w + 5 > q[0] && Math.abs(v - q[1]) < 13)) continue; const n = R.reduce((m, q) => m + (q[0] > u - 4 && q[0] < u + w + 4 && Math.abs(q[1] - v) < 8 ? 1 : 0), 0); if (!best || n < best[2]) best = [u, v, n]; } if (!best || (best[2] > 1 && !first.slice(0, 6).includes(t))) continue; g.strokeStyle = paper; g.lineWidth = 3; g.strokeText(t, best[0], best[1]); g.fillStyle = ink; g.fillText(t, best[0], best[1]); used.push([best[0], best[1], w]); g.fillStyle = '#10263a'; g.beginPath(); g.arc(x, y, 2.4, 0, 7); g.fill(); }
  const q = r.pos(s); g.fillStyle = '#1e5aa8'; g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.arc(X(q[0]), Y(q[1]), 6.5, 0, 7); g.fill(); g.stroke();
}
void $;
