// Open data beyond the map tiles, read by the phone itself, piece by piece, out of the big files their publishers keep on the net:
//   Overture Maps          buildings that nobody has drawn into OpenStreetMap yet but satellites have seen, what kind a building is;
//                          traffic lights, crossings, city walls
//   GlobalBuildingAtlas    how high each building is, estimated from satellite pictures (TU Munich, CC BY-NC: for a free game)
// All of it is a bonus. Whatever does not arrive in time is left out, and the town is made from the map tiles alone, as before.
import { readTile } from './mvt.js';
import { TX, TY, unX, unY, STORE } from './geo.js';
import { readTag } from './limits.js';

const CATALOG = 'https://stac.overturemaps.org/catalog.json', ARCHIVE = (rel, theme) => `https://overturemaps-extras-us-west-2.s3.us-west-2.amazonaws.com/tiles/${rel}/${theme}.pmtiles`;
const HEIGHTS = 'https://data.source.coop/tge-labs/globalbuildingatlas-lod1/', OWN = 'https://freedrive.invalid/open1/', Z = 14, MAXGROUPS = 14;
export const open = { bytes: 0 };

// ---- small pieces of big files
async function range(url, a, b, timeout = 15000) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), timeout);
  try { const r = await fetch(url, { headers: { Range: `bytes=${a}-${b - 1}` }, cache: 'no-store', signal: c.signal }); if (r.status !== 206) { c.abort(); throw new Error('HTTP ' + r.status); } const x = await r.arrayBuffer(); open.bytes += x.byteLength; return new Uint8Array(x); } finally { clearTimeout(t); }
}
const gunzip = async (b) => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
// what was worked out of them is kept on the device
export async function kept(key, make) {
  let c = null; try { c = await caches.open(STORE); const h = await c.match(OWN + key); if (h) return await h.json(); } catch { c = null; }
  const v = await make(); if (c) try { await c.put(OWN + key, new Response(JSON.stringify(v))); } catch { /* storage full or blocked */ } return v;
}
async function pool(L, n, f) { let i = 0; await Promise.all(Array.from({ length: Math.min(n, L.length) }, async () => { while (i < L.length) await f(L[i++]); })); }

// ---- an archive of map tiles in one file (PMTiles 3): a directory, directories below it, the tiles
function directory(b) {
  let p = 0; const num = () => { let r = 0, m = 1, x; do { x = b[p++]; r += (x & 127) * m; m *= 128; } while (x > 127); return r; }, n = num(), id = new Float64Array(n), run = new Float64Array(n), len = new Float64Array(n), off = new Float64Array(n);
  for (let i = 0, l = 0; i < n; i++) id[i] = l += num(); for (let i = 0; i < n; i++) run[i] = num(); for (let i = 0; i < n; i++) len[i] = num(); for (let i = 0; i < n; i++) { const o = num(); off[i] = o === 0 && i ? off[i - 1] + len[i - 1] : o - 1; } return { n, id, run, len, off };
}
// tiles are numbered along Hilbert's curve
function tileId(z, x, y) { let a = 0, d = 0; for (let t = 0; t < z; t++) a += 4 ** t; for (let s = 2 ** (z - 1); s >= 1; s /= 2) { const rx = (x & s) > 0 ? 1 : 0, ry = (y & s) > 0 ? 1 : 0; d += s * s * ((3 * rx) ^ ry); if (!ry) { if (rx) { x = s - 1 - x; y = s - 1 - y; } [x, y] = [y, x]; } } return a + d; }
let release = null; const ARCH = new Map();
async function latest(fresh) {
  if (!fresh) try { const o = JSON.parse(localStorage.getItem('fd-open')); if (o && Date.now() - o.t < 6048e5) return o.rel; } catch { /* storage blocked */ }
  const c = new AbortController(), t = setTimeout(() => c.abort(), 9000); let rel; try { rel = (await (await fetch(CATALOG, { signal: c.signal })).json()).latest; } finally { clearTimeout(t); } if (!/^[\w.-]+$/.test(rel || '')) throw new Error('no release');
  try { localStorage.setItem('fd-open', JSON.stringify({ rel, t: Date.now() })); } catch { /* storage blocked */ } return rel;
}
function archive(theme) {
  if (!ARCH.has(theme)) { const p = (async () => {
    const head = async (rel) => { const url = ARCHIVE(rel, theme); return [url, await range(url, 0, 16384)]; }; let r; try { r = await head(await (release ??= latest())); } catch { release = latest(true); r = await head(await release); }      // an old edition is taken away one day
    const [url, h] = r, d = new DataView(h.buffer), at = (o) => Number(d.getBigUint64(o, true)); if (String.fromCharCode(...h.subarray(0, 7)) !== 'PMTiles' || h[7] !== 3) throw new Error('archive format'); const o = at(8), n = at(16), unzip = (b) => (h[97] === 2 ? gunzip(b) : b), root = directory(await unzip(o + n <= h.length ? h.subarray(o, o + n) : await range(url, o, o + n)));
    return { url, root, leaves: at(40), data: at(56), unzip, zipped: h[98] === 2, L: new Map() };
  })(); ARCH.set(theme, p); p.catch(() => setTimeout(() => ARCH.delete(theme), 3e4)); } return ARCH.get(theme);
}
export async function tile(theme, z, x, y) {
  const A = await archive(theme), id = tileId(z, x, y); let D = A.root;
  for (let k = 0; k < 4; k++) {
    let lo = 0, hi = D.n - 1, f = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (D.id[m] <= id) { f = m; lo = m + 1; } else hi = m - 1; } if (f < 0) return null; const o = D.off[f], n = D.len[f];
    if (!D.run[f]) { if (!A.L.has(o)) A.L.set(o, range(A.url, A.leaves + o, A.leaves + o + n).then(A.unzip).then(directory)); D = await A.L.get(o); continue; }
    if (id - D.id[f] >= D.run[f]) return null; const b = await range(A.url, A.data + o, A.data + o + n); return A.zipped || (b[0] === 31 && b[1] === 139) ? gunzip(b) : b;
  } return null;
}

// ---- buildings of one tile: [seen by a satellite only?, class, name, metres, storeys, [x, y, x, y, ...]] in 4096ths of the tile
const mean = (r) => { let x = 0, y = 0; for (let i = 0; i < r.length; i += 2) { x += r[i]; y += r[i + 1]; } return [x * 2 / r.length, y * 2 / r.length]; };
const buildings = (x, y) => kept(`b/${x}/${y}`, async () => {
  const b = await tile('buildings', Z, x, y), out = []; if (!b) return out;
  for (const L of readTile(b, ['building'])) { const k = 4096 / L.extent; for (const f of L.features) { const p = f.props; if (f.type !== 3 || p.is_underground === true || p.is_underground === 'true') continue; const osm = /OpenStreetMap/.test(p['@geometry_source'] || '') ? 0 : 1, r = f.rings[0]; if (!r || r.length < 4) continue; const q = []; for (let i = 0; i < r.length - 1; i++) q.push(Math.round(r[i][0] * k), Math.round(r[i][1] * k)); const m = mean(q); if (m[0] < 0 || m[1] < 0 || m[0] >= 4096 || m[1] >= 4096) continue; const c = p.class || p.subtype || '', n = p['@name'] || ''; if (!osm && !c && !n && !p.height && !p.num_floors) continue; out.push([osm, c, n, +(+p.height || 0).toFixed(1), +p.num_floors || 0, q]); } } return out;
});
// ---- lights, crossings and walls of one (larger) tile, in degrees
const tags = (p) => { try { return typeof p.source_tags === 'string' ? JSON.parse(p.source_tags) : p.source_tags || {}; } catch { return {}; } };
const details = (x, y) => kept(`d/${x}/${y}`, async () => {
  const b = await tile('base', 13, x, y), o = { light: [], cross: [], wall: [] }; if (!b) return o;
  for (const L of readTile(b, ['infrastructure'])) { const E = L.extent, ll = ([a, c]) => [+unX(x + a / E, 13).toFixed(6), +unY(y + c / E, 13).toFixed(6)], inn = ([a, c]) => a >= 0 && c >= 0 && a < E && c < E; for (const f of L.features) {
    const p = f.props, c = p.class; if (f.type === 1 && (c === 'traffic_signals' || c === 'crossing' || c === 'pedestrian_crossing')) { const q = f.rings[0]?.[0]; if (!q || !inn(q)) continue; const t = tags(p), at = ll(q); if (c === 'traffic_signals') o.light.push([...at, t['traffic_signals:direction'] === 'backward' ? -1 : t['traffic_signals:direction'] === 'forward' ? 1 : 0]); else if (t.crossing !== 'unmarked' && t['crossing:markings'] !== 'no' && t.crossing !== 'no') o.cross.push([...at, t.crossing === 'traffic_signals' || t['crossing:signals'] === 'yes' ? 1 : 0]); }
    else if (c === 'city_wall' && f.type > 1) { const h = parseFloat(tags(p).height) || 0; for (const r of f.rings) o.wall.push([h, r.map(ll)]); }
  } } return o;
});

// ---- how high: one big table per five degrees, sorted by place, in groups of 15 000 buildings
const deg = (v, a, b, n) => (v < 0 ? b : a) + String(Math.abs(v)).padStart(n, '0'), BOX = ['bbox.xmin', 'bbox.ymin', 'bbox.xmax', 'bbox.ymax'], FILES = new Map();
function table(lo, la) {
  const name = `${deg(lo, 'e', 'w', 3)}_${deg(la + 5, 'n', 's', 2)}_${deg(lo + 5, 'e', 'w', 3)}_${deg(la, 'n', 's', 2)}.parquet`; if (!FILES.has(name)) { const p = (async () => {
    const P = await import('./parquet.js'), url = HEIGHTS + name, c = new AbortController(), t = setTimeout(() => c.abort(), 9000); let n; try { n = +(await fetch(url, { method: 'HEAD', signal: c.signal })).headers.get('content-length'); } finally { clearTimeout(t); } if (!(n > 1000)) throw new Error('dosya boyu');
    let e = await range(url, Math.max(0, n - 7e5), n), need = new DataView(e.buffer).getUint32(e.length - 8, true) + 8; if (need > e.length) e = await range(url, n - need, n); const md = P.parquetMetadata(e.buffer); let row = 0;
    const G = md.row_groups.map((g) => { const C = new Map(g.columns.map((q) => [q.meta_data.path_in_schema.join('.'), q.meta_data])), s = (k) => C.get(k).statistics || {}, lo2 = (k) => s(k).min_value ?? s(k).min ?? -999, hi2 = (k) => s(k).max_value ?? s(k).max ?? 999, a = row; row += Number(g.num_rows); let from = 1e15, to = 0; for (const k of ['height', ...BOX]) { const m = C.get(k), o = Math.min(Number(m.data_page_offset), Number(m.dictionary_page_offset ?? 1e15) || 1e15); from = Math.min(from, o); to = Math.max(to, o + Number(m.total_compressed_size)); } return { a, b: row, from, to, box: [lo2(BOX[0]), lo2(BOX[1]), hi2(BOX[2]), hi2(BOX[3])] }; }); return { P, url, n, md, G };
  })(); FILES.set(name, p); p.catch(() => setTimeout(() => FILES.delete(name), 3e4)); } return FILES.get(name);
}
async function rows(T, g) {
  const b = await range(T.url, g.from, g.to), file = { byteLength: T.n, slice: (a, e = T.n) => (a >= g.from && e <= g.to ? b.buffer.slice(a - g.from, e - g.from) : range(T.url, a, e).then((x) => x.buffer)) }; let R = [];
  await T.P.parquetRead({ file, metadata: T.md, columns: ['height', 'bbox'], rowStart: g.a, rowEnd: g.b, rowFormat: 'object', compressors: { ZSTD: (x) => T.P.decompress(x) }, onComplete: (r) => { R = r; } }); return R;
}
// heights for the tiles [[x, y], ...]: puts [west, north, east, south, metres] lists (in 4096ths of a tile) into H
async function heights(W, H, live, onStep) {
  const miss = []; let c = null; try { c = await caches.open(STORE); } catch { /* no storage */ }
  await pool(W, 6, async ([x, y]) => { let v = null; if (c) try { v = await (await c.match(OWN + `h/${x}/${y}`))?.json(); } catch { /* read again */ } if (v) H.set(x + '/' + y, v); else miss.push([x, y]); }); if (!miss.length) return;
  const by = new Map(); for (const [x, y] of miss) { const w = unX(x, Z), e = unX(x + 1, Z), n = unY(y, Z), s = unY(y + 1, Z), k = Math.floor((w + e) / 10) * 5 + ',' + Math.floor((n + s) / 10) * 5; const t = { x, y, w, e, n, s, L: [], wait: 0 }; by.get(k)?.push(t) ?? by.set(k, [t]); }
  let done = 0, left = MAXGROUPS; const J = []; for (const [k, L] of by) { const [lo, la] = k.split(',').map(Number); let T; try { T = await table(lo, la); } catch (e) { console.warn('heights', e); continue; } const need = new Map(); for (const t of L) { const G = T.G.filter((g) => g.box[0] < t.e && g.box[2] > t.w && g.box[1] < t.n && g.box[3] > t.s), more = G.filter((g) => !need.has(g)); if (more.length > left) { t.wait = -1; continue; } left -= more.length; for (const g of G) { t.wait++; need.get(g)?.push(t) ?? need.set(g, [t]); } } for (const [g, ts] of need) J.push([T, g, ts]); }
  await pool(J, 3, async ([T, g, ts]) => {
    if (!live()) return; let R; try { R = await rows(T, g); } catch (e) { console.warn('heights', e); for (const t of ts) t.wait = -1; return; } onStep?.(++done / J.length);
    for (const r of R) { const b = r.bbox, h = +r.height; if (!b || !(h > 0) || h > 400) continue; const cx = (b.xmin + b.xmax) / 2, cy = (b.ymin + b.ymax) / 2; for (const t of ts) if (cx >= t.w && cx < t.e && cy < t.n && cy >= t.s) { t.L.push(Math.round((TX(b.xmin, Z) - t.x) * 4096), Math.round((TY(b.ymax, Z) - t.y) * 4096), Math.round((TX(b.xmax, Z) - t.x) * 4096), Math.round((TY(b.ymin, Z) - t.y) * 4096), +h.toFixed(1)); break; } }
    for (const t of ts) if (--t.wait === 0) { H.set(t.x + '/' + t.y, t.L); if (c) c.put(OWN + `h/${t.x}/${t.y}`, new Response(JSON.stringify(t.L))).catch(() => {}); }
  });
}

// ---------------------------------------------------------------- free roam: one square after the other (roamopen.js)
export const square = buildings, points = details;      // (points: a tile of zoom 13)
const GROUPS = new Map();      // a group is much larger than a square: the squares next to it need the same one
function group(T, g) {
  const k = T.url + g.a; let p = GROUPS.get(k); if (p) return p;
  p = rows(T, g).then((R) => { const o = new Float64Array(R.length * 5); let n = 0; for (const r of R) { const b = r.bbox, h = +r.height; if (!b || !(h > 0) || h > 400) continue; o[n] = b.xmin; o[n + 1] = b.ymin; o[n + 2] = b.xmax; o[n + 3] = b.ymax; o[n + 4] = h; n += 5; } return o.subarray(0, n); });
  GROUPS.set(k, p); p.catch(() => GROUPS.delete(k)); if (GROUPS.size > 10) GROUPS.delete(GROUPS.keys().next().value); return p;
}
// how high: [west, north, east, south, metres, ...] in 4096ths of the square, as heights() keeps them
export const rise = (x, y) => kept(`h/${x}/${y}`, async () => {
  const w = unX(x, Z), e = unX(x + 1, Z), n = unY(y, Z), s = unY(y + 1, Z), T = await table(Math.floor((w + e) / 10) * 5, Math.floor((n + s) / 10) * 5), G = T.G.filter((g) => g.box[0] < e && g.box[2] > w && g.box[1] < n && g.box[3] > s), L = []; if (G.length > 9) throw new Error('scattered');
  await pool(G, 2, async (g) => { const R = await group(T, g); for (let i = 0; i < R.length; i += 5) { const cx = (R[i] + R[i + 2]) / 2, cy = (R[i + 1] + R[i + 3]) / 2; if (cx < w || cx >= e || cy >= n || cy < s) continue; L.push(Math.round((TX(R[i], Z) - x) * 4096), Math.round((TY(R[i + 3], Z) - y) * 4096), Math.round((TX(R[i + 2], Z) - x) * 4096), Math.round((TY(R[i + 1], Z) - y) * 4096), +R[i + 4].toFixed(1)); } }); return L;
});
// The main roads of a tile of zoom 12 with their lanes counted or their limit signed (as route-data.js, fetchLanes, does it for a route):
// [[class, ramp, one-way, lanes there, lanes back, km/h there, km/h back (-1: none), [lon, lat, ...]], ...]
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
export const lanes = (x, y) => kept(`l/${x}/${y}`, async () => {
  const box = [unY(y + 1, 12), unX(x, 12), unY(y, 12), unX(x + 1, 12)].map((v) => v.toFixed(5)).join(), q = `[out:json][timeout:25];way(${box})[highway~"^(motorway|trunk|primary|secondary|tertiary)(_link)?$"](if:is_tag("lanes")||is_tag("maxspeed"));out tags geom qt;`; let ask = q, err = null;
  for (const url of [...OVERPASS, ...OVERPASS]) {
    const c = new AbortController(), t = setTimeout(() => c.abort(), 20000);
    try {
      const r = await fetch(url, { method: 'POST', body: new URLSearchParams({ data: ask }), signal: c.signal }); if (r.status === 400) ask = q.replace(/\(if:.*?\)\);out/, '[lanes];out'); if (!r.ok) throw new Error('HTTP ' + r.status); const d = await r.json(); if (!Array.isArray(d.elements) || (d.remark && !d.elements.length)) throw new Error('no answer'); const out = [];
      for (const e of d.elements) {
        const g = e.tags || {}, n = parseInt(g.lanes, 10), ok = n > 0 && n < 13, vf = readTag(g['maxspeed:forward'] || g.maxspeed), vb = readTag(g['maxspeed:backward'] || g.maxspeed); if (!(ok || vf || vb) || !e.geometry || e.geometry.length < 2) continue; const one = g.oneway === 'yes' || g.oneway === '1' || g.oneway === '-1' || g.highway === 'motorway' || g.junction === 'roundabout' || g.junction === 'circular', v = (u) => (u === Infinity ? -1 : Math.round(u || 0));
        const L = g.oneway === '-1' ? e.geometry.slice().reverse() : e.geometry, a = parseInt(g['lanes:forward'], 10), b = parseInt(g['lanes:backward'], 10); out.push([String(g.highway).replace('_link', ''), /_link$/.test(g.highway) ? 1 : 0, one ? 1 : 0, !ok ? 0 : one ? n : a || (b ? Math.max(1, n - b) : Math.max(1, Math.ceil(n / 2))), !ok || one ? 0 : b || (a ? Math.max(1, n - a) : Math.max(1, Math.floor(n / 2))), v(g.oneway === '-1' ? vb : vf), v(vb), L.flatMap((p) => [+p.lon.toFixed(6), +p.lat.toFixed(6)])]);
      } return out;
    } catch (e) { err = e; await new Promise((ok) => setTimeout(ok, 1500)); } finally { clearTimeout(t); }
  } throw err;
});

// ---------------------------------------------------------------- everything for the towns of a route
// city: as fetchCity returns it. Adds buildings to city.buildings, { cls, name, g } to those that are there (g: metres as a satellite
// guesses), and city.lights, city.cross, city.walls. ms: how long it may take. Never throws.
const known = (h) => h && Math.abs(h - 5) > 0.01, storeys = (n) => Math.ceil(n * 3.66 - 1e-6);      // (written down the way the map tiles do it)
export async function fetchOpen(city, onStep, ms = 16000) {
  let on = true; const live = () => on, z = Z, W = [...city.tiles].map((k) => k.split('/').map(Number)), T = new Map(W.map(([x, y]) => [x + '/' + y, { x, y, B: [] }])), now = performance.now(); city.lights = []; city.cross = []; city.walls = []; city.detail = new Set(); city.seen = new Set(); city.added = 0; city.gba = 0; let a = 0, b = 0, c = 0; const step = () => on && onStep?.((a * 0.4 + b * 0.15 + c * 0.45));
  for (const o of city.buildings) { let u = 0, v = 0; for (const p of o.ring) { u += p[0]; v += p[1]; } u = TX(u / o.ring.length, z); v = TY(v / o.ring.length, z); const t = T.get(Math.floor(u) + '/' + Math.floor(v)); if (!t) continue; o.c = [(u % 1) * 4096, (v % 1) * 4096]; t.B.push(o); }
  const px = (t) => 40075016.7 * Math.cos(unY(t.y + 0.5, z) * Math.PI / 180) / 2 ** z / 4096, C = 64;      // metres to a step
  const area = (r) => { let s = 0; for (let i = 0; i < r.length; i += 2) { const j = (i + 2) % r.length; s += r[i] * r[j + 1] - r[j] * r[i + 1]; } return Math.abs(s / 2); };
  const one = async ([x, y]) => {
    if (!on) return; let L; try { L = await buildings(x, y); } catch (e) { console.warn('bina karosu', e); return; } finally { a += 1 / W.length; step(); } if (!on) return; city.seen.add(x + '/' + y); const t = T.get(x + '/' + y), m = px(t), G = new Map(), put = (o) => { const k = Math.floor(o.c[0] / C) * 100 + Math.floor(o.c[1] / C); G.get(k)?.push(o) ?? G.set(k, [o]); }; for (const o of t.B) { o.r = Math.sqrt(area(o.ring.flatMap((p) => [(TX(p[0], z) - x) * 4096, (TY(p[1], z) - y) * 4096]))) / 2; put(o); }
    const near = (q, d) => { let e = null; const w = Math.ceil(d / C), i = Math.floor(q[0] / C), j = Math.floor(q[1] / C); for (let u = -w; u <= w; u++) for (let v = -w; v <= w; v++) for (const o of G.get((i + u) * 100 + j + v) || []) { const s = Math.hypot(o.c[0] - q[0], o.c[1] - q[1]); if (s < d) { d = s; e = o; } } return e; };
    for (const [ml, cls, name, h, fl, r] of L) {
      const q = mean(r); if (!ml) { const o = near(q, 3 / m); if (o) { if (cls) o.cls = cls; if (name) o.name = name; if (!known(o.h) && (h || fl)) o.h = h || storeys(fl); } continue; }
      const rad = Math.sqrt(area(r)) / 2, o = near(q, rad + 40 / m); if (o && Math.hypot(o.c[0] - q[0], o.c[1] - q[1]) < (rad + o.r) * 0.7) continue; const n = { h: h || (fl ? storeys(fl) : 5), y0: 0, ring: [], ml: 1, cls, name, c: q, r: rad }; for (let i = 0; i < r.length; i += 2) n.ring.push([unX(x + r[i] / 4096, z), unY(y + r[i + 1] / 4096, z)]); city.buildings.push(n); t.B.push(n); put(n); city.added++;
    }
  };
  const base = async () => { const P = new Map(W.map(([x, y]) => [(x >> 1) + '/' + (y >> 1), [x >> 1, y >> 1]])), inn = (p) => city.tiles.has(Math.floor(TX(p[0], z)) + '/' + Math.floor(TY(p[1], z))); await pool([...P.values()], 4, async ([x, y]) => { if (!on) return; try { const o = await details(x, y); if (!on) return; city.detail.add(x + '/' + y); for (const p of o.light) if (inn(p)) city.lights.push({ at: p, dir: p[2] }); for (const p of o.cross) if (inn(p)) city.cross.push({ at: p, sig: !!p[2] }); for (const [h, l] of o.wall) if (l.some(inn)) city.walls.push({ h, line: l }); } catch (e) { console.warn('detail tile', e); } finally { b += 1 / P.size; step(); } }); };
  const high = async () => {
    const H = new Map(), Q = W.filter(([x, y]) => T.get(x + '/' + y).B.some((o) => !known(o.h))); await heights(Q, H, live, (p) => { c = p; step(); }); if (!on) return;
    for (const [k, L] of H) { const t = T.get(k), m = px(t), G = new Map(); for (let i = 0; i < L.length; i += 5) for (let u = Math.floor(L[i] / C); u <= Math.floor(L[i + 2] / C); u++) for (let v = Math.floor(L[i + 1] / C); v <= Math.floor(L[i + 3] / C); v++) { const q = u * 100 + v; G.get(q)?.push(i) ?? G.set(q, [i]); }
      for (const o of t.B) { if (known(o.h)) continue; const [u, v] = o.c; let best = -1, s = 1e9; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const e of G.get((Math.floor(u / C) + i) * 100 + Math.floor(v / C) + j) || []) { const w = L[e + 2] - L[e], n = L[e + 3] - L[e + 1]; let d; if (u >= L[e] && u <= L[e + 2] && v >= L[e + 1] && v <= L[e + 3]) d = Math.sqrt(w * n) * 0.01; else { d = Math.hypot(u - (L[e] + L[e + 2]) / 2, v - (L[e + 1] + L[e + 3]) / 2); if (d * m > 9) continue; d += 1000; } if (d < s) { s = d; best = e; } } if (best >= 0) { o.g = L[best + 4]; city.gba++; } } }
  };
  const all = Promise.all([pool(W, 6, one).then(high), base()]).catch((e) => console.warn('open data', e)); let timer; await Promise.race([all, new Promise((ok) => { timer = setTimeout(ok, ms); })]); clearTimeout(timer); on = false; city.openMs = Math.round(performance.now() - now); return city;
}
