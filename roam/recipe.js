// What a route is made from, to be handed from phone to phone: the line the router gave, the lanes and speeds that were counted, the stops. The map and the
// terrain everybody loads for himself, they are the same for all. With the same line and the same lanes the road comes out the same to the millimetre.
// What comes in from another player is read piece by piece, and anything that is not what it should be is left out.
import { clean } from './net.js';
const num = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d), ll = (p) => Array.isArray(p) && Math.abs(num(p[0], 999)) <= 180 && Math.abs(num(p[1], 999)) <= 85, lim = (v, a, b) => Math.max(a, Math.min(b, num(v))), list = (L, n) => (Array.isArray(L) ? L.slice(0, n) : []);
const CLS = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary']), KIND = new Set(['toll', 'gantry', 'fuel', 'rest', 'view']), MAXLINE = 200000;
const r6 = (p) => [Math.round(p[0] * 1e6) / 1e6, Math.round(p[1] * 1e6) / 1e6];

function shapeOf(s) {
  const coords = list(s.coords, MAXLINE).filter(ll).map((p) => [p[0], p[1]]); if (coords.length < 2) throw new Error('no line'); const cum = new Float64Array(coords.length); for (let k = 1; k < coords.length; k++) cum[k] = cum[k - 1] + Math.hypot((coords[k][0] - coords[k - 1][0]) * Math.cos(coords[k][1] * Math.PI / 180), coords[k][1] - coords[k - 1][1]) * 111195; const top = cum[cum.length - 1]; if (top > 9e5) throw new Error('too long');
  const at = (q) => (ll(q.at) ? [q.at[0], q.at[1]] : coords[0]), o = { coords, cum, total: top, dist: lim(s.dist, 0, 1e6), dur: lim(s.dur, 0, 1e6), spd: list(s.spd, MAXLINE).map((v) => lim(v, 0, 90)) };
  o.kinds = list(s.kinds, 9000).filter(Boolean).map((q) => ({ d: lim(q.d, 0, top), at: at(q), mot: !!q.mot, toll: !!q.toll, tunnel: !!q.tunnel, ramp: !!q.ramp })); o.lanes = list(s.lanes, 9000).filter(Boolean).map((q) => ({ d: lim(q.d, 0, top), at: at(q), n: Math.round(lim(q.n, 1, 12)) })); o.turns = list(s.turns, 9000).filter(Boolean).map((q) => ({ d: lim(q.d, 0, top), type: clean(q.type, 24) }));
  o.osm = Array.isArray(s.osm) ? list(s.osm, 60000).filter((w) => w && CLS.has(w.cls) && Array.isArray(w.line)).map((w) => ({ cls: w.cls, ramp: !!w.ramp, n: Math.round(lim(w.n, 0, 12)), m: Math.round(lim(w.m, 0, 12)), v: lim(w.v, -1, 200), w: lim(w.w, -1, 200), one: !!w.one, back: !!w.back, line: list(w.line, 3000).filter(ll).map(r6) })).filter((w) => w.line.length > 1) : null; return o;
}
const stopsOf = (S) => (Array.isArray(S) ? list(S, 4000).filter((q) => q && KIND.has(q.kind) && ll(q.at)).map((q) => ({ kind: q.kind, name: clean(q.name, 60), at: [q.at[0], q.at[1]] })) : null);
// where the finished road lies, every so often: to tell whether another phone made the same of it
export function footprint(rt) { const o = [], n = Math.min(400, Math.max(8, Math.round(rt.len / 400))); for (let i = 0; i <= n; i++) { const s = rt.len * i / n, p = rt.pos(s); o.push([p[0] + rt.ox, p[1] + rt.oz, rt.elev(s)].map((v) => Math.round(v * 100) / 100)); } return o; }
export function offBy(rt, F) { if (!Array.isArray(F) || F.length < 9) return 0; const G = footprint(rt); if (G.length !== F.length) return 1e3; let w = 0; for (let i = 0; i < G.length; i++) { if (!Array.isArray(F[i])) return 1e3; w = Math.max(w, Math.hypot(G[i][0] - num(F[i][0], 1e6), G[i][1] - num(F[i][1], 1e6)), Math.abs(G[i][2] - num(F[i][2], 1e6))); } return w; }

const pour = async (b, S) => { const w = new Blob([b]).stream().pipeThrough(new S('gzip')), R = w.getReader(), P = []; let n = 0; for (;;) { const { done, value } = await R.read(); if (done) break; n += value.length; if (n > 6e7) throw new Error('too big'); P.push(value); } return new Uint8Array(await new Blob(P).arrayBuffer()); };
export const canZip = typeof DecompressionStream !== 'undefined';
// zip: the other side can unpack it
export async function packRoute(rt, zip) { const r = rt.recipe, b = new TextEncoder().encode(JSON.stringify({ shape: { ...shapeOf(r.shape), cum: undefined }, stops: stopsOf(r.stops), seed: r.seed, foot: footprint(rt) })); return zip && typeof CompressionStream !== 'undefined' ? pour(b, CompressionStream) : b; }
export async function readRoute(b) { b = b instanceof Uint8Array ? b : new Uint8Array(b); if (b.length > 3e7) throw new Error('too big'); const d = JSON.parse(new TextDecoder().decode(b[0] === 0x1f && b[1] === 0x8b ? await pour(b, DecompressionStream) : b)); return { shape: shapeOf(d.shape || {}), stops: stopsOf(d.stops), seed: lim(d.seed, 0, 1000), foot: d.foot }; }
