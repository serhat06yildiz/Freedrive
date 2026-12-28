// The City (city.js) of free roam: the same streets, houses, cars and people, but it grows and shrinks one map square at a time (roam.js).
import { City, WALK } from './city.js';
import { boxOf } from './houses.js';
import { claim } from './landmarks.js';
import { ST } from './roads.js';
import { RoamSignals } from './roamsignals.js';

const G = 24, CAP = 1 << 20, hash = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, lerp = (a, b, t) => a + (b - a) * t;
const hv = (x, y) => hash(x * 1.31 + y * 57.77), vn = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = ss(0, 1, x - i), v = ss(0, 1, y - j); return lerp(lerp(hv(i, j), hv(i + 1, j), u), lerp(hv(i, j + 1), hv(i + 1, j + 1), u), v); };
const RANK = { market: 1, cami: 2, kilise: 2, ibadet: 2, okul: 3, avm: 4, hastane: 5 };

export class RoamCity extends City {
  constructor(rt) {
    super(rt, { z: 14, tiles: new Set(), lines: [], names: [], buildings: [], pois: [], biz: [], sights: [], ground: new Map(), seen: new Set() });
    // every point of every street has a number; the numbers go round, and long before one comes up again its street is gone
    this.signals = new RoamSignals(this); this.R = []; this.free = []; this.of = new Int32Array(CAP); this.gn = 0; this.links = new Map(); this.cell = new Map(); this.sure = 0; this.ratio = 1; this.made = 0; this.stalls = 0; this.nid = 0;
  }
  // there is no route to go back to
  looks(k) { this.raw.seen.add(k); }      // a square the satellites have looked at (roamopen.js)
  guide() { return null; } way() { return null; }

  // T: a square with its roads laid out (roads.js); near: [road, ...] of the squares around it
  *add(T, near) {
    const rt = this.rt, O = T.raw, R = T.R; let n = 0; this.raw.tiles.add(T.key); if (T.gnd) this.ground.set(T.key, T.gnd);
    this.B = []; for (const b of O.buildings) { const q = this._add(b.P, b.h, b.y0); if (q) { q.g = b.g || 0; q.ml = !!b.ml; if (b.cls) q.cls = b.cls; if (b.nm) q.nm = b.nm; } if (++n % 50 === 0) yield 'houses'; }
    for (const p of O.pois) {      // what stands on the map as a sign belongs to the building under it (as in City)
      const wide = p.kind === 'avm' || p.kind === 'hastane', holy = p.kind === 'cami' || p.kind === 'kilise' || p.kind === 'ibadet'; let best = null, bd = 1e9; for (const b of this.around(p.x, p.z, wide ? 3 : 1)) { const d = this._dist(b, p.x, p.z); if (d > (wide ? 45 : 26) || b.area < (holy ? 60 : 200)) continue; const c = wide ? Math.max(0, d) - Math.sqrt(b.area) * 0.6 : d; if (c < bd) { bd = c; best = b; } } if (++n % 60 === 0) yield 'signs'; if (!best) continue;
      if (p.kind === 'dukkan' || p.kind === 'market') best.shops = (best.shops || 0) + 1; if (p.kind === 'dukkan' || (p.kind === 'market' && best.area > 2600) || (RANK[best.kind] || 0) >= RANK[p.kind]) continue; best.kind = p.kind; best.name = (p.name || '').trim().slice(0, 40);
    }
    for (const b of this.B) if (!b.kind && b.shops > 5 && b.area > 4000) b.kind = 'avm';
    for (const b of this.B) if (!b.kind && b.cls) { if (b.cls === 'mosque') b.kind = 'cami'; else if (/^(church|chapel|cathedral|monastery)$/.test(b.cls)) b.kind = 'kilise'; else if (b.cls === 'hospital' && b.area > 400) b.kind = 'hastane'; else if ((b.cls === 'school' || b.cls === 'university') && b.nm && b.area > 200) b.kind = 'okul'; if (b.kind) b.name = (b.nm || '').slice(0, 40); }
    claim(this, O.sights, []); yield 'sights';
    yield* this._apart([...R, ...near.map((q) => q[0])]);
    this.W.clear(); yield 'out'; for (const r of R) this._raise(r); this._put(T); yield 'put';
    const all = this.R; this.R = R; this.raw.names = O.names; this._names(); this.R = all; yield 'names'; yield* this._rows(R); yield 'rows';
    this.biz = O.biz; this.stalls = 0; this._trade(); yield 'trade'; this._twins(); yield 'twins'; yield* this._join(R); this._pieces(T); for (const b of this.B) { b.T = T; b.id = this.nid++; } T.B = this.B; this.B = []; T.raw = null; this.W.clear();
  }
  remove(T) {
    this.signals.drop(T); const rt = this.rt; for (const b of T.B) this._out(b); const keys = new Set(); for (const r of T.R) { for (let i = 0; i < r.x.length; i++) { const k = Math.floor(r.x[i] / 48) * 100003 + Math.floor(r.z[i] / 48); keys.add(k); const l = this.links.get(r.g0 + i); if (l) { for (const q of l) { const m = this.links.get(q); if (m) { const j = m.indexOf(r.g0 + i); if (j >= 0) m.splice(j, 1); } } this.links.delete(r.g0 + i); } } this.R[r.slot] = null; this.free.push(r.slot); r.gone = true; }
    for (const k of keys) { const l = (rt.cells2.get(k) || []).filter((q) => q.r.T !== T); if (l.length) rt.cells2.set(k, l); else rt.cells2.delete(k); }
    for (const k of T.cells) { const c = this.cell.get(k); if (!c) continue; c.S = c.S.filter(([r]) => r.T !== T); c.B = c.B.filter((b) => b.T !== T); if (!c.S.length && !c.B.length) this.cell.delete(k); this.yards.delete(k); }
    this.raw.tiles.delete(T.key); this.raw.seen.delete(T.key); this.ground.delete(T.key); this.W.clear();
  }
  // Streets and houses are drawn by different hands and get into each other's way. A house that a street cuts into gives way by as much as it takes; only when there is not
  // much left of it is it left out. The ways to a door or down into a car park (service) end at a house or go on below it: they take nothing away
  *_apart(R) {
    const rt = this.rt, H = new Map(), out = new Set(); let n = 0; for (const r of R) { const w = r.hw - 0.3, small = r.cls === 'service'; for (let i = 0; i < r.x.length; i++) { if (r.tn[i]) continue; const X = r.x[i] + rt.ox, Z = r.z[i] + rt.oz; for (const b of this.around(X, Z, w > 3.6 ? 1 : 0)) { if (b.T !== undefined || Math.hypot(b.cx - X, b.cz - Z) > b.r + w) continue; const d = this._dist(b, X, Z); if (d >= w || (small && !b.solid && (b.area > 90 || d > -0.5))) continue; const l = H.get(b); if (l) l.push([d, r, i]); else H.set(b, [[d, r, i]]); } } if (++n % 40 === 0) yield 'clear'; }
    for (const [b, L] of H) {
      if (++n % 20 === 0) yield 'clear'; out.add(b); if (b.solid || L.some(([, r]) => r.cls === 'service')) { this._out(b); continue; } let P = b.P, ok = true; L.sort((p, q) => p[0] - q[0]);
      for (const [, r, i] of L) { const X = r.x[i] + rt.ox, Z = r.z[i] + rt.oz, w = r.hw + 0.9; if (this._dist({ P }, X, Z) >= r.hw - 0.3) continue; const c = Math.cos(r.th[i]), s = -Math.sin(r.th[i]), at = (p) => (p[0] - X) * c + (p[1] - Z) * s; let best = null, ba = 0; for (const sg of [1, -1]) { const Q = []; for (let k = 0; k < P.length; k++) { const p = P[k], q = P[(k + 1) % P.length], u = at(p) * sg - w, v = at(q) * sg - w; if (u >= 0) Q.push(p); if ((u >= 0) !== (v >= 0)) { const t = u / (u - v); Q.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); } } if (Q.length < 3) continue; let a = 0; for (let k = 0; k < Q.length; k++) { const p = Q[k], q = Q[(k + 1) % Q.length]; a += p[0] * q[1] - q[0] * p[1]; } a = Math.abs(a) / 2; if (a > ba) { ba = a; best = Q; } } if (!best || ba < b.area * 0.5 || ba < 30) { ok = false; break; } P = best; }
      this._out(b); if (!ok) continue; const q = this._add(P, b.h, b.y0); if (q) for (const k of ['g', 'ml', 'cls', 'nm', 'kind', 'name', 'shops', 'seed']) if (b[k] !== undefined) q[k] = b[k];
    }
    if (out.size) this.B = this.B.filter((b) => !out.has(b));
  }
  // a building gone from every list
  _out(b) {
    for (let i = Math.floor((b.cx - b.r - 2) / G); i <= Math.floor((b.cx + b.r + 2) / G); i++) for (let j = Math.floor((b.cz - b.r - 2) / G); j <= Math.floor((b.cz + b.r + 2) / G); j++) { const k = i * 100003 + j, l = this.grid.get(k); if (!l) continue; const e = l.indexOf(b); if (e >= 0) l.splice(e, 1); if (!l.length) this.grid.delete(k); } if (b.solid) return;
    const c = Math.floor(b.cx / 100) * 100003 + Math.floor(b.cz / 100), m = (this.cnt.get(c) || 0) - 1; if (m > 0) this.cnt.set(c, m); else this.cnt.delete(c);
    const q = Math.floor(b.cx / 50) * 100003 + Math.floor(b.cz / 50), o = this.cov.get(q); if (o) { o[0] -= b.area; if (--o[1] <= 0) this.cov.delete(q); } const s = Math.floor(b.cx / 200) * 100003 + Math.floor(b.cz / 200), l = this.kn.get(s); if (l) { const e = l.indexOf(b); if (e >= 0) l.splice(e, 1); if (!l.length) this.kn.delete(s); }
  }
  // a road that climbs in town stands between walls (as in sideroads.js, raise)
  _raise(r) {
    if (r.cls === 'service') return; const n = r.x.length, A = new Float32Array(n); let m = 0; for (let i = 0; i < n; i++) { if (r.br[i] || r.tn[i]) continue; const e = r.y[i] - r.nat[i]; if (e > 0.9) m = Math.max(m, A[i] = e * ss(0.9, 1.7, e) * ss(0.25, 0.45, this.w(r.x[i], r.z[i]))); }
    if (m > 0.15) { const B = A.slice(); for (let i = 0; i < n; i++) if (r.br[i]) for (const k of [-1, 1, -2, 2]) if (A[i + k] > B[i]) B[i] = A[i + k]; r.ra = B; }
  }
  _put(T) {
    const C = this.rt.cells2; let all = 0; for (const r of T.R) all += r.x.length; if (this.gn + all >= CAP) this.gn = 0;
    for (const r of T.R) { const n = r.x.length; r.len = n * ST; r.slot = this.free.length ? this.free.pop() : this.R.length; this.R[r.slot] = r; r.g0 = this.gn; this.gn += n; this.of.fill(r.slot, r.g0, r.g0 + n);
      for (let i = 0; i < n; i++) { const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), q = { x: r.x[i], z: r.z[i], sn: Math.sin(r.th[i]), cs: Math.cos(r.th[i]), y: r.y[i], sl: (r.y[b] - r.y[a]) / (Math.hypot(r.x[b] - r.x[a], r.z[b] - r.z[a]) || 1), w: r.hw + 0.7, br: r.br[i], tn: r.tn[i], pd: r.deep ? r.deep[i] : 0, ra: r.ra ? r.ra[i] : 0, id: r.id, s: i * ST, r, i }, k = Math.floor(q.x / 48) * 100003 + Math.floor(q.z / 48), c = C.get(k); if (c) c.push(q); else C.set(k, [q]); } }
  }
  // town on the map, but hardly a building drawn there: rows of houses along the streets (as in City, _fill)
  *_rows(R) {
    const rt = this.rt, real = new Map(); let made = 0, n = 0; for (const b of this.B) { const k = Math.floor(b.cx / 100) * 100003 + Math.floor(b.cz / 100); real.set(k, (real.get(k) || 0) + 1); }
    const few = (X, Z) => { let m = 0; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) m += real.get((Math.floor(X / 100) + i) * 100003 + Math.floor(Z / 100) + j) || 0; return m < 7; };
    const clear = (x, z, w, d, th) => { const c = Math.cos(th), s = Math.sin(th); for (const u of [-1, 0, 1]) for (const v of [-1, 0, 1]) { const X = x + s * u * w / 2 + c * v * d / 2, Z = z + c * u * w / 2 - s * v * d / 2; if (this.blocked(X + rt.ox, Z + rt.oz, 2.2)) return false; if (rt.road(X, Z) < rt.hit.w + 2.4 || rt.cover(X, Z)[5] > 0.3 || rt.o[0] > 0.2) return false; } return true; };
    for (const r of R) { if (r.cls === 'motorway' || r.cls === 'trunk' || r.ramp) continue; for (const sg of [1, -1]) { let next = 6; for (let i = 1; i < r.x.length - 1; i++) {
      const at = i * ST; if (at < next || r.br[i] || r.tn[i] || made > 1800) continue; if (++n % 50 === 0) yield; const X = r.x[i] + rt.ox, Z = r.z[i] + rt.oz; if (!few(X, Z) || this.looked(X, Z)) { next = at + 30; continue; } if (this.w(r.x[i], r.z[i]) < 0.5) continue;
      const q = hash(X * 0.31 + Z * 0.17 + sg), big = vn(X / 260, Z / 260) > 0.45, w = big ? 15 + q * 9 : 10 + q * 5, d = big ? 13 + q * 4 : 9 + q * 3, off = r.hw + WALK + (big ? 4 : 5) + d / 2, th = r.th[i], c = Math.cos(th), s = Math.sin(th), x = r.x[i] + c * off * sg, z = r.z[i] - s * off * sg;
      if (!clear(x, z, w, d, th)) { next = at + 6; continue; } const P = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => [x + rt.ox + s * u * w / 2 + c * v * d / 2, z + rt.oz + c * u * w / 2 - s * v * d / 2]); if (this._add(P, 5, 0, true)) made++; next = at + w + (big ? 5 : 7) + q * 8;
    } } } this.made = made; void boxOf;
  }
  // where one can turn from one street into another
  *_join(R) {
    const C = this.rt.cells2, L = this.links, link = (a, b) => { for (const [p, q] of [[a, b], [b, a]]) { const l = L.get(p); if (!l) L.set(p, [q]); else if (!l.includes(q)) l.push(q); } }; let n = 0;
    for (const r of R) for (let i = 0; i < r.x.length; i++) {
      if (++n % 160 === 0) yield 'join'; const far = i === 0 || i === r.x.length - 1 ? 9.5 : 5.8, x = r.x[i], z = r.z[i], i0 = Math.floor((x - 9.5) / 48), i1 = Math.floor((x + 9.5) / 48), j0 = Math.floor((z - 9.5) / 48), j1 = Math.floor((z + 9.5) / 48), best = new Map();
      for (let u = i0; u <= i1; u++) for (let v = j0; v <= j1; v++) for (const q of C.get(u * 100003 + v) || []) { if (q.r === r) continue; const d = Math.hypot(q.x - x, q.z - z); if (d > far || Math.abs(q.y - r.y[i]) > 2.4) continue; const b = best.get(q.r); if (!b || d < b[0]) best.set(q.r, [d, q.r.g0 + q.i]); } for (const [, g] of best.values()) link(r.g0 + i, g);
    }
  }
  // what is drawn in which 200 m square
  _pieces(T) {
    const M = this.cell, rt = this.rt, K = T.cells = new Set(), put = (X, Z, k, v) => { const c = Math.floor(X / 200) * 100003 + Math.floor(Z / 200); let o = M.get(c); if (!o) M.set(c, o = { S: [], B: [] }); o[k].push(v); K.add(c); };
    for (const r of T.R) for (let i = 0; i < r.x.length - 1; i++) put((r.x[i] + r.x[i + 1]) / 2 + rt.ox, (r.z[i] + r.z[i + 1]) / 2 + rt.oz, 'S', [r, i]); for (const b of this.B) put(b.cx, b.cz, 'B', b);
  }
}
