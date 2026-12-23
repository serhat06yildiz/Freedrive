// Advertising space in the game's world: the backs and sides of lorries, buses, and roads crossing overhead. For now it carries the game's own
// posters. All of them are in one picture and share one material, so an advert costs no picture change; a real one is a new entry in POSTERS.
// Meter counts how often an advert was really seen, the way the trade counts it: for a second at a stretch, half of it on the screen, at least
// 1.5 % of the screen large. The count stays on this device; nothing is sent.
import * as THREE from 'three';
import { NAME } from './brand.js';

const W = 2048, H = 1024;
// where each format lies in the picture [x, y, w, h], by poster
const RECT = {
  side: [0, 1, 2].map((c) => [0, 250 * c, 1200, 248]),          // lorry sides and bridges, 4.84 : 1
  bus: [0, 1].map((c) => [600 * c, 752, 598, 188]),             // 3.18 : 1
  tail: [0, 1, 2].map((c) => [1204 + (c % 2) * 422, (c >> 1) * 458, 420, 456]),      // rear doors, 0.92 : 1
  rear: [[1626, 458, 420, 290]],                                // rear window of a bus, 1.45 : 1
  flat: [0, 1, 2].map((c) => [20 + 60 * c, 952, 40, 40]),       // the bare ground colour
};
const POSTERS = [
  { base: '#0f3a44', ink: '#ffffff', mark: '#ff8a1f', big: [NAME.toLocaleUpperCase('en')], small: 'Kendi sokağında sür', road: true },
  { base: '#ffc31f', ink: '#1a1a1a', mark: '#1a1a1a', big: ['BURASI SENİN', 'REKLAMIN'], high: ['BURASI', 'SENİN', 'REKLAMIN'], small: NAME + ' reklam alanı' },
  { base: '#a8231c', ink: '#ffffff', mark: '#ffd36b', big: ['ACELE ETME,', 'MANZARA KAÇAR'], high: ['ACELE', 'ETME,', 'MANZARA', 'KAÇAR'], small: NAME },
];
const FONT = (px, it = true) => `${it ? 'italic ' : ''}900 ${px}px "Exo 2", system-ui, "Segoe UI", Roboto, Arial, sans-serif`;

function fit(g, t, w, px) { g.font = FONT(px); const m = g.measureText(t).width; if (m > w) g.font = FONT(px = px * w / m); return px; }
function poster(g, [x, y, w, h], P, f) {
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); g.fillStyle = P.base; g.fillRect(0, 0, w, h);
  const tall = f === 'tail', wide = f === 'side' || f === 'bus', L = tall ? w * 0.07 : h * 0.16, tw = tall ? w * 0.86 : f === 'rear' ? w * 0.88 : P.road ? w * 0.6 : w * 0.92;
  if (P.road) {      // a road running to the horizon, and the sun
    const cx = tall || f === 'rear' ? w * 0.5 : w * 0.82, hy = tall ? h * 0.36 : f === 'rear' ? h * 0.3 : h * 0.34, r = tall ? w * 0.2 : h * 0.26;
    g.fillStyle = P.mark; g.beginPath(); g.arc(cx, hy, r, Math.PI, 0); g.fill(); g.fillStyle = 'rgba(255,255,255,.16)'; g.fillRect(wide ? w * 0.64 : 0, hy, w, 2);
    const yb = tall ? h * 0.5 : f === 'rear' ? h * 0.42 : h, k = tall || f === 'rear' ? w * 0.3 : h * 0.75; g.fillStyle = '#081f25'; g.beginPath(); g.moveTo(cx - 4, hy); g.lineTo(cx + 4, hy); g.lineTo(cx + k, yb); g.lineTo(cx - k, yb); g.fill();
    g.fillStyle = '#fff'; for (const [a, b] of [[0.12, 0.26], [0.38, 0.58], [0.74, 1]]) { const ya = hy + (yb - hy) * a, yc = hy + (yb - hy) * b, e = k * 0.035; g.beginPath(); g.moveTo(cx - e * a, ya); g.lineTo(cx + e * a, ya); g.lineTo(cx + e * b + 1, yc); g.lineTo(cx - e * b - 1, yc); g.fill(); }
  } else if (tall) { g.fillStyle = P.mark; g.fillRect(L, h * 0.14, w * 0.2, h * 0.022); }
  g.textBaseline = 'alphabetic'; g.fillStyle = P.ink; const big = tall && P.high || P.big, n = big.length, top = tall ? (P.road ? h * 0.52 : h * 0.2) : f === 'rear' ? h * (P.road ? 0.44 : 0.12) : h * 0.1, room = (tall ? h * 0.8 : h * 0.72) - top, px = Math.min(room / n / 1.02, tall ? h * 0.23 : h), S = Math.min(...big.map((t) => fit(g, t, tw, px)));
  let ty = top + (room - S * n * 1.02) / 2; g.font = FONT(S); for (const t of big) { ty += S * 1.02; g.fillText(t, L, ty - S * 0.2); }
  fit(g, P.small, tw, tall ? h * 0.075 : h * 0.15); g.fillStyle = P.road ? P.mark : P.ink; g.fillText(P.small, L, tall ? h * 0.9 : h * 0.9);
  // everybody has to be able to tell that it is an advert
  const q = tall ? h * 0.042 : h * 0.085; g.font = FONT(q, false).replace('900', '700'); g.globalAlpha = 0.85; g.textAlign = 'right'; g.fillStyle = P.ink; g.fillText('Reklam', w - q * 0.9, q * 1.7); g.restore();
}

let shown = true, cv = null, tex = null, mat = null; const BOARDS = [];
function paint() {
  const g = cv.getContext('2d'), k = cv.width / W; g.setTransform(k, 0, 0, k, 0, 0); g.fillStyle = '#777'; g.fillRect(0, 0, W, H);
  for (const f of Object.keys(RECT)) RECT[f].forEach((R, c) => { const P = POSTERS[c]; if (f === 'flat' || !shown) { g.fillStyle = shown ? P.base : '#e9ebec'; g.fillRect(R[0] - 6, R[1] - 6, R[2] + 12, R[3] + 12); } else poster(g, R, P, f); });
  tex.needsUpdate = true;
}
export function adMat(env, small) {
  if (!mat) {
    cv = document.createElement('canvas'); cv.width = small ? W / 2 : W; cv.height = small ? H / 2 : H; tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; paint();
    mat = new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.1, metalness: 0.1, roughness: 0.5, envMap: env || null, envMapIntensity: 0.6 });
    document.fonts?.load?.(FONT(40)).then(paint).catch(() => {});      // the typeface may still be on its way
  } return mat;
}
export function showAds(on) { shown = on; if (cv) paint(); for (const b of BOARDS) b.o.visible = on; }

// ---------------------------------------------------------------- where they hang
// quads from the four corners a b c d (anticlockwise from outside, a at the bottom left) and a rectangle of the picture
class Quads {
  constructor() { this.p = []; this.n = []; this.u = []; }
  add(a, b, c, d, [x, y, w, h], i = 3) {
    const U = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], V = [d[0] - a[0], d[1] - a[1], d[2] - a[2]], N = [U[1] * V[2] - U[2] * V[1], U[2] * V[0] - U[0] * V[2], U[0] * V[1] - U[1] * V[0]], l = Math.hypot(...N) || 1, u0 = (x + i) / W, u1 = (x + w - i) / W, v0 = 1 - (y + h - i) / H, v1 = 1 - (y + i) / H;
    for (const [P, u, v] of [[a, u0, v0], [b, u1, v0], [c, u1, v1], [a, u0, v0], [c, u1, v1], [d, u0, v1]]) { this.p.push(...P); this.n.push(N[0] / l, N[1] / l, N[2] / l); this.u.push(u, v); }
  }
  // the poster as large as it fits on the face, the bare ground colour on what is left
  face(a, b, c, d, f, i) {
    const R = RECT[f][i], w = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), h = Math.hypot(d[0] - a[0], d[1] - a[1], d[2] - a[2]), A = R[2] / R[3], at = (s, t) => [0, 1, 2].map((k) => a[k] + (b[k] - a[k]) * s + (d[k] - a[k]) * t), F = RECT.flat[i]; let s = 0, t = 0;
    if (w / h > A) { s = (1 - h * A / w) / 2; for (const [p, q] of [[0, s], [1 - s, 1]]) if (s > 0.004) this.add(at(p, 0), at(q, 0), at(q, 1), at(p, 1), F); } else { t = (1 - w / A / h) / 2; for (const [p, q] of [[0, t], [1 - t, 1]]) if (t > 0.004) this.add(at(0, p), at(1, p), at(1, q), at(0, q), F); }
    const q = [at(s, t), at(1 - s, t), at(1 - s, 1 - t), at(s, 1 - t)]; this.add(...q, R); return { f, c: i, q };
  }
  geo() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2)); return g; }
}
// the box of a lorry (x: half its width, z0 rear, z1 front): both sides and the doors; [geometry, faces]
export function adBox(x, z0, z1, y0, y1, c) {
  const Q = new Quads(), F = RECT.flat[c], S = [Q.face([x, y0, z1], [x, y0, z0], [x, y1, z0], [x, y1, z1], 'side', c), Q.face([-x, y0, z0], [-x, y0, z1], [-x, y1, z1], [-x, y1, z0], 'side', c), Q.face([x, y0, z0], [-x, y0, z0], [-x, y1, z0], [x, y1, z0], 'tail', c)];
  Q.add([-x, y0, z1], [x, y0, z1], [x, y1, z1], [-x, y1, z1], F); Q.add([-x, y1, z1], [x, y1, z1], [x, y1, z0], [-x, y1, z0], F); Q.add([-x, y0, z0], [x, y0, z0], [x, y0, z1], [-x, y0, z1], F); return [Q.geo(), S];
}
// a bus: film over the rear window, and on a city bus over the rear half of the side windows too
export function adBus(city, c) {
  const Q = new Quads(), zr = city ? -5.985 : -6.19, lean = city ? 0.062 : 0.055, w = 0.94, y0 = city ? 1.62 : 1.78, y1 = y0 + w * 2 / 1.45, S = [Q.face([w, y0, zr], [-w, y0, zr], [-w, y1, zr + lean], [w, y1, zr + lean], 'rear', 0)];
  if (city) { const x = 1.302, X = 1.262, a = -0.75, b = -5.5, y = 1.12, h = 1.49; S.push(Q.face([x, y, a], [x, y, b], [X + 0.012, y + h, b], [X + 0.012, y + h, a], 'bus', c % 2), Q.face([-x, y, b], [-x, y, a], [-X - 0.012, y + h, a], [-X - 0.012, y + h, b], 'bus', c % 2)); } return [Q.geo(), S];
}
// Roads crossing overhead on a route: a panel on the parapet that faces the driver, none closer than 600 m to the last
export function overs(rt) {
  if (rt._overs) return rt._overs; const A = []; for (const r of rt.others || []) if (r.hw > 3 && r.cls !== 'service') for (const m of r.meet || []) if (m.how === 'over' && m.sin > 0.5) A.push([m.s, r, m]); A.sort((a, b) => a[0] - b[0]);
  const O = rt._overs = []; let last = -1e9; for (const a of A) if (a[0] - last > 600 && !rt.inTunnel(a[0], 20)) { O.push(a); last = a[0]; } return O;
}
export function hang(cy, grp, rt, [s, r, m], k) {
  const t = rt.heading(s), T = [Math.sin(t), Math.cos(t)], L = [T[1], -T[0]], i = Math.min(r.x.length - 2, Math.max(0, Math.floor(m.i))), th = r.th[i], D = [Math.sin(th), Math.cos(th)], cr = D[0] * L[0] + D[1] * L[1]; if (Math.abs(cr) < 0.5) return;
  // the place on that road that is over the middle of the driver's own side
  const half = rt.half(s, -1), own = rt.sec(s, {}).mh > 0.6, p = rt.pos(s), dx = r.x[i] - p[0], dz = r.z[i] - p[1], b = ((own ? -half / 2 : 0) - dx * L[0] - dz * L[1]) / cr, w = Math.min(10.6, (own ? half : half * 2) * 0.96), h = w / (1200 / 248), sg = D[1] * T[0] - D[0] * T[1] < 0 ? 1 : -1, N = [D[1] * sg, -D[0] * sg], off = r.hw + 0.86;
  if (w < 5) return; const f = i + b / 8, j = Math.min(r.x.length - 2, Math.max(0, Math.floor(f))), e = Math.min(1, Math.max(0, f - j)), X = r.x[j] + (r.x[j + 1] - r.x[j]) * e, Z = r.z[j] + (r.z[j + 1] - r.z[j]) * e, y = r.y[j] + (r.y[j + 1] - r.y[j]) * e - 0.2;
  const o = new THREE.Group(), Q = new Quads(), c = k % 3, S = [Q.face([-w / 2, -h / 2, 0.1], [w / 2, -h / 2, 0.1], [w / 2, h / 2, 0.1], [-w / 2, h / 2, 0.1], 'side', c)]; o.position.set(X + N[0] * off, y, Z + N[1] * off); o.rotation.y = Math.atan2(N[0], N[1]);
  const back = new THREE.Mesh(new THREE.BoxGeometry(w + 0.16, h + 0.16, 0.16), cy.mats.post), face = new THREE.Mesh(Q.geo(), adMat()); o.add(back, face); o.userData.c = [o.position.x, o.position.z]; o.userData.ads = S.map((q) => ({ ...q, f: 'over' })); o.visible = shown; grp.add(o); BOARDS.push({ o, s }); return o;
}

// ---------------------------------------------------------------- what was seen
const KEY = 'fd-ads', SHARE = 0.015, HOLD = 1, AGAIN = 5, STEP = 0.1;
export const FORMATS = { tail: 'tır ve kamyon arkası', side: 'tır ve kamyon yanı', bus: 'otobüs yanı', rear: 'otobüs arkası', over: 'üst geçit' };
export class Meter {
  constructor(saved) { this.v = saved && saved.f ? saved : { t: 0, f: {} }; this.acc = 0; this.keep = 0; this.m = new THREE.Matrix4(); this.p = new THREE.Vector4(); this.q = new THREE.Vector3(); this.see = new Map(); }
  reset() { this.v = { t: 0, f: {} }; this.see.clear(); }
  // how much of a face is on the screen: [share of the face, share of the screen]
  look(q, world, cam) {
    const m = this.m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).multiply(world), P = q.map((c) => { this.p.set(c[0], c[1], c[2], 1).applyMatrix4(m); return [this.p.x, this.p.y, this.p.z, this.p.w]; });
    let n = 0; for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) { const s = (i + 0.5) / 6, t = (j + 0.5) / 4, v = [0, 1, 3].map((k) => (P[0][k] * (1 - s) + P[1][k] * s) * (1 - t) + (P[3][k] * (1 - s) + P[2][k] * s) * t); if (v[2] > 0.1 && Math.abs(v[0]) < v[2] && Math.abs(v[1]) < v[2]) n++; } if (!n) return [0, 0];
    let A = P; for (const f of [(v) => v[3] - 0.1, (v) => v[3] + v[0], (v) => v[3] - v[0], (v) => v[3] + v[1], (v) => v[3] - v[1]]) { const B = []; for (let i = 0; i < A.length; i++) { const a = A[i], b = A[(i + 1) % A.length], x = f(a), y = f(b); if (x >= 0) B.push(a); if (x * y < 0) { const t = x / (x - y); B.push(a.map((v, k) => v + (b[k] - v) * t)); } } A = B; if (A.length < 3) return [0, 0]; }
    let a = 0; for (let i = 0; i < A.length; i++) { const p = A[i], r = A[(i + 1) % A.length]; a += p[0] / p[3] * (r[1] / r[3]) - r[0] / r[3] * (p[1] / p[3]); } return a <= 0 ? [0, 0] : [n / 24, a / 8];      // (a face turned away runs the other way round)
  }
  // traffic: vehicles with .obj.root; returns true when there is something new to keep
  tick(dt, cam, traffic) {
    this.v.t += dt; this.acc += dt; this.keep += dt; if (this.acc < STEP) return false; const st = this.acc; this.acc = 0; const L = []; for (const c of traffic || []) if (c.obj?.root.userData.ads) L.push(c.obj.root); for (let i = BOARDS.length; i--;) { let o = BOARDS[i].o; while (o.parent) o = o.parent; if (o.isScene) L.push(BOARDS[i].o); else if ((BOARDS[i].n = (BOARDS[i].n || 0) + 1) > 100) BOARDS.splice(i, 1); }
    const now = this.v.t; for (const o of L) {
      if (this.q.setFromMatrixPosition(o.matrixWorld).distanceToSquared(cam.position) > 3600) continue;
      for (const a of o.userData.ads) { const [on, sc] = this.look(a.q, o.matrixWorld, cam), S = this.see; let e = S.get(a); if (on >= 0.5 && sc >= SHARE) { if (!e) S.set(a, e = { t: 0, n: false, last: now }); e.t += st; e.last = now; const F = this.v.f[a.f] ??= [0, 0]; if (e.n) F[1] += st; else if (e.t >= HOLD) { e.n = true; F[0]++; F[1] += e.t; this.last = a; } } else if (e) { if (!e.n) e.t = 0; if (now - e.last > AGAIN) S.delete(a); } }
    }
    if (this.keep > 10) { this.keep = 0; if (this.see.size > 200) this.see.clear(); return true; } return false;
  }
  get total() { return Object.values(this.v.f).reduce((s, f) => s + f[0], 0); }
  text() {
    const min = this.v.t / 60, n = this.total; if (!n) return min < 1 ? 'Henüz sayılacak kadar sürüş yok.' : `${Math.round(min)} dakikada görülen reklam yok.`;
    const each = Object.keys(FORMATS).filter((f) => this.v.f[f]?.[0]).sort((a, b) => this.v.f[b][0] - this.v.f[a][0]).map((f) => `${FORMATS[f]} ${this.v.f[f][0]}`).join(', '); return `${min < 10 ? min.toFixed(1).replace('.', ',') : Math.round(min)} dakika sürüşte ${n} görülme (${each}).${min >= 5 ? ` Saatte yaklaşık ${Math.round(n / min * 60)}.` : ''}`;
  }
}
export const ADKEY = KEY;
