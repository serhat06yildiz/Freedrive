// Realism helpers shared by the canyon, towns and fields.
//
// detail(material, opt): breaks up flat, evenly coloured surfaces with world-space variation that no texture repeat
// can show: large soft patches (dry / damp, sun-bleached / dirty), a finer mottling and a little roughness variation.
// It is a few value-noise lookups per pixel, injected into the material's own shader, so it costs one draw call less
// than any decal approach and nothing on the CPU.
import * as THREE from 'three';

//
// The noise comes ready-made from one small picture (NT): a look-up costs a phone far less than working it out per pixel,
// and far away the picture's own smaller copies calm it down, so nothing shimmers.
const LAT = 32;                       // squares of noise across the picture
export const NT = { value: null };
{ const N = 256, d = new Uint8Array(N * N * 4), field = (n, seed, amp) => { const L = new Float32Array(n * n), o = new Float32Array(N * N), k = N / n; let s = seed; for (let i = 0; i < L.length; i++) { s = (s * 16807) % 2147483647; L[i] = s / 2147483647; }
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const fx = x / k, fy = y / k, i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v), i1 = (i + 1) % n, j1 = (j + 1) % n; o[y * N + x] = ((L[j * n + i] * (1 - a) + L[j * n + i1] * a) * (1 - b) + (L[j1 * n + i] * (1 - a) + L[j1 * n + i1] * a) * b) * amp; } return o; };
  const A = field(LAT, 911, 1), B = field(LAT, 4177, 1), C = field(LAT, 733, 0.62), D = field(LAT * 2, 1291, 0.38), F = [field(8, 77, 0.5), field(16, 78, 0.27), field(32, 79, 0.14), field(64, 80, 0.07), field(128, 81, 0.04)];
  for (let i = 0; i < N * N; i++) { let f = 0; for (const q of F) f += q[i]; d[i * 4] = A[i] * 255; d[i * 4 + 1] = B[i] * 255; d[i * 4 + 2] = (C[i] + D[i]) * 255; d[i * 4 + 3] = f / 1.02 * 255; }
  const t = NT.value = new THREE.DataTexture(d, N, N, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; }
// r, g: two plain fields of soft patches; b: the same with finer ones on top; a: cloudy, from large to small
export const NOISEFN = `uniform sampler2D nT;
float vN(vec2 p){ return texture2D(nT, p * ${1 / LAT}).r; }
float fbm2(vec2 p){ return texture2D(nT, p * ${1 / LAT}).b; }
`;
const NOISE = 'varying vec3 vWPd, vWNd;\n' + NOISEFN;

// Weather, shared by every material below: wxA = wet, snow lying, shadows of clouds, time; wxB = how far trees are drawn, wind;
// wxS, wxH: colour of the sky above and at the horizon, for what wet ground mirrors.
export const WX = { wxA: { value: new THREE.Vector4(0, 0, 0, 0) }, wxB: { value: new THREE.Vector4(1e6, 0.5, 0, 0) }, wxS: { value: new THREE.Color() }, wxH: { value: new THREE.Color() },
  // one's own headlights: wxL = place, strength; wxD = direction
  wxL: { value: new THREE.Vector4(0, 0, 0, 0) }, wxD: { value: new THREE.Vector3(0, 0, 1) },
  // how much fine detail is drawn: the road, rooms behind windows, the roadside in the paint, the grain of the lacquer (real.js, fx)
  wxQ: { value: new THREE.Vector4(1, 1, 1, 1) } };
export function detail(m, opt = {}) {
  if (!m || m.userData.detail) return m;
  const o = { macro: 0.16, macroScale: 1 / 38, fine: 0.07, fineScale: 1 / 3.1, rough: 0.12, tint: [1, 1, 1], tintAmt: 0, wet: 0.45, snow: 1, sway: 0, ...opt };
  m.userData.detail = o;
  const prev = m.onBeforeCompile;
  // the numbers go in as uniforms, so every material of the same kind shares one shader program
  const U = { dS: { value: new THREE.Vector4(o.macroScale, o.fineScale, 2 * o.macro, 2 * o.fine) }, dT: { value: new THREE.Vector4(...o.tint, o.tintAmt) }, dR: { value: 2 * o.rough }, dK: { value: new THREE.Vector3(o.wet, o.snow, o.sway) }, nT: NT, ...WX };
  m.onBeforeCompile = (sh, r) => {
    prev && prev.call(m, sh, r);
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPd, vWNd; uniform vec4 wxA, wxB; uniform vec3 dK;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
  #ifdef USE_INSTANCING
  { vec3 o = (modelMatrix * vec4(instanceMatrix[3].xyz, 1.)).xyz; transformed *= 1. - smoothstep(wxB.x * 0.82, wxB.x, distance(cameraPosition.xz, o.xz));      // they grow out of the ground at the edge of what is drawn
    if (dK.z > 0.) { float h = max(0., transformed.y - 1.) * dK.z * wxB.y; transformed.x += sin(wxA.w * 1.3 + o.x * .13 + transformed.z) * h * .022; transformed.z += sin(wxA.w * 1.7 + o.z * .11 + transformed.x) * h * .016; } }
  #endif`)
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
  { vec4 wpd = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    wpd = instanceMatrix * wpd;
  #endif
    vWPd = (modelMatrix * wpd).xyz; vec3 wn = objectNormal;
  #ifdef USE_INSTANCING
    wn = mat3(instanceMatrix) * wn;
  #endif
    vWNd = mat3(modelMatrix) * wn; }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec4 dS, dT, wxA, wxB, wxL, wxQ; uniform vec3 dK, wxS, wxH, wxD; uniform float dR;\n' + NOISE)
      .replace('#include <map_fragment>', `#include <map_fragment>
  float nM = fbm2(vWPd.xz * dS.x); vec4 nF4 = texture2D(nT, (vWPd.xz * dS.y + vWPd.y * vec2(.21, .13)) * 0.03125);
  { float nF = nF4.r;
    diffuseColor.rgb *= 1.0 + (nM - 0.5) * dS.z + (nF - 0.5) * dS.w;
    diffuseColor.rgb *= mix(vec3(1.0), dT.rgb, smoothstep(0.45, 0.8, nM) * dT.w);
  }
  float sK = 1., sN = 0.;
  /*surface*/
  float wUp = abs(normalize(vWNd + vec3(0., 1e-4, 0.)).y), wWet = wxA.x * dK.x, wPud = 0.;
  if (wxA.z > 0.) diffuseColor.rgb *= 1. - wxA.z * .4 * smoothstep(.42, .66, vN(vWPd.xz * .0023 + wxA.w * vec2(.021, .009)));      // shadows of the clouds, drifting
  if (wWet > .01) { wPud = smoothstep(.52, .7, vN(vWPd.xz * vec2(.23, .23)) * .7 + nM * .35) * step(.9, wUp) * wWet; diffuseColor.rgb *= 1. - .42 * wWet - .15 * wPud; }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
  if (wxA.y > .01) { sN = min(1., wxA.y * dK.y) * smoothstep(.5, .8, wUp + (nM - .5) * .5) * sK; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.8, .85, .92), sN); }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  if (wWet > .01) { vec3 vv = normalize(cameraPosition - vWPd); float fr = .025 + .85 * pow(clamp(1. - vv.y, 0., 1.), 5.); totalEmissiveRadiance += mix(wxH, wxS, clamp(vv.y * 2.2, 0., 1.)) * fr * wWet * (.35 + .75 * wPud) * wUp * (.86 + .28 * vN(vWPd.xz * 7. + wxA.w * 5.)); }
  if (wxL.w > .01) { vec3 q = vWPd - wxL.xyz; float al = dot(q, wxD); if (al > .2 && al < 130.) { vec3 si = q - wxD * al; float up = si.y; si.y = 0.; float w = length(si) / (2. + al * .4), h = up / (al + 1.5);
    float b = exp(-w * w * 1.7) * smoothstep(.2, 4., al) * (exp(-al * .021) * 2.3 + .15) * mix(1., .2, smoothstep(-.01, .09, h)) * smoothstep(130., 80., al);
    // light that grazes over snow: every clod has a bright side and a shadow behind it
    if (sN > .08 && al < 60.) { vec2 g = wxD.xz * .2, P = vWPd.xz; float r = vN((P + g) * 1.9) - vN(P * 1.9) + .55 * (vN((P + g * .4) * 6.1) - vN(P * 6.1)); b *= (1. - .7 * sN) * clamp(1. + r * 5.2 * sN * smoothstep(60., 12., al), .3, 1.9); }
    totalEmissiveRadiance += diffuseColor.rgb * vec3(1., .9, .72) * b * wxL.w * (1. - .15 * wWet); } }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
  roughnessFactor = clamp(roughnessFactor * (1.0 + (nF4.g - 0.5) * dR), 0.04, 1.0);
  roughnessFactor = mix(roughnessFactor, mix(.46, .15, min(1., wPud * 1.6)), wWet);`);
  };
  const key = m.customProgramCacheKey ? m.customProgramCacheKey.bind(m) : () => '';
  m.customProgramCacheKey = () => key() + '|det';
  m.needsUpdate = true;
  return m;
}

// ---------------------------------------------------------------- haze and the light of the sky
// The haze brightens towards the sun. Both numbers are plain arrays on purpose: three.js copies a Vector into every material,
// but passes an array on as it is, so one change here reaches every material that has fog.
export const FOGSUN = new Float32Array([0, 1, 0, 0]), FOGGLOW = new Float32Array(3);
export const BOUNCE = new Float32Array(3);      // what sunlit ground and the houses across the street throw back onto a wall
export const HAZEFN = `uniform vec4 fogSun; uniform vec3 fogGlow;
vec3 hazeGlow(vec3 d){ float s = max(dot(d, fogSun.xyz), 0.); s *= s; s *= s; return fogGlow * s * (.35 + .65 * s * s); }
`;
// (highp is not for show: without it a phone keeps 16 bits of a whole number, the mask becomes nought, and every pixel counts as broken: a black screen)
export const SOUND = 'vec4 sound(sampler2D s, vec2 u){ highp vec4 c = texture2D(s, u); highp uint i = 0x7f800000u; highp uvec3 b = floatBitsToUint(c.rgb) & i; return b.x == i || b.y == i || b.z == i ? vec4(0., 0., 0., 1.) : c; }\n';
export const HAZEU = { fogSun: { value: FOGSUN }, fogGlow: { value: FOGGLOW } };
{ const C = THREE.ShaderChunk;
  C.fog_pars_vertex = '#ifdef USE_FOG\n varying float vFogDepth; varying vec3 vFogW;\n#endif'; C.fog_vertex = '#ifdef USE_FOG\n vFogDepth = - mvPosition.z; vFogW = mvPosition.xyz * mat3( viewMatrix );\n#endif';
  C.fog_pars_fragment = '#ifdef USE_FOG\n uniform vec3 fogColor; varying float vFogDepth; varying vec3 vFogW; uniform float fogNear, fogFar;\n' + HAZEFN + '#endif';
  C.fog_fragment = '#ifdef USE_FOG\n float fogFactor = max( smoothstep( fogNear, fogFar, vFogDepth ), .42 * ( 1. - exp( - vFogDepth * .00085 ) ) );\n gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor + hazeGlow( normalize( vFogW ) ), fogFactor );\n#endif';
  for (const L of [THREE.UniformsLib.fog, ...Object.values(THREE.ShaderLib).map((q) => q.uniforms).filter((u) => u.fogColor)]) Object.assign(L, { fogSun: { value: FOGSUN }, fogGlow: { value: FOGGLOW } });
  // A pixel that is not a number (a root or a power of something a hair below nothing; PCs are strict about it, most phones are not) spreads in the glow
  // over the whole picture and blacks it out for a moment. None gets out of a material, and the two passes behind it let none in (sound, below).
  // It is told by its bits: compilers are free to leave out a comparison of a number with itself.
  C.opaque_fragment = C.opaque_fragment + '\n { highp uint i_ = 0x7f800000u; highp vec3 f_ = gl_FragColor.rgb; highp uvec3 b_ = floatBitsToUint( f_ ) & i_; if ( b_.x == i_ || b_.y == i_ || b_.z == i_ ) gl_FragColor.rgb = vec3( 0. ); } gl_FragColor.rgb = min( gl_FragColor.rgb, vec3( 8000. ) );\n';
  // the light probe (real.js, SkyLight) only ever holds two bands
  const A = 'vec3 shGetIrradianceAt( in vec3 normal, in vec3 shCoefficients[ 9 ] ) {', P = C.lights_pars_begin, a = P.indexOf(A), b = P.indexOf('}', a);
  if (a >= 0) C.lights_pars_begin = P.slice(0, a) + A + ' return max( vec3( 0. ), shCoefficients[ 0 ] * 0.886227 + ( shCoefficients[ 1 ] * normal.y + shCoefficients[ 2 ] * normal.z + shCoefficients[ 3 ] * normal.x ) * 1.023328 ); ' + P.slice(b); }

// ---------------------------------------------------------------- textures
function cv(w, h, f) { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); return c; }
function tex(c, srgb = true) { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t; }
let s0 = 91; const rnd = () => ((s0 = (s0 * 16807) % 2147483647) / 2147483647);
// smooth multi-octave noise into a canvas channel (tileable: lattice wraps)
function noiseField(W, H, cells, oct = 4) {
  const out = new Float32Array(W * H);
  let amp = 1, tot = 0;
  for (let o = 0; o < oct; o++) {
    const n = cells << o, L = new Float32Array(n * n); for (let i = 0; i < L.length; i++) L[i] = rnd();
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const fx = x / W * n, fy = y / H * n, ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy;
      const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
      const a = L[(iy % n) * n + ix % n], b = L[(iy % n) * n + (ix + 1) % n], c = L[((iy + 1) % n) * n + ix % n], d = L[((iy + 1) % n) * n + (ix + 1) % n];
      out[y * W + x] += ((a * (1 - sx) + b * sx) * (1 - sy) + (c * (1 - sx) + d * sx) * sy) * amp;
    }
    tot += amp; amp *= 0.5;
  }
  for (let i = 0; i < out.length; i++) out[i] /= tot;
  return out;
}

// Asphalt across the road: a darker oil band in the middle of each lane, lighter wheel tracks, a broad mottling.
// u: across the road (0..1 = -EDGE..EDGE), v: 24 m. Stones, cracks and patches are laid over it (ground.js).
export function asphaltTex(EDGE) {
  const W = 256, H = 256, N = noiseField(W, H, 4, 4);
  return tex(cv(W, H, (g) => {
    const img = g.createImageData(W, H), d = img.data, X = (m) => (m / (2 * EDGE) + 0.5) * W, tr = [], oil = [-5.25, -1.75, 1.75, 5.25].map(X), tw = W / (2 * EDGE) * 0.42, ow = W / (2 * EDGE) * 0.55, A = new Float32Array(W);
    for (const ln of [-5.25, -1.75, 1.75, 5.25]) for (const o of [-0.85, 0.85]) tr.push(X(ln + o));
    for (let x = 0; x < W; x++) { for (const t of tr) { const q = (x - t) / tw; if (q > -1 && q < 1) A[x] += 9 * (1 - q * q); } for (const t of oil) { const q = (x - t) / ow; if (q > -1 && q < 1) A[x] -= 10 * (1 - q * q); } }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const n = N[y * W + x] - 0.5, v = 67 + n * 24 + A[x] * (1 + n * 1.2), i = (y * W + x) * 4; d[i] = v; d[i + 1] = v; d[i + 2] = v + 2; d[i + 3] = 255; }
    g.putImageData(img, 0, 0);
  }));
}
// four squares of damage, one above the other: tar-sealed cracks, a repaired trench, square patches, crazed old asphalt.
// Colour times two is laid over the road (grey 128 changes nothing), alpha says where; all fade out at the top and bottom.
export function crackTex() {
  const W = 512, Q = 512, c = cv(W, Q * 4, (g) => {
    g.lineCap = 'round'; g.lineJoin = 'round'; const line = (x, y, n, sx, sy, w, a) => { g.strokeStyle = `rgba(38,38,40,${a})`; g.lineWidth = w; g.beginPath(); g.moveTo(x, y); for (let i = 0; i < n; i++) { x += sx * (0.6 + rnd() * 0.8) + (rnd() - 0.5) * 16; y += sy * (0.6 + rnd() * 0.8) + (rnd() - 0.5) * 12; g.lineTo(x, y); } g.stroke(); return [x, y]; };
    const patch = (x, y, w, h, v, a) => { g.fillStyle = `rgba(${v},${v},${v + 2},${a})`; g.fillRect(x, y, w, h); g.strokeStyle = `rgba(30,30,32,${a * 0.8})`; g.lineWidth = 2.5; g.strokeRect(x, y, w, h); };
    for (let k = 0; k < 7; k++) { const e = line(rnd() * W, 60 + rnd() * 340, 10, (rnd() - 0.5) * 10, 16, 2 + rnd() * 2, 0.75); if (rnd() < 0.6) line(e[0], e[1] - 60, 6, 26, (rnd() - 0.5) * 20, 1.6, 0.6); }
    for (let k = 0; k < 2; k++) line(0, 120 + k * 230 + rnd() * 60, 22, 24, 0, 2.4, 0.7);
    patch(0, Q + 200, W, 74, 88, 0.85); patch(W * 0.56, Q + 330, 120, 70, 96, 0.8);
    patch(W * 0.12, Q * 2 + 90, 130, 250, 84, 0.85); patch(W * 0.6, Q * 2 + 260, 150, 120, 156, 0.7); line(W * 0.12, Q * 2 + 340, 9, 6, -18, 2, 0.6);
    for (let k = 0; k < 90; k++) { const x = W * (0.2 + 0.6 * rnd()), y = Q * 3 + 90 + rnd() * 330, a = rnd() * 6.283; line(x, y, 3, Math.cos(a) * 15, Math.sin(a) * 15, 1.1, 0.55); }
    g.globalCompositeOperation = 'destination-in'; for (let k = 0; k < 4; k++) void 0;
    const m = g.getImageData(0, 0, W, Q * 4), D = m.data; for (let y = 0; y < Q * 4; y++) { const f = (y % Q) / Q, e = Math.min(1, Math.min(f, 1 - f) * 14); if (e < 1) for (let x = 0; x < W; x++) D[(y * W + x) * 4 + 3] *= Math.max(0, e - 0.15) / 0.85; } g.putImageData(m, 0, 0);
  });
  const t = new THREE.CanvasTexture(c); t.wrapS = THREE.RepeatWrapping; t.anisotropy = 8; return t;
}
// worn road paint: speckled, slightly translucent where tyres run over it
export function paintTex() {
  const W = 128, H = 256, N = noiseField(W, H, 4, 4);
  return tex(cv(W, H, (g) => {
    const img = g.createImageData(W, H), d = img.data;
    for (let i = 0; i < W * H; i++) { const v = 200 + N[i] * 55 - (rnd() < 0.12 ? 70 * rnd() : 0); d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; d[i * 4 + 3] = 255; }
    g.putImageData(img, 0, 0);
  }));
}
// grass blade card alpha texture is avoided on purpose (alpha testing is slow on phone GPUs): grass is geometry
// what a shiny car reflects besides the sky: the ground under it and a dark, uneven horizon. Without these the paint
// looks like plastic lit from everywhere. Colours follow the time of day (k: brightness, tint: warm or cold).
export function envGround(scene, ground = [0.20, 0.195, 0.185], far = [0.10, 0.11, 0.10]) {
  let o = scene.userData.ground;
  if (!o) {
    const g = new THREE.Mesh(new THREE.CircleGeometry(80, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ fog: false, toneMapped: false })); g.position.y = -1.0;
    const N = 180, pos = [], idx = [];           // a soft skyline: slow waves only, a jagged one shows up as teeth along the doors
    for (let i = 0; i <= N; i++) { const a = i / N * Math.PI * 2, q = 3.6 + 1.5 * Math.sin(a * 2 + 0.7) + 1.1 * Math.sin(a * 5 + 2.1) + 0.5 * Math.sin(a * 9); pos.push(Math.cos(a) * 60, -1.2, Math.sin(a) * 60, Math.cos(a) * 60, q, Math.sin(a) * 60); if (i) { const k = i * 2; idx.push(k - 2, k - 1, k, k - 1, k + 1, k); } }
    const r = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)).setIndex(idx), new THREE.MeshBasicMaterial({ fog: false, toneMapped: false, side: THREE.DoubleSide }));
    g.renderOrder = r.renderOrder = 20; g.material.depthTest = true; scene.add(g, r); o = scene.userData.ground = { g, r };
  }
  o.g.material.color.setRGB(...ground); o.r.material.color.setRGB(...far);
}

// ---------------------------------------------------------------- shadows
// A mesh with this material throws a shadow but is never drawn itself: it is switched on only while the shadow map is
// being filled. Lets a car with 30 000 triangles throw the shadow of one with 600.
export const SHADOW_ONLY = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }); SHADOW_ONLY.visible = false;
export function shadowOnlyHooks(scene, light) {
  const up = light.shadow.updateMatrices.bind(light.shadow); shadowTarget(light);
  light.shadow.updateMatrices = (l) => { SHADOW_ONLY.visible = true; const m = l.shadow.map; if (m.depthTexture && m.texture !== m.depthTexture) { m.userData0 = m.texture; m.texture = m.depthTexture; } up(l); };
  scene.onAfterRender = () => { SHADOW_ONLY.visible = false; };
}
// The shadow map is a real depth picture that the graphics chip compares and blends by itself (four soft samples per look-up),
// instead of depths packed into colours that the shader unpacks sixteen times per pixel.
export function shadowTarget(light) {
  const S = light.shadow, n = S.mapSize.x, old = S.map; if (old) { if (old.userData0) old.texture = old.userData0; old.depthTexture?.dispose(); old.dispose(); }
  const d = new THREE.DepthTexture(n, n, THREE.UnsignedShortType); d.compareFunction = THREE.LessEqualCompare; d.minFilter = d.magFilter = THREE.LinearFilter;
  S.map = new THREE.WebGLRenderTarget(n, n, { format: THREE.RedFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthTexture: d, generateMipmaps: false }); S.map.texture.name = 'sunShadow'; S.camera.updateProjectionMatrix();
}
{ const C = THREE.ShaderChunk, F = C.shadowmap_pars_fragment, a = F.indexOf('float getShadow('), b = F.indexOf('vec2 cubeToUV(');
  // The shadowed area is a disc that fades out towards its rim, so shadows grow in instead of popping up along a line.
  // Walls lit almost edge-on get fine stripes from their own shadow: the limit allows for how fast their depth changes per shadow pixel.
  C.shadowmap_pars_fragment = F.slice(0, a).replace('uniform sampler2D directionalShadowMap[', 'uniform highp sampler2DShadow directionalShadowMap[') + `
  float getShadow( sampler2DShadow shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord ) {
    vec3 q = shadowCoord.xyz / shadowCoord.w; float rim = 1. - smoothstep( .37, .495, length( q.xy - .5 ) );
    vec3 px = dFdx( q ), py = dFdy( q ); float dt = px.x * py.y - px.y * py.x;
    if ( rim <= 0. || q.z > 1. ) return 1.;
    q.z += shadowBias; if ( abs( dt ) > 1e-14 ) { vec2 sl = abs( vec2( py.y * px.z - px.y * py.z, px.x * py.z - py.x * px.z ) / dt ); q.z -= min( 2. * ( sl.x + sl.y ) / shadowMapSize.x, .0014 ); }
    vec2 uv = q.xy * shadowMapSize, b = floor( uv + .5 ), f = uv + .5 - b, k = 1. / shadowMapSize; b = ( b - .5 ) * k;
    // a soft 5 x 5 blend from nine look-ups
    vec3 w0 = vec3( 4. - 3. * f.x, 7., 1. + 3. * f.x ), w1 = vec3( 4. - 3. * f.y, 7., 1. + 3. * f.y );
    vec3 u = vec3( ( 3. - 2. * f.x ) / w0.x - 2., ( 3. + f.x ) / 7., f.x / w0.z + 2. ) * k.x, v = vec3( ( 3. - 2. * f.y ) / w1.x - 2., ( 3. + f.y ) / 7., f.y / w1.z + 2. ) * k.y;
    float s = w1.x * ( w0.x * texture( shadowMap, vec3( b + vec2( u.x, v.x ), q.z ) ) + w0.y * texture( shadowMap, vec3( b + vec2( u.y, v.x ), q.z ) ) + w0.z * texture( shadowMap, vec3( b + vec2( u.z, v.x ), q.z ) ) )
      + w1.y * ( w0.x * texture( shadowMap, vec3( b + vec2( u.x, v.y ), q.z ) ) + w0.y * texture( shadowMap, vec3( b + vec2( u.y, v.y ), q.z ) ) + w0.z * texture( shadowMap, vec3( b + vec2( u.z, v.y ), q.z ) ) )
      + w1.z * ( w0.x * texture( shadowMap, vec3( b + vec2( u.x, v.z ), q.z ) ) + w0.y * texture( shadowMap, vec3( b + vec2( u.y, v.z ), q.z ) ) + w0.z * texture( shadowMap, vec3( b + vec2( u.z, v.z ), q.z ) ) );
    return mix( 1., s / 144., shadowIntensity * rim );
  }
  ` + F.slice(b); }
// Lamps that are out, or do not reach this pixel, are not worked out at all; nor is the gleam of the sun on matt surfaces, where it cannot be seen.
{ const C = THREE.ShaderChunk; let L = C.lights_fragment_begin, n = 0;
  C.lights_fragment_begin = L.replace(/RE_Direct\( directLight/g, (m) => (n++ < 2 ? 'if ( directLight.visible ) ' + m : m));
  C.lights_physical_pars_fragment = C.lights_physical_pars_fragment.replace('reflectedLight.directSpecular += irradiance * BRDF_GGX(', 'if ( material.roughness < 0.97 ) reflectedLight.directSpecular += smoothstep( 0.97, 0.88, material.roughness ) * irradiance * BRDF_GGX('); }
