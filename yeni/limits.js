// How fast one may go. Along a real route every stretch gets the limit it has in OpenStreetMap: read back from the speeds the router reckons with (it takes four
// fifths of a limit that somebody has mapped and a fixed figure for the class of road where nobody has), corrected by the map's own tags where they could be fetched.
// What nobody has mapped gets what the law of that country says for such a road. Germany's motorways have no limit where none is signed.

// [motorway, divided road, open country, town] in km/h; Infinity: none
const NO = Infinity, M = 1.609344;
const LAW = { DE: [NO, NO, 100, 50], TR: [130, 110, 90, 50], AT: [130, 100, 100, 50], CH: [120, 100, 80, 50], LI: [100, 80, 80, 50], FR: [130, 110, 80, 50], IT: [130, 110, 90, 50], ES: [120, 90, 90, 50], PT: [120, 100, 90, 50], AD: [90, 90, 90, 50], NL: [100, 100, 80, 50], BE: [120, 120, 70, 50], LU: [130, 90, 90, 50], DK: [130, 90, 80, 50], SE: [110, 90, 70, 50], NO: [110, 90, 80, 50], FI: [120, 100, 80, 50], IS: [90, 90, 90, 50], EE: [110, 110, 90, 50], LV: [110, 90, 90, 50], LT: [130, 120, 90, 50], PL: [140, 100, 90, 50], CZ: [130, 110, 90, 50], SK: [130, 130, 90, 50], HU: [130, 110, 90, 50], RO: [130, 100, 90, 50], BG: [140, 120, 90, 50], GR: [130, 110, 90, 50], HR: [130, 110, 80, 50], SI: [130, 110, 90, 50], RS: [130, 100, 80, 50], BA: [130, 100, 80, 50], ME: [130, 100, 80, 50], MK: [130, 110, 80, 50], AL: [110, 90, 80, 40], XK: [130, 110, 80, 50], MD: [110, 110, 90, 50], UA: [130, 110, 90, 50], BY: [110, 90, 90, 60], RU: [110, 90, 90, 60], GE: [110, 90, 90, 60], AM: [110, 90, 90, 60], AZ: [110, 90, 90, 60], CY: [100, 80, 80, 50], MT: [80, 80, 80, 50], IE: [120, 100, 80, 50],
  GB: [70 * M, 70 * M, 60 * M, 30 * M], IM: [NO, NO, NO, 30 * M], US: [70 * M, 65 * M, 55 * M, 30 * M], PR: [65 * M, 55 * M, 45 * M, 25 * M], CA: [100, 90, 80, 50], MX: [110, 90, 80, 50], BR: [110, 110, 100, 60], AR: [130, 110, 110, 60], CL: [120, 100, 90, 50], CO: [100, 90, 90, 50], PE: [100, 90, 90, 50], UY: [110, 90, 90, 45],
  AU: [110, 100, 100, 50], NZ: [100, 100, 100, 50], JP: [100, 60, 60, 40], KR: [100, 90, 80, 50], CN: [120, 100, 70, 50], TW: [100, 80, 70, 50], HK: [100, 70, 70, 50], IN: [100, 90, 80, 50], TH: [120, 90, 90, 80], MY: [110, 90, 90, 50], ID: [100, 80, 80, 50], VN: [120, 90, 80, 50], PH: [100, 80, 80, 40], KZ: [140, 110, 100, 60], UZ: [110, 100, 100, 60], PK: [120, 100, 90, 50], IR: [120, 110, 95, 50],
  IL: [110, 90, 80, 50], AE: [120, 100, 100, 60], SA: [120, 100, 100, 60], OM: [120, 100, 90, 60], QA: [120, 100, 100, 50], JO: [110, 90, 80, 50], IQ: [120, 100, 100, 60], EG: [100, 90, 90, 60], MA: [120, 100, 100, 60], TN: [110, 90, 90, 50], DZ: [120, 100, 80, 50], ZA: [120, 100, 100, 60], KE: [110, 100, 100, 50] };
const lawOf = (cc) => LAW[cc] || [120, 100, 90, 50];
export const MPH = new Set(['GB', 'US', 'PR', 'IM', 'GG', 'JE', 'VI', 'GU', 'LR']);
export const shown = (v, mph) => (v === NO ? '' : String(mph ? Math.round(v / M / 5) * 5 : Math.round(v)));
// a limit as it is written in the map: '50', '55 mph', 'none', 'DE:rural', 'walk'
export function readTag(t, cc) {
  if (!t) return null; t = String(t).trim(); if (t === 'none') return NO; let m = /^(\d+(?:\.\d+)?)\s*(mph)?$/i.exec(t); if (m) { const v = +m[1] * (m[2] ? M : 1); return v >= 5 && v <= 200 ? v : null; }
  m = /^([A-Z]{2}):(motorway|trunk|rural|urban|nsl_dual|nsl_single|living_street|zone:?(\d+))$/.exec(t); if (m) { const L = lawOf(m[1] || cc); return m[3] ? +m[3] : { motorway: L[0], trunk: L[1], nsl_dual: L[1], rural: L[2], nsl_single: L[2], urban: L[3], living_street: 20 }[m[2]] ?? null; } return null;
}

// the router's figures for roads without a mapped limit, by class
const PLAIN = { motorway: 90, trunk: 85, primary: 65, secondary: 55, tertiary: 40, minor: 25, service: 15 }, PLAINRAMP = { motorway: 45, trunk: 40, primary: 30, secondary: 25, tertiary: 20 };
// d: metres along the router's line at each of its points, v: m/s between them. Returns [[d0, d1, km/h reckoned, true if it is the figure of an unmapped road], ...]
export function levels(d, v, mphAt, clsAt) {
  const n = v.length, L = []; for (let k = 20; k <= 160; k += 10) L.push([k * 0.8, k, 0]); for (let k = 10; k <= 85; k += 5) L.push([k * 0.8 * M, k * M, 1]); for (const k of new Set([...Object.values(PLAIN), ...Object.values(PLAINRAMP)])) L.push([k, 0, 2]);
  const S = L.length, cost = new Float64Array(S), from = Array.from({ length: n }, () => new Uint8Array(S)); let cur = new Float64Array(S);
  // the figures are times rounded to a tenth of a second, so on a short stretch several fit: the cheapest chain of levels that explains them all
  for (let i = 0; i < n; i++) { const l = Math.max(0.5, d[i + 1] - d[i]), t = l / Math.max(0.5, v[i]), mph = mphAt((d[i] + d[i + 1]) / 2); let b = 1e18, bi = 0; for (let s = 0; s < S; s++) if (cur[s] < b) { b = cur[s]; bi = s; }
    for (let s = 0; s < S; s++) { const e = Math.abs(t - l * 3.6 / L[s][0]), c = Math.min(8, e * e * 410) + (L[s][2] === (mph ? 0 : 1) ? 9 : 0); if (cur[s] <= b + 8) { cost[s] = cur[s] + c; from[i][s] = s; } else { cost[s] = b + 8 + c; from[i][s] = bi; } } cur = cost.slice(); }
  let s = 0; for (let k = 1; k < S; k++) if (cur[k] < cur[s]) s = k; const at = new Uint8Array(n); for (let i = n - 1; i >= 0; i--) { at[i] = s; s = from[i][s]; }
  const out = []; for (let i = 0; i < n;) { let j = i; while (j < n && at[j] === at[i]) j++;
    // the mean over the whole run tells 64 (four fifths of 80) from 65 (a plain primary road); where it cannot, the class of the road does
    let l = 0, t = 0; for (let k = i; k < j; k++) { const q = Math.max(0.5, d[k + 1] - d[k]); l += q; t += q / Math.max(0.5, v[k]); } const u = l / t * 3.6, mid = (d[i] + d[j]) / 2, w = clsAt(mid), pl = w && (w.ramp ? PLAINRAMP : PLAIN)[w.cls], mph = mphAt(mid); let b = 1, o = L[at[i]];
    for (const q of L) { if (q[2] === (mph ? 0 : 1)) continue; const e = Math.abs(u - q[0]) / q[0] + (q[2] === 2 ? (pl === q[0] ? 0 : 0.03) : 0.004) + (Math.abs(q[0] - L[at[i]][0]) / q[0] > 0.05 ? 0.5 : 0); if (e < b) { b = e; o = q; } }
    out.push([d[i], d[j], o[2] === 2 ? o[0] : o[1], o[2] === 2]); i = j; }
  return out;
}

const G = 20;
// the road's limits every 20 m, and the places where a sign has to stand
export class Limits {
  constructor(rt, shape) {
    const n = this.n = Math.floor(rt.len / G) + 2, V = this.V = new Float64Array(n), src = this.src = new Uint8Array(n), lands = rt.lands || [], cc = (s) => { let c = lands[0]?.[1] || ''; for (const [a, k] of lands) if (a <= s) c = k; return c; }, W = Array.from({ length: n }, (_, i) => rt.wayAt(Math.min(rt.len, i * G))); this.cc = cc; this.mph = lands.some(([, c]) => MPH.has(c));
    // 1. what the router reckons with
    if (shape.spd && shape.cum && shape.spd.length === shape.cum.length - 1 && shape.spd.length > 1) {
      const fr = rt.len / (shape.total || rt.len), A = [[0, 0]]; { let last = 0; for (let k = 1; k < shape.coords.length - 1; k++) if (shape.cum[k] - last > 1500 && shape.total - shape.cum[k] > 400) { last = shape.cum[k]; const q = rt.near(shape.coords[k], last * fr, 900); if (q.d < 60 && q.s > A[A.length - 1][1]) A.push([last, q.s]); } } A.push([shape.total, rt.len]);
      const toS = (d) => { let k = 0, e = A.length - 1; while (e - k > 1) { const m = (k + e) >> 1; if (A[m][0] <= d) k = m; else e = m; } const [a, b] = [A[k], A[e]]; return a[1] + (b[1] - a[1]) * Math.max(0, Math.min(1, (d - a[0]) / Math.max(1e-6, b[0] - a[0]))); };
      for (const [a, b, v, plain] of levels(shape.cum, shape.spd, (d) => MPH.has(cc(d * fr)), (d) => W[Math.min(n - 1, Math.round(toS(d) / G))])) {
        const i0 = Math.max(0, Math.round(toS(a) / G)), i1 = Math.min(n, Math.round(toS(b) / G)); for (let i = i0; i < i1; i++) { if (plain) continue; const c = cc(i * G); if (v === 140 && c === 'DE') { V[i] = NO; src[i] = 2; } else if (v === 50 && W[i]?.cls === 'tertiary' && !this._town(rt, i * G)) continue; else { V[i] = v; src[i] = 2; } } }
    }
    // 2. what the map itself says
    for (let i = 0; i < n; i++) if (W[i] && W[i].v) { V[i] = W[i].v; src[i] = 3; }
    // 3. the law, where nobody has mapped anything
    for (let i = 0; i < n; i++) if (!V[i]) { V[i] = this._law(rt, i * G, W[i], cc(i * G)); src[i] = 1; }
    // a figure for a few metres between two others is a slip of the pencil
    for (let turn = 0; turn < 3; turn++) for (let i = 0; i < n;) { let j = i; while (j < n && V[j] === V[i]) j++; const a = i ? V[i - 1] : null, b = j < n ? V[j] : null; if ((j - i) * G < (a === b && src[i] === 1 ? (V[i] <= 50 ? 300 : 450) : V[i] <= 50 ? 90 : 170) && (a !== null || b !== null)) { const w = a === null ? b : b === null ? a : a === b ? a : V[i] === NO ? Math.max(a, b) : Math.abs(a - V[i]) <= Math.abs(b - V[i]) ? a : b; V.fill(w, i, j); } i = j; }
    // signs: at every change, and again now and then so that one who has just joined knows
    const S = this.signs = []; for (let i = 0; i < n;) { let j = i; while (j < n && V[j] === V[i]) j++; const s0 = i * G, s1 = j * G, step = rt.lay(rt.motw, (s0 + s1) / 2) > 0.5 ? 3200 : V[i] <= 50 ? 1800 : 4200; S.push([Math.max(70, s0 + 4), V[i], !i || cc(s0 - 40) !== cc(s0 + 40)]); for (let s = s0 + step; s < s1 - 700; s += step) S.push([s, V[i], false]); i = j; }
    for (const q of rt.seams || []) if (!q.out) { const s = q.s + 230, v = this.at(s); if (s < rt.len - 200 && !S.some((e) => Math.abs(e[0] - s) < 350)) S.push([s, v, false]); } S.sort((a, b) => a[0] - b[0]);
  }
  at(s) { return this.V[Math.max(0, Math.min(this.n - 1, Math.round(s / G)))]; }
  _town(rt, s) { return rt.village(s) > 0.3 || rt.urb(s) > 0.5; }
  _law(rt, s, w, cc) {
    const L = lawOf(cc), town = this._town(rt, s), mot = rt.lay(rt.motw, s) > 0.5, div = rt.lay(rt.divd, s) > 0.5;
    if (w?.ramp && !mot) { let k = 1e-5; for (let u = -40; u <= 60; u += 10) k = Math.max(k, Math.abs(rt.curvature(s + u))); const v = Math.max(40, Math.min(80, Math.floor(Math.sqrt(3 / k) * 3.6 / 10) * 10)); return MPH.has(cc) ? Math.round(v / M / 5) * 5 * M : v; }
    if (mot) return L[0]; if (town) return div ? (cc === 'TR' ? (rt.lay(rt.lan, s) > 2.4 ? 82 : 70) : MPH.has(cc) ? 40 * M : L[3] + 20) : L[3]; return div ? L[1] : L[2];
  }
  // is it the general limit of that kind of road? (Britain signs that with a stripe instead of a number)
  plain(rt, s, v) { return this.cc(s) === 'GB' && Math.abs(v - this._law(rt, s, null, 'GB')) < 1 && v > 50 * M; }
}
