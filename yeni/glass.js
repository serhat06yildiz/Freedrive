// The glass of the car as a thing that keeps what lands on it. A small picture (the windscreen above, both side windows below) is painted on, not redrawn:
// a raindrop is stamped into it once and stays, heavy ones run and take others along, a flake sticks, melts and leaves its drop, and the wiper wipes it all
// out of the picture. The output pass only looks the glass up, so a windscreen full of rain costs hardly more than a dry one.
import * as THREE from 'three';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), rnd = Math.random, PI = Math.PI;
export const WS = 1.64, SS = 1.23, V0 = 0.6885;      // metres across the picture: windscreen, one side window; where the side windows begin
const WA = 1.86, WD = 1.05;      // how far a wiper swings, and how long there and back takes
const toUV = (p, x, y, o) => { if (!p) { o[0] = x / WS + 0.5; o[1] = y / WS + 0.004; o[2] = 1 / WS; } else { o[0] = x * 0.5 / SS + (p > 1 ? 0.5 : 0); o[1] = V0 + y * 0.5 / SS; o[2] = 0.5 / SS; } return o; };

const VS = 'attribute vec4 f, h; varying vec2 q; varying vec4 k; void main(){ q = position.xy; k = h; float c = cos(h.x), s = sin(h.x); vec2 p = position.xy * f.zw; gl_Position = vec4((f.xy + vec2(c * p.x - s * p.y, s * p.x + c * p.y)) * 2. - 1., 0., 1.); }';
class Batch {      // small quads, all in one go. f: place and half size; h: turn, seed, strength, kind
  constructor(n, mat) { const g = this.g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); this.F = new Float32Array(n * 4); this.H = new Float32Array(n * 4); for (const [k, a] of [['f', this.F], ['h', this.H]]) { const b = new THREE.InstancedBufferAttribute(a, 4); b.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, b); } this.n = n; this.i = 0; this.o = new THREE.Mesh(g, mat); this.o.frustumCulled = false; this.t = [0, 0, 0]; }
  put(p, x, y, rx, ry, turn, seed, a, kind = 0) { if (this.i >= this.n) return; const t = toUV(p, x, y, this.t), i = this.i++ * 4; this.F[i] = t[0]; this.F[i + 1] = t[1]; this.F[i + 2] = rx * t[2]; this.F[i + 3] = ry * t[2]; this.H[i] = turn; this.H[i + 1] = seed; this.H[i + 2] = a; this.H[i + 3] = kind; }
  flush(r, cam) { if (!this.i) return; this.g.instanceCount = this.i; for (const k of ['f', 'h']) { const a = this.g.attributes[k]; a.clearUpdateRanges(); a.addUpdateRange(0, this.i * 4); a.needsUpdate = true; } r.render(this.o, cam); this.i = 0; }
}
const mat = (fragmentShader, o = {}, vertexShader = VS) => new THREE.ShaderMaterial({ vertexShader, fragmentShader, depthTest: false, depthWrite: false, transparent: true, side: THREE.DoubleSide, blending: THREE.CustomBlending, ...o });
const KEEP = { blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.SrcAlphaFactor };      // what is there is multiplied by what is drawn
const DROP = { blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor, blendEquationAlpha: THREE.MaxEquation };

export class Glass {
  constructor(renderer) {
    this.r = renderer; this.cam = new THREE.Camera(); const T = (n) => new THREE.WebGLRenderTarget(n, n, { depthBuffer: false, generateMipmaps: false }); this.P = T(1024); this.D = T(1024); this.S = T(512);      // drops that sit still; what moves; snow and dust
    const drop = 'varying vec2 q; varying vec4 k; void main(){ float a = atan(q.y, q.x), r = length(q) * (1. + .09 * sin(a * 2. + k.y * 40.) + .06 * sin(a * 3. + k.y * 90.)); if (r > 1.) discard; gl_FragColor = vec4(q * .5 + .5, 0., min(1., (1. - r) * 1.75) * k.z); }';
    this.drops = new Batch(260, mat(drop, DROP)); this.run = new Batch(300, mat(drop, DROP));
    this.rub = new Batch(300, mat('varying vec2 q; varying vec4 k; void main(){ gl_FragColor = vec4(1., 1., 1., smoothstep(.55, 1., length(q))); }', KEEP));
    this.snow = new Batch(420, mat(`varying vec2 q; varying vec4 k; float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); } float n(vec2 p){ vec2 i = floor(p), f = fract(p); f *= f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1., 0.)), f.x), mix(h(i + vec2(0., 1.)), h(i + 1.), f.x), f.y); }
      void main(){ float r = length(q) + (n(q * 2.6 + k.y * 50.) - .5) * .7; float a = smoothstep(1., .35, r) * smoothstep(1., .8, length(q)) * k.z; gl_FragColor = k.w < .5 ? vec4(1., 0., 0., a) : vec4(0., 1., 0., a); }`, { blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor }));
    // the stretch of glass a blade has gone over since the last picture: wiped, but for the thin lines where the rubber no longer fits
    const sec = 'attribute vec2 h; varying vec2 k; void main(){ k = h; gl_Position = vec4(position.xy * 2. - 1., 0., 1.); }', H1 = 'float h1(float x){ return fract(sin(x * 127.1) * 43758.5453); } float n1(float x){ float i = floor(x), f = fract(x); f *= f * (3. - 2. * f); return mix(h1(i), h1(i + 1.), f); }';
    const fan = (m) => { const g = new THREE.BufferGeometry(), N = 11; g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 2 * 2 * 3), 3)); g.setAttribute('h', new THREE.BufferAttribute(new Float32Array(N * 2 * 2 * 2), 2)); const I = []; for (let w = 0; w < 2; w++) for (let i = 0; i < N - 1; i++) { const a = w * N * 2 + i * 2; I.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } g.setIndex(I); const o = new THREE.Mesh(g, m); o.frustumCulled = false; return o; }; this.N = 11;
    this.wipeP = fan(mat('varying vec2 k; ' + H1 + ' void main(){ float l = smoothstep(.8, .96, n1(k.x * 150.)) * .62; gl_FragColor = vec4(1., 1., 1., l); }', KEEP, sec));
    this.wipeS = fan(mat('varying vec2 k; ' + H1 + ' void main(){ float l = smoothstep(.86, .98, n1(k.x * 60. + 7.)) * .5; float w = smoothstep(.84, .97, n1(k.x * 150.)) * .8; gl_FragColor = vec4(l, .72, w, 1.); }', KEEP, sec));
    this.film = fan(mat('varying vec2 k; ' + H1 + ' void main(){ float a = n1(k.x * 210.), b = n1(k.x * 88. + 5.); gl_FragColor = vec4(.5, .5 + (a - .5) * .9 * k.y, k.y * (.35 + .65 * b), 0.); }', { blending: THREE.NoBlending, transparent: false }, sec));
    const full = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }', quad = (m) => { const o = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m); o.frustumCulled = false; return o; };
    this.dryP = quad(mat('uniform float k; void main(){ gl_FragColor = vec4(1., 1., 1., k); }', { ...KEEP, uniforms: { k: { value: 1 } } }, full));
    // warm glass melts the snow; near the frame, and where no wiper comes, it stays longer
    this.dryS = quad(mat(`uniform vec4 k; uniform vec3 g; uniform vec2 L; varying vec2 vUv; bool in1(vec2 q, float l){ return length(q) < l && atan(q.y, -q.x) < ${WA.toFixed(2)} && q.y > -.02; } void main(){ float m, e; if (vUv.y < ${V0.toFixed(4)}) { vec2 p = vec2((vUv.x - .5) * ${WS.toFixed(2)}, vUv.y * ${WS.toFixed(2)}); e = min(min(g.y - p.y, g.x - .09 * p.y / g.y - abs(p.x)), p.y); m = in1(p - vec2(.56, -.03), L.x) || in1(p - vec2(-.1, -.03), L.y) ? k.x : k.y; } else { vec2 p = vec2(mod(vUv.x, .5), vUv.y - ${V0.toFixed(4)}) * ${(SS * 2).toFixed(2)}; e = min(g.z - p.y, p.y); m = k.z; } gl_FragColor = vec4(mix(m, k.w, smoothstep(.1, .015, e)), 1., 1., 1.); }`, { ...KEEP, uniforms: { k: { value: new THREE.Vector4(1, 1, 1, 1) }, g: { value: new THREE.Vector3(0.8, 0.8, 0.5) }, L: { value: new THREE.Vector2(0.64, 0.6) } } }, full));
    // the many small beads are always the same ones, a tile of them: each has a moment at which it appears, and a third number in the snow's picture says how long ago the glass was wiped
    this.beads = new THREE.WebGLRenderTarget(512, 512, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 4 });
    this.bead = new Batch(1500, mat('varying vec2 q; varying vec4 k; void main(){ float a = atan(q.y, q.x), r = length(q) * (1. + .1 * sin(a * 2. + k.y * 40.)); if (r > 1.) discard; gl_FragColor = vec4(q * .5 + .5, k.y, min(1., (1. - r) * 1.9)); }', DROP));
    this.fogS = quad(mat('uniform float k; void main(){ gl_FragColor = vec4(0., 0., k, 0.); }', { blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, uniforms: { k: { value: 0 } } }, full));
    this.R = []; this.M = []; this.s = 99; this.T = 1.4; this.th = 0; this.acc = 0; this.slow = 0; this.wet = this.cover = 0; this.hum = 0; this.ticks = 0; this.clear();
  }
  _beads() {      // thrown down at random, none on top of another, and the tile fits on to itself
    const L = [], B = this.bead, r = this.r, t = r.getRenderTarget(), c = new THREE.Color(), a = r.getClearAlpha(); let s = 7; const R = () => (s = (s * 16807) % 2147483647) / 2147483647; for (let i = 0; i < 5200 && L.length < 620; i++) { const q = 0.0062 + 0.0205 * (1 - i / 5200) ** 1.5 * (0.4 + 0.6 * R()), x = R(), y = R(); if (L.every((e) => { const dx = Math.abs(e[0] - x), dy = Math.abs(e[1] - y); return Math.hypot(Math.min(dx, 1 - dx), Math.min(dy, 1 - dy)) > (e[2] + q) * 1.03; })) L.push([x, y, q, 0.04 + 0.92 * R()]); }
    for (const e of L) for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) { const x = e[0] + i, y = e[1] + j; if (x < -e[2] || y < -e[2] || x > 1 + e[2] || y > 1 + e[2] || B.i >= B.n) continue; const k = B.i++ * 4; B.F.set([x, y, e[2], e[2]], k); B.H.set([0, e[3], 1, 0], k); }
    r.getClearColor(c); r.setClearColor(new THREE.Color().setRGB(0.5, 0.5, 1, THREE.LinearSRGBColorSpace), 0); r.setRenderTarget(this.beads); r.clear(); const ac = r.autoClear; r.autoClear = false; B.flush(r, this.cam); r.autoClear = ac; r.setClearColor(c, a); r.setRenderTarget(t);
  }
  clear() { this._beads(); const r = this.r, t = r.getRenderTarget(), c = new THREE.Color(), a = r.getClearAlpha(); r.getClearColor(c); r.setClearColor(0x000000, 0); r.setRenderTarget(this.S); r.clear(); r.setClearColor(new THREE.Color().setRGB(0.5, 0.5, 0, THREE.LinearSRGBColorSpace), 0); for (const k of ['P', 'D']) { r.setRenderTarget(this[k]); r.clear(); } r.setClearColor(c, a); r.setRenderTarget(t); this.R.length = this.M.length = 0; this.wet = this.cover = 0; this.dusty = false; this.busy = false; }
  // pane: the windscreen { h, w } and the side windows { sh }
  fit(pane) { if (this.pane === pane) return; this.pane = pane; this.L = pane.L; this.clear(); }
  angle(s = this.s) { return s < WD ? WA * (0.5 - 0.5 * Math.cos(2 * PI * s / WD)) : 0; }
  _in(x, y) { for (let i = 0; i < 2; i++) { const a = x - (i ? -0.1 : 0.56), b = y + 0.03, r = Math.hypot(a, b); if (r < this.L[i] && r > 0.09) { const t = Math.atan2(b, -a); if (t >= 0 && t < WA) return t; } } return -1; }
  _fan(o, a0, a1, b0 = 1, b1 = 1) {      // both blades, from angle a0 to a1
    const P = o.geometry.attributes.position, H = o.geometry.attributes.h, N = this.N; for (let w = 0; w < 2; w++) { const px = w ? -0.1 : 0.56, l = this.L[w]; for (let i = 0; i < N; i++) { const f = i / (N - 1), t = a0 + (a1 - a0) * f, c = -Math.cos(t), s = Math.sin(t), b = b0 + (b1 - b0) * f; for (let j = 0; j < 2; j++) { const r = j ? l : 0.1, k = w * N * 2 + i * 2 + j; P.setXYZ(k, (px + c * r) / WS + 0.5, (s * r - 0.03) / WS + 0.004, 0); H.setXY(k, r + w * 3, b); } } } P.needsUpdate = H.needsUpdate = true;
  }
  // rain, snow 0..1.3; v: speed over ground; wipe: may the wipers run
  step(dt, rain, snow, v, mist) {
    const fall = rain + snow; this.ticks = 0; if (!this.pane) return; if (fall < 0.02 && mist < 0.3 && this.wet < 0.01 && this.cover < 0.01 && this.s > WD) { if (!this.dusty) this._dust(); this.busy = false; return; }
    this.busy = true; this.acc += Math.min(dt, 0.1); if (this.acc < 0.0125) return; dt = this.acc; this.acc = 0;
    const r = this.r, old = r.getRenderTarget(), ac = r.autoClear, W = this.pane, D = this.drops, air = Math.min(1, v / 26), rate = (q) => { const n = q * dt, i = Math.floor(n); return i + (rnd() < n - i ? 1 : 0); }; r.autoClear = false; this.dusty = false;
    this.wet = Math.min(1, this.wet + dt * (rain * 0.5 + snow * 0.15 + mist * 0.04)); if (fall < 0.02) this.wet = Math.max(0, this.wet - dt / 14); this.cover = snow > 0.02 ? Math.min(1, this.cover + dt * snow * 0.3) : Math.max(0, this.cover - dt / 12);
    // ---- the wipers: how often follows from how much comes down
    this.T = WD + (rain > 0.95 ? 0 : rain > 0.5 ? 0.35 : rain > 0.15 ? 1.6 : snow > 0.5 ? 1.0 : snow > 0.1 ? 2.2 : 4.5); const s0 = this.s, a0 = this.angle(); this.s += dt; if (this.s >= this.T && (fall > 0.05 || this.wet > 0.25 || this.cover > 0.1)) { this.s = 0; } const a1 = this.angle(), moving = this.s < WD || s0 < WD, up = this.s < WD / 2; this.th = a1; this.hum = moving ? 1 : 0;
    // ---- what comes down
    const big = 0.0011 * Math.min(1, rain); for (let n = rate(330 * rain * (0.6 + 0.9 * air)); n > 0; n--) this._land(0, (rnd() - 0.5) * 2 * W.w, rnd() * W.h, 0.0022 + big + 0.0072 * rnd() ** 2.6, v); for (let n = rate(mist * 90); n > 0; n--) this._land(0, (rnd() - 0.5) * 2 * W.w, rnd() * W.h, 0.0011 + 0.0012 * rnd(), v);
    for (let p = 1; p < 3; p++) { for (let n = rate(200 * rain * (0.35 + 0.8 * air)); n > 0; n--) this._land(p, rnd() * SS, rnd() * W.sh, 0.0026 + 0.0068 * rnd() ** 2.4, v); }
    for (let n = rate(300 * snow * (0.6 + 0.8 * air)); n > 0; n--) { const x = (rnd() - 0.5) * 2 * W.w, y = rnd() * W.h, q = 0.004 + 0.0085 * rnd() ** 2.2; this.snow.put(0, x, y, q, q * (0.75 + 0.5 * rnd()), rnd() * 6, rnd(), 0.9); if (this.M.length < 300 && rnd() < 0.3) this.M.push([x, y, q * 0.45, 1.6 + rnd() * 3, 0]); }
    for (let p = 1; p < 3; p++) for (let n = rate(80 * snow * (0.5 + 0.7 * air)); n > 0; n--) { const q = 0.004 + 0.008 * rnd() ** 2; this.snow.put(p, rnd() * SS, rnd() * W.sh, q * (1 + air), q, 0, rnd(), 0.85); }
    for (let i = this.M.length - 1; i >= 0; i--) { const m = this.M[i]; if ((m[3] -= dt) < 0) { D.put(0, m[0], m[1], m[2], m[2], 0, rnd(), 1); this.M[i] = this.M[this.M.length - 1]; this.M.pop(); } }
    // ---- running drops: gravity down the glass, the wind up it, and past the side windows to the back
    const gy = -0.1, wy = 0.34 * air * air; for (let i = this.R.length - 1; i >= 0; i--) {
      const d = this.R[i]; d.t -= dt; if (d.t < 0) { d.t = 0.08 + rnd() * 0.4; d.go = rnd() < 0.72 ? 0.5 + rnd() * 1.2 : 0.04; d.w = (rnd() - 0.5) * 0.5; } const q = d.r / 0.007, tx = d.p ? -0.5 * air * air - 0.02 * air : d.x * 0.25 * air * air, ty = d.p ? gy * (1 - 0.72 * air) : gy + wy, e = Math.min(1, dt * 9); d.vx += ((tx + d.w * 0.05) * d.go * q - d.vx) * e; d.vy += (ty * d.go * q - d.vy) * e; const x0 = d.x, y0 = d.y; d.x += d.vx * dt; d.y += d.vy * dt; const mv = Math.hypot(d.x - x0, d.y - y0); d.s += mv; d.r -= mv * 0.0055;
      const sp = Math.hypot(d.vx, d.vy), ang = sp > 0.002 ? Math.atan2(d.vy, d.vx) : 0, st = 1 + Math.min(1.3, sp * 7); this.run.put(d.p, d.x, d.y, d.r * st, d.r / st ** 0.35, ang, 0.3, 1); if (mv > 2e-4) this.rub.put(d.p, d.x - d.vx * 0.006, d.y - d.vy * 0.006, d.r * (st + 0.3), d.r * 1.05, ang, 0, 1);
      if (d.s > d.n) { d.s = 0; d.n = 0.007 + rnd() * 0.016; const l = d.r * (0.22 + 0.25 * rnd()); D.put(d.p, d.x - d.vx * 0.02, d.y - d.vy * 0.02, l * 1.3, l, ang, rnd(), 1); }
      let gone = d.r < 0.0027 || (d.p ? d.x < -0.02 || d.y < -0.02 : d.y < -0.02 || d.y > W.h + 0.02 || Math.abs(d.x) > W.w + 0.02); if (!gone && !d.p && moving) { const t = this._in(d.x, d.y); if (t >= 0 && t > Math.min(a0, a1) - 0.03 && t < Math.max(a0, a1) + 0.03) gone = true; } if (gone) { this.R[i] = this.R[this.R.length - 1]; this.R.pop(); }
    }
    // ---- a wave of water in front of the blade, and what it leaves behind where it turns
    if (moving && this.wet > 0.12) { const f = up ? 1 : -1, k = Math.min(1, this.wet * 1.4) * Math.min(1, Math.abs(a1 - a0) / dt / 2); for (let w = 0; w < 2; w++) for (let i = 0; i < 15; i++) { const l = this.L[w] * (0.2 + 0.79 * (i + 0.5) / 15), j = Math.sin(i * 7.7 + w * 3 + this.s * 9) * 0.004, t = a1 + f * (0.011 + j) / l, q = (0.0038 + 0.003 * Math.abs(Math.sin(i * 3.1 + this.s * 13 + w))) * k; this.run.put(0, (w ? -0.1 : 0.56) - Math.cos(t) * l, Math.sin(t) * l - 0.03, q * 2.3, q, PI - t + 0.1 * j, i * 0.13, 1); } }
    if (s0 < WD / 2 && this.s >= WD / 2) { this.ticks = 1; for (let w = 0; w < 2; w++) { if (this.wet > 0.2 && rain > 0.1) for (let i = 0; i < 5; i++) { const l = this.L[w] * (0.3 + 0.68 * rnd()); this._run(0, (w ? -0.1 : 0.56) - Math.cos(WA + 0.03) * l, Math.sin(WA + 0.03) * l - 0.03, 0.0068 + 0.002 * rnd()); }      // (the line of water, which then runs down)
        if (this.cover > 0.15) for (let i = 0; i < 26; i++) { const l = this.L[w] * (0.25 + 0.75 * rnd()), q = 0.003 + 0.007 * rnd() ** 2 * this.cover, t = WA + 0.012 + 0.05 * rnd() ** 2; this.snow.put(0, (w ? -0.1 : 0.56) - Math.cos(t) * l, Math.sin(t) * l - 0.03, q * (1 + 1.6 * rnd()), q, PI - WA, rnd(), 0.5 + 0.4 * rnd()); } } }
    if (s0 < WD && this.s >= WD) this.ticks = 2;
    // ---- into the pictures
    r.setRenderTarget(this.P); if ((this.slow += dt) > 0.25) { const t = this.slow; this.slow = 0; this.dryP.material.uniforms.k.value = Math.exp(-t * (fall > 0.3 ? 0.3 : 0.12 + 0.25 * air)); r.render(this.dryP, this.cam); const u = this.dryS.material.uniforms; u.k.value.set(Math.exp(-t * (snow > 0.05 ? 0.3 : 0.9)), Math.exp(-t * (snow > 0.05 ? 0.1 : 0.5)), Math.exp(-t * (0.16 + 0.3 * air)), Math.exp(-t * (snow > 0.05 ? 0.02 : 0.3))); u.g.value.set(W.w, W.h, W.sh); u.L.value.set(this.L[0], this.L[1]); if (this.cover > 0) { r.setRenderTarget(this.S); r.render(this.dryS, this.cam); r.setRenderTarget(this.P); } }
    this.rub.flush(r, this.cam); this.drops.flush(r, this.cam); if (moving) { const e = 0.012, lo = Math.min(a0, a1) - e, hi = Math.max(a0, a1) + e; this._fan(this.wipeP, lo, hi); r.render(this.wipeP, this.cam); { r.setRenderTarget(this.S); this._fan(this.wipeS, lo, hi); r.render(this.wipeS, this.cam); } for (const m of this.M) { const t = this._in(m[0], m[1]); if (t > lo && t < hi) m[3] = m[4] = 99; } if (this.M.length) this.M = this.M.filter((m) => m[4] < 9); }
    if (this.snow.i || fall > 0.02 || mist > 0.3 || this.wet < 0.9) { r.setRenderTarget(this.S); this.grow = (this.grow || 0) + dt * (rain * 0.5 + snow * 0.06 + (fall < 0.1 ? mist * 0.1 : 0)); if (this.grow > 0.006) { this.fogS.material.uniforms.k.value = this.grow; this.grow = 0; r.render(this.fogS, this.cam); } this.snow.flush(r, this.cam); }
    r.setRenderTarget(this.D); const c = this._c ??= new THREE.Color(), ca = r.getClearAlpha(); r.getClearColor(c); r.setClearColor(this._c2 ??= new THREE.Color().setRGB(0.5, 0.5, 0, THREE.LinearSRGBColorSpace), 0); r.clear(); r.setClearColor(c, ca);
    if (moving && this.wet > 0.1) { const tail = up ? Math.max(0, a1 - 0.5) : Math.min(WA, a1 + 0.5); this._fan(this.film, tail, a1, 0, Math.min(1, this.wet * 1.3)); r.render(this.film, this.cam); } this.run.flush(r, this.cam);
    r.autoClear = ac; r.setRenderTarget(old);
  }
  _land(p, x, y, r, v) { if (r > 0.0068 && rnd() < 0.7) return this._run(p, x, y, r); const e = 1 + 0.35 * Math.min(1, v / 30) * rnd(); this.drops.put(p, x, y, r / e ** 0.5, r * e, p ? PI / 2 : 0, rnd(), 1); }
  _run(p, x, y, r) { if (this.R.length < 190) this.R.push({ p, x, y, r, vx: 0, vy: 0, t: rnd() * 0.5, go: 0.05, w: 0, s: 0, n: 0.01 }); }
  // a dry windscreen is never quite clean either: dust, more of it where no wiper comes, seen only when light falls on it from ahead
  _dust() { const r = this.r, old = r.getRenderTarget(), W = this.pane; r.setRenderTarget(this.S); const ac = r.autoClear; r.autoClear = false; for (let j = 0; j < 4; j++) { for (let i = 0; i < 400; i++) { const x = (rnd() - 0.5) * 2 * W.w, y = rnd() * W.h, dry = this._in(x, y) < 0; if (!dry && rnd() < 0.55) continue; const q = j < 2 ? 0.0012 + 0.0014 * rnd() : 0.012 + 0.05 * rnd(); this.snow.put(0, x, y, q, q * (0.7 + 0.6 * rnd()), rnd() * 6, rnd(), j < 2 ? 0.35 + 0.5 * rnd() : 0.05 + 0.05 * rnd(), 1); } this.snow.flush(r, this.cam); } r.autoClear = ac; r.setRenderTarget(old); this.dusty = true; }

  // ---------------------------------------------------------------- how the output pass sees it
  static uniforms() { return { gQ: { value: new THREE.Vector4(0, 0, 0, 0) }, gO: { value: new THREE.Vector3() }, gX: { value: new THREE.Vector3(1, 0, 0) }, gY: { value: new THREE.Vector3(0, 1, 0) }, gF: { value: new THREE.Vector3(0, 0, -1) }, gU: { value: new THREE.Vector3(0, 1, 0) }, gM: { value: new THREE.Vector4(0.8, 0.8, 0.4, 0.09) }, gN: { value: new THREE.Vector4(0, 0, 0.5, 0) }, gA: { value: new THREE.Color(0.1, 0.1, 0.12) }, gV: { value: new THREE.Vector4(0, 0, -1, 0) }, gVc: { value: new THREE.Color(1, 1, 1) }, gB: { value: null }, gP: { value: null }, gD: { value: null }, gS: { value: null } }; }
  // gQ: is there anything, snow and dust to look up, mist on the glass, film; gO, gX, gY: foot and axes of the windscreen; gM: half width, height, where the eye is across, how much narrower at the top;
  // gN: the side windows from the eye; gA: light of the hour; gV: towards the sun, how much of it falls on the glass
  static pars = `uniform vec4 gQ, gM, gN, gV; uniform vec3 gO, gX, gY, gF, gU, gA, gVc; uniform sampler2D gP, gD, gS, gB;
      float gn(vec2 p){ vec2 i = floor(p), f = fract(p); f *= f * (3. - 2. * f); return mix(mix(gh0(i), gh0(i + vec2(1., 0.)), f.x), mix(gh0(i + vec2(0., 1.)), gh0(i + 1.), f.x), f.y); }
`;
  static glsl = `if (gQ.x > .5 && gl_FragColor.a > .3) {
          vec3 d = vec3((vUv * 2. - 1.) * mbF, -1.), N = cross(gX, gY); vec3 P = d * (dot(gO, N) / dot(d, N)) - gO; vec2 p = vec2(dot(P, gX), dot(P, gY)), a; float edge;
          if (p.y > -.06 && p.y < gM.y + .05 && abs(p.x) < gM.x + .03) { a = vec2(p.x / ${WS.toFixed(2)} + .5, p.y / ${WS.toFixed(2)} + .004); edge = min(min(gM.y - p.y, gM.x - gM.w * p.y / gM.y - abs(p.x)), p.y + .03); }
          else { float s = dot(d, gX) > 0. ? 1. : -1., z = (gM.x - s * gM.z) / max(.02, abs(dot(d, gX))); P = d * z; p = vec2(dot(P, gF) - gN.x, dot(P, gU) - gN.y); a = vec2(clamp(p.x * ${(0.5 / SS).toFixed(4)}, .002, .498) + (s > 0. ? 0. : .5), ${V0.toFixed(4)} + clamp(p.y, .003, .75) * ${(0.5 / SS).toFixed(4)}); edge = min(gN.z - p.y, p.y); }
          vec3 c = gl_FragColor.rgb, gl = texture2D(tGlow, vUv).rgb;
          vec3 S = texture2D(gS, a).rgb;
          if (gQ.w > .01) { vec4 W = texture2D(gP, a), R = texture2D(gD, a), B = texture2D(gB, p * 6.25); B.a *= smoothstep(B.b - .06, B.b + .1, S.b) * .62; float w = max(W.a, R.a); vec2 n = (B.a > w ? B.rg : mix(W.rg, R.rg, smoothstep(.1, .35, R.a))) * 2. - 1.; w = max(w, B.a); float k = smoothstep(.2, .4, w);
            if (R.b > .02) c = mix(c, texture2D(tDiffuse, clamp(uv + vec2(.25, 1.) * (R.g - .5) * .035 * R.b, .002, .998)).rgb, min(1., R.b * 1.6));
            if (k > .01) { float l = min(1., dot(n, n)); vec2 q = clamp(uv - n * vec2(1. / asp, 1.) * (.035 + .1 * w), .002, .998); vec3 e = min(texture2D(tDiffuse, q).rgb, vec3(4.)) + texture2D(tGlow, q).rgb * .5; e *= 1.1 - .72 * l * l; e += (gA * .55 + gl * .35) * smoothstep(.25, .8, dot(n, vec2(-.3, .85))) * (1. - l * l) * 1.3; c = mix(c, e, k * .95); } }
          if (gQ.y > .01) { float s = smoothstep(.16, .58, S.r + (gn(p * 260.) - .5) * .16); vec3 v = gV.xyz; float g = gV.w * pow(max(0., dot(normalize(d), v)), 7.);
            c = mix(c, gA * (.75 + .6 * S.r) * (.82 + .36 * gn(p * 150.)) + gl * 1.15 + c * (.42 - .2 * S.r), s * .94); c += (gVc * g + gl * .55) * S.g * (1. - s); c += gVc * g * .035; }
          if (gQ.z > .01) { float m = smoothstep(.2, 0., edge + (gn(p * 14.) - .5) * .09) * gQ.z; c = mix(c, gA * .9 + gl * 1.2 + c * .25, m * .8); }
          gl_FragColor.rgb = c; }
        `;
  look(U, camera, body, sun, sunK, sunC, mist, amb) {
    const W = this.pane; if (!body || !W) { U.gQ.value.x = 0; return; } const M = (this._m ??= new THREE.Matrix4()).multiplyMatrices(camera.matrixWorldInverse, body.matrixWorld), R = (this._q ??= new THREE.Matrix3()).setFromMatrix4(M), e = (this._e ??= new THREE.Vector3()).copy(camera.position).applyMatrix4((this._i ??= new THREE.Matrix4()).copy(body.matrixWorld).invert()), dust = this.dusty && sunK > 0.02;
    U.gQ.value.set(this.busy || dust || mist > 0.01 || this.dusty ? 1 : 0, this.cover > 0.004 || this.dusty ? 1 : 0, mist, this.busy && this.wet > 0.004 ? 1 : 0); if (!U.gQ.value.x) return;
    U.gB.value = this.beads.texture; U.gP.value = this.P.texture; U.gD.value = this.D.texture; U.gS.value = this.S.texture; U.gO.value.copy(W.o).applyMatrix4(M); U.gX.value.set(1, 0, 0).applyMatrix3(R); U.gY.value.copy(W.y).applyMatrix3(R); U.gF.value.set(0, 0, 1).applyMatrix3(R); U.gU.value.set(0, 1, 0).applyMatrix3(R);
    U.gM.value.set(W.w, W.h, e.x, 0.09); U.gN.value.set(W.za - e.z, W.y0 - e.y, W.sh, 0); U.gA.value.copy(amb); this._e.copy(sun).transformDirection(camera.matrixWorldInverse); U.gV.value.set(this._e.x, this._e.y, this._e.z, sunK); U.gVc.value.copy(sunC);
  }
}
export const WIPE = { WA, WD };
