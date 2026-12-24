import * as THREE from 'three';
import { CT } from './bake.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// sky, crowd and skyline pieces shared by the road and the harbour track
const rnd = (() => { let s = 1234567; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();

export function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export class Batch {                       // collects transformed geometries per material, merges them
  constructor() { this.m = new Map(); }
  add(key, geo, x = 0, y = 0, z = 0, ry = 0, sx = 1, sy = 1, sz = 1, rx = 0, rz = 0) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
    g.applyMatrix4(m);
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (!this.m.has(key)) this.m.set(key, []);
    this.m.get(key).push(g);
  }
  build(scene, mats, shadows) {
    for (const [k, list] of this.m) {
      const mesh = new THREE.Mesh(mergeGeometries(list), mats[k]);
      mesh.receiveShadow = shadows; mesh.matrixAutoUpdate = false; mesh.updateMatrix();
      scene.add(mesh);
    }
  }
}

export const G = {
  box: new THREE.BoxGeometry(1, 1, 1),
  cyl: (rt, rb, h, s = 16) => new THREE.CylinderGeometry(rt, rb, h, s),
  dome: (r, seg = 32) => new THREE.SphereGeometry(r, seg, Math.max(6, seg / 3), 0, Math.PI * 2, 0, Math.PI / 2),
  half: (r, seg = 24) => new THREE.SphereGeometry(r, seg, 8, Math.PI / 2, Math.PI, 0, Math.PI / 2),
  cone: (r, h, s = 16) => new THREE.ConeGeometry(r, h, s),
};

// ---------------------------------------------------------------- sky
export function makeSky() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      sun: { value: new THREE.Vector3(-1, 0.02, -0.25).normalize() }, moon: { value: new THREE.Vector3(0.5, 0.55, 0.6).normalize() },
      cTop: { value: new THREE.Color(0.012, 0.016, 0.06) }, cMid: { value: new THREE.Color(0.17, 0.08, 0.21) }, cHor: { value: new THREE.Color(1.0, 0.42, 0.18) },
      cHz: { value: new THREE.Color(0.42, 0.2, 0.3) }, cLow: { value: new THREE.Color(0.08, 0.05, 0.08) }, cGlow: { value: new THREE.Color(1.0, 0.55, 0.25) },
      stars: { value: 1 }, glow: { value: 0.8 }, moonA: { value: 1 }, hazeY: { value: 0.22 },
      fogC: { value: new THREE.Color(0.25, 0.17, 0.26) }, fogH: { value: 1 },
      cloud: { value: 0.5 }, cloudC: { value: new THREE.Color(1, 1, 1) }, cloudT: { value: 0 }, cloudS: { value: new THREE.Color(0.35, 0.35, 0.38) }, cT: CT,
    },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); gl_Position.z = gl_Position.w * 0.99999; gl_Position.z = gl_Position.w; }`,
    fragmentShader: `varying vec3 vDir; uniform vec3 sun; uniform vec3 moon; uniform vec3 cTop, cMid, cHor, cHz, cLow, cGlow; uniform float stars, glow, moonA, hazeY, fogH; uniform vec3 fogC; uniform float cloud, cloudT; uniform vec3 cloudC, cloudS; uniform sampler2D cT;
      float h(vec3 p){ p=fract(p*0.3183099+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
      void main(){
        vec3 d = normalize(vDir); float y = d.y;
        float s = max(dot(d, sun), 0.);
        vec3 c = mix(cMid, cTop, smoothstep(0.08, 0.6, y));
        vec3 hz = mix(cHz, cHor, pow(s, 3.0));
        c = mix(hz, c, smoothstep(-0.02, hazeY, y + 0.05*(1.-s)));
        // the horizon band takes the fog colour, so the far edge of the world dissolves into it
        c = mix(c, fogC, fogH * (1. - smoothstep(0.06, 0.3, y)) * (1. - 0.55 * pow(s, 6.)));
        c += cGlow * (pow(s, 18.) * glow + pow(s, 900.) * glow * 6.) * smoothstep(-0.05, 0.1, y);
        // clouds: a noise layer on a flat sky plane, thinner towards the horizon, lit from the sun's side
        if (y > 0.0) {
          vec2 uv = d.xz / (y + 0.14) * 1.5 + vec2(cloudT * 0.004, cloudT * 0.0015), to = normalize(sun.xz + 1e-4) * .05;
          float ci = texture2D(cT, uv * vec2(.05, .16)).b; ci = smoothstep(.5, .85, ci) * smoothstep(.02, .3, y) * (.1 + .22 * cloud);      // thin streaks, very high up
          c = mix(c, mix(cloudC, cHor, .25), ci);
          if (cloud > 0.01) {
            float n = texture2D(cT, uv * .115).r + (texture2D(cT, uv * .43).g - .62) * .2, dn = texture2D(cT, (uv + to) * .115).r + (texture2D(cT, (uv + to) * .43).g - .62) * .2, th = .88 - .56 * cloud;
            float cov = smoothstep(th, th + .13, n) * smoothstep(0.0, 0.16, y), thick = smoothstep(th + .02, th + .36, n);
            float lit = clamp(.74 + (n - dn) * 3.4 - thick * .3, .12, 1.15);
            vec3 cc = mix(cloudS, cloudC * 1.14, clamp((lit - .3) / .75, 0., 1.)) + cGlow * pow(s, 4.) * glow * (.75 - .4 * thick);
            c = mix(c, mix(cc, fogC, 1. - smoothstep(0.0, 0.25, y)), cov * 0.95);
          }
        }
        if (y < 0.) c = mix(c, cLow, smoothstep(0., -0.08, y));
        vec3 g = floor(d*420.); float st = step(0.9965, h(g)) * smoothstep(0.15, 0.5, y) * stars;
        c += st * (0.5 + 0.5*h(g+3.));
        float m = dot(d, moon); c += moonA * (vec3(1.,0.95,0.85) * smoothstep(0.99935, 0.9996, m) + vec3(0.4,0.35,0.45)*pow(max(m,0.),300.)*0.6);
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(900, 48, 24), mat);
  m.renderOrder = 9;      // last: the clouds are only worked out where nothing stands in front of them
  return m;
}

// ---------------------------------------------------------------- textures
export function windowsTex(cols, rows, lit, base = '#d9cfc2') {
  const map = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    const cw = w / cols, ch = h / rows;
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      g.fillStyle = '#2a2a33'; g.fillRect(i * cw + cw * 0.3, j * ch + ch * 0.25, cw * 0.4, ch * 0.5);
    }
  });
  const em = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    const cw = w / cols, ch = h / rows;
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) if (rnd() < lit) {
      const v = 0.6 + rnd() * 0.4;
      g.fillStyle = `rgb(${255 * v | 0},${190 * v | 0},${110 * v | 0})`;
      g.fillRect(i * cw + cw * 0.3, j * ch + ch * 0.25, cw * 0.4, ch * 0.5);
    }
  });
  return { map, em };
}

function glyphTex() {
  return canvasTex(128, 1024, (g, w, h) => {
    g.fillStyle = '#9c6f63'; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 2500; k++) { const v = rnd() * 60 | 0; g.fillStyle = `rgba(${120 + v},${80 + v / 2},${70 + v / 2},0.5)`; g.fillRect(rnd() * w, rnd() * h, 2, 2); }
    g.strokeStyle = 'rgba(50,25,20,0.65)'; g.fillStyle = 'rgba(50,25,20,0.55)'; g.lineWidth = 2;
    for (const cx of [28, 64, 100]) for (let y = 40; y < h - 30; y += 22) {
      const t = rnd() * 5 | 0;
      g.beginPath();
      if (t === 0) g.arc(cx, y, 6, 0, 7);
      else if (t === 1) { g.moveTo(cx - 7, y + 6); g.lineTo(cx, y - 7); g.lineTo(cx + 7, y + 6); }
      else if (t === 2) { g.rect(cx - 7, y - 5, 14, 10); }
      else if (t === 3) { g.moveTo(cx - 8, y); g.quadraticCurveTo(cx, y - 10, cx + 8, y); g.lineTo(cx + 4, y + 7); }
      else { g.moveTo(cx, y - 8); g.lineTo(cx, y + 8); g.moveTo(cx - 6, y - 2); g.lineTo(cx + 6, y - 2); }
      g.stroke();
    }
  });
}

export function radialTex(stops) {
  return canvasTex(128, 128, (g, w, h) => {
    const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    for (const [o, c] of stops) gr.addColorStop(o, c);
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  });
}

// ---------------------------------------------------------------- materials
export function makeMats(env) {
  const S = (o) => new THREE.MeshStandardMaterial(o);
  const win = windowsTex(10, 3, 0.85, '#d8cdbb');
  win.map.wrapS = win.map.wrapT = win.em.wrapS = win.em.wrapT = THREE.RepeatWrapping;
  const drum = windowsTex(16, 1, 1.0, '#d8cdbb');
  const hw = windowsTex(6, 4, 0.45, '#d8c2a2');
  const hs = windowsTex(14, 2, 0.4, '#c98a6c');
  hs.map.wrapS = hs.map.wrapT = hs.em.wrapS = hs.em.wrapT = THREE.RepeatWrapping;
  hw.map.wrapS = hw.map.wrapT = hw.em.wrapS = hw.em.wrapT = THREE.RepeatWrapping;
  return {
    wall: S({ color: 0xd6cdbf, roughness: 0.9, emissive: 0x8a6236, emissiveIntensity: 0.32 }),
    wallWin: S({ color: 0xffffff, map: win.map, emissiveMap: win.em, emissive: 0xffffff, emissiveIntensity: 1.6, roughness: 0.9 }),
    drum: S({ color: 0xffffff, map: drum.map, emissiveMap: drum.em, emissive: 0xffffff, emissiveIntensity: 1.4, roughness: 0.9 }),
    lead: S({ color: 0x7c8794, metalness: 0.55, roughness: 0.45, emissive: 0x4a3a2a, emissiveIntensity: 0.45, envMap: env, envMapIntensity: 0.6 }),
    gold: S({ color: 0xd8aa45, metalness: 1, roughness: 0.3, emissive: 0x6a4500, emissiveIntensity: 0.6, envMap: env }),
    hagia: S({ color: 0xc28770, roughness: 0.95, emissive: 0x6a3a22, emissiveIntensity: 0.3 }),
    hagiaWin: S({ color: 0xffffff, map: hs.map, emissiveMap: hs.em, emissive: 0xffffff, emissiveIntensity: 1.2, roughness: 0.95 }),
    brick: S({ color: 0x9a4a36, roughness: 0.95, emissive: 0x4a1a0c, emissiveIntensity: 0.3 }),
    granite: S({ map: glyphTex(), roughness: 0.6, emissive: 0x5a3020, emissiveIntensity: 0.35 }),
    marble: S({ color: 0xe5dfd4, roughness: 0.6, emissive: 0x504030, emissiveIntensity: 0.25 }),
    rough: S({ color: 0x9a8f80, roughness: 1, emissive: 0x3a2c1e, emissiveIntensity: 0.3 }),
    bronze: S({ color: 0x55603f, metalness: 0.75, roughness: 0.45, envMap: env }),
    copper: S({ color: 0x5f9c85, metalness: 0.3, roughness: 0.6, emissive: 0x1c3328, emissiveIntensity: 0.5 }),
    porph: S({ color: 0x3e6a55, roughness: 0.4, envMap: env }),
    iron: S({ color: 0x1d1d21, metalness: 0.6, roughness: 0.5, envMap: env }),
    barrier: S({ color: 0x9aa0a6, metalness: 0.8, roughness: 0.35, envMap: env }),
    lampGlass: new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.82, 0.55).multiplyScalar(3.2) }),
    leaf: S({ color: 0x27402a, roughness: 1 }),
    trunk: S({ color: 0x4d3d30, roughness: 1 }),
    grass: S({ color: 0x1f2d1c, roughness: 1 }),
    road: S({ color: 0x2a2729, roughness: 0.85 }),
    curb: S({ color: 0x8e8880, roughness: 0.9 }),
    house: S({ color: 0xc8b49a, map: hw.map, emissiveMap: hw.em, emissive: 0xffffff, emissiveIntensity: 1.1, roughness: 0.95 }),
    roof: S({ color: 0x7e4330, roughness: 0.9 }),
    far: S({ color: 0x1c1720, roughness: 1, emissive: 0x000000 }),
    water: S({ color: 0x0d2a3a, roughness: 0.08, metalness: 0.3, envMap: env, envMapIntensity: 1.4, emissive: 0x0a3550, emissiveIntensity: 0.6 }),
    jet: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.75, 0.9, 1.0).multiplyScalar(1.6), transparent: true, opacity: 0.55, depthWrite: false }),
  };
}

// ---------------------------------------------------------------- architecture
export function minaret(B, x, z, h, r, balconies, mat = 'wall') {
  B.add(mat, G.cyl(r * 1.25, r * 1.4, 4, 12), x, 2, z);
  B.add(mat, G.cyl(r, r * 1.05, h, 16), x, h / 2, z);
  for (const f of balconies) {
    const y = h * f;
    B.add(mat, G.cyl(r * 1.55, r * 1.05, 1.4, 16), x, y - 0.7, z);
    B.add(mat, G.cyl(r * 1.6, r * 1.6, 0.9, 16), x, y + 0.45, z);
  }
  B.add('lead', G.cone(r * 1.1, r * 6.5, 16), x, h + r * 3.25, z);
  B.add('gold', G.cyl(0.08, 0.08, 2.2, 6), x, h + r * 6.5 + 0.9, z);
  B.add('gold', new THREE.SphereGeometry(0.28, 8, 6), x, h + r * 6.5 + 0.6, z);
}

export function domeAt(B, x, y, z, r, sy = 0.95, alem = true, seg = 32) {
  B.add('lead', G.dome(r, seg), x, y, z, 0, 1, sy, 1);
  if (alem) {
    B.add('gold', G.cyl(0.06 * r / 4 + 0.05, 0.06 * r / 4 + 0.05, r * 0.35, 6), x, y + r * sy + r * 0.15, z);
    B.add('gold', new THREE.SphereGeometry(0.1 + r * 0.03, 8, 6), x, y + r * sy + r * 0.05, z);
  }
}

export function halfDome(B, x, y, z, r, dir, sy = 0.9) {
  const ang = { px: 0, nx: Math.PI, pz: -Math.PI / 2, nz: Math.PI / 2 }[dir];
  B.add('lead', G.half(r), x, y, z, ang, 1, sy, 1);
}

export function crowd(scene, list) {
  const people = list;
  const bodyG = new THREE.CapsuleGeometry(0.24, 0.85, 2, 6); bodyG.translate(0, 0.75, 0);
  const headG = new THREE.SphereGeometry(0.13, 6, 4); headG.translate(0, 1.58, 0);
  const n = people.length;
  const bm = new THREE.InstancedMesh(bodyG, new THREE.MeshLambertMaterial(), n);
  const hm = new THREE.InstancedMesh(headG, new THREE.MeshLambertMaterial(), n);
  const cols = [0x2b3a67, 0x8b1e1e, 0x222222, 0xc9c1b0, 0x355e3b, 0x6b4b8a, 0xd9a440, 0x1e1e2a, 0x5a5a5a, 0xb5651d];
  const skins = [0xe0b590, 0xc69072, 0x8d5a3c, 0xf1c9a5];
  const data = people.map(([x, z, y, ry], i) => {
    const h = 0.9 + rnd() * 0.2;
    bm.setColorAt(i, new THREE.Color(cols[rnd() * cols.length | 0]));
    hm.setColorAt(i, new THREE.Color(skins[rnd() * skins.length | 0]));
    return { x, z, y, ry, h, ph: rnd() * 6.28, sp: 6 + rnd() * 5 };
  });
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3();
  const update = (t, cheer) => {
    data.forEach((p, i) => {
      const j = cheer > 0.02 ? Math.max(0, Math.sin(t * p.sp + p.ph)) * 0.35 * Math.min(1, cheer) : 0;
      q.setFromAxisAngle(v.set(0, 1, 0), p.ry);
      m.compose(v.set(p.x, p.y + j, p.z), q, s.set(1, p.h, 1));
      bm.setMatrixAt(i, m); hm.setMatrixAt(i, m);
    });
    bm.instanceMatrix.needsUpdate = true; hm.instanceMatrix.needsUpdate = true;
  };
  update(0, 0);
  scene.add(bm, hm);
  return update;
}

export function buildLandmarks(scene, env, { mosques = [], towers = [], bridge = null }) {
  const mats = makeMats(env);
  const B = new Batch();
  for (const [x, z, k, nMin] of mosques) {          // generic Ottoman mosque, scale k
    const top = 14 * k;
    B.add('wallWin', G.box, x, top / 2, z, 0, 34 * k, top, 34 * k);
    B.add('drum', G.cyl(8 * k, 8.3 * k, 4 * k, 24), x, top + 2 * k, z);
    domeAt(B, x, top + 4 * k, z, 8 * k, 0.9, true, 32);
    for (const [d, dx, dz] of [['px', 1, 0], ['nx', -1, 0], ['pz', 0, 1], ['nz', 0, -1]]) halfDome(B, x + dx * 7.6 * k, top + 0.8 * k, z + dz * 7.6 * k, 7.4 * k, d, 0.85);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) domeAt(B, x + sx * 12 * k, top + 0.6, z + sz * 12 * k, 3.6 * k, 0.85);
    const mpos = nMin === 4 ? [[1, 1], [1, -1], [-1, 1], [-1, -1]] : [[1, -1], [-1, -1]];
    for (const [sx, sz] of mpos) minaret(B, x + sx * 19 * k, z + sz * 19 * k, 40 * k, 1.2 * k, nMin === 4 ? [0.62, 0.8] : [0.7]);
  }
  for (const [x, z, h] of towers) {                  // medieval stone tower with conical cap
    B.add('rough', G.cyl(7, 7.6, h, 24), x, h / 2, z);
    B.add('wallWin', G.cyl(7.3, 7.3, 6, 24), x, h - 4, z);
    B.add('rough', G.cyl(8, 8, 1.2, 24), x, h - 7.6, z);
    B.add('lead', G.cone(7.6, 14, 24), x, h + 7, z);
    B.add('gold', G.cyl(0.15, 0.15, 3, 6), x, h + 15, z);
  }
  B.build(scene, mats, false);
  if (bridge) {                                       // generic suspension bridge with lights
    const [x0, z0, x1, z1] = bridge, L = Math.hypot(x1 - x0, z1 - z0), ang = Math.atan2(x1 - x0, z1 - z0);
    const g = new THREE.Group(); g.position.set(x0, 0, z0); g.rotation.y = ang;
    const steel = new THREE.MeshStandardMaterial({ color: 0x8b8f96, metalness: 0.6, roughness: 0.5 });
    const deck = new THREE.Mesh(new THREE.BoxGeometry(30, 3, L), steel); deck.position.set(0, 60, L / 2); g.add(deck);
    for (const t of [0.25, 0.75]) for (const sx of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(5, 165, 5), steel); p.position.set(sx * 13, 82, L * t); g.add(p); }
    const lightM = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.85, 0.6).multiplyScalar(3) });
    const cableM = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.6, 0.75, 1.0).multiplyScalar(1.6) });
    const lights = [];
    for (const sx of [-1, 1]) {
      const pts = [];
      for (let i = 0; i <= 60; i++) {
        const z = L * i / 60, t = (z - L * 0.25) / (L * 0.5);
        const y = z < L * 0.25 ? 62 + (z / (L * 0.25)) * 100 : z > L * 0.75 ? 62 + ((L - z) / (L * 0.25)) * 100 : 62 + 100 * (4 * (t - 0.5) * (t - 0.5));
        pts.push(new THREE.Vector3(sx * 13, y, z));
        const b = new THREE.SphereGeometry(1.1, 6, 4); b.translate(sx * 13, y, z); lights.push(b);
      }
      g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 120, 0.6, 4), cableM));
    }
    for (let i = 0; i <= 40; i++) { const b = new THREE.BoxGeometry(1, 1, 1); b.translate(i % 2 ? 14 : -14, 62, L * i / 40); lights.push(b); }
    g.add(new THREE.Mesh(mergeGeometries(lights.map((q) => q.index ? q.toNonIndexed() : q)), lightM));
    scene.add(g);
  }
}
