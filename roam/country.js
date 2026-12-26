// Which countries a route runs through, and from where on: the radio plays what is on the air there. The borders come from Overture Maps
// (openmap.js reads the few tiles needed); without them the country the search service gave for the two ends is used.
import { tile, kept } from './openmap.js';
import { readTile } from './mvt.js';
import { TX, TY } from './route-data.js';

const Z = 6;
// the countries of one tile: [[code, [ring, ring, ...]], ...], the rings as flat lists in 4096ths of the tile
const lands = (x, y) => kept(`c1/${x}/${y}`, async () => {
  const b = await tile('divisions', Z, x, y), out = []; if (!b) return out;
  for (const L of readTile(b, ['division_area'])) { const k = 4096 / L.extent; for (const f of L.features) { const p = f.props; if (f.type !== 3 || p.subtype !== 'country' || !p.country) continue; out.push([p.country, f.rings.map((r) => r.flatMap(([a, c]) => [Math.round(a * k), Math.round(c * k)]))]); } } return out;
});
const inside = (R, x, y) => { let on = false; for (const r of R) for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if ((r[i + 1] > y) !== (r[j + 1] > y) && x < (r[j] - r[i]) * (y - r[i + 1]) / (r[j + 1] - r[i + 1]) + r[i]) on = !on; return on; };

// coords: [lon, lat] along the road. Returns [[share of the way 0..1, code], ...], the first at 0
export async function countriesAlong(coords, a, b, ms = 9000) {
  const cum = [0]; for (let i = 1; i < coords.length; i++) cum.push(cum[i - 1] + Math.hypot((coords[i][0] - coords[i - 1][0]) * Math.cos(coords[i][1] * Math.PI / 180), coords[i][1] - coords[i - 1][1]));
  const all = cum[cum.length - 1] || 1, n = Math.max(2, Math.min(240, Math.round(all * 111 / 1.5))), P = []; for (let k = 0, i = 0; k <= n; k++) { const d = all * k / n; while (i < coords.length - 2 && cum[i + 1] < d) i++; P.push([k / n, coords[i]]); }
  const find = (async () => {
    const T = new Map(); for (const [, c] of P) { const x = Math.floor(TX(c[0], Z)), y = Math.floor(TY(c[1], Z)); T.set(x + '/' + y, [x, y]); }
    const D = new Map(await Promise.all([...T].map(async ([k, [x, y]]) => [k, await lands(x, y)]))), out = [];
    for (const [t, c] of P) { const u = TX(c[0], Z), v = TY(c[1], Z), x = Math.floor(u), y = Math.floor(v), q = D.get(x + '/' + y).find(([, R]) => inside(R, (u - x) * 4096, (v - y) * 4096)); if (q && (!out.length || out[out.length - 1][1] !== q[0])) out.push([out.length ? t : 0, q[0]]); }
    // a road along a border hops over it and back on a coarse map: such a hop is not a visit
    for (let i = out.length - 2; i > 0; i--) if (out[i + 1][0] - out[i][0] < 0.004 * Math.max(1, 200 / (all * 111)) && out[i + 1][1] === out[i - 1][1]) out.splice(i, 2); return out;
  })().catch((e) => { console.warn('countries', e); return []; });
  const L = await Promise.race([find, new Promise((ok) => setTimeout(ok, ms, []))]); if (L.length) return L; return a ? (b && b !== a ? [[0, a], [0.5, b]] : [[0, a]]) : b ? [[0, b]] : [];
}
