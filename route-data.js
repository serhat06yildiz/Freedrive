// Real roads, fetched when the player asks for one. Nothing here is stored in the repository.
//   shape      OSRM                      one request
//   land       AWS Terrain Tiles         height pictures around the road (Open-Meteo, sparsely, if they fail)
//   features   OpenFreeMap vector tiles  tunnels, bridges, places, woods, water (Overpass if they fail)
// Coordinates are [lon, lat]; distances in metres.
import { readTile } from './mvt.js';
const OSRM = 'https://router.project-osrm.org/route/v1/driving/';
const TERRAIN = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/';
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
    if (r.status === 429) throw new RouteError('limit', 'çok sık istek (429)');
    if (!r.ok) throw new RouteError('http', 'sunucu yanıtı ' + r.status);
    if (as !== 'json') return await r[as]();
    const x = await r.text();
    try { return JSON.parse(x); } catch { throw new RouteError('http', 'sunucu hata sayfası gönderdi: ' + x.replace(/<(style|title)[^]*?<\/\1>|<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160)); }
  } catch (e) {
    if (e instanceof RouteError) throw e;
    if (e.name === 'AbortError') throw new RouteError('timeout', 'yanıt gelmedi (' + timeout / 1000 + ' sn)');
    throw new RouteError('network', e.message || 'bağlantı kurulamadı');
  } finally { clearTimeout(t); }
}
const getJson = (url, opt) => get(url, 'json', opt);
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

export async function fetchShape(from, to) {
  const d = await getJson(`${OSRM}${from.map((v) => v.toFixed(5)).join(',')};${to.map((v) => v.toFixed(5)).join(',')}?overview=full&geometries=geojson&steps=false`);
  const r = d.routes && d.routes[0];
  if (!r || !r.geometry || r.geometry.coordinates.length < 2) throw new RouteError('empty', 'iki nokta arasında yol bulunamadı');
  return { coords: r.geometry.coordinates, dist: r.distance, dur: r.duration };
}
// ---------------------------------------------------------------- map tiles (web mercator)
const TX = (lon, z) => (lon + 180) / 360 * 2 ** z, TY = (lat, z) => (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * 2 ** z;
const unY = (y, z) => Math.atan(Math.sinh(Math.PI * (1 - 2 * y / 2 ** z))) * 180 / Math.PI, unX = (x, z) => x / 2 ** z * 360 - 180;
// the tiles within `pad` metres of a line
export function tilesAlong(coords, z, pad) {
  const pl = plane(...coords[0]), set = new Map();
  for (const p of resample(coords.map(pl.to), 400)) for (const dx of [-pad, 0, pad]) for (const dy of [-pad, 0, pad]) { const [o, a] = pl.from([p[0] + dx, p[1] + dy]), x = Math.floor(TX(o, z)), y = Math.floor(TY(a, z)); set.set(x + '/' + y, [x, y]); }
  return [...set.values()];
}
// Land heights around the road. at(lon, lat) interpolates between the picture's pixels (~30 m at zoom 12).
export async function fetchLand(coords, onStep, { z = 12, pad = 900 } = {}) {
  const T = new Map(), N = 256; let bytes = 0;
  await pool(tilesAlong(coords, z, pad), 6, async ([x, y]) => {
    const blob = await get(`${TERRAIN}${z}/${x}/${y}.png`, 'blob'), img = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
    const c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0); img.close?.();
    const d = g.getImageData(0, 0, N, N).data, h = new Float32Array(N * N); for (let i = 0; i < h.length; i++) h[i] = d[i * 4] * 256 + d[i * 4 + 1] + d[i * 4 + 2] / 256 - 32768;
    T.set(x + '/' + y, h); bytes += blob.size;
  }, onStep);
  const px = (X, Y) => { const t = T.get(Math.floor(X / N) + '/' + Math.floor(Y / N)); return t ? t[(Y % N) * N + X % N] : NaN; };
  const at = (lon, lat) => {
    const X = TX(lon, z) * N - 0.5, Y = TY(lat, z) * N - 0.5, x = Math.floor(X), y = Math.floor(Y), fx = X - x, fy = Y - y; let s = 0, w = 0;
    for (const [i, j, k] of [[0, 0, (1 - fx) * (1 - fy)], [1, 0, fx * (1 - fy)], [0, 1, (1 - fx) * fy], [1, 1, fx * fy]]) { const v = px(x + i, y + j); if (v === v) { s += v * k; w += k; } }
    return w > 0.01 ? s / w : null;
  };
  return { at, tiles: T.size, bytes };
}
// what the map knows about the surroundings
const ROADS = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary']);
export async function fetchMap(coords, onStep, { z = 12, pad = 1500 } = {}) {
  const tj = await getJson(FREEMAP), tpl = tj.tiles && tj.tiles[0]; if (!tpl) throw new RouteError('empty', 'karo adresi yok');
  const out = { tunnels: [], bridges: [], places: [], areas: [], bytes: 0, tiles: 0, server: 'OpenFreeMap' }, seen = new Set();
  await pool(tilesAlong(coords, z, pad), 4, async ([x, y]) => {
    const buf = await get(tpl.replace('{z}', z).replace('{x}', x).replace('{y}', y), 'arrayBuffer'); out.bytes += buf.byteLength; out.tiles++;
    for (const L of readTile(buf, ['transportation', 'place', 'water', 'landcover', 'landuse'])) {
      const ll = ([a, b]) => [unX(x + a / L.extent, z), unY(y + b / L.extent, z)];
      for (const f of L.features) {
        const p = f.props;
        if (L.name === 'transportation') { if (ROADS.has(p.class) && (p.brunnel === 'tunnel' || p.brunnel === 'bridge')) for (const r of f.rings) out[p.brunnel + 's'].push({ line: r.map(ll) }); }
        else if (L.name === 'place') { const n = p['name:tr'] || p.name; if (n && ['city', 'town', 'village', 'suburb', 'hamlet'].includes(p.class)) { const at = ll(f.rings[0][0]), k = n + at.map((v) => v.toFixed(2)); if (!seen.has(k)) { seen.add(k); out.places.push({ name: n, kind: p.class, at }); } } }
        else {
          const kind = L.name === 'water' ? (p.class === 'ocean' ? 'sea' : p.class === 'swimming_pool' ? null : 'water') : L.name === 'landuse' ? (['residential', 'commercial', 'industrial', 'retail', 'suburb', 'quarter', 'neighbourhood'].includes(p.class) ? 'town' : null) : { wood: 'wood', forest: 'wood', farmland: 'farm', grass: 'grass', rock: 'rock', sand: 'sand', wetland: 'water', ice: 'ice' }[p.class] || null;
          if (kind && f.type === 3) { const R = f.rings.map((r) => r.map(ll)); let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const [o, t] of R[0]) { a = Math.min(a, o); b = Math.min(b, t); c = Math.max(c, o); d = Math.max(d, t); } out.areas.push({ kind, rings: R, box: [a, b, c, d] }); }
        }
      }
    }
  }, onStep);
  // later kinds win: a town in a wood is a town
  const ORDER = ['grass', 'farm', 'rock', 'sand', 'wood', 'town', 'ice', 'water', 'sea']; out.areas.sort((a, b) => ORDER.indexOf(b.kind) - ORDER.indexOf(a.kind));
  out.kindAt = (lon, lat) => { for (const a of out.areas) { const b = a.box; if (lon < b[0] || lon > b[2] || lat < b[1] || lat > b[3]) continue; let odd = false; for (const r of a.rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > lat) !== (r[j][1] > lat) && lon < (r[j][0] - r[i][0]) * (lat - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) odd = !odd; if (odd) return a.kind; } return ''; };
  return out;
}
// where along the road (metres from the start) lines of the map lie on it: joined [from, to] pieces
export function onRoad(lines, XY, step, pl, near = 35) {
  const cell = 200, G = new Map(); XY.forEach((p, i) => { const k = Math.floor(p[0] / cell) + ',' + Math.floor(p[1] / cell); G.get(k)?.push(i) ?? G.set(k, [i]); });
  const hit = new Uint8Array(XY.length);
  for (const L of lines) for (const p of resample(L.map(pl.to), 15)) { const cx = Math.floor(p[0] / cell), cy = Math.floor(p[1] / cell); let b = near, at = -1; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const q of G.get((cx + i) + ',' + (cy + j)) || []) { const d = Math.hypot(XY[q][0] - p[0], XY[q][1] - p[1]); if (d < b) { b = d; at = q; } } if (at >= 0) hit[at] = 1; }
  const out = []; let a = -1, last = -1; for (let i = 0; i < hit.length; i++) if (hit[i]) { if (a < 0) a = i; else if (i - last > 2) { out.push([a, last]); a = i; } last = i; } if (a >= 0) out.push([a, last]);
  return out.map(([p, q]) => [p * step, (q + 1) * step]).filter(([p, q]) => q - p > 25);
}

// spare source of heights for a list of [lon, lat]; every point counts against 600 a minute, so ask for few
export async function fetchHeights(pts, onStep) {
  const out = [];
  for (let i = 0; i < pts.length; i += 100) {
    const p = pts.slice(i, i + 100), url = `${ELEV}?latitude=${p.map((q) => q[1].toFixed(5)).join(',')}&longitude=${p.map((q) => q[0].toFixed(5)).join(',')}`;
    let d; try { d = await getJson(url); } catch (e) { if (e.kind !== 'limit') throw e; await wait(5000); d = await getJson(url); }
    if (!Array.isArray(d.elevation) || d.elevation.length !== p.length) throw new RouteError('empty', 'yükseklik listesi eksik');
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
