// Real roads, fetched when the player asks for one. Nothing here is stored in the repository.
//   shape      OSRM                      one request
//   land       AWS Terrain Tiles         height pictures around the road (Open-Meteo, sparsely, if they fail)
//   features   OpenFreeMap vector tiles  tunnels, bridges, places, woods, water (Overpass if they fail)
// Coordinates are [lon, lat]; distances in metres.
import { readTile } from './mvt.js';
import { tradeOf, tidy, roadside } from './signs.js';
import { readTag } from './limits.js';
import { TX, TY, unX, unY, STORE } from './geo.js';
export { TX, TY, unX, unY, STORE };
const OSRM = 'https://router.project-osrm.org/route/v1/driving/';
export const TERRAIN = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/';
const FREEMAP = 'https://tiles.openfreemap.org/planet';
const ELEV = 'https://api.open-meteo.com/v1/elevation';
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export class RouteError extends Error { constructor(kind, msg) { super(msg); this.kind = kind; } }
// kind: 'network' (blocked, offline or no CORS: the browser does not say which), 'timeout', 'limit', 'http', 'empty'
async function get(url, as, { timeout = 20000, ...opt } = {}) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), timeout);
  try {
    const r = await fetch(url, { ...opt, signal: c.signal });
    if (r.status === 429) throw new RouteError('limit', 'too many requests (429)');
    if (!r.ok) throw new RouteError('http', 'server answered ' + r.status);
    if (as !== 'json') return await r[as]();
    const x = await r.text();
    try { return JSON.parse(x); } catch { throw new RouteError('http', 'server sent an error page: ' + x.replace(/<(style|title)[^]*?<\/\1>|<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160)); }
  } catch (e) {
    if (e instanceof RouteError) throw e;
    if (e.name === 'AbortError') throw new RouteError('timeout', 'no answer (' + timeout / 1000 + ' s)');
    throw new RouteError('network', e.message || 'no connection');
  } finally { clearTimeout(t); }
}
export const getJson = (url, opt) => get(url, 'json', opt);
// Map tiles and routes are kept on the device, so driving a route again costs nobody anything.
const MAXN = 1200;
export async function kept(url, as, opt) {
  let c = null; try { c = await caches.open(STORE); const hit = await c.match(url); if (hit) return as === 'json' ? await hit.json() : await hit[as](); } catch { c = null; }
  const v = await get(url, as, opt);
  if (c) try { await c.put(url, new Response(as === 'json' ? JSON.stringify(v) : v.slice(0))); } catch { /* storage full or blocked: carry on without */ }
  return v;
}
export async function tidyStore() { try { const c = await caches.open(STORE), k = await c.keys(); for (const q of k.slice(0, Math.max(0, k.length - MAXN))) await c.delete(q); } catch { /* no storage here */ } }
// a few at a time, one retry each
async function pool(items, n, f, onStep) {
  let i = 0, done = 0; const work = async () => { while (i < items.length) { const it = items[i++]; try { await f(it); } catch { await wait(800); await f(it); } onStep?.(++done / items.length); } };
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, work));
}

// local flat coordinates around a point: x east, y north
export function plane(lon0, lat0) {
  const ky = 110574 + 1.1 * Math.abs(lat0), kx = 111320 * Math.cos(lat0 * Math.PI / 180);
  return { to: ([lon, lat]) => [(lon - lon0) * kx, (lat - lat0) * ky], from: ([x, y]) => [lon0 + x / kx, lat0 + y / ky] };
}
// points every `step` metres along a line
export function resample(P, step) {
  const out = [P[0].slice()]; let left = step;
  for (let i = 1; i < P.length; i++) {
    let [ax, ay] = P[i - 1]; const [bx, by] = P[i]; let L = Math.hypot(bx - ax, by - ay);
    while (L >= left && L > 0) { const f = left / L; ax += (bx - ax) * f; ay += (by - ay) * f; out.push([ax, ay]); L -= left; left = step; }
    left -= L;
  }
  return out;
}

// via: places to be passed on the way, [{ at, deg (heading) }] (keepToMain); head: which way one is facing at the start (wayto.js)
export async function fetchShape(from, to, via = [], head = null) {
  const at = (p) => p.map((v) => v.toFixed(5)).join(','), more = via.length ? `&continue_straight=true&bearings=;${via.map((v) => Math.round(v.deg) + ',30;').join('')}&radiuses=unlimited;${via.map(() => '35;').join('')}unlimited` : head === null ? '' : `&continue_straight=true&bearings=${Math.round(head) % 360},75;`;
  const d = await kept(`${OSRM}${[from, ...via.map((v) => v.at), to].map(at).join(';')}?overview=full&geometries=geojson&steps=true&annotations=speed${more}`, 'json');
  const r = d.routes && d.routes[0];
  if (!r || !r.geometry || r.geometry.coordinates.length < 2) throw new RouteError('empty', 'no road between the two places');
  // what kind of road it is, from where on: { d: metres from the start, at, mot, toll, tunnel, ramp }
  const C = r.geometry.coordinates, kx = Math.cos(C[0][1] * Math.PI / 180), cum = new Float64Array(C.length), kinds = [], lanes = [], turns = []; let i = 0, last = '';
  for (let k = 1; k < C.length; k++) cum[k] = cum[k - 1] + Math.hypot((C[k][0] - C[k - 1][0]) * Math.cos(C[k][1] * Math.PI / 180), C[k][1] - C[k - 1][1]) * 111195; void kx;
  for (const leg of r.legs || []) for (const st of leg.steps || []) { const ramp = /ramp/.test(st.maneuver?.type || ''); let first = true; for (const q of st.intersections || []) {
    let b = 1e9, bi = i; for (let k = i; k < Math.min(C.length, i + 4000); k++) { const e = Math.abs(C[k][0] - q.location[0]) + Math.abs(C[k][1] - q.location[1]); if (e < b) { b = e; bi = k; if (e < 3e-6) break; } } i = bi; if (first) { first = false; turns.push({ d: cum[i], type: st.maneuver?.type || '', mod: st.maneuver?.modifier || '', exit: st.maneuver?.exit || 0, name: st.name || '', ref: st.ref || '' }); }
    if (q.lanes && q.lanes.length) lanes.push({ d: cum[i], at: C[i], n: q.lanes.length });
    const c = q.classes || [], v = { mot: c.includes('motorway'), toll: c.includes('toll'), tunnel: c.includes('tunnel'), ramp }, key = JSON.stringify(v); if (key !== last) { last = key; kinds.push({ d: cum[i], at: C[i], ...v }); }
  } }
  const spd = (r.legs || []).flatMap((l) => l.annotation?.speed || []);      // the speed reckoned with between each two points of the line (limits.js)
  return { coords: C, dist: r.distance, dur: r.duration, kinds, lanes, turns, total: cum[C.length - 1], cum, spd };
}
// The router looks for the quickest way by the speeds it believes in, and so now and then sends one off a main road onto the side road beside it, round a
// roundabout and back again a few hundred metres on. Nobody drives like that. Where the road one was on goes on between the two places, the way is asked for once
// more, with a point on that road to be passed. side: the roads on the map, [{ cls, ramp, one, back, line }]
export async function keepToMain(from, to, shape, side) {
  let left = 5; for (let round = 0; round < 2 && left > 0; round++) {
    const V = detours(shape, side); if (!V.length) break; const had = shape.via || [], ask = async (A) => { left--; const v = [...had, ...A].sort((a, b) => a.d - b.d); try { const s = await fetchShape(from, to, v); if (s.dist > shape.dist * 1.05 + 350) return null; s.via = v; return s; } catch (e) { console.warn('main road', e); return null; } };
    const all = await ask(V); if (all) { shape = all; continue; } if (V.length === 1) break; const good = []; let best = null; for (const v of V) { if (left <= 0) break; const s = await ask([...good, v]); if (s) { good.push(v); best = s; } } if (!best) break; shape = best;
  } return shape;
}
export function detours(shape, side) {
  const RANK = { motorway: 0, trunk: 1, primary: 2, secondary: 3 }, C = 80, pl = plane(...shape.coords[Math.floor(shape.coords.length / 2)]), G = new Map(), H = new Map(), out = [], key = (x, y) => Math.floor(x / C) * 100003 + Math.floor(y / C), put = (M, k, v) => { const l = M.get(k); if (l) l.push(v); else M.set(k, [v]); };
  for (const w of side || []) { if (w.ramp || RANK[w.cls] === undefined) continue; const L = (w.back ? w.line.slice().reverse() : w.line).map(pl.to), one = w.one || w.back; for (let i = 1; i < L.length; i++) { const [ax, ay] = L[i - 1], [bx, by] = L[i], l = Math.hypot(bx - ax, by - ay); if (l < 0.3) continue; const ux = (bx - ax) / l, uy = (by - ay) / l; for (let t = 0; t < l; t += 60) { const e = { x: ax + ux * t, y: ay + uy * t, ux, uy, l: Math.min(60, l - t), one, r: RANK[w.cls] }; put(G, key(e.x + ux * e.l / 2, e.y + uy * e.l / 2), e); } } }
  const P = resample(shape.coords.map(pl.to), 10), n = P.length, k0 = shape.total / Math.max(1, (n - 1) * 10); P.forEach((p, i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; p.ux = (b[0] - a[0]) / l; p.uy = (b[1] - a[1]) / l; put(H, key(p[0], p[1]), i); });
  const near = (M, x, y, f) => { const cx = Math.floor(x / C), cy = Math.floor(y / C); for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) for (const e of M.get((cx + u) * 100003 + cy + v) || []) f(e); };
  const mine = (x, y) => { let b = 1e9, at = -1; near(H, x, y, (i) => { const d = Math.hypot(P[i][0] - x, P[i][1] - y); if (d < b) { b = d; at = i; } }); return [b, at]; };
  // the best piece of road at a point for someone heading (hx, hy): [distance, x, y, ux, uy, rank] or null
  const road = (x, y, hx, hy, far, ok = null) => { let b = 1e9, o = null; near(G, x, y, (e) => { const f = Math.max(0, Math.min(e.l, (x - e.x) * e.ux + (y - e.y) * e.uy)), px = e.x + e.ux * f, py = e.y + e.uy * f, d = Math.hypot(px - x, py - y); let dot = hx * e.ux + hy * e.uy, s = 1; if (!e.one && dot < 0) { dot = -dot; s = -1; } if (d > far || dot < 0.86 || (ok && !ok(px, py, e))) return; const c = d + 40 * (1 - dot); if (c < b) { b = c; o = [d, px, py, e.ux * s, e.uy * s, e.r]; } }); return o; };
  const T = shape.turns || [], end = (n - 1) * 10; let done = 0; for (const t of T) {
    const dF = t.d / k0; if (dF < Math.max(done, 60) || dF > end - 120 || !/fork|ramp|turn|roundabout|rotary/.test(t.type)) continue; const a = P[Math.max(0, Math.floor(dF / 10) - 3)], was = road(a[0], a[1], a.ux, a.uy, 8); if (!was || was[5] > 2) continue; let seed = null;
    for (const k of [50, 80, 120, 170]) { seed = road(a[0] + a.ux * (k + 30), a[1] + a.uy * (k + 30), a.ux, a.uy, 32, (x, y, e) => e.r === was[5] && mine(x, y)[0] > 7); if (seed) break; } if (!seed) continue;
    // along that road, back to where it left ours, and on to where it meets it again
    const walk = (dir, max, stop) => { let [, x, y, ux, uy] = seed; const L = [[x, y, ux, uy]]; for (let l = 0; l < max; l += 12) { const q = road(x + ux * dir * 12, y + uy * dir * 12, ux, uy, 11, (_, __, e) => e.r <= was[5]); if (!q) return null; [, x, y, ux, uy] = q; L.push([x, y, ux, uy]); const [d, i] = mine(x, y); if (d < 5 && i >= 0 && P[i].ux * ux + P[i].uy * uy > 0.9 && stop(i * 10)) { L.at = i * 10; return L; } } return null; };
    if (!walk(-1, 260, (d) => d < dF + 60)) continue; const F = walk(1, 4200, (d) => d > dF + 70); if (!F) continue; const dM = F.at; if (dM > end - 50 || dM - dF < 90) continue;
    let bend = 0, own = 0; for (let i = 1; i < F.length; i++) bend += Math.abs(Math.atan2(F[i - 1][2] * F[i][3] - F[i - 1][3] * F[i][2], F[i - 1][2] * F[i][2] + F[i - 1][3] * F[i][3])); for (let i = Math.floor(dF / 10); i < dM / 10; i++) own += Math.abs(Math.atan2(P[i].ux * P[i + 1].uy - P[i].uy * P[i + 1].ux, P[i].ux * P[i + 1].ux + P[i].uy * P[i + 1].uy));
    const turned = T.some((q) => q.d / k0 >= dF - 1 && q.d / k0 < dM - 15 && /ramp|roundabout|rotary|turn/.test(q.type)); if (!turned && bend > own - 0.2) continue;
    const m = F[Math.floor(F.length / 2)]; out.push({ at: pl.from([m[0], m[1]]), deg: (Math.atan2(m[2], m[3]) * 180 / Math.PI + 360) % 360, d: (dF + dM) / 2 * k0 }); done = dM;
  } return out;
}
// ---------------------------------------------------------------- map tiles (web mercator)
// the tiles within `pad` metres of a line
export function tilesAlong(coords, z, pad) {
  const pl = plane(...coords[0]), set = new Map();
  for (const p of resample(coords.map(pl.to), 400)) for (const dx of [-pad, 0, pad]) for (const dy of [-pad, 0, pad]) { const [o, a] = pl.from([p[0] + dx, p[1] + dy]), x = Math.floor(TX(o, z)), y = Math.floor(TY(a, z)); set.set(x + '/' + y, [x, y]); }
  return [...set.values()];
}
// Land heights around the road. at(lon, lat) interpolates between the picture's pixels (~30 m at zoom 12).
export async function fetchLand(coords, onStep, { z = 12, pad = 900, q = 8 } = {}) {
  const T = new Map(), N = 256; let bytes = 0;
  await pool(tilesAlong(coords, z, pad), 6, async ([x, y]) => {
    const blob = await kept(`${TERRAIN}${z}/${x}/${y}.png`, 'blob'), img = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
    const c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0); img.close?.();
    const d = g.getImageData(0, 0, N, N).data, h = new Int16Array(N * N); for (let i = 0; i < h.length; i++) h[i] = Math.max(-32000, Math.min(32000, Math.round((d[i * 4] * 256 + d[i * 4 + 1] + d[i * 4 + 2] / 256 - 32768) * q)));      // eighths of a metre
    T.set(x + '/' + y, h); bytes += blob.size;
  }, onStep);
  const px = (X, Y) => { const t = T.get(Math.floor(X / N) + '/' + Math.floor(Y / N)); return t ? t[(Y % N) * N + X % N] / q : NaN; };
  const at = (lon, lat) => {
    const X = TX(lon, z) * N - 0.5, Y = TY(lat, z) * N - 0.5, x = Math.floor(X), y = Math.floor(Y), fx = X - x, fy = Y - y; let s = 0, w = 0;
    for (const [i, j, k] of [[0, 0, (1 - fx) * (1 - fy)], [1, 0, fx * (1 - fy)], [0, 1, (1 - fx) * fy], [1, 1, fx * fy]]) { const v = px(x + i, y + j); if (v === v) { s += v * k; w += k; } }
    return w > 0.01 ? s / w : null;
  };
  return { at, tiles: T.size, bytes };
}
// what the map knows about the surroundings
const ROADS = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary']);
const LAYER = { sea: [0, 0], wood: [0, 1], town: [0, 2], farm: [1, 0], rock: [1, 1], water: [1, 2] }, CN = 256;      // which picture and colour channel holds what
export async function fetchMap(coords, onStep, { z = 12, pad = 1500, areas = true, mainOnly = false } = {}) {
  let tj; try { tj = await getJson(FREEMAP); localStorage.setItem('fd-freemap', JSON.stringify(tj.tiles)); } catch (e) { let t = null; try { t = JSON.parse(localStorage.getItem('fd-freemap')); } catch { /* none */ } if (!t) throw e; tj = { tiles: t }; }
  const tpl = tj.tiles && tj.tiles[0]; if (!tpl) throw new RouteError('empty', 'no tile address');
  const out = { tunnels: [], bridges: [], places: [], roads: [], side: [], areas: [], bytes: 0, tiles: 0, server: 'OpenFreeMap' }, seen = new Set();
  // roads within reach of the route, for the scenery of junctions: cut off where the tile ends, or neighbours would repeat them
  const sp = plane(...coords[Math.floor(coords.length / 2)]), SG = new Set(); if (mainOnly) for (const q of resample(coords.map(sp.to), 150)) for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) SG.add((Math.floor(q[0] / 300) + i) + ',' + (Math.floor(q[1] / 300) + j));
  const addSide = (p, r, E, ll) => {
    let part = []; const flush = () => { if (part.length > 1) { const line = part.map(ll); if (line.some((l) => { const w = sp.to(l); return SG.has(Math.floor(w[0] / 300) + ',' + Math.floor(w[1] / 300)); }) || part.length < 3) out.side.push({ cls: p.class, ramp: !!p.ramp, one: p.oneway === 1, br: p.brunnel === 'bridge', tun: p.brunnel === 'tunnel', line }); } part = []; };
    for (let i = 1; i < r.length; i++) { const a = r[i - 1], b = r[i]; let t0 = 0, t1 = 1; for (let k = 0; k < 2; k++) { const d = b[k] - a[k]; if (d === 0) { if (a[k] < 0 || a[k] > E) t1 = -1; continue; } const u = -a[k] / d, v = (E - a[k]) / d; t0 = Math.max(t0, Math.min(u, v)); t1 = Math.min(t1, Math.max(u, v)); }
      if (t0 >= t1) { flush(); continue; } const at = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; if (!part.length || t0 > 0) { flush(); part.push(at(t0)); } part.push(at(t1)); if (t1 < 1) flush(); } flush();
  };
  const C = new Map();
  await pool(tilesAlong(coords, z, pad), 4, async ([x, y]) => {
    const pic = [0, 1].map(() => { const c = document.createElement('canvas'); c.width = c.height = CN; const g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#000'; g.fillRect(0, 0, CN, CN); g.globalCompositeOperation = 'lighter'; return g; });
    const buf = await kept(tpl.replace('{z}', z).replace('{x}', x).replace('{y}', y), 'arrayBuffer'); out.bytes += buf.byteLength; out.tiles++;
    for (const L of readTile(buf, ['transportation', 'place', 'water', 'landcover', 'landuse'])) {
      const ll = ([a, b]) => [unX(x + a / L.extent, z), unY(y + b / L.extent, z)];
      for (const f of L.features) {
        const p = f.props;
        if (L.name === 'transportation') { if (mainOnly && ROADS.has(p.class) && f.type === 2) for (const r of f.rings) addSide(p, r, L.extent, ll); if (ROADS.has(p.class) && !p.ramp && (!mainOnly || p.class === 'motorway' || p.class === 'trunk')) for (const r of f.rings) out.roads.push({ cls: p.class, one: p.oneway === 1, line: r.map(ll) }); if (ROADS.has(p.class) && (p.brunnel === 'tunnel' || p.brunnel === 'bridge')) for (const r of f.rings) out[p.brunnel + 's'].push({ line: r.map(ll) }); }
        else if (L.name === 'place') { const n = p['name:latin'] || p.name; if (n && ['city', 'town', 'village', 'suburb', 'hamlet'].includes(p.class)) { const at = ll(f.rings[0][0]), k = n + at.map((v) => v.toFixed(2)); if (!seen.has(k)) { seen.add(k); out.places.push({ name: n, kind: p.class, at }); } } }
        else {
          const kind = L.name === 'water' ? (p.class === 'ocean' ? 'sea' : p.class === 'swimming_pool' ? null : 'water') : L.name === 'landuse' ? (['residential', 'commercial', 'industrial', 'retail', 'suburb', 'quarter', 'neighbourhood'].includes(p.class) ? 'town' : null) : { wood: 'wood', forest: 'wood', farmland: 'farm', grass: 'grass', rock: 'rock', sand: 'sand', wetland: 'water', ice: 'ice' }[p.class] || null;
          if (kind && LAYER[kind] && f.type === 3) { const [q, ch] = LAYER[kind], g = pic[q]; g.fillStyle = ['#f00', '#0f0', '#00f'][ch]; g.beginPath(); for (const r of f.rings) { r.forEach(([a, b], i) => (i ? g.lineTo(a / L.extent * CN, b / L.extent * CN) : g.moveTo(a / L.extent * CN, b / L.extent * CN))); g.closePath(); } g.fill('evenodd'); }
          if (areas && kind && f.type === 3) { const R = f.rings.map((r) => r.map(ll)); let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const [o, t] of R[0]) { a = Math.min(a, o); b = Math.min(b, t); c = Math.max(c, o); d = Math.max(d, t); } out.areas.push({ kind, rings: R, box: [a, b, c, d] }); }
        }
      }
    }
    const D = pic.map((g) => g.getImageData(0, 0, CN, CN).data), t = new Uint8Array(CN * CN * 3); for (let i = 0; i < CN * CN; i++) for (let k = 0; k < 3; k++) t[i * 3 + k] = (D[0][i * 4 + k] & 240) | (D[1][i * 4 + k] >> 4); C.set(x + '/' + y, t);
  }, onStep);
  // cover(lon, lat, o): how much of each kind (0..1) there is at a point: [sea, wood, town, farm, rock, water]
  out.cover = (lon, lat, o) => {
    const X = TX(lon, z) * CN - 0.5, Y = TY(lat, z) * CN - 0.5, x = Math.floor(X), y = Math.floor(Y), fx = X - x, fy = Y - y; o.fill(0);
    for (let q = 0; q < 4; q++) { const i = x + (q & 1), j = y + (q >> 1), w = (q & 1 ? fx : 1 - fx) * (q >> 1 ? fy : 1 - fy) / 15, t = C.get(Math.floor(i / CN) + '/' + Math.floor(j / CN)); if (!t) continue; const a = ((j % CN) * CN + i % CN) * 3; for (let k = 0; k < 3; k++) { o[k] += (t[a + k] >> 4) * w; o[k + 3] += (t[a + k] & 15) * w; } }
    return o;
  };
  // later kinds win: a town in a wood is a town
  const ORDER = ['grass', 'farm', 'rock', 'sand', 'wood', 'town', 'ice', 'water', 'sea']; out.areas.sort((a, b) => ORDER.indexOf(b.kind) - ORDER.indexOf(a.kind));
  out.kindAt = (lon, lat) => { for (const a of out.areas) { const b = a.box; if (lon < b[0] || lon > b[2] || lat < b[1] || lat > b[3]) continue; let odd = false; for (const r of a.rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > lat) !== (r[j][1] > lat) && lon < (r[j][0] - r[i][0]) * (lat - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) odd = !odd; if (odd) return a.kind; } return ''; };
  return out;
}
// where along the road (metres from the start) lines of the map lie on it: joined [from, to] pieces
export function onRoad(lines, XY, step, pl, near = 35) {
  const cell = 200, G = new Map(); XY.forEach((p, i) => { const k = Math.floor(p[0] / cell) + ',' + Math.floor(p[1] / cell); G.get(k)?.push(i) ?? G.set(k, [i]); });
  const hit = new Uint8Array(XY.length);
  for (const L of lines) { const R = resample(L.map(pl.to), 15); for (let ri = 0; ri < R.length; ri++) { const p = R[ri], pa = R[Math.max(0, ri - 1)], pb = R[Math.min(R.length - 1, ri + 1)], px = pb[0] - pa[0], py = pb[1] - pa[1], pn = Math.hypot(px, py) || 1; const cx = Math.floor(p[0] / cell), cy = Math.floor(p[1] / cell); let b = near, at = -1; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const q of G.get((cx + i) + ',' + (cy + j)) || []) { const d = Math.hypot(XY[q][0] - p[0], XY[q][1] - p[1]); if (d < b) { b = d; at = q; } } if (at >= 0) { const a = XY[Math.max(0, at - 1)], c = XY[Math.min(XY.length - 1, at + 1)], n = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1; if (Math.abs(px * (c[1] - a[1]) - py * (c[0] - a[0])) / n / pn < 0.5) hit[at] = 1; } } }      // a road that merely crosses does not count
  const out = []; let a = -1, last = -1; for (let i = 0; i < hit.length; i++) if (hit[i]) { if (a < 0) a = i; else if (i - last > 2) { out.push([a, last]); a = i; } last = i; } if (a >= 0) out.push([a, last]);
  return out.map(([p, q]) => [p * step, (q + 1) * step]).filter(([p, q]) => q - p > 25);
}

// spare source of heights for a list of [lon, lat]; every point counts against 600 a minute, so ask for few
export async function fetchHeights(pts, onStep) {
  const out = [];
  for (let i = 0; i < pts.length; i += 100) {
    const p = pts.slice(i, i + 100), url = `${ELEV}?latitude=${p.map((q) => q[1].toFixed(5)).join(',')}&longitude=${p.map((q) => q[0].toFixed(5)).join(',')}`;
    let d; try { d = await getJson(url); } catch (e) { if (e.kind !== 'limit') throw e; await wait(5000); d = await getJson(url); }
    if (!Array.isArray(d.elevation) || d.elevation.length !== p.length) throw new RouteError('empty', 'height list incomplete');
    out.push(...d.elevation); onStep?.(out.length / pts.length);
    if (i + 100 < pts.length) await wait(250);
  }
  return out;
}
// spare source: tunnels and bridges on the road, settlements and coast near it
export async function fetchOverpass(coords) {
  const pl = plane(...coords[0]), R = resample(coords.map(pl.to), 1500).map(pl.from), line = R.map(([o, a]) => a.toFixed(4) + ',' + o.toFixed(4)).join(',');
  const fine = resample(coords.map(pl.to), 400).map(pl.from).map(([o, a]) => a.toFixed(4) + ',' + o.toFixed(4)).join(',');
  const q = `[out:json][timeout:40];(way(around:25,${fine})[highway~"^(motorway|trunk|primary|secondary|tertiary)"][tunnel];way(around:25,${fine})[highway~"^(motorway|trunk|primary|secondary|tertiary)"][bridge];node(around:2500,${line})[place~"^(city|town|village|suburb)$"];way(around:1500,${line})[natural=coastline];);out tags geom;`;
  let err;
  for (const url of OVERPASS) {
    try {
      const d = await getJson(url, { timeout: 50000, method: 'POST', body: new URLSearchParams({ data: q }) }), E = d.elements || [], line2 = (e) => (e.geometry || []).map((g) => [g.lon, g.lat]);
      return {
        tunnels: E.filter((e) => e.type === 'way' && e.tags?.tunnel && e.tags.tunnel !== 'no' && e.tags.highway).map((e) => ({ name: e.tags.name || '', line: line2(e) })),
        bridges: E.filter((e) => e.type === 'way' && e.tags?.bridge && e.tags.bridge !== 'no' && e.tags.highway).map((e) => ({ name: e.tags.name || '', line: line2(e) })),
        places: E.filter((e) => e.type === 'node' && e.tags?.name).map((e) => ({ name: e.tags.name, kind: e.tags.place, at: [e.lon, e.lat] })),
        coast: E.filter((e) => e.type === 'way' && e.tags?.natural === 'coastline').map(line2),
        server: new URL(url).host,
      };
    } catch (e) { err = e; }
  }
  throw err;
}
// smoothed heights, gradients and bends, to see what the road is like
export function describe(XY, step, H, hStep) {
  const S = H.map((_, i) => { let a = 0, n = 0; for (let k = -2; k <= 2; k++) if (H[i + k] !== undefined) { const w = 3 - Math.abs(k); a += H[i + k] * w; n += w; } return a / n; });
  let up = 0, down = 0, grade = 0; for (let i = 1; i < S.length; i++) { const d = S[i] - S[i - 1]; if (d > 0) up += d; else down -= d; grade = Math.max(grade, Math.abs(d) / hStep); }
  const K = XY.map((p, i) => { const a = XY[i - 1], b = XY[i + 1]; if (!a || !b) return 0; let t = Math.atan2(b[1] - p[1], b[0] - p[0]) - Math.atan2(p[1] - a[1], p[0] - a[0]); t = Math.atan2(Math.sin(t), Math.cos(t)); return t / step; });
  const kS = K.map((_, i) => ((K[i - 1] || 0) + K[i] * 2 + (K[i + 1] || 0)) / 4); let bends = 0, on = false, tight = 0;
  for (const k of kS) { const a = Math.abs(k); tight = Math.max(tight, a); if (a > 1 / 150 && !on) { on = true; bends++; } else if (a < 1 / 300) on = false; }
  return { smooth: S, curv: kS, up, down, grade, bends, tight: tight ? 1 / tight : Infinity };
}
// ---------------------------------------------------------------- places by name
// [{ name, where, at: [lon, lat] }], the biggest first
export async function findPlace(q) {
  q = q.trim(); if (q.length < 2) return [];
  // names in English, and what the player's own language calls a place (Selanik finds Thessaloniki)
  const own = (navigator.language || 'en').slice(0, 2).toLowerCase(), langs = [...new Set(['en', own, ...(/[ğışĞİŞ]/.test(q) ? ['tr'] : [])])];
  const home = langs.includes('tr') && own !== 'tr' ? 'TR' : (navigator.language || '').slice(3, 5).toUpperCase() || { tr: 'TR', it: 'IT', fr: 'FR', de: 'DE', es: 'ES', pt: 'PT', pl: 'PL', el: 'GR' }[own];
  try {
    const A = await Promise.allSettled(langs.map((l) => getJson(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=${q.length < 6 ? 60 : 20}&language=${l}&format=json`, { timeout: 9000 })));
    if (A.every((a) => a.status === 'rejected')) throw A[0].reason;
    const M = new Map(), fold = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i').toLowerCase(), f = fold(q.split(',')[0].trim());
    A.forEach((a, k) => (a.value?.results || []).forEach((r, i) => { const o = M.get(r.id) || { r, at: i + k * 0.1, hit: 0 }; if (fold(r.name) === f) o.hit = Math.max(o.hit, Math.log10(10 + (r.population || 0)) + (r.name.toLowerCase() === q.toLowerCase() ? 0.5 : 0) + (r.country_code === home ? 1.5 : 0)); o.at = Math.min(o.at, i + k * 0.1); M.set(r.id, o); }));
    const R = [...M.values()].sort((a, b) => (b.hit - a.hit) || (a.at - b.at)).slice(0, 8);
    if (R.length) return R.map(({ r }) => ({ name: r.name, where: [r.admin2 !== r.name && r.admin2, r.admin1 !== r.name && r.admin1, r.country].filter(Boolean).join(', '), cc: r.country_code, at: [r.longitude, r.latitude] }));
  } catch (e) { if (e.kind !== 'network' && e.kind !== 'http' && e.kind !== 'timeout' && e.kind !== 'limit') throw e; }
  const d = await getJson(`https://photon.komoot.io/api/?limit=8&lang=en&q=${encodeURIComponent(q)}`, { timeout: 9000 });
  return (d.features || []).map((f) => ({ name: f.properties.name, where: [f.properties.county, f.properties.state, f.properties.country].filter(Boolean).join(', '), cc: f.properties.countrycode, at: f.geometry.coordinates })).filter((r) => r.name);
}
// ---------------------------------------------------------------- places to stop at
// [{ kind: 'toll' | 'gantry' | 'rest' | 'fuel', name, at }] near the road. Overpass knows them all in one small answer; when it
// is busy, the detailed map tiles along the road tell where the toll booths and filling stations are.
function roughLine(coords) {
  const pl = plane(...coords[Math.floor(coords.length / 2)]), P = coords.map(pl.to), keep = [P[0]];
  for (let a = 0; a < P.length - 1;) { let b = a + 1; for (let k = a + 2; k < Math.min(P.length, a + 160); k++) { const dx = P[k][0] - P[a][0], dy = P[k][1] - P[a][1], L = Math.hypot(dx, dy) || 1; let e = 0; for (let j = a + 1; j < k; j++) e = Math.max(e, Math.abs((P[j][0] - P[a][0]) * dy - (P[j][1] - P[a][1]) * dx) / L); if (e > 70 || L > 9000) break; b = k; } keep.push(P[b]); a = b; }
  return keep.map(pl.from).map(([o, a]) => a.toFixed(4) + ',' + o.toFixed(4)).join(',');
}
const slotOf = (kind, q) => { let key = 0; for (let i = 0; i < q.length; i++) key = (key * 31 + q.charCodeAt(i)) >>> 0; return 'https://freedrive.invalid/' + kind + '/' + key.toString(36); };
export async function fetchStops(coords, onStep) {
  const line = roughLine(coords), out = [];
  const q = `[out:json][timeout:25];(nwr(around:330,${line})[amenity=fuel];nwr(around:380,${line})[highway~"^(services|rest_area)$"];node(around:130,${line})[barrier=toll_booth];node(around:130,${line})[highway=toll_gantry];);out tags center;`;
  const slot = slotOf('stops2', q);
  try { const c = await caches.open(STORE), h = await c.match(slot); if (h) return await h.json(); } catch { /* no storage */ }
  const save = async (v) => { try { await (await caches.open(STORE)).put(slot, new Response(JSON.stringify(v))); } catch { /* no storage */ } return v; };
  for (const url of OVERPASS) {
    try {
      const d = await getJson(url, { timeout: 16000, method: 'POST', body: new URLSearchParams({ data: q }) }); if (!Array.isArray(d.elements) || (d.remark && !d.elements.length)) continue;
      for (const e of d.elements) { const t = e.tags || {}, at = [e.lon ?? e.center?.lon, e.lat ?? e.center?.lat]; if (at[0] === undefined) continue; out.push({ kind: t.barrier === 'toll_booth' ? 'toll' : t.highway === 'toll_gantry' ? 'gantry' : t.amenity === 'fuel' ? 'fuel' : 'rest', name: t.name || t.brand || t.operator || '', at }); }
      return save(out);
    } catch { /* the next one */ }
  }
  const tpl = JSON.parse(localStorage.getItem('fd-freemap') || 'null')?.[0]; if (!tpl) throw new RouteError('network', 'no data on stops');
  await pool(tilesAlong(coords, 14, 160), 6, async ([x, y]) => {
    const buf = await get(tpl.replace('{z}', 14).replace('{x}', x).replace('{y}', y), 'arrayBuffer');
    for (const L of readTile(buf, ['poi'])) for (const f of L.features) { const p = f.props, k = p.subclass === 'toll_booth' || p.class === 'toll_booth' ? 'toll' : p.class === 'fuel' || p.subclass === 'fuel' ? 'fuel' : null, g = f.rings[0]?.[0]; if (k && g) out.push({ kind: k, name: p['name:latin'] || p.name || '', at: [unX(x + g[0] / L.extent, 14), unY(y + g[1] / L.extent, 14)] }); }
  }, onStep);
  return save(out);
}
// ---------------------------------------------------------------- towns in full: every street, its name, every building
// The detailed tiles, only where the map shows a town within reach of the road. Returns { tiles, lines, names, buildings, pois } or null.
// sights that get a shape of their own (landmarks.js): by the kind the map gives them, a clock tower by its name
export const sightOf = (p, n) => (/saat kules/i.test(n) ? 'saat' : p.class === 'castle' && (p.subclass === 'castle' || /kale|hisar/i.test(n)) && !/saray|köşk|mahfil|cami|kilise|konak/i.test(n) ? 'kale' : p.class === 'museum' ? 'muze' : p.class === 'railway' && p.subclass === 'station' ? 'gar' : null);
const STREETS = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor', 'service']), CITYMAX = 40;
export async function fetchCity(coords, map, onStep) {
  const z = 14, tpl = JSON.parse(localStorage.getItem('fd-freemap') || 'null')?.[0]; if (!tpl || !map?.cover) return null;
  const o = new Float32Array(6), end = coords[coords.length - 1], ends = [coords[0], end].map((c) => [TX(c[0], z), TY(c[1], z)]), W = [], near = new Map(tilesAlong(coords, z, 650).map((t) => [t.join('/'), t]));
  for (const t of tilesAlong([end, end], z, 1100)) near.set(t.join('/'), t);
  for (const [x, y] of near.values()) {
    let n = 0; for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) if (map.cover(unX(x + (i + 0.5) / 8, z), unY(y + (j + 0.5) / 8, z), o)[2] > 0.4) n++;
    const d = Math.min(...ends.map((e) => Math.hypot(x + 0.5 - e[0], y + 0.5 - e[1]))); if (n > 2 || d < 0.75 || Math.hypot(x + 0.5 - ends[1][0], y + 0.5 - ends[1][1]) < 1.2) W.push([x, y, d < 1.3 ? 1e3 - d : n]);
  }
  if (!W.length) return null; W.sort((a, b) => b[2] - a[2]);
  const out = { z, tiles: new Set(), lines: [], names: [], buildings: [], pois: [], biz: [], fuel: [], sights: [], ground: new Map(), bytes: 0, cut: Math.max(0, W.length - CITYMAX) };
  await pool(W.slice(0, CITYMAX), 5, ([x, y]) => cityTile(out, x, y), onStep);
  return out.tiles.size ? out : null;
}
async function cityTile(out, x, y) {
    const z = out.z, tpl = JSON.parse(localStorage.getItem('fd-freemap') || 'null')?.[0]; let buf; try { buf = await kept(tpl.replace('{z}', z).replace('{x}', x).replace('{y}', y), 'arrayBuffer'); } catch (e) { console.warn('sokak karosu', e); return; }
    out.bytes += buf.byteLength; await wait(0); const n0 = out.lines.length;
    const GN = 128, gc = document.createElement('canvas'); gc.width = gc.height = GN; const gg = gc.getContext('2d', { willReadFrequently: true }); gg.fillStyle = '#000'; gg.fillRect(0, 0, GN, GN); gg.globalCompositeOperation = 'lighter';
    for (const L of readTile(buf, ['transportation', 'transportation_name', 'building', 'poi', 'park', 'landcover', 'landuse'])) {
      const E = L.extent, ll = ([a, b]) => [unX(x + a / E, z), unY(y + b / E, z)];
      for (const f of L.features) {
        const p = f.props;
        if (L.name === 'transportation') { if (f.type === 2 && STREETS.has(p.class) && !(p.class === 'service' && p.service) && p.access !== false) for (const r of f.rings) for (const part of clipLine(r, E)) out.lines.push({ cls: p.class, ramp: !!p.ramp, one: p.oneway === 1, back: p.oneway === -1, br: p.brunnel === 'bridge', tun: p.brunnel === 'tunnel', city: true, line: part.map(ll) }); }
        else if (L.name === 'transportation_name') { const n = p['name:latin'] || p.name; if (n && f.type === 2) for (const r of f.rings) out.names.push({ name: n, line: r.map(ll) }); }
        else if (L.name === 'park' || L.name === 'landcover' || L.name === 'landuse') {      // what the ground between the houses is: red lawns, parks and woods; green schools, hospitals and the like; blue works, half blue shops and offices
          const c = L.name === 'park' || (L.name === 'landcover' && ['grass', 'wood', 'forest'].includes(p.class)) || p.class === 'cemetery' || p.class === 'playground' || p.class === 'pitch' ? '#f00' : ['school', 'university', 'college', 'hospital', 'kindergarten', 'stadium'].includes(p.class) ? '#0f0' : p.class === 'industrial' ? '#00f' : p.class === 'commercial' || p.class === 'retail' ? '#000080' : null; if (!c || f.type !== 3) continue;
          gg.fillStyle = c; gg.beginPath(); for (const r of f.rings) { r.forEach(([a, b], i) => (i ? gg.lineTo(a / E * GN, b / E * GN) : gg.moveTo(a / E * GN, b / E * GN))); gg.closePath(); } gg.fill('evenodd');
        }
        else if (L.name === 'poi') { const g = f.rings[0]?.[0], kd = p.class === 'fuel' || p.subclass === 'fuel' ? 'fuel' : p.class === 'place_of_worship' ? (/muslim|mosque/.test(p.subclass) ? 'cami' : /christian|church/.test(p.subclass) ? 'kilise' : /buddh|shinto|hindu|jew|sikh|tao/.test(p.subclass) ? null : 'ibadet') : p.class === 'school' || p.class === 'college' ? 'okul' : p.class === 'hospital' ? 'hastane' : p.subclass === 'mall' || p.subclass === 'department_store' ? 'avm' : p.subclass === 'supermarket' ? 'market' : p.class === 'shop' || p.class === 'clothing_store' ? 'dukkan' : null; if (g && kd && g[0] >= 0 && g[0] < E && g[1] >= 0 && g[1] < E) (kd === 'fuel' ? out.fuel : out.pois).push({ kind: kd, name: p['name:latin'] || p.name || '', at: ll(g) });
          const sn = p['name:latin'] || p.name || '', sk = sightOf(p, sn); if (sk && g && g[0] >= 0 && g[0] < E && g[1] >= 0 && g[1] < E) out.sights.push({ kind: sk, name: sn, at: ll(g) });
          const c = tradeOf(p.class, p.subclass), nm = c && tidy(p['name:latin'] || p.name); if (nm && nm.length > 1 && g && g[0] >= 0 && g[0] < E && g[1] >= 0 && g[1] < E) out.biz.push({ c, name: nm, at: ll(g), rank: p.rank || 99 }); }
        else if (f.type === 3 && !p.hide_3d) {
          const A = (r) => { let s = 0; for (let i = 0; i < r.length - 1; i++) s += r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1]; return s / 2; }; let sg = 0;
          for (const r of f.rings) { const a = A(r); if (!sg) sg = Math.sign(a); if (Math.sign(a) !== sg || r.length < 4) continue; let cx = 0, cy = 0; for (let i = 0; i < r.length - 1; i++) { cx += r[i][0]; cy += r[i][1]; } cx /= r.length - 1; cy /= r.length - 1; if (cx < 0 || cx >= E || cy < 0 || cy >= E) continue; out.buildings.push({ h: p.render_height ?? 5, y0: p.render_min_height || 0, ring: r.slice(0, -1).map(ll) }); }      // each building belongs to the tile its middle lies in
        }
      }
    }
    if (out.lines.length > n0) { const D = gg.getImageData(0, 0, GN, GN).data, t = new Uint8Array(GN * GN * 3); for (let i = 0; i < GN * GN; i++) for (let k = 0; k < 3; k++) t[i * 3 + k] = D[i * 4 + k]; out.ground.set(x + '/' + y, t); }
    if (out.lines.length > n0) out.tiles.add(x + '/' + y);      // a tile without a single road is no better than none
}
// ---------------------------------------------------------------- businesses along the open road
// Between the towns only the rough map is loaded. The detailed tiles under the road are looked through there for restaurants, hotels and
// shops standing right on it; a tile that has some is taken in full: with it come their names, their buildings and the lanes that lead
// to them. Returns the city data, larger.
const ROADTILES = 28, LOOK = 180;
export async function fetchRoadside(coords, city, onStep) {
  const z = 14, tpl = JSON.parse(localStorage.getItem('fd-freemap') || 'null')?.[0]; if (!tpl) return city; let W = tilesAlong(coords, z, 70).filter(([x, y]) => !city?.tiles.has(x + '/' + y)); if (!W.length) return city;
  if (W.length > LOOK) { const f = W.length / LOOK; W = Array.from({ length: LOOK }, (_, i) => W[Math.floor(i * f)]); }
  // the road as points 25 m apart, by tile, in tiles
  const at = new Map(), m = 40075016.7 * Math.cos(coords[0][1] * Math.PI / 180) / 2 ** z; for (let i = 1; i < coords.length; i++) { const ax = TX(coords[i - 1][0], z), ay = TY(coords[i - 1][1], z), bx = TX(coords[i][0], z), by = TY(coords[i][1], z), n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) * m / 25)); for (let k = 0; k < n; k++) { const x = ax + (bx - ax) * k / n, y = ay + (by - ay) * k / n; for (const q of new Set([-0.05, 0.05].flatMap((u) => [-0.05, 0.05].map((v) => Math.floor(x + u) + '/' + Math.floor(y + v))))) { const l = at.get(q); if (l) l.push([x, y]); else at.set(q, [[x, y]]); } } }
  const found = [], far = 85 / m; let stop = false; const over = setTimeout(() => { stop = true; }, 14000);
  await pool(W, 7, async ([x, y]) => {
    const P = at.get(x + '/' + y); if (!P || stop) return; let buf; try { buf = await kept(tpl.replace('{z}', z).replace('{x}', x).replace('{y}', y), 'arrayBuffer', { timeout: 8000 }); } catch { return; } let n = 0;
    for (const L of readTile(buf, ['poi'])) for (const f of L.features) { const p = f.props, c = tradeOf(p.class, p.subclass), g = f.rings[0]?.[0]; if (!c || !roadside(c) || !g || !(p['name:latin'] || p.name)) continue; const u = x + g[0] / L.extent, v = y + g[1] / L.extent; if (u < x || v < y || u >= x + 1 || v >= y + 1) continue; if (P.some((q) => Math.hypot(q[0] - u, q[1] - v) < far)) n++; }
    if (n) found.push([x, y, n]);
  }, onStep); clearTimeout(over);
  if (!found.length) return city; found.sort((a, b) => b[2] - a[2]);
  const out = city || { z, tiles: new Set(), lines: [], names: [], buildings: [], pois: [], biz: [], fuel: [], sights: [], ground: new Map(), bytes: 0, cut: 0 };
  await pool(found.slice(0, ROADTILES), 5, ([x, y]) => cityTile(out, x, y)); return out.tiles.size ? out : null;
}
// ---------------------------------------------------------------- how high the houses are, seen from space
// The Copernicus surface model (radar satellites, 2011-2014, 30 m) lies on the roofs, not on the ground. It is too coarse to measure one house,
// but good enough to tell a quarter of towers from one of villas, once it is held against the outlines of the houses (city.js, _seen).
// Returns (X, Y) => metres above the sea at a pixel of the grid with 128 to a detailed tile, NaN where nothing is known; or null.
const SURFACE = 'https://tiles.mapterhorn.com/';
export async function fetchSurface(city, onStep) {
  const N = 512, T = new Map(), W = new Set(); for (const k of city.tiles) { const [x, y] = k.split('/').map(Number); W.add((x >> 2) + '/' + (y >> 2)); }
  await pool([...W].slice(0, 12), 4, async (k) => {
    try {
      const img = await createImageBitmap(await kept(`${SURFACE}12/${k}.webp`, 'blob', { timeout: 12000 }), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }), c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, N, N); img.close?.();
      const d = g.getImageData(0, 0, N, N).data, h = new Float32Array(N * N); for (let i = 0; i < h.length; i++) h[i] = d[i * 4] * 256 + d[i * 4 + 1] + d[i * 4 + 2] / 256 - 32768; T.set(k, h);
    } catch (e) { console.warn('surface', e); }
  }, onStep);
  return T.size ? (X, Y) => { const i = Math.floor(X / N), j = Math.floor(Y / N), t = T.get(i + '/' + j); return t ? t[(Y - j * N) * N + X - i * N] : NaN; } : null;
}
// the parts of a line inside its own tile (neighbours repeat what sticks out)
export function clipLine(r, E) {
  const out = []; let part = []; const flush = () => { if (part.length > 1) out.push(part); part = []; };
  for (let i = 1; i < r.length; i++) {
    const a = r[i - 1], b = r[i]; let t0 = 0, t1 = 1; for (let k = 0; k < 2; k++) { const d = b[k] - a[k]; if (d === 0) { if (a[k] < 0 || a[k] > E) t1 = -1; continue; } const u = -a[k] / d, v = (E - a[k]) / d; t0 = Math.max(t0, Math.min(u, v)); t1 = Math.min(t1, Math.max(u, v)); }
    if (t0 >= t1) { flush(); continue; } const at = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; if (!part.length || t0 > 0) { flush(); part.push(at(t0)); } part.push(at(t1)); if (t1 < 1) flush();
  } flush(); return out;
}
// what the coarse tiles know of the side roads, less the parts the detailed tiles cover
export function outsideCity(side, city) {
  const z = city.z, out = [], inC = (p) => city.tiles.has(Math.floor(TX(p[0], z)) + '/' + Math.floor(TY(p[1], z)));
  for (const s of side) {
    let part = []; const flush = () => { if (part.length > 1) out.push({ ...s, line: part }); part = []; };
    for (let i = 1; i < s.line.length; i++) { const a = s.line[i - 1], b = s.line[i], n = Math.max(1, Math.ceil(Math.hypot(a[0] - b[0], a[1] - b[1]) / 0.0004)); for (let k = i > 1 ? 1 : 0; k <= n; k++) { const p = [a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]; if (inC(p)) flush(); else part.push(p); } }
    flush();
  } return out;
}

// address of the map tiles, asked for once
export async function tileAddress() {
  try { const t = JSON.parse(localStorage.getItem('fd-freemap') || 'null')?.[0]; if (t) { getJson(FREEMAP).then((j) => j.tiles && localStorage.setItem('fd-freemap', JSON.stringify(j.tiles))).catch(() => {}); return t; } } catch { /* storage blocked */ }
  const j = await getJson(FREEMAP); try { localStorage.setItem('fd-freemap', JSON.stringify(j.tiles)); } catch { /* storage blocked */ } return j.tiles[0];
}
export const mapTile = async (tpl, z, x, y, layers) => readTile(await kept(tpl.replace('{z}', z).replace('{x}', x).replace('{y}', y), 'arrayBuffer'), layers);

// ---------------------------------------------------------------- how many lanes
// The tiles say what class a road is and which way it runs, not how wide it is. OpenStreetMap itself does, for most main roads:
// [{ n, one, back, line }] for the main roads along the way that have their lanes counted. Nice to have: it gets one short chance, then the class decides.
export async function fetchLanes(coords) {
  const q = `[out:json][timeout:20];way(around:90,${roughLine(coords)})[highway~"^(motorway|trunk|primary|secondary|tertiary)(_link)?$"](if:is_tag("lanes")||is_tag("maxspeed"));out tags geom qt;`, slot = slotOf('lanes2', q);
  try { const c = await caches.open(STORE), h = await c.match(slot); if (h) return await h.json(); } catch { /* no storage */ }
  let ask = q; for (const url of OVERPASS) {
    try {
      const d = await getJson(url, { timeout: 15000, method: 'POST', body: new URLSearchParams({ data: ask }) }); if (!Array.isArray(d.elements) || (d.remark && !d.elements.length)) continue;
      const out = []; for (const e of d.elements) { const t = e.tags || {}, n = parseInt(t.lanes, 10); const ok = n > 0 && n < 13, vf = readTag(t['maxspeed:forward'] || t.maxspeed), vb = readTag(t['maxspeed:backward'] || t.maxspeed); if (!(ok || vf || vb) || !e.geometry || e.geometry.length < 2) continue; const one = t.oneway === 'yes' || t.oneway === '1' || t.oneway === '-1' || t.highway === 'motorway' || t.junction === 'roundabout', f = parseInt(t['lanes:forward'], 10), b = parseInt(t['lanes:backward'], 10); out.push({ cls: String(t.highway).replace('_link', ''), ramp: /_link$/.test(t.highway), n: !ok ? 0 : one ? n : Math.max(1, f || Math.floor((n + 1) / 2)), m: !ok ? 0 : one ? n : Math.max(1, b || Math.floor((n + 1) / 2)), v: vf === Infinity ? -1 : vf || 0, w: vb === Infinity ? -1 : vb || 0, one, back: t.oneway === '-1', line: e.geometry.map((p) => [+p.lon.toFixed(6), +p.lat.toFixed(6)]) }); }
      try { await (await caches.open(STORE)).put(slot, new Response(JSON.stringify(out))); } catch { /* no storage */ } return out;
    } catch (e) { if (/ 400$/.test(e.message)) ask = q.replace(/\(if:.*?\)\);out/, '[lanes];out'); /* the next one; a server that does not know the question is asked the older, plainer one */ }
  }
  return null;
}
