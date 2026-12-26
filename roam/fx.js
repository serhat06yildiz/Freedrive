import * as THREE from 'three';

function puffTex() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  const img = g.createImageData(128, 128);
  // soft cloud: sum of blobs
  const blobs = Array.from({ length: 14 }, () => [40 + Math.random() * 48, 40 + Math.random() * 48, 18 + Math.random() * 22]);
  for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
    let a = 0;
    for (const [bx, by, br] of blobs) { const d = Math.hypot(x - bx, y - by) / br; a += Math.max(0, 1 - d * d) * 0.35; }
    const r = Math.hypot(x - 64, y - 64) / 64;
    a *= Math.max(0, 1 - r * r);
    a = Math.min(1, a);
    const i = (y * 128 + x) * 4;
    const v = 200 + (Math.random() * 40 | 0);
    img.data[i] = v; img.data[i + 1] = v; img.data[i + 2] = v; img.data[i + 3] = a * 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export class Smoke {
  constructor(scene, max) {
    this.max = max; this.n = 0; this.head = 0;
    const base = new THREE.PlaneGeometry(1, 1);
    const g = new THREE.InstancedBufferGeometry();
    g.index = base.index; g.attributes.position = base.attributes.position; g.attributes.uv = base.attributes.uv;
    this.off = new Float32Array(max * 3); this.data = new Float32Array(max * 4);   // size, alpha, rot, warm
    g.setAttribute('offset', new THREE.InstancedBufferAttribute(this.off, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('pdata', new THREE.InstancedBufferAttribute(this.data, 4).setUsage(THREE.DynamicDrawUsage));
    g.instanceCount = max;
    this.live = false; this.p = Array.from({ length: max }, () => ({ life: 0, age: 1, gy: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, s: 1, g: 1, a: 0, rot: 0, vr: 0, w: 0 }));
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: true,
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { map: { value: puffTex() }, tint: { value: new THREE.Color(0.56, 0.52, 0.58) }, warm: { value: new THREE.Color(1.0, 0.55, 0.25) } }]),
      vertexShader: `attribute vec3 offset; attribute vec4 pdata; varying vec2 vUv; varying float vA; varying float vW;
        #include <fog_pars_vertex>
        void main(){ vUv = uv; vW = pdata.w;
          float c = cos(pdata.z), s = sin(pdata.z);
          vec2 p = vec2(c*position.x - s*position.y, s*position.x + c*position.y) * pdata.x;
          vec4 mvPosition = modelViewMatrix * vec4(offset, 1.0);
          mvPosition.xy += p;
          vA = pdata.y * smoothstep(1.2, 7.0, -mvPosition.z);
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `uniform sampler2D map; uniform vec3 tint; uniform vec3 warm; varying vec2 vUv; varying float vA; varying float vW;
        #include <fog_pars_fragment>
        void main(){ vec4 t = texture2D(map, vUv); float a = t.a * vA; if (vW < 0.) { vec2 q = vUv - .5; a = vA * (.55 + .45 * t.a) * max(0., exp(-15. * dot(q, q)) - .024); } if (a < 0.002) discard;      // (warm < 0: water blown off the road, a haze without an edge)
          vec3 col = tint * (0.7 + 0.4*vUv.y) + warm * max(vW, 0.);
          gl_FragColor = vec4(col, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 5;
    this.geo = g;
    scene.add(this.mesh);
  }

  emit(x, y, z, vx, vy, vz, size, grow, life, alpha, warm = 0) {
    const q = this.p[this.head]; this.head = (this.head + 1) % this.max; this.live = true;
    q.x = x; q.y = y; q.z = z; q.gy = y - 0.3; q.vx = vx; q.vy = vy; q.vz = vz; q.s = size; q.g = grow; q.life = life; q.age = 0; q.a = alpha; q.rot = Math.random() * 6.28; q.vr = (Math.random() - 0.5) * 0.6; q.w = warm;
  }

  // only puffs that still hang in the air are worked out, handed over and drawn; with none about it costs nothing
  update(dt, wind) {
    if (!this.live) { this.mesh.visible = false; return; } const d = Math.exp(-dt * 1.2), O = this.off, D = this.data; let n = 0;
    for (let i = 0; i < this.max; i++) {
      const q = this.p[i]; if (q.age >= q.life) continue;
      q.age += dt;
      q.vx = q.vx * d + wind.x * dt; q.vz = q.vz * d + wind.z * dt; q.vy = q.vy * d + 0.25 * dt;
      q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
      q.s += q.g * dt * (1 - 0.6 * q.age / q.life);
      q.rot += q.vr * dt; if (q.w > 0) q.w *= Math.exp(-dt * 5);
      const k = q.age / q.life; if (k >= 1) continue;
      const a = q.a * Math.min(1, q.age / 0.12 + 0.2) * (1 - k) * (1 - k), o = n * 3, e = n * 4; n++;
      O[o] = q.x; O[o + 1] = Math.max(q.y, (q.gy || 0) + (q.w < 0 ? 0.25 + q.s * 0.4 : q.s * 0.3)); O[o + 2] = q.z;
      D[e] = q.s; D[e + 1] = a; D[e + 2] = q.rot; D[e + 3] = q.w;
    }
    this.live = n > 0; this.mesh.visible = n > 0; this.geo.instanceCount = n; if (!n) return;
    for (const [t, w] of [[this.geo.attributes.offset, 3], [this.geo.attributes.pdata, 4]]) { t.clearUpdateRanges(); t.addUpdateRange(0, n * w); t.needsUpdate = true; }
  }

  clear() { for (const q of this.p) q.age = q.life = 0; }
}

// Rubber on the road: one ribbon for each wheel, soft at its edges, with the grooves of the tread in it where it is thin
export class Marks {
  constructor(scene, max, wheels = 4) {
    this.max = max; this.i = 0; this.used = 0; this.n = wheels;
    this.pos = new Float32Array(max * 4 * 3); this.alpha = new Float32Array(max * 4); const side = new Float32Array(max * 4);
    const idx = new Uint32Array(max * 6);
    for (let k = 0; k < max; k++) { const b = k * 4; idx.set([b, b + 1, b + 2, b + 2, b + 1, b + 3], k * 6); side.set([1, -1, 1, -1], b); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('side', new THREE.BufferAttribute(side, 1));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2,
      vertexShader: `attribute float alpha, side; varying float vA, vS, vD; varying vec2 vP; void main(){ vA = alpha; vS = side; vec4 v = modelViewMatrix * vec4(position, 1.); vD = -v.z; vP = position.xz; gl_Position = projectionMatrix * v; }`,
      fragmentShader: `varying float vA, vS, vD; varying vec2 vP;
        float h(vec2 p){ return fract(sin(dot(mod(p, 289.), vec2(12.9898, 78.233))) * 43758.5453); }
        float n(vec2 p){ vec2 i = floor(p), f = fract(p); f *= f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1., 0.)), f.x), mix(h(i + vec2(0., 1.)), h(i + 1.), f.x), f.y); }
        void main(){ float e = abs(vS), near = 1. - smoothstep(10., 34., vD), w = fwidth(vS) + .16;
          float a = vA * (1. - smoothstep(1. - w, 1., e));
          float groove = smoothstep(.1, .2, abs(e - .36));      // two main grooves: they stay lighter until the rubber is thick
          a *= mix(1., mix(.45, 1., groove), near * (1. - smoothstep(.25, .7, vA)));
          a *= mix(1., .62 + .62 * n(vP * 27.) * (.55 + .9 * n(vP * 4.3)), near * (1. - .55 * vA));      // the asphalt's stones take the rubber, the gaps do not
          a *= 1. - smoothstep(90., 210., vD); if (a < .004) discard; gl_FragColor = vec4(.018, .018, .02, min(a, .9)); }`,
    });
    this.mesh = new THREE.Mesh(g, mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 3;
    this.geo = g; this.dirty = false; this.mesh.visible = false;      // nothing to draw before the first mark
    scene.add(this.mesh);
    this.last = Array(wheels).fill(null);
  }

  // add a segment for wheel w from its last point to (x,z); it starts where the last one ended, so the ribbon has no gaps in a bend
  add(w, x, z, a, width = 0.24, y = 0.015) {
    const L = this.last[w];
    if (!L) { this.last[w] = { x, z, a: 0, y, e: null }; return; }
    const dx = x - L.x, dz = z - L.z, d = Math.hypot(dx, dz);
    if (d < 0.25) { if (d < 0.02 && a > L.a) L.a = a; return; }
    if (d > 4) { this.last[w] = { x, z, a, y, e: null }; return; }
    const nx = -dz / d * width / 2, nz = dx / d * width / 2, s = L.e && L.e[0] * nx + L.e[1] * nz > 0 ? L.e : [nx, nz];
    const k = this.i; this.i = (this.i + 1) % this.max; if (k >= this.used) { this.used = k + 1; this.geo.setDrawRange(0, this.used * 6); }
    const p = this.pos, b = k * 12, y0 = L.y;
    p.set([L.x + s[0], y0, L.z + s[1], L.x - s[0], y0, L.z - s[1], x + nx, y, z + nz, x - nx, y, z - nz], b);
    this.alpha.set([L.a, L.a, a, a], k * 4);
    this.last[w] = { x, z, a, y, e: [nx, nz], k };
    this.dirty = true; if (this.mesh.visible === false) this.mesh.visible = true;
    this.geo.attributes.position.addUpdateRange(b, 12); this.geo.attributes.alpha.addUpdateRange(k * 4, 4);
  }
  // the rubber ends: the last stretch thins out instead of stopping at a straight edge
  break(w) { const L = this.last[w]; if (!L) return; if (L.k >= 0) { this.alpha[L.k * 4 + 2] = this.alpha[L.k * 4 + 3] = 0; this.geo.attributes.alpha.addUpdateRange(L.k * 4, 4); this.dirty = true; } this.last[w] = null; }
  flush() { if (this.dirty) { this.geo.attributes.position.needsUpdate = true; this.geo.attributes.alpha.needsUpdate = true; this.dirty = false; } }
  clear() { this.alpha.fill(0); this.dirty = true; this.last.fill(null); this.i = this.used = 0; this.geo.attributes.position.clearUpdateRanges(); this.geo.attributes.alpha.clearUpdateRanges(); this.mesh.visible = false; }
}

// licks of fire: hot and blue at the pipe, yellow in the middle, torn and red at the end
function flameTex() {
  const W = 96, H = 256, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'), I = g.createImageData(W, H), D = I.data;
  const h = (i, k) => { const q = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return q - Math.floor(q); }, n = (x, y) => { const a = Math.floor(x), b = Math.floor(y), u = x - a, v = y - b, s = u * u * (3 - 2 * u), t = v * v * (3 - 2 * v); return (h(a, b) * (1 - s) + h(a + 1, b) * s) * (1 - t) + (h(a, b + 1) * (1 - s) + h(a + 1, b + 1) * s) * t; };
  const R = [[0, 120, 170, 255], [0.07, 255, 250, 235], [0.28, 255, 214, 110], [0.55, 255, 132, 32], [0.8, 235, 58, 10], [1, 120, 12, 0]];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const v = y / H, e = (n(x * 0.09, y * 0.035) - 0.5) * 0.9 * v + (n(x * 0.2 + 9, y * 0.07) - 0.5) * 0.4 * v, w = (0.16 + 0.75 * Math.pow(v, 0.55)) * Math.pow(1 - v, 0.5) * 0.98, r = Math.abs((x / W - 0.5) * 2 + e * 0.5) / Math.max(0.02, w), q = Math.max(0, 1 - r * r) * Math.min(1, (1 - v) * 1.6), t = Math.min(1, v + r * 0.28); let k = 1; while (k < R.length - 1 && R[k][0] < t) k++; const a = R[k - 1], b = R[k], f = Math.min(1, Math.max(0, (t - a[0]) / (b[0] - a[0]))), i = (y * W + x) * 4;
    for (let j = 0; j < 3; j++) D[i + j] = a[j + 1] + (b[j + 1] - a[j + 1]) * f; D[i + 3] = 255 * Math.pow(q, 0.8) * (0.75 + 0.5 * n(x * 0.12 + 40, y * 0.05)) ;
  }
  g.putImageData(I, 0, 0); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function glowTex() { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,236,196,1)'); r.addColorStop(0.16, 'rgba(255,176,84,.62)'); r.addColorStop(0.45, 'rgba(255,96,24,.2)'); r.addColorStop(1, 'rgba(255,60,0,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
let FT = null, GT = null;

export class Flame {
  constructor(parent, pos) {
    this.g = new THREE.Group(); this.g.position.copy(pos); parent.add(this.g); FT ??= flameTex(); GT ??= glowTex();
    const mat = new THREE.MeshBasicMaterial({ map: FT, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, color: new THREE.Color(2.3, 1.75, 1.35) }); mat.userData.fx = true;
    const pg = new THREE.PlaneGeometry(0.42, 1); pg.translate(0, -0.5, 0); pg.rotateX(Math.PI / 2);   // extends toward -z
    this.licks = new THREE.Group(); this.g.add(this.licks);
    for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(pg, mat); m.rotation.z = i * Math.PI / 3; m.scale.x = i & 1 ? -1 : 1; m.renderOrder = 6; this.licks.add(m); }
    this.coreMat = new THREE.SpriteMaterial({ map: GT, color: new THREE.Color(1.5, 1.2, 1), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }); this.coreMat.userData.fx = true;
    this.core = new THREE.Sprite(this.coreMat); this.core.renderOrder = 6; this.g.add(this.core);
    this.mat = mat; this.t = 0; this.dur = 0; this.str = 0; this.g.visible = false;
  }
  fire(str) { this.t = 0; this.dur = 0.07 + Math.random() * 0.05; this.str = str; this.g.visible = true; }
  update(dt) {
    if (!this.g.visible) return 0;
    this.t += dt;
    const k = 1 - this.t / this.dur;
    if (k <= 0) { this.g.visible = false; return 0; }
    const L = (0.5 + 1.15 * this.str) * (0.75 + Math.random() * 0.5) * (0.35 + 0.65 * k), w = (0.7 + this.str * 0.7) * (0.65 + 0.5 * k);
    this.licks.scale.set(w, w, L); this.licks.rotation.z = Math.random() * 6.28;
    this.mat.opacity = Math.min(1, k * 1.8);
    this.core.scale.setScalar((0.4 + this.str * 0.62) * (0.5 + 0.7 * k)); this.core.position.z = -0.12 * L; this.coreMat.opacity = 0.35 + 0.65 * k;
    return k * this.str;
  }
}
