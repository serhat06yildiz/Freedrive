// Real roads, fetched when the player asks for one. Nothing here is stored in the repository.
//   shape      OSRM            one request
//   elevation  Open-Meteo      100 points a request
//   features   Overpass        one request; the road works without it
// Coordinates are [lon, lat]; distances in metres.
const OSRM = 'https://router.project-osrm.org/route/v1/driving/';
const ELEV = 'https://api.open-meteo.com/v1/elevation';
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export class RouteError extends Error { constructor(kind, msg) { super(msg); this.kind = kind; } }
// kind: 'network' (blocked, offline or no CORS: the browser does not say which), 'timeout', 'limit', 'http', 'empty'
async function getJson(url, { timeout = 20000, ...opt } = {}) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), timeout);
  try {
    const r = await fetch(url, { ...opt, signal: c.signal });
    if (r.status === 429) throw new RouteError('limit', 'çok sık istek (429)');
    if (!r.ok) throw new RouteError('http', 'sunucu yanıtı ' + r.status);
    return await r.json();
  } catch (e) {
    if (e instanceof RouteError) throw e;
    if (e.name === 'AbortError') throw new RouteError('timeout', 'yanıt gelmedi (' + timeout / 1000 + ' sn)');
    throw new RouteError('network', e.message || 'bağlantı kurulamadı');
  } finally { clearTimeout(t); }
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
// heights for a list of [lon, lat]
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
// tunnels and bridges on the road, settlements and coast near it
export async function fetchFeatures(coords) {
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
