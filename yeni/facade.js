// The outsides of houses, all of them in one material: eight kinds of front in one picture, four window bays wide and in four
// states each (curtains, blinds, washing). Which state a window shows, whether somebody is at home in the evening and how the
// sky mirrors in the pane is worked out window by window, so no two houses are the same and a whole block costs one draw call.
// A wall carries in its texture coordinates: how many bays and storeys along, plus 256 x the kind of front, plus 64 x the house's number.
import * as THREE from 'three';
import { detail } from './look.js';

export const KINDS = 8; const S = 128, N = 4;      // kinds: 0 small house, 1 flats, 2 balcony, 3 glass office, 4 flats of the seventies, 5 new flats, 6 by the sea (shutters), 7 brick
function picture() {
  const W = S * N * 4, H = S * N * 2, mk = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c.getContext('2d', { willReadFrequently: true }); }, g = mk(), m = mk(); let q = 40961; const rnd = () => { q = (q + 0x6D2B79F5) | 0; let t = Math.imul(q ^ (q >>> 15), 1 | q); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); m.fillStyle = '#000'; m.fillRect(0, 0, W, H);
  const R = (c, x, y, w, h) => { g.fillStyle = c; g.fillRect(x, y, w, h); }, glass = (x, y, w, h) => { const d = g.createLinearGradient(x, y, x + w * 0.5, y + h), k = rnd(); d.addColorStop(0, k < 0.5 ? '#3d4a55' : '#2f3a44'); d.addColorStop(0.5, '#1c252d'); d.addColorStop(1, '#10161b'); g.fillStyle = d; g.fillRect(x, y, w, h); m.fillStyle = '#fff'; m.fillRect(x, y, w, h); };
  const cover = (c, x, y, w, h, k = 0.45) => { R(c, x, y, w, h); m.fillStyle = `rgba(0,0,0,${1 - k})`; m.fillRect(x, y, w, h); };      // a curtain behind the pane: it still mirrors a little
  const frame = (c, x, y, w, h) => { R(c, x, y, w, h); m.fillStyle = '#000'; m.fillRect(x, y, w, h); };
  const win = (x, y, w, h, panes = 2, fr = '#f3f1ec', sill = '#d8d4ca') => { R('rgba(0,0,0,.2)', x - 6, y - 5, w + 12, h + 11); R(fr, x - 4, y - 4, w + 8, h + 8); glass(x, y, w, h);
    const c = rnd(), tone = ['236,230,218', '240,238,232', '214,200,176', '196,206,210'][Math.floor(rnd() * 4)]; if (c < 0.6) { const cw = w * (0.16 + rnd() * 0.24); for (const [a, b] of [[x, cw], [x + w - cw, cw]]) { cover(`rgb(${tone})`, a, y, b, h); for (let k = 3; k < b; k += 6) R('rgba(0,0,0,.09)', a + k, y, 2, h); } } else if (c < 0.72) cover(`rgba(${tone},.55)`, x, y, w, h, 0.6);
    if (rnd() < 0.34) { const rh = h * (0.12 + rnd() * 0.6); cover('#cfcabf', x, y, w, rh, 0.05); for (let k = 3; k < rh; k += 5) R('rgba(0,0,0,.14)', x, y + k, w, 1.4); } for (let k = 1; k < panes; k++) frame(fr, x + w * k / panes - 2, y, 4, h); if (sill) R(sill, x - 7, y + h + 4, w + 14, 4); R('rgba(0,0,0,.12)', x - 7, y + h + 8, w + 14, 3); };
  const ac = (x, y) => { R('rgba(0,0,0,.18)', x + 2, y + 3, 32, 21); R('#e6e6e3', x, y, 32, 20); g.fillStyle = 'rgba(0,0,0,.3)'; g.beginPath(); g.arc(x + 11, y + 10, 7, 0, 7); g.fill(); };
  for (let k = 0; k < KINDS; k++) for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const x = (k % 4) * S * N + i * S, y = (k < 4 ? S * N : 0) + j * S; g.save(); g.beginPath(); g.rect(x, y, S, S); g.clip(); m.save(); m.beginPath(); m.rect(x, y, S, S); m.clip();
    if (k === 0) { R('rgba(0,0,0,.05)', x, y + S - 5, S, 5); const w = [46, 60, 40, 54][i]; win(x + (S - w) / 2, y + 34, w, 56); }
    else if (k === 1) { R('rgba(0,0,0,.07)', x, y + S - 6, S, 6); if (i % 2) win(x + 22, y + 32, 84, 58, 3); else { win(x + 14, y + 32, 54, 58); win(x + 86, y + 32, 26, 34, 1); } if (rnd() < 0.35) ac(x + 84, y + 78); }
    else if (k === 2) {      // a balcony: the dark recess with its door, the slab, the railing in front
      R('rgba(26,26,30,.55)', x + 3, y + 10, S - 6, S - 20); win(x + 16, y + 24, 48, 84, 2, '#f3f1ec', null); win(x + 78, y + 28, 34, 50, 1); R('#efece5', x, y + S - 12, S, 12); R('#e2dfd8', x, y, S, 5); const r = (i + (j >> 1)) % 4;
      if (r === 0) { R('rgba(150,185,195,.62)', x + 2, y + 74, S - 4, 42); R('#c9ccce', x, y + 71, S, 4); } else if (r === 1) { for (let e = 3; e < S; e += 9) R('#4b4f53', x + e, y + 74, 2.6, 42); R('#4b4f53', x, y + 71, S, 4); } else if (r === 2) { R('#f1eee7', x, y + 76, S, 42); R('#8b8f92', x, y + 69, S, 3); } else { win(x + 4, y + 18, S - 8, 56, 4, '#dfe2e3', null); R('#ece9e2', x, y + 78, S, 40); }      // the fourth has been glazed in
      if (r < 3 && rnd() < 0.4) { const c = ['#b9524a', '#5d86a8', '#d9c27a', '#eee', '#7a9a6a']; for (let e = 0; e < 5; e++) R(c[Math.floor(rnd() * 5)], x + 18 + e * 18, y + 50, 13, 16 + rnd() * 9); } if (r < 3 && rnd() < 0.3) for (let e = 0; e < 4; e++) { R('#8a4a2c', x + 12 + e * 28, y + 66, 11, 8); g.fillStyle = '#4d7a35'; g.beginPath(); g.arc(x + 17 + e * 28, y + 60, 8, 0, 7); g.fill(); } }
    else if (k === 3) { R('#8f979d', x, y, S, S); for (let e = 0; e < 2; e++) { glass(x + 4 + e * (S / 2 - 1), y + 8, S / 2 - 7, S - 28); if (rnd() < 0.3) cover('rgba(220,222,220,.5)', x + 4 + e * (S / 2 - 1), y + 8, S / 2 - 7, (S - 28) * (0.2 + rnd() * 0.6), 0.7); } R('#b9bfc3', x, y + S - 18, S, 18); R('rgba(0,0,0,.2)', x, y + S - 20, S, 2); }
    else if (k === 4) {      // the seventies: a wide wooden window, the storey's slab showing as a band, stains under the sills
      R('#d9d5cc', x, y + S - 10, S, 10); R('rgba(0,0,0,.16)', x, y + S - 1.5, S, 2); const f = ['#6b4a30', '#e9e6de', '#5a4636', '#d8d8d4'][j]; if (i % 2 === 0) win(x + 12, y + 28, 104, 62, 4, f); else { win(x + 14, y + 28, 60, 62, 2, f); win(x + 90, y + 28, 26, 40, 1, f); } for (let e = 0; e < 5; e++) { const l = 8 + rnd() * 22; R(`rgba(60,50,40,${0.05 + rnd() * 0.08})`, x + 12 + rnd() * 100, y + 98, 3 + rnd() * 5, l); } if (rnd() < 0.5) ac(x + 88, y + 74); if (rnd() < 0.25) { g.fillStyle = '#cfcfcc'; g.beginPath(); g.ellipse(x + 104, y + 20, 11, 9, 0.5, 0, 7); g.fill(); } }
    else if (k === 5) {      // new: tall windows with dark frames, a panel of slats beside them
      R('rgba(0,0,0,.10)', x, y + S - 3, S, 3); if (i % 2 === 0) { win(x + 14, y + 16, 50, 96, 2, '#34383c', null); R('rgba(120,82,52,.9)', x + 74, y + 12, 34, 104); for (let e = 0; e < 104; e += 7) R('rgba(0,0,0,.28)', x + 74, y + 12 + e, 34, 1.8); } else win(x + 14, y + 16, 100, 96, 3, '#34383c', null); if (rnd() < 0.7) { R('rgba(170,195,200,.45)', x + 10, y + 84, i % 2 ? 108 : 58, 28); R('#6d7276', x + 10, y + 82, i % 2 ? 108 : 58, 2.5); } }
    else if (k === 6) {      // by the sea: white frames, coloured shutters, now and then flowers
      const w = i % 2 ? 40 : 46, x0 = x + (S - w) / 2, c = ['#2f6d9a', '#3d7f86', '#7a5638', '#5b7d55'][i]; win(x0, y + 28, w, 66, 2, '#ffffff'); for (const e of [x0 - 6 - w * 0.5, x0 + w + 6]) { R('rgba(0,0,0,.18)', e + 2, y + 27, w * 0.5, 72); R(c, e, y + 24, w * 0.5, 72); for (let t = 5; t < 70; t += 5) R('rgba(0,0,0,.2)', e + 3, y + 24 + t, w * 0.5 - 6, 1.6); } if (rnd() < 0.4) for (let e = 0; e < 22; e++) { g.fillStyle = rnd() < 0.5 ? '#c43f6a' : '#4c7a34'; g.beginPath(); g.arc(x0 + rnd() * w, y + 97 + rnd() * 9, 3.4, 0, 7); g.fill(); } }
    else {      // facing bricks: joints, lighter lintels
      for (let e = 0; e < S; e += 8) { R('rgba(255,250,240,.32)', x, y + e, S, 1.3); for (let t = (e / 8) % 2 ? 0 : 10; t < S; t += 20) { R('rgba(255,250,240,.28)', x + t, y + e, 1.3, 8); const v = rnd(); R(v < 0.5 ? `rgba(0,0,0,${v * 0.24})` : `rgba(255,255,255,${(v - 0.5) * 0.2})`, x + t + 1, y + e + 1, 19, 7); } } R('#e6e0d4', x, y + S - 7, S, 7); const w = i % 2 ? 78 : 52; R('#e6e0d4', x + (S - w) / 2 - 8, y + 18, w + 16, 8); win(x + (S - w) / 2, y + 30, w, 64, i % 2 ? 3 : 2, '#4a4e52'); }
    g.restore(); m.restore();
  }
  const A = g.getImageData(0, 0, W, H).data, B = m.getImageData(0, 0, W, H).data, D = new Uint8Array(W * H * 4); for (let y = 0; y < H; y++) { let i = y * W * 4, o = (H - 1 - y) * W * 4; for (let x = 0; x < W; x++, i += 4, o += 4) { D[o] = A[i]; D[o + 1] = A[i + 1]; D[o + 2] = A[i + 2]; D[o + 3] = B[i]; } }
  const t = new THREE.DataTexture(D, W, H, THREE.RGBAFormat); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true; return t;
}
// A room that is not there. The line of sight enters at f on the pane and is followed to the first of back wall, side walls,
// floor and ceiling; a piece of furniture and a picture stand in for the rest. Twenty lines of arithmetic, no geometry.
const ROOM = `
vec3 room(vec2 f, vec3 r, vec4 h, float lit){
  vec3 p = vec3(f, 0.), i = 1. / (sign(r) * max(abs(r), vec3(1e-4))), tt = (step(vec3(0.), r) - p) * i; float t = min(min(tt.x, tt.y), tt.z); vec3 q = p + r * t;
  vec3 wall = h.x < .3 ? vec3(.62, .56, .46) : h.x < .55 ? vec3(.66, .66, .63) : h.x < .8 ? vec3(.5, .55, .52) : vec3(.6, .46, .38), c;
  if (t == tt.y) c = r.y > 0. ? vec3(.74) : mix(vec3(.3, .2, .12), vec3(.36, .33, .3), step(.6, h.y)) * (.85 + .3 * step(.5, fract(q.x * 6.)));
  else { c = wall; if (t == tt.z) { vec2 b = abs(q.xy - vec2(.3 + .4 * h.z, .58)); c = mix(c, vec3(h.w, .45, 1. - h.w) * .55, step(b.x, .13) * step(b.y, .1)); c = mix(c, vec3(.2, .13, .08), step(abs(q.x - .5 - .34 * sign(h.w - .5)), .11) * step(q.y, .7)); } c *= .72 + .28 * smoothstep(0., .5, q.y); }
  float z = .42 + .3 * h.w, tz = z * i.z; vec2 m = f + r.xy * tz;      // a sofa or a table in the middle of the room, seen from outside as a dark shape
  if (tz < t && m.y < .2 + .12 * h.y && abs(m.x - .3 - .4 * h.x) < .24 && m.y > 0.) { c = mix(vec3(.2, .22, .26), vec3(.42, .24, .18), h.z) * (.6 + m.y); q = vec3(m, z); }
  float day = exp(-q.z * 1.7), d = distance(q, vec3(.5, .93, .5)); return c * mix(day, .3 + .5 / (1. + 5. * d * d), lit * .55);
}
`;
let M = null;
export function facade() {
  if (M) return M; const one = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); one.needsUpdate = true;
  M = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0xffffff, emissiveMap: one, emissiveIntensity: 1.1 }); detail(M, { macro: 0.1, macroScale: 1 / 16, fine: 0.05, fineScale: 1 / 1.3 });
  const prev = M.onBeforeCompile, key = M.customProgramCacheKey(), U = { fT: { value: picture() } };
  M.onBeforeCompile = (sh, r) => {
    prev.call(M, sh, r); Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying highp vec4 vFu; varying highp vec3 vFw;').replace('#include <uv_vertex>', '#include <uv_vertex>\n { float kd = floor((uv.x + .02) / 256.), sd = floor((uv.y + .02) / 64.); vFu = vec4(uv.x - kd * 256., uv.y - sd * 64., kd, sd); }').replace('#include <fog_vertex>', '#include <fog_vertex>\n vFw = vWPd - cameraPosition;');      // small numbers only: large ones are too coarse to take differences of
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying highp vec4 vFu; varying highp vec3 vFw; uniform sampler2D fT;' + ROOM).replace('/*surface*/', `
  float fMask = 0., fLit = 0., fH = 0., fRk = 0.; vec3 fRoom = vec3(0.);
  { vec2 gx = dFdx(vFu.xy), gy = dFdy(vFu.xy); vec3 wx = dFdx(vFw), wy = dFdy(vFw); float kd = floor(vFu.z + .5);
    if (kd > .5) { float sd = floor(vFu.w + .5); vec2 t = vFu.xy, id = floor(t + 1e-4), f = clamp(t - id, .004, .996); vec2 q = vec2(1. / 16., 1. / 8.);
      float hc = fract(sin(id.x * 12.9898 + sd * 7.131) * 43758.5453), h = fract(sin(dot(id, vec2(39.346, 11.135)) + sd * 3.17) * 24634.6345); fH = fract(h * 91.7);
      vec2 o = vec2(mod(kd - 1., 4.) * 4. + mod(floor(hc * 2.) * 2. + mod(id.x, 2.), 4.), floor((kd - 1.) / 4.) * 4. + floor(h * 3.999));
      vec4 a = textureGrad(fT, (o + f) * q, gx * q, gy * q); fMask = a.a; fLit = step(.56, fract(h * 37.3));
      vec3 e = vFw; float gd = length(e); fRk = wxQ.y * smoothstep(75., 48., gd) * smoothstep(.62, .95, a.a);
      if (fRk > .01) {      // behind the pane: how the line of sight runs through a room as wide as the bay and 4.6 m deep
        vec3 n = normalize(vWNd); e /= gd; if (dot(e, n) > 0.) n = -n; vec3 T = vec3(n.z, 0., -n.x); vec2 px = vec2(dot(wx, T), dot(wy, T)), py = vec2(wx.y, wy.y);
        vec3 r = vec3(dot(e, T) * dot(vec2(gx.x, gy.x), px) / max(dot(px, px), 1e-9), e.y * dot(vec2(gx.y, gy.y), py) / max(dot(py, py), 1e-9), -dot(e, n) / 4.6);
        fRoom = room(f, r, vec4(h, fH, fract(h * 61.3), fract(fH * 17.9)), fLit); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.), fRk); }
      diffuseColor.rgb *= mix(a.rgb, a.rgb / max(vColor.rgb, vec3(.35)), a.a * .8); diffuseColor.rgb *= 1. - .3 * exp(-t.y * 3.2) * (1. - fMask); }
    float st = texture2D(nT, vec2((vWPd.x + vWPd.z) * .055, vWPd.y * .006 + .3)).a, gr = texture2D(nT, vec2((vWPd.x - vWPd.z) * .31, vWPd.y * .19)).b; diffuseColor.rgb *= 1. - (.3 * smoothstep(.5, .8, st) + .22 * smoothstep(.5, .85, gr * .6 + nM * .5)) * (1. - fMask) * (1. - wUp0); }`)
      .replace('float nM = fbm2(vWPd.xz * dS.x);', 'float nM = fbm2(vWPd.xz * dS.x + vWPd.y * .013), wUp0 = abs(normalize(vWNd + vec3(0., 1e-4, 0.)).y);')
      .replace('#include <emissivemap_fragment>', `
  totalEmissiveRadiance *= fMask * fLit * mix(vec3(1., .62, .3), fH < .8 ? vec3(1., .8, .55) : vec3(.7, .85, 1.), step(.45, fH)) * (.32 + .6 * fract(fH * 7.7)) * mix(vec3(1.), fRoom * 2.1, fRk);
  if (fMask > .02) { vec3 e = normalize(vWPd - cameraPosition), n = normalize(vWNd); if (dot(e, n) > 0.) n = -n; n.xz += (vec2(fH, fract(fH * 13.7)) - .5) * .05; vec3 r = reflect(e, n); float fr = .10 + .8 * pow(1. - max(0., -dot(e, n)), 3.);
    totalEmissiveRadiance += (mix(mix(wxH * .28, wxH, smoothstep(-.12, .03, r.y)), wxS * 1.15, smoothstep(.05, .5, r.y)) * fr + fRoom * (wxS * .12 + dot(wxH, vec3(.09)) + dot(wxS, vec3(.05))) * fRk) * fMask; }`);
  };
  M.customProgramCacheKey = () => key + '|fac'; return M;
}
