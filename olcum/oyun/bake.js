// Close-up pictures of the ground, drawn once by the graphics chip when the game starts: soil, grass, rock and asphalt.
// Each is a seamless square that holds, instead of a finished colour, what the light needs: which way every grain leans
// (red, green), how light or dark it is (blue) and one more thing that differs per picture (alpha). The colour itself comes
// from the place, so one picture serves red earth and pale marl alike. Nothing is downloaded and drawing them takes a blink.
import * as THREE from 'three';

export const SOIL = { value: null }, GRASS = { value: null }, ROCK = { value: null }, ASPH = { value: null }, CT = { value: null };

const COMMON = `precision highp float; varying vec2 vUv; uniform float px;
float h1(vec2 p, float per, float s){ p = mod(p, per); vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973) + s * .1731); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 h2(vec2 p, float per, float s){ return vec2(h1(p, per, s), h1(p, per, s + 7.7)); }
float vn(vec2 p, float per, float s){ vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6. - 15.) + 10.); return mix(mix(h1(i, per, s), h1(i + vec2(1, 0), per, s), f.x), mix(h1(i + vec2(0, 1), per, s), h1(i + vec2(1, 1), per, s), f.x), f.y); }
float fbm(vec2 u, float per, float s){ float a = .5, r = 0., n = 0.; for (int i = 0; i < 6; i++) { r += a * vn(u * per, per, s + float(i)); n += a; per *= 2.; a *= .5; } return r / n; }
// nearest and second nearest of points strewn over squares, and which one it is
vec4 wor(vec2 p, vec2 per, float s){ vec2 i = floor(p), f = p - i; float a = 9., b = 9.; vec2 id = vec2(0.); for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++) { vec2 g = vec2(x, y), c = mod(i + g, per), o = vec2(h1(c, 4096., s), h1(c, 4096., s + 3.1)), r = g + o - f; float d = dot(r, r); if (d < a) { b = a; a = d; id = c; } else if (d < b) b = d; } return vec4(sqrt(a), sqrt(b), h1(id, 4096., s + 5.), h1(id, 4096., s + 9.)); }
float dome(float d, float r){ float q = d / max(r, 1e-3); return q < 1. ? sqrt(1. - q * q) : 0.; }
`;
// S(u): x = lightness, y = the extra one, z unused, w = height in squares of the picture
const SOILS = `vec4 S(vec2 u){
  float b = fbm(u, 5., 1.), m = fbm(u + b * .05, 18., 11.), h = b * .012 + m * .006, l = .5 + (b - .5) * .3 + (m - .5) * .5, st = 0.;
  vec2 w = u + (vec2(vn(u * 40., 40., 3.), vn(u * 40., 40., 4.)) - .5) * .012;
  vec4 a = wor(w * 13., vec2(13.), 21.), c = wor(w * 34., vec2(34.), 22.), e = wor(w * 84., vec2(84.), 23.), k = wor(w * 9., vec2(9.), 29.);
  float ra = (.14 + .24 * a.w) * step(.72, a.z), rc = (.16 + .24 * c.w) * step(.5, c.z), re = (.18 + .22 * e.w) * step(.35, e.z);
  float da = dome(a.x, ra), dc = dome(c.x, rc), de = dome(e.x, re);
  l *= 1. - .3 * smoothstep(ra * 1.5, ra, a.x) * step(.01, ra) - .22 * smoothstep(rc * 1.5, rc, c.x) * step(.01, rc);      // dark where a stone meets the earth
  if (de > 0.) { l = mix(l, .36 + .42 * e.w, .75); st = .6; h += de * .0022; }
  if (dc > 0.) { l = mix(l, .34 + .46 * c.w + (m - .5) * .3, .9); st = .85; h += dc * .0055; }
  if (da > 0.) { l = mix(l, .38 + .38 * a.w + (m - .5) * .5, .95); st = 1.; h += da * .014; }
  float cr = smoothstep(.035, .0, k.y - k.x) * smoothstep(.45, .62, b) * (1. - st); l *= 1. - .35 * cr; h -= cr * .003;                 // dried-out cracks
  l += (vn(u * 512., 512., 31.) - .5) * .16; h += (vn(u * 256., 256., 32.) - .5) * .0012;
  return vec4(l, st, 0., h); }`;
const ROCKS = `vec4 facet(vec2 p, vec2 per, float s){ vec2 i = floor(p), f = p - i; float a = 9., b = 9., t = 0., z = 0.; for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++) { vec2 g = vec2(x, y), c = mod(i + g, per), o = vec2(h1(c, 4096., s), h1(c, 4096., s + 3.1)), r = g + o - f; float d = dot(r, r); if (d < a) { b = a; a = d; z = h1(c, 4096., s + 5.); t = z * .8 - r.x * (h1(c, 4096., s + 6.) - .5) * 1.9 - r.y * (h1(c, 4096., s + 7.) - .5) * 1.9; } else if (d < b) b = d; } return vec4(sqrt(b) - sqrt(a), t, z, 0.); }
vec4 S(vec2 u){
  vec2 w = u + (vec2(fbm(u, 3., 1.), fbm(u, 3., 2.)) - .5) * vec2(.26, .2) + (vec2(fbm(u, 16., 3.), fbm(u, 16., 4.)) - .5) * .05;
  // broken faces, large and small, each tilted its own way; the beds only show here and there
  vec4 a = facet(w * vec2(4., 7.), vec2(4., 7.), 41.), c = facet(w * vec2(11., 17.), vec2(11., 17.), 42.), e = facet(w * vec2(31., 41.), vec2(31., 41.), 43.);
  float n = fbm(u, 5., 7.), f = fbm(u, 40., 8.), y = w.y * 6. + n * 1.1, bed = floor(y), by = y - bed, on = smoothstep(.42, .66, vn(u * 5., 5., 9.));
  float j1 = smoothstep(.10, .0, a.x) * smoothstep(.3, .6, vn(u * 9., 9., 14.)), j2 = smoothstep(.07, .0, c.x) * smoothstep(.45, .7, vn(u * 13., 13., 15.)), gap = smoothstep(.07, .0, min(by, 1. - by)) * on;
  float h = a.y * .034 + c.y * .013 + e.y * .0038 + n * .05 + f * .01 - j1 * .012 - j2 * .005 - gap * .012;
  float run = fbm(vec2(u.x + (vn(u * 4., 4., 16.) - .5) * .06, .37), 16., 13.);      // where water has run down
  float l = .5 + (a.z - .5) * .13 + (c.z - .5) * .13 + (e.z - .5) * .09 + (h1(vec2(bed, 3.), 6., 5.) - .5) * .14 * on + (n - .5) * .4 + (f - .5) * .3 + (run - .5) * .4;
  l *= 1. - .42 * j1 - .3 * j2 - .34 * gap; return vec4(l, clamp(gap * .6 + smoothstep(.5, .7, n) * .8, 0., 1.), 0., h); }`;
const ASPHS = `vec4 S(vec2 u){
  vec4 a = wor(u * 150., vec2(150.), 51.), c = wor(u * 260., vec2(260.), 52.); float m = fbm(u, 6., 53.), r = .3 + .22 * a.w, da = dome(a.x, r), dc = dome(c.x, .42);
  float l = .4 + (m - .5) * .22 + dc * (.02 + .16 * (c.w - .3)); if (da > 0. && a.z > .3) l = mix(l, .34 + .42 * a.w * a.w + .1 * da, .85); l *= 1. - .3 * smoothstep(.55, .75, a.x);
  l += (vn(u * 512., 512., 54.) - .5) * .1; return vec4(l + .06, m, 0., da * .0016 * step(.3, a.z) + dc * .0006); }`;
// clouds: heaped, cauliflower-edged shapes (red), finer puffs to break up their edges (green), thin high streaks (blue)
const CLOUDS = `float puff(vec2 u, float n, float s){ return 1. - min(1., pow(wor(u * n, vec2(n), s).x, 1.6) * 1.15); }
void main(){ vec2 u = vUv, w = u + (vec2(fbm(u, 8., 61.), fbm(u, 8., 62.)) - .5) * .1; float big = fbm(u, 4., 63.); big = clamp((big - .5) * 1.7 + .5, 0., 1.);
  gl_FragColor = vec4(clamp(big * .6 + puff(w, 9., 64.) * .2 + puff(w, 19., 65.) * .12 + puff(w, 43., 66.) * .08, 0., 1.), puff(w, 11., 67.) * .5 + puff(w, 23., 68.) * .3 + puff(w, 51., 69.) * .2, clamp((fbm(vec2(u.x + big * .15, u.y), 5., 70.) - .5) * 1.6 + .5, 0., 1.), 1.); }`;
const MAIN = (k) => `void main(){ vec4 a = S(vUv), b = S(vUv + vec2(px, 0.)), c = S(vUv + vec2(0., px)); vec2 g = clamp(vec2(b.w - a.w, c.w - a.w) / px * ${k}, -1., 1.); gl_FragColor = vec4(g * .5 + .5, clamp(a.x, 0., 1.), clamp(a.y, 0., 1.)); }`;
// the same in two steps where the chip can hold exact heights: every point is worked out once instead of three times
const ONCE = 'void main(){ gl_FragColor = S(vUv); }';
const SLOPE = `precision highp float; uniform float px, k; uniform highp sampler2D t; void main(){ ivec2 n = textureSize(t, 0), i = ivec2(gl_FragCoord.xy); vec4 a = texelFetch(t, i, 0); vec2 g = vec2(texelFetch(t, ivec2((i.x + 1) % n.x, i.y), 0).w, texelFetch(t, ivec2(i.x, (i.y + 1) % n.y), 0).w) - a.w; gl_FragColor = vec4(clamp(g / px * k, -1., 1.) * .5 + .5, clamp(a.x, 0., 1.), clamp(a.y, 0., 1.)); }`;

let done = null;
export function bake(renderer, big) {
  const N = big ? 1024 : 512; if (done) return; done = { renderer, big };
  const rt = (depth, n = N) => { const t = new THREE.WebGLRenderTarget(n, n, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, depthBuffer: depth, anisotropy: big ? 8 : 4 }); return t; };
  const T = done.T = [[SOIL, rt(false)], [ROCK, rt(false)], [ASPH, rt(false)], [GRASS, rt(true)], [CT, rt(false, 512)]]; for (const [u, t] of T) u.value = t.texture;
  paint();
}
function paint() {
  const { renderer: R, big, T } = done, N = big ? 1024 : 512, cam = new THREE.OrthographicCamera(0, 1, 1, 0, -2, 2), sc = new THREE.Scene(), old = R.getRenderTarget(), au = R.autoClear; R.autoClear = true;
  const q = new THREE.PlaneGeometry(1, 1).translate(0.5, 0.5, 0), quad = new THREE.Mesh(q); quad.frustumCulled = false; sc.add(quad);
  const vs = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }';
  const draw = (to, fragmentShader, uniforms) => { const m = new THREE.ShaderMaterial({ uniforms: { px: { value: 1 / N }, ...uniforms }, vertexShader: vs, fragmentShader, depthTest: false, depthWrite: false }); quad.material = m; R.setRenderTarget(to); R.render(sc, cam); m.dispose(); };
  let mid = null; const gl = R.getContext();
  if (R.extensions.has('EXT_color_buffer_float')) {
    mid = new THREE.WebGLRenderTarget(N, N, { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false, colorSpace: THREE.NoColorSpace }); R.setRenderTarget(mid);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) { mid.dispose(); mid = null; }
  }
  [[SOILS, 2.2], [ROCKS, 1.5], [ASPHS, 2.6]].forEach(([S, k], i) => {
    if (mid) { draw(mid, COMMON + S + ONCE); draw(T[i][1], SLOPE, { t: { value: mid.texture }, k: { value: k } }); } else draw(T[i][1], COMMON + S + MAIN(k));
  });
  if (mid) mid.dispose();
  { const m = new THREE.ShaderMaterial({ uniforms: { px: { value: 1 / 512 } }, vertexShader: vs, fragmentShader: COMMON + CLOUDS, depthTest: false, depthWrite: false }); quad.material = m; R.setRenderTarget(T[4][1]); R.render(sc, cam); m.dispose(); }
  // grass: the blades themselves, thousands of them, seen from above; every one is drawn again across the edges so the picture repeats
  const bg = new THREE.ShaderMaterial({ uniforms: { px: { value: 1 / N } }, vertexShader: vs, fragmentShader: COMMON + `void main(){ float m = fbm(vUv, 6., 3.), f = fbm(vUv, 60., 4.); gl_FragColor = vec4(.5, .5, .08 + .16 * m + .12 * f, .5); }`, depthTest: false, depthWrite: false }); quad.material = bg; quad.renderOrder = -1;
  const g = new THREE.InstancedBufferGeometry(), P = [], n = 5; for (let i = 0; i < n; i++) { const a = i / n, b = (i + 1) / n; for (const [t, s] of i < n - 1 ? [[a, -1], [a, 1], [b, 1], [a, -1], [b, 1], [b, -1]] : [[a, -1], [a, 1], [1, 0]]) P.push(t, s, 0); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); const M = 9000, A = new Float32Array(M * 9 * 4), B = new Float32Array(M * 9 * 4); let k = 0, s = 77; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < M; i++) { const x = r(), y = r(), a = r() * 6.283, l = 0.022 + 0.05 * r() * r() + 0.012, z = i / M, c = [r(), r(), 0.0011 + 0.0016 * r(), r()]; for (let u = -1; u < 2; u++) for (let v = -1; v < 2; v++) { const X = x + u, Y = y + v; if (X < -0.09 || X > 1.09 || Y < -0.09 || Y > 1.09) continue; A.set([X, Y, a, l], k * 4); B.set([z, c[0], c[2], c[3]], k * 4); k++; } }
  g.setAttribute('iA', new THREE.InstancedBufferAttribute(A, 4)); g.setAttribute('iB', new THREE.InstancedBufferAttribute(B, 4)); g.instanceCount = k;
  const gm = new THREE.ShaderMaterial({ side: THREE.DoubleSide, vertexShader: `attribute vec4 iA, iB; varying vec4 c; void main(){ float t = position.x, w = iB.z * (1. - .75 * t * t), bend = (iB.w - .5) * 1.9 * t; float a = iA.z + bend; vec2 d = vec2(cos(iA.z + bend * .5), sin(iA.z + bend * .5)), e = vec2(cos(a), sin(a)), s = vec2(-e.y, e.x);
      vec2 p = iA.xy + d * t * iA.w + s * position.y * w; float up = sin(t * 2.4); c = vec4(e * (.25 + .5 * t) * .7 + s * position.y * .55, .12 + (.34 + .42 * iB.y) * smoothstep(-.15, .75, t) * (.55 + .45 * iB.x), iB.w); gl_Position = projectionMatrix * viewMatrix * vec4(p, iB.x * .6 + up * .35, 1.); }`,
    fragmentShader: 'varying vec4 c; void main(){ gl_FragColor = vec4(clamp(c.xy, -1., 1.) * .5 + .5, c.z, c.w); }' });
  const gr = new THREE.Mesh(g, gm); gr.frustumCulled = false; sc.add(gr); R.setRenderTarget(T[3][1]); R.render(sc, cam);
  g.dispose(); gm.dispose(); bg.dispose(); q.dispose(); R.setRenderTarget(old); R.autoClear = au;
}
// a phone may throw its pictures away while the game is in the background: draw these again when it returns
export const rebake = () => { if (done) paint(); };
