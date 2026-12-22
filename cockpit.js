// In-car view: a simple, tidy cabin built from the car's own glass/belt dimensions, so the view out stays wide open.
// Thin A-pillars, a low dashboard with a lit instrument binnacle, a three-spoke wheel that turns with the front
// wheels (the lock-to-lock rotation is a setting: 180..900 degrees), mirrors, door tops and a soft ambient light strip.
// The car's own body stays visible from inside (its outward faces show only the bonnet ahead); its cabin parts are
// hidden while you sit in it.
import * as THREE from 'three';

const ACC = 0x46b4ff;
function mat(c, o = {}) { return new THREE.MeshStandardMaterial({ color: c, roughness: 0.8, metalness: 0.05, ...o }); }

export class Cockpit {
  constructor(def, car) {
    this.def = def; this.car = car;
    const G = def.glass, st = def.body.stations, belt = (st[st.length >> 1][3] || 0.87) - 0.075;      // the dash sits a little below the window line: more road, less plastic
    const roof = G.roof, ws0 = G.ws0, ws1 = G.ws1, hw = Math.min(0.9, (G.gw || 0.82) + 0.04);
    this.eye = new THREE.Vector3(0.36, roof - 0.27, ws1 - 0.6);
    const g = new THREE.Group(); g.visible = false; g.name = 'cockpit';
    const soft = mat(0x2a2b30, { roughness: 0.9 }), dash = mat(0x34363c, { roughness: 0.75, emissive: 0x0c0c0e }), trim = mat(0x0f1012, { roughness: 0.5, metalness: 0.3 });
    const leather = mat(0x3a3a40, { roughness: 0.55 }), alu = mat(0x9ea3aa, { roughness: 0.3, metalness: 0.9 });
    const accent = new THREE.MeshBasicMaterial({ color: ACC, toneMapped: false });
    const box = (w, h, d, x, y, z, m, rx = 0) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.rotation.x = rx; g.add(o); return o; };
    const dashTop = belt + 0.02, dz0 = ws0 - 0.5, dz1 = ws0 - 0.03;
    // dashboard: a low slab with a slightly raised lip, a padded top and an ambient light line along its edge
    box(2 * hw - 0.1, 0.16, dz1 - dz0, 0, dashTop - 0.08, (dz0 + dz1) / 2, dash);
    box(2 * hw - 0.12, 0.03, dz1 - dz0 - 0.02, 0, dashTop + 0.012, (dz0 + dz1) / 2 + 0.01, soft);
    box(2 * hw - 0.16, 0.008, 0.008, 0, dashTop - 0.04, dz0 - 0.005, accent);
    box(2 * hw - 0.2, 0.025, 0.01, 0, dashTop - 0.085, dz0 - 0.008, alu);
    // scuttle under the windscreen: closes the view below the bonnet
    box(2 * hw + 0.06, 0.16, 0.02, 0, belt + 0.075 - 0.08, ws0 + 0.015, trim);
    // vents
    for (const x of [-hw + 0.25, -0.12, 0.12, hw - 0.25]) box(0.14, 0.04, 0.02, x, dashTop - 0.1, dz0 - 0.01, trim);
    // instrument binnacle in front of the driver with a live display
    box(0.38, 0.05, 0.16, this.eye.x, dashTop + 0.03, dz0 + 0.07, soft);
    this.gc = document.createElement('canvas'); this.gc.width = 512; this.gc.height = 192;
    this.gt = new THREE.CanvasTexture(this.gc); this.gt.colorSpace = THREE.SRGBColorSpace;
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.135), new THREE.MeshBasicMaterial({ map: this.gt, toneMapped: false }));
    scr.position.set(this.eye.x, dashTop - 0.02, dz0 - 0.004); scr.rotation.y = Math.PI; scr.rotation.x = 0.15; g.add(scr);
    // centre console with the gear lever
    box(0.22, 0.3, 0.55, 0, dashTop - 0.42, dz0 - 0.2, dash);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 10), alu); knob.position.set(0, dashTop - 0.24, dz0 - 0.42); g.add(knob);
    box(0.02, 0.14, 0.02, 0, dashTop - 0.31, dz0 - 0.42, trim);
    // door tops (belt line) on both sides with a stitched accent
    for (const sx of [1, -1]) {
      box(0.09, 0.05, dz1 - (this.eye.z - 0.7), sx * (hw - 0.02), belt + 0.02, (dz1 + this.eye.z - 0.7) / 2, soft);
      box(0.004, 0.004, dz1 - (this.eye.z - 0.7) - 0.05, sx * (hw - 0.07), belt + 0.046, (dz1 + this.eye.z - 0.7) / 2, accent);
    }
    // thin A-pillars from the dash corners to the roof, the header and the headliner
    const pillar = (sx) => {
      const a = new THREE.Vector3(sx * (hw - 0.06), dashTop, dz1 - 0.02), b = new THREE.Vector3(sx * (hw - 0.1), roof - 0.05, ws1 + 0.02);
      const d = new THREE.Vector3().subVectors(b, a), o = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.045, d.length()), trim);
      o.position.copy(a).add(b).multiplyScalar(0.5); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), d.normalize()); g.add(o);
    };
    pillar(1); pillar(-1);
    box(2 * hw - 0.16, 0.025, 0.04, 0, roof - 0.045, ws1 - 0.02, trim);
    const liner = new THREE.Mesh(new THREE.PlaneGeometry(2 * hw - 0.1, 1.3), mat(0xc9c5bb, { side: THREE.DoubleSide, emissive: 0x4a4740 }));
    liner.rotation.x = Math.PI / 2; liner.position.set(0, roof - 0.03, ws1 - 0.7); g.add(liner);
    // rear-view mirror and the door mirrors
    box(0.015, 0.06, 0.015, 0, roof - 0.08, ws1 - 0.06, trim);
    box(0.2, 0.05, 0.025, 0, roof - 0.12, ws1 - 0.07, trim);
    box(0.185, 0.038, 0.004, 0, roof - 0.12, ws1 - 0.084, mat(0x8fa3b5, { roughness: 0.05, metalness: 1 }));
    for (const sx of [1, -1]) { box(0.06, 0.1, 0.16, sx * (hw + 0.12), dashTop + 0.02, dz1 - 0.12, trim); box(0.005, 0.085, 0.14, sx * (hw + 0.09), dashTop + 0.02, dz1 - 0.12, mat(0x8fa3b5, { roughness: 0.05, metalness: 1 })); }
    // the steering wheel: rim, three spokes, hub, and a top marker so the rotation reads at a glance
    const col = new THREE.Group(); col.position.set(this.eye.x, this.eye.y - 0.335, this.eye.z + 0.47); col.rotation.x = 0.42; g.add(col);
    const wheel = new THREE.Group(); col.add(wheel);
    wheel.add(new THREE.Mesh(new THREE.TorusGeometry(0.185, 0.018, 10, 40), leather));
    for (const a of [0, Math.PI, -Math.PI / 2]) { const sp = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.03, 0.015), alu); sp.position.set(Math.cos(a) * 0.09, Math.sin(a) * 0.09, 0.005); sp.rotation.z = a; wheel.add(sp); }
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.04, 20), soft); hub.rotation.x = Math.PI / 2; hub.position.z = 0.01; wheel.add(hub);
    const mark = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.026, 0.04), accent); mark.position.set(0, 0.185, 0); wheel.add(mark);
    const column = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.3, 10), trim); column.rotation.x = Math.PI / 2; column.position.z = 0.17; col.add(column);
    this.wheel = wheel;
    // door cards, floor, footwell and the window frames, so the cabin is closed below the glass line
    const zb = this.eye.z - 1.05, zl = dz1 - zb, floorY = 0.3, card = mat(0x2c2d32, { roughness: 0.85 }), carpet = mat(0x17181b, { roughness: 1 });
    for (const sx of [1, -1]) {
      const x = sx * (hw + 0.01);
      box(0.04, belt - floorY, zl, x, (belt + floorY) / 2, (dz1 + zb) / 2, card);                     // door card
      box(0.05, 0.16, zl * 0.92, x - sx * 0.03, belt - 0.22, (dz1 + zb) / 2, soft);                      // upper trim panel
      box(0.09, 0.05, 0.42, x - sx * 0.06, belt - 0.24, this.eye.z + 0.05, leather);                     // armrest
      box(0.02, 0.03, 0.12, x - sx * 0.035, belt - 0.1, this.eye.z + 0.38, alu);                         // door handle
      const spk = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.01, 20), trim); spk.rotation.z = Math.PI / 2; spk.position.set(x - sx * 0.025, floorY + 0.18, dz1 - 0.25); g.add(spk);
      box(0.004, 0.25, 0.004, x - sx * 0.045, belt - 0.12, (dz1 + zb) / 2, accent).scale.set(1, 0.02, zl * 230);   // light line
      // side window frame: roof rail and B-pillar behind the driver
      box(0.05, 0.05, zl - 0.1, sx * (hw - 0.07), roof - 0.07, (ws1 + zb) / 2, trim);
      box(0.06, roof - belt - 0.05, 0.08, sx * (hw - 0.04), (roof + belt) / 2, zb + 0.02, trim);
    }
    box(2 * hw, 0.02, zl, 0, floorY, (dz1 + zb) / 2, carpet);                                           // floor
    const knee = box(2 * hw - 0.1, 0.34, 0.06, 0, dashTop - 0.33, dz0 + 0.08, dash); knee.rotation.x = -0.35;   // lower dash / footwell
    box(2 * hw - 0.1, 0.4, 0.04, 0, floorY + 0.2, dz1 - 0.05, carpet);                                  // firewall
    g.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = true; for (const m of [].concat(o.material)) m.userData.noTod = true; } });
    car.body.add(g);
    this.g = g; this.t = 0;
    const zr = Math.min(G.rb, G.rf1) - 0.1, x1 = 0.9, y0 = belt - 0.04, y1 = roof + 0.06, z1 = ws0 + 0.03;
    this.box = [[1, 0, 0, -x1], [-1, 0, 0, -x1], [0, 1, 0, -y1], [0, -1, 0, y0], [0, 0, 1, -z1], [0, 0, -1, zr]].map(([a, b, c, d]) => new THREE.Plane(new THREE.Vector3(a, b, c), d));
    this.planes = this.box.map((p) => p.clone());
    this.carMats = [];
    car.root.traverse((o) => { if (o.isMesh && o !== car.caster && o.parent !== g && !g.children.includes(o)) for (const m of [].concat(o.material)) if (m && !this.carMats.includes(m)) this.carMats.push(m); });
    g.traverse((o) => { if (o.isMesh) for (const m of [].concat(o.material)) { const i = this.carMats.indexOf(m); if (i >= 0) this.carMats.splice(i, 1); } });
    // the model's own cabin meshes (dash, seats) share two materials: hide those while we sit inside
    const cm = car.mats || {};
    this.cabin = []; car.root.traverse((o) => { if (o.isMesh && [cm.interior, cm.seat, cm.head, cm.lens].includes(o.material)) this.cabin.push(o); });   // lamps too: their glow would bloom over the bonnet
  }
  set active(on) {
    if (this.on === on) return; this.on = on;
    this.g.visible = on;
    for (const o of this.cabin) o.visible = !on;
    for (const m of this.carMats) { m.clippingPlanes = on ? this.planes : null; m.clipIntersection = true; m.needsUpdate = true; }
    if (this.car.custom) for (const c of this.car.body.children) if (c !== this.g && !c.isLight) c.visible = !on;
  }
  // head position in the world (moves a little with the body and under load)
  eyeWorld(out, sim) {
    out.copy(this.eye);
    out.x += Math.max(-0.05, Math.min(0.05, -(sim.ay || 0) * 0.004));
    out.z += Math.max(-0.04, Math.min(0.04, -(sim.ax || 0) * 0.003));
    return this.car.body.localToWorld(out);
  }
  update(dt, sim, range) {
    if (this.on) { const M4 = this.car.body.matrixWorld; this.box.forEach((p, i) => this.planes[i].copy(p).applyMatrix4(M4)); }
    // wheel rotation: full lock of the front wheels = half the lock-to-lock range
    const lock = sim.P.maxSteer || 0.6, a = Math.max(-1, Math.min(1, (sim.delta || 0) / lock)) * (range / 2) * Math.PI / 180;
    this.wheel.rotation.z = -a;
    if ((this.t += dt) < 1 / 15) return; this.t = 0;
    // instrument display: rev arc with the red line, digital speed, gear
    const g = this.gc.getContext('2d'), W = 512, H = 192, rpm = sim.rpm, lim = sim.P.rpmLimit;
    g.fillStyle = '#07090c'; g.fillRect(0, 0, W, H);
    const cx = 130, cy = 120, R = 82, a0 = Math.PI * 0.8, a1 = Math.PI * 2.2, f = Math.max(0, Math.min(1, rpm / (lim + 500)));
    g.lineWidth = 10; g.strokeStyle = '#1d2530'; g.beginPath(); g.arc(cx, cy, R, a0, a1); g.stroke();
    const red = (lim - 700) / (lim + 500);
    g.strokeStyle = '#7a1f22'; g.beginPath(); g.arc(cx, cy, R, a0 + (a1 - a0) * red, a1); g.stroke();
    g.strokeStyle = rpm > lim - 700 ? '#ff4a3a' : '#46b4ff'; g.beginPath(); g.arc(cx, cy, R, a0, a0 + (a1 - a0) * f); g.stroke();
    g.fillStyle = '#9fb3c8'; g.font = '600 20px Arial'; g.textAlign = 'center'; g.fillText('x1000', cx, cy + 50);
    g.fillStyle = '#fff'; g.font = '800 62px Arial'; g.fillText(sim.reverse ? 'R' : String(sim.gear + 1), cx, cy + 22);
    g.textAlign = 'right'; g.font = '800 84px Arial'; g.fillText(String(Math.round(sim.speed * 3.6)), 440, 118);
    g.font = '600 24px Arial'; g.fillStyle = '#9fb3c8'; g.fillText('km/sa', 440, 150);
    if (sim.lcOn) { g.fillStyle = '#ffcf4a'; g.font = '800 22px Arial'; g.textAlign = 'left'; g.fillText('LAUNCH', 250, 40); }
    this.gt.needsUpdate = true;
  }
  dispose() { this.g.removeFromParent(); this.g.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); this.gt.dispose(); }
}
