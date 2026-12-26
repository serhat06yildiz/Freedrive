// Free roam: what the map tiles do not know, square by square: buildings only satellites have seen and how high they are, how many lanes a road has and how
// fast one may go there, where there are traffic lights and zebras (openmap.js). Fetched in the background (openwork.js) while the square is still far off. A square waits a while for
// it, but not for ever: then it is made without, as good as the tiles allow.
import { TX, TY, unX, unY } from './geo.js';
import * as own from './openmap.js';

const DO = { b: own.square, h: own.rise, l: own.lanes, d: own.points }, MAX = { b: 3, h: 2, l: 1, d: 2 };
const inside = (P, x, z) => { let k = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > z) !== (P[j][1] > z) && x < (P[j][0] - P[i][0]) * (z - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) k = !k; return k; };
const known = (h) => h && Math.abs(h - 5) > 0.01, storeys = (n) => Math.ceil(n * 3.66 - 1e-6);      // (as in openmap.js)

export class Open {
  constructor(rt) { this.rt = rt; this.Q = []; this.n = { b: 0, h: 0, l: 0, d: 0 }; this.lost = { ...this.n }; this.off = { ...this.n }; this.L = new Map(); this.D = new Map(); this.id = 1; this.W = new Map(); this.w = null; this.boot = 0; this._helper(); }
  _helper() {
    try { let url; try { url = import.meta.resolve('./openwork.js'); } catch { url = new URL('./openwork.js', import.meta.url).href; } const w = new Worker(url, { type: 'module' }); w.onmessage = ({ data: d }) => { if (!d.id) { this.w = w; this.boot = 0; this._go(); return; } const p = this.W.get(d.id); if (!p) return; this.W.delete(d.id); if (d.err) p[1](new Error(d.err)); else p[0](d.v); }; w.onerror = () => { this.w = null; this.boot = 0; w.terminate(); setTimeout(() => this._go()); for (const p of this.W.values()) p[1](new Error('helper')); this.W.clear(); }; this.boss = w; this.boot = performance.now() + 4000; setTimeout(() => { this.boot = 0; this._go(); }, 4000); } catch { this.w = null; }
  }
  close() { this.boss?.terminate(); this.Q = []; this.shut = true; }
  // one answer; the nearest squares first. A service that did not answer three times running is left alone for a while
  ask(what, x, y, near) {
    if (this.shut || performance.now() < this.off[what]) return Promise.resolve(null); return new Promise((ok) => { this.Q.push({ what, x, y, near, ok }); this._go(); });
  }
  _go() {
    if (this.boot && performance.now() < this.boot) return;
    for (const what of ['l', 'd', 'b', 'h']) while (this.n[what] < MAX[what]) {
      let k = -1; this.Q.forEach((q, i) => { if (q.what === what && (k < 0 || q.near() < this.Q[k].near())) k = i; }); if (k < 0) break; const [q] = this.Q.splice(k, 1); this.n[what]++;
      const run = this.w ? new Promise((a, b) => { const id = this.id++; this.W.set(id, [a, b]); this.w.postMessage({ id, what, x: q.x, y: q.y }); }) : DO[what](q.x, q.y);
      run.then((v) => { this.lost[what] = 0; q.ok(v); }, (e) => { if (this.lost[what] < 1) console.warn('open data', what, e.message); if (++this.lost[what] > 2) { this.off[what] = performance.now() + 60000; this.lost[what] = 0; for (const o of this.Q.filter((o) => o.what === what)) o.ok(null); this.Q = this.Q.filter((o) => o.what !== what); } q.ok(null); }).finally(() => { this.n[what]--; this._go(); });
    }
  }

  // ---------------------------------------------------------------- lanes, by tiles of zoom 12
  // the main roads about the square T with their lanes counted: a list, or null while they are awaited
  lanes(T, wait) {
    const x = T.i >> 2, y = T.j >> 2, k = x + '/' + y; let o = this.L.get(k); if (!o || (o.v === null && !o.busy && performance.now() > o.again)) { o = { v: null, busy: true, t: performance.now(), again: 0 }; this.L.set(k, o); const me = o; this.ask('l', x, y, () => T.e ?? 1e9).then((v) => { me.v = v; me.busy = false; me.again = performance.now() + 90000; }); if (this.L.size > 12) this.L.delete(this.L.keys().next().value); }
    return o.v || (o.busy && performance.now() - o.t < wait ? null : []);
  }

  // ---------------------------------------------------------------- traffic lights and zebras, by tiles of zoom 13
  // those in the square T: { L: [[x, z, which way], ...], C: [[x, z, has lights], ...] } in fixed positions; null while they are awaited
  _tile(T) {
    const k = (T.i >> 1) + '/' + (T.j >> 1); let o = this.D.get(k); if (!o || (o.v === null && !o.busy && performance.now() > o.again)) { o = { v: null, busy: true, again: 0 }; this.D.set(k, o); const me = o; this.ask('d', T.i >> 1, T.j >> 1, () => T.e ?? 1e9).then((v) => { me.v = v; me.busy = false; me.again = performance.now() + 60000; }); if (this.D.size > 24) this.D.delete(this.D.keys().next().value); } return o;
  }
  points(T) {
    const o = this._tile(T); if (!o.v) return o.busy ? null : { L: [], C: [] }; const pl = this.rt.pl, q = T.q, fix = (A) => { const o = []; for (const [lo, la, d] of A) { const w = pl.to([lo, la]), X = -w[0], Z = w[1]; if (X >= q[0] && X < q[1] && Z >= q[2] && Z < q[3]) o.push([X, Z, d]); } return o; }; return { L: fix(o.v.light), C: fix(o.v.cross) };
  }

  // ---------------------------------------------------------------- buildings
  // are they there, or is there no point in waiting any longer?
  ready(T, wait) {
    let o = T.open; if (!o) { o = T.open = { b: undefined, h: undefined, t: performance.now() }; const near = () => T.e ?? 1e9; this.ask('b', T.i, T.j, near).then((v) => { o.b = v; }); this.ask('h', T.i, T.j, near).then((v) => { o.h = v; }); }
    return (o.b !== undefined && o.h !== undefined && !this._tile(T).busy) || performance.now() - o.t > wait;
  }
  // puts into O.buildings ({ h, y0, P }) those the map has not, and to all of them what is known besides: cls, nm, g (metres as a satellite guesses), ml
  *mix(T) {
    const O = T.raw, o = T.open || {}, pl = this.rt.pl, x = T.i, y = T.j, Z = 14; T.open = null; let n = 0; if (o.b) this.rt.city.looks(T.key); if (!o.b && !o.h) return; const C = 40, G = new Map(), put = (b) => { const k = Math.floor(b.c[0] / C) * 100003 + Math.floor(b.c[1] / C), l = G.get(k); if (l) l.push(b); else G.set(k, [b]); };
    const fit = (b) => { const P = b.P; let u = 0, v = 0, A = 0; for (let i = 0; i < P.length; i++) { const q = P[(i + 1) % P.length]; u += P[i][0]; v += P[i][1]; A += P[i][0] * q[1] - q[0] * P[i][1]; } b.c = [u / P.length, v / P.length]; b.r = Math.sqrt(Math.abs(A) / 2) / 2; b.R = 0; for (const p of P) b.R = Math.max(b.R, Math.hypot(p[0] - b.c[0], p[1] - b.c[1])); return b; };
    let wide = 0; for (const b of O.buildings) { put(fit(b)); wide = Math.max(wide, b.R); if (++n % 80 === 0) yield 'open'; } wide = Math.min(120, wide);
    const about = function* (c, d) { const i0 = Math.floor((c[0] - d) / C), i1 = Math.floor((c[0] + d) / C), j0 = Math.floor((c[1] - d) / C), j1 = Math.floor((c[1] + d) / C); for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) yield* G.get(i * 100003 + j) || []; };
    for (const [ml, cls, name, h, fl, r] of o.b || []) {
      if (++n % 40 === 0) yield 'open'; const P = []; for (let i = 0; i < r.length; i += 2) { const w = pl.to([unX(x + r[i] / 4096, Z), unY(y + r[i + 1] / 4096, Z)]); P.push([-w[0], w[1]]); } const b = fit({ h: h || (fl ? storeys(fl) : 5), y0: 0, P, ml: 1, cls, nm: name });
      if (!ml) { let q = null, bd = 3; for (const e of about(b.c, 3)) { const d = Math.hypot(e.c[0] - b.c[0], e.c[1] - b.c[1]); if (d < bd) { bd = d; q = e; } } if (q) { if (cls) q.cls = cls; if (name) q.nm = name; if (!known(q.h) && (h || fl)) q.h = b.h; } continue; }
      let taken = false; for (const e of about(b.c, b.r + Math.max(40, wide))) { const d = Math.hypot(e.c[0] - b.c[0], e.c[1] - b.c[1]); if (d < (b.r + e.r) * 0.7 || (d < e.R && inside(e.P, b.c[0], b.c[1])) || (d < b.R && inside(b.P, e.c[0], e.c[1]))) { taken = true; break; } } if (taken) continue; O.buildings.push(b); put(b);
    }
    if (!o.h || !o.h.length) return; const H = o.h, S = 64, K = new Map(), m = Math.abs(this.rt._rect(x, y)[1] - this.rt._rect(x, y)[0]) / 4096; for (let i = 0; i < H.length; i += 5) { for (let u = Math.floor(H[i] / S); u <= Math.floor(H[i + 2] / S); u++) for (let v = Math.floor(H[i + 1] / S); v <= Math.floor(H[i + 3] / S); v++) { const k = u * 1000 + v, l = K.get(k); if (l) l.push(i); else K.set(k, [i]); } if (i % 1500 === 0) yield 'open'; }
    for (const b of O.buildings) {      // the box it lies in, or else the one whose middle is nearest
      if (++n % 60 === 0) yield 'open'; if (known(b.h)) continue; const q = pl.from([-b.c[0], b.c[1]]), u = (TX(q[0], Z) - x) * 4096, v = (TY(q[1], Z) - y) * 4096; let best = -1, s = 1e9;
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const e of K.get((Math.floor(u / S) + i) * 1000 + Math.floor(v / S) + j) || []) { let d; if (u >= H[e] && u <= H[e + 2] && v >= H[e + 1] && v <= H[e + 3]) d = Math.sqrt((H[e + 2] - H[e]) * (H[e + 3] - H[e + 1])) * 0.01; else { d = Math.hypot(u - (H[e] + H[e + 2]) / 2, v - (H[e + 1] + H[e + 3]) / 2); if (d * m > 9) continue; d += 1000; } if (d < s) { s = d; best = e; } } if (best >= 0) b.g = H[best + 4];
    }
  }
}
