// The country beyond the road: real mountains out to ~65 km, from coarse height tiles. A round mesh, fine near its middle
// and coarse far out, drawn before everything else and from far to near, so it costs one draw call and no depth trouble.
import * as THREE from 'three';
import { SEA } from './scenic.js';
import { floraMat } from './flora.js';
import { HAZEFN, HAZEU } from './look.js';
const NA = 288, NR = 34, R0 = 620, R1 = 66000;
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); }, vn = (x, y) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g), a = hash(i, j), b = hash(i + 1, j), c = hash(i, j + 1), d = hash(i + 1, j + 1); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; };
export const farU = { sun: { value: new THREE.Vector3(0, 1, 0) }, sunC: { value: new THREE.Color(1, 1, 1) }, amb: { value: new THREE.Color(0.4, 0.45, 0.5) }, haze: { value: new THREE.Color(0.7, 0.75, 0.8) }, hz: { value: new THREE.Vector4(900, 0.45, 19000, 1) }, snow: { value: 0 }, ...HAZEU };
export class FarLand {
  constructor(scene, rt, mid, far) {
    this.rt = rt; this.mid = mid; this.far = far; this.scene = scene; this.rad = Float32Array.from({ length: NR }, (_, i) => R0 * (R1 / R0) ** (i / (NR - 1)));
    const idx = []; for (let r = NR - 2; r >= 0; r--) for (let a = 0; a < NA; a++) { const b = (a + 1) % NA, p = r * NA + a, q = r * NA + b, s = p + NA, t = q + NA; idx.push(s, p, t, t, p, q); } const I = new THREE.BufferAttribute(new Uint16Array(idx), 1);
    this.mat = new THREE.ShaderMaterial({ uniforms: farU, vertexColors: true, fog: false, depthFunc: THREE.AlwaysDepth, side: THREE.DoubleSide,
      vertexShader: `varying vec3 vN, vC, vV; varying float vD, vH; void main(){ vN = normal; vC = color; vec4 w = modelMatrix * vec4(position, 1.); vV = w.xyz - cameraPosition; vD = length(vV); vH = w.y; gl_Position = projectionMatrix * viewMatrix * w; gl_Position.z = gl_Position.w * .999996; }`,
      fragmentShader: `uniform vec3 sun, sunC, amb, haze; uniform vec4 hz; uniform float snow; varying vec3 vN, vC, vV; varying float vD, vH;\n${HAZEFN}
        void main(){ vec3 n = normalize(vN); vec3 c = mix(vC, vec3(.8,.85,.92), snow * smoothstep(.5,.85,n.y)); float d = max(dot(n, sun), 0.); c *= amb * (.6 + .4 * n.y) + sunC * d;
        float t = max(0., vD - hz.x), h = 1. - (1. - hz.y) * exp(-t / hz.z * (1.15 - .25 * smoothstep(300., 2200., vH))); vec3 hc = haze * mix(vec3(1.), vec3(.7,.9,1.2), smoothstep(500., 9000., vD) * .9 * hz.w) + hazeGlow(normalize(vV));
        gl_FragColor = vec4(mix(c, hc, clamp(h, 0., 1.)), 1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n }` });
    this.sets = [0, 1].map(() => { const g = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'color']) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(NA * NR * 3), 3)); g.setIndex(I); const m = new THREE.Mesh(g, this.mat); m.frustumCulled = false; m.visible = false; m.renderOrder = -20; m.userData.noTod = true; scene.add(m); return m; });
    this.cur = 0; this.H = new Float32Array(NA * NR); this.job = -1; this.at = null; this.warm = 0;
  }
  dispose() { for (const m of this.sets) { this.scene.remove(m); m.geometry.dispose(); } this.mat.dispose(); }
  shift(dx, dz) { for (const m of this.sets) { m.position.x -= dx; m.position.z -= dz; } if (this.at) { this.at[0] -= dx; this.at[1] -= dz; } if (this.o) { this.o[0] -= dx; this.o[1] -= dz; } }
  h(x, z, r) { const m = this.rt.toMap(x, z), a = r < 26000 ? this.mid.at(m[0], m[1]) : null, b = r > 18000 || a === null ? this.far.at(m[0], m[1]) : null; if (a === null) return b ?? 0; if (b === null) return a; return a + (b - a) * ss(18000, 26000, r); }
  _col(a) {      // heights of one direction, then its slopes and colours once the neighbours are known
    const t = a / NA * Math.PI * 2, s = Math.sin(t), c = Math.cos(t); for (let r = 0; r < NR; r++) { const R = this.rad[r]; this.H[r * NA + a] = this.h(this.o[0] + s * R, this.o[1] + c * R, R); }
  }
  _shade(a) {
    const g = this.sets[1 - this.cur].geometry, P = g.attributes.position.array, N = g.attributes.normal.array, C = g.attributes.color.array, H = this.H, rt = this.rt, t = a / NA * Math.PI * 2, s = Math.sin(t), c = Math.cos(t), al = (a + 1) % NA, ar = (a + NA - 1) % NA;
    for (let r = 0; r < NR; r++) {
      const R = this.rad[r], q = r * NA + a, h = H[q], r1 = Math.min(NR - 1, r + 1), r0 = Math.max(0, r - 1), dr = (H[r1 * NA + a] - H[r0 * NA + a]) / (this.rad[r1] - this.rad[r0]), da = (H[r * NA + al] - H[r * NA + ar]) / (R * 4 * Math.PI / NA);
      let nx = -(dr * s + da * c), nz = -(dr * c - da * s); const l = Math.hypot(nx, 1, nz); nx /= l; nz /= l; const up = 1 / l, X = this.o[0] + s * R, Z = this.o[1] + c * R, sea = h < 0.8;
      P[q * 3] = s * R; P[q * 3 + 1] = (sea ? 0 : Math.max(1, h) - 26 * (1 - ss(700, 1900, R))) + SEA; P[q * 3 + 2] = c * R; N[q * 3] = sea ? 0 : nx; N[q * 3 + 1] = sea ? 1 : up; N[q * 3 + 2] = sea ? 0 : nz;
      const wx = X + rt.ox, wz = Z + rt.oz, n = vn(wx / 700, wz / 700), n2 = vn(wx / 2600 + 9, wz / 2600), med = rt.clim(X, Z).med, wet = rt.wet, tl = rt.tree, dry = Math.max(0, 1 - med - wet); const fl = vn(wx / 210 + 40, wz / 260); let k = [0.25 * med + 0.17 * wet + 0.31 * dry + n * 0.05, 0.29 * med + 0.27 * wet + 0.31 * dry + n * 0.05, 0.14 * med + 0.1 * wet + 0.16 * dry]; const mix = (e, f) => { for (let i = 0; i < 3; i++) k[i] += (e[i] - k[i]) * f; };
      mix([0.42, 0.36, 0.2], ss(0.55, 0.8, fl) * 0.6 * ss(0.95, 0.99, up)); mix([0.09, 0.15, 0.065], ss(0.45, 0.62, n2 * 0.6 + n * 0.4 + wet * 0.3 + med * 0.12 - dry * 0.12) * ss(120, 500, h) * (1 - ss(tl, tl + 500, h)) * 0.85); mix([0.43, 0.4, 0.36], ss(0.9 - 0.1 * wet * rt.away, 0.7 - 0.1 * wet * rt.away, up) * 0.7 + ss(tl + 200, tl + 800, h) * 0.6); mix([0.84, 0.88, 0.94], ss(tl + 750 - 250 * n, tl + 1200, h) * ss(0.45, 0.8, up)); if (sea) k = [0.03, 0.14, 0.24];
      C[q * 3] = k[0]; C[q * 3 + 1] = k[1]; C[q * 3 + 2] = k[2];
    }
  }
  update(x, z, all) {
    if (this.job >= 0 && Math.hypot(x - this.o[0], z - this.o[1]) > 1600) this.job = -1;
    if (this.job < 0) { if (this.at && Math.hypot(x - this.at[0], z - this.at[1]) < 330) return; if (this.at && Math.hypot(x - this.at[0], z - this.at[1]) > 1600) all = true; this.o = [x, z]; this.job = 0; }
    let n = all ? 1e9 : 5; while (n-- > 0 && this.job >= 0) { const j = this.job++; if (j < NA) this._col(j); else if (j < 2 * NA) this._shade(j - NA); else { const m = this.sets[1 - this.cur], old = this.sets[this.cur]; m.position.set(this.o[0], 0, this.o[1]); for (const k of ['position', 'normal', 'color']) m.geometry.attributes[k].needsUpdate = true; m.visible = true; old.visible = false; this.cur = 1 - this.cur; this.at = this.o.slice(); this.job = -1; } }
  }
}

// ---------------------------------------------------------------- towns off the road by night: handfuls of lights
export class TownLights {
  constructor(scene, rt) {
    const P = [], C = [], n = { city: 420, town: 170, suburb: 60, village: 34, hamlet: 10 }, R = { city: 2600, town: 1100, suburb: 700, village: 320, hamlet: 120 }; this.rt = rt; let i = 0;
    for (const p of rt.map ? rt.map.places : []) { const w = rt.toWorld(p.at); if (!R[p.kind]) continue; for (let k = 0; k < n[p.kind] && P.length < 60000; k++, i++) { const a = hash(i, 1) * 6.283, d = Math.sqrt(hash(i, 2)) * R[p.kind] * (0.4 + 0.6 * hash(i, 5)), x = w[0] + Math.cos(a) * d, z = w[1] + Math.sin(a) * d, m = rt.toMap(x, z), f = rt.horizon ? rt.horizon.mid.at(m[0], m[1]) : null; let h = rt.land.at(m[0], m[1]); if (h === null || h < 1) continue; if (f !== null) h = Math.min(h, f + 10); P.push(x, Math.max(1, h) + SEA + 5 + hash(i, 3) * 6, z); const q = hash(i, 4); C.push(...(q < 0.72 ? [1, 0.62, 0.28] : q < 0.93 ? [1, 0.86, 0.66] : [0.7, 0.85, 1])); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); this.u = { k: { value: 0 }, px: { value: 2 }, vis: { value: 9000 } };
    this.mesh = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: this.u, vertexColors: true, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, vertexShader: `uniform float px, vis; varying vec3 c; void main(){ vec4 v = modelViewMatrix * vec4(position, 1.); float d = -v.z; c = color * exp(-d / vis) * smoothstep(120., 320., d); gl_PointSize = px * clamp(700. / d, .75, 2.4); gl_Position = projectionMatrix * v; }`, fragmentShader: `uniform float k; varying vec3 c; void main(){ vec2 p = gl_PointCoord - .5; gl_FragColor = vec4(c * k * max(0., 1. - 4. * dot(p, p)), 1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n }` }));
    this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 11; this.mesh.userData.noTod = true; this.scene = scene; scene.add(this.mesh);
  }
  shift(dx, dz) { this.mesh.position.x -= dx; this.mesh.position.z -= dz; this.mesh.updateMatrixWorld(); }
  update(k, vis, px) { this.mesh.visible = k > 0.03; this.u.k.value = k * 1.6; this.u.vis.value = vis; this.u.px.value = px; }
  dispose() { this.scene.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}

// ---------------------------------------------------------------- grass by the roadside
// One tuft per square of a grid that wraps around the car: only the squares that come into reach are worked out again.
export class Grass {
  constructor(scene, rt, land, dens) {
    this.rt = rt; this.land = land; this.M = dens > 0.9 ? 70 : 50; this.S = 1.25; const M = this.M, n = M * M, pos = [], uv = []; this.scene = scene;
    // a tuft: three cards through one another with real blades on them (the grass of flora.js), coloured like the ground it stands on
    for (let b = 0; b < 3; b++) { const a = b * 1.05 + 0.2, w = 0.5, c = Math.cos(a) * w, s = Math.sin(a) * w, ox = (hash(b, 1) - 0.5) * 0.3, oz = (hash(b, 2) - 0.5) * 0.3; for (const [e, t] of [[-1, 0], [1, 0], [1, 1], [-1, 0], [1, 1], [-1, 1]]) { pos.push(ox + c * e - s * 0.16 * t, t * 0.44, oz + s * e + c * 0.16 * t); uv.push((1.02 + 0.96 * (e * (b % 2 ? -1 : 1) + 1) / 2) / 4, (3.985 - 0.76 * t) / 4); } }
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); this.A = new Float32Array(n * 4); this.C = new Float32Array(n * 4); this.a = new THREE.InstancedBufferAttribute(this.A, 4); this.c = new THREE.InstancedBufferAttribute(this.C, 4); g.setAttribute('iA', this.a); g.setAttribute('iC', this.c); g.instanceCount = n;
    this.u = { t: { value: 0 }, wind: { value: 0.5 }, rad: { value: M * this.S / 2 }, me: { value: new THREE.Vector3() }, sunC: { value: new THREE.Color() }, amb: { value: new THREE.Color() }, snow: { value: 0 }, map: { value: floraMat().map } };
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: this.u, side: THREE.DoubleSide, fog: false, alphaToCoverage: true,
      vertexShader: `attribute vec4 iA, iC; uniform float t, wind, rad; uniform vec3 me; varying vec3 c; varying vec2 u; varying float k, f; void main(){ float d = distance(iA.xz, me.xz), s = iA.w * (1. - smoothstep(rad * .7, rad * .98, d)), tip = position.y / .44; float an = fract(iA.x * 7.13 + iA.z * 3.71) * 6.283; vec3 p = position * vec3(s, s * (.75 + .6 * fract(iA.x * 3.17)), s); p.xz = mat2(cos(an), sin(an), -sin(an), cos(an)) * p.xz; float w = (sin(t * 2.1 + iA.x * .35 + iA.z * .22) + .5 * sin(t * 5.3 + iA.x * 1.1)) * wind * .13 * tip * s; p.x += w; p.z += w * .5; c = iC.rgb; f = iC.a; k = tip; u = uv; gl_Position = projectionMatrix * viewMatrix * vec4(p + iA.xyz, 1.); if (s < .05) gl_Position = vec4(2., 2., 2., 1.); }`,
      fragmentShader: `uniform sampler2D map; uniform vec3 sunC, amb; uniform float snow; varying vec3 c; varying vec2 u; varying float k, f; void main(){ vec4 a = texture2D(map, u); vec2 fw = fwidth(u) * 1024.; a.a *= 1. + .25 * max(0., .5 * log2(max(1., dot(fw, fw)))); a.a = smoothstep(.4, .4 + max(fwidth(a.a), .02), a.a); if (a.a < .01) discard; float l = dot(a.rgb, vec3(.3, .6, .1)); vec3 q = mix(c * l * 4., a.rgb * .7, .2) * (.34 + .6 * k);
        if (f > .5) { vec2 o = floor(u * vec2(76., 84.)); float h = fract(sin(dot(o, vec2(12.99, 78.23))) * 4375.8); q = mix(q, f > 1.5 ? vec3(.6,.045,.02) : vec3(.7,.52,.07), step(.72, h) * step(.45, k)); } q = mix(q, vec3(.8,.85,.92), snow * k); gl_FragColor = vec4(q * (amb + sunC * (.42 + .3 * k)), a.a);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n }` }));
    this.mesh.frustumCulled = false; this.mesh.userData.noTod = true; this.mesh.renderOrder = 1; scene.add(this.mesh); this.i0 = null;
  }
  dispose() { this.scene.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
  shift(dx, dz) { for (let i = 0; i < this.A.length; i += 4) { this.A[i] -= dx; this.A[i + 2] -= dz; } this.a.needsUpdate = true; this.i0 -= dx / this.S; this.j0 -= dz / this.S; }
  _cell(i, j) {
    const M = this.M, S = this.S, q = (((j % M) + M) % M) * M + (((i % M) + M) % M), rt = this.rt, wi = i + rt.ox / S, wj = j + rt.oz / S, x = (i + 0.1 + 0.8 * hash(wi, wj)) * S, z = (j + 0.1 + 0.8 * hash(wj, wi + 3)) * S; rt.clim(x, z); const cl = vn((x + rt.ox) / 5.3, (z + rt.oz) / 5.3); if (cl + 0.25 * rt.wet + 0.12 * rt.med < 0.22) { this.A[q * 4] = x; this.A[q * 4 + 1] = -99; this.A[q * 4 + 2] = z; this.A[q * 4 + 3] = 0; return; }
    const y = rt.ground(x, z), a = rt.hit.a, w = rt.hit.w, o = rt.o, c = this._c ??= [0, 0, 0], real = y - SEA; let s = 0;
    if (a > w + 0.9 && rt.hit.sea < 0.12 && real > 1.1 && o[5] < 0.3 && !(rt.village(rt.hit.s) > 0.02 && a < w + 34) && !rt.inTunnel(rt.hit.s, 6)) { const up = 1 / Math.hypot((rt.ground(x + 2, z) - y) / 2, 1, (rt.ground(x, z + 2) - y) / 2); rt.road(x, z); s = up < 0.8 ? 0 : (rt.mown || 1) * (0.5 + 0.62 * hash(wi + 7, wj)) * ss(0.22, 0.5, cl + 0.25 * rt.wet + 0.12 * rt.med - 0.06 * (1 - ss(1, 4, a - w))) * (1 - ss(1500, 2100, real)); if (s > 0) { this.land._tint(x, z, y, up, 0, 0.1, 0, 0, a, c); } }
    this.A.set([x, y - 0.04, z, s], q * 4); const f = hash(wi + 1, wj + 5) < 0.035 * (rt.med + rt.wet) ? (hash(wi, wj + 9) < 0.5 ? 1 : 2) : 0, g = 0.75 + 0.5 * hash(wi + 2, wj); this.C.set([c[0] * 0.92 * g, c[1] * 1.12 * g, c[2] * 0.8 * g, f], q * 4);
  }
  update(x, z, dt, ms, wx, light) {
    const M = this.M, i1 = Math.floor(x / this.S - M / 2), j1 = Math.floor(z / this.S - M / 2); this.u.t.value = (this.u.t.value + dt) % 600; this.u.me.value.set(x, 0, z); Object.assign(this.u.wind, { value: wx.wind }); this.u.snow.value = wx.snow; this.u.sunC.value.copy(light.sun); this.u.amb.value.copy(light.amb);
    if (this.i0 === null || Math.abs(i1 - this.i0) > M || Math.abs(j1 - this.j0) > M) { this.i0 = i1; this.j0 = j1; this.q = []; for (let i = 0; i < M; i++) for (let j = 0; j < M; j++) this.q.push(i1 + i, j1 + j); }
    while (this.i0 !== i1) { const d = Math.sign(i1 - this.i0), i = d > 0 ? this.i0 + M : this.i0 - 1; for (let j = 0; j < M; j++) this.q.push(i, this.j0 + j); this.i0 += d; } while (this.j0 !== j1) { const d = Math.sign(j1 - this.j0), j = d > 0 ? this.j0 + M : this.j0 - 1; for (let i = 0; i < M; i++) this.q.push(this.i0 + i, j); this.j0 += d; }
    const t = performance.now(); let n = 0; this.p ??= 0; while (this.p < this.q.length) { const i = this.q[this.p], j = this.q[this.p + 1]; this.p += 2; if (i >= this.i0 && i < this.i0 + M && j >= this.j0 && j < this.j0 + M) { this._cell(i, j); n++; } if ((n & 15) === 15 && performance.now() - t > ms) break; }
    if (this.p >= this.q.length) { this.q.length = 0; this.p = 0; } if (n) { this.a.needsUpdate = true; this.c.needsUpdate = true; }
  }
}
