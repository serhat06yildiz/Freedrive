// Realism helpers shared by the canyon, towns and fields.
//
// detail(material, opt): breaks up flat, evenly coloured surfaces with world-space variation that no texture repeat
// can show: large soft patches (dry / damp, sun-bleached / dirty), a finer mottling and a little roughness variation.
// It is a few value-noise lookups per pixel, injected into the material's own shader, so it costs one draw call less
// than any decal approach and nothing on the CPU.
import * as THREE from 'three';

const NOISE = `
varying vec3 vWPd, vWNd;
float hN(vec2 p){ p = mod(p, 289.); p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hN(i), hN(i + vec2(1, 0)), f.x), mix(hN(i + vec2(0, 1)), hN(i + vec2(1, 1)), f.x), f.y); }
float fbm2(vec2 p){ return vN(p) * 0.62 + vN(p * 2.13 + 7.1) * 0.38; }
`;

// Weather, shared by every material below: wxA = wet, snow lying, shadows of clouds, time; wxB = how far trees are drawn, wind;
// wxS, wxH: colour of the sky above and at the horizon, for what wet ground mirrors.
export const WX = { wxA: { value: new THREE.Vector4(0, 0, 0, 0) }, wxB: { value: new THREE.Vector4(1e6, 0.5, 0, 0) }, wxS: { value: new THREE.Color() }, wxH: { value: new THREE.Color() },
  // one's own headlights: wxL = place, strength; wxD = direction
  wxL: { value: new THREE.Vector4(0, 0, 0, 0) }, wxD: { value: new THREE.Vector3(0, 0, 1) } };
export function detail(m, opt = {}) {
  if (!m || m.userData.detail) return m;
  const o = { macro: 0.16, macroScale: 1 / 38, fine: 0.07, fineScale: 1 / 3.1, rough: 0.12, tint: [1, 1, 1], tintAmt: 0, wet: 0.45, snow: 1, sway: 0, ...opt };
  m.userData.detail = o;
  const prev = m.onBeforeCompile;
  // the numbers go in as uniforms, so every material of the same kind shares one shader program
  const U = { dS: { value: new THREE.Vector4(o.macroScale, o.fineScale, 2 * o.macro, 2 * o.fine) }, dT: { value: new THREE.Vector4(...o.tint, o.tintAmt) }, dR: { value: 2 * o.rough }, dK: { value: new THREE.Vector3(o.wet, o.snow, o.sway) }, ...WX };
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
      .replace('#include <common>', '#include <common>\nuniform vec4 dS, dT, wxA, wxB, wxL; uniform vec3 dK, wxS, wxH, wxD; uniform float dR;\n' + NOISE)
      .replace('#include <map_fragment>', `#include <map_fragment>
  float nM = fbm2(vWPd.xz * dS.x);
  { float nF = vN(vWPd.xz * dS.y + vWPd.y * 0.21);
    diffuseColor.rgb *= 1.0 + (nM - 0.5) * dS.z + (nF - 0.5) * dS.w;
    diffuseColor.rgb *= mix(vec3(1.0), dT.rgb, smoothstep(0.45, 0.8, nM) * dT.w);
  }
  float wUp = abs(normalize(vWNd + vec3(0., 1e-4, 0.)).y), wWet = wxA.x * dK.x, wPud = 0.;
  if (wxA.z > 0.) diffuseColor.rgb *= 1. - wxA.z * .4 * smoothstep(.42, .66, vN(vWPd.xz * .0023 + wxA.w * vec2(.021, .009)));      // shadows of the clouds, drifting
  if (wWet > .01) { wPud = smoothstep(.52, .7, vN(vWPd.xz * vec2(.23, .23)) * .7 + nM * .35) * step(.9, wUp) * wWet; diffuseColor.rgb *= 1. - .42 * wWet - .15 * wPud; }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
  if (wxA.y > .01) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.8, .85, .92), min(1., wxA.y * dK.y) * smoothstep(.5, .8, wUp + (nM - .5) * .5));`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  if (wWet > .01) { vec3 vv = normalize(cameraPosition - vWPd); float fr = .025 + .85 * pow(1. - max(vv.y, 0.), 5.); totalEmissiveRadiance += mix(wxH, wxS, clamp(vv.y * 2.2, 0., 1.)) * fr * wWet * (.35 + .75 * wPud) * wUp * (.86 + .28 * vN(vWPd.xz * 7. + wxA.w * 5.)); }
  if (wxL.w > .01) { vec3 q = vWPd - wxL.xyz; float al = dot(q, wxD); if (al > .2 && al < 130.) { vec3 si = q - wxD * al; float up = si.y; si.y = 0.; float w = length(si) / (2. + al * .4), h = up / (al + 1.5);
    float b = exp(-w * w * 1.7) * smoothstep(.2, 4., al) * (exp(-al * .021) * 2.3 + .15) * mix(1., .2, smoothstep(-.01, .09, h)) * smoothstep(130., 80., al);
    totalEmissiveRadiance += diffuseColor.rgb * vec3(1., .9, .72) * b * wxL.w * (1. - .15 * wWet); } }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
  roughnessFactor = clamp(roughnessFactor * (1.0 + (vN(vWPd.xz * dS.x * 6.0) - 0.5) * dR), 0.04, 1.0);
  roughnessFactor = mix(roughnessFactor, mix(.46, .09, min(1., wPud * 1.6)), wWet);`);
  };
  const key = m.customProgramCacheKey ? m.customProgramCacheKey.bind(m) : () => '';
  m.customProgramCacheKey = () => key() + '|det';
  m.needsUpdate = true;
  return m;
}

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

// Asphalt: mid-grey binder with light aggregate, darker oil band in the middle of each lane, lighter polished
// wheel tracks, sealed crack lines and the odd repaired patch. u: across the road (0..1 = -EDGE..EDGE), v: 24 m.
export function asphaltTex(EDGE) {
  const W = 512, H = 1024;
  const N = noiseField(W, H, 4, 5);
  const c = cv(W, H, (g) => {
    const img = g.createImageData(W, H), d = img.data;
    const X = (m) => (m / (2 * EDGE) + 0.5) * W;
    const tracks = []; for (const ln of [-5.25, -1.75, 1.75, 5.25]) for (const o of [-0.85, 0.85]) tracks.push(X(ln + o));
    const oil = [-5.25, -1.75, 1.75, 5.25].map(X), tw = W / (2 * EDGE) * 0.42, ow = W / (2 * EDGE) * 0.55;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let v = 66 + (N[y * W + x] - 0.5) * 30;
      for (const t of tracks) { const q = (x - t) / tw; if (q > -1 && q < 1) v += 9 * (1 - q * q); }
      for (const t of oil) { const q = (x - t) / ow; if (q > -1 && q < 1) v -= 10 * (1 - q * q); }
      const r = rnd(); if (r < 0.06) v += 30 * rnd(); else if (r < 0.1) v -= 22 * rnd();
      const i = (y * W + x) * 4; d[i] = v; d[i + 1] = v; d[i + 2] = v + 3; d[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    // repaired patches (slightly darker, square-ish)
    for (let k = 0; k < 1; k++) { g.fillStyle = `rgba(25,25,28,${0.15 + rnd() * 0.1})`; g.fillRect(rnd() * W, rnd() * H, 30 + rnd() * 90, 40 + rnd() * 140); }
    // sealed cracks: thin dark tar lines, mostly along the road
    g.strokeStyle = 'rgba(18,18,20,0.4)'; g.lineCap = 'round';
    for (let k = 0; k < 6; k++) {
      g.lineWidth = 1 + rnd() * 1.5; g.beginPath(); let x = rnd() * W, y = rnd() * H; g.moveTo(x, y);
      const along = rnd() < 0.7; for (let j = 0; j < 8; j++) { x += along ? (rnd() - 0.5) * 18 : 10 + rnd() * 20; y += along ? 12 + rnd() * 30 : (rnd() - 0.5) * 16; g.lineTo(x, y); }
      g.stroke();
    }
  });
  return tex(c);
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
// rock / earth: layered strata, cracks, lichen and dust, multi-octave so it reads at 2 m and at 80 m
export function rockTex2() {
  const W = 512, H = 512, N = noiseField(W, H, 4, 6), M = noiseField(W, H, 2, 3);
  return tex(cv(W, H, (g) => {
    const img = g.createImageData(W, H), d = img.data;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x, strata = Math.sin(y * 0.11 + M[i] * 9) * 0.5 + Math.sin(y * 0.037 + M[i] * 4) * 0.5;
      let v = 168 + (N[i] - 0.5) * 70 + strata * 16;
      const lich = Math.max(0, M[i] - 0.62) * 2.2;
      d[i * 4] = v * (1 - lich * 0.25); d[i * 4 + 1] = v * (0.97 + lich * 0.05); d[i * 4 + 2] = v * (0.92 - lich * 0.2); d[i * 4 + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    g.strokeStyle = 'rgba(35,22,15,0.4)';
    for (let k = 0; k < 70; k++) { g.lineWidth = 0.8 + rnd() * 1.6; g.beginPath(); let x = rnd() * W, y = rnd() * H; g.moveTo(x, y); for (let j = 0; j < 7; j++) { x += (rnd() - 0.5) * 26; y += rnd() * 22; g.lineTo(x, y); } g.stroke(); }
  }));
}
// soil / gravel ground: pebbles of different sizes and colours on fine dirt
export function groundTex2() {
  const W = 256, H = 256, N = noiseField(W, H, 4, 5);
  return tex(cv(W, H, (g) => {
    const img = g.createImageData(W, H), d = img.data;
    for (let i = 0; i < W * H; i++) { const v = 175 + (N[i] - 0.5) * 60 + (rnd() - 0.5) * 18; d[i * 4] = v; d[i * 4 + 1] = v * 0.98; d[i * 4 + 2] = v * 0.94; d[i * 4 + 3] = 255; }
    g.putImageData(img, 0, 0);
    for (let k = 0; k < 900; k++) { const r = 0.6 + rnd() * 2.2, v = 120 + rnd() * 110 | 0; g.fillStyle = `rgba(${v},${v * 0.97 | 0},${v * 0.92 | 0},0.75)`; g.beginPath(); g.ellipse(rnd() * W, rnd() * H, r, r * (0.6 + rnd() * 0.4), rnd() * 3, 0, 7); g.fill(); }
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
  const up = light.shadow.updateMatrices.bind(light.shadow);
  light.shadow.updateMatrices = (l) => { SHADOW_ONLY.visible = true; up(l); };
  scene.onAfterRender = () => { SHADOW_ONLY.visible = false; };
}
// the shadowed area is a disc that fades out towards its rim, so shadows grow in instead of popping up along a line
{ const C = THREE.ShaderChunk, k = 'return mix( 1.0, shadow, shadowIntensity );', i = C.shadowmap_pars_fragment.indexOf(k);
  if (i >= 0) C.shadowmap_pars_fragment = C.shadowmap_pars_fragment.slice(0, i) + 'return mix( 1.0, shadow, shadowIntensity * ( 1.0 - smoothstep( 0.37, 0.495, length( shadowCoord.xy - 0.5 ) ) ) );' + C.shadowmap_pars_fragment.slice(i + k.length);
  // walls lit almost edge-on get fine stripes from their own shadow: allow for how fast their depth changes per shadow pixel
  const z = 'shadowCoord.z += shadowBias;', j = C.shadowmap_pars_fragment.indexOf(z) + z.length;
  if (j >= z.length) C.shadowmap_pars_fragment = C.shadowmap_pars_fragment.slice(0, j) + `
    { vec3 px = dFdx( shadowCoord.xyz ), py = dFdy( shadowCoord.xyz ); float dt = px.x * py.y - px.y * py.x;
      if ( abs( dt ) > 1e-14 ) { vec2 sl = abs( vec2( py.y * px.z - px.y * py.z, px.x * py.z - py.x * px.z ) / dt ); shadowCoord.z -= min( 2.0 * ( sl.x + sl.y ) / shadowMapSize.x, 0.0014 ); } }` + C.shadowmap_pars_fragment.slice(j); }
