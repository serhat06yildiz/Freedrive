// Free roam: a place to start from and no route. The world is a sheet of map squares (z14, 1.2 to 2 km wide) that is laid out ahead of
// the car and rolled up behind it. Roam stands where a Route (route.js) stands otherwise, but there is no road of its own in it: every
// road is a street of the city (roamcity.js), and one may drive anywhere.
//   a square is   fetched   its tile, the heights and the ground cover under it
//                 read      its roads and houses taken out of the tile (needs only itself)
//                 there     heights worked out, houses placed (needs its eight neighbours to be read)
// Everything is done in small slices between two pictures. What the car cannot see yet is what is still missing.
import { plane, TX, TY, unX, unY, kept, clipLine, tileAddress, TERRAIN, sightOf, RouteError } from './route-data.js';
import { walkTile } from './mvt.js';
import { layRoads, level, laneOf, ST } from './roads.js';
import { SEA } from './scenic.js';
import { Route, STEP } from './route.js';
import { RoamCity } from './roamcity.js';
import { Open } from './roamopen.js';
import { countriesAlong } from './country.js';
import { tradeOf, tidy } from './signs.js';
import { styleOf, atHome } from './styles.js';

export const Z = 14, FAR = 4e6;                 // zoom of the squares; where the road that does not exist lies
const REACH = 1180, STREETS = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor', 'service']);      // metres round the car that must be there
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const LIMIT = { motorway: 130, trunk: 110, primary: 90, secondary: 90, tertiary: 70, minor: 50, service: 30 };
export const load = { bytes: 0, tiles: 0 };     // what has come over the net or from the device since the start

// ---------------------------------------------------------------- heights, as many tiles as are asked for
class Heights {
  constructor(z, q) { this.z = z; this.q = q; this.T = new Map(); this.busy = new Map(); }
  get(x, y) {
    const k = x + '/' + y; if (this.T.has(k)) return null; let p = this.busy.get(k); if (p) return p;
    p = (async () => {
      const N = 256, blob = await kept(`${TERRAIN}${this.z}/${x}/${y}.png`, 'blob'), img = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
      const c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0); img.close?.();
      const d = g.getImageData(0, 0, N, N).data, h = new Int16Array(N * N); for (let i = 0; i < h.length; i++) h[i] = Math.max(-32000, Math.min(32000, Math.round((d[i * 4] * 256 + d[i * 4 + 1] + d[i * 4 + 2] / 256 - 32768) * this.q)));
      this.T.set(k, h); load.bytes += blob.size;
    })().finally(() => this.busy.delete(k)); this.busy.set(k, p); return p;
  }
  px(X, Y) { const t = this.T.get(Math.floor(X / 256) + '/' + Math.floor(Y / 256)); return t ? t[(Y & 255) * 256 + (X & 255)] / this.q : NaN; }
  at(lon, lat) {
    const X = TX(lon, this.z) * 256 - 0.5, Y = TY(lat, this.z) * 256 - 0.5, x = Math.floor(X), y = Math.floor(Y), fx = X - x, fy = Y - y; let s = 0, w = 0;
    for (let k = 0; k < 4; k++) { const i = k & 1, j = k >> 1, e = (i ? fx : 1 - fx) * (j ? fy : 1 - fy), v = this.px(x + i, y + j); if (v === v) { s += v * e; w += e; } } return w > 0.01 ? s / w : null;
  }
}

// ---------------------------------------------------------------- what covers the ground: sea, wood, town, farm, rock, water; places; long tunnels
const KIND = { wood: 1, forest: 1, farmland: 3, rock: 4, wetland: 5 }, BUILT = new Set(['residential', 'commercial', 'industrial', 'retail', 'suburb', 'quarter', 'neighbourhood']);
class Cover {
  constructor(rt) { this.rt = rt; this.z = 12; this.T = new Map(); this.busy = new Map(); this.places = []; this.bores = []; this.names = new Set(); }
  get(tpl, x, y) {
    const k = x + '/' + y; if (this.T.has(k)) return null; let p = this.busy.get(k); if (p) return p;
    p = (async () => {
      const N = 256, z = this.z, buf = await tile(tpl, z, x, y), pic = [0, 1].map(() => { const c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#000'; g.fillRect(0, 0, N, N); g.globalCompositeOperation = 'lighter'; return g; }); let n = 0;
      if (buf) for (const f of walkTile(buf, ['transportation', 'place', 'water', 'landcover', 'landuse'])) {
        const E = f.extent, p1 = f.props, ll = ([a, b]) => [unX(x + a / E, z), unY(y + b / E, z)]; if (++n % 150 === 0) await wait(0);
        if (f.name === 'place') { const nm = p1['name:latin'] || p1.name; if (nm && ['city', 'town', 'village', 'suburb', 'hamlet'].includes(p1.class) && f.rings[0]) { const at = ll(f.rings[0][0]), q = nm + at.map((v) => v.toFixed(2)); if (!this.names.has(q)) { this.names.add(q); this.places.push({ name: nm.replace(/\s*\(.*\)$/, ''), kind: p1.class, at }); } } continue; }
        if (f.name === 'transportation') { if (p1.brunnel === 'tunnel' && f.type === 2 && STREETS.has(p1.class)) for (const r of f.rings) for (const part of clipLine(r, E)) { const on = ([a, b]) => (a < 0.01 ? [x - 1, y] : a > E - 0.01 ? [x + 1, y] : b < 0.01 ? [x, y - 1] : b > E - 0.01 ? [x, y + 1] : null); this._bore(part.map(ll), on(part[0]), on(part[part.length - 1])); } continue; }
        const kind = f.name === 'water' ? (p1.class === 'ocean' ? 0 : p1.class === 'swimming_pool' ? -1 : 5) : f.name === 'landuse' ? (BUILT.has(p1.class) ? 2 : -1) : KIND[p1.class] ?? -1; if (kind < 0 || f.type !== 3) continue;
        const g = pic[kind > 2 ? 1 : 0]; g.fillStyle = ['#f00', '#0f0', '#00f'][kind % 3]; g.beginPath(); for (const r of f.rings) { r.forEach(([a, b], i) => (i ? g.lineTo(a / E * N, b / E * N) : g.moveTo(a / E * N, b / E * N))); g.closePath(); } g.fill('evenodd');
      }
      const D = pic.map((g) => g.getImageData(0, 0, N, N).data), t = new Uint8Array(N * N * 3); for (let i = 0; i < N * N; i++) for (let q = 0; q < 3; q++) t[i * 3 + q] = (D[0][i * 4 + q] & 240) | (D[1][i * 4 + q] >> 4); this.T.set(k, t);
    })().finally(() => this.busy.delete(k)); this.busy.set(k, p); return p;
  }
  cover(lon, lat, o) {
    const N = 256, X = TX(lon, this.z) * N - 0.5, Y = TY(lat, this.z) * N - 0.5, x = Math.floor(X), y = Math.floor(Y), fx = X - x, fy = Y - y; o.fill(0);
    for (let q = 0; q < 4; q++) { const i = x + (q & 1), j = y + (q >> 1), w = (q & 1 ? fx : 1 - fx) * (q >> 1 ? fy : 1 - fy) / 15, t = this.T.get(Math.floor(i / N) + '/' + Math.floor(j / N)); if (!t) continue; const a = ((j & 255) * N + (i & 255)) * 3; for (let k = 0; k < 3; k++) { o[k] += (t[a + k] >> 4) * w; o[k + 3] += (t[a + k] & 15) * w; } } return o;
  }
  // long tunnels run from square to square: their mouths, and so their heights, are looked up in this wider map
  // na, nb: the tile it goes on into at its first and its last point, if it leaves this one there
  _bore(L, na, nb) {
    const rt = this.rt, P = L.map((l) => { const p = rt.pl.to(l); return [-p[0], p[1]]; }), near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 14; let c = P;
    for (let i = this.bores.length - 1; i >= 0; i--) { const b = this.bores[i], q = b.P; let j = null, u, v; if (near(q[q.length - 1], c[0])) { j = [...q, ...c.slice(1)]; u = b.na; v = nb; } else if (near(q[0], c[c.length - 1])) { j = [...c, ...q.slice(1)]; u = na; v = b.nb; } else if (near(q[0], c[0])) { j = [...c.slice().reverse(), ...q.slice(1)]; u = nb; v = b.nb; } else if (near(q[q.length - 1], c[c.length - 1])) { j = [...q, ...c.slice(0, -1).reverse()]; u = b.na; v = na; } if (j) { c = j; na = u; nb = v; this.bores.splice(i, 1); } }
    let a = 1e18, e = -1e18, f = 1e18, g = -1e18; for (const [p, q] of c) { a = Math.min(a, p); e = Math.max(e, p); f = Math.min(f, q); g = Math.max(g, q); } this.bores.push({ P: c, na, nb, box: [a, e, f, g] });
  }
}
async function tile(tpl, z, x, y) {
  try { const b = await kept(tpl.replace('{z}', z).replace('{x}', x).replace('{y}', y), 'arrayBuffer'); load.bytes += b.byteLength; load.tiles++; return b.byteLength ? b : null; } catch (e) { if (e.kind === 'http' && / 404| 204/.test(e.message)) return null; throw e; }      // out at sea there is nothing
}

// ---------------------------------------------------------------- the world
export class Roam {
  // at: where one is put down, if that is not the start itself (a room of friends has one world, laid out from the start of whoever opened it)
  constructor(start, tpl, at = null) {
    this.roam = true; this.start = start; this.from = start; this.to = { name: '' }; this.title = start.name; this.tpl = tpl; this.pl = plane(...start.at); this.ox = this.oz = 0; this.at = [0, 0]; if (at) { const p = this.pl.to(at); this.at = [-p[0], p[1]]; this.ox = Math.round(-p[0] / STEP) * STEP; this.oz = Math.round(p[1] / STEP) * STEP; } let seed = 7; for (const c of start.name) seed = (seed * 31 + c.charCodeAt(0)) % 9973; this.seed = seed / 100;
    this.land = new Heights(12, 8); this.map = new Cover(this); this.horizon = { mid: new Heights(9, 4), far: new Heights(7, 4) }; this.lands = start.cc ? [[0, start.cc]] : [];
    // what a route has and this has not
    this.len = 0; this.n = 0; this.openA = this.openB = true; this.stops = []; this.villages = []; this.tunnels = []; this.bridges = []; this.others = []; this.folds = []; this.under = []; this.seams = null; this.gores = null; this.terr = this.foot = this.snk = this.lf = this.upS = null; this.lim = null; this.anySea = true; this.x = this.z = [];
    this.o = new Float32Array(6); this.hit = { a: 1e9, s: 0, w: 5, hole: false, roof: false, sea: 0 }; this.cells = new Map(); this.cells2 = new Map(); this.sea1 = 0;
    this.T = new Map(); this.v = [0, 0]; this.want = []; this.rev = 0; this.rid = 1; this.flying = 0; this.t = 0; this.clear = 0; this.job = null; this.pause = false; this.town = 0;
    this.city = new RoamCity(this); this.clim(0, 0); this.more = new Open(this);
  }
  get places() { return this.map.places; }

  // ---------------------------------------------------------------- the first squares, before anything is shown
  static async open(start, onStep, at = null, REACH1 = 1250) {
    onStep('Opening the map…', 0.03); const rt = new Roam(start, await tileAddress(), at), [X, Z1] = rt.at; rt.first = REACH1; const from = performance.now(); let told = 0;
    try { await Promise.all([rt._wide(X, Z1, true), (async () => {
      for (;;) {
        rt._plan(X, Z1); rt._ask(8); rt._work(40); const W = rt.want.filter((q) => q.live), n = W.filter((q) => q.s === 4).length, all = rt.want.reduce((s, q) => s + Math.min(q.s, 3), 0) / (rt.want.length * 3 || 1); told = Math.max(told, 0.6 * all + 0.4 * n / (W.length || 1)); onStep(`Loading roads and buildings… ${Math.round(told * 100)}%`, 0.06 + 0.8 * told);
        if (W.length && n === W.length) break; if (rt.lost > 5) throw new RouteError('network', 'the map does not answer'); if (performance.now() - from > 150000) throw new RouteError('timeout', 'the map takes too long'); await wait(rt.job ? 0 : 60);
      }
    })()]);
    if (!rt.nearest(X - rt.ox, Z1 - rt.oz, 4000)) throw Object.assign(new RouteError('empty', 'no road'), { say: 'There is no road near this place. Pick another one.' }); } catch (e) { rt.more.close(); throw e; } await rt._country(); rt.first = 0; return rt;
  }
  // mountains on the horizon
  _wide(X, Z1, all) {
    const [lon, lat] = this.pl.from([-X, Z1]), P = []; for (const [H, R] of [[this.horizon.mid, 28000], [this.horizon.far, 66000]]) { const m = 40075016.7 * Math.cos(lat * Math.PI / 180) / 2 ** H.z, u = TX(lon, H.z), v = TY(lat, H.z), r = R / m; for (let i = Math.floor(u - r); i <= Math.floor(u + r); i++) for (let j = Math.floor(v - r); j <= Math.floor(v + r); j++) { const p = H.get(i, j); if (p) P.push(p.catch((e) => console.warn('horizon', e.message))); } }
    this.wideAt = [X, Z1]; return all ? Promise.race([Promise.all(P), wait(9000)]) : null;
  }
  async _country() { const [lon, lat] = this.pl.from([-this.at[0], this.at[1]]); this.landAt = this.at.slice(); try { const L = await countriesAlong([[lon, lat], [lon + 1e-5, lat]], '', ''); if (L.length) this.lands = [[0, L[0][1]]]; } catch { /* the last one goes on */ } }

  // ---------------------------------------------------------------- which squares are wanted
  // positions in capitals are fixed ones: world x + ox, world z + oz
  _rect(tx, ty) { const a = this.pl.to([unX(tx, Z), unY(ty, Z)]), b = this.pl.to([unX(tx + 1, Z), unY(ty + 1, Z)]); return [-b[0], -a[0], b[1], a[1]]; }
  _plan(X, Z1) {
    const [lon, lat] = this.pl.from([-X, Z1]), m = this.m = 40075016.7 * Math.cos(lat * Math.PI / 180) / 2 ** Z, u = Math.floor(TX(lon, Z)), v = Math.floor(TY(lat, Z)), R = this.first || REACH, k = Math.ceil((R + 900) / m) + 1, sp = Math.hypot(...this.v), lead = Math.min(900, sp * 11), LX = X + (sp > 1 ? this.v[0] / sp * lead : 0), LZ = Z1 + (sp > 1 ? this.v[1] / sp * lead : 0);
    const gap = (q, x, z) => Math.hypot(Math.max(0, q[0] - x, x - q[1]), Math.max(0, q[2] - z, z - q[3])), live = [], out = new Map(); this.clear = 1e4;
    for (let i = u - k; i <= u + k; i++) for (let j = v - k; j <= v + k; j++) { if (j < 0 || j >= 2 ** Z) continue; const key = i + '/' + j, T = this.T.get(key), q = T ? T.q : this._rect(i, j), d = gap(q, X, Z1), e = Math.min(d, gap(q, LX, LZ) + 60); if (!T || T.s < 4) this.clear = Math.min(this.clear, d); if (e < R) live.push([i, j, e, q]); }
    const need = (i, j, e, on, q) => { const key = i + '/' + j; let T = this.T.get(key); if (!T) this.T.set(key, T = { key, i, j, q: q || this._rect(i, j), s: 0, err: 0, at: 0, R: [], B: [] }); const o = out.get(key); if (!o) { out.set(key, T); T.e = e; T.live = on; } else { T.e = Math.min(T.e, e); T.live ||= on; } };
    for (const [i, j, e, q] of live) need(i, j, e, true, q); for (const [i, j, e] of live) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (a || b) need(i + a, j + b, e + 1200, false);
    this.want = [...out.values()].sort((a, b) => a.e - b.e);
    if (!this.job) for (const [key, T] of this.T) if (!out.has(key) && T.s !== 1 && gap(T.q, X, Z1) > R + 1.3 * m + 500) { if (T.s === 4) { this.city.remove(T); this.rev++; } this.T.delete(key); }
  }
  // the ground under a square: heights and cover, a little beyond its edges as well
  _ground(T, ask) {
    let ok = true; const pad = 460, A = this.pl.from([-(T.q[1] + pad), T.q[2] - pad]), B = this.pl.from([-(T.q[0] - pad), T.q[3] + pad]);
    for (let i = Math.floor(TX(A[0], 12)); i <= Math.floor(TX(B[0], 12)); i++) for (let j = Math.floor(TY(B[1], 12)); j <= Math.floor(TY(A[1], 12)); j++) for (const [H, f] of [[this.land, () => this.land.get(i, j)], [this.map, () => this.map.get(this.tpl, i, j)]]) { if (H.T.has(i + '/' + j)) continue; ok = false; if (!ask || H.busy.has(i + '/' + j)) continue; f().then(() => { this.rev++; this.fresh = true; }, (e) => this._bad(T, e)); }
    // a tunnel under it is followed to both its mouths: their heights are needed
    if (ok) for (const b of this.map.bores) { if (b.box[1] < T.q[0] || b.box[0] > T.q[1] || b.box[3] < T.q[2] || b.box[2] > T.q[3]) continue;
      for (const [n, p] of [[b.na, b.P[0]], [b.nb, b.P[b.P.length - 1]]]) { const m = this.pl.from([-p[0], p[1]]), i = Math.floor(TX(m[0], 12)), j = Math.floor(TY(m[1], 12)), [H, k, f] = n ? [this.map, n.join('/'), () => this.map.get(this.tpl, ...n)] : [this.land, i + '/' + j, () => this.land.get(i, j)]; if (H.T.has(k)) continue; ok = false; if (ask && !H.busy.has(k)) f().then(() => { this.fresh = true; }, (e) => this._bad(T, e)); } }
    return ok;
  }
  _bad(T, e) { T.err++; T.at = performance.now() + Math.min(12000, 1500 * 2 ** Math.min(3, T.err)); this.lost = (this.lost || 0) + 1; if (this.lost < 4) console.warn('square', T.key, e.message); }
  _ask(n) {
    const now = performance.now(); for (const T of this.want) {
      if (this.flying >= n) return; if (T.s !== 0 || now < T.at) continue; T.s = 1; this.flying++; this._ground(T, true); this.more.lanes(T, 0); if (T.live) this.more.ready(T, 0);
      tile(this.tpl, Z, T.i, T.j).then((b) => { T.buf = b; T.s = 2; this.lost = 0; }, (e) => { T.s = 0; this._bad(T, e); }).finally(() => { this.flying--; });
    }
  }

  // ---------------------------------------------------------------- the work on them, one after the other
  _next() {
    if (this.pause) return null; const now = performance.now();
    for (const T of this.want) {
      if (T.s === 2) { const L = this.more.lanes(T, T.e < 250 && !this.first ? 0 : this.first ? 5000 : 14000); if (L && this._ground(T, now >= T.at)) return { T, gen: this._read(T, L), s: 3 }; continue; }
      if (T.s === 3 && T.live && this.more.ready(T, T.e < 250 && !this.first ? 0 : this.first ? 8000 : 16000) && this._ground(T, now >= T.at)) { let ok = true; for (let a = -1; a <= 1 && ok; a++) for (let b = -1; b <= 1 && ok; b++) { const N = this.T.get((T.i + a) + '/' + (T.j + b)); ok = !!N && N.s >= 3; } if (ok) return { T, gen: this._make(T), s: 4 }; }
    } return null;
  }
  _work(ms) {
    const t = performance.now(); do {
      if (!this.job && !(this.job = this._next())) return; const j = this.job; let r; try { r = j.gen.next(); } catch (e) { console.warn('square', j.T.key, e); r = { done: true }; if (j.s === 3) j.T.R = []; }
      if (r.done) { j.T.s = j.s; this.job = null; if (j.s === 4) { this.rev++; this.fresh = true; } }
    } while (performance.now() - t < ms);
  }
  // out of the tile: lines, names, houses, businesses
  *_read(T, told) {
    const lines = [], O = T.raw = { names: [], buildings: [], pois: [], biz: [], sights: [] }, x = T.i, y = T.j, pl = this.pl, buf = T.buf; T.buf = null; T.R = []; T.refs = []; if (!buf) return; let n = 0;
    const GN = 128, gc = document.createElement('canvas'); gc.width = gc.height = GN; const gg = gc.getContext('2d', { willReadFrequently: true }); gg.fillStyle = '#000'; gg.fillRect(0, 0, GN, GN); gg.globalCompositeOperation = 'lighter';
    for (const f of walkTile(buf, ['transportation', 'transportation_name', 'building', 'poi', 'park', 'landcover', 'landuse'])) {
      if (++n % 40 === 0) yield 'tile'; const E = f.extent, p = f.props, ll = ([a, b]) => [unX(x + a / E, Z), unY(y + b / E, Z)], fix = (q) => { const w = pl.to(ll(q)); return [-w[0], w[1]]; }, g = f.rings[0]?.[0], own = g && g[0] >= 0 && g[0] < E && g[1] >= 0 && g[1] < E, nm = p['name:latin'] || p.name || '';
      if (f.name === 'transportation') { if (f.type === 2 && STREETS.has(p.class) && !(p.class === 'service' && p.service) && p.access !== false) for (const r of f.rings) for (const part of clipLine(r, E)) lines.push({ cls: p.class, ramp: !!p.ramp, one: p.oneway === 1, back: p.oneway === -1, br: p.brunnel === 'bridge', tun: p.brunnel === 'tunnel', lay: p.layer || 0, line: part.map(ll) }); }
      else if (f.name === 'transportation_name') { if (f.type !== 2) continue; if (nm) for (const r of f.rings) O.names.push({ name: nm, line: r.map(fix) }); if (p.ref) for (const r of f.rings) T.refs.push({ ref: String(p.ref), line: r.map(fix) }); }
      else if (f.name === 'poi') {
        if (!own) continue; const kd = p.class === 'place_of_worship' ? (/muslim|mosque/.test(p.subclass) ? 'cami' : /christian|church/.test(p.subclass) ? 'kilise' : /buddh|shinto|hindu|jew|sikh|tao/.test(p.subclass) ? null : 'ibadet') : p.class === 'school' || p.class === 'college' ? 'okul' : p.class === 'hospital' ? 'hastane' : p.subclass === 'mall' || p.subclass === 'department_store' ? 'avm' : p.subclass === 'supermarket' ? 'market' : p.class === 'shop' || p.class === 'clothing_store' ? 'dukkan' : null, [X, Y] = fix(g);
        if (kd) O.pois.push({ kind: kd, name: nm, x: X, z: Y }); const sk = sightOf(p, nm); if (sk) O.sights.push({ kind: sk, name: nm, x: X, z: Y }); const c = tradeOf(p.class, p.subclass), t = c && tidy(nm); if (t && t.length > 1) O.biz.push({ c, name: t, x: X, z: Y, rank: p.rank || 99 });
      } else if (f.name === 'building') {
        if (f.type !== 3 || p.hide_3d) continue; const area = (r) => { let s = 0; for (let i = 0; i < r.length - 1; i++) s += r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1]; return s / 2; }; let sg = 0;
        for (const r of f.rings) { const a = area(r); if (!sg) sg = Math.sign(a); if (Math.sign(a) !== sg || r.length < 4) continue; let cx = 0, cy = 0; for (let i = 0; i < r.length - 1; i++) { cx += r[i][0]; cy += r[i][1]; } cx /= r.length - 1; cy /= r.length - 1; if (cx < 0 || cx >= E || cy < 0 || cy >= E) continue; O.buildings.push({ h: p.render_height ?? 5, y0: p.render_min_height || 0, P: r.slice(0, -1).map(fix) }); }
      } else {
        const c = f.name === 'park' || (f.name === 'landcover' && ['grass', 'wood', 'forest'].includes(p.class)) || p.class === 'cemetery' || p.class === 'playground' || p.class === 'pitch' ? '#f00' : ['school', 'university', 'college', 'hospital', 'kindergarten', 'stadium'].includes(p.class) ? '#0f0' : p.class === 'industrial' ? '#00f' : p.class === 'commercial' || p.class === 'retail' ? '#000080' : null; if (!c || f.type !== 3) continue;
        gg.fillStyle = c; gg.beginPath(); for (const r of f.rings) { r.forEach(([a, b], i) => (i ? gg.lineTo(a / E * GN, b / E * GN) : gg.moveTo(a / E * GN, b / E * GN))); gg.closePath(); } gg.fill('evenodd');
      }
    }
    yield 'tile'; { const D = gg.getImageData(0, 0, GN, GN).data, t = T.gnd = new Uint8Array(GN * GN * 3); for (let i = 0; i < GN * GN; i++) for (let k = 0; k < 3; k++) t[i * 3 + k] = D[i * 4 + k]; }
    T.R = yield* layRoads(this, lines, told); for (const r of T.R) r.T = T;
  }
  *_make(T) {
    const near = [], pad = 420, x0 = T.q[0] - this.ox - pad, x1 = T.q[1] - this.ox + pad, z0 = T.q[2] - this.oz - pad, z1 = T.q[3] - this.oz + pad;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (a || b) { const N = this.T.get((T.i + a) + '/' + (T.j + b)); for (const r of N.R) if (r.bb[1] > x0 && r.bb[0] < x1 && r.bb[3] > z0 && r.bb[2] < z1) near.push([r, N.s === 4]); }
    yield 'near'; yield* level(this, T.R, near); yield 'level'; for (const r of T.R) r.id = this.rid++; yield* this.more.mix(T); this.city.signals.note(T, this.more.points(T)); yield* this.city.add(T, near);
  }
  // Is what lies under a square piece of ground there? 2: with its roads and houses, 1: only its height, 0: not even that. cx, cz: its middle, a world point
  ready(cx, cz, size, pad = 120) {
    const h = size / 2 + pad, X = cx + this.ox, Y = cz + this.oz, A = this.pl.from([-(X + h), Y - h]), B = this.pl.from([-(X - h), Y + h]); let r = 2;
    for (let i = Math.floor(TX(A[0], Z)); i <= Math.floor(TX(B[0], Z)) && r === 2; i++) for (let j = Math.floor(TY(B[1], Z)); j <= Math.floor(TY(A[1], Z)); j++) { const T = this.T.get(i + '/' + j); if (!T || T.s < 4) { r = 1; break; } }
    if (r === 1) for (let i = Math.floor(TX(A[0], 12)); i <= Math.floor(TX(B[0], 12)); i++) for (let j = Math.floor(TY(B[1], 12)); j <= Math.floor(TY(A[1], 12)); j++) if (!this.land.T.has(i + '/' + j) || !this.map.T.has(i + '/' + j)) return 0; return r;
  }
  count(b) { load.bytes += b ? b.byteLength : 0; load.tiles++; }
  squareAt(lon, lat) { return this.T.get(Math.floor(TX(lon, Z)) + '/' + Math.floor(TY(lat, Z))); }
  // nothing is there yet where the car stands
  get hold() { const T = this.squareAt(...this.pl.from([-this.at[0], this.at[1]])); return !T || T.s < 4; }

  // ---------------------------------------------------------------- picture by picture. x, z: the car
  update(x, z, dt, ms) {
    const X = x + this.ox, Z1 = z + this.oz; if (dt > 0) { const k = Math.min(1, dt * 2), jump = Math.hypot(X - this.at[0], Z1 - this.at[1]) > 60; this.v[0] += ((jump ? 0 : (X - this.at[0]) / dt) - this.v[0]) * k; this.v[1] += ((jump ? 0 : (Z1 - this.at[1]) / dt) - this.v[1]) * k; } this.at[0] = X; this.at[1] = Z1;
    if ((this.t -= dt) <= 0 || this.fresh) {
      this.t = 0.3; this.fresh = false; this._plan(X, Z1); this.town = this.city.w(x, z); const o = this.o; this.built = this.cover(x, z, o)[2]; let v = 0; for (const [a, b] of [[900, 0], [-900, 0], [0, 900], [0, -900], [350, 350], [-350, 350], [350, -350], [-350, -350]]) v += this.cover(x + a, z + b, o)[0]; this.sea1 += (ss(0.015, 0.12, v / 8) - this.sea1) * 0.4;
      if (Math.hypot(X - this.wideAt[0], Z1 - this.wideAt[1]) > 5000) this._wide(X, Z1); if (this.landAt && Math.hypot(X - this.landAt[0], Z1 - this.landAt[1]) > 3000) this._country(); if (this._sty?.size > 6000) this._sty.clear();
      for (const H of [this.land, this.map]) if (H.T.size > 26) { const [lon, lat] = this.pl.from([-X, Z1]), u = TX(lon, 12), w = TY(lat, 12); for (const k of H.T.keys()) { const [i, j] = k.split('/'); if (Math.abs(+i + 0.5 - u) > 2.6 || Math.abs(+j + 0.5 - w) > 2.6) H.T.delete(k); } }
    }
    this._ask(4); this._work(this.hold ? 14 : ms); this.city.signals.settle();
  }
  shift(dx, dz) {
    this.ox += dx; this.oz += dz; for (const T of this.T.values()) for (const r of T.R) { for (let i = 0; i < r.x.length; i++) { r.x[i] -= dx; r.z[i] -= dz; } r.bb[0] -= dx; r.bb[1] -= dx; r.bb[2] -= dz; r.bb[3] -= dz; }
    for (const p of this.places) p.w = undefined; const C = new Map(); for (const l of this.cells2.values()) for (const q of l) { q.x -= dx; q.z -= dz; const k = Math.floor(q.x / 48) * 100003 + Math.floor(q.z / 48), c = C.get(k); if (c) c.push(q); else C.set(k, [q]); } this.cells2 = C;
  }

  // ---------------------------------------------------------------- questions
  // the nearest street to a world point that one can be put down on: a node of cells2
  nearest(x, z, max = 1500) {
    const ci = Math.floor(x / 48), cj = Math.floor(z / 48); let b = null, bd = 1e9; for (let k = 0; k * 48 < max + 48 && (k - 1) * 48 < bd; k++) for (let i = -k; i <= k; i++) for (let j = -k; j <= k; j += Math.abs(i) === k ? 1 : 2 * k || 1) for (const q of this.cells2.get((ci + i) * 100003 + cj + j) || []) { if (q.tn || q.br || q.r.ramp || q.r.x.length < 4) continue; const d = Math.hypot(q.x - x, q.z - z) + (q.r.cls === 'service' ? 160 : q.r.cls === 'motorway' ? 60 : 0); if (d < bd) { bd = d; b = q; } } return b;
  }
  // standing in the right-hand lane there: [x, z, heading, y]
  stand(x, z, psi = null, max = 4000) {
    const q = this.nearest(x, z, max); if (!q) return null; const r = q.r, i = Math.min(r.x.length - 2, Math.max(1, q.i)), t = r.th[i], back = !r.one && psi !== null && Math.cos(psi - t) < 0, d = laneOf(r, 0, back ? -1 : 1) * (back ? -1 : 1); return [r.x[i] + Math.cos(t) * d, r.z[i] - Math.sin(t) * d, t + (back ? Math.PI : 0), r.y[i]];
  }
  // water is where the map has it. Someone of radius r at a world point: [nx, nz, how deep] back to the shore, or null
  shore(x, z, r) {
    const f = (a, b) => { const o = this.cover(a, b, this._w ??= new Float32Array(6)); return Math.max(o[0] * 1.06, o[5]); }, w = f(x, z); if (w < 0.5) return null; const gx = f(x + 9, z) - f(x - 9, z), gz = f(x, z + 9) - f(x, z - 9), l = Math.hypot(gx, gz); if (l < 1e-3) return null; return [-gx / l, -gz / l, Math.min(0.5 + r * 0.2, (w - 0.5) / l * 18)];
  }
  // the height of the mouth of a long tunnel, at a world point inside it that lies on the edge of a square; null if this is not known
  boreAt(x, z) {
    const X = x + this.ox, Y = z + this.oz; let o = null, bd = 45, at = 0; for (const b of this.map.bores) { let c = 0; for (let i = 1; i < b.P.length; i++) { const p = b.P[i - 1], q = b.P[i], ux = q[0] - p[0], uz = q[1] - p[1], L = Math.hypot(ux, uz) || 1, t = Math.min(1, Math.max(0, ((X - p[0]) * ux + (Y - p[1]) * uz) / (L * L))), d = Math.hypot(p[0] + ux * t - X, p[1] + uz * t - Y); if (d < bd) { bd = d; o = b; at = c + L * t; } c += L; } b.len = c; } if (!o) return null;
    const h = (p) => { const m = this.pl.from([-p[0], p[1]]); return this.land.at(...m) ?? this.horizon.mid.at(...m); }, a = h(o.P[0]), b = h(o.P[o.P.length - 1]); if (a === null || b === null) return a === null ? (b === null ? null : b + SEA) : a + SEA; return a + (b - a) * at / (o.len || 1) + SEA;
  }
  // how far the car is inside a tunnel, 0..1
  inBore(x, z, y) { const s = this.city.street(x, z, y); return s && s.q.tn && s.t < 0 ? Math.min(1, s.q.pd / 25) : 0; }
  // the place one is in or near: { name, in }
  whereName() { const X = this.at[0], Y = this.at[1]; let b = null, bd = 1e9; for (const p of this.places) { const w = p.w ??= this.toWorld(p.at), e = Math.hypot(w[0] + this.ox - X, w[1] + this.oz - Y) / ({ city: 6500, town: 2400, suburb: 1100, village: 1000, hamlet: 380 }[p.kind] || 500) + ({ hamlet: 0.4, suburb: 0.25, village: 0.15 }[p.kind] || 0); if (e < bd) { bd = e; b = p; } } return b && bd < 7 ? { name: b.name, in: bd < 1 } : null; }
  limitAt(o) { const c = o && o.cls; if (!c || o.lost || o.edge > 3) return 50; if (o.v) return o.v < 0 ? 130 : o.v; const v = o.ramp ? 60 : LIMIT[c] || 50; return this.town > 0.5 || this.built > 0.5 ? Math.min(v, c === 'motorway' ? 110 : c === 'trunk' ? 82 : 50) : v; }
  styleAt(x, z) { const k = Math.round((x + this.ox) / 400) * 100003 + Math.round((z + this.oz) / 400), C = this._sty ??= new Map(); let v = C.get(k); if (v) return v; const m = this.toMap(x, z), r = this.clim(x, z), region = r.med > 0.5 ? 'ak' : r.wet > 0.5 ? 'ka' : 'ic', cc = this.lands[0]?.[1] || ''; v = { style: styleOf(cc, m[0], m[1], this.land.at(m[0], m[1]) ?? 0, region), home: atHome(cc, m[0], m[1]) }; C.set(k, v); return v; }

  // ---------------------------------------------------------------- what is asked of the road that is not there
  pos() { return [this.at[0] - this.ox, this.at[1] - this.oz]; } heading() { return 0; } curvature() { return 0; } elev() { return SEA; } lay() { return 0; } asph() { return 0; } uni() { return false; } depth() { return 0; } lift() { return 0; } level() { return SEA; } trench() { return false; }
  half() { return 0; } side() { return [FAR, FAR]; } sec(s, o = {}) { for (const k of ['v', 'p', 'mot', 'dv', 'mh', 'vl', 'vr', 'lot', 'stone', 'l3', 'l4', 'uni', 'gap', 'mL', 'mR', 'coast', 'snowy', 'lay', 'urb', 'city', 'uW', 'fkO', 'fkSide']) o[k] = 0; o.nar = 1; o.lan = 1; o.e = o.eL = o.eR = 4.5; o.hl = o.hr = o.rL = o.rR = 5.4; o.n = 1; o.sT = o.sE = o.sR = o.kind = null; return o; }
  urb() { return this.town; } soft() { return true; } seaAt() { return this.sea1; } inTunnel() { return null; } onBridge() { return null; } village() { return 0; } villageNear() { return null; } plaza() { return 0; } lot() { return 0; } view() { return null; } stopNear() { return null; } medianOpen() { return false; } ownAt() { return null; } ownAt2() { return null; }
}
Object.setPrototypeOf(Roam.prototype, Route.prototype);      // everything else (the ground, the climate, map <-> world) is the same as on a route
export { ST };
