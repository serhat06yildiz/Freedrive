// What makes the picture look photographed, in one place: light that comes from the whole sky, the roadside mirrored in the
// paint, dust that settles on the car, wheels that blur, beams in the fog - and the ladder by which all of it is given up
// again, step by step, when a phone gets too hot. Nothing here touches how the car drives, where the road goes or when a
// piece of it is built; it only reads those numbers.
import * as THREE from 'three';
import { WX, NT, FOGSUN, FOGGLOW } from './look.js';
import { GU } from './ground.js';

const lum = (c) => c.r * 0.3 + c.g * 0.59 + c.b * 0.11, ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ---------------------------------------------------------------- light from the sky
// One light probe takes the place of the sky light and of the lamp that used to travel with the camera: brighter towards the
// sun's side of the sky, cooler and darker on the far side, warm from below where the ground throws light back. Four numbers
// per colour (two bands) are enough for that; look.js cuts the shader's evaluation down to them.
export class SkyLight {
  constructor(scene) { this.probe = new THREE.LightProbe(); scene.add(this.probe); this.a = new THREE.Color(); this.b = new THREE.Color(); this.w = new THREE.Color(); }
  // hemi: colours of sky and ground, k its strength; fill: soft light from everywhere; sun: where it stands; side: how lopsided the sky is; tun: 0..1 inside a tunnel
  set(hemi, k, fillCol, fill, sunDir, sunCol, side, tun, lamp, strobe) {
    const C = this.probe.sh.coefficients, s = hemi.color, g = hemi.groundColor, o = k * (1 - 0.78 * tun), l = Math.hypot(sunDir.x, sunDir.z) || 1, w = side * o * lum(s) * (1 - tun) / Math.max(0.2, lum(sunCol)), dx = sunDir.x / l, dz = sunDir.z / l;
    const put = (q, r, gg, b, f) => C[q].set(r * f, gg * f, b * f), F = 1 / 0.886227, G = 1 / 1.023328, e = fill * 0.42 * (1 - tun), t = tun * strobe * 1.4;
    put(0, (s.r + g.r) * 0.5 * o + fillCol.r * e + lamp.r * t * 0.42, (s.g + g.g) * 0.5 * o + fillCol.g * e + lamp.g * t * 0.42, (s.b + g.b) * 0.5 * o + fillCol.b * e + lamp.b * t * 0.42, F);
    put(1, (s.r - g.r) * 0.5 * o + lamp.r * t * 0.12, (s.g - g.g) * 0.5 * o + lamp.g * t * 0.12, (s.b - g.b) * 0.5 * o + lamp.b * t * 0.12, G);
    const q = lum(sunCol) / Math.max(0.05, lum(s)), r1 = (sunCol.r * 0.4 + s.r * q * 0.6) * w, g1 = (sunCol.g * 0.4 + s.g * q * 0.6) * w, b1 = (sunCol.b * 0.4 + s.b * q * 0.6) * w;      // half sun, half sky: otherwise the far side would turn blue
    put(2, r1 * dz, g1 * dz, b1 * dz, G); put(3, r1 * dx, g1 * dx, b1 * dx, G);
  }
}
// haze glows where one looks towards the sun. hor: the sky's colour at the horizon below the sun
export function sunHaze(dir, hor, glowC, glow, fog, k) {
  FOGSUN[0] = dir.x; FOGSUN[1] = dir.y; FOGSUN[2] = dir.z; FOGSUN[3] = 0; const f = (a, b, c) => Math.max(0, a * 0.72 + b * glow * 0.3 - c) * k;
  FOGGLOW[0] = f(hor.r, glowC.r, fog.r); FOGGLOW[1] = f(hor.g, glowC.g, fog.g); FOGGLOW[2] = f(hor.b, glowC.b, fog.b);
}

// ---------------------------------------------------------------- the roadside in the paint
// The mirrored sky of a car knows nothing of what stands beside the road. Here the mirrored ray is followed to an upright
// plane nine metres to the left or right, where a ragged skyline of trees, rock or houses is drawn from noise that slides by
// as the car drives. rfA: heading (x, z), distance driven, strength; rfB: how high it stands left and right; rfC: its colour.
export const RF = { rfA: { value: new THREE.Vector4(0, 1, 0, 0) }, rfB: { value: new THREE.Vector4(3, 3, 0, 0) }, rfC: { value: new THREE.Color(0.1, 0.1, 0.08) }, nT: NT, wxQ: WX.wxQ };
export const RF_PARS = 'uniform vec4 rfA, rfB, wxQ; uniform vec3 rfC; uniform sampler2D nT;\n';
export const RF_GLSL = `#include <lights_fragment_maps>
  #if defined( RE_IndirectSpecular ) && defined( USE_ENVMAP )
  if (rfA.w * wxQ.z > .01) {
    #ifdef USE_CLEARCOAT
    vec3 rN = geometryClearcoatNormal;
    #else
    vec3 rN = geometryNormal;
    #endif
    vec3 rv = inverseTransformDirection(reflect(-geometryViewDir, rN), viewMatrix); float sd = rv.x * rfA.y - rv.z * rfA.x, ia = 9. / (abs(sd) + .03), rx = (rv.x * rfA.x + rv.z * rfA.y) * ia, ry = rv.y * ia + .7;
    float m = smoothstep(-.04, .05, rv.y) * smoothstep(75., 16., abs(rx));
    if (m > .01) { float o = sd > 0. ? .37 : 0., H = sd > 0. ? rfB.x : rfB.y, q = (rfA.z + rx) * .01 + o; float n = texture2D(nT, vec2(q, .13 + o)).a, top = H * (.2 + 1.7 * n); m *= smoothstep(top * 1.12 + .5, top * .86 - .3, ry) * rfA.w * wxQ.z;
      vec3 rc = rfC * (.35 + 1.1 * texture2D(nT, vec2(q * 6., ry * .045 + o)).b) * envMapIntensity;
      #ifdef USE_CLEARCOAT
      clearcoatRadiance = mix(clearcoatRadiance, rc, m);
      #endif
      radiance = mix(radiance, rc, m * .7); }
  }
  #endif`;

// ---------------------------------------------------------------- dust and road film
// uDirt: colour of the dust that lies here, how much of it is on the car (0..1). It gathers slowly on asphalt, fast beside
// the road, faster still when it has just rained, and a good shower washes it off again.
export const DIRT = { uDirt: { value: new THREE.Vector4(0.45, 0.38, 0.28, 0) } };
export class Dirt {
  constructor() { this.k = 0; }
  clean() { this.k = 0; DIRT.uDirt.value.w = 0; }
  // off: 1 beside the road; wet: how wet the road is; rain: how hard it falls
  step(dt, speed, off, wet, rain) {
    if (speed > 3 || rain > 0) { const v = Math.min(1, speed / 30), up = v * (off ? 1 / 22 : 1 / 1500 + wet * (1 - Math.min(1, rain)) / 260), down = rain * (0.25 + v) / 70; this.k = Math.min(off ? 1 : Math.max(this.k, 0.7), Math.max(0, this.k + dt * (up - down))); }
    const c = GU.uSA.value, d = GU.uSB.value, u = DIRT.uDirt.value, w = 1 - 0.45 * Math.min(1, wet); u.set((c.r + d.r) * 0.5 * w, (c.g + d.g) * 0.5 * w, (c.b + d.b) * 0.5 * w, this.k);
  }
}

// ---------------------------------------------------------------- wheels that turn too fast for the eye
// The spokes are drawn in 24 positions into one small picture; its average is what a camera would record. Left half: the
// spokes and the rim's lip, see-through between them; right half: the brake disc and the dark barrel behind it. On the road
// the disc takes over from the spokes as the wheel speeds up, so the caliper shows through the blur - and the 6 000
// triangles of a rim are not drawn at all.
const PX = 256, TURNS = 24, blurs = new Map();
let bakeKit = null;
function kit() {
  if (bakeKit) return bakeKit; const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false;
  const sm = (u, f, o = {}) => new THREE.ShaderMaterial({ uniforms: u, depthTest: false, depthWrite: false, vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: f, ...o });
  return (bakeKit = { quad, sc: new THREE.Scene().add(quad), cam: new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 4),
    part: new THREE.ShaderMaterial({ side: THREE.DoubleSide, vertexColors: true, uniforms: { c: { value: new THREE.Color() } }, vertexShader: 'varying vec3 n, vc; void main(){ n = normalize(mat3(modelMatrix) * normal); vc = vec3(color); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'uniform vec3 c; varying vec3 n, vc; void main(){ vec3 q = normalize(n); gl_FragColor = vec4(c * vc.r * (.25 + .6 * abs(q.x) + .25 * max(q.y, 0.)), 1.); }' }),
    add: sm({ t: { value: null }, k: { value: 1 / TURNS } }, 'uniform sampler2D t; uniform float k; varying vec2 u; void main(){ gl_FragColor = texture2D(t, u) * k; }', { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor, transparent: true }),
    out: sm({ t: { value: null }, b: { value: null } }, 'uniform sampler2D t, b; varying vec2 u; void main(){ vec4 a = texture2D(t, u); vec2 q = vec2(fract(u.x * 2.), u.y); if (u.x > .5) { vec4 d = texture2D(b, q); float r = length(q - .5) * 2.; gl_FragColor = vec4(mix(vec3(.012), d.rgb / max(d.a, .02), step(.3, d.a)), 1. - smoothstep(.95, .985, r)); } else { a = texture2D(t, q); gl_FragColor = vec4(a.rgb / max(a.a, .02), a.a); } }') });
}
function bakeWheel(gl, id, wheel, rimC, discC) {
  const key = id + '|' + rimC.getHexString(); if (blurs.has(key)) return blurs.get(key); const K = kit(), rims = [], discs = [], box = new THREE.Box3(), db = new THREE.Box3(), w = wheel.clone(); w.position.set(0, 0, 0); w.rotation.set(0, 0, 0); w.scale.set(1, 1, 1); w.updateMatrixWorld(true);
  w.traverse((o) => { if (!o.isMesh) return; const n = (o.material && o.material.name || '').replace(/\.\d+$/, '').replace(/^t_/, ''); if (n === 'rim' || n === 'chrome' || n === 'trim') rims.push(o); else if (n === 'disc') discs.push(o); else o.visible = false; });
  if (!rims.length) { blurs.set(key, null); return null; }
  for (const m of rims) box.union(new THREE.Box3().setFromObject(m, true)); for (const m of discs) db.union(new THREE.Box3().setFromObject(m, true)); const R = Math.max(box.max.y, box.max.z), x1 = box.max.x, x0 = discs.length ? db.min.x : box.min.x + (x1 - box.min.x) * 0.3;
  const holder = new THREE.Scene(); holder.add(w); const cam = K.cam; cam.left = -R; cam.right = R; cam.top = R; cam.bottom = -R; cam.position.set(x1 + 1, 0, 0); cam.up.set(0, 1, 0); cam.lookAt(0, 0, 0); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  const rt = (o) => new THREE.WebGLRenderTarget(o.w || PX, PX, { type: o.half ? THREE.HalfFloatType : THREE.UnsignedByteType, depthBuffer: !!o.depth, generateMipmaps: !!o.mip, minFilter: o.mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter }), one = rt({ depth: 1 }), sum = rt({ half: 1 }), dsc = rt({ depth: 1 }), out = rt({ w: PX * 2, mip: 1 });
  const keep = { t: gl.getRenderTarget(), a: gl.autoClear, c: gl.getClearColor(new THREE.Color()), o: gl.getClearAlpha(), tm: gl.toneMapping, sh: gl.shadowMap.autoUpdate }; gl.toneMapping = THREE.NoToneMapping; gl.shadowMap.autoUpdate = false; gl.autoClear = false; gl.setClearColor(0, 0);
  const paint = (list, c) => { const m = K.part.clone(); m.uniforms.c.value.copy(c); for (const o of list) { o.material = m; o.frustumCulled = false; } return m; }, pass = (m, to, clear) => { K.quad.material = m; gl.setRenderTarget(to); if (clear) gl.clear(); gl.render(K.sc, cam); };
  const a = paint(rims, rimC), b = paint(discs, discC); gl.setRenderTarget(sum); gl.clear();
  for (const o of discs) o.visible = false; for (let i = 0; i < TURNS; i++) { w.rotation.x = i / TURNS * Math.PI * 2; w.updateMatrixWorld(true); gl.setRenderTarget(one); gl.clear(); gl.render(holder, cam); K.add.uniforms.t.value = one.texture; pass(K.add, sum, false); }
  for (const o of rims) o.visible = false; for (const o of discs) o.visible = true; gl.setRenderTarget(dsc); gl.clear(); gl.render(holder, cam); K.out.uniforms.t.value = sum.texture; K.out.uniforms.b.value = dsc.texture; pass(K.out, out, true);
  gl.setRenderTarget(keep.t); gl.autoClear = keep.a; gl.setClearColor(keep.c, keep.o); gl.toneMapping = keep.tm; gl.shadowMap.autoUpdate = keep.sh; one.dispose(); sum.dispose(); dsc.dispose(); a.dispose(); b.dispose(); out.texture.anisotropy = 4;
  const q = { rt: out, R, x1: x1 - 0.012, x0: x0 - 0.006 }; blurs.set(key, q); return q;
}
export function forgetWheels() { for (const q of blurs.values()) q && q.rt.dispose(); blurs.clear(); }      // the graphics memory was lost, or nobody needs them any more
export class WheelBlur {
  constructor(gl, car, def, wheel, env) {
    this.car = car; this.last = [0, 0]; this.k = [0, 0]; this.list = []; if (car.custom || !wheel) return; const q = bakeWheel(gl, def.id, wheel, car.mats.rim.color, car.mats.disc.color); if (!q) return;
    const g = this.geo = new THREE.BufferGeometry(), P = [], U = [], N = [], I = []; for (const [x, u0] of [[q.x0, 0.5], [q.x1, 0]]) { const b = P.length / 3; for (const [y, z] of [[-1, 1], [-1, -1], [1, -1], [1, 1]]) { P.push(x, y * q.R, z * q.R); U.push(u0 + (0.5 - z * 0.5) * 0.5, y * 0.5 + 0.5); N.push(1, 0, 0); } I.push(b, b + 1, b + 2, b, b + 2, b + 3); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I);
    this.mats = [0, 1].map(() => { const m = new THREE.MeshStandardMaterial({ map: q.rt.texture, transparent: true, depthWrite: false, metalness: 0.55, roughness: 0.42, envMap: env, side: THREE.DoubleSide, opacity: 0 }); m.userData.noTod = m.userData.car = true; return m; });
    for (const w of car.wheels) { const f = w.front ? 0 : 1, m = new THREE.Mesh(g, this.mats[f]); m.scale.x = w.pivot.position.x < 0 ? -1 : 1; m.visible = false; m.renderOrder = 1; w.spin.add(m); const rims = []; w.spin.traverse((o) => { if (o.isMesh && o !== m && (o.material === car.mats.rim || o.material.userData.rim)) rims.push(o); }); this.list.push({ m, f, rims }); }
  }
  // rf, rr: how far the front and rear wheels have turned; on: driving on the road
  step(dt, rf, rr, on) {
    if (!this.mats) return; const r = [rf, rr]; for (let i = 0; i < 2; i++) { if (dt > 0.002) { const w = Math.abs(r[i] - this.last[i]) / dt; this.last[i] = r[i]; const k = on && w < 900 ? ss(13, 40, w) : 0; this.k[i] += (k - this.k[i]) * Math.min(1, dt * 14); } this.mats[i].opacity = Math.min(1, this.k[i] * 1.02); }
    for (const { m, f, rims } of this.list) { m.visible = this.k[f] > 0.02; const hide = this.k[f] > 0.97; for (const o of rims) o.visible = !hide; }
  }
  dispose() { if (this.geo) { this.geo.dispose(); for (const m of this.mats) m.dispose(); } }
}

// ---------------------------------------------------------------- the beams one sees in fog, rain and dust
// One strip per lamp, turned about its own axis to face the eye; it thins out towards the road instead of cutting into it.
export class Beam {
  constructor(car, def) {
    const st = def.body.stations, z = st[st.length - 1][0] - 0.1, w = Math.max(0.5, (def.wheels.track || 0.75) - 0.1), P = [], I = [], S = 7;
    for (const s of [-1, 1]) { const b = P.length / 3; for (let i = 0; i <= S; i++) for (const t of [-1, 1]) P.push(s * w, t, (i / S) ** 1.7); for (let i = 0; i < S; i++) { const a = b + i * 2; I.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I);
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { k: { value: 0 }, t: { value: 0 }, nT: NT },
      vertexShader: `varying vec3 u, w; varying float e; void main(){ vec3 O = (modelMatrix * vec4(position.x, .64, ${z.toFixed(2)}, 1.)).xyz, U = normalize(mat3(modelMatrix) * vec3(0., 1., 0.)), A = normalize(mat3(modelMatrix) * vec3(sign(position.x) * .03, -.012, 1.)); float l = position.z * 30.; vec3 p = O + A * l, c = cross(A, cameraPosition - p); e = length(c) / max(length(cameraPosition - p), 1e-3); w = p + c / max(length(c), 1e-3) * position.y * (.07 + l * .15); u = vec3(position.y, position.z, .64 + dot(w - O, U)); gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.); }`,
      fragmentShader: 'uniform float k, t; uniform sampler2D nT; varying vec3 u, w; varying float e; void main(){ float a = exp(-u.x * u.x * 3.4) * smoothstep(1., .5, abs(u.x)) * exp(-u.y * 4.2) * smoothstep(1., .5, u.y) * smoothstep(-.05, .55, u.z); a *= mix(1., .55 + .9 * texture2D(nT, w.xz * .017 + vec2(t * .01, w.y * .05)).a, e) * smoothstep(-.12, .4, e); gl_FragColor = vec4(vec3(1., .92, .76) * a * k, 1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n }' });
    m.userData.fx = m.userData.noTod = true; this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.userData.noTod = true; this.mesh.visible = false; this.mesh.renderOrder = 13; car.body.add(this.mesh); this.u = m.uniforms;
  }
  step(t, k) { this.mesh.visible = k > 0.012; this.u.k.value = k; this.u.t.value = t % 1000; }
  dispose() { this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}

// ---------------------------------------------------------------- the ladder
// What is given up first when the frame rate drops, in this order; every step is a number in a shader or a switch, so none of
// them makes the phone build a new program in the middle of a bend. 0 = everything on.
// smear: the picture drawn out at speed; rooms: behind the windows; sheen: roadside and grain in the paint; road: tyre marks, earth and flakes near by; glow: the halo of lamps, and beams in the fog.
export const LADDER = ['smear', 'rooms', 'sheen', 'road', 'glow'];
export const fx = { step: 0, smear: true, beam: true, glow: true, has(k) { return this.step <= LADDER.indexOf(k); },
  // base: the quality level (2 high, 1 medium, 0 low)
  apply(base) { const q = WX.wxQ.value, on = (k) => (this.has(k) ? 1 : 0); q.set(base > 0 ? on('road') : 0, base > 0 ? on('rooms') * (base > 1 ? 1 : 0.6) : 0, base > 0 ? on('sheen') : 0, base > 1 ? on('sheen') : 0); this.smear = base > 1 && !!on('smear'); this.glow = !!on('glow'); this.beam = base > 0 && this.glow; } };
