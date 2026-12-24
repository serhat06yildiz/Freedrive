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
        void main(){ vec4 t = texture2D(map, vUv); float a = t.a * vA; if (a < 0.003) discard;
          vec3 col = tint * (0.7 + 0.4*vUv.y) + warm * vW;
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
      q.rot += q.vr * dt; q.w *= Math.exp(-dt * 5);
      const k = q.age / q.life; if (k >= 1) continue;
      const a = q.a * Math.min(1, q.age / 0.12 + 0.2) * (1 - k) * (1 - k), o = n * 3, e = n * 4; n++;
      O[o] = q.x; O[o + 1] = Math.max(q.y, (q.gy || 0) + q.s * 0.3); O[o + 2] = q.z;
      D[e] = q.s; D[e + 1] = a; D[e + 2] = q.rot; D[e + 3] = q.w;
    }
    this.live = n > 0; this.mesh.visible = n > 0; this.geo.instanceCount = n; if (!n) return;
    for (const [t, w] of [[this.geo.attributes.offset, 3], [this.geo.attributes.pdata, 4]]) { t.clearUpdateRanges(); t.addUpdateRange(0, n * w); t.needsUpdate = true; }
  }

  clear() { for (const q of this.p) q.age = q.life = 0; }
}

export class Marks {
  constructor(scene, max) {
    this.max = max; this.i = 0; this.used = 0;
    this.pos = new Float32Array(max * 4 * 3); this.alpha = new Float32Array(max * 4);
    const idx = new Uint32Array(max * 6);
    for (let k = 0; k < max; k++) { const b = k * 4; idx.set([b, b + 1, b + 2, b + 2, b + 1, b + 3], k * 6); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2,
      vertexShader: `attribute float alpha; varying float vA; void main(){ vA = alpha; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: `varying float vA; void main(){ gl_FragColor = vec4(0.03,0.025,0.03, vA); }`,
    });
    this.mesh = new THREE.Mesh(g, mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 3;
    this.geo = g; this.dirty = false; this.mesh.visible = false;      // nothing to draw before the first mark
    scene.add(this.mesh);
    this.last = [null, null];
  }

  // add a segment for wheel w from its last point to (x,z)
  add(w, x, z, a, width = 0.24, y = 0.015) {
    const L = this.last[w];
    if (!L) { this.last[w] = [x, z, a, y]; return; }
    const dx = x - L[0], dz = z - L[1], d = Math.hypot(dx, dz);
    if (d < 0.25) return;
    this.last[w] = [x, z, a, y];
    if (d > 4) return;
    const nx = -dz / d * width / 2, nz = dx / d * width / 2;
    const k = this.i; this.i = (this.i + 1) % this.max; if (k >= this.used) { this.used = k + 1; this.geo.setDrawRange(0, this.used * 6); }
    const p = this.pos, b = k * 12, y0 = L[3];
    p.set([L[0] + nx, y0, L[1] + nz, L[0] - nx, y0, L[1] - nz, x + nx, y, z + nz, x - nx, y, z - nz], b);
    this.alpha.set([L[2], L[2], a, a], k * 4);
    this.dirty = true; if (this.mesh.visible === false) this.mesh.visible = true;
    this.geo.attributes.position.addUpdateRange(b, 12); this.geo.attributes.alpha.addUpdateRange(k * 4, 4);
  }
  break(w) { this.last[w] = null; }
  flush() { if (this.dirty) { this.geo.attributes.position.needsUpdate = true; this.geo.attributes.alpha.needsUpdate = true; this.dirty = false; } }
  clear() { this.alpha.fill(0); this.dirty = true; this.last = [null, null]; this.i = this.used = 0; this.geo.attributes.position.clearUpdateRanges(); this.geo.attributes.alpha.clearUpdateRanges(); this.mesh.visible = false; }
}

function flameTex() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 256;
  const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, 'rgba(170,200,255,1)'); gr.addColorStop(0.08, 'rgba(255,245,210,1)'); gr.addColorStop(0.3, 'rgba(255,190,60,0.95)');
  gr.addColorStop(0.65, 'rgba(255,90,20,0.6)'); gr.addColorStop(1, 'rgba(120,20,0,0)');
  g.fillStyle = gr;
  g.beginPath(); g.moveTo(32, 0);
  g.bezierCurveTo(70, 40, 58, 150, 32, 256); g.bezierCurveTo(6, 150, -6, 40, 32, 0); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export class Flame {
  constructor(parent, pos) {
    this.g = new THREE.Group(); this.g.position.copy(pos); parent.add(this.g);
    const mat = new THREE.MeshBasicMaterial({ map: flameTex(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, color: new THREE.Color(2.2, 1.6, 1.2) }); mat.userData.fx = true;
    const pg = new THREE.PlaneGeometry(0.34, 1); pg.translate(0, -0.5, 0); pg.rotateX(Math.PI / 2);   // extends toward -z
    for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(pg, mat); m.rotation.z = i * Math.PI / 3; m.renderOrder = 6; this.g.add(m); }
    this.coreMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.4, 1.6), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }); this.coreMat.userData.fx = true;
    this.core = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), this.coreMat); this.g.add(this.core);
    this.mat = mat; this.t = 0; this.dur = 0; this.str = 0; this.g.visible = false;
  }
  fire(str) { this.t = 0; this.dur = 0.05 + Math.random() * 0.04; this.str = str; this.g.visible = true; }
  update(dt) {
    if (!this.g.visible) return 0;
    this.t += dt;
    const k = 1 - this.t / this.dur;
    if (k <= 0) { this.g.visible = false; return 0; }
    const L = (0.7 + 1.4 * this.str) * (0.8 + Math.random() * 0.4) * (0.3 + 0.7 * k);
    const w = (0.9 + this.str * 0.9) * (0.6 + 0.6 * k);
    this.g.scale.set(w, w, L);
    this.g.rotation.z = Math.random() * 6.28;
    this.mat.opacity = Math.min(1, k * 1.6);
    this.core.scale.setScalar((0.9 + this.str * 1.6) * (0.4 + 0.8 * k));
    this.coreMat.opacity = k;
    return k * this.str;
  }
}
