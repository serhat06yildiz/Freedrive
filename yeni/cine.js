// What sitting in the car at night looks and feels like: a head that is thrown about by the car, a world that smears past while the cabin stays sharp,
// street lamps with a halo in the haze and a streak across the lens, and their light wandering through the dark cabin as one drives by underneath.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// Everything that travels with the eye (the cabin, and the own car's body, which is the only thing with clipping planes) leaves a 0 in the picture's alpha:
// that is how the output pass knows what must not smear. It costs nothing, no depth has to be read.
THREE.ShaderChunk.dithering_fragment += '\n#if defined( OPAQUE ) && ( defined( CABIN ) || NUM_CLIPPING_PLANES > 0 )\n\tgl_FragColor.a = 0.;\n#endif';
export const cabinMask = (m) => { m.defines = { ...(m.defines || {}), CABIN: '' }; return m; };

// ---------------------------------------------------------------- the driver's head
// Springs, one per direction. The body pulls the head along late, it overshoots a little and settles: that, more than any blur, is what makes a cockpit view alive.
class Spring { constructor(w, z) { this.w = w; this.z = z; this.x = this.v = 0; } step(to, dt) { const n = Math.ceil(dt / 0.009) || 1, h = dt / n; for (let i = 0; i < n; i++) { this.v += ((to - this.x) * this.w * this.w - 2 * this.z * this.w * this.v) * h; this.x += this.v * h; } return this.x; } }
export class Head {
  constructor() { this.X = new Spring(9, 0.5); this.Y = new Spring(17, 0.34); this.Z = new Spring(8, 0.55); this.R = new Spring(8, 0.5); this.P = new Spring(9, 0.5); this.W = new Spring(5.2, 0.9); this.t = 0; this.pos = new THREE.Vector3(); this.reset(); }
  reset() { for (const k of ['X', 'Y', 'Z', 'R', 'P', 'W']) this[k].x = this[k].v = 0; this.y0 = null; this.vy = 0; this.yaw = this.pitch = this.roll = 0; this.pos.set(0, 0, 0); }
  // k: how much of it (0 off, 1 full); beta: angle between where the car points and where it goes; rough: 0 tarmac .. 1 field
  step(dt, sim, y, beta, k, rough) {
    if (dt <= 0) return; this.t += dt; const t = this.t, v = sim.speed || 0, gx = clamp((sim.ay || 0) / 9.81, -1.5, 1.5), gz = clamp((sim.ax || 0) / 9.81, -1.3, 1.3), turn = clamp((sim.r || 0) * 0.16, -0.16, 0.16);
    // looking into the bend, and in a slide along the road instead of over the bonnet
    const q = Math.min(1, v / 7), look = clamp(beta * (0.35 + 0.37 * k), -0.62, 0.62) + clamp((sim.delta || 0) * 0.25 + turn * k * q, -0.24, 0.24); this.yaw = this.W.step(look, dt);
    if (this.y0 === null || Math.abs(y - this.y0) > 2) { this.y0 = y; this.vy = 0; } const vy = (y - this.y0) / dt, ay = clamp((vy - this.vy) / Math.max(dt, 0.012), -26, 26); this.y0 = y; this.vy = vy;
    const n = (f, p) => Math.sin(t * f + p) * 0.6 + Math.sin(t * f * 1.73 + p * 2.1) * 0.4, fast = Math.min(1, v / 45) ** 1.6, sh = rough * Math.min(1, v / 12);      // the road felt through the seat: nothing at a standstill, a fine tremble at speed, real jolts off the road
    const buzz = (fast * 0.0011 + sh * 0.0065) * k, slow = 0.0016 * k;
    this.X.step(-gx * 0.072 * k, dt); this.Z.step(-gz * 0.06 * k, dt); this.Y.v -= ay * 0.11 * k * Math.min(dt, 0.03); this.Y.step(0, dt); this.Y.x = clamp(this.Y.x, -0.045, 0.045);
    this.pos.set(this.X.x + n(0.9, 1) * slow + n(61, 2) * buzz * 0.6, this.Y.x + n(1.3, 4) * slow * 0.7 + n(73, 0) * buzz, this.Z.x);
    this.roll = this.R.step(gx * 0.034 * k, dt) + n(0.7, 3) * 0.0012 * k + n(47, 1) * buzz * 0.5; this.pitch = this.P.step(gz * 0.03 * k, dt) + n(0.8, 5) * 0.0011 * k + n(67, 3) * buzz * 0.9 - this.Y.x * 0.35;
  }
}

// ---------------------------------------------------------------- the world smearing past
// Nothing here knows how far away a point of the picture is, so it is worked out from what a road looks like: flat ground at the height of the eye, and
// something upright a few metres to either side. The camera's own movement then says how far each point has wandered while the shutter was open.
export const SMEAR = {
  uniforms: () => ({ mbK: { value: 0 }, mbV: { value: new THREE.Vector3() }, mbW: { value: new THREE.Vector3() }, mbU: { value: new THREE.Vector4(0, 1, 0, 1) }, mbS: { value: new THREE.Vector4(1, 0, 0, 7) }, mbF: { value: new THREE.Vector2(1, 1) } }),
  pars: 'uniform float mbK; uniform vec3 mbV, mbW; uniform vec4 mbU, mbS; uniform vec2 mbF;\n',
  glsl: `if (mbK > .002 && gl_FragColor.a > .02) {
          vec2 q = vUv * 2. - 1.; vec3 d = vec3(q * mbF, -1.); float dn = -dot(d, mbU.xyz), sd = abs(dot(d, mbS.xyz));
          float z = min(90., min(dn > 1e-3 ? mbU.w / dn : 1e4, sd > 1e-3 ? mbS.w / sd : 1e4)); vec3 P = d * z; P += mbV + cross(mbW, P);
          vec2 s = P.z < -.3 ? (P.xy / (-P.z) / mbF - q) * .5 * mbK : vec2(0.); float l = length(s * vec2(asp, 1.)); s *= min(1., .16 / max(l, 1e-4));
          if (l > .0016) { float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy + t * 5.588, vec2(.06711056, .00583715)))) - .5, m = gl_FragColor.a; vec4 a = vec4(gl_FragColor.rgb * m, m) * .6;
            for (int i = 0; i < 9; i++) { vec4 c = texture2D(tDiffuse, uv + s * ((float(i) + .5 + j) / 9. - .5)); a += vec4(c.rgb * c.a, c.a); }
            gl_FragColor.rgb = mix(gl_FragColor.rgb, a.rgb / max(a.a, .01), smoothstep(.02, .7, m)); } }
        `,
  q0: new THREE.Quaternion(), dq: new THREE.Quaternion(), v: new THREE.Vector3(), w: new THREE.Vector3(), iq: new THREE.Quaternion(), on: false,
  // car: speed over ground (x, z) and how fast it climbs; h: eye above the road; side: the direction across the road; open: seconds
  set(U, camera, dt, vx, vy, vz, h, sx, sz, k, open, wide = 7) {
    if (k <= 0 || dt <= 0) { U.mbK.value = 0; this.on = false; return; } const q = camera.quaternion;
    if (!this.on) { this.q0.copy(q); this.w.set(0, 0, 0); this.on = true; } this.dq.copy(this.q0).invert().multiply(q); this.q0.copy(q); const s = (this.dq.w < 0 ? -2 : 2) / Math.max(dt, 0.008), e = Math.min(1, dt * 22);
    this.v.set(this.dq.x * s, this.dq.y * s, this.dq.z * s); if (this.v.length() > 5) this.v.setLength(5); this.w.lerp(this.v, e); this.iq.copy(q).invert(); U.mbK.value = k;
    U.mbW.value.copy(this.w).multiplyScalar(-open); U.mbV.value.set(-vx, -vy, -vz).applyQuaternion(this.iq).multiplyScalar(open); this.v.set(0, 1, 0).applyQuaternion(this.iq); U.mbU.value.set(this.v.x, this.v.y, this.v.z, Math.max(0.4, h)); this.v.set(sx, 0, sz).applyQuaternion(this.iq); U.mbS.value.set(this.v.x, this.v.y, this.v.z, wide);
    const f = Math.tan(camera.fov * Math.PI / 360); U.mbF.value.set(f * camera.aspect, f);
  },
};

// ---------------------------------------------------------------- what lands on the glass, and the wipers
// Drawn in the output pass: each point of the picture is followed to the plane of the windscreen (or a side window), and there are the drops, the snow and the
// wiper blades. Every place on the glass knows from its angle to the wiper when it was last wiped; the longer ago, the more has landed on it.
export const GLASS = {
  uniforms: () => ({ gK: { value: new THREE.Vector4(0, 0, 0, 1) }, gS: { value: new THREE.Vector2(0, 1.2) }, gO: { value: new THREE.Vector3() }, gX: { value: new THREE.Vector3(1, 0, 0) }, gY: { value: new THREE.Vector3(0, 1, 0) }, gF: { value: new THREE.Vector3(0, 0, -1) }, gU: { value: new THREE.Vector3(0, 1, 0) }, gM: { value: new THREE.Vector4(0.8, 0.8, 0.7, 0) }, gA: { value: new THREE.Color(0.1, 0.1, 0.12) } }),
  // gK: rain, snow, clock, how fast it builds up; gS: seconds into the wipe, length of a cycle; gO: foot of the windscreen; gM: half width, height, eye from the middle line
  pars: `uniform vec4 gK, gM; uniform vec2 gS; uniform vec3 gO, gX, gY, gF, gU, gA;
      float gn(vec2 p){ vec2 i = floor(p), f = fract(p); f *= f * (3. - 2. * f); return mix(mix(gh0(i), gh0(i + vec2(1., 0.)), f.x), mix(gh0(i + vec2(0., 1.)), gh0(i + 1.), f.x), f.y); }
      const float WA = 1.86, WD = 1.15;
      float gTh(){ return gS.x < WD ? WA * (.5 - .5 * cos(6.2832 * gS.x / WD)) : 0.; }
      float gAge(vec2 q, float len){ float r = length(q), a = atan(q.y, -q.x); if (r > len || r < .1 || a > WA || a < 0.) return 60.; float t1 = WD / 6.2832 * acos(1. - 2. * a / WA), t2 = WD - t1, s = gS.x; return s > t2 ? s - t2 : s > t1 ? s - t1 : s + gS.y - t2; }
      float gArm(vec2 q, float len){ float h = gTh(); vec2 d = vec2(-cos(h), sin(h)); float l = dot(q, d), w = abs(q.x * d.y - q.y * d.x), b = abs(q.x * d.y - q.y * d.x + .012); return max(smoothstep(.0065, .0035, w) * step(0., l) * step(l, len * .72), smoothstep(.0055, .0025, b) * step(len * .18, l) * step(l, len)); }
      vec4 gDrop(vec2 p, float age, float cell, float rate, float sn){ vec2 g = p / cell, id = floor(g), f = fract(g) - .5; float n = gh0(id + cell * 910.), n2 = gh0(id + 17.3), n3 = gh0(id * 1.7 + 5.1), a = min(age, fract(gK.z / 11. + n2) * 11.), on = step(n, min(.8 - .38 * sn, a * rate)), r = (.09 + .3 * n3 * n3) * (1. - .34 * sn) * on; vec2 o = f - (vec2(n2, n3) - .5) * .36; o.y *= .86; float l = length(o) / max(r, .001) * (1. + sn * (gn(p * 190.) - .5) * .8); return vec4(o / max(r, .001), smoothstep(1., .72, l), n3); }
`,
  glsl: `if (gK.x + gK.y > .01 && gl_FragColor.a > .5) {
          vec3 d = vec3((vUv * 2. - 1.) * mbF, -1.), N = cross(gX, gY); vec3 P = d * (dot(gO, N) / dot(d, N)) - gO; vec2 p = vec2(dot(P, gX), dot(P, gY)); float age = 60., arm = 0., edge = 0.;
          if (p.y > -.05 && p.y < gM.y + .03 && abs(p.x) < gM.x + .02) { vec2 a = p - vec2(.56, -.03), b = p - vec2(-.1, -.03); age = min(gAge(a, .64), gAge(b, .6)); arm = max(gArm(a, .64), gArm(b, .6)); edge = 1. - min(min(gM.y - p.y, gM.x - .09 * p.y / gM.y - abs(p.x)), p.y + .05) / .1; }
          else { float s = dot(d, gX) > 0. ? 1. : -1., z = (gM.x - s * gM.z) / max(.02, abs(dot(d, gX))); P = d * z; p = vec2(dot(P, gF) + gK.z * .012, dot(P, gU)) * 1.45 + s * 3.; }
          vec3 c = gl_FragColor.rgb; float wet = min(1., gK.x + gK.y * .55), R = gK.w;
          for (int i = 0; i < 2; i++) { vec4 o = gDrop(p, age, i < 1 ? .034 : .015, R * (i < 1 ? .05 : .14), min(1., gK.y)); if (o.z > .01) { float l = min(1., dot(o.xy, o.xy)), sn = step(.62 - gK.y * .3, o.w * .6 + gh0(floor(p * 9.)) * .4) * step(.02, gK.y); vec2 q = uv - o.xy * vec2(1. / asp, 1.) * (i < 1 ? .075 : .04) * (.35 + l); vec3 g = texture2D(tGlow, clamp(q, .002, .998)).rgb; vec3 k = texture2D(tDiffuse, clamp(q, .002, .998)).rgb; k = min(k, vec3(3.)) * (1.06 - .5 * l * l) + g * .5; c = mix(c, mix(k, gA * .9 + g * .9 + k * .3, sn), (sn > .5 ? o.z * .8 * smoothstep(1., .25, l) : o.z * .9) * min(1., wet * 3.)); } }
          if (gK.y > .05 && age > 30.) { float k = smoothstep(.55, .95, edge + (gn(p * 34.) - .5) * .7 + (gn(p * 90.) - .5) * .35) * min(1., gK.y * 1.5); c = mix(c, gA * (.8 + .4 * gn(p * 60.)) + texture2D(tGlow, vUv).rgb * .6, k * .93); }
          gl_FragColor.rgb = mix(c, c * .02, arm * .97); }
        `,
  s: 0, T: 1.4, m: new THREE.Matrix4(), q: new THREE.Matrix3(), on: false,
  set(U, camera, body, pane, rain, snow, speed, dt, amb) {
    const k = rain + snow; if (!body || !pane || k < 0.02) { U.gK.value.x = U.gK.value.y = 0; this.s = 9; return; }
    this.T = 1.15 + (k > 1.05 ? 0 : k > 0.55 ? 0.55 : 2.2) + (snow > rain ? 0.9 : 0); this.s += dt; if (this.s >= this.T) this.s = this.s > this.T + 1 ? 0 : this.s - this.T; const M = this.m.multiplyMatrices(camera.matrixWorldInverse, body.matrixWorld), R = this.q.setFromMatrix4(M);
    U.gK.value.set(rain, snow, (U.gK.value.z + dt) % 1100, (0.35 + 0.9 * Math.min(1.3, k)) * (1 + Math.min(1, speed / 30))); U.gS.value.set(this.s, this.T); U.gO.value.copy(pane.o).applyMatrix4(M); U.gX.value.set(1, 0, 0).applyMatrix3(R); U.gY.value.copy(pane.y).applyMatrix3(R); U.gF.value.set(0, 0, 1).applyMatrix3(R); U.gU.value.set(0, 1, 0).applyMatrix3(R); U.gM.value.set(pane.w, pane.h, pane.eye, 0); U.gA.value.copy(amb);
  },
};

// ---------------------------------------------------------------- a lamp drawn out across the lens
// From the glow's own little picture: only what is far brighter than the rest, smeared sideways three times, each time further. A few thousand pixels in all.
export class Streak {
  constructor() {
    const V = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }', o = { type: THREE.HalfFloatType, depthBuffer: false }; this.a = new THREE.WebGLRenderTarget(2, 2, o); this.b = new THREE.WebGLRenderTarget(2, 2, o); this.k = 0; this.limit = 1;
    this.pick = new THREE.ShaderMaterial({ uniforms: { s: { value: null }, d: { value: 0 }, lim: { value: 1 } }, vertexShader: V, depthTest: false, depthWrite: false, fragmentShader: 'uniform sampler2D s; uniform float d, lim; varying vec2 vUv; void main(){ vec3 a = vec3(0.); for (int i = -3; i < 4; i++) { vec3 c = texture2D(s, vUv + vec2(float(i) * d, 0.)).rgb; float m = max(c.r, max(c.g, c.b)); a += min(c, vec3(6.)) * smoothstep(lim, lim * 1.7, m); } gl_FragColor = vec4(a / 7., 1.); }' });
    this.draw = new THREE.ShaderMaterial({ uniforms: { s: { value: null }, d: { value: 0 } }, vertexShader: V, depthTest: false, depthWrite: false, fragmentShader: 'uniform sampler2D s; uniform float d; varying vec2 vUv; void main(){ vec3 a = vec3(0.); float w = 0.; for (int i = -7; i < 8; i++) { float f = float(i), k = exp(-abs(f) * .4); a += texture2D(s, vUv + vec2(f * d, 0.)).rgb * k; w += k; } gl_FragColor = vec4(a / w, 1.); }' });
    this.add = new THREE.ShaderMaterial({ uniforms: { s: { value: null }, k: { value: 1 } }, vertexShader: V, depthTest: false, depthWrite: false, transparent: true, blending: THREE.AdditiveBlending, fragmentShader: 'uniform sampler2D s; uniform float k; varying vec2 vUv; void main(){ vec3 c = texture2D(s, vUv).rgb * k; c /= 1. + max(c.r, max(c.g, c.b)) * 3.; gl_FragColor = vec4(mix(c, vec3(dot(c, vec3(.33))) * vec3(.62, .86, 1.3), .4), 1.); }' });
    this.q = new FullScreenQuad(this.pick);
  }
  setSize(w, h) { const W = Math.max(8, Math.ceil(w / 4)), H = Math.max(8, h); this.a.setSize(W, H); this.b.setSize(W, H); this.w = w; this.W = W; }
  // src: what is bright; out: where the glow is kept
  render(r, src, out) {
    if (this.k < 0.01) return; const q = this.q, go = (m, s, t, d) => { q.material = m; m.uniforms.s.value = s; if (d) m.uniforms.d.value = d; r.setRenderTarget(t); q.render(r); };
    this.pick.uniforms.lim.value = this.limit; go(this.pick, src, this.a, 0.62 / this.w); go(this.draw, this.a.texture, this.b, 1 / this.W); go(this.draw, this.b.texture, this.a, 2.6 / this.W); go(this.draw, this.a.texture, this.b, 5 / this.W);
    this.add.uniforms.k.value = this.k * (this.f ?? 1); go(this.add, this.b.texture, out, 0);
  }
}

// ---------------------------------------------------------------- where the street lamps stand
// They are built in half a dozen places into large meshes. What they share is the material of the lit head, so the places are read back from those meshes.
export class LampSpots {
  constructor(scene, mat) { this.scene = scene; this.mat = mat; this.seen = new WeakMap(); this.all = []; this.near = []; this.t = this.t2 = 0; this.v = new THREE.Vector3(); }
  _read(o) {
    const p = o.geometry.attributes.position, C = new Map(), L = []; if (!p) return L; o.updateWorldMatrix(true, false);
    for (let i = 0; i < p.count; i++) { const v = this.v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld), a = Math.round(v.x / 2), b = Math.round(v.z / 2); let e = null; for (let x = -1; x < 2 && !e; x++) for (let z = -1; z < 2 && !e; z++) { const c = C.get((a + x) + ',' + (b + z)); if (c && Math.hypot(c[0] / c[3] - v.x, c[2] / c[3] - v.z) < 1.3 && Math.abs(c[1] / c[3] - v.y) < 1.5) e = c; } if (!e) { e = [0, 0, 0, 0]; C.set(a + ',' + b, e); L.push(e); } e[0] += v.x; e[1] += v.y; e[2] += v.z; e[3]++; }
    return L.map((e) => ({ x: e[0] / e[3], y: e[1] / e[3], z: e[2] / e[3], d: 0 }));
  }
  step(dt, x, z, max = 26, far = 320) {
    if ((this.t -= dt) < 0) { this.t = 1.1; this.all = []; this.scene.traverseVisible((o) => { if (!o.isMesh || o.material !== this.mat || !o.geometry) return; let L = this.seen.get(o.geometry); if (!L) this.seen.set(o.geometry, L = this._read(o)); for (const e of L) this.all.push(e); }); this.t2 = 0; }
    if ((this.t2 -= dt) < 0) { this.t2 = 0.15; const N = []; for (const e of this.all) { e.d = Math.hypot(e.x - x, e.z - z); if (e.d < far) N.push(e); } N.sort((a, b) => a.d - b.d); this.near = N.length > max ? N.slice(0, max) : N; } else for (const e of this.near) e.d = Math.hypot(e.x - x, e.z - z);
    return this.near;
  }
}

// ---------------------------------------------------------------- their light in the cabin
// Two street lamps and one pair of headlights. The roof is in the way of a lamp overhead, so its light comes in through the windscreen, slides down the
// dashboard into the lap, and is gone: where the ray meets the height of the roof decides it, no shadow map is needed.
export const CABIN = {
  uniforms: () => ({ uLa: { value: [0, 1, 2].map(() => new THREE.Vector4(0, 9, 0, 0)) }, uLc: { value: [0, 1, 2].map(() => new THREE.Color(0, 0, 0)) }, uVB: { value: new THREE.Matrix4() }, uBx: { value: new THREE.Vector4(0.8, 1.4, 0.9, 1) }, uBz: { value: new THREE.Vector2(0.3, 0.9) }, uSh: { value: 1 } }),
  pars: `uniform vec4 uLa[3]; uniform vec3 uLc[3]; uniform mat4 uVB; uniform vec4 uBx; uniform vec2 uBz; uniform float uSh;
  vec3 cabLight(vec3 P, vec3 N, vec3 E, vec3 col, float ro){ vec3 s = vec3(0.); for (int i = 0; i < 3; i++) { float I = uLa[i].w; if (I < .004) continue; vec3 D = uLa[i].xyz - P; float d2 = dot(D, D); vec3 L = D * inversesqrt(d2); float k = 1.;
      if (uLa[i].y > uBx.y + .3) { vec3 X = P + D * max(0., (uBx.y - P.y) / D.y); k = 1. - smoothstep(uBx.x + .03, uBx.x - .05, abs(X.x)) * smoothstep(uBz.x + .05, uBz.x - .07, X.z); }
      float tx = abs(D.x) > 1e-3 ? (sign(D.x) * uBx.x - P.x) / D.x : 1e3, tz = abs(D.z) > 1e-3 ? ((D.z > 0. ? uBz.y : uBz.x - 1.5) - P.z) / D.z : 1e3; k *= smoothstep(uBx.z - .02, uBx.z + .05, P.y + D.y * max(0., min(tx, tz))) * (D.z < 0. && tz < tx ? .25 : 1.);
      float nl = dot(N, L), g = 1. - ro; vec3 H = normalize(L + E); s += uLc[i] * I * k / (1. + d2 * .018) * (col * max(0., nl * .85 + .15) + vec3(pow(max(dot(N, H), 0.), 6. + 90. * g * g) * g * .35 * step(0., nl))); } return s; }
`,
};

// ---------------------------------------------------------------- snow in the light
// Flakes as short strokes along the way they pass the windscreen. They shine where headlights or a lamp reach them and are all but invisible elsewhere; none falls inside the car.
export class Flakes {
  constructor(scene, n = 1500) {
    const g = new THREE.InstancedBufferGeometry(), p = new Float32Array(n * 4); for (let i = 0; i < n * 4; i++) p[i] = Math.random(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('f', new THREE.InstancedBufferAttribute(p, 4)); this.n = n; g.instanceCount = n;
    this.m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,      /* a flake is a stroke already: it must not smear a second time */
      uniforms: { t: { value: 0 }, k: { value: 0 }, c: { value: new THREE.Vector3() }, vel: { value: new THREE.Vector3() }, px: { value: 0.001 }, open: { value: 0.016 }, amb: { value: new THREE.Color(1, 1, 1) }, hl: { value: new THREE.Vector4() }, hd: { value: new THREE.Vector3(0, 0, 1) }, lp: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, 0, 0, 0)) }, lc: { value: new THREE.Color(1, 0.62, 0.27) }, wb: { value: new THREE.Matrix4() }, box: { value: new THREE.Vector4(0, 0, 0, 0) } },
      vertexShader: `attribute vec4 f; uniform float t, k, px, open; uniform vec3 c, vel, amb, hd, lc; uniform vec4 hl, lp[4], box; uniform mat4 wb; varying vec2 u; varying vec4 col;
        void main(){ vec3 b = vec3(23., 10., 23.), p = f.xyz * b; p.y -= t * (1.2 + f.w * .9); p.x += sin(t * .7 + f.z * 40.) * .6 + t * .5; p.z += cos(t * .5 + f.x * 30.) * .5; p = mod(p - c, b) - b * .5 + c; p.y += 1.2;
          vec3 e = (vec3(.5, -1.5, 0.) - vel) * open, q = (wb * vec4(p, 1.)).xyz; float a = k * step(f.w, k + .25); if (box.w > .5 && abs(q.x) < box.x && q.y < box.y && q.z < box.z && q.z > -2.6) a = 0.;
          vec4 v0 = viewMatrix * vec4(p, 1.), v1 = viewMatrix * vec4(p + e, 1.); float d = -v0.z; if (v1.z > -.25) v1 = mix(v0, v1, clamp((v0.z + .25) / (v0.z - v1.z), 0., 1.)); a *= smoothstep(11.5, 7., length(p - c)) * step(.3, d);
          vec3 l = amb; vec3 h = p - hl.xyz; float al = dot(h, hd); if (hl.w > .01 && al > .3) { vec3 si = h - hd * al; float w = length(si) / (1.6 + al * .42); l += vec3(1., .95, .84) * hl.w * 2.1 * exp(-w * w * 1.9) / (1. + al * .09); }
          for (int i = 0; i < 4; i++) if (lp[i].w > .01) { vec3 o = p - lp[i].xyz; l += lc * lp[i].w * 9. * smoothstep(-.1, -.75, o.y / (length(o) + .01)) / (6. + dot(o, o) * .22); }
          vec2 s0 = v0.xy / -v0.z, s1 = v1.xy / -v1.z, dir = s1 - s0; float L = length(dir); dir = L > 1e-6 ? dir / L : vec2(0., 1.); float r0 = (.009 + .017 * f.w * f.w), w0 = max(r0, px * d * .9), w = position.x < .5 ? w0 : max(r0, px * -v1.z * .9), sh = (r0 / w0) * (r0 / w0); sh = mix(sqrt(sh), sh, .35);
          vec4 v = position.x < .5 ? v0 : v1; v.xy += vec2(-dir.y, dir.x) * position.y * w + dir * (position.x * 2. - 1.) * w; u = position.xy; float len = length(v1.xyz - v0.xyz); col = vec4(l, a * sh / (1. + len / (r0 * 24.))); if (a < .004) v.w = -1., v.z = 5.; gl_Position = a < .004 ? vec4(2., 2., 2., 1.) : projectionMatrix * vec4(v.xyz, 1.); }`,
      fragmentShader: 'varying vec2 u; varying vec4 col; void main(){ float e = smoothstep(1., .25, abs(u.y)) * smoothstep(0., .12, u.x) * smoothstep(1., .8, u.x); gl_FragColor = vec4(col.rgb, min(1., col.a * e));\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n }' });
    this.o = new THREE.Mesh(g, this.m); this.o.frustumCulled = false; this.o.visible = false; this.o.renderOrder = 21; this.o.userData.noTod = this.m.userData.noTod = true; scene.add(this.o);
  }
  // k: how hard it snows; amb: the light of the hour; lamps: nearest first; box: the cabin ({ m: world to car, w, roof, front }) or null
  update(dt, cam, k, h, vx, vy, vz, amb, L, D, lamps, lampK, box, open = 0.02) {
    this.o.visible = k > 0.02; if (!this.o.visible) return; const u = this.m.uniforms; u.t.value = (u.t.value + dt) % 900; u.k.value = k; u.c.value.copy(cam.position); u.vel.value.set(vx, vy, vz); u.px.value = 2 * Math.tan(cam.fov * Math.PI / 360) / Math.max(200, h); u.open.value = open; u.amb.value.copy(amb); u.hl.value.copy(L); u.hd.value.copy(D); for (let i = 0; i < 4; i++) { const e = lamps[i]; u.lp.value[i].set(e?.x || 0, e?.y || 0, e?.z || 0, e ? lampK : 0); }
    if (box) { u.wb.value.copy(box.m); u.box.value.set(box.w, box.roof, box.front, 1); } else u.box.value.w = 0; this.o.geometry.instanceCount = Math.round(this.n * Math.min(1, 0.3 + 0.7 * k));
  }
}
export { clamp, ss };
