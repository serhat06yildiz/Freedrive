// What the ground is made of: soil, grass, crops and rock in one material, lit grain by grain from the pictures in bake.js.
// Where grass grows thinly the earth shows between its blades; steep ground is bare rock, with soil on its ledges; fields
// have their rows. The colours of soil and rock belong to the region one drives through (setRegion), so the red earth of one
// valley gives way to the pale marl of the next.
import * as THREE from 'three';
import { detail } from './look.js';
import { SOIL, GRASS, ROCK, ASPH } from './bake.js';

// uSt: grass holds on steeper slopes in the wet mountains of the north;
// two soils and two kinds of rock that take turns; uK: how much of the rock's colour comes from the region; uO: where the world's zero point lies
export const GU = { uSA: { value: new THREE.Color(0.5, 0.42, 0.3) }, uSB: { value: new THREE.Color(0.56, 0.49, 0.37) }, uRA: { value: new THREE.Color(0.6, 0.57, 0.5) }, uRB: { value: new THREE.Color(0.52, 0.47, 0.4) }, uK: { value: 0 }, uO: { value: new THREE.Vector2() }, uEd: { value: 1 }, uAs: { value: 1 }, uSt: { value: 0 } };
const lerp = (a, b, t) => a + (b - a) * t, C = (l) => new THREE.Color(l[0], l[1], l[2]);
// soils and rocks of the three climates: Mediterranean, humid north, dry plateau
const EARTH = { med: [[0.44, 0.25, 0.15], [0.55, 0.45, 0.32], [0.5, 0.35, 0.22], [0.58, 0.51, 0.4]], wet: [[0.3, 0.23, 0.16], [0.36, 0.29, 0.2], [0.4, 0.3, 0.2], [0.33, 0.28, 0.22]], dry: [[0.54, 0.45, 0.31], [0.6, 0.53, 0.42], [0.5, 0.34, 0.23], [0.46, 0.4, 0.3]] };
const STONE = { med: [[0.63, 0.61, 0.56], [0.66, 0.57, 0.44], [0.56, 0.54, 0.52], [0.64, 0.5, 0.38]], wet: [[0.4, 0.4, 0.38], [0.46, 0.42, 0.35], [0.36, 0.38, 0.39], [0.5, 0.44, 0.36]], dry: [[0.62, 0.52, 0.38], [0.66, 0.6, 0.5], [0.54, 0.39, 0.3], [0.5, 0.47, 0.43]] };
const pick = (T, m, w, a, i) => { const f = Math.min(0.9999, Math.max(0, a)) * 4, k = Math.floor(f), t = f - k, q = (L, c) => lerp(L[(k + i) % 4][c], L[(k + i + 1) % 4][c], t * t * (3 - 2 * t)), d = Math.max(0, 1 - m - w); return [0, 1, 2].map((c) => q(T.med, c) * m + q(T.wet, c) * w + q(T.dry, c) * d); };
// a, b: slowly changing numbers 0..1 that say which soil and which rock it is just here
export function setRegion(med, wet, a, b, k = 0.65) {
  GU.uSA.value.copy(C(pick(EARTH, med, wet, a, 0))); GU.uSB.value.copy(C(pick(EARTH, med, wet, a, 1))); GU.uRA.value.copy(C(pick(STONE, med, wet, b, 0))); GU.uRB.value.copy(C(pick(STONE, med, wet, b, 1))); GU.uK.value = k;
}

const GLSL = `
  vec3 gN = vec3(0.);
  { vec3 vc = vColor.rgb; vec2 P = vWPd.xz; float gd = distance(cameraPosition, vWPd), near = smoothstep(150., 12., gd), mid = smoothstep(520., 60., gd), cov, fld = 0.;
    vec4 wide = texture2D(nT, (P + uO) * .00021);
    #ifdef USE_COLOR_ALPHA
      cov = clamp(vColor.a, 0., 1.); fld = clamp(vColor.a - 1., 0., 1.);
    #else
      cov = smoothstep(-.02, .05, vc.g - vc.r);
    #endif
    vec3 sc = mix(uSA, uSB, smoothstep(.36, .64, wide.b + (nM - .5) * .35)); vec3 g; float up = normalize(vNw).y, st = smoothstep(.90 - uSt, .74 - uSt, up + (nF4.g - .5) * .1);
    sc = mix(vc, sc, min(.85, cov * .9 + uK * .35));
    if (st < .99) {
      vec4 s2 = texture2D(soT, P.yx * .0561 + .31); float l = 1. + (s2.b - .5) * .9 * mid; vec2 n = vec2(0.);
      if (gd < 170.) { vec4 s1 = texture2D(soT, P * .2326); l *= mix(1., .34 + 1.32 * s1.b, near); n = (s1.xy - .5) * near; sc = mix(sc, vec3(dot(sc, vec3(.34, .5, .16))) * 1.12, s1.a * .55 * near); }
      g = sc * l * .60;
      if (cov > .02) {
        vec4 g2 = texture2D(grT, P.yx * .0873 + .17); float gl = g2.b, m = cov * 1.55 - .42 + (nF4.r - .5) * .8 + (nM - .5) * .6; vec2 gn = vec2(0.); vec3 hue = mix(vec3(.93, 1.01, .88), vec3(1.12, 1.02, .84), smoothstep(.3, .72, nF4.b + (g2.a - .5) * .3));
        if (gd < 170.) { vec4 g1 = texture2D(grT, P * .371); gl = mix(gl, g1.b, near * .8); gn = (g1.xy - .5) * near; m += (g1.b - .3) * 1.7 * near; hue *= mix(vec3(1.), mix(vec3(.86, 1., .8), vec3(1.22, 1.04, .66), g1.a), .55 * near); }
        m = clamp(m, 0., 1.); vec3 gc = vc * hue * (.13 + 1.28 * gl) * mix(1.0, .92, near);
        g = mix(g, gc, m); n = mix(n, gn * 1.1, m);
      }
      if (fld > .01) {        // crops and furrows: each field in its own direction
        vec2 W = P + uO, q = floor(vec2(dot(W, vec2(.9, .43)) / 64., dot(W, vec2(-.43, .9)) / 46.)); float h = fract(sin(dot(mod(q, 97.), vec2(12.9898, 78.233))) * 4375.85);
        vec2 dr = h < .5 ? vec2(.9023, .4311) : vec2(-.4311, .9023); float u = dot(P, dr), far1 = smoothstep(75., 14., gd) * fld, far2 = smoothstep(520., 120., gd) * fld, w = (nF4.r - .5) * 1.2;
        float r1 = sin(u * (h < .3 ? 8.4 : 5.6) + w), tr = smoothstep(.965, .99, cos(u * .5236)) + smoothstep(.965, .99, cos((u + 1.7) * .5236));
        g *= (1. + .2 * r1 * far1) * (1. - .28 * tr * far2) * (1. + .09 * sin(u * 1.05) * far2); n += dr * cos(u * (h < .3 ? 8.4 : 5.6) + w) * .28 * far1;
      }
      n += (nF4.rg - .5) * .34 * mid;      // the ground is never quite flat
      gN = vec3(n.x, 0., n.y) * 1.35;
    }
    if (st > .01) {
      vec3 w = abs(vNw); w = pow(w, vec3(3.)); w.y *= .55; vec2 pw = w.xz / (w.x + w.z + 1e-4); vec3 Q = vWPd; vec4 a = vec4(.5), b = vec4(.5);
      if (pw.x > .04) a = texture2D(roT, vec2(Q.z, Q.y) * .118); if (pw.y > .04) b = texture2D(roT, vec2(Q.x + 3.7, Q.y) * .118);
      vec4 k = mix(vec4(.5, .5, .47, .3), a * pw.x + b * pw.y, smoothstep(620., 90., gd)); float big = texture2D(roT, vec2(Q.x + Q.z, Q.y * 1.3) * .0217 + .4).b; big = mix(big, .5 + (nM - .5) * .7 + (texture2D(nT, vec2(Q.x + Q.z, Q.y * 2.2) * .0009).a - .5) * .9, smoothstep(250., 900., gd)); vec3 rc = mix(uRA, uRB, smoothstep(.35, .65, wide.g + (big - .5) * .5 + (nM - .5) * .3)); rc = mix(vc, rc, uK);
      float l = (.2 + 1.5 * k.b) * (.66 + .7 * big); vec3 q = rc * l * .72; float ledge = smoothstep(.35, .9, k.a) * smoothstep(.45, .8, up + .15); q = mix(q, mix(sc * .55, vc * .5, .5), ledge * .75);
      vec3 rn = (vec3(0., a.y - .5, a.x - .5) * pw.x + vec3(b.x - .5, b.y - .5, 0.) * pw.y) * 1.5 * smoothstep(260., 20., gd);
      float s = clamp(st * 1.3 - .15 + (k.b - .5) * .5, 0., 1.); s = max(s, step(.99, st)); g = mix(g, q, s); gN = mix(gN, rn, s);
    }
    diffuseColor.rgb *= g; }
`;
export function groundMaterial(opt = {}) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  detail(m, { wet: 0.3, macro: 0.2, macroScale: 1 / 31, fine: 0.1, fineScale: 1 / 2.3, tint: [0.9, 0.95, 0.8], tintAmt: 0.3, ...opt });
  const prev = m.onBeforeCompile, key = m.customProgramCacheKey(), U = { soT: SOIL, grT: GRASS, roT: ROCK, ...GU };
  m.onBeforeCompile = (sh, r) => {
    prev.call(m, sh, r); Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vNw;').replace('#include <begin_vertex>', '#include <begin_vertex>\n  vNw = normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vNw; uniform sampler2D soT, grT, roT; uniform vec3 uSA, uSB, uRA, uRB; uniform float uK, uSt; uniform vec2 uO;')
      .replace('/*surface*/', GLSL).replace('#include <color_fragment>', '')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n  normal = normalize(normal - mat3(viewMatrix) * gN);');
  };
  m.customProgramCacheKey = () => key + '|ground'; return m;
}

// Asphalt: the stones in it, worn bright where wheels run; every stretch laid in another year has its own grey; cracks and
// patches are strewn along the road square by square, never the same twice.
export function roadSurface(m, crackT, width = 14) {
  const prev = m.onBeforeCompile, key = m.customProgramCacheKey(), U = { asT: ASPH, crT: { value: crackT }, uO: GU.uO, uSA: GU.uSA, uSB: GU.uSB, uEd: GU.uEd };
  m.onBeforeCompile = (sh, r) => {
    prev.call(m, sh, r); Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aE; varying vec2 vE;').replace('#include <begin_vertex>', '#include <begin_vertex>\n  vE = aE;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D asT, crT; uniform vec2 uO; uniform vec3 uSA, uSB; uniform float uEd; varying vec2 vE;')
      .replace('/*surface*/', `
  vec2 rN = vec2(0.); float rG = 0., rT = 0., rD = 0.;
  { float gd = distance(cameraPosition, vWPd), nr = smoothstep(70., 6., gd); vec2 P = vWPd.xz; float age = texture2D(nT, (P + uO) * .00042).a; age = smoothstep(.34, .66, age);
    diffuseColor.rgb *= mix(vec3(.7, .71, .74), vec3(1.42, 1.38, 1.3), age);
    float cell = floor(vMapUv.y), f = fract(vMapUv.y), h = fract(sin(cell * 12.9898 + floor(uO.x * .001)) * 43758.5453), h2 = fract(h * 57.31), hv = fract(h * 91.7), h3 = fract(h * 23.17);
    if (hv < .3 + .6 * age && gd < 260.) { vec4 cr = texture2D(crT, vec2(h2 < .5 ? vMapUv.x : 1. - vMapUv.x, (h > .5 ? f : 1. - f) * .25 + floor(h2 * 4.) * .25)); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * cr.rgb * 2., cr.a * smoothstep(260., 120., gd)); rT = cr.a * smoothstep(.12, .04, cr.r) * nr; }
    if (wxQ.x * step(gd, 130.) > 0.) {      // near by only: tyre marks of others, and earth blown and washed in from the verge
      float n = texture2D(nT, P * .021).a, n2 = texture2D(nT, P * .19).b, fa = smoothstep(130., 60., gd) * wxQ.x;
      if (h3 > .74) { float md = vMapUv.x * ${width.toFixed(1)}, c = (h > .5 ? 1.75 : -1.75) + (h2 - .5) * .9 + (hv - .5) * 5. * (f - .5) * (f - .5), w = abs(abs(md - c) - .77); diffuseColor.rgb *= 1. - .42 * smoothstep(.13, .07, w) * smoothstep(.06 + .3 * h2, .3 + .3 * h2, f) * smoothstep(.96, .88, f) * (.5 + n2 * .8) * fa; }
      float e = min(vE.x, vE.y); if (vE.x + vE.y > 1. && e < 1.7) { float w = uEd * (.1 + 1.5 * n * n * (.4 + age)); rD = smoothstep(w + .34, w - .3, e + (n2 - .5) * .34 + (texture2D(nT, P * .83).r - .5) * .16) * .62 * fa; vec3 so = mix(uSA, uSB, .5); so = mix(vec3(dot(so, vec3(.33))), so, .62) * (.42 + .3 * n2); diffuseColor.rgb = mix(diffuseColor.rgb, so, rD); } }
    if (wxA.y > .05) { float q = texture2D(nT, P * .0041).a, md = mod(abs(vMapUv.x * ${width.toFixed(1)} + (q - .5) * .7), 3.5), w = min(abs(md - .98), abs(md - 2.52)); sK = 1. - .7 * smoothstep(.4, .08, w + (texture2D(nT, P * .05).b - .5) * .2) * (.45 + .75 * texture2D(nT, P * .013).a); }      // the tracks others have left in the snow
    if (nr > .01) { vec4 a = texture2D(asT, P * .47); diffuseColor.rgb *= mix(1., .2 + 1.72 * a.b, nr * (1. - rD * .5)); rN = (a.xy - .5) * nr * (1. - rT * .8); rG = (a.b - .42) * nr; } }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = clamp(roughnessFactor - rG * .45 - rT * .38 + rD * .1, .1, 1.);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n  normal = normalize(normal - mat3(viewMatrix) * vec3(rN.x, 0., rN.y) * .8);');
  };
  m.customProgramCacheKey = () => key + '|road'; return m;
}
// the race track (ring.js): one grey after another where it was mended, white lines along both edges, the concrete plates in the banked bends
// aE: metres to the left and to the right edge; aK: metres into the concrete from its two sides (below 0: none), metres along the lap
export function trackSurface(m) {
  const prev = m.onBeforeCompile, key = m.customProgramCacheKey(), U = { asT: ASPH, uO: GU.uO };
  m.onBeforeCompile = (sh, r) => {
    prev.call(m, sh, r); Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aE; attribute vec3 aK; varying vec2 vE; varying vec3 vK;').replace('#include <begin_vertex>', '#include <begin_vertex>\n  vE = aE; vK = aK;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D asT; varying vec2 vE; varying vec3 vK;')
      .replace('/*surface*/', `
  vec2 rN = vec2(0.); float rG = 0., rC = 0., rW = 0.;
  { float gd = distance(cameraPosition, vWPd), nr = smoothstep(70., 6., gd); vec2 P = vWPd.xz; vec4 b1 = texture2D(nT, P * .043), b2 = texture2D(nT, P * .31);
    diffuseColor.rgb *= vColor * (.9 + .2 * b1.a);
    float cr = abs(b1.b - .5) + abs(b2.b - .5) * .22; diffuseColor.rgb *= 1. - .3 * smoothstep(.014, .004, cr) * smoothstep(90., 20., gd) * step(.52, b1.r);      // hairline cracks, sealed
    float k = min(vK.x, vK.y); rC = smoothstep(-.02, .03 + gd * .0004, k);
    if (rC > 0.) { float sl = vK.z / 4.62, fr = abs(fract(sl) - .5), h = fract(sin(floor(sl) * 12.9898) * 43758.5); vec3 cc = mix(vec3(.30, .285, .26), vec3(.47, .455, .42), h) * (.82 + .36 * b2.a) * (.86 + .28 * b1.g); cc *= 1. - .5 * smoothstep(.4925 - gd * .00006, .4985, fr) * smoothstep(140., 40., gd); cc *= 1. - .3 * smoothstep(.5, .9, k) * smoothstep(2.6, 1.4, k) * (.5 + b1.a); diffuseColor.rgb = mix(diffuseColor.rgb, cc, rC); }
    float e = min(vE.x, vE.y), aw = fwidth(e) * .7 + .004; rW = smoothstep(.05 - aw, .05 + aw, e) * smoothstep(.19 + aw, .19 - aw, e); if (rW > 0.) { float wear = smoothstep(.62, .75, b2.a * .55 + texture2D(nT, P * 1.7).a * .45); rW *= 1. - .75 * wear * smoothstep(80., 25., gd); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.62, .62, .59) * (.85 + .2 * b1.r), rW); }
    if (nr > .01) { vec4 a = texture2D(asT, P * .47); diffuseColor.rgb *= mix(1., .3 + 1.5 * a.b, nr * (1. - .6 * rC) * (1. - .6 * rW)); rN = (a.xy - .5) * nr * (1. - .6 * rC); rG = (a.b - .42) * nr; } }`)
      .replace('#include <color_fragment>', '').replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = clamp(roughnessFactor - rG * .4 - rW * .2, .1, 1.);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n  normal = normalize(normal - mat3(viewMatrix) * vec3(rN.x, 0., rN.y) * .8);');
  };
  m.customProgramCacheKey = () => key + '|track'; return m;
}
// road paint: older stretches have lost some of theirs, in flakes; from far off only the average of it is seen
export function wornPaint(m) {
  const prev = m.onBeforeCompile, key = m.customProgramCacheKey(), U = { uO: GU.uO };
  m.onBeforeCompile = (sh, r) => { prev.call(m, sh, r); Object.assign(sh.uniforms, U); sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec2 uO;').replace('/*surface*/', `
  { vec2 P = vWPd.xz; float gd = distance(cameraPosition, vWPd), age = smoothstep(.34, .66, texture2D(nT, (P + uO) * .00042).a), k = .1 + .16 * age; if (gd < 90.) { float n = texture2D(nT, P * 1.9).a * .55 + texture2D(nT, P * .17).b * .45, q = .7 - .13 * age; k = mix(k, smoothstep(q, q + .09, n), smoothstep(90., 30., gd)); } diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.052, .052, .055) * (1. + age), k * .85); }`); };
  m.customProgramCacheKey = () => key + '|worn'; return m;
}

const extend = (m, tag, frag) => { const prev = m.onBeforeCompile, key = m.customProgramCacheKey(); m.onBeforeCompile = (sh, r) => { prev.call(m, sh, r); sh.fragmentShader = sh.fragmentShader.replace('/*surface*/', frag); }; m.customProgramCacheKey = () => key + '|' + tag; return m; };
// interlocking paving stones, laid herringbone, so they suit a street in any direction; no two stones quite the same grey
export const paving = (m) => extend(m, 'pave', `
  { float gd = distance(cameraPosition, vWPd), nr = smoothstep(42., 9., gd) * step(.6, abs(normalize(vWNd + vec3(0., 1e-4, 0.)).y)); if (nr > .01) {
    vec2 p = vWPd.xz * 9.1, c = floor(p); float k = mod(c.x - c.y, 4.); vec2 f = p - c, e = k < 1. ? vec2(f.x * .5, f.y) : k < 2. ? vec2(.5 + f.x * .5, f.y) : k < 3. ? vec2(f.x, .5 + f.y * .5) : vec2(f.x, f.y * .5), o = k < 1. ? c : k < 2. ? c - vec2(1., 0.) : k < 3. ? c - vec2(0., 1.) : c;
    vec2 s = k < 2. ? vec2(2., 1.) : vec2(1., 2.), d = min(e, 1. - e) * s; float w = .055 + gd * .004, j = smoothstep(w, w * .35, min(d.x, d.y)); vec4 h = texture2D(nT, (o + .5) * .0273);
    diffuseColor.rgb *= mix(vec3(1.), (.86 + .3 * h.r) * mix(vec3(1.), vec3(1.08, .97, .88), h.g * .7) * (1. - .42 * j), nr); } }`);
// poured concrete: the joints between the panels, streaks where the rain runs down, splashes of dirt along the foot
export const poured = (m) => extend(m, 'poured', `
  { vec3 n = normalize(vWNd + vec3(0., 1e-4, 0.)); float v = 1. - abs(n.y), al = abs(n.x) > abs(n.z) ? vWPd.z : vWPd.x, gd = distance(cameraPosition, vWPd); if (v > .3) {
    float jx = abs(fract(al / 2.4) - .5) * 2.4, w = .018 + gd * .0009, j = smoothstep(w, w * .3, 1.2 - jx) * smoothstep(120., 30., gd); float st = texture2D(nT, vec2(al * .19, vWPd.y * .012 + floor(al / 2.4) * .37)).a, bl = texture2D(nT, vec2(al, vWPd.y) * .021).b;
    diffuseColor.rgb *= mix(1., (1. - .34 * j) * (1. - .34 * smoothstep(.48, .78, st)) * (.88 + .26 * bl), v); } }`);
