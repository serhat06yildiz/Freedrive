// Time that passes and weather. Both only change numbers (sky colours, light, fog, wetness, snow); nothing is rebuilt for them.
import * as THREE from 'three';
import { WX } from './look.js';
import { getJson } from './route-data.js';

const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, lerp = (a, b, t) => a + (b - a) * t, R = Math.PI / 180;
export const WEATHER = {      // cloud: how covered, gloom: how much sun is lost, rain, snow (falling), fog
  acik: { ad: 'Clear', cloud: 0, gloom: 0, rain: 0, snow: 0, fog: 0 }, parcali: { ad: 'Partly cloudy', cloud: 0.35, gloom: 0.12, rain: 0, snow: 0, fog: 0 }, bulutlu: { ad: 'Cloudy', cloud: 0.8, gloom: 0.7, rain: 0, snow: 0, fog: 0.12 },
  yagmur: { ad: 'Rain', cloud: 1, gloom: 0.88, rain: 0.8, snow: 0, fog: 0.4 }, saganak: { ad: 'Downpour', cloud: 1, gloom: 1, rain: 1.3, snow: 0, fog: 0.6, storm: 1 }, sis: { ad: 'Fog', cloud: 0.95, gloom: 0.82, rain: 0, snow: 0, fog: 1 }, kar: { ad: 'Snow', cloud: 1, gloom: 0.75, rain: 0, snow: 1, fog: 0.5 },
};
const code = (c) => (c <= 1 ? 'acik' : c === 2 ? 'parcali' : c === 3 ? 'bulutlu' : c === 45 || c === 48 ? 'sis' : (c >= 71 && c <= 77) || c === 85 || c === 86 ? 'kar' : c === 65 || c === 82 || c >= 95 ? 'saganak' : c >= 51 ? 'yagmur' : 'bulutlu');

// ---------------------------------------------------------------- one set of light values between two others
const col = (v) => (v && v.isColor ? v : new THREE.Color(v)), mixC = (a, b, f) => col(a).clone().lerp(col(b), f);
const full = (M, T) => ({ ...T, ...M, sky: { cloudS: T.sky.cloudS || T.sky.cloudC.clone().multiplyScalar(0.4), ...T.sky, ...(M.sky || {}) }, bloom: M.bloom ?? 0.5, sat: M.sat ?? T.sat ?? 1, glowW: M.glowW ?? 0, dir: M.dir });
function mixSet(a, b, f) {
  const o = {}; for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const x = a[k] ?? b[k], y = b[k] ?? a[k]; if (k === 'dir' || k === 'sunDir') o[k] = x; else if (k === 'sky') { o.sky = {}; for (const q of Object.keys(x)) { const u = x[q], v = y[q] ?? u; o.sky[q] = u.isColor ? mixC(u, v, f) : lerp(u, v, f); } }
    else if (Array.isArray(x)) o[k] = x.map((v, i) => (i === x.length - 1 ? lerp(v, y[i], f) : mixC(v, y[i], f))); else if (k === 'sunCol' || k === 'fog') o[k] = mixC(x, y, f); else o[k] = typeof x === 'number' ? lerp(x, y, f) : x;
  } return o;
}

export class Atmos {
  constructor(TOD, MOOD) {
    this.TOD = TOD; this.MOOD = MOOD; this.time = 'day'; this.hour = 15; this.lat = 39; this.lon = 33; this.pick = 'acik'; this.now = { cloud: 0, gloom: 0, rain: 0, snow: 0, fog: 0, storm: 0 }; this.wet = 0; this.white = 0; this.goal = WEATHER.acik; this.n = 0; this.d = 0; this.sun = new THREE.Vector3(0.5, 0.8, -0.6); this.dir = this.sun.clone(); this.lightK = 1; this.temp = null; this.flash = 0; this.F = {};
    for (const k of ['day', 'dusk', 'night']) this.F[k] = [TOD[k], full(MOOD.coast[k], TOD[k]), full(MOOD.stone[k], TOD[k])]; this._live();
  }
  get live() { return this.time === 'flow' || this.time === 'real'; }
  // where the sun stands (x = west, z = north) and what that makes of the light
  _sun() {
    const d = new Date(), doy = this.time === 'real' ? (d - new Date(d.getFullYear(), 0, 0)) / 864e5 : 128, dec = -23.44 * Math.cos(2 * Math.PI * (doy + 10) / 365) * R, H = (this.hour - 12.9 + (this.lon - 33) / 15) * 15 * R, p = this.lat * R;
    const up = Math.sin(p) * Math.sin(dec) + Math.cos(p) * Math.cos(dec) * Math.cos(H), e = -Math.cos(dec) * Math.sin(H), n = Math.cos(p) * Math.sin(dec) - Math.sin(p) * Math.cos(dec) * Math.cos(H); this.sun.set(-e, up, n).normalize(); this.el = Math.asin(this.sun.y) / R;
  }
  _live() {
    this._sun(); const el = this.el, up = el > 2; const f = up ? 1 - ss(3, 21, el) : 1 - ss(-9, 1.5, el), [a, b] = up ? [this.F.day, this.F.dusk] : [this.F.dusk, this.F.night]; this.d = up ? f : 1 - f; this.n = up ? 0 : f;
    [this.TOD.live, this.MOOD.coast.live, this.MOOD.stone.live] = a.map((x, i) => mixSet(x, b[i], f));
    const day = el > -3.5; this.lightK = day ? ss(-3, 2.5, el) : ss(-4, -9, -Math.abs(el)) + ss(4, 9, -el); this.lightK = Math.min(1, this.lightK); if (day) { this.dir.copy(this.sun); this.dir.y = Math.max(this.dir.y, 0.075); } else this.dir.set(0.5, 0.62, -0.45); this.dir.normalize(); this.mixKey = f + (up ? 1 : 3);
  }
  setTime(m) { this.time = m; if (m === 'flow') this.hour = 16.2; if (m === 'real') { const d = new Date(); this.hour = d.getHours() + d.getMinutes() / 60; } if (this.live) this._live(); else { this.n = m === 'night' ? 1 : 0; this.d = m === 'dusk' ? 1 : 0; this.lightK = 1; } }
  setWeather(k, quick) { this.pick = k; this.temp = null; if (WEATHER[k]) this.goal = WEATHER[k]; else if (k === 'degisken') { this.goal = WEATHER.parcali; this.left = 60; } else if (k === 'canli' && !this.guest) this.ask(true); if (quick) this.quick = 1.2; }
  // the real weather at the place on the map
  async ask(force) { if (this.guest) return;      // (in somebody else's room he looks out of the window)
    const key = this.lat.toFixed(1) + this.lon.toFixed(1); if (!force && this.asked && this.asked.key === key && Date.now() - this.asked.t < 9e5) return; this.asked = { key, t: Date.now() };
    try { const d = await getJson(`https://api.open-meteo.com/v1/forecast?latitude=${this.lat.toFixed(2)}&longitude=${this.lon.toFixed(2)}&current=temperature_2m,weather_code,cloud_cover,wind_speed_10m`, { timeout: 9000 }), c = d.current; if (this.pick !== 'canli' || !c) return; this.goal = { ...WEATHER[code(c.weather_code)] }; if (c.weather_code < 45) { const k = c.cloud_cover / 100; this.goal.cloud = k; this.goal.gloom = ss(0.5, 1, k) * 0.7; } this.temp = Math.round(c.temperature_2m); this.wind = c.wind_speed_10m; this.failed = false; }
    catch { if (this.pick === 'canli') { this.goal = WEATHER.parcali; this.failed = true; } }
  }
  name() { const G = this.goal; return (this.temp !== null ? this.temp + '° ' : '') + (G.ad || ''); }
  // -> true when the light has to be worked out again
  step(dt, running) {
    let ch = false; this.t = ((this.t || 0) + dt) % 3600;
    if (this.pick === 'degisken' && !this.guest && running && (this.left -= dt) < 0) { this.left = 150 + Math.random() * 260; const L = ['acik', 'parcali', 'parcali', 'bulutlu', 'yagmur', 'yagmur', 'saganak', 'sis'], k = L[Math.floor(Math.random() * L.length)]; if (WEATHER[k] !== this.goal) { this.goal = WEATHER[k]; this.said = true; } }
    if (this.pick === 'canli' && !this.guest && running && (this.askT = (this.askT || 0) - dt) < 0) { this.askT = 60; this.ask(); }
    this.quick = Math.max(0, (this.quick || 0) - dt); const k = Math.min(1, dt * (this.quick > 0 ? 4 : 0.07)), N = this.now; for (const q in N) { const g = this.goal[q] || 0, e = g - N[q]; if (Math.abs(e) > 0.002) { N[q] += e * k + Math.sign(e) * Math.min(Math.abs(e), dt * 0.004); ch = true; } else N[q] = g; }
    const qk = this.quick > 0 ? 40 : 1; this.wet += Math.max(-dt * qk / 90, Math.min(dt * qk / 25, Math.min(1, N.rain * 1.4) - this.wet)); this.white += Math.max(-dt * qk / 200, Math.min(dt * qk / 60, Math.min(1, N.snow * 1.1) - this.white));
    if (this.live) { this.hour = this.sync ? (this.sync.h + (performance.now() - this.sync.at) / 1000 / (this.time === 'real' ? 3600 : 150)) % 24 : this.time === 'real' ? new Date().getHours() + new Date().getMinutes() / 60 + new Date().getSeconds() / 3600 : (this.hour + dt * (running ? 1 / 150 : 0)) % 24; if ((this.lt = (this.lt || 0) + dt) > 0.4) { this.lt = 0; this._live(); ch = true; } }
    // lightning
    this.flash *= Math.exp(-dt * 7); this.bolt = 0; if (N.storm > 0.6 && (this.next = (this.next ?? 9) - dt) < 0) { this.next = 9 + Math.random() * 22; this.flash = 1; this.bolt = 0.4 + Math.random() * 2.6; ch = true; } if (this.flash > 0.02) ch = true;
    WX.wxA.value.set(this.wet, this.white, (1 - N.gloom) * (0.25 + 0.75 * Math.min(1, N.cloud * 2 + 0.25)) * (1 - this.n), this.t); WX.wxB.value.y = 0.5 + 0.9 * Math.max(N.rain * 0.8, N.storm, N.snow * 0.4) + (this.wind || 0) / 60;
    return ch;
  }
  // what clouds, rain and fog do to the light of the hour. u: the sky's uniforms
  tint(u, scene, base, grade) {
    const N = this.now, g = N.gloom, grey = this._g ??= new THREE.Color(), dull = (c, k, dark) => { const l = (c.r * 0.3 + c.g * 0.5 + c.b * 0.2) * dark; c.lerp(grey.setRGB(l * 0.97, l, l * 1.05), k); };
    if (N.cloud > 0.01) { u.cloud.value = lerp(u.cloud.value, 0.93, N.cloud); u.cloudC.value.multiplyScalar(1 - 0.42 * g); }
    if (g > 0.01) { for (const k of ['cTop', 'cMid', 'cHz', 'cHor', 'cloudC', 'cloudS']) dull(u[k].value, g * 0.85, 1 - 0.32 * g); dull(scene.fog.color, g * 0.8, 1 - 0.12 * g); u.fogC.value.copy(scene.fog.color); u.glow.value *= 1 - g; u.stars.value *= Math.max(0, 1 - 1.3 * g) ** 2; u.moonA.value *= 1 - g; }
    base.sun *= (1 - 0.88 * g * (1 - 0.45 * this.n)) * (this.live ? this.lightK : 1); base.hemi *= 1 + g * (0.35 + 0.3 * this.n); if (grade) grade.uniforms.sat.value *= 1 - 0.22 * g;
    if (this.flash > 0.02) { base.hemi += this.flash * 3; u.cMid.value.addScalar(this.flash * 0.35); }
    WX.wxH.value.copy(scene.fog.color); WX.wxS.value.copy(u.cMid.value).lerp(u.cloudC.value, 0.3 + 0.4 * N.cloud).multiplyScalar(0.75);
  }
  get dark() { return Math.min(1, this.n + this.d * 0.75 + this.now.gloom * 0.55 + this.now.fog * 0.3); }
  get grip() { return 1 - 0.2 * Math.min(1, this.wet) - 0.42 * this.white; }
}

// ---------------------------------------------------------------- rain: streaks in a box that travels with the camera
export class Rain {
  constructor(scene, n = 1100) {
    const P = new Float32Array(n * 6), E = new Float32Array(n * 2); for (let i = 0; i < n; i++) { const x = Math.random(), y = Math.random(), z = Math.random(); P.set([x, y, z, x, y, z], i * 6); E[i * 2 + 1] = 1; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('e', new THREE.BufferAttribute(E, 1)); this.n = n;
    this.mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, uniforms: { cam: { value: new THREE.Vector3() }, vel: { value: new THREE.Vector3() }, t: { value: 0 }, k: { value: 0 }, c: { value: new THREE.Color() } },
      vertexShader: `attribute float e; uniform vec3 cam, vel; uniform float t; varying float a; void main(){ vec3 B = vec3(26., 15., 26.); vec3 w = position * B; w.y -= t * (15. + fract(position.x * 91.) * 6.); w.xz += vec2(1.7, .8) * t; vec3 p = mod(w - cam, B) - B * .5; p.y += 2.; vec3 v = vec3(1.7, -17., .8) - vel; p += v * e * .034; a = (1. - e * .7) * smoothstep(0.7, 3., length(p)); gl_Position = projectionMatrix * viewMatrix * vec4(p + cam, 1.); }`,
      fragmentShader: `uniform vec3 c; uniform float k; varying float a; void main(){ gl_FragColor = vec4(c, a * k * .5);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n }` });
    this.mesh = new THREE.LineSegments(g, this.mat); this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 20; this.mesh.userData.noTod = true; scene.add(this.mesh); this.last = new THREE.Vector3();
  }
  update(dt, camera, k, color, vx, vz) { this.mesh.visible = k > 0.02; if (!this.mesh.visible) return; const u = this.mat.uniforms; u.t.value = (u.t.value + dt) % 600; u.k.value = Math.min(1.2, k); u.cam.value.copy(camera.position); u.vel.value.set(vx, 0, vz); u.c.value.copy(color).multiplyScalar(1.5).addScalar(0.05); this.mesh.geometry.setDrawRange(0, 2 * Math.round(this.n * Math.min(1, k))); }
}

// ---------------------------------------------------------------- lamps in the dark: glow around them, light on the road, their long reflections on wet asphalt
export class Lamps {
  constructor(scene, n = 260) {
    const q = new THREE.PlaneGeometry(1, 1), g = this.g = new THREE.InstancedBufferGeometry(); g.index = q.index; g.setAttribute('position', q.attributes.position); this.n = n;
    this.A = new Float32Array(n * 4); this.B = new Float32Array(n * 4); this.C = new Float32Array(n * 4); for (const [k, a] of [['iA', this.A], ['iB', this.B], ['iC', this.C]]) { const b = new THREE.InstancedBufferAttribute(a, 4); b.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, b); }
    // iA: place, kind (0 glow, 1 pool on the ground, 2 mirrored in a wet road); iB: size x, y, direction x, z; iC: colour, slope (0: height over the road, where the glow ends)
    const m = new THREE.ShaderMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, uniforms: { fog: { value: 900 }, hz: { value: 0.3 }, co: { value: 1 } },
      vertexShader: `attribute vec4 iA, iB, iC; varying vec2 u, sz; varying vec3 c; varying float k, hh; varying vec2 wp; uniform float fog, hz, co; void main(){ u = position.xy; k = iA.w; sz = iB.xy; vec3 w = iA.xyz; hh = 9.; if (iA.w < .5 || iA.w > 2.5) { vec4 v = viewMatrix * vec4(w, 1.); float d = -v.z, z = 1. + min(d, 110.) * .011; if (iA.w < .5 && co > .9) z *= 1.7 + hz * 1.3; v.xy += position.xy * iB.xy * z; if (iC.w > 0.) hh = position.y * iB.y * z / iC.w; v.z += min(1.2, d * .1); c = iC.rgb * exp(-d / fog); gl_Position = projectionMatrix * v; } else { vec2 f = iB.zw, r = vec2(f.y, -f.x); float a = position.y + .5; w.xz += r * position.x * iB.x * (iA.w > 1.5 ? .8 + a * .9 : 1.) + f * a * iB.y; w.y += iC.w * a * iB.y; c = iC.rgb * exp(-distance(cameraPosition, w) / fog); gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.); gl_Position.z -= .0004 * gl_Position.w; } wp = w.xz; }`,
      fragmentShader: `varying vec2 u, wp, sz; varying vec3 c; varying float k, hh; uniform float hz, co;
        float h(vec2 p){ return fract(sin(dot(mod(p, 289.), vec2(12.9898, 78.233))) * 43758.5453); }
        float n(vec2 p){ vec2 i = floor(p), f = fract(p); f *= f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1., 0.)), f.x), mix(h(i + vec2(0., 1.)), h(i + 1.), f.x), f.y); }
        void main(){ float a; if (k < .5) { float r = length(u) * 2., e = max(0., 1. - r), w = step(.3, c.b / (c.r + .01)), q = pow(e, 2.6) + .7 * exp(-r * r * 60.), f = e * e * (.34 + .55 * hz) / (1. + r * r * 30.) + .8 * exp(-r * r * 190.) + (1. + 6. * w) * exp(-r * r * 900.) + .35 * w * e * exp(-abs(u.y) * 190.) * exp(-abs(u.x) * 9.); a = mix(q, f, step(.9, co)) * smoothstep(-1.05, -.1, hh); }
          else if (k > 2.5) {      // a street lamp: the white-hot head, a few fine rays, a wide halo in the haze and the cone of light hanging under it
            float r = length(u) * 2., e = max(0., 1. - r); a = 9. * co * exp(-r * r * 1500.) + .5 * exp(-r * r * 90.) + hz * .5 * e * e / (1. + r * r * 26.);
            vec2 q = abs(u); float y = exp(-q.y * 260.) * exp(-q.x * 15.) + exp(-abs(q.x - q.y * 1.73) * 210.) * exp(-r * 13.); a += co * .42 * y * e; if (u.y < 0.) a += hz * .17 * smoothstep(-u.y * .62 + .012, -u.y * .2, q.x) * smoothstep(-.5, -.06, u.y) * smoothstep(0., -.03, u.y); } else if (k < 1.5) { float y = u.y + .5; a = exp(-u.x * u.x * mix(60., 14., y)) * smoothstep(0., .12, y) * pow(max(0., 1. - y), 1.4); }
          else {      // a rough wet road shows no picture of the lamp, only its light drawn out towards the eye: strongest where the mirror image would lie, ragged from the ripples, stronger in the puddles
            float y = u.y + .5, m = y / .34; a = exp(-u.x * u.x * 19.) * m * m * exp(2. - 2. * m) * smoothstep(1., .5, y); a *= (.74 + .52 * n(vec2(u.x * sz.x * 2.2, y * sz.y * 5.))) * (.55 + .8 * smoothstep(.35, .75, n(wp * .42))); }
          gl_FragColor = vec4(c * a, 1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n }` });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 12; this.mesh.userData.noTod = true; m.userData.fx = true; scene.add(this.mesh); this.i = 0;
  }
  _put(x, y, z, kind, sx, sy, dx, dz, r, g, b, sl) { const i = this.i; if (i >= this.n) return; this.A.set([x, y, z, kind], i * 4); this.B.set([sx, sy, dx, dz], i * 4); this.C.set([r, g, b, sl], i * 4); this.i++; }
  begin(gy = 0) { this.i = 0; this.gy = gy; }      // gy: the road where the eye is
  // a vehicle's four lamps. th: heading, sl: slope of the road along it
  car(x, y, z, th, len, wid, sl, cam, on, wet, brake = 1, pool = true, own = false, slA = sl) {      // slA: slope of the 20 m ahead of it
    const f = [Math.sin(th), Math.cos(th)], r = [f[1], -f[0]], dx = cam.x - x, dz = cam.z - z, D = Math.hypot(dx, dz) || 1, face = (f[0] * dx + f[1] * dz) / D, hw = wid / 2 - 0.3, hy = len > 7 ? 0.9 : 0.68;
    for (const front of [true, false]) { const k = front ? Math.max(0, face) : Math.max(0, -face); if (k < 0.05) continue; const e = (front ? 1 : -1) * len / 2; for (const s of [-1, 1]) { const px = x + f[0] * e + r[0] * hw * s, pz = z + f[1] * e + r[1] * hw * s, py = y + sl * e, a = on * (0.35 + 0.65 * k) * (front ? 1 : 0.5 * brake), nf = ss(6, 26, D); const c = front ? [1.5 * a, 1.35 * a, 1.05 * a] : [1.3 * a, 0.1 * a, 0.06 * a]; this._put(px, py + hy, pz, 0, front ? 2.4 : 1.5, front ? 2.4 : 1.5, 0, 0, ...c.map((v) => v * nf), hy); if (wet > 0.05 && D < 170 && !own) this._mirror(px, y + sl * e, pz, hy, cam, y, 0.5 + 0.011 * D, c, wet * (front ? 0.3 : 0.26), f, sl); }
      if (own && !front && wet > 0.02) this._mirror(x + f[0] * e, y + sl * e, z + f[1] * e, hy, cam, y, 2.7, [1.3 * on * brake, 0.07 * on * brake, 0.04 * on * brake], wet * 0.028 * k, f, sl); }      // his own car, seen from close by: one faint red sheen, not two beams
    if (pool && D < 260) this._put(x + f[0] * len * 0.5, y + sl * len * 0.5 + 0.05, z + f[1] * len * 0.5, 1, 7, 20, f[0], f[1], 0.2 * on, 0.18 * on, 0.13 * on, slA);
  }
  // light of a lamp hy above a wet road, drawn out from under it towards the eye
  _mirror(x, y, z, hy, cam, y0, w, c, k, f, sl) { const dx = cam.x - x, dz = cam.z - z, D = Math.hypot(dx, dz) || 1, at = D * hy / (hy + Math.max(0.6, cam.y - y0)); if (D > 12) k *= 1 - ss(0.14, 0.2, Math.abs(this.gy - y) / D); if (k < 0.002) return;      // a car on the leg of a hairpin above or below shares no wet road with the eye
    this._put(x, y + 0.05, z, 2, w, Math.min(46, at / 0.34), dx / D, dz / D, c[0] * k, c[1] * k, c[2] * k, D < 12 ? sl * (f[0] * dx + f[1] * dz) / D : Math.max(-0.13, Math.min(0.13, (this.gy - y) / D))); }
  haze(k, core) { const u = this.mesh.material.uniforms; u.hz.value = k; u.co.value = core; }
  // a street lamp (sodium): on: how dark it is, hz: how much hangs in the air
  street(x, y, z, on, hz) { const s = 9 + 7 * hz; this._put(x, y, z, 3, s, s, 0, 0, 1.0 * on, 0.58 * on, 0.23 * on, 0); }
  glow(x, y, z, r, g, b, s) { this._put(x, y, z, 0, s, s, 0, 0, r, g, b, 0); }
  end(fog) { this.g.instanceCount = this.i; this.mesh.visible = this.i > 0; this.mesh.material.uniforms.fog.value = fog; for (const k of ['iA', 'iB', 'iC']) { const a = this.g.attributes[k]; a.clearUpdateRanges(); a.addUpdateRange(0, this.i * 4); a.needsUpdate = true; } }
}
