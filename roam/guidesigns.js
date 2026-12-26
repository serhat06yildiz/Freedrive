// The direction signs of free roam: which way each arm of a main junction leads and how far it is. guide.js finds out where the roads
// go; here the signs get their place at the roadside and their picture. A sign stands on two posts beside the road where there is room for it, and in town,
// on wide roads and where a house or a slope is in the way it hangs from a mast over the right-hand lane.
import * as THREE from 'three';
import { Guide, along } from './guide.js';
import { text } from './highway.js';
import { up } from './brand.js';
import { MPH } from './limits.js';

const turn = (a) => Math.atan2(Math.sin(a), Math.cos(a)), CLS = ['', 'tertiary', 'secondary', 'primary', 'trunk', 'motorway'];
const GREEN = ['#0d6b3c', '#fff'], BLUE = ['#1c4f9e', '#fff'], YELLOW = ['#f3c21b', '#15171a'], WHITE = ['#f1f1ec', '#15171a'];
// colours of a country: [on a motorway, on any other main road, on the smallest ones]
const LOOK = { DE: [BLUE, YELLOW, YELLOW], FR: [BLUE, GREEN, WHITE], GB: [BLUE, GREEN, WHITE], IE: [BLUE, GREEN, WHITE], NL: [BLUE, BLUE, BLUE], CH: [GREEN, BLUE, WHITE], PL: [BLUE, GREEN, GREEN], HU: [BLUE, GREEN, WHITE], NO: [BLUE, YELLOW, YELLOW], US: [GREEN, GREEN, GREEN], CA: [GREEN, GREEN, GREEN], AU: [GREEN, GREEN, GREEN], NZ: [GREEN, GREEN, GREEN], KR: [GREEN, GREEN, GREEN], ES: [BLUE, WHITE, WHITE] };
const look = (cc, r) => (LOOK[cc] || [GREEN, BLUE, BLUE])[r === 5 ? 0 : r > 1 ? 1 : 2];
const ROW = 88, PAD = 24, ARM = 92, PX = 150;      // pixels: a line, the margin, the column of the arrow, a metre

export class GuideSigns {
  constructor(cy, rt) { this.cy = cy; this.rt = rt; this.G = rt.guide ??= new Guide(rt); this.g = new THREE.Group(); cy.group.add(this.g); this.T = new Map(); this.t = 0; this.ox = rt.ox; this.oz = rt.oz; }
  dispose() { this.g.removeFromParent(); for (const L of this.T.values()) for (const s of L) this._hide(s); this.T.clear(); }
  get all() { return [...this.T.values()].flat(); }

  update(x, z, dt, ms) {
    const rt = this.rt; if (this.ox !== rt.ox || this.oz !== rt.oz) { this.ox = rt.ox; this.oz = rt.oz; for (const s of this.all) if (s.m) s.m.position.set(s.X - rt.ox, s.y, s.Z - rt.oz); }
    this.G.work(ms); if ((this.t -= dt) > 0) return; this.t = 0.25; const X = x + rt.ox, Z = z + rt.oz;
    // the block the car will be in some way on is worked out ahead of time
    const v = Math.hypot(...rt.v); if (v > 4) { const m = rt.pl.from([-(X + rt.v[0] / v * 3600), Z + rt.v[1] / v * 3600]); this.G.at(m[0], m[1]); }
    for (const [T, L] of this.T) if (rt.T.get(T.key) !== T) { for (const s of L) this._hide(s); this.T.delete(T); }
    // (an exit of a fast road gets a second, smaller one where it begins)
    let one = false; for (const T of rt.want) if (T.s === 4 && !this.T.has(T) && (T.e < 600 || this._closed(T))) { const l = this.G.of(T); if (!l || one) continue; const L = []; for (const q of l) { const s = this._place(q); if (s) L.push(s); const x = q.r > 3 && !q.ramp && q.G.find((g) => Math.abs(g.code) === 0.5); if (x) { const e = this._place({ ...q, G: [x] }, true); if (e && (!s || s.m0 > e.m0 + 90)) L.push(e); } } this.T.set(T, L); one = l.length > 0; }
    // pictures only for those near enough to be read; one new one at a time
    let b = null, bd = 1e9; for (const L of this.T.values()) for (const s of L) { const d = Math.hypot(s.X - X, s.Z - Z); if (s.m) { if (d > s.far + 220) this._hide(s); } else if (d < s.far && d < bd) { bd = d; b = s; } } if (b) this._show(b);
  }

  // are the squares round it there, too? (their roads may run where a post would stand)
  _closed(T) { for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if ((this.rt.T.get((T.i + a) + '/' + (T.j + b))?.s ?? 0) < 4) return false; return true; }

  // ---------------------------------------------------------------- a place for it
  // the road of the detailed map at a fixed point, for traffic going in direction h: { r, i, back, d }
  _on(X, Z, h, cls, ramp) {
    const rt = this.rt, x = X - rt.ox, z = Z - rt.oz, ci = Math.floor(x / 48), cj = Math.floor(z / 48); let b = null, bd = 28;
    for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) for (const q of rt.cells2.get((ci + u) * 100003 + cj + v) || []) { const a = Math.abs(turn(q.r.th[q.i] - h)), back = a > Math.PI / 2; if ((back ? Math.PI - a : a) > 0.5 || (back && q.r.one)) continue; const d = Math.hypot(q.x - x, q.z - z) + (q.r.cls === cls ? 0 : 14) + (!!q.r.ramp === !!ramp ? 0 : 8); if (d < bd) { bd = d; b = { r: q.r, i: q.i, back, d }; } } return b;
  }
  // is another road there? (not the one it stands at)
  _clash(x, z, y, r, m) { const ci = Math.floor(x / 48), cj = Math.floor(z / 48); for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) for (const q of this.rt.cells2.get((ci + u) * 100003 + cj + v) || []) if (q.r !== r && !q.tn && Math.abs(q.y - y) < 4 && Math.hypot(q.x - x, q.z - z) < Math.hypot(q.w + m, 4)) return true; return false; }
  // is there a bridge over it?
  _under(x, z, y, m) { const ci = Math.floor(x / 48), cj = Math.floor(z / 48); for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) for (const q of this.rt.cells2.get((ci + u) * 100003 + cj + v) || []) if (q.y > y + 2.8 && q.y < y + 11 && Math.hypot(q.x - x, q.z - z) < q.w + m) return true; return false; }
  _place(q, last = false) {
    const rt = this.rt, city = rt.city, room = q.back[q.back.length - 1][2], p0 = along(q.back, Math.min(room, 60)), town = city.w(p0[0] - rt.ox, p0[1] - rt.oz), D = last ? 26 : q.r === 5 ? (q.ramp ? 90 : 320) : q.ramp ? 60 : q.r === 4 ? 190 : town > 0.4 ? 70 : q.r === 1 ? 75 : 120, k = last ? 1.6 : q.r === 5 && !q.ramp ? 2.2 : q.r === 4 && !q.ramp ? 1.8 : 1.55, F = layout(q, rt, this, town > 0.4 && q.r < 4 ? 4 : 5), w = F.w / PX * k, h = F.h / PX * k; let best = null, bc = 40;
    for (let n = 0; n < 15; n++) {
      const m = D + (n % 2 ? 1 : -1) * Math.ceil(n / 2) * (q.r >= 4 ? 16 : 9); if (m < (last ? 12 : 34) || m > room - 14) continue; const p = along(q.back, m), o = this._on(p[0], p[1], p[2], CLS[q.r], q.ramp); if (!o) continue; const { r, i } = o; if (i < 1 || i > r.x.length - 2) continue; const T = r.th[i] + (o.back ? Math.PI : 0), c = Math.cos(T), s = Math.sin(T), hw = r.hw, y = r.y[i], P = (e) => [r.x[i] - c * e, r.z[i] + s * e]; if (r.br[i] || r.tn[i] || r.tn[i + 1] || r.tn[i - 1] || this._under(r.x[i], r.z[i], y, 5)) continue;
      // street trees and lamps (City.build puts them there) before it would hide it
      const rs = o.back ? 1 : -1; let hid = 0; if (town > 0.4) for (let u = 0; u < 5; u++) { const j = i + rs * u; if (j < 0 || j >= r.x.length) break; if (j % 4 === 2 && ((j >> 2) % 2 ? 1 : -1) === rs && u < 4) hid += 2.2; const t = j - (o.back ? 0 : 1), f = t < 0 ? 1 : Math.sin(((r.x[t] + rt.ox) * 0.7 + (r.z[t] + rt.oz) * 1.3 + rs) * 127.1 + 311.7) * 43758.5453; if (f - Math.floor(f) < 0.3) hid += [3, 3, 3, 2, 1][u]; } const base = Math.ceil(n / 2) * 0.7 + hid;
      // beside the road
      if (hw < 6.6 && town < 0.4) { let ok = true, lo = 1e9, hi = -1e9; for (const e of [hw + 0.8, hw + 0.8 + w / 2, hw + 0.8 + w]) { const [x, z] = P(e), g = rt.ground(x, z, 4) - y; lo = Math.min(lo, g); hi = Math.max(hi, g); if (city.blocked(x + rt.ox, z + rt.oz, 0.7) || this._clash(x, z, y, r, 0.4) || rt.cover(x, z)[5] > 0.5) { ok = false; break; } } if (ok && hi < 1.2 && lo > -4.5 && base < bc) { bc = base; best = { e: hw + 0.8 + w / 2, lo, b: Math.max(1.75, hi + 1.1), arm: false }; } }
      // from a mast
      if (base + 9 < bc || (town >= 0.4 && base < bc) || (hw >= 6.6 && base < bc)) { const [x, z] = P(hw + 0.85), g = rt.ground(x, z, 4) - y; if (!city.blocked(x + rt.ox, z + rt.oz, 0.35) && !this._clash(x, z, y, r, -0.2) && g < 2.5) { bc = base + (town >= 0.4 || hw >= 6.6 ? 0 : 9); best = { e: Math.max(hw - w / 2 + 0.3, Math.min(0, hw - w / 2)), pole: hw + 0.85, lo: Math.min(0, g), b: 5.35, arm: true }; } }
      if (best && !best.at) { best.at = [r.x[i], y, r.z[i], T]; best.m0 = m; } if (bc < 1.5) break;
    }
    if (!best) return null; return { q, F, w, h, k, ...best, X: best.at[0] + rt.ox, Z: best.at[2] + rt.oz, y: best.at[1], far: q.r === 5 ? 900 : q.r === 4 ? 700 : town > 0.4 ? 420 : 560, m: null };
  }
  // the number of the road at a point of it, from the detailed map
  ref(q, mot) {
    const rt = this.rt, p = rt.pl.from([-q[0], q[1]]), Z = 14, T = rt.squareAt(p[0], p[1]); if (!T || !T.refs) return ''; void Z; let b = '', bd = 15;
    for (const o of T.refs) for (let i = 1; i < o.line.length; i++) { const [a, c] = [o.line[i - 1], o.line[i]], ux = c[0] - a[0], uz = c[1] - a[1], t = Math.min(1, Math.max(0, ((q[0] - a[0]) * ux + (q[1] - a[1]) * uz) / (ux * ux + uz * uz || 1))), d = Math.hypot(a[0] + ux * t - q[0], a[1] + uz * t - q[1]); if (d < bd && Math.abs(Math.sin(Math.atan2(ux, uz) - q[2])) < 0.5) { bd = d; b = o.ref; } }
    const L = b.split(/[;,]/).map((s) => s.trim()).filter((s) => s && s.length < 8); return (mot && L.find((s) => /^[AOM]/i.test(s))) || L.find((s) => !/^E/.test(s)) || L[0] || '';
  }

  // ---------------------------------------------------------------- its picture, one piece of geometry with the posts
  _show(s) {
    const { F, w, h, k } = s, c = document.createElement('canvas'); c.width = F.w; c.height = F.h + 8; paint(c.getContext('2d'), F); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    const P = [], N = [], U = [], steel = [0.5, 3 / (F.h + 8)], v0 = 8 / (F.h + 8), quad = (V, uv) => { const a = new THREE.Vector3(...V[1]).sub(new THREE.Vector3(...V[0])), b = new THREE.Vector3(...V[2]).sub(new THREE.Vector3(...V[0])), n = a.cross(b).normalize(); for (const i of [0, 1, 2, 0, 2, 3]) { P.push(...V[i]); N.push(n.x, n.y, n.z); U.push(...(uv ? uv[i] : steel)); } };
    const box = (x0, x1, y0, y1, z0, z1) => { quad([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]]); quad([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]]); quad([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]]); quad([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]]); quad([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]]); quad([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]]); };
    const x0 = s.e - w / 2, x1 = s.e + w / 2, b = s.b; quad([[x0, b, 0.05], [x1, b, 0.05], [x1, b + h, 0.05], [x0, b + h, 0.05]], [[0, v0], [1, v0], [1, 1], [0, 1]]); box(x0, x1, b, b + h, -0.03, 0.04);
    if (s.arm) { const r = 0.13 * k; box(s.pole - r, s.pole + r, s.lo - 0.6, b + h * 0.78 + 0.15, -0.2 - 2 * r, -0.2); for (const f of [0.22, 0.78]) box(x0 + w * 0.12, s.pole, b + h * f - 0.09, b + h * f + 0.09, -0.22, -0.04); } else for (const u of [x0 + w * 0.2, x1 - w * 0.2]) box(u - 0.06 * k, u + 0.06 * k, s.lo - 0.6, b + h - 0.1, -0.16, -0.03);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
    const m = s.m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 0.3, roughness: 0.55 })); m.position.set(s.X - this.rt.ox, s.y, s.Z - this.rt.oz); m.rotation.y = s.at[3] + Math.PI; m.castShadow = !!this.cy.opt.shadows; m.receiveShadow = true; this.g.add(m);
  }
  _hide(s) { if (!s.m) return; this.g.remove(s.m); s.m.geometry.dispose(); s.m.material.map.dispose(); s.m.material.dispose(); s.m = null; }
}

// ---------------------------------------------------------------- the face of a sign
let probe = null; const FONT = (px) => `700 ${px}px Overpass, "Helvetica Neue", Arial, sans-serif`;
// what stands on it and how large it has to be
function layout(q, rt, S, most) {
  const cc = rt.lands[0]?.[1] || '', mi = MPH.has(cc), C = look(cc, q.r); probe ??= document.createElement('canvas').getContext('2d'); probe.font = FONT(56); const G = []; let w = 0, h = 16;
  // in town there is less time to read: the nearer places go first
  const L = q.G.map((g) => g.L.slice()); for (let n = L.reduce((s, l) => s + l.length, 0); n > most; n--) { const l = L.filter((l) => l.length > 1).sort((a, b) => (a[0].kind === 'town' || a[0].kind === 'city') - (b[0].kind === 'town' || b[0].kind === 'city') || b[0].km - a[0].km)[0]; if (!l) break; l.shift(); }
  for (const [i, g] of q.G.entries()) {
    const R = L[i].map((l) => ({ name: up(l.name), km: String(Math.max(1, Math.round(mi ? l.km / 1.609344 : l.km))) })), ref = S.ref(g.q, g.mot), c = g.mot && q.r !== 5 ? look(cc, 5) : C; for (const r of R) { r.w = probe.measureText(r.name).width; r.k = probe.measureText(r.km).width; }
    const box = ref ? probe.measureText(ref).width * 0.68 + 26 : 0, under = R.length > 1 && box < ARM + 6, x = ref && !under ? box + 18 : 0; R.forEach((r, i) => { w = Math.max(w, r.w + r.k + 44 + (i ? 0 : x)); }); const H = R.length * ROW + 14; G.push({ code: g.code, R, ref, box, under, x, c, y: h, h: H, right: g.code > 0 }); h += H + 8;
  }
  w = Math.min(840, Math.max(300, w)) + ARM + PAD * 2; return { G, w: Math.round(w), h: Math.round(h + 8), c: C };
}
function round(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
function paint(g, F) {
  const { w, h, c } = F; g.fillStyle = '#70777d'; g.fillRect(0, 0, w, h + 8); g.fillStyle = c[1] === '#fff' ? '#eef0f1' : '#222529'; g.fillRect(0, 0, w, h); g.fillStyle = c[0]; round(g, 7, 7, w - 14, h - 14, 14); g.fill();
  F.G.forEach((q, n) => {
    if (n) { g.fillStyle = c[1]; g.fillRect(7, q.y - 6, w - 14, 5); } if (q.c !== c) { g.fillStyle = '#fff'; round(g, 16, q.y + 3, w - 32, q.h - 6, 12); g.fill(); g.fillStyle = q.c[0]; round(g, 21, q.y + 8, w - 42, q.h - 16, 9); g.fill(); }
    const ink = q.c[1], ax = q.right ? w - PAD - ARM / 2 : PAD + ARM / 2, ay = q.y + q.h / 2 - (q.ref && q.under ? 26 : 0), left = q.right ? PAD + 6 : PAD + ARM + 14, end = q.right ? w - PAD - ARM - 14 : w - PAD - 6; arrow(g, ax, ay, q.code, ink, q.ref && q.under ? 0.86 : 1);
    if (q.ref) { const bx = q.under ? ax - q.box / 2 : left, by = q.under ? q.y + q.h - 62 : q.y + (q.h - 14) / q.R.length / 2 + 7 - 25; g.strokeStyle = ink; g.lineWidth = 4; round(g, bx + 2, by + 2, q.box - 4, 46, 8); g.stroke(); text(g, q.ref, bx + q.box / 2, by + 27, 38, 'center', ink); }
    q.R.forEach((r, i) => { const y = q.y + 7 + ROW * (i + 0.5) + 4, x = left + (i ? 0 : q.x), room = end - x - r.k - 26; text(g, r.name, x, y, 56, 'left', ink, 700, room); text(g, r.km, end, y, 56, 'right', ink); });
  });
}
function arrow(g, x, y, code, ink, k) { g.save(); g.translate(x, y); g.rotate(code * Math.PI / 2); g.scale(k, k); g.fillStyle = ink; g.beginPath(); for (const [i, [a, b]] of [[-7, 34], [-7, -8], [-25, 10], [-25, -8], [0, -34], [25, -8], [25, 10], [7, -8], [7, 34]].entries()) i ? g.lineTo(a, b) : g.moveTo(a, b); g.closePath(); g.fill(); g.restore(); }
